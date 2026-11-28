import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { AgentExecutionRuntime } from '../../packages/theia-extension/lib/node/agent-execution-runtime.js';
import { AgentRuntimeBackend } from '../../packages/theia-extension/lib/node/agent-runtime-backend.js';

const exec = promisify(execFile);

test('dirty Direct parse denial retains failed receipt and needs a fresh reviewed segment', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-direct-benign-segment-'));
    const store = new AgentStore();
    const uri = pathToFileURL(root).href;
    let calls = 0;
    const adapter: any = { id: 'pi-local-work', dispose() {}, async start(request: any) {
        calls++;
        if (calls === 1) return { result: (async () => {
            request.onEvent({ kind: 'work-observation', toolId: 'pi-1', toolName: 'ls', phase: 'requested',
                detail: JSON.stringify({ rawArguments: { path: 'scripts/' } }), brokerInvoked: false });
            request.onEvent({ kind: 'work-observation', toolId: 'pi-1', toolName: 'ls', phase: 'denied',
                stage: 'request-parse', code: 'INVALID_OR_UNAUTHORIZED_ARGUMENTS',
                detail: JSON.stringify({ path: 'scripts/', reason: 'Invalid Pi file path' }),
                brokerInvoked: false, effectExecuted: false });
            request.onEvent({ kind: 'authority-denied', summary: 'Pi Work tool denied at request-parse' });
            throw new Error('Pi Work tool denied');
        })() };
        return { result: Promise.resolve({ modelId: 'model', text: 'Reviewed continuation.' }) };
    } };
    const inventory: any = { registry: { version: 1, revision: 1, connections: [{ version: 1,
        id: 'local', alias: 'Local', lifecycle: 'enabled',
        config: { type: 'local', runtime: 'lm-studio', endpoint: 'http://127.0.0.1:1/v1' } }], models: [{
            connectionId: 'local', providerModelKey: 'model', enabled: true, state: 'ready', locality: 'local',
            capabilities: { agentExecution: { source: 'adapter-known', value: true } } }] },
        observations: [{ connectionId: 'local', health: 'ready' }],
        loadedLocalModels: [{ connectionId: 'local', providerModelKey: 'model', contextWindowTokens: 4096 }] };
    const runtime = new AgentExecutionRuntime(store,
        { async resolve() { throw new Error('exact only'); } } as any,
        { async inventory() { return inventory; } } as any, new Map([['local', adapter]]));
    const backend = new AgentRuntimeBackend(store, { notifyAgentStateChanged() {},
        async hasUnsavedEditor() { return false; }, async refreshDirectEditor() { return true; } }, runtime);
    try {
        await mkdir(join(root, 'scripts'));
        await writeFile(join(root, 'scripts', 'check.sh'), 'baseline\n');
        await exec('git', ['init', '-q', root]);
        await exec('git', ['-C', root, 'add', 'scripts/check.sh']);
        await exec('git', ['-C', root, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis']);
        await writeFile(join(root, 'scripts', 'check.sh'), 'owner dirty\n');
        const handle = (await backend.attach(uri)).projectHandle;
        const task = (id: string, createdAt: string) => ({ version: 1, id, createdAt,
            objective: 'Inspect the fixture', instructions: 'Inspect scripts.', projectRoot: '.',
            executionMode: 'direct', modelPolicy: { kind: 'exact', connectionId: 'local', modelId: 'model' },
            controls: {}, authority: { profile: 'phase-8b-project' }, origin: { kind: 'direct' },
            reviewPolicy: { kind: 'required' }, completion: { validation: [], requireValidationPass: false } });
        const grant = (id: string, taskId: string) => createDefaultExecutionGrant({ id, revision: 0,
            taskId, acceptedAt: new Date().toISOString(), toolSelection: makeWorkToolSelection({
                projectUri: uri, taskId, grantRevision: 0, grantId: id, executionMode: 'direct',
                connectionId: 'local', modelId: 'model' }, ['ls']) });
        await backend.createTask(handle, task('task-one', new Date(Date.now() - 1000).toISOString()) as any);
        const accepted = (await backend.previewWorktree(handle)).fingerprint;
        const first = await backend.startWorkSession(handle, uri, 'task-one', grant('grant-one', 'task-one'),
            false, accepted);
        const failed = await runtime.waitForRun(root, first.id);
        assert.equal(failed.status, 'failed');
        assert.equal(failed.outcome?.code, 'authority-denied');
        assert.deepEqual(failed.directApplied, []);
        const session = await backend.readWorkSession(handle, first.id);
        assert.equal(session?.status, 'recovery-required');
        const transcript = await store.readTranscript(root, first.id, 0, 100);
        const terminal = transcript.entries.filter(entry => entry.kind === 'work' && entry.phase === 'denied');
        assert.equal(terminal.length, 1);
        assert.equal(terminal[0].brokerInvoked, false);
        assert.equal(terminal[0].effectExecuted, false);
        const oldJournal = await readFile(join(root, failed.directJournal!.path));
        await backend.createTask(handle, task('task-two', new Date().toISOString()) as any);
        const secondGrant = grant('grant-two', 'task-two');
        await writeFile(join(root, 'scripts', 'check.sh'), 'owner drift\n');
        await assert.rejects(backend.continueWorkSession(handle, uri, first.id, first.id, 'task-two',
            secondGrant, false, failed.basis!.head!, false, accepted), /changed project files/);
        await writeFile(join(root, 'scripts', 'check.sh'), 'owner dirty\n');
        await assert.rejects(backend.continueWorkSession(handle, uri, first.id, first.id, 'task-two',
            secondGrant, false, '0'.repeat(40), false, accepted), /source HEAD changed/);
        const head = failed.basis!.head!;
        await assert.rejects(backend.continueWorkSession(handle, uri, first.id, first.id, 'task-two',
            { ...secondGrant, toolSelection: { ...secondGrant.toolSelection!, modelId: 'stale-model' } },
            false, head, false, accepted), /selection|tool|grant|model/i);
        const second = await backend.continueWorkSession(handle, uri, first.id, first.id, 'task-two',
            secondGrant, false, head, false, accepted);
        assert.notEqual(second.id, first.id);
        assert.equal((await backend.readWorkSession(handle, first.id))?.segments.length, 2);
        assert.equal((await backend.readRun(handle, first.id))?.status, 'failed');
        assert.deepEqual(await readFile(join(root, failed.directJournal!.path)), oldJournal);
        await runtime.waitForRun(root, second.id);
    } finally { backend.dispose(); await runtime.dispose(); await rm(root, { recursive: true, force: true }); }
});
