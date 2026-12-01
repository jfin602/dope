import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, rmdir, stat } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANUAL_CHAT_CONTEXT_SOURCES, assignedChatColor, compareChatsByInteraction, isChatFolderWithin, joinChatFolderPath, parseChat,
    parseChatCollection, parseChatColor, parseChatFolderPath, parseChatMessage, parseChatSettings, withAutomaticChatTitle } from '../index';
import type { Chat, ChatCollection, ChatFolder, ChatPlanningActivity, ChatPromptDraftIdentity, ChatRoadmapAction } from '../index';
import type { ChatEvent, ChatLeaseResult, ChatOperation, ChatSearchHit } from '../service';
import type { ChatProposalProgress } from '../index';
import { parseExecutionActivity, type ChatActivityEvent, type ChatExecutionActivity } from '../activity';
import { ChangeLockAuthority } from '@dope/agent-core/lib/node/change-lock-authority';

const absent = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'ENOENT';
const DEFAULT_SETTINGS = { schemaVersion: 1 as const, contextMode: 'managed' as const, modelPolicy: { type: 'follow-interactive' as const }, outputLimitPolicy: 'ask' as const, context: {
    history: 'recent' as const, savedChatSearch: false,
    allowedSources: [...MANUAL_CHAT_CONTEXT_SOURCES] } };
const interrupted = 'Interrupted before completion';
const leaseDuration = 60_000;
const orphanGraceMs = 5_000;
type Entry = { id: string; folderPath: string; file: string; revision: number };
type Manifest = { schemaVersion: 1; revision: number; folders: ChatFolder[]; entries: Entry[] };
type Lease = { schemaVersion: 1; chatId: string; ownerId: string; token: string; pid: number; expiresAt: number; root: string };
type RepositoryEvent = ChatEvent extends infer E ? E extends ChatEvent ? Omit<E, 'projectHandle'> : never : never;

function uuid(value: unknown): string {
    if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))
        throw new Error('Invalid Chat ID');
    return value;
}
function revision(value: unknown): number {
    if (!Number.isSafeInteger(value) || (value as number) < 0) throw new Error('Invalid Chat revision');
    return value as number;
}
function parseManifest(value: unknown): Manifest {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Chat manifest');
    const v = value as Record<string, unknown>;
    if (Object.keys(v).sort().join(',') !== 'entries,folders,revision,schemaVersion' || v.schemaVersion !== 1 ||
        !Array.isArray(v.folders) || !Array.isArray(v.entries)) throw new Error('Unsupported Chat manifest');
    const entries = v.entries.map((item: unknown): Entry => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid Chat entry');
        const e = item as Record<string, unknown>;
        if (Object.keys(e).sort().join(',') !== 'file,folderPath,id,revision') throw new Error('Invalid Chat entry');
        const id = uuid(e.id), folderPath = parseChatFolderPath(e.folderPath), rev = revision(e.revision);
        if (typeof e.file !== 'string' || !new RegExp(`^${id}\\.${rev}\\.[0-9a-f-]{36}\\.json$`, 'i').test(e.file))
            throw new Error('Invalid Chat filename');
        return { id, folderPath, file: e.file, revision: rev };
    });
    const folders = parseChatCollection({ schemaVersion: 1, revision: v.revision, folders: v.folders,
        chats: [] }).folders;
    if (new Set(entries.map(e => e.id)).size !== entries.length ||
        entries.some(e => e.folderPath && !folders.some(f => f.path === e.folderPath))) throw new Error('Invalid Chat entries');
    return { schemaVersion: 1, revision: revision(v.revision), folders, entries };
}
function parseLease(value: unknown): Lease {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Chat lease');
    const v = value as Record<string, unknown>;
    if (Object.keys(v).sort().join(',') !== 'chatId,expiresAt,ownerId,pid,root,schemaVersion,token' || v.schemaVersion !== 1 ||
        typeof v.ownerId !== 'string' || !v.ownerId.trim() || typeof v.token !== 'string' || !v.token.trim() ||
        typeof v.root !== 'string' || !isAbsolute(v.root) ||
        !Number.isSafeInteger(v.pid) || (v.pid as number) < 1 || !Number.isSafeInteger(v.expiresAt)) throw new Error('Invalid Chat lease');
    return v as Lease;
}
function live(pid: number): boolean {
    try { process.kill(pid, 0); return true; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ESRCH') return false; throw error; }
}
async function regular(path: string): Promise<boolean> {
    try { const info = await lstat(path); if (!info.isFile() || info.isSymbolicLink()) throw new Error(`Unsafe Chat file: ${path}`); return true; }
    catch (error) { if (absent(error)) return false; throw error; }
}
async function safeText(path: string, maxBytes?: number): Promise<string> {
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
        const info = await handle.stat();
        if (!info.isFile()) throw new Error(`Unsafe Chat file: ${path}`);
        if (maxBytes !== undefined && info.size > maxBytes) throw new Error(`Chat file exceeds metadata bound: ${path}`);
        return await handle.readFile('utf8');
    } finally { await handle.close(); }
}
async function directory(path: string, create = false): Promise<boolean> {
    try {
        const info = await lstat(path);
        if (!info.isDirectory() || info.isSymbolicLink() || await realpath(path) !== path) throw new Error(`Unsafe Chat directory: ${path}`);
        return true;
    } catch (error) {
        if (!absent(error)) throw error;
        if (!create) return false;
        await mkdir(path);
        const parent = await open(resolve(path, '..'), 'r');
        try { await parent.sync(); } finally { await parent.close(); }
        return directory(path);
    }
}
/** An old, empty lock has no PID. On Linux, refuse recovery while any process still holds its inode open. */
async function openByProcess(info: import('node:fs').Stats): Promise<boolean> {
    if (process.platform !== 'linux') return true;
    const uid = process.getuid?.();
    for (const pid of await readdir('/proc')) {
        if (!/^\d+$/.test(pid)) continue;
        const processPath = `/proc/${pid}`;
        let owner: import('node:fs').Stats;
        try { owner = await stat(processPath); }
        catch (error) { if (absent(error)) continue; throw error; }
        if (uid !== undefined && owner.uid !== uid) continue;
        let command: string;
        try { command = (await readFile(`${processPath}/comm`, 'utf8')).trim(); }
        catch (error) { if (absent(error)) continue; throw error; }
        // A lock opened by this JavaScript repository belongs to Node or the packaged Electron binary.
        if (!/^(?:MainThread|node|dope|electron)$/i.test(command)) continue;
        let descriptors: string[];
        try { descriptors = await readdir(`${processPath}/fd`); }
        catch (error) {
            if (absent(error)) continue;
            if (['EACCES', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')) return true;
            throw error;
        }
        for (const descriptor of descriptors) {
            try {
                const held = await stat(`${processPath}/fd/${descriptor}`);
                if (held.dev === info.dev && held.ino === info.ino) return true;
            } catch (error) {
                if (absent(error)) continue;
                if (['EACCES', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')) return true;
                throw error;
            }
        }
    }
    return false;
}
async function syncedJson(path: string, value: unknown): Promise<void> {
    const temporary = `${path}.${randomUUID()}.tmp`;
    let replaced = false;
    try {
        const handle = await open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
        try { await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`); await handle.sync(); } finally { await handle.close(); }
        await regular(path);
        await rename(temporary, path);
        replaced = true;
        const parent = await open(resolve(path, '..'), 'r');
        try { await parent.sync(); } finally { await parent.close(); }
    } catch (error) {
        if (replaced) throw new Error(`Chat write outcome uncertain; re-read before retrying: ${String(error)}`);
        throw error;
    } finally { await rm(temporary, { force: true }); }
}

export class ChatRepository {
    constructor(private readonly changeLocks = new ChangeLockAuthority()) {}
    /** Named draft stages use the Chat lock, lease and proposal staging directory, not a second manifest. */
    async transactPromptDraft<T>(root: string, identity: ChatPromptDraftIdentity, leaseToken: string,
        update: (current: unknown | undefined) => Promise<{ snapshot?: unknown; result: T }>): Promise<T> {
        return this.locked(root, async base => {
            uuid(identity.chatId); uuid(identity.userMessageId); uuid(identity.id);
            const lease = await this.lease(base, identity.chatId);
            if (!lease || !this.active(lease) || lease.token !== leaseToken)
                throw new Error('Chat ownership lease required');
            const chats = await this.raw(root);
            const owner = chats.chats.find(chat => chat.id === identity.chatId)?.messages.find(message =>
                message.id === identity.userMessageId);
            if (owner?.role !== 'user' || JSON.stringify(owner.promptDraft) !== JSON.stringify(identity) ||
                identity.projectId !== createHash('sha256').update(root).digest('hex'))
                throw new Error('Named prompt draft identity is not owned by this project and Chat');
            if (chats.chats.some(chat => chat.messages.some(message => message.role === 'user' &&
                message.id !== identity.userMessageId && message.promptDraft?.slug === identity.slug)))
                throw new Error('Named prompt draft slug already belongs to another Chat turn');
            let tasks = root;
            for (const part of ['docs', 'tasks']) {
                tasks = join(tasks, part);
                if (!await directory(tasks)) break;
            }
            if (await directory(tasks)) {
                const names = await readdir(tasks);
                if (names.some(name => name.toLowerCase() === identity.slug.toLowerCase()))
                    throw new Error('Named prompt draft collides with a canonical task folder');
            }
            const staging = join(base, '.proposal-staging');
            await directory(staging, true);
            const file = join(staging, `${identity.chatId}.${identity.userMessageId}.draft.json`);
            const current = await regular(file) ? JSON.parse(await safeText(file, 256 * 1024)) as unknown : undefined;
            const next = await update(current);
            if (next.snapshot !== undefined) {
                const encoded = JSON.stringify(next.snapshot);
                if (Buffer.byteLength(encoded, 'utf8') > 256 * 1024)
                    throw new Error('Named prompt draft exceeds durability bound');
                await syncedJson(file, next.snapshot);
            }
            return next.result;
        });
    }
    /** Noncanonical proposal bytes share the saved Chat lock and current owner lease. */
    async transactProposalStage<T>(root: string, chatId: string, messageId: string, leaseToken: string,
        update: (current: unknown | undefined) => Promise<{ snapshot: unknown; result: T }>): Promise<T> {
        return this.locked(root, async base => {
            const lease = await this.lease(base, uuid(chatId));
            if (!lease || !this.active(lease) || lease.token !== leaseToken)
                throw new Error('Chat ownership lease required');
            const staging = join(base, '.proposal-staging');
            await directory(staging, true);
            const file = join(staging, `${uuid(chatId)}.${uuid(messageId)}.json`);
            const current = await regular(file) ? JSON.parse(await safeText(file, 2 * 1024 * 1024)) as unknown : undefined;
            const next = await update(current);
            const encoded = JSON.stringify(next.snapshot);
            if (Buffer.byteLength(encoded, 'utf8') > 2 * 1024 * 1024)
                throw new Error('Proposal staging snapshot exceeds durability bound');
            await syncedJson(file, next.snapshot);
            return next.result;
        });
    }
    private readonly listeners = new Set<(root: string, event: RepositoryEvent) => void>();
    onChange(listener: (root: string, event: RepositoryEvent) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    private emit(root: string, event: RepositoryEvent): void {
        for (const listener of this.listeners) {
            try { listener(root, event); } catch { /* A disconnected client cannot undo a committed write. */ }
        }
    }
    async root(uri: string): Promise<string> {
        if (typeof uri !== 'string') throw new Error('Chat requires a local folder');
        let url: URL;
        try { url = new URL(uri); } catch { throw new Error('Chat requires a local folder'); }
        if (url.protocol !== 'file:' || url.host) throw new Error('Chat requires a local folder');
        const root = await realpath(fileURLToPath(url));
        if (!(await stat(root)).isDirectory()) throw new Error('Chat requires a folder');
        return root;
    }
    private async paths(root: string, create = false) {
        if (typeof root !== 'string' || !isAbsolute(root) || resolve(root) !== root || await realpath(root) !== root ||
            !(await stat(root)).isDirectory()) throw new Error('Chat requires a canonical local root');
        const dope = join(root, '.dope'), base = join(dope, 'chats');
        if (!await directory(dope, create)) return { base, exists: false };
        if (!await directory(base, create)) return { base, exists: false };
        return { base, exists: true };
    }
    private async folder(base: string, path: string, create = false): Promise<string> {
        parseChatFolderPath(path);
        let at = join(base, 'folders');
        if (!await directory(at, create)) throw new Error('Missing Chat folders directory');
        for (const part of path ? path.split('/') : []) {
            at = join(at, part);
            if (!await directory(at, create)) throw new Error(`Missing Chat folder: ${path}`);
        }
        return at;
    }
    private async manifest(base: string, maxBytes?: number): Promise<Manifest> {
        const path = join(base, 'index.json');
        if (!await regular(path)) {
            const folders = join(base, 'folders');
            if ((await directory(folders)) && (await readdir(folders)).length) throw new Error(`Missing Chat manifest: ${path}`);
            return { schemaVersion: 1, revision: 0, folders: [], entries: [] };
        }
        try { return parseManifest(JSON.parse(await safeText(path, maxBytes))); }
        catch { throw new Error(`Corrupt or unsupported Chat manifest: ${path}`); }
    }
    private async raw(root: string, legacyIds = new Set<string>()): Promise<ChatCollection> {
        const { base, exists } = await this.paths(root);
        if (!exists) return { schemaVersion: 1, revision: 0, folders: [], chats: [] };
        for (let attempt = 0; attempt < 4; attempt++) {
            legacyIds.clear();
            const manifest = await this.manifest(base);
            try {
                for (const folder of manifest.folders) await this.folder(base, folder.path);
                const chats: Chat[] = [];
                for (const entry of manifest.entries) {
                    const parent = await this.folder(base, entry.folderPath);
                    const file = join(parent, entry.file);
                    if (!await regular(file)) throw new Error(`Missing Chat file: ${file}`);
                    let chat: Chat;
                    try {
                        const stored = JSON.parse(await safeText(file));
                        if (stored && typeof stored === 'object' && !Array.isArray(stored) &&
                            (!Object.hasOwn(stored, 'color') || !Object.hasOwn(stored.settings ?? {}, 'modelPolicy'))) {
                            chat = parseChat({ ...stored, color: stored.color ?? assignedChatColor(stored.id) });
                            legacyIds.add(chat.id);
                        } else chat = parseChat(stored);
                    }
                    catch { throw new Error(`Corrupt or unsupported Chat file: ${file}`); }
                    if (chat.id !== entry.id || chat.folderPath !== entry.folderPath || chat.revision !== entry.revision)
                        throw new Error(`Chat manifest/file mismatch: ${file}`);
                    for (const [at, message] of chat.messages.entries()) if (message.role === 'assistant' && message.lockedRoadmapPlan) {
                        const plan = message.lockedRoadmapPlan;
                        if (plan.projectRoot !== root || plan.chatId !== chat.id ||
                            chat.messages[at - 1]?.id !== plan.userMessageId ||
                            createHash('sha256').update(plan.text, 'utf8').digest('hex') !== plan.sha256)
                            throw new Error('Locked Roadmap plan identity or content hash mismatch');
                    }
                    chats.push(chat);
                }
                return parseChatCollection({ schemaVersion: 1, revision: manifest.revision, folders: manifest.folders, chats });
            } catch (error) {
                if (attempt === 3 || !/^(?:Error: )?(?:Missing Chat file:|Corrupt or unsupported Chat file:)/.test(String(error)) ||
                    (await this.manifest(base)).revision === manifest.revision) throw error;
            }
        }
        throw new Error('Chat manifest changed during read; retry');
    }
    /** One bounded, current-format owner file; never runs lease recovery or legacy migration. */
    async peekMetadata(root: string, chatId: string): Promise<{ title: string; revision: number; updatedAt: string; lastInteractedAt: string } | undefined> {
        uuid(chatId);
        const { base, exists } = await this.paths(root);
        if (!exists) return undefined;
        const index = join(base, 'index.json');
        if (await regular(index) && (await lstat(index)).size > 256 * 1024) throw new Error('Chat manifest exceeds metadata bound');
        const manifest = await this.manifest(base, 256 * 1024);
        if (manifest.entries.length > 1000) throw new Error('Chat manifest exceeds metadata bound');
        const entry = manifest.entries.find(item => item.id === chatId);
        if (!entry) return undefined;
        const file = join(await this.folder(base, entry.folderPath), entry.file);
        if (!await regular(file)) throw new Error(`Missing Chat file: ${file}`);
        let chat: Chat;
        try {
            const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
            try {
                const info = await handle.stat();
                if (!info.isFile() || info.size > 64 * 1024 * 1024) throw new Error('Chat file exceeds metadata bound');
                const prefix = Buffer.alloc(Math.min(info.size, 64 * 1024));
                let read = 0;
                while (read < prefix.length) {
                    const result = await handle.read(prefix, read, prefix.length - read, read);
                    if (!result.bytesRead) break;
                    read += result.bytesRead;
                }
                // Current owner serialization puts messages last. Refuse other layouts rather than reading transcripts.
                const beforeMessages = prefix.subarray(0, read).toString('utf8');
                const match = /\n  "messages": \[/.exec(beforeMessages);
                if (!match) throw new Error('Chat metadata prefix unavailable');
                const metadata = JSON.parse(`${beforeMessages.slice(0, match.index).replace(/,\s*$/, '')}\n}`);
                chat = parseChat({ ...metadata, messages: [] });
            } finally { await handle.close(); }
        }
        catch { throw new Error(`Corrupt or unsupported Chat file: ${file}`); }
        if (chat.id !== entry.id || chat.folderPath !== entry.folderPath || chat.revision !== entry.revision)
            throw new Error(`Chat manifest/file mismatch: ${file}`);
        return { title: chat.title, revision: chat.revision, updatedAt: chat.updatedAt, lastInteractedAt: chat.lastInteractedAt };
    }
    /** Manifest IDs only: browsing must not read Chat files or run recovery/migration. */
    async peekCandidateIds(root: string, limit: number): Promise<{ ids: string[]; truncated: boolean }> {
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new Error('Invalid Chat candidate limit');
        const { base, exists } = await this.paths(root);
        if (!exists) return { ids: [], truncated: false };
        if (await regular(join(base, 'index.json')) && (await lstat(join(base, 'index.json'))).size > 256 * 1024)
            throw new Error('Chat candidate manifest exceeds browse bound');
        const manifest = await this.manifest(base, 256 * 1024);
        if (manifest.entries.length > 1000) throw new Error('Chat candidate manifest exceeds browse bound');
        const entries = manifest.entries.slice(0, limit);
        for (const entry of entries) {
            const folder = await this.folder(base, entry.folderPath);
            if (!await regular(join(folder, entry.file))) throw new Error('Chat candidate file is missing');
        }
        return { ids: entries.map(entry => entry.id), truncated: manifest.entries.length > limit };
    }
    private async acquire(base: string): Promise<import('node:fs/promises').FileHandle> {
        const path = join(base, '.mutation.lock');
        for (let attempt = 0; attempt < 100; attempt++) {
            const temporary = `${path}.${randomUUID()}.tmp`;
            try {
                const handle = await open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
                try {
                    await handle.writeFile(`${process.pid}\n`);
                    await handle.sync();
                    // Hard-link publication is atomic: a crash before this point leaves no lock.
                    await link(temporary, path);
                    await rm(temporary).catch(() => { /* An orphaned temporary file cannot hold the lock. */ });
                    return handle;
                } catch (error) { await handle.close(); await rm(temporary, { force: true }); throw error; }
            } catch (error) {
                if (absent(error)) continue;
                if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
                if (!await regular(path)) { await new Promise(resolve => setTimeout(resolve, 10)); continue; }
                const info = await lstat(path);
                const owner = (await safeText(path)).trim();
                if (info.size === 0 && !owner && Date.now() - info.mtimeMs >= orphanGraceMs) {
                    await this.recoverEmptyLock(path, info);
                    continue;
                }
                if (!/^[1-9]\d*$/.test(owner) || live(Number(owner))) {
                    await new Promise(resolve => setTimeout(resolve, 10));
                    continue;
                }
                // ponytail: PID locks assume no PID reuse; use OS file locks if collisions become practical.
                if ((await lstat(path)).ino !== info.ino) throw new Error('Chat lock changed; retry');
                await rm(path);
            }
        }
        throw new Error('Chat locked; retry');
    }
    private async recoverEmptyLock(path: string, info: import('node:fs').Stats): Promise<void> {
        if (await openByProcess(info)) return;
        const marker = `${path}.recover`;
        // A fixed hard-link marker allows only one process to retire this exact inode.
        // The retiring process holds it open, so a second process cannot clear its marker.
        let handle: import('node:fs/promises').FileHandle | undefined;
        try {
            handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
            if ((await handle.stat()).ino !== info.ino) return;
            try { await link(path, marker); }
            catch (error) {
                if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
                await handle.close();
                handle = undefined;
                let marked: import('node:fs').Stats;
                try { marked = await lstat(marker); }
                catch (missing) { if (absent(missing)) return; throw missing; }
                if (Date.now() - marked.mtimeMs >= orphanGraceMs && !await openByProcess(marked) &&
                    (await lstat(marker)).ino === marked.ino) await rm(marker).catch(error => { if (!absent(error)) throw error; });
                return;
            }
            try {
                let current: import('node:fs').Stats;
                try { current = await lstat(path); }
                catch (missing) { if (absent(missing)) return; throw missing; }
                if (current.ino === info.ino && current.size === 0)
                    await rm(path);
            } finally { await rm(marker).catch(error => { if (!absent(error)) throw error; }); }
        } finally { await handle?.close(); }
    }
    private async locked<T>(root: string, work: (base: string) => Promise<T>): Promise<T> {
        return this.changeLocks.withMutation(root, ['.dope/chats'], () => this.lockedInProject(root, work));
    }
    private async lockedInProject<T>(root: string, work: (base: string) => Promise<T>): Promise<T> {
        const { base } = await this.paths(root, true);
        const handle = await this.acquire(base);
        try { return await work(base); }
        finally {
            try {
                const info = await handle.stat();
                const path = join(base, '.mutation.lock');
                try { if ((await lstat(path)).ino !== info.ino) throw new Error('Chat lock changed; inspect it'); await rm(path); }
                catch (error) { if (!absent(error)) throw error; }
            } finally { await handle.close(); }
        }
    }
    private async lease(base: string, chatId: string): Promise<Lease | undefined> {
        const dir = join(base, '.leases');
        if (!await directory(dir)) return undefined;
        const file = join(dir, `${uuid(chatId)}.json`);
        if (!await regular(file)) return undefined;
        let lease: Lease;
        try { lease = parseLease(JSON.parse(await safeText(file))); }
        catch { throw new Error(`Corrupt Chat lease: ${file}`); }
        if (lease.chatId !== chatId) throw new Error(`Chat lease identity mismatch: ${file}`);
        // A copied project carries conversation state, never the original project's live ownership.
        return lease.root === base ? lease : undefined;
    }
    private active(lease: Lease | undefined): lease is Lease { return !!lease && lease.expiresAt > Date.now() && live(lease.pid); }
    private activityFile(base: string, chatId: string, messageId: string, executionId: string): string {
        return join(base, '.activity', `${uuid(chatId)}.${uuid(messageId)}.${uuid(executionId)}.jsonl`);
    }
    /** Append a batch without rewriting the Chat or blocking provider callbacks. */
    async appendActivity(root: string, chatId: string, messageId: string, executionId: string,
        events: readonly ChatActivityEvent[], leaseToken: string): Promise<void> {
        if (!events.length) return;
        return this.changeLocks.withMutation(root, ['.dope/chats'],
            () => this.appendActivityInProject(root, chatId, messageId, executionId, events, leaseToken));
    }
    private async appendActivityInProject(root: string, chatId: string, messageId: string, executionId: string,
        events: readonly ChatActivityEvent[], leaseToken: string): Promise<void> {
        const { base } = await this.paths(root, true);
        const lease = await this.lease(base, chatId);
        if (!lease || !this.active(lease) || lease.token !== leaseToken) throw new Error('Chat ownership lease required');
        const file = this.activityFile(base, chatId, messageId, executionId);
        await directory(join(base, '.activity'), true);
        const line = JSON.stringify({ chatId, messageId, executionId, events }) + '\n';
        const handle = await open(file, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW, 0o600);
        try {
            const info = await handle.stat();
            if (!info.isFile()) throw new Error('Unsafe Chat activity log');
            await handle.writeFile(line);
            await handle.sync();
        } finally { await handle.close(); }
    }
    private async activityFromLog(base: string, chatId: string, messageId: string,
        executionId: string): Promise<ChatExecutionActivity | undefined> {
        const file = this.activityFile(base, chatId, messageId, executionId);
        if (!await regular(file)) return undefined;
        const source = await safeText(file);
        const events: ChatActivityEvent[] = [];
        let failed = !source.endsWith('\n');
        const lines = source.split('\n');
        if (failed) lines.pop(); // An interrupted append can leave an incomplete final batch.
        for (const line of lines) {
            if (!line) continue;
            try {
                const batch = JSON.parse(line) as { chatId: string; messageId: string; executionId: string;
                    events: ChatActivityEvent[] };
                if (batch.chatId !== chatId || batch.messageId !== messageId || batch.executionId !== executionId ||
                    !Array.isArray(batch.events) || batch.events.some((event, index) =>
                        event.sequence !== events.length + index + 1)) throw new Error('Corrupt Chat activity log');
                events.push(...batch.events);
            } catch { failed = true; break; }
        }
        return parseExecutionActivity({ schemaVersion: 1, chatId, messageId, executionId, events,
            truncated: events.at(-1)?.kind === 'truncated',
            issue: failed ? 'persistence-failed' : 'interrupted' }, chatId, messageId, executionId);
    }
    async removeActivityLog(root: string, chatId: string, messageId: string, executionId: string): Promise<void> {
        return this.changeLocks.withMutation(root, ['.dope/chats'],
            () => this.removeActivityLogInProject(root, chatId, messageId, executionId));
    }
    private async removeActivityLogInProject(root: string, chatId: string, messageId: string, executionId: string): Promise<void> {
        const { base } = await this.paths(root);
        await rm(this.activityFile(base, chatId, messageId, executionId), { force: true });
    }
    private async write(root: string, next: ChatCollection): Promise<void> {
        const { base } = await this.paths(root, true);
        const current = await this.manifest(base);
        if (current.revision !== next.revision - 1) throw new Error('Chat manifest changed during mutation; re-read before retrying');
        const previous = new Map(current.entries.map(e => [e.id, e]));
        const entries: Entry[] = [];
        for (const folder of next.folders) await this.folder(base, folder.path, true);
        for (const chat of next.chats) {
            const old = previous.get(chat.id);
            if (old && old.folderPath === chat.folderPath && old.revision === chat.revision) { entries.push(old); continue; }
            const parent = await this.folder(base, chat.folderPath, true);
            const file = `${chat.id}.${chat.revision}.${randomUUID()}.json`;
            await syncedJson(join(parent, file), chat);
            entries.push({ id: chat.id, folderPath: chat.folderPath, file, revision: chat.revision });
        }
        await syncedJson(join(base, 'index.json'), { schemaVersion: 1, revision: next.revision, folders: next.folders, entries });
        // Old files are now unreachable. A crash before manifest replacement can leave harmless orphan files.
        try {
            for (const old of current.entries) if (!entries.some(e => e.id === old.id && e.file === old.file && e.folderPath === old.folderPath)) {
                const parent = await this.folder(base, old.folderPath);
                await rm(join(parent, old.file), { force: true });
            }
            for (const old of current.folders.map(f => f.path).filter(path => !next.folders.some(f => f.path === path))
                .sort((a, b) => b.length - a.length)) {
                const path = await this.folder(base, old);
                try { await rmdir(path); }
                catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOTEMPTY') throw error; }
            }
        } catch (error) { throw new Error(`Chat write outcome uncertain; re-read before retrying: ${String(error)}`); }
    }
    private async recover(root: string, base: string): Promise<ChatCollection> {
        const legacyIds = new Set<string>();
        const current = await this.raw(root, legacyIds);
        const now = new Date().toISOString();
        const chats: Chat[] = [];
        let changed = false;
        for (const chat of current.chats) {
            const active = this.active(await this.lease(base, chat.id));
            const messages = await Promise.all(chat.messages.map(async message => {
                if (active) return message;
                if (message.role !== 'assistant' || !['pending', 'streaming', 'paused-output-limit'].includes(message.execution.status)) return message;
                changed = true;
                const logged = await this.activityFromLog(base, chat.id, message.id, message.execution.id);
                return { ...message, ...(logged ? { activity: logged } : {}), content: '', execution: {
                    ...message.execution, status: message.answerPartial || message.execution.status === 'paused-output-limit' ?
                        'interrupted' as const : 'failed' as const, finishedAt: now,
                    ...(message.answerPartial || message.execution.status === 'paused-output-limit' ? {} : { failure: interrupted }) } };
            }));
            const wasInterrupted = messages.some((message, i) => message !== chat.messages[i]);
            if (legacyIds.has(chat.id)) changed = true;
            chats.push(!wasInterrupted && !legacyIds.has(chat.id) ? chat : parseChat({ ...chat,
                revision: chat.revision + 1, updatedAt: wasInterrupted ? now : chat.updatedAt, messages }));
        }
        if (!changed) return current;
        const next = parseChatCollection({ ...current, revision: current.revision + 1, chats });
        await this.write(root, next);
        for (const chat of current.chats) for (const message of chat.messages)
            if (message.role === 'assistant' && ['pending', 'streaming', 'paused-output-limit'].includes(message.execution.status) &&
                !this.active(await this.lease(base, chat.id)))
                await rm(this.activityFile(base, chat.id, message.id, message.execution.id), { force: true });
        this.emit(root, { revision: next.revision, kind: 'changed' });
        return next;
    }
    async read(root: string): Promise<ChatCollection> {
        const legacyIds = new Set<string>();
        const current = await this.raw(root, legacyIds);
        if (legacyIds.size) return this.locked(root, base => this.recover(root, base));
        const active = current.chats.filter(chat => chat.messages.some(m => m.role === 'assistant' &&
            ['pending', 'streaming', 'paused-output-limit'].includes(m.execution.status)));
        if (!active.length) return current;
        const { base } = await this.paths(root);
        if ((await Promise.all(active.map(chat => this.lease(base, chat.id)))).every(lease => this.active(lease)))
            return current;
        return this.locked(root, base => this.recover(root, base));
    }
    async mutate(root: string, expectedRevision: number, operation: ChatOperation, leaseToken?: string): Promise<ChatCollection> {
        revision(expectedRevision);
        return this.locked(root, async base => {
            const current = await this.recover(root, base);
            if (current.revision !== expectedRevision) throw new Error(`Stale Chat revision; current ${current.revision}`);
            if (operation.type === 'delete-chat') {
                const lease = await this.lease(base, uuid(operation.chatId));
                if (this.active(lease)) throw new Error('Cannot delete an open Chat');
            }
            if (['append-user', 'begin-assistant', 'start-assistant', 'record-assessment-tools',
                'append-answer-partial', 'reset-answer-partial', 'pause-output-limit',
                'resume-output-limit', 'stop-incomplete', 'interrupt-output-limit',
                'record-assistant-activity', 'finish-assistant'].includes(operation.type)) {
                const chatId = (operation as Extract<ChatOperation, { chatId: string }>).chatId;
                const lease = await this.lease(base, chatId);
                if (!lease || !this.active(lease) || lease.token !== leaseToken) throw new Error('Chat ownership lease required');
            }
            const now = new Date().toISOString();
            let folders = [...current.folders], chats = [...current.chats];
            const deletedChatIds: string[] = [];
            const index = 'chatId' in operation ? chats.findIndex(c => c.id === operation.chatId) : -1;
            const update = (edit: (chat: Chat) => Chat): void => {
                if (index < 0) throw new Error('Chat not found');
                const original = chats[index];
                chats[index] = parseChat({ ...edit(original), revision: original.revision + 1, updatedAt: now });
            };
            const parentOf = (path: string): string => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
            const orderedFolders = (parent: string): ChatFolder[] => folders.filter(folder => parentOf(folder.path) === parent)
                .sort((a, b) => a.position === undefined && b.position === undefined ? a.path.localeCompare(b.path) :
                    (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) || a.path.localeCompare(b.path));
            const orderedChats = (parent: string): Chat[] => chats.filter(chat => chat.folderPath === parent)
                .sort((a, b) => a.position === undefined && b.position === undefined ? compareChatsByInteraction(a, b) :
                    (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) || compareChatsByInteraction(a, b));
            switch (operation.type) {
                case 'create-folder': {
                    const path = parseChatFolderPath(operation.path);
                    if (!path || folders.some(f => f.path === path) ||
                        (path.includes('/') && !folders.some(f => f.path === path.slice(0, path.lastIndexOf('/'))))) throw new Error('Invalid or duplicate Chat folder');
                    const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
                    folders.push({ schemaVersion: 1, path, createdAt: now,
                        ...(folders.some(folder => parentOf(folder.path) === parent && folder.position !== undefined) ?
                            { position: Math.max(-1, ...orderedFolders(parent).map(folder => folder.position ?? -1)) + 1 } : {}),
                        color: folders.find(folder => folder.path === parent)?.color ?? 'blue' }); break;
                }
                case 'place-folder': {
                    const source = parseChatFolderPath(operation.path);
                    const parent = parseChatFolderPath(operation.parentPath);
                    if (!source || !folders.some(folder => folder.path === source) ||
                        parent && !folders.some(folder => folder.path === parent)) throw new Error('Chat folder not found');
                    if (isChatFolderWithin(parent, source)) throw new Error('Cannot move folder into itself');
                    const target = joinChatFolderPath(parent, source.split('/').at(-1)!);
                    if (target !== source && folders.some(folder => folder.path === target)) throw new Error('Destination Chat folder exists');
                    const before = operation.beforePath === undefined ? undefined : parseChatFolderPath(operation.beforePath);
                    if (before && (before === source || parentOf(before) !== parent || !folders.some(folder => folder.path === before)))
                        throw new Error('Invalid folder drop target');
                    const siblings = orderedFolders(parent).filter(folder => folder.path !== source);
                    const insert = before === undefined ? siblings.length : siblings.findIndex(folder => folder.path === before);
                    if (insert < 0) throw new Error('Invalid folder drop target');
                    const remap = (path: string) => isChatFolderWithin(path, source) ? target + path.slice(source.length) : path;
                    folders = folders.map(folder => ({ ...folder, path: remap(folder.path) }));
                    chats = chats.map(chat => isChatFolderWithin(chat.folderPath, source) ? parseChat({ ...chat,
                        folderPath: remap(chat.folderPath), revision: chat.revision + 1, updatedAt: now }) : chat);
                    const paths = siblings.map(folder => folder.path);
                    paths.splice(insert, 0, target);
                    folders = folders.map(folder => parentOf(folder.path) === parent ? { ...folder, position: paths.indexOf(folder.path) } : folder);
                    break;
                }
                case 'set-folder-color': {
                    const path = parseChatFolderPath(operation.path);
                    const index = folders.findIndex(folder => folder.path === path);
                    if (index < 0) throw new Error('Chat folder not found');
                    folders[index] = { ...folders[index], color: parseChatColor(operation.color) };
                    break;
                }
                case 'delete-folder': {
                    const path = parseChatFolderPath(operation.path);
                    if (!path || !folders.some(folder => folder.path === path)) throw new Error('Chat folder not found');
                    const contained = chats.filter(chat => isChatFolderWithin(chat.folderPath, path));
                    if (contained.length && !operation.deleteChats) throw new Error('Deleting a nonempty Chat folder requires confirmation');
                    for (const chat of contained) {
                        if (this.active(await this.lease(base, chat.id))) throw new Error('Cannot delete an open Chat');
                        deletedChatIds.push(chat.id);
                    }
                    folders = folders.filter(folder => !isChatFolderWithin(folder.path, path));
                    chats = chats.filter(chat => !isChatFolderWithin(chat.folderPath, path));
                    break;
                }
                case 'move-folder':
                case 'rename-folder': {
                    const source = parseChatFolderPath(operation.path);
                    if (!source || !folders.some(f => f.path === source)) throw new Error('Chat folder not found');
                    const destination = operation.type === 'move-folder' ? parseChatFolderPath(operation.destination) :
                        joinChatFolderPath(source.includes('/') ? source.slice(0, source.lastIndexOf('/')) : '', operation.name);
                    if (operation.type === 'move-folder' && destination && !folders.some(f => f.path === destination)) throw new Error('Destination folder not found');
                    if (isChatFolderWithin(destination, source)) throw new Error('Cannot move folder into itself');
                    const target = operation.type === 'move-folder' ? joinChatFolderPath(destination, source.split('/').at(-1)!) : destination;
                    const remap = (path: string) => isChatFolderWithin(path, source) ? target + path.slice(source.length) : path;
                    if (folders.some(f => !isChatFolderWithin(f.path, source) && isChatFolderWithin(f.path, target))) throw new Error('Destination Chat folder exists');
                    folders = folders.map(f => ({ ...f, path: remap(f.path) }));
                    chats = chats.map(c => isChatFolderWithin(c.folderPath, source) ? parseChat({ ...c,
                        folderPath: remap(c.folderPath), revision: c.revision + 1, updatedAt: now }) : c);
                    break;
                }
                case 'create-chat': {
                    uuid(operation.id); parseChatFolderPath(operation.folderPath);
                    if (chats.some(c => c.id === operation.id)) throw new Error('Chat already exists');
                    chats.push(parseChat({ schemaVersion: 1, id: operation.id, revision: 0, folderPath: operation.folderPath,
                        ...(chats.some(chat => chat.folderPath === operation.folderPath && chat.position !== undefined) ?
                            { position: Math.max(-1, ...orderedChats(operation.folderPath).map(chat => chat.position ?? -1)) + 1 } : {}),
                        title: operation.title?.trim() || 'New Chat', titleSource: operation.title ? 'developer' : 'placeholder',
                        color: operation.folderPath ? folders.find(folder => folder.path === operation.folderPath)?.color ?? 'blue' :
                            assignedChatColor(operation.id), createdAt: now, updatedAt: now, lastInteractedAt: now,
                        settings: DEFAULT_SETTINGS, messages: [] })); break;
                }
                case 'move-chat': update(c => ({ ...c, folderPath: parseChatFolderPath(operation.folderPath) })); break;
                case 'place-chat': {
                    if (index < 0) throw new Error('Chat not found');
                    const parent = parseChatFolderPath(operation.folderPath);
                    if (parent && !folders.some(folder => folder.path === parent)) throw new Error('Chat folder not found');
                    const before = operation.beforeChatId;
                    if (before && (before === operation.chatId || !chats.some(chat => chat.id === before && chat.folderPath === parent)))
                        throw new Error('Invalid Chat drop target');
                    const siblings = orderedChats(parent).filter(chat => chat.id !== operation.chatId);
                    const insert = before === undefined ? siblings.length : siblings.findIndex(chat => chat.id === before);
                    if (insert < 0) throw new Error('Invalid Chat drop target');
                    const ids = siblings.map(chat => chat.id);
                    ids.splice(insert, 0, operation.chatId);
                    chats = chats.map(chat => {
                        const position = ids.indexOf(chat.id);
                        if (position < 0 || chat.position === position && chat.folderPath === parent) return chat;
                        return parseChat({ ...chat, folderPath: parent, position, revision: chat.revision + 1, updatedAt: now });
                    });
                    break;
                }
                case 'rename-chat': update(c => ({ ...c, title: operation.title.trim(), titleSource: 'developer' })); break;
                case 'delete-chat': {
                    if (index < 0) throw new Error('Chat not found');
                    chats.splice(index, 1);
                    deletedChatIds.push(operation.chatId);
                    break;
                }
                case 'automatic-title': {
                    const chat = chats[index];
                    const assistantIndex = chat?.messages.findIndex(message => message.id === operation.firstAssistantMessageId) ?? -1;
                    const assistant = chat?.messages[assistantIndex];
                    if (!chat || chat.titleSource !== 'placeholder' || assistantIndex < 1 ||
                        chat.messages[assistantIndex - 1].id !== operation.firstUserMessageId ||
                        assistant?.role !== 'assistant' || assistant.execution.status !== 'complete' ||
                        chat.messages.slice(0, assistantIndex).some(message =>
                            message.role === 'assistant' && message.execution.status === 'complete')) break;
                    update(c => withAutomaticChatTitle(c, operation.title)); break;
                }
                case 'set-settings': update(c => ({ ...c, settings: parseChatSettings(operation.settings) })); break;
                case 'set-color': update(c => ({ ...c, color: parseChatColor(operation.color) })); break;
                case 'append-user': {
                    const message = parseChatMessage(operation.message);
                    if (message.role !== 'user') throw new Error('Expected user message');
                    if (message.promptDraft && chats.some(chat => chat.messages.some(item =>
                        item.role === 'user' && item.promptDraft?.slug === message.promptDraft!.slug)))
                        throw new Error(`Prompt draft name ${message.promptDraft.slug} already exists`);
                    if (chats[index]?.messages.some(item => item.role === 'assistant' &&
                        ['pending', 'streaming', 'paused-output-limit'].includes(item.execution.status)))
                        throw new Error('Resolve the active Chat execution before another user message');
                    update(c => ({ ...c, lastInteractedAt: now, messages: [...c.messages, message] })); break;
                }
                case 'revise-user-context': update(c => {
                    const at = c.messages.findIndex(message => message.id === operation.assistantMessageId);
                    const userAt = c.messages.findIndex(message => message.id === operation.userMessageId);
                    const assistant = c.messages[at], user = c.messages[userAt];
                    if (at <= userAt || assistant?.role !== 'assistant' || assistant.execution.status !== 'pending' ||
                        user?.role !== 'user' || c.messages.slice(userAt + 1, at).some(message =>
                            message.role !== 'assistant' || !['failed', 'cancelled'].includes(message.execution.status)))
                        throw new Error('User context can only change before assistant execution');
                    const messages = [...c.messages];
                    messages[userAt] = parseChatMessage({ ...user, contextRefs: operation.contextRefs });
                    return { ...c, messages };
                }); break;
                case 'begin-assistant': {
                    const message = parseChatMessage(operation.message);
                    if (message.role !== 'assistant' || message.execution.status !== 'pending' || message.lockedRoadmapPlan)
                        throw new Error('Expected pending assistant without locked plan');
                    if (chats[index]?.messages.some(item => item.role === 'assistant' &&
                        ['pending', 'streaming', 'paused-output-limit'].includes(item.execution.status)))
                        throw new Error('Chat execution already active');
                    update(c => ({ ...c, lastInteractedAt: now, messages: [...c.messages,
                        parseChatMessage({ ...message, execution: {
                            ...message.execution, contextMode: c.settings.contextMode } })] })); break;
                }
                case 'start-assistant': update(c => {
                    const at = c.messages.findIndex(m => m.id === operation.messageId);
                    const message = c.messages[at];
                    if (!message || message.role !== 'assistant' || message.execution.status !== 'pending')
                        throw new Error('Assistant execution is not pending');
                    const messages = [...c.messages];
                    messages[at] = parseChatMessage({ ...message, execution: {
                        ...message.execution, status: 'streaming', actualModel: operation.actualModel,
                        ...(operation.outputLimitPolicy ? { outputLimitPolicy: operation.outputLimitPolicy } : {}),
                        ...(operation.routingProvenance ? { routingProvenance: operation.routingProvenance } : {}) } });
                    return { ...c, lastInteractedAt: now, messages };
                }); break;
                case 'record-assessment-tools': update(c => {
                    const at = c.messages.findIndex(m => m.id === operation.messageId);
                    const message = c.messages[at];
                    if (!message || message.role !== 'assistant' || message.execution.id !== operation.executionId ||
                        message.execution.status !== 'streaming' ||
                        operation.toolEvents.at(-1)?.name !== 'assessment_stage' ||
                        operation.toolEvents.length <= (message.execution.toolEvents?.length ?? 0) ||
                        !(message.execution.toolEvents ?? []).every((previous, index) => {
                            const incoming = operation.toolEvents[index];
                            return incoming?.name === previous.name && incoming.status === previous.status &&
                                incoming.assessment?.ordinal === previous.assessment?.ordinal &&
                                incoming.assessment?.code === previous.assessment?.code;
                        }))
                        throw new Error('Stale Assessment tool diagnostics');
                    const messages = [...c.messages];
                    messages[at] = parseChatMessage({ ...message, execution: { ...message.execution,
                        toolEvents: operation.toolEvents } });
                    return { ...c, messages };
                }); break;
                case 'append-answer-partial':
                case 'reset-answer-partial':
                case 'pause-output-limit':
                case 'resume-output-limit':
                case 'stop-incomplete':
                case 'interrupt-output-limit': update(c => {
                    const at = c.messages.findIndex(m => m.id === operation.messageId);
                    const message = c.messages[at];
                    if (!message || message.role !== 'assistant' || message.execution.id !== operation.executionId ||
                        message.answerPartial?.cursor !== undefined && message.answerPartial.cursor !== operation.cursor ||
                        !message.answerPartial && operation.cursor !== 0)
                        throw new Error('Stale Chat answer cursor or execution');
                    const partial = message.answerPartial ?? { schemaVersion: 1 as const, text: '', cursor: 0, segments: [] };
                    const messages = [...c.messages];
                    if (operation.type === 'reset-answer-partial') {
                        if (message.execution.status !== 'streaming' || partial.segments.length)
                            throw new Error('Stale Chat answer reset');
                        messages[at] = parseChatMessage({ ...message, answerPartial: undefined });
                    } else if (operation.type === 'append-answer-partial') {
                        if (message.execution.status !== 'streaming' || operation.segment !== partial.segments.length + 1 ||
                            !operation.delta || new TextEncoder().encode(operation.delta).length > 65_536 ||
                            partial.cursor + new TextEncoder().encode(operation.delta).length > 1_048_576)
                            throw new Error('Stale or invalid Chat answer append');
                        messages[at] = parseChatMessage({ ...message, answerPartial: { ...partial,
                            text: partial.text + operation.delta, cursor: partial.cursor + new TextEncoder().encode(operation.delta).length } });
                    } else if (operation.type === 'pause-output-limit') {
                        if (message.execution.status !== 'streaming' || operation.segment !== partial.segments.length + 1 ||
                            operation.finishReason !== 'length') throw new Error('Stale Chat output-limit pause');
                        if (message.activity && operation.activity &&
                            JSON.stringify(operation.activity.events.slice(0, message.activity.events.length)) !==
                                JSON.stringify(message.activity.events)) throw new Error('Stale Chat activity');
                        messages[at] = parseChatMessage({ ...message, answerPartial: { ...partial,
                            segments: [...partial.segments, { number: operation.segment,
                                start: partial.segments.at(-1)?.end ?? 0, end: partial.cursor,
                                finishReason: operation.finishReason,
                                ...(operation.outputCeilingTokens ? { outputCeilingTokens: operation.outputCeilingTokens } : {}),
                                ...((operation.segmentUsage ?? operation.tokenUsage) ?
                                    { tokenUsage: operation.segmentUsage ?? operation.tokenUsage } : {}) }] },
                            ...(operation.activity ? { activity: operation.activity } : {}),
                            execution: { ...message.execution, status: 'paused-output-limit', finishReason: 'length',
                                ...(operation.tokenUsage ? { tokenUsage: operation.tokenUsage } : {}),
                                ...(operation.routingProvenance ? { routingProvenance: operation.routingProvenance } : {}),
                                ...(operation.sourceRefs ? { sourceRefs: operation.sourceRefs } : {}),
                                ...(operation.toolEvents ? { toolEvents: operation.toolEvents } : {}) } });
                    } else if (operation.type === 'resume-output-limit') {
                        if (message.execution.status !== 'paused-output-limit') throw new Error('Chat output is not paused');
                        messages[at] = parseChatMessage({ ...message, execution: { ...message.execution,
                            status: 'streaming', finishReason: undefined } });
                    } else {
                        if (operation.type === 'stop-incomplete' && message.execution.status !== 'paused-output-limit' ||
                            operation.type === 'interrupt-output-limit' &&
                            !['paused-output-limit', 'streaming'].includes(message.execution.status))
                            throw new Error(operation.type === 'stop-incomplete' ?
                                'Chat output is not paused' : 'Chat output is not active');
                        if (operation.type === 'interrupt-output-limit' && message.activity && operation.activity &&
                            JSON.stringify(operation.activity.events.slice(0, message.activity.events.length)) !==
                                JSON.stringify(message.activity.events)) throw new Error('Stale Chat activity');
                        messages[at] = parseChatMessage({ ...message, execution: { ...message.execution,
                            status: operation.type === 'stop-incomplete' ? 'stopped-incomplete' :
                                operation.type === 'interrupt-output-limit' && operation.cancelled ?
                                    'cancelled' : 'interrupted', finishedAt: now,
                            ...(operation.type === 'interrupt-output-limit' ? {
                                ...(!operation.cancelled ? { failure: operation.failure.slice(0, 1000),
                                    ...(operation.failureCode ? { failureCode: operation.failureCode } : {}),
                                    ...(operation.toolFailure ? { toolFailure: operation.toolFailure } : {}) } : {}),
                                ...(operation.sourceRefs ? { sourceRefs: operation.sourceRefs } : {}),
                                ...(operation.toolEvents ? { toolEvents: operation.toolEvents } : {}) } : {}) },
                            ...(operation.type === 'interrupt-output-limit' && operation.activity ?
                                { activity: operation.activity } : {}) });
                    }
                    return { ...c, lastInteractedAt: now, messages };
                }); break;
                case 'record-assistant-activity': update(c => {
                    const at = c.messages.findIndex(m => m.id === operation.messageId);
                    const message = c.messages[at];
                    if (!message || message.role !== 'assistant' ||
                        !['pending', 'streaming'].includes(message.execution.status))
                        throw new Error('Assistant execution is not active');
                    if (message.activity && (operation.activity.events.length <= message.activity.events.length ||
                        JSON.stringify(operation.activity.events.slice(0, message.activity.events.length)) !==
                            JSON.stringify(message.activity.events)))
                        throw new Error('Stale or out-of-order Chat activity');
                    const messages = [...c.messages];
                    messages[at] = parseChatMessage({ ...message, activity: operation.activity });
                    return { ...c, lastInteractedAt: now, messages };
                }); break;
                case 'finish-assistant': update(c => {
                    const at = c.messages.findIndex(m => m.id === operation.messageId);
                    const message = c.messages[at];
                    if (!message || message.role !== 'assistant' || !['pending', 'streaming'].includes(message.execution.status))
                        throw new Error('Assistant execution is not active');
                    if (message.execution.routingProvenance && operation.routingProvenance &&
                        JSON.stringify(message.execution.routingProvenance) !== JSON.stringify(operation.routingProvenance))
                        throw new Error('Assistant routing provenance is immutable');
                    if (message.execution.actualModel && operation.actualModel &&
                        (message.execution.actualModel.connectionId !== operation.actualModel.connectionId ||
                        message.execution.actualModel.providerId !== operation.actualModel.providerId))
                        throw new Error('Assistant model provenance is immutable');
                    const messages = [...c.messages];
                    if (operation.outcome !== 'complete' && operation.content)
                        throw new Error('Failed assistant cannot commit conversational content');
                    if (operation.outcome === 'complete' && operation.finishReason === 'length')
                        throw new Error('Output limit cannot complete an assistant answer');
                    const assessmentReplacement = operation.replaceVerifiedAssessmentPartial === true &&
                        operation.outcome === 'complete' && !!message.answerPartial &&
                        c.messages.slice(0, at).some(prior => prior.role === 'user' &&
                            prior.promptDraft?.userMessageId === prior.id &&
                            prior.content.startsWith('/prompt-ass '));
                    if (operation.replaceVerifiedAssessmentPartial && !assessmentReplacement)
                        throw new Error('Verified Assessment replacement requires an active named draft');
                    if (message.answerPartial && operation.outcome === 'complete' &&
                        !assessmentReplacement && !operation.content.startsWith(message.answerPartial.text))
                        throw new Error('Completed answer differs from saved partial');
                    if (message.activity && operation.activity &&
                        (operation.activity.events.length < message.activity.events.length ||
                            JSON.stringify(operation.activity.events.slice(0, message.activity.events.length)) !==
                                JSON.stringify(message.activity.events)))
                        throw new Error('Stale or out-of-order Chat activity');
                    // A successful stop promotes only the verified final output. Incomplete
                    // bytes are diagnostic state and must not survive as a second answer.
                    messages[at] = parseChatMessage({ ...message, content: operation.content,
                        ...(operation.outcome === 'complete' ? { answerPartial: undefined } : {}),
                        ...(operation.planningActivity ? { planningActivity: operation.planningActivity } : {}),
                        ...(operation.activity ? { activity: operation.activity } : {}), execution: {
                        ...message.execution, status: operation.outcome, actualModel: operation.actualModel ?? message.execution.actualModel,
                        routingProvenance: operation.routingProvenance ?? message.execution.routingProvenance,
                        finishedAt: now, ...(operation.contextUsage ? { contextUsage: operation.contextUsage } : {}),
                        ...(operation.tokenUsage ? { tokenUsage: operation.tokenUsage } : {}),
                        ...(operation.compaction ? { compaction: operation.compaction } : {}),
                        ...(operation.finishReason ? { finishReason: operation.finishReason } : {}),
                        ...(operation.sourceRefs ? { sourceRefs: operation.sourceRefs } : {}),
                        ...(operation.toolEvents ? { toolEvents: operation.toolEvents } : {}),
                        ...(operation.outcome === 'failed' ? { failure: operation.failure,
                            ...(operation.failureCode ? { failureCode: operation.failureCode } : {}),
                            ...(operation.toolFailure ? { toolFailure: operation.toolFailure } : {}) } : {}) } });
                    return { ...c, lastInteractedAt: now, messages };
                }); break;
                default: throw new Error('Invalid Chat operation');
            }
            const next = parseChatCollection({ schemaVersion: 1, revision: current.revision + 1, folders, chats });
            await this.write(root, next);
            for (const chatId of deletedChatIds) {
                const leaseFile = join(base, '.leases', `${chatId}.json`);
                if (await regular(leaseFile)) await rm(leaseFile);
                const staging = join(base, '.proposal-staging');
                if (await directory(staging)) for (const name of await readdir(staging)) {
                    if (!name.startsWith(`${chatId}.`) || !name.endsWith('.json')) continue;
                    const file = join(staging, name);
                    if (await regular(file)) await rm(file);
                }
            }
            this.emit(root, { revision: next.revision, kind: 'changed',
                ...('chatId' in operation ? { chatId: operation.chatId } : {}) });
            return next;
        });
    }
    /** The first model pass is durable only after this checked, write-once Chat mutation. */
    async recordPlanningActivity(root: string, chatId: string, messageId: string, leaseToken: string,
        activity: ChatPlanningActivity, expected?: { proposalId: string; status: 'pending' | 'approved' | 'failed'; digest?: string }): Promise<void> {
        await this.locked(root, async base => {
            const lease = await this.lease(base, chatId);
            if (!lease || !this.active(lease) || lease.token !== leaseToken) throw new Error('Chat ownership lease required');
            const current = await this.recover(root, base);
            const index = current.chats.findIndex(chat => chat.id === chatId);
            if (index < 0) throw new Error('Chat not found');
            const chat = current.chats[index];
            const at = chat.messages.findIndex(message => message.id === messageId);
            const message = chat.messages[at];
            if (!message || message.role !== 'assistant' || !['complete', 'failed', 'cancelled'].includes(message.execution.status) ||
                (expected ? message.planningActivity?.proposalId !== expected.proposalId ||
                    message.planningActivity.status !== expected.status ||
                    expected.digest !== undefined &&
                        (message.planningActivity.documentProposal?.digest ??
                            message.planningActivity.promptStackProposal?.digest) !== expected.digest :
                    !!message.planningActivity))
                throw new Error('Planning activity state changed');
            const messages = [...chat.messages];
            messages[at] = parseChatMessage({ ...message, planningActivity: activity });
            const now = new Date().toISOString();
            const chats = [...current.chats];
            chats[index] = parseChat({ ...chat, messages, revision: chat.revision + 1, updatedAt: now });
            const next = parseChatCollection({ ...current, chats, revision: current.revision + 1 });
            await this.write(root, next);
            this.emit(root, { revision: next.revision, kind: 'changed', chatId });
        });
    }
    /** Durable observation of a checked noncanonical stage. Never changes the decision owner. */
    async recordProposalProgress(root: string, chatId: string, messageId: string, leaseToken: string,
        progress: ChatProposalProgress): Promise<void> {
        await this.locked(root, async base => {
            const lease = await this.lease(base, chatId);
            if (!lease || !this.active(lease) || lease.token !== leaseToken) throw new Error('Chat ownership lease required');
            const current = await this.recover(root, base);
            const index = current.chats.findIndex(chat => chat.id === chatId);
            if (index < 0) throw new Error('Chat not found');
            const chat = current.chats[index];
            const at = chat.messages.findIndex(message => message.id === messageId);
            const message = chat.messages[at];
            if (!message || message.role !== 'assistant' ||
                message.proposalProgress && (message.proposalProgress.proposalId !== progress.proposalId ||
                    message.proposalProgress.root !== progress.root ||
                    message.proposalProgress.worktreeId !== progress.worktreeId ||
                    message.proposalProgress.ownerId !== progress.ownerId ||
                    message.proposalProgress.revision > progress.revision ||
                    message.proposalProgress.state === 'ready-for-review' &&
                        (progress.state !== 'ready-for-review' ||
                            message.proposalProgress.reviewDigest !== progress.reviewDigest)))
                throw new Error('Proposal progress changed');
            const messages = [...chat.messages];
            messages[at] = parseChatMessage({ ...message, proposalProgress: progress });
            const now = new Date().toISOString();
            const chats = [...current.chats];
            chats[index] = parseChat({ ...chat, messages, revision: chat.revision + 1, updatedAt: now });
            const next = parseChatCollection({ ...current, chats, revision: current.revision + 1 });
            await this.write(root, next);
            this.emit(root, { revision: next.revision, kind: 'changed', chatId });
        });
    }
    /** Updates the original assistant message; never stores a reusable offer or review token. */
    async recordRoadmapAction(root: string, chatId: string, messageId: string, leaseToken: string,
        action: ChatRoadmapAction, expected?: { offerId: string; status: ChatRoadmapAction['status'] }): Promise<void> {
        await this.locked(root, async base => {
            const lease = await this.lease(base, chatId);
            if (!lease || !this.active(lease) || lease.token !== leaseToken) throw new Error('Chat ownership lease required');
            const current = await this.recover(root, base);
            const index = current.chats.findIndex(chat => chat.id === chatId);
            if (index < 0) throw new Error('Chat not found');
            const chat = current.chats[index];
            const at = chat.messages.findIndex(message => message.id === messageId);
            const message = chat.messages[at];
            if (!message || message.role !== 'assistant' || message.execution.status !== 'complete' ||
                action.chatId !== chatId || (expected ? message.roadmapAction?.offerId !== expected.offerId ||
                    message.roadmapAction.status !== expected.status : !!message.roadmapAction))
                throw new Error('Roadmap action state changed');
            if (action.sourceMessageId !== undefined && action.sourceMessageId !== messageId ||
                action.sourceContentHash !== undefined && action.sourceContentHash !==
                    createHash('sha256').update(message.content).digest('hex'))
                throw new Error('Roadmap action source changed');
            const messages = [...chat.messages];
            messages[at] = parseChatMessage({ ...message, roadmapAction: action });
            const now = new Date().toISOString();
            const chats = [...current.chats];
            chats[index] = parseChat({ ...chat, messages, revision: chat.revision + 1, updatedAt: now });
            const next = parseChatCollection({ ...current, chats, revision: current.revision + 1 });
            await this.write(root, next);
            this.emit(root, { revision: next.revision, kind: 'changed', chatId });
        });
    }
    async claim(root: string, chatId: string, ownerId: string): Promise<ChatLeaseResult> {
        uuid(chatId);
        if (!ownerId.trim()) throw new Error('Invalid Chat owner');
        return this.locked(root, async base => {
            if (!(await this.recover(root, base)).chats.some(c => c.id === chatId)) throw new Error('Chat not found');
            const old = await this.lease(base, chatId);
            if (this.active(old)) return { acquired: false, ownerId: old.ownerId,
                retryAfterMs: Math.max(1, old.expiresAt - Date.now() + 10) };
            await directory(join(base, '.leases'), true);
            const token = randomUUID();
            await syncedJson(join(base, '.leases', `${chatId}.json`), { schemaVersion: 1, chatId, ownerId, token,
                pid: process.pid, expiresAt: Date.now() + leaseDuration, root: base });
            this.emit(root, { revision: (await this.raw(root)).revision, kind: 'lease-changed', chatId });
            return { acquired: true, token };
        });
    }
    async renew(root: string, chatId: string, token: string): Promise<void> {
        await this.locked(root, async base => {
            const lease = await this.lease(base, uuid(chatId));
            if (!lease || lease.token !== token || !this.active(lease)) throw new Error('Chat lease lost');
            await syncedJson(join(base, '.leases', `${chatId}.json`), { ...lease, expiresAt: Date.now() + leaseDuration });
        });
    }
    async release(root: string, chatId: string, token: string): Promise<void> {
        await this.locked(root, async base => {
            const lease = await this.lease(base, uuid(chatId));
            if (!lease || lease.token !== token) throw new Error('Chat lease lost');
            await rm(join(base, '.leases', `${chatId}.json`));
            this.emit(root, { revision: (await this.raw(root)).revision, kind: 'lease-changed', chatId });
        });
    }
    async publishDelta(root: string, chatId: string, messageId: string, executionId: string,
        sequence: number, delta: string, token: string): Promise<void> {
        const { base, exists } = await this.paths(root);
        if (!exists || !Number.isSafeInteger(sequence) || sequence < 0 || typeof delta !== 'string' ||
            !delta || delta.length > 65_536)
            throw new Error('Invalid Chat delta');
        const lease = await this.lease(base, uuid(chatId));
        if (!lease || !this.active(lease) || lease.token !== token) throw new Error('Chat ownership lease required');
        const snapshot = await this.read(root);
        const message = snapshot.chats.find(chat => chat.id === chatId)?.messages.find(item => item.id === messageId);
        if (!message || message.role !== 'assistant' || message.execution.id !== executionId ||
            message.execution.status !== 'streaming') throw new Error('Assistant execution is not streaming');
        this.emit(root, { revision: snapshot.revision, kind: 'assistant-delta', chatId,
            messageId, executionId, sequence, delta });
    }
    async publishReset(root: string, chatId: string, messageId: string, executionId: string,
        sequence: number, token: string): Promise<void> {
        const { base, exists } = await this.paths(root);
        if (!exists || !Number.isSafeInteger(sequence) || sequence < 0)
            throw new Error('Invalid Chat reset');
        const lease = await this.lease(base, uuid(chatId));
        if (!lease || !this.active(lease) || lease.token !== token) throw new Error('Chat ownership lease required');
        const snapshot = await this.read(root);
        const message = snapshot.chats.find(chat => chat.id === chatId)?.messages.find(item => item.id === messageId);
        if (!message || message.role !== 'assistant' || message.execution.id !== executionId ||
            message.execution.status !== 'streaming') throw new Error('Assistant execution is not streaming');
        this.emit(root, { revision: snapshot.revision, kind: 'assistant-reset', chatId,
            messageId, executionId, sequence });
    }
    async search(root: string, query: string, limit: number, excludeChatId?: string): Promise<ChatSearchHit[]> {
        const needle = query.trim().toLocaleLowerCase('en-US');
        if (!needle || needle.length > 200 || !Number.isSafeInteger(limit) || limit < 1 || limit > 50)
            throw new Error('Invalid Chat search request');
        if (excludeChatId) uuid(excludeChatId);
        const hits: ChatSearchHit[] = [];
        let scanned = 0;
        for (const chat of (await this.read(root)).chats.sort(compareChatsByInteraction)) {
            if (chat.id === excludeChatId) continue;
            if (++scanned > 5_000) return hits;
            const titleHit = chat.title.toLocaleLowerCase('en-US').includes(needle) && chat.messages.length > 0;
            if (titleHit) {
                const message = chat.messages[0];
                hits.push({ chatId: chat.id, messageId: message.id, title: chat.title,
                    excerpt: message.content.replace(/\s+/g, ' ').slice(0, 240), createdAt: message.createdAt });
                if (hits.length === limit) return hits;
            }
            for (const message of chat.messages) {
                // ponytail: a fixed scan budget keeps retrieval bounded; add an index only if archives outgrow it.
                if (++scanned > 5_000) return hits;
                if (titleHit && message === chat.messages[0]) continue;
                if (message.role === 'assistant' && message.execution.status !== 'complete') continue;
                const content = message.content.replace(/\s+/g, ' ');
                const at = content.toLocaleLowerCase('en-US').indexOf(needle);
                if (at < 0) continue;
                hits.push({ chatId: chat.id, messageId: message.id, title: chat.title,
                    excerpt: content.slice(Math.max(0, at - 60), Math.max(0, at - 60) + 240), createdAt: message.createdAt });
                if (hits.length === limit) return hits;
            }
        }
        return hits;
    }
}
