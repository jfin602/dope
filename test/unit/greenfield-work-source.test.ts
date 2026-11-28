import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { link, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { captureSourceBasis, assertSourceBasis } from '../../packages/agent-core/lib/node/source-evidence.js';
import { DirectWorkJournal } from '../../packages/agent-core/lib/node/direct-work-journal.js';
import { ExecutionWorkspace } from '../../packages/agent-core/lib/node/execution-workspace.js';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { AgentExecutionRuntime } from '../../packages/theia-extension/lib/node/agent-execution-runtime.js';
import { AgentRuntimeBackend } from '../../packages/theia-extension/lib/node/agent-runtime-backend.js';
import { brokerDirectFileOperation } from '../../packages/theia-extension/lib/node/local-agent-turn-loop.js';
import { brokerLocalRead } from '../../packages/agent-core/lib/node/local-tool-broker.js';

const exec = promisify(execFile);
async function fixture(work: (root: string) => Promise<void>) {
    const root = await mkdtemp(join(tmpdir(), 'dope-greenfield-'));
    try { await work(root); }
    finally { await rm(root, { recursive: true, force: true }); }
}
function grant(root: string, mode: 'direct' | 'isolated', taskId = 'greenfield-task', grantId = 'greenfield-grant') {
    return createDefaultExecutionGrant({ id: grantId, revision: 1,
        taskId, acceptedAt: new Date().toISOString(),
        toolSelection: makeWorkToolSelection({ projectUri: pathToFileURL(root).href,
            taskId, grantRevision: 1, grantId,
            executionMode: mode, connectionId: 'local', modelId: 'model' }, ['write', 'edit']) });
}

test('an empty folder has a durable non-Git source identity and detects root/content drift', async () => fixture(async root => {
    const basis = await captureSourceBasis(root);
    assert.equal(basis.head, null);
    assert.deepEqual(Object.keys(basis.folder!.files), []);
    await assertSourceBasis(root, basis);
    await writeFile(join(root, 'owner.txt'), 'owner');
    await assert.rejects(assertSourceBasis(root, basis), /changed/);
    const ownerBasis = await captureSourceBasis(root);
    await exec('git', ['init', '-q', root]);
    await assert.rejects(assertSourceBasis(root, ownerBasis), /changed/);
    assert.equal((await readdir(root)).includes('package.json'), false);
}));

test('Direct Work creates a canonical file from an empty folder and selectively reverts it', async () => fixture(async root => {
    const basis = (await captureSourceBasis(root)).folder!;
    const journal = await DirectWorkJournal.create(root, basis, 'greenfield-task', 'run-direct', grant(root, 'direct'));
    const result = await journal.edit('create', 'hello.txt', 'hello\n', async () => false);
    assert.equal(result.result, 'completed');
    assert.equal(await readFile(join(root, 'hello.txt'), 'utf8'), 'hello\n');
    await journal.assertActive();
    const review = await DirectWorkJournal.review(root, journal.path);
    assert.deepEqual(review.conflicts, []);
    const reverted = await DirectWorkJournal.revert(root, journal.path, ['hello.txt'], async () => false);
    assert.equal(reverted[0].result, 'reverted');
    await assert.rejects(readFile(join(root, 'hello.txt')), /ENOENT/);
    assert.equal((await readdir(root)).includes('.git'), false);
}));

test('unversioned Direct Work mirrors a real broker write into the sandboxed model view',
    async () => fixture(async root => {
    const basis = (await captureSourceBasis(root)).folder!;
    const taskId = 'greenfield-task', runId = 'run-broker';
    const selectedGrant = createDefaultExecutionGrant({ id: 'greenfield-grant', revision: 1,
        taskId, acceptedAt: new Date().toISOString(),
        toolSelection: makeWorkToolSelection({ projectUri: pathToFileURL(root).href,
            taskId, grantRevision: 1, grantId: 'greenfield-grant',
            executionMode: 'direct', connectionId: 'local', modelId: 'model' },
        ['read', 'ls', 'write', 'edit']) });
    const workspace = await ExecutionWorkspace.create(root, undefined, basis);
    try {
        const journal = await DirectWorkJournal.create(root, basis, taskId, runId, selectedGrant);
        workspace.bindDirectBasis(journal);
        const request = { projectRoot: root, executionRoot: workspace.root, taskId, runId,
            grant: selectedGrant, executionMode: 'direct', connectionId: 'local', modelId: 'model' } as any;
        const direct = { journal, unsaved: async () => false, refresh: async () => true };
        const written = await brokerDirectFileOperation(request, workspace, direct,
            { id: 'tool-1', kind: 'write', path: 'README.md', content: '# Greenfield\n' },
            new AbortController().signal);
        assert.equal(written.status, 'completed', written.output);
        assert.equal(await readFile(join(root, 'README.md'), 'utf8'), '# Greenfield\n');
        assert.equal(await readFile(join(workspace.root, 'README.md'), 'utf8'), '# Greenfield\n');
        const read = await brokerLocalRead(request, { id: 'tool-2', name: 'read',
            arguments: { path: 'README.md', maxBytes: 4096 } }, undefined, workspace);
        assert.equal(read.status, 'completed', read.output);
        const list = await brokerLocalRead(request, { id: 'tool-3', name: 'list',
            arguments: { path: '.', maxEntries: 10 } }, undefined, workspace);
        assert.equal(list.status, 'completed', list.output);
    } finally { await workspace.dispose(); }
}));

test('Isolated Work snapshots and promotes an empty folder without initializing Git', async () => fixture(async root => {
    const basis = (await captureSourceBasis(root)).folder!;
    const workspace = await ExecutionWorkspace.create(root, undefined, basis);
    try {
        await writeFile(join(workspace.root, 'hello.txt'), 'candidate\n');
        const frozen = await workspace.freezeCandidate();
        assert.deepEqual(frozen.delta.effects.map(effect => effect.kind), ['create']);
        const result = await workspace.promote(grant(root, 'isolated'), frozen.delta);
        assert.equal(result.decision.allowed, true);
        assert.deepEqual(result.applied, ['hello.txt']);
        assert.equal(await readFile(join(root, 'hello.txt'), 'utf8'), 'candidate\n');
        assert.equal((await readdir(root)).includes('.git'), false);
    } finally { await workspace.dispose(); }
}));

test('folder evidence rejects symlinks before Work starts', async () => fixture(async root => {
    await symlink('/tmp', join(root, 'outside'));
    await assert.rejects(captureSourceBasis(root), /Unsafe folder source entry/);
}));

test('folder evidence rejects hard-linked files before Work starts', async () => fixture(async root => {
    await writeFile(join(root, 'owner.txt'), 'owner\n');
    await link(join(root, 'owner.txt'), join(root, 'alias.txt'));
    await assert.rejects(captureSourceBasis(root), /Unsafe folder source entry/);
}));

test('unborn Git and a folder nested in a parent repository remain folder sources', async () => fixture(async root => {
    const nested = join(root, 'nested');
    await exec('git', ['init', '-q', root]);
    await mkdir(nested);
    const child = await captureSourceBasis(nested);
    assert.equal(child.head, null);
    assert.equal(child.folder?.gitControl, false);
    const unborn = await captureSourceBasis(root);
    assert.equal(unborn.head, null);
    assert.equal(unborn.folder?.gitControl, true);
}));

test('unversioned owner files are snapshotted without exposing protected file bytes', async () => fixture(async root => {
    await writeFile(join(root, 'owner.txt'), 'owner\n');
    await writeFile(join(root, '.env'), 'PRIVATE=never-copy\n');
    await mkdir(join(root, 'secrets'));
    await writeFile(join(root, 'secrets', 'token.txt'), 'never-copy\n');
    const basis = (await captureSourceBasis(root)).folder!;
    const workspace = await ExecutionWorkspace.create(root, undefined, basis);
    try {
        assert.equal(await readFile(join(workspace.root, 'owner.txt'), 'utf8'), 'owner\n');
        await assert.rejects(readFile(join(workspace.root, '.env')), /ENOENT/);
        await assert.rejects(readFile(join(workspace.root, 'secrets', 'token.txt')), /ENOENT/);
        await writeFile(join(root, 'owner.txt'), 'changed\n');
        await assert.rejects(workspace.promote(grant(root, 'isolated'),
            { version: 1, effects: [] }), /changed/);
    } finally { await workspace.dispose(); }
}));

test('empty subdirectory changes are source drift and Direct nested parents are attributed', async () => fixture(async root => {
    const basis = (await captureSourceBasis(root)).folder!;
    const journal = await DirectWorkJournal.create(root, basis, 'greenfield-task', 'run-nested', grant(root, 'direct'));
    await journal.edit('create', 'src/hello.txt', 'nested\n', async () => false);
    await journal.assertActive();
    const current = await captureSourceBasis(root);
    assert.equal(current.folder?.directories.src?.mode, 0o700);
    await mkdir(join(root, 'owner-empty'));
    await assert.rejects(journal.assertActive(), /Concurrent or dirty owner source changes/);
}));

test('folder Direct broker rejects unselected, protected and traversal effects', async () => fixture(async root => {
    const basis = (await captureSourceBasis(root)).folder!;
    const noTools = createDefaultExecutionGrant({ id: 'no-tools', revision: 1,
        taskId: 'greenfield-task', acceptedAt: new Date().toISOString() });
    const unselected = await DirectWorkJournal.create(root, basis, 'greenfield-task', 'run-unselected', noTools);
    await assert.rejects(unselected.edit('create', 'hello.txt', 'bad', async () => false), /tool or delegated scope/);
    const journal = await DirectWorkJournal.create(root, basis, 'greenfield-task', 'run-protected', grant(root, 'direct'));
    await assert.rejects(journal.edit('create', '.env', 'bad', async () => false), /Protected|denied/);
    await assert.rejects(journal.edit('create', '../outside.txt', 'bad', async () => false), /Invalid|path|denied/);
    assert.equal((await readdir(root)).includes('hello.txt'), false);
}));

test('New Direct Work starts, writes, finishes and reopens from an empty folder without tests',
    async () => fixture(async root => {
    const store = new AgentStore();
    let runtime!: AgentExecutionRuntime;
    let finish!: () => void;
    let turns = 0;
    const adapter = { id: 'pi-local-work',
        async start(request: any) {
            const local = runtime.localDirect(request);
            const path = ++turns === 1 ? 'hello.txt' : 'follow.txt';
            await local.journal.edit('create', path, 'hello from Work\n', async () => false);
            await writeFile(join(request.executionRoot, path), 'hello from Work\n');
            const result = new Promise<void>(resolve => { finish = resolve; });
            return { result, finishWorkSession() { finish(); }, cancel: async () => { finish(); } };
        }, dispose() {} };
    const inventory = { registry: { version: 1, revision: 1, connections: [{ version: 1, id: 'local', alias: 'Local', lifecycle: 'enabled',
        config: { type: 'local', runtime: 'lm-studio', endpoint: 'http://127.0.0.1:12345/v1' } }],
        models: [{ connectionId: 'local', providerModelKey: 'model', enabled: true, state: 'ready',
            locality: 'local', capabilities: { agentExecution: { source: 'adapter-known', value: true } } }] },
        observations: [{ connectionId: 'local', health: 'ready' }],
        loadedLocalModels: [{ connectionId: 'local', providerModelKey: 'model', contextWindowTokens: 4096 }] };
    runtime = new AgentExecutionRuntime(store, {} as any,
        { async inventory() { return inventory; } } as any, new Map([['local', adapter as any]]),
        0, undefined, undefined, async () => ({ available: true }));
    const backend = new AgentRuntimeBackend(store, {
        notifyAgentStateChanged() {}, async hasUnsavedEditor() { return false; },
        async refreshDirectEditor() { return true; } } as any, runtime);
    try {
        const uri = pathToFileURL(root).href;
        const handle = (await backend.attach(uri)).projectHandle;
        const review = await backend.previewWorktree(handle);
        assert.equal(review.sourceKind, 'folder');
        assert.equal(review.clean, true);
        const task = { version: 1, id: 'greenfield-task', createdAt: new Date(Date.now() - 1000).toISOString(),
            objective: 'Create hello.txt', instructions: 'Create the file.', projectRoot: '.',
            modelPolicy: { kind: 'exact', connectionId: 'local', modelId: 'model' }, controls: {},
            authority: { profile: 'phase-8b-project' }, executionMode: 'direct',
            completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' },
            reviewPolicy: { kind: 'required' } };
        await backend.createTask(handle, task as any);
        const started = await backend.startWorkSession(handle, uri, task.id, grant(root, 'direct'), false,
            review.fingerprint);
        assert.equal(started.basis?.head, null);
        assert.equal(started.basis?.folder?.fingerprint, review.fingerprint);
        assert.equal(await readFile(join(root, 'hello.txt'), 'utf8'), 'hello from Work\n');
        await backend.finishWorkSession(handle, started.id);
        const done = await runtime.waitForRun(root, started.id);
        assert.equal(done.status, 'completed');
        assert.deepEqual(done.validationResults, []);
        assert.equal(done.taskContract?.sourceKind, 'folder');
        assert.deepEqual(done.changedFiles, ['hello.txt']);
        const saved = await backend.readWorkSession(handle, started.id);
        assert.equal(saved?.status, 'completed');
        assert.equal(saved?.segments[0].sourceKind, 'folder');
        await new Promise(resolve => setTimeout(resolve, 10));
        const followTask = { ...task, id: 'greenfield-follow', createdAt: new Date().toISOString(),
            instructions: 'Create a second file.' };
        await backend.createTask(handle, followTask as any);
        const followPreview = await backend.previewWorktree(handle);
        assert.equal(followPreview.sourceKind, 'folder');
        const followed = await backend.continueWorkSession(handle, uri, started.id, started.id,
            followTask.id, grant(root, 'direct', followTask.id, 'greenfield-follow-grant'), false,
            followPreview.fingerprint, false, followPreview.fingerprint);
        await backend.finishWorkSession(handle, started.id);
        const followDone = await runtime.waitForRun(root, followed.id);
        assert.equal(followDone.status, 'completed');
        assert.equal(await readFile(join(root, 'follow.txt'), 'utf8'), 'hello from Work\n');
        assert.equal((await backend.readWorkSession(handle, started.id))?.segments.length, 2);
        backend.dispose();
        const reopened = new AgentRuntimeBackend(store, { notifyAgentStateChanged() {} } as any, runtime);
        const again = (await reopened.attach(uri)).projectHandle;
        assert.equal((await reopened.readRun(again, followed.id))?.status, 'completed');
        reopened.dispose();
        assert.equal((await readdir(root)).includes('.git'), false);
        assert.equal((await readdir(root)).includes('package.json'), false);
    } finally { await runtime.dispose(); backend.dispose(); }
}));

test('New Isolated Work holds an empty-folder candidate for Accept and records no project test pass',
    async () => fixture(async root => {
    const store = new AgentStore();
    let finish!: () => void;
    let turns = 0;
    const adapter = { id: 'pi-local-work', async start(request: any) {
        await writeFile(join(request.executionRoot, 'candidate.txt'), `candidate-${++turns}\n`);
        const result = new Promise<void>(resolve => { finish = resolve; });
        return { result, finishWorkSession() { finish(); }, cancel: async () => { finish(); } };
    }, dispose() {} };
    const inventory = { registry: { version: 1, revision: 1, connections: [{ version: 1, id: 'local',
        alias: 'Local', lifecycle: 'enabled', config: { type: 'local', runtime: 'lm-studio',
            endpoint: 'http://127.0.0.1:12345/v1' } }], models: [{ connectionId: 'local',
        providerModelKey: 'model', enabled: true, state: 'ready', locality: 'local',
        capabilities: { agentExecution: { source: 'adapter-known', value: true } } }] },
        observations: [{ connectionId: 'local', health: 'ready' }],
        loadedLocalModels: [{ connectionId: 'local', providerModelKey: 'model', contextWindowTokens: 4096 }] };
    const runtime = new AgentExecutionRuntime(store, {} as any,
        { async inventory() { return inventory; } } as any, new Map([['local', adapter as any]]),
        0, undefined, undefined, async () => ({ available: true }));
    const backend = new AgentRuntimeBackend(store, { notifyAgentStateChanged() {} } as any, runtime);
    try {
        const uri = pathToFileURL(root).href;
        const handle = (await backend.attach(uri)).projectHandle;
        const preview = await backend.previewWorktree(handle);
        const task = { version: 1, id: 'greenfield-task', createdAt: new Date(Date.now() - 1000).toISOString(),
            objective: 'Create candidate', instructions: 'Create candidate.txt.', projectRoot: '.',
            modelPolicy: { kind: 'exact', connectionId: 'local', modelId: 'model' }, controls: {},
            authority: { profile: 'phase-8b-project' }, executionMode: 'isolated',
            completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' },
            reviewPolicy: { kind: 'required' } };
        await backend.createTask(handle, task as any);
        const started = await backend.startWorkSession(handle, uri, task.id, grant(root, 'isolated'), false,
            preview.fingerprint);
        await backend.finishWorkSession(handle, started.id);
        const held = await runtime.waitForRun(root, started.id);
        assert.equal(held.status, 'blocked');
        assert.equal(held.candidateReview?.state, 'ready');
        assert.deepEqual(held.candidateReview?.validation, []);
        await assert.rejects(readFile(join(root, 'candidate.txt')), /ENOENT/);
        const accepted = await backend.decideCandidate(handle, held.id, 0,
            held.candidateReview!.candidateFingerprint, 'accept', grant(root, 'isolated'));
        assert.equal(accepted.status, 'completed');
        assert.equal(accepted.finalGit, undefined);
        assert.deepEqual(accepted.appliedFiles, ['candidate.txt']);
        assert.equal(await readFile(join(root, 'candidate.txt'), 'utf8'), 'candidate-1\n');
        const nextTask = { ...task, id: 'greenfield-second', createdAt: new Date().toISOString(),
            instructions: 'Revise candidate.txt.' };
        await backend.createTask(handle, nextTask as any);
        const nextPreview = await backend.previewWorktree(handle);
        const second = await backend.startWorkSession(handle, uri, nextTask.id,
            grant(root, 'isolated', nextTask.id, 'greenfield-second-grant'), false,
            nextPreview.fingerprint);
        await backend.finishWorkSession(handle, second.id);
        const secondHeld = await runtime.waitForRun(root, second.id);
        assert.equal(secondHeld.status, 'blocked');
        const rejected = await backend.decideCandidate(handle, second.id, 0,
            secondHeld.candidateReview!.candidateFingerprint, 'reject');
        assert.equal(rejected.status, 'cancelled');
        assert.equal(await readFile(join(root, 'candidate.txt'), 'utf8'), 'candidate-1\n');
        assert.equal((await readdir(root)).includes('.git'), false);
    } finally { await runtime.dispose(); backend.dispose(); }
}));
