import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { link, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { RoadmapStore } from '../../packages/project-intelligence/lib/node/roadmap-store.js';
import { prepareDocumentationReview } from '../../packages/theia-extension/lib/node/documentation-review.js';
import { applyDocumentationProposal, readDocumentationApplications,
    reconcileDocumentationApplication } from '../../packages/theia-extension/lib/node/documentation-application.js';
import { HistoryBackend } from '../../packages/theia-extension/lib/node/history-backend.js';
import { ChatRepository } from '../../packages/chat/lib/node/chat-repository.js';
import { ChatBackend } from '../../packages/theia-extension/lib/node/chat-backend.js';
import { ChangeLockAuthority } from '../../packages/agent-core/lib/node/change-lock-authority.js';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
test('mixed documentation targets deny before any file or journal effect', async () => {
    const f = await fixture();
    const previous = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = f.root + '-config';
    try {
        await writeFile(join(f.root, 'docs', 'locked.md'), 'original');
        const proposal = await f.proposal([{ path: 'docs/free.md', after: 'free' },
            { path: 'docs/locked.md', after: 'changed' }]);
        await new ChangeLockAuthority().setExplicit(f.root, 'docs/locked.md', true, 0);
        await assert.rejects(applyDocumentationProposal(f.store, proposal, f.root, f.leaseToken), /CHANGE_LOCKED/);
        assert.equal(await readFile(join(f.root, 'docs', 'locked.md'), 'utf8'), 'original');
        assert.deepEqual(await readdir(join(f.root, 'docs')), ['locked.md']);
        assert.deepEqual(await readDocumentationApplications(f.root), []);
    } finally {
        if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
        else process.env.XDG_CONFIG_HOME = previous;
        await rm(f.root + '-config', { recursive: true, force: true });
        await rm(f.root, { recursive: true, force: true });
    }
});
async function fixture() {
    const root = await mkdtemp(join(tmpdir(), 'dope-doc-apply-'));
    await mkdir(join(root, 'docs'));
    const store = new RoadmapStore(), leaseToken = randomUUID();
    const proposal = (changes: { path: string; after: string }[]) => prepareDocumentationReview(store, {
        root, chatId: randomUUID(), messageId: randomUUID(), ownerId: 'developer-panel', leaseToken, changes });
    return { root, store, leaseToken, proposal };
}

test('one approved create/update set retains exact bytes, stable retry and one original History diff', async () => {
    const f = await fixture();
    try {
        await writeFile(join(f.root, 'docs', 'existing.md'), 'old\r\n');
        const proposal = await f.proposal([{ path: 'docs/existing.md', after: 'new\r\n' },
            { path: 'docs/created.txt', after: 'created\n' }]);
        await assert.rejects(applyDocumentationProposal(f.store, proposal, f.root, 'wrong lease'), /lease/i);
        await assert.rejects(applyDocumentationProposal(f.store, { ...proposal, digest: digest('tampered') },
            f.root, f.leaseToken), /stale/i);
        assert.deepEqual(await readDocumentationApplications(f.root), []);
        const result = await applyDocumentationProposal(f.store, proposal, f.root, f.leaseToken);
        assert.equal(result.status, 'complete');
        assert.deepEqual(result.effects.map(effect => effect.path), ['docs/existing.md', 'docs/created.txt']);
        assert.equal(await readFile(join(f.root, 'docs', 'existing.md'), 'utf8'), 'new\r\n');
        assert.equal(await readFile(join(f.root, 'docs', 'created.txt'), 'utf8'), 'created\n');
        const retry = await applyDocumentationProposal(f.store, proposal, f.root, f.leaseToken);
        assert.equal(retry.id, result.id);
        assert.deepEqual(retry.effects, result.effects);
        assert.equal((await readDocumentationApplications(f.root)).length, 1);
        await writeFile(join(f.root, 'docs', 'existing.md'), 'later editor change\n');
        const history = new HistoryBackend();
        const { projectHandle } = await history.attach(pathToFileURL(f.root).toString());
        const entry = (await history.read(projectHandle)).entries.find(item => item.source === 'documentation');
        assert.equal(entry?.sourceId, result.id);
        assert.equal(entry?.documentation?.changes.length, 2);
        assert.match(entry?.documentation?.changes[0].diff ?? '', /\+new/);
        assert.equal(entry?.documentation?.changes[0].afterHash, digest('new\r\n'));
        history.dispose();
    } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('stale, collision, foreign root, symlink and linked Roadmap source make zero effects', async () => {
    const f = await fixture();
    try {
        await writeFile(join(f.root, 'docs', 'current.md'), 'before');
        const stale = await f.proposal([{ path: 'docs/current.md', after: 'after' }]);
        await writeFile(join(f.root, 'docs', 'current.md'), 'concurrent editor');
        await assert.rejects(applyDocumentationProposal(f.store, stale, f.root, f.leaseToken), /stale/i);
        assert.equal(await readFile(join(f.root, 'docs', 'current.md'), 'utf8'), 'concurrent editor');
        const create = await f.proposal([{ path: 'docs/new.md', after: 'new' }]);
        await writeFile(join(f.root, 'docs', 'new.md'), 'collision');
        await assert.rejects(applyDocumentationProposal(f.store, create, f.root, f.leaseToken), /stale|unsafe/i);
        await assert.rejects(applyDocumentationProposal(f.store, create, '/tmp', f.leaseToken), /project/i);
        await rm(join(f.root, 'docs', 'new.md'));
        await symlink(join(f.root, 'docs', 'current.md'), join(f.root, 'docs', 'new.md'));
        await assert.rejects(applyDocumentationProposal(f.store, create, f.root, f.leaseToken), /stale|unsafe/i);
        assert.deepEqual(await readDocumentationApplications(f.root), []);
        const reviewed = await f.proposal([{ path: 'docs/other.md', after: 'other' }]);
        const index = await f.store.read(f.root);
        const linked = { read: async () => ({ ...index,
            linkedDocument: { path: 'docs/other.md', syncState: 'synced' } }) } as unknown as RoadmapStore;
        await assert.rejects(applyDocumentationProposal(linked, reviewed, f.root, f.leaseToken), /stale/i);
    } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('broker-read grounding source is immutable across review, reload and multi-file apply', async () => {
    const f = await fixture();
    try {
        const source = join(f.root, 'docs', 'current.md');
        const guidance = join(f.root, 'docs', 'guidance.md');
        await writeFile(source, 'source v1\n');
        await writeFile(guidance, 'project rule v1\n');
        const deps = async () => [
            { path: 'docs/current.md', contentHash: digest(await readFile(source, 'utf8')) },
            { path: 'docs/guidance.md', contentHash: digest(await readFile(guidance, 'utf8')) }];
        const make = async () => prepareDocumentationReview(f.store, {
            root: f.root, chatId: randomUUID(), messageId: randomUUID(), ownerId: 'developer-panel',
            leaseToken: f.leaseToken, changes: [
                { path: 'docs/one.md', after: 'one\n' }, { path: 'docs/two.md', after: 'two\n' }],
            dependencies: await deps() });
        const original = await make();
        assert.equal(original.dependencies.length, 2);
        assert.equal(original.dependencies[0].contentHash, digest('source v1\n'));
        await writeFile(source, 'source v2\n');
        const recoveredOriginal = JSON.parse(JSON.stringify(original)) as typeof original;
        await assert.rejects(applyDocumentationProposal(new RoadmapStore(), recoveredOriginal, f.root, f.leaseToken),
            /Grounding source changed: docs\/current\.md/);
        assert.deepEqual(await readDocumentationApplications(f.root), []);
        assert.deepEqual(await readdir(join(f.root, 'docs')).then(files => files.sort()),
            ['current.md', 'guidance.md']);
        assert.equal(digest(await readFile(source, 'utf8')), digest('source v2\n'));
        const history = new HistoryBackend();
        const { projectHandle } = await history.attach(pathToFileURL(f.root).toString());
        assert.equal((await history.read(projectHandle)).entries.filter(item => item.source === 'documentation').length, 0);
        history.dispose();
        const guidanceStale = await make();
        await writeFile(guidance, 'project rule v2\n');
        await assert.rejects(applyDocumentationProposal(f.store, guidanceStale, f.root, f.leaseToken),
            /Grounding source changed: docs\/guidance\.md/);
        assert.deepEqual(await readDocumentationApplications(f.root), []);
        const fresh = await make();
        const reloaded = JSON.parse(JSON.stringify(fresh)) as typeof fresh;
        assert.equal((await applyDocumentationProposal(new RoadmapStore(), reloaded, f.root, f.leaseToken)).status, 'complete');
        assert.equal(await readFile(join(f.root, 'docs', 'one.md'), 'utf8'), 'one\n');
        assert.equal(await readFile(join(f.root, 'docs', 'two.md'), 'utf8'), 'two\n');
    } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('removed, replaced, changed instructions and missing dependency snapshot fail closed', async () => {
    const f = await fixture();
    try {
        const source = join(f.root, 'docs', 'current.md');
        await writeFile(source, 'same bytes');
        const request = () => prepareDocumentationReview(f.store, { root: f.root,
            chatId: randomUUID(), messageId: randomUUID(), ownerId: 'developer-panel',
            leaseToken: f.leaseToken, changes: [{ path: 'docs/output.md', after: 'output' }],
            dependencies: [{ path: 'docs/current.md', contentHash: digest('same bytes') }] });
        const removed = await request();
        await rm(source);
        await assert.rejects(applyDocumentationProposal(f.store, removed, f.root, f.leaseToken), /Grounding source unavailable/);
        await writeFile(source, 'same bytes');
        const replaced = await request();
        await rename(source, join(f.root, 'docs', 'old.md'));
        await writeFile(source, 'same bytes');
        await assert.rejects(applyDocumentationProposal(f.store, replaced, f.root, f.leaseToken), /Grounding source changed/);
        const malformed = { ...replaced, dependencies: undefined } as unknown as typeof replaced;
        await assert.rejects(applyDocumentationProposal(f.store, malformed, f.root, f.leaseToken), /snapshot is missing/i);
        assert.deepEqual(await readDocumentationApplications(f.root), []);
        await assert.rejects(readFile(join(f.root, 'docs', 'output.md')), /ENOENT/);
    } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('concurrent publication attempts cannot bypass the one project application lock', async () => {
    const f = await fixture();
    try {
        await writeFile(join(f.root, 'docs', 'current.md'), 'basis');
        const make = () => prepareDocumentationReview(f.store, { root: f.root,
            chatId: randomUUID(), messageId: randomUUID(), ownerId: 'developer-panel',
            leaseToken: f.leaseToken, changes: [{ path: 'docs/output.md', after: 'approved' }],
            dependencies: [{ path: 'docs/current.md', contentHash: digest('basis') }] });
        const first = await make(), second = await make();
        const outcomes = await Promise.allSettled([
            applyDocumentationProposal(f.store, first, f.root, f.leaseToken),
            applyDocumentationProposal(f.store, second, f.root, f.leaseToken)]);
        assert.equal(outcomes.filter(item => item.status === 'fulfilled').length, 1);
        assert.equal(outcomes.filter(item => item.status === 'rejected').length, 1);
        assert.equal(await readFile(join(f.root, 'docs', 'output.md'), 'utf8'), 'approved');
        assert.equal((await readDocumentationApplications(f.root)).length, 1);
    } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('recovery distinguishes crash before effect from verified retained create and deduplicates restart', async () => {
    const f = await fixture();
    try {
        const proposal = await f.proposal([{ path: 'docs/new.md', after: 'approved bytes' }]);
        await mkdir(join(f.root, '.dope'));
        const directory = join(f.root, '.dope', 'documentation-applications');
        await mkdir(directory);
        const journal = { schemaVersion: 1, id: proposal.id, proposalDigest: proposal.digest, root: f.root,
            projectId: proposal.projectId, worktreeId: proposal.worktreeId, ownerId: proposal.ownerId,
            chatId: proposal.chatId, messageId: proposal.messageId, leaseDigest: proposal.leaseDigest,
            roadmapRevision: proposal.roadmapRevision, approvedAt: new Date().toISOString(),
            status: 'applying', effects: [], targets: proposal.targets };
        const file = join(directory, `${proposal.id}.json`);
        await writeFile(file, JSON.stringify(journal));
        const orphanedFirstWrite = join(directory, `${proposal.id}.${randomUUID()}.tmp`);
        await link(file, orphanedFirstWrite);
        const zero = await reconcileDocumentationApplication(f.root, proposal.id);
        assert.equal(zero?.status, 'failed');
        assert.deepEqual(await readDocumentationApplications(f.root), []);
        await rm(orphanedFirstWrite);
        await writeFile(file, JSON.stringify(journal));
        const staged = join(f.root, `docs/new.md.dope-${proposal.id}.stage`);
        await writeFile(staged, 'approved bytes');
        await link(staged, join(f.root, 'docs', 'new.md'));
        const beforeHistory = await readFile(file, 'utf8');
        const history = new HistoryBackend();
        const { projectHandle } = await history.attach(pathToFileURL(f.root).toString());
        assert.equal((await history.read(projectHandle)).entries.some(entry => entry.source === 'documentation'), false);
        assert.equal(await readFile(file, 'utf8'), beforeHistory);
        assert.equal(await readFile(staged, 'utf8'), 'approved bytes');
        history.dispose();
        const retained = await reconcileDocumentationApplication(f.root, proposal.id);
        assert.equal(retained?.status, 'complete');
        assert.equal(retained?.effects.length, 1);
        assert.equal(retained?.effects[0].appliedAt, null);
        const again = await reconcileDocumentationApplication(f.root, proposal.id);
        assert.deepEqual(again, retained);
        assert.equal((await readDocumentationApplications(f.root)).length, 1);
    } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('update interruption restores an absent name, then records only a verified retained subset', async () => {
    const f = await fixture();
    try {
        await writeFile(join(f.root, 'docs', 'first.md'), 'before');
        const proposal = await f.proposal([{ path: 'docs/first.md', after: 'approved' },
            { path: 'docs/second.md', after: 'not yet applied' }]);
        await mkdir(join(f.root, '.dope'));
        const directory = join(f.root, '.dope', 'documentation-applications');
        await mkdir(directory);
        const journal = { schemaVersion: 1, id: proposal.id, proposalDigest: proposal.digest, root: f.root,
            projectId: proposal.projectId, worktreeId: proposal.worktreeId, ownerId: proposal.ownerId,
            chatId: proposal.chatId, messageId: proposal.messageId, leaseDigest: proposal.leaseDigest,
            roadmapRevision: proposal.roadmapRevision, approvedAt: new Date().toISOString(),
            status: 'applying', effects: [], targets: proposal.targets };
        const file = join(directory, `${proposal.id}.json`);
        const source = join(f.root, 'docs', 'first.md');
        const staged = `${source}.dope-${proposal.id}.stage`;
        const backup = `${source}.dope-${proposal.id}.backup`;
        await writeFile(file, JSON.stringify(journal));
        await writeFile(staged, 'approved');
        await rename(source, backup);
        const restored = await reconcileDocumentationApplication(f.root, proposal.id);
        assert.equal(restored?.status, 'failed');
        assert.equal(await readFile(source, 'utf8'), 'before');
        assert.deepEqual(await readDocumentationApplications(f.root), []);
        await writeFile(file, JSON.stringify(journal));
        await writeFile(staged, 'approved');
        await rename(source, backup);
        await link(staged, source);
        const partial = await reconcileDocumentationApplication(f.root, proposal.id);
        assert.equal(partial?.status, 'partial');
        assert.deepEqual(partial?.effects.map(effect => effect.path), ['docs/first.md']);
        assert.equal(partial?.effects[0].appliedAt, null);
        assert.equal(await readFile(source, 'utf8'), 'approved');
        assert.equal((await readDocumentationApplications(f.root)).length, 1);
        const repeat = await reconcileDocumentationApplication(f.root, proposal.id);
        assert.deepEqual(repeat?.effects, partial?.effects);
    } finally { await rm(f.root, { recursive: true, force: true }); }
});

test('Chat backend requires a distinct exact developer approval and consumes it once', async () => {
    const f = await fixture();
    const repository = new ChatRepository();
    const backend = new ChatBackend(repository, { notifyChatEvent() {} }, undefined, undefined,
        undefined, undefined, undefined, undefined, undefined, f.store);
    try {
        const { projectHandle } = await backend.attach(pathToFileURL(f.root).toString());
        const chatId = randomUUID(), userId = randomUUID(), messageId = randomUUID();
        let state = await backend.mutate({ projectHandle, expectedRevision: 0,
            operation: { type: 'create-chat', id: chatId, folderPath: '' } });
        const lease = await backend.claim({ projectHandle, chatId, ownerId: 'developer-panel' });
        if (!lease.acquired) throw new Error('Chat lease unavailable');
        state = await repository.mutate(f.root, state.revision, { type: 'append-user', chatId,
            message: { schemaVersion: 1, id: userId, role: 'user', createdAt: new Date().toISOString(),
                content: 'Review the documentation decision', contextRefs: [] } }, lease.token);
        const startedAt = new Date().toISOString();
        state = await repository.mutate(f.root, state.revision, { type: 'begin-assistant', chatId,
            message: { schemaVersion: 1, id: messageId, role: 'assistant', content: '', createdAt: startedAt,
                execution: { schemaVersion: 1, id: randomUUID(), status: 'pending',
                    selectedModel: { connectionId: 'local', modelId: 'exact' }, startedAt } } }, lease.token);
        state = await repository.mutate(f.root, state.revision, { type: 'start-assistant', chatId, messageId,
            actualModel: { schemaVersion: 1, connectionId: 'local', modelId: 'exact', providerId: 'test', modelLabel: 'Exact' } }, lease.token);
        await repository.mutate(f.root, state.revision, { type: 'finish-assistant', chatId, messageId,
            outcome: 'complete', content: 'Reviewed decision' }, lease.token);
        const proposal = await backend.reviewDocumentation(projectHandle, chatId, lease.token, messageId,
            [{ path: 'docs/decision.md', after: '# Decision\n' }]);
        const inspected = await backend.inspectDocumentation(projectHandle, chatId, lease.token,
            proposal.id, proposal.digest);
        assert.equal(inspected.status, 'applicable');
        assert.equal(inspected.projectRoot, f.root);
        assert.equal(inspected.proposal.id, proposal.id);
        assert.equal(inspected.proposal.digest, proposal.digest);
        await assert.rejects(backend.inspectDocumentation(projectHandle, chatId, 'foreign',
            proposal.id, proposal.digest), /ownership/i);
        await assert.rejects(backend.inspectDocumentation(projectHandle, chatId, lease.token,
            proposal.id, digest('wrong')), /Exact/i);
        assert.equal((await readDocumentationApplications(f.root)).length, 0);
        await assert.rejects(backend.applyDocumentation(projectHandle, chatId, 'wrong', proposal.id, proposal.digest), /ownership/i);
        await assert.rejects(backend.applyDocumentation(projectHandle, chatId, lease.token, proposal.id, digest('wrong')), /Exact/i);
        assert.equal((await readDocumentationApplications(f.root)).length, 0);
        await backend.release(projectHandle, chatId, lease.token);
        const reclaimed = await backend.claim({ projectHandle, chatId, ownerId: 'developer-panel' });
        if (!reclaimed.acquired) throw new Error('Same owner could not reclaim Chat');
        const pending = (await backend.get(projectHandle, chatId))!.messages.find(message => message.id === messageId);
        const renewed = pending?.role === 'assistant' ? pending.planningActivity?.documentProposal : undefined;
        assert.ok(renewed);
        assert.equal(pending?.role === 'assistant' && pending.planningActivity?.status, 'pending');
        assert.equal(renewed.id, proposal.id);
        assert.notEqual(renewed.digest, proposal.digest);
        await assert.rejects(backend.inspectDocumentation(projectHandle, chatId, reclaimed.token,
            proposal.id, proposal.digest), /Exact/i);
        assert.equal((await backend.inspectDocumentation(projectHandle, chatId, reclaimed.token,
            renewed.id, renewed.digest)).status, 'applicable');
        assert.deepEqual(renewed.targets, proposal.targets);
        assert.equal((await readDocumentationApplications(f.root)).length, 0);
        await assert.rejects(backend.applyDocumentation(projectHandle, chatId, reclaimed.token,
            proposal.id, proposal.digest), /Exact/i);
        const result = await backend.applyDocumentation(projectHandle, chatId, reclaimed.token,
            renewed.id, renewed.digest);
        assert.equal(result.status, 'complete');
        assert.equal((await backend.inspectDocumentation(projectHandle, chatId, reclaimed.token,
            renewed.id, renewed.digest)).status, 'stale');
        assert.equal(await readFile(join(f.root, 'docs', 'decision.md'), 'utf8'), '# Decision\n');
        await assert.rejects(backend.applyDocumentation(projectHandle, chatId, reclaimed.token, renewed.id, renewed.digest), /Exact/i);
        assert.equal((await readDocumentationApplications(f.root)).length, 1);
        const saved = (await repository.read(f.root)).chats[0].messages.find(message => message.id === messageId);
        assert.equal(saved?.role === 'assistant' && saved.planningActivity?.status, 'applied');
        const history = new HistoryBackend();
        const attached = await history.attach(pathToFileURL(f.root).toString());
        const entry = (await history.read(attached.projectHandle)).entries.find(item => item.source === 'documentation');
        assert.equal(entry?.availability, 'available');
        assert.deepEqual(entry?.owner, { kind: 'chat', chatId });
        assert.match(entry?.documentation?.changes[0].diff ?? '', /\+# Decision/);
        history.dispose();
        await backend.release(projectHandle, chatId, reclaimed.token);
    } finally { backend.dispose(); await rm(f.root, { recursive: true, force: true }); }
});

test('recovery preserves a concurrent editor collision after an update was moved aside', async () => {
    const f = await fixture();
    try {
        const source = join(f.root, 'docs', 'current.md');
        await writeFile(source, 'reviewed before');
        const proposal = await f.proposal([{ path: 'docs/current.md', after: 'approved after' }]);
        await mkdir(join(f.root, '.dope'));
        const directory = join(f.root, '.dope', 'documentation-applications');
        await mkdir(directory);
        const journal = { schemaVersion: 1, id: proposal.id, proposalDigest: proposal.digest, root: f.root,
            projectId: proposal.projectId, worktreeId: proposal.worktreeId, ownerId: proposal.ownerId,
            chatId: proposal.chatId, messageId: proposal.messageId, leaseDigest: proposal.leaseDigest,
            roadmapRevision: proposal.roadmapRevision, approvedAt: new Date().toISOString(),
            status: 'applying', effects: [], targets: proposal.targets };
        await writeFile(join(directory, `${proposal.id}.json`), JSON.stringify(journal));
        const backup = `${source}.dope-${proposal.id}.backup`;
        const staged = `${source}.dope-${proposal.id}.stage`;
        await writeFile(staged, 'approved after');
        await rename(source, backup);
        await writeFile(source, 'concurrent editor');
        const result = await reconcileDocumentationApplication(f.root, proposal.id);
        assert.equal(result?.status, 'uncertain');
        assert.deepEqual(result?.effects, []);
        assert.equal(await readFile(source, 'utf8'), 'concurrent editor');
        assert.equal(await readFile(backup, 'utf8'), 'reviewed before');
        assert.deepEqual(await readDocumentationApplications(f.root), []);
    } finally { await rm(f.root, { recursive: true, force: true }); }
});
