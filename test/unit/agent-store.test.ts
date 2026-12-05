import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, readdir, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { AgentStore, AGENT_EVENT_LIMIT, AGENT_EVENT_PAGE_LIMIT } from '../../packages/agent-core/lib/node/agent-store.js';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { parseWorkSession } from '../../packages/agent-core/lib/work-session.js';
import { AgentRuntimeBackend } from '../../packages/theia-extension/lib/node/agent-runtime-backend.js';
import { ChangeLockAuthority } from '../../packages/agent-core/lib/node/change-lock-authority.js';
import { recordContextRequest, recordContextUsage } from '../../packages/agent-core/lib/context-utilization.js';

const at = '2026-10-05T12:00:00Z';
const later = '2026-10-05T12:00:01Z';
const task = (id = 'task-1') => ({ version: 1, id, createdAt: at, objective: 'Edit one file',
    instructions: 'Edit src/a.ts and run tests', projectRoot: '.', modelPolicy: { kind: 'follow-coding-agent' },
    controls: {}, authority: { profile: 'phase-8b-project' },
    completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' } });
const run = (id = 'run-1', taskId = 'task-1') => ({ version: 1, id, taskId, status: 'pending',
    grantId: 'grant-1', grantRevision: 0, requestedPolicy: { kind: 'follow-coding-agent' },
    projectRoot: '.', createdAt: at, changedFiles: [], validationResults: [] });
const event = (sequence: number, summary = 'Started') => ({ version: 1, runId: 'run-1', sequence,
    at: later, kind: 'message', summary });

async function folders(work: (a: string, b: string) => Promise<void>) {
    const base = await mkdtemp(join(tmpdir(), 'dope-agent-store-'));
    const a = join(base, 'a'), b = join(base, 'b');
    try { await mkdir(a); await mkdir(b); await work(a, b); } finally { await rm(base, { recursive: true, force: true }); }
}

test('per-context provider peaks persist after 64 detailed requests', async () => folders(async (root, sibling) => {
    const store = new AgentStore(new ChangeLockAuthority(join(sibling, 'registry')));
    await store.createTask(root, task());
    const pending = await store.createRun(root, run());
    const active = await store.updateRun(root, pending, { ...pending, status: 'running', startedAt: later });
    let summaries: any[] = [];
    for (let index = 1; index <= 70; index++) {
        const metric = { requestIndex: index, contextId: index <= 35 ? 'context-one' : 'context-two',
            phase: index <= 35 ? 'research-planning' : 'implementation', contextWindow: 8192,
            reservedOutputTokens: index === 70 ? 2048 : 1024,
            effectiveInputLimit: index === 70 ? 6144 : 7168 } as const;
        summaries = recordContextRequest(summaries, metric);
        summaries = recordContextUsage(summaries, metric.contextId, metric, later, index === 69 ? 'unavailable' :
            'provider-reported', index === 70 ? 5000 : index === 69 ? undefined : index * 20);
    }
    const saved = await store.updateRun(root, active, { ...active, contextUtilization: summaries });
    const reopened = await new AgentStore(new ChangeLockAuthority(join(sibling, 'registry'))).readRun(root, saved.id);
    assert.equal(reopened?.contextUtilization?.length, 2);
    assert.equal(reopened.contextUtilization[0].observedRequests, 35);
    assert.equal(reopened.contextUtilization[1].observedRequests, 35);
    assert.equal(reopened.contextUtilization[1].peakRequestIndex, 70);
    assert.equal(reopened.contextUtilization[1].peakInputTokens, 5000);
    assert.equal(reopened.contextUtilization[1].peakUtilization, 100 * 5000 / 6144);
    assert.equal(reopened.contextUtilization[1].minimumHeadroom, 1144);
    assert.equal(reopened.contextUtilization[1].unavailableRequests, 1);
    assert.equal(reopened.contextUtilization[1].reportedRequests, 34);
    await assert.rejects(store.updateRun(root, saved, { ...saved, contextUtilization: [] }),
        /Immutable AgentRun evidence/);
}));

test('internal Agent records continue under an agent change lock', async () => folders(async (root, sibling) => {
    const locks = new ChangeLockAuthority(join(sibling, 'registry'));
    const store = new AgentStore(locks);
    await store.createTask(root, task('one'));
    const dir = join(root, '.dope/agent/tasks');
    const state = await locks.setExplicit(root, '.dope/agent/tasks', true, 0);
    const original = await readFile(join(dir, 'one.json'));
    await store.createTask(root, task('two'));
    assert.deepEqual(await readFile(join(dir, 'one.json')), original);
    assert.equal((await readdir(dir)).includes('two.json'), true);
    await locks.setExplicit(root, '.dope/agent/tasks', false, state.revision);
    const parent = await locks.setExplicit(root, '.dope/agent', true, state.revision + 1);
    await store.createTask(root, task('three'));
    assert.equal((await readdir(dir)).includes('three.json'), true);
    await locks.setExplicit(root, '.dope/agent', false, parent.revision);
}));

test('internal Agent persistence does not hold the change-lock mutex', async () => folders(async (root, sibling) => {
    const locks = new ChangeLockAuthority(join(sibling, 'registry'));
    const store = new AgentStore(locks);
    await store.createTask(root, task('one'));
    let reached!: () => void, resume!: () => void;
    const atEffect = new Promise<void>(resolve => { reached = resolve; });
    const continueEffect = new Promise<void>(resolve => { resume = resolve; });
    const atomic = (store as any).atomic.bind(store);
    (store as any).atomic = async (...args: unknown[]) => {
        reached();
        await continueEffect;
        return atomic(...args);
    };
    const order: string[] = [];
    const writing = store.createTask(root, task('two')).then(() => { order.push('write'); });
    await atEffect;
    const locking = locks.setExplicit(root, '.dope/agent/tasks', true, 0).then(() => { order.push('lock'); });
    assert.equal(await Promise.race([locking.then(() => true), new Promise<boolean>(resolve => setTimeout(() => resolve(false), 100))]), true);
    resume();
    await Promise.all([writing, locking]);
    assert.deepEqual(order, ['lock', 'write']);
    const dir = join(root, '.dope/agent/tasks');
    const before = await readdir(dir);
    await store.createTask(root, task('three'));
    assert.deepEqual(await readdir(dir), [...before, 'three.json'].sort());
}));

test('new Work segments seal the task/run mode; legacy reads remain unchanged', async () => folders(async a => {
    const locks = new ChangeLockAuthority(join(a, '..', 'policy'));
    await writeFile(join(a, 'protected.txt'), 'original');
    await locks.setExplicit(a, 'protected.txt', true, 0);
    const store = new AgentStore(locks);
    for (const mode of ['direct', 'isolated']) {
        const taskId = `${mode}-task`, runId = `${mode}-run`, grantId = `${mode}-grant`;
        const chosenTask = { ...task(taskId), executionMode: mode };
        await store.createTask(a, chosenTask as any);
        const pending: any = { ...run(runId, taskId), createdAt: later, grantId, executionMode: mode,
            ...(mode === 'direct' ? { directJournal: { id: `${mode}-journal`,
                path: `.dope/agent/direct-journals/${mode}-journal.json` }, directApplied: [] } : {}) };
        await store.createRun(a, pending);
        const running = { ...pending, status: 'running', startedAt: later,
            basis: { head: 'a'.repeat(40), clean: true },
            provenance: { version: 1, connectionId: 'local', modelId: 'fixture',
                providerId: 'local', runtimeKind: 'local', adapterId: 'pi-local-work' } };
        await store.updateRun(a, pending, running);
        const segment = { runId, taskId, grantId, grantRevision: 0, basisHead: 'a'.repeat(40),
            startedAt: later, executionMode: mode };
        const session: any = { version: 1, id: runId, taskId, runId, createdAt: later,
            grantId, grantRevision: 0, connectionId: 'local', modelId: 'fixture',
            toolSelectionHash: 'a'.repeat(64), sandboxHash: 'b'.repeat(64),
            permissionCeiling: createDefaultExecutionGrant({ id: grantId, revision: 0,
                taskId, acceptedAt: later }).permissions,
            status: 'running', revision: 0, messages: [], segments: [segment] };
        assert.throws(() => parseWorkSession({ ...session,
            segments: [{ ...segment, executionMode: 'forged' }] }), /executionMode|Expected|Invalid/);
        await assert.rejects(store.createWorkSession(a, { ...session,
            segments: [{ ...segment, executionMode: mode === 'direct' ? 'isolated' : 'direct' }] }),
        /does not match active run/);
        await assert.rejects(store.createWorkSession(a, { ...session,
            segments: [{ ...segment, taskId: 'forged-task' }] }), /segment order|active run/);
        await assert.rejects(store.createWorkSession(a, { ...session,
            segments: [{ ...segment, executionMode: undefined }] }), /does not match active run/);
        const saved = await store.createWorkSession(a, session);
        assert.equal(saved.lockPolicy?.revision, 1);
        assert.deepEqual(saved.lockPolicy?.explicit, ['protected.txt']);
        await assert.rejects(new ChangeLockAuthority(join(a, '..', 'policy'))
            .setExplicit(a, 'protected.txt', false, 1), /CHANGE_LOCK_WORK_ACTIVE/);
        assert.equal((await store.readWorkSession(a, runId))?.segments[0].executionMode, mode);
        await assert.rejects(store.updateRun(a, running, { ...running,
            executionMode: mode === 'direct' ? 'isolated' : 'direct' }),
        /Direct journal|Agent run|direct|Invalid|Immutable/);
        await assert.rejects(store.updateWorkSession(a, saved, { ...saved, revision: 1,
            segments: [{ ...segment, executionMode: mode === 'direct' ? 'isolated' : 'direct' }] }),
        /segment transition/);
        const legacy = { ...session, segments: [{ ...segment }] };
        delete legacy.segments[0].executionMode;
        await writeFile(join(a, '.dope/agent/work-sessions', runId, 'session.json'), JSON.stringify(legacy));
        const read = await store.readWorkSession(a, runId);
        assert.equal(read?.segments[0].executionMode, undefined);
        assert.deepEqual(read?.segments[0], legacy.segments[0]);
        await assert.rejects(store.updateWorkSession(a, read!, { ...read, revision: 1,
            segments: [segment] }), /segment transition/);
    }
}));

test('restarted Work keeps lock controls frozen until session, run and process settle', async () => folders(async (root, sibling) => {
    const registry = join(sibling, 'registry');
    const locks = new ChangeLockAuthority(registry);
    const store = new AgentStore(locks);
    await writeFile(join(root, 'locked.txt'), 'input');
    await locks.setExplicit(root, 'locked.txt', true, 0);
    await store.createTask(root, task());
    const pending = await store.createRun(root, { ...run(), executionMode: 'isolated' } as any);
    const running = await store.updateRun(root, pending, { ...pending, status: 'running',
        startedAt: later, basis: { head: 'a'.repeat(40), clean: true },
        provenance: { version: 1, connectionId: 'local', modelId: 'fixture',
            providerId: 'local', runtimeKind: 'local', adapterId: 'pi-local-work' },
        executionMode: 'isolated' } as any);
    const session = await store.createWorkSession(root, { version: 1, id: 'session-1',
        taskId: 'task-1', runId: 'run-1', createdAt: at, grantId: 'grant-1', grantRevision: 0,
        connectionId: 'local', modelId: 'fixture', toolSelectionHash: 'a'.repeat(64),
        sandboxHash: 'b'.repeat(64), permissionCeiling: createDefaultExecutionGrant({
            id: 'grant-1', revision: 0, taskId: 'task-1', acceptedAt: at }).permissions,
        status: 'running', revision: 0, messages: [], segments: [{ runId: 'run-1',
            taskId: 'task-1', grantId: 'grant-1', grantRevision: 0, basisHead: 'a'.repeat(40),
            startedAt: at, executionMode: 'isolated' }] } as any);
    const restarted = new ChangeLockAuthority(registry);
    await assert.rejects(restarted.setExplicit(root, 'locked.txt', false, 1), /CHANGE_LOCK_WORK_ACTIVE/);
    const release = await locks.holdWorkProcess(root);
    const stopped = await store.updateWorkSession(root, session, { ...session, status: 'stopped', revision: 1 });
    assert.equal(stopped.status, 'stopped');
    await assert.rejects(restarted.setExplicit(root, 'locked.txt', false, 1), /CHANGE_LOCK_WORK_ACTIVE/);
    await store.updateRun(root, running, { ...running, status: 'failed', endedAt: later } as any);
    await assert.rejects(restarted.setExplicit(root, 'locked.txt', false, 1), /CHANGE_LOCK_WORK_ACTIVE/);
    release();
    assert.equal((await restarted.setExplicit(root, 'locked.txt', false, 1)).explicit, false);
}));

test('Work session messages survive store restart and cannot be acknowledged or replayed out of order',
    async () => folders(async a => {
        const store = new AgentStore(new ChangeLockAuthority(join(a, '..', 'policy')));
        await store.createTask(a, { ...task(), executionMode: 'isolated' });
        const initial = { ...run(), executionMode: 'isolated', createdAt: later };
        await store.createRun(a, initial);
        const running = { ...initial, status: 'running', startedAt: later,
            basis: { head: 'a'.repeat(40), clean: true },
            provenance: { version: 1, connectionId: 'local', modelId: 'fixture',
                providerId: 'local', runtimeKind: 'local', adapterId: 'pi-local-work' } };
        await store.updateRun(a, initial, running);
        const session = { version: 1, id: 'run-1', taskId: 'task-1', runId: 'run-1', createdAt: later,
            grantId: 'grant-1', grantRevision: 0, connectionId: 'local', modelId: 'fixture',
            toolSelectionHash: 'a'.repeat(64), sandboxHash: 'b'.repeat(64),
            permissionCeiling: createDefaultExecutionGrant({ id: 'grant-1', revision: 0,
                taskId: 'task-1', acceptedAt: later }).permissions,
            status: 'running', revision: 0, messages: [], segments: [{ runId: 'run-1', taskId: 'task-1',
                grantId: 'grant-1', grantRevision: 0, basisHead: 'a'.repeat(40), startedAt: later,
                executionMode: 'isolated' }] };
        const saved = await store.createWorkSession(a, session as any);
        await assert.rejects(store.updateWorkSession(a, saved, { ...saved, revision: 1,
            messages: [{ id: 'forged', text: 'Forged receipt', queuedAt: later,
                status: 'delivered', deliveryStartedAt: later, deliveredAt: later }] } as any), /transition/);
        const queued = { ...saved, revision: 1, messages: [
            { id: 'm1', text: 'First', queuedAt: later, status: 'queued' },
            { id: 'm2', text: 'Second', queuedAt: later, status: 'queued' }] };
        await store.updateWorkSession(a, saved, queued as any);
        assert.deepEqual((await new AgentStore().readWorkSession(a, 'run-1'))?.messages, queued.messages);
        await assert.rejects(store.updateWorkSession(a, queued as any, { ...queued, revision: 2,
            messages: [queued.messages[0], { ...queued.messages[1], status: 'delivered',
                deliveryStartedAt: later, deliveredAt: later }] } as any), /order/);
        const delivering = { ...queued, revision: 2, status: 'running', messages: [
            { ...queued.messages[0], status: 'delivering', deliveryStartedAt: later }, queued.messages[1]] };
        await store.updateWorkSession(a, queued as any, delivering as any);
        const delivered = { ...delivering, revision: 3, messages: [
            { ...delivering.messages[0], status: 'delivered', deliveredAt: later }, queued.messages[1]] };
        await store.updateWorkSession(a, delivering as any, delivered as any);
        await assert.rejects(store.updateWorkSession(a, delivered as any, { ...delivered, revision: 4,
            messages: queued.messages } as any), /transition/);
        assert.equal((await new AgentStore().readWorkSession(a, 'run-1'))?.messages[0].status, 'delivered');
    }));

test('Work candidate snapshots retain checked changed bytes across store restart',
    async () => folders(async (a, b) => {
        const store = new AgentStore();
        await store.createTask(a, task());
        await store.createRun(a, run());
        const content = 'candidate bytes\n';
        await writeFile(join(b, 'change.txt'), content);
        const hash = createHash('sha256').update(content).digest('hex');
        const delta = { version: 1, effects: [{ kind: 'create', path: 'change.txt', after: hash }] };
        const snapshot = await store.saveWorkCandidateSnapshot(a, 'run-1', b, delta as any,
            'c'.repeat(64), 1);
        assert.deepEqual(await new AgentStore().readWorkCandidateSnapshot(a, 'run-1', snapshot.id), snapshot);
        await writeFile(join(a, '.dope/agent/runs/run-1/work-snapshots', snapshot.id, 'change.txt'), 'tampered\n');
        await assert.rejects(new AgentStore().readWorkCandidateSnapshot(a, 'run-1', snapshot.id),
            /snapshot bytes changed/);
    }));

test('a fork records a terminal source run in the same project and remains a separate task',
    async () => folders(async (a, b) => {
        const store = new AgentStore();
        await store.createTask(a, task());
        const original = await store.createRun(a, run());
        const fork = { ...task('fork-task'), createdAt: later, forkedFromRunId: original.id };
        await assert.rejects(store.createTask(a, fork), /terminal Work run/);
        const running = await store.updateRun(a, original, { ...original, status: 'running', startedAt: later });
        await store.updateRun(a, running, { ...running, status: 'completed', endedAt: later });
        assert.deepEqual(await store.createTask(a, fork), fork);
        assert.equal((await new AgentStore().readTask(a, fork.id))?.forkedFromRunId, original.id);
        await assert.rejects(store.createTask(b, { ...task('foreign-fork'), createdAt: later,
            forkedFromRunId: original.id }), /terminal Work run/);
        await assert.rejects(store.createTask(a, { ...task('invalid-fork'), createdAt: later,
            origin: { kind: 'phase-stack', promptId: 'p1' }, forkedFromRunId: original.id }),
        /Only a new direct Work task/);
    }));

test('atomic task/run round trip, legal transitions, events and terminal restart truth', async () => folders(async (a) => {
    const store = new AgentStore();
    const changes: string[] = [];
    store.onChange((_root, change) => changes.push(`${change.kind}:${change.id}`));
    assert.deepEqual(await store.createTask(a, task()), task());
    assert.deepEqual(await store.createRun(a, run()), run());
    const active = { ...run(), status: 'running', startedAt: later };
    await store.updateRun(a, run(), active);
    await assert.rejects(store.updateRun(a, run(), active), /Stale/);
    const evidenced = { ...active, changedFiles: ['src/a.ts'],
        validationBasis: 'execution-workspace',
        candidateDelta: { version: 1, effects: [{ kind: 'modify', path: 'src/a.ts',
            before: 'a'.repeat(64), after: 'b'.repeat(64) }] },
        authorityDecision: { allowed: true, blocked: [] }, appliedFiles: ['src/a.ts'],
        validationResults: [{ version: 1, kind: 'test', label: 'unit', status: 'passed' }] };
    await store.updateRun(a, active, evidenced);
    await assert.rejects(store.updateRun(a, evidenced, active), /Immutable AgentRun evidence/);
    assert.deepEqual(await new AgentStore().readRun(a, 'run-1'), evidenced);
    await assert.rejects(store.updateRun(a, evidenced, { ...evidenced, status: 'pending', startedAt: undefined }), /Illegal|lifecycle/);
    await store.appendEvent(a, event(1));
    await store.appendEvent(a, event(2, 'Edited src/a.ts'));
    const done = { ...evidenced, status: 'completed', endedAt: later };
    await store.updateRun(a, evidenced, done);
    await assert.rejects(store.updateRun(a, done, active), /Illegal|lifecycle/);
    const restarted = new AgentStore();
    assert.deepEqual(await restarted.readTask(a, 'task-1'), task());
    assert.deepEqual(await restarted.readRun(a, 'run-1'), done);
    assert.deepEqual((await restarted.readEvents(a, 'run-1', 0, 1)).events, [event(1)]);
    assert.deepEqual((await restarted.readEvents(a, 'run-1', 1, 10)).events, [event(2, 'Edited src/a.ts')]);
    assert.deepEqual(changes, ['task:task-1', 'run:run-1', 'run:run-1', 'run:run-1', 'event:run-1', 'event:run-1', 'run:run-1']);
    assert.deepEqual(await restarted.listTasks(a), [task()]);
    assert.deepEqual(await restarted.listRuns(a), [done]);
    assert.equal((await readFile(join(a, '.dope/agent/runs/run-1/events.jsonl'), 'utf8')).trim().split('\n').length, 2);
}));

test('project isolation, canonical attach, handle isolation and move/copy portability', async () => folders(async (a, b) => {
    const store = new AgentStore();
    const changed: string[] = [];
    const one = new AgentRuntimeBackend(store, { notifyAgentStateChanged: change => changed.push(change.id) });
    const two = new AgentRuntimeBackend(store, { notifyAgentStateChanged: () => assert.fail('wrong project notification') });
    const handle = (await one.attach(pathToFileURL(a).href)).projectHandle;
    const other = (await two.attach(pathToFileURL(b).href)).projectHandle;
    await one.createTask(handle, task());
    await store.createRun(a, run());
    assert.deepEqual(changed, ['task-1', 'run-1']);
    assert.deepEqual(await two.listTasks(other), []);
    assert.throws(() => two.readTask(handle, 'task-1'), /handle/);
    const switched = (await one.attach(pathToFileURL(b).href)).projectHandle;
    assert.notEqual(switched, handle);
    assert.throws(() => one.readTask(handle, 'task-1'), /handle/);
    assert.deepEqual(await one.listTasks(switched), []);
    await assert.rejects(one.attach('https://example.com/repo'), /local file/);
    await assert.rejects(one.attach('file:///../etc'), /traversal/);
    await assert.rejects(store.root('file:///%2e%2e/etc'), /traversal/);
    const copied = join(b, 'copy');
    await mkdir(copied);
    await cp(join(a, '.dope'), join(copied, '.dope'), { recursive: true });
    assert.deepEqual(await store.readTask(copied, 'task-1'), task());
    const moved = join(b, 'moved');
    await rename(a, moved);
    assert.deepEqual(await store.readRun(moved, 'run-1'), run());
    one.dispose(); two.dispose();
    assert.throws(() => one.readTask(handle, 'task-1'), /handle/);
}));

test('malformed and future-schema bytes remain untouched', async () => folders(async (a) => {
    const store = new AgentStore();
    await store.createTask(a, task());
    const file = join(a, '.dope/agent/tasks/task-1.json');
    for (const bytes of ['{', JSON.stringify({ ...task(), version: 99 })]) {
        await writeFile(file, bytes);
        await assert.rejects(store.readTask(a, 'task-1'), /Corrupt or unsupported/);
        await assert.rejects(store.listTasks(a), /Corrupt or unsupported/);
        await assert.rejects(store.createTask(a, task()), /Corrupt or unsupported/);
        assert.equal(await readFile(file, 'utf8'), bytes);
    }
    await writeFile(file, Buffer.from([0xff, 0xfe]));
    await assert.rejects(store.readTask(a, 'task-1'), /Corrupt or unsupported/);
    assert.deepEqual(await readFile(file), Buffer.from([0xff, 0xfe]));
    await writeFile(file, JSON.stringify(task()));
    await store.createRun(a, run());
    const runFile = join(a, '.dope/agent/runs/run-1/run.json');
    for (const bytes of ['{', JSON.stringify({ ...run(), version: 99 })]) {
        await writeFile(runFile, bytes);
        await assert.rejects(store.readRun(a, 'run-1'), /Corrupt or unsupported/);
        await assert.rejects(store.listRuns(a), /Corrupt or unsupported/);
        assert.equal(await readFile(runFile, 'utf8'), bytes);
    }
}));

test('JSONL bounds, sequence order, concurrent writer exclusion and corruption', async () => folders(async (a) => {
    const left = new AgentStore(), right = new AgentStore();
    await left.createTask(a, task()); await left.createRun(a, run());
    await left.appendEvent(a, event(1));
    await assert.rejects(left.appendEvent(a, event(3)), /sequence/);
    await assert.rejects(left.appendEvent(a, event(2, 'é'.repeat(1000))), /size limit/);
    await assert.rejects(left.readEvents(a, 'run-1', 0, AGENT_EVENT_PAGE_LIMIT + 1), /integer/);
    const lock = join(a, '.dope/agent/runs/run-1/.write.lock');
    await writeFile(lock, 'other writer');
    await assert.rejects(right.appendEvent(a, event(2)), /locked/);
    await rm(lock);
    const results = await Promise.allSettled([left.appendEvent(a, event(2)), right.appendEvent(a, event(2))]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    assert.deepEqual((await left.readEvents(a, 'run-1', 0, 10)).events.map(item => item.sequence), [1, 2]);
    const file = join(a, '.dope/agent/runs/run-1/events.jsonl');
    const bytes = await readFile(file, 'utf8');
    await writeFile(file, `${bytes}{`);
    await assert.rejects(left.readEvents(a, 'run-1', 0, 10), /Corrupt/);
    await assert.rejects(left.appendEvent(a, event(3)), /Corrupt/);
    assert.equal(await readFile(file, 'utf8'), `${bytes}{`);
    const future = `${JSON.stringify({ ...event(1), version: 99 })}\n`;
    await writeFile(file, future);
    await assert.rejects(left.readEvents(a, 'run-1', 0, 10), /Corrupt/);
    assert.equal(await readFile(file, 'utf8'), future);
    const full = Array.from({ length: AGENT_EVENT_LIMIT }, (_, index) => `${JSON.stringify(event(index + 1))}\n`).join('');
    await writeFile(file, full);
    await assert.rejects(left.appendEvent(a, event(AGENT_EVENT_LIMIT + 1)), /limit/);
    assert.equal(await readFile(file, 'utf8'), full);
}));

test('a killed writer lock is recovered; a live writer and an ownerless legacy lock stay excluded', async () => folders(async a => {
    const store = new AgentStore();
    await store.createTask(a, task());
    await store.createRun(a, run());
    const lock = join(a, '.dope/agent/runs/run-1/.write.lock');
    const owner = (pid: number) => JSON.stringify({ version: 1, pid, host: hostname() });
    await writeFile(lock, owner(process.pid));
    await assert.rejects(store.appendEvent(a, event(1)), /locked/);
    await rm(lock);
    await writeFile(lock, '');
    await assert.rejects(store.appendEvent(a, event(1)), /locked/);
    await rm(lock);
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    assert.ok(child.pid);
    await writeFile(lock, owner(child.pid));
    child.kill('SIGKILL');
    await new Promise<void>(resolve => child.once('exit', () => resolve()));
    await writeFile(`${lock}.recovery`, owner(child.pid));
    await store.appendEvent(a, event(1));
    assert.deepEqual((await store.readEvents(a, 'run-1', 0, 10)).events.map(item => item.sequence), [1]);
    await assert.rejects(readFile(lock), { code: 'ENOENT' });
    await assert.rejects(readFile(`${lock}.recovery`), { code: 'ENOENT' });
}));

test('path traversal, symlink escape and secret-shaped input never persist', async () => folders(async (a, b) => {
    const store = new AgentStore();
    await assert.rejects(store.createTask(a, { ...task(), id: '../escape' }), /identity/);
    await assert.rejects(store.createTask(a, { ...task(), instructions: 'api_key=supersecret' }), /credential/);
    await assert.rejects(store.createTask(a, { ...task(), instructions: 'Read /home/alice/.ssh/id_rsa' }), /private-path/);
    await store.createTask(a, task()); await store.createRun(a, run());
    await assert.rejects(store.appendEvent(a, event(1, 'access_token=private')), /credential/);
    await assert.rejects(store.updateRun(a, run(), { ...run(), changedFiles: ['../escape'] }), /project path/);
    await symlink(b, join(a, 'outside-link'));
    const active = { ...run(), status: 'running', startedAt: later, changedFiles: ['outside-link/file.ts'] };
    await assert.rejects(store.updateRun(a, run(), active), /symlink/);
    await assert.rejects(store.appendEvent(a, { ...event(1), kind: 'file', path: 'outside-link/file.ts' }), /symlink/);
    await assert.rejects(store.createRun(a, { ...run('run-2'), projectId: 'wrong-project' }), /does not match task/);
    const bytes = await readFile(join(a, '.dope/agent/tasks/task-1.json'), 'utf8');
    assert.equal(/supersecret|id_rsa|access_token/.test(bytes), false);
    await mkdir(join(b, 'target'));
    await symlink(join(b, 'target'), join(a, '.dope/agent/runs/escape'));
    await assert.rejects(store.readRun(a, 'escape'), /Unsafe agent directory/);
}));
