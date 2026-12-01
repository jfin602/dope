import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, rename, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve, sep } from 'node:path';

type Registry = { version: 1; project: string; revision: number; explicit: string[] };
export type ChangeLockState = { revision: number; explicit: boolean; inheritedFrom?: string };
const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'ENOENT';
const within = (parent: string, child: string): boolean => child === parent || child.startsWith(parent + '/');
const configDirectory = (): string => join(process.env.XDG_CONFIG_HOME && isAbsolute(process.env.XDG_CONFIG_HOME) ?
    process.env.XDG_CONFIG_HOME : join(homedir(), '.config'), 'dope', 'change-locks');

/** Backend-only authority. Mutation owners must hold withMutation through the filesystem effect. */
export class ChangeLockAuthority {
    private static readonly processes = new Map<string, Set<AbortController>>();
    constructor(readonly directory = configDirectory()) {}

    private async project(root: string): Promise<{ key: string; identity: string; root: string }> {
        if (!isAbsolute(root) || resolve(root) !== root || root === dirname(root) || root.includes('\0') ||
            await realpath(root) !== root) throw new Error('Unsafe change-lock project root');
        const info = await stat(root);
        if (!info.isDirectory()) throw new Error('Change-lock project root is not a directory');
        const storage = resolve(this.directory);
        if (storage === root || storage.startsWith(root + sep) || root.startsWith(storage + sep))
            throw new Error('Change-lock storage overlaps the project');
        return { root, key: createHash('sha256').update(root).digest('hex'),
            identity: createHash('sha256').update(`${root}\0${info.dev}\0${info.ino}`).digest('hex') };
    }

    private async assertProject(project: { identity: string; root: string }): Promise<void> {
        if ((await this.project(project.root)).identity !== project.identity)
            throw new Error('Change-lock project identity changed');
    }

    private async path(root: string, input: string, requireExisting = false): Promise<string> {
        if (typeof input !== 'string' || !input || input.includes('\0') || input.includes('\\') ||
            isAbsolute(input) || input.split('/').some(part => !part || part === '.' || part === '..'))
            throw new Error('Unsafe change-lock path');
        let cursor = root;
        const parts = input.split('/');
        for (let i = 0; i < parts.length; i++) {
            cursor = join(cursor, parts[i]);
            const info = await lstat(cursor).catch(error => { if (missing(error)) return undefined; throw error; });
            if (!info) {
                if (requireExisting) throw new Error('Change-lock target does not exist');
                continue;
            }
            if (info.isSymbolicLink() || i < parts.length - 1 && !info.isDirectory())
                throw new Error('Unsafe change-lock alias');
        }
        return input;
    }

    private async storage(key: string): Promise<{ file: string; marker: string; mutex: string }> {
        await mkdir(this.directory, { recursive: true, mode: 0o700 });
        const info = await lstat(this.directory);
        if (!info.isDirectory() || info.isSymbolicLink() || info.mode & 0o022 ||
            await realpath(this.directory) !== resolve(this.directory)) throw new Error('Unsafe change-lock storage');
        return { file: join(this.directory, `${key}.json`), marker: join(this.directory, `${key}.initialized`),
            mutex: join(this.directory, `${key}.mutex`) };
    }

    private async readFile(path: string): Promise<string | undefined> {
        try {
            const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
            try {
                const info = await handle.stat();
                if (!info.isFile() || info.nlink !== 1 || info.size > 128 * 1024 || info.mode & 0o022)
                    throw new Error('Unsafe change-lock state');
                return await handle.readFile('utf8');
            } finally { await handle.close(); }
        } catch (error) { if (missing(error)) return undefined; throw error; }
    }

    private async current(key: string, identity: string): Promise<Registry> {
        const { file, marker } = await this.storage(key);
        const [bytes, established] = await Promise.all([this.readFile(file), this.readFile(marker)]);
        if (bytes === undefined) {
            if (established !== undefined) throw new Error('Missing established change-lock registry');
            return { version: 1, project: identity, revision: 0, explicit: [] };
        }
        if (established !== '1\n') throw new Error('Missing or corrupt change-lock marker');
        let value: unknown;
        try { value = JSON.parse(bytes); } catch { throw new Error('Corrupt change-lock registry'); }
        const entry = value as Partial<Registry>;
        if (!entry || entry.version !== 1 || entry.project !== identity ||
            !Number.isSafeInteger(entry.revision) || entry.revision! < 1 || !Array.isArray(entry.explicit) ||
            entry.explicit.length > 4096 || entry.explicit.some(path => typeof path !== 'string' ||
                !path || isAbsolute(path) || path.includes('\\') || path.split('/').some(part => !part || part === '.' || part === '..')) ||
            new Set(entry.explicit).size !== entry.explicit.length)
            throw new Error('Corrupt change-lock registry');
        return entry as Registry;
    }

    private async publish(key: string, next: Registry): Promise<void> {
        const { file, marker } = await this.storage(key);
        if (await this.readFile(marker) === undefined) {
            const handle = await open(marker, 'wx', 0o600);
            try { await handle.writeFile('1\n'); await handle.sync(); } finally { await handle.close(); }
        }
        const temporary = `${file}.${randomUUID()}.tmp`;
        try {
            const handle = await open(temporary, 'wx', 0o600);
            try { await handle.writeFile(`${JSON.stringify(next)}\n`); await handle.sync(); }
            finally { await handle.close(); }
            await rename(temporary, file);
            const folder = await open(this.directory, 'r');
            try { await folder.sync(); } finally { await folder.close(); }
        } finally { await rm(temporary, { force: true }); }
    }

    private async synchronized<T>(key: string, work: () => Promise<T>, stopProcesses = false): Promise<T> {
        const { mutex } = await this.storage(key);
        let handle: Awaited<ReturnType<typeof open>> | undefined;
        for (let i = 0; i < 300; i++) {
            if (stopProcesses) for (const process of ChangeLockAuthority.processes.get(key) ?? []) process.abort();
            try {
                handle = await open(mutex, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
                break;
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
                await new Promise(done => setTimeout(done, 10));
            }
        }
        if (!handle) throw new Error('Change-lock authority busy; inspect state');
        try { return await work(); }
        finally {
            const inode = (await handle.stat()).ino;
            await handle.close();
            if ((await lstat(mutex)).ino !== inode) throw new Error('Change-lock mutex changed; inspect state');
            await rm(mutex);
        }
    }

    async read(root: string, input: string): Promise<ChangeLockState> {
        const project = await this.project(root);
        return this.synchronized(project.key, async () => {
            await this.assertProject(project);
            const path = await this.path(root, input);
            const registry = await this.current(project.key, project.identity);
            const inheritedFrom = registry.explicit.filter(lock => lock !== path && within(lock, path))
                .sort((a, b) => b.length - a.length)[0];
            return { revision: registry.revision, explicit: registry.explicit.includes(path), inheritedFrom };
        });
    }

    /** Call only from a trusted developer control, never from a model-callable tool. */
    async setExplicit(root: string, input: string, locked: boolean, expectedRevision: number): Promise<ChangeLockState> {
        const project = await this.project(root);
        return this.synchronized(project.key, async () => {
            await this.assertProject(project);
            const path = await this.path(root, input, locked);
            const registry = await this.current(project.key, project.identity);
            if (registry.revision !== expectedRevision) throw new Error('Stale change-lock revision');
            if (registry.revision === Number.MAX_SAFE_INTEGER) throw new Error('Change-lock revision exhausted');
            const explicit = locked ? [...new Set([...registry.explicit, path])] : registry.explicit.filter(item => item !== path);
            if (explicit.length === registry.explicit.length && explicit.every(item => registry.explicit.includes(item)))
                return this.readState(registry, path);
            const next = { ...registry, revision: registry.revision + 1, explicit: explicit.sort() };
            await this.publish(project.key, next);
            return this.readState(next, path);
        }, true);
    }

    /** A lock change aborts and reaps the entire process group before its registry write. */
    async withProcessView<T>(root: string, run: (locks: readonly string[], signal: AbortSignal) => Promise<T>): Promise<T> {
        const project = await this.project(root);
        const controller = new AbortController();
        const active = ChangeLockAuthority.processes.get(project.key) ?? new Set<AbortController>();
        active.add(controller);
        ChangeLockAuthority.processes.set(project.key, active);
        try {
            return await this.synchronized(project.key, async () => {
                if (controller.signal.aborted) throw new Error('Change-lock process view cancelled');
                await this.assertProject(project);
                const registry = await this.current(project.key, project.identity);
                return run(registry.explicit, controller.signal);
            });
        } finally {
            active.delete(controller);
            if (!active.size) ChangeLockAuthority.processes.delete(project.key);
        }
    }

    private readState(registry: Registry, path: string): ChangeLockState {
        const inheritedFrom = registry.explicit.filter(lock => lock !== path && within(lock, path))
            .sort((a, b) => b.length - a.length)[0];
        return { revision: registry.revision, explicit: registry.explicit.includes(path), inheritedFrom };
    }

    private async inodes(root: string, path: string): Promise<Set<string>> {
        const found = new Set<string>();
        const visit = async (current: string): Promise<void> => {
            const info = await lstat(current).catch(error => { if (missing(error)) return undefined; throw error; });
            if (!info) return;
            if (info.isSymbolicLink()) throw new Error('Unsafe change-lock alias');
            found.add(`${info.dev}:${info.ino}`);
            if (found.size > 100_000) throw new Error('Change-lock tree too large to verify safely');
            if (info.isDirectory()) for (const name of await readdir(current)) await visit(join(current, name));
        };
        await visit(join(root, path));
        return found;
    }

    /** Hold this guard across the actual effect; include both endpoints for moves and replacements. */
    async withMutation<T>(root: string, paths: readonly string[], effect: () => Promise<T>): Promise<T> {
        if (!paths.length) throw new Error('Change-lock mutation requires affected paths');
        const project = await this.project(root);
        return this.synchronized(project.key, async () => {
            await this.assertProject(project);
            const registry = await this.current(project.key, project.identity);
            for (const input of paths) {
                if (input === '') {
                    if (registry.explicit.length) throw new Error('CHANGE_LOCKED: project root');
                    continue;
                }
                const path = await this.path(root, input);
                for (const lock of registry.explicit) {
                    if (within(lock, path) || within(path, lock))
                        throw new Error(`CHANGE_LOCKED: ${path}`);
                    await this.path(root, lock);
                    const [target, protectedInodes] = await Promise.all([
                        this.inodes(root, path), this.inodes(root, lock)]);
                    if ([...target].some(inode => protectedInodes.has(inode))) throw new Error(`CHANGE_LOCKED: ${path}`);
                }
            }
            return effect();
        });
    }

    /** Native IDE paths have no supplied project identity. Guard every possible canonical root. */
    async withAbsoluteMutation<T>(paths: readonly string[], effect: () => Promise<T>): Promise<T> {
        if (!paths.length || paths.some(path => !isAbsolute(path) || resolve(path) !== path || path.includes('\0')))
            throw new Error('Unsafe native mutation path');
        const storage = resolve(this.directory);
        if (paths.some(path => path === storage || path.startsWith(storage + sep) || storage.startsWith(path + sep)))
            throw new Error('Change-lock registry is not an IDE mutation target');
        let visited = 0;
        const rejectAliases = async (path: string): Promise<void> => {
            const info = await lstat(path).catch(error => { if (missing(error)) return undefined; throw error; });
            if (!info) return;
            if (++visited > 100_000) throw new Error('Native mutation tree too large to verify safely');
            if (info.isSymbolicLink() || info.isFile() && info.nlink !== 1)
                throw new Error('Unsafe native mutation alias');
            if (info.isDirectory()) for (const name of await readdir(path)) await rejectAliases(join(path, name));
        };
        for (const path of paths) await rejectAliases(path);
        const candidates = new Map<string, string[]>();
        for (const path of paths) {
            for (let root = path; root !== dirname(root); root = dirname(root)) {
                const info = await lstat(root).catch(error => { if (missing(error)) return undefined; throw error; });
                if (!info) continue;
                if (info.isSymbolicLink()) throw new Error('Unsafe native mutation alias');
                if (!info.isDirectory()) continue;
                if (root === storage || root.startsWith(storage + sep) || storage.startsWith(root + sep)) continue;
                const relativePath = path === root ? '' : path.slice(root.length + 1).split(sep).join('/');
                const affected = candidates.get(root) ?? [];
                affected.push(relativePath);
                candidates.set(root, affected);
            }
        }
        const roots = [...candidates.keys()].sort((a, b) => a.length - b.length || a.localeCompare(b));
        const guard = (at: number): Promise<T> => at === roots.length ? effect() :
            this.withMutation(roots[at], candidates.get(roots[at])!, () => guard(at + 1));
        return guard(0);
    }
}
