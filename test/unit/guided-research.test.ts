import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { ExecutionWorkspace } from '../../packages/agent-core/lib/node/execution-workspace.js';
import { makeWorkToolSelection, workToolRegistration, WORK_PI_VERSION,
    WORK_TOOL_CATALOG_REVISION, GUIDED_RESEARCH_SUBMIT_SCHEMA_HASH } from '../../packages/agent-core/lib/work-tool-selection.js';
import { PiWorkExecutionAdapter } from '../../packages/theia-extension/lib/node/pi-work-execution.js';
import { PiRuntimeFactory } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';

const execute = promisify(execFile);
const at = '2026-12-03T12:00:00Z';
const submitContract = { revision: WORK_TOOL_CATALOG_REVISION,
    piVersion: WORK_PI_VERSION, schemaHash: GUIDED_RESEARCH_SUBMIT_SCHEMA_HASH };
const call = (tool: (value: any) => Promise<any>, id: number, name: string, args: unknown) => {
    const registration = workToolRegistration(name);
    return tool({ id, name, arguments: args, contract: registration ? {
        revision: WORK_TOOL_CATALOG_REVISION, piVersion: WORK_PI_VERSION,
        schemaHash: registration.schemaHash } : submitContract });
};

test('mock provider reaches the real Pi host, broker and durable Research archive',
    { timeout: 30_000 }, async () => {
    const base = await mkdtemp(join(tmpdir(), 'dope-guided-provider-'));
    const project = join(base, 'project');
    const requests: any[] = [];
    const providerErrors: unknown[] = [];
    const provider = createServer(async (request, response) => {
        try {
            let json = '';
            for await (const chunk of request) json += chunk;
            const body = JSON.parse(json);
            requests.push(body);
            assert.deepEqual(body.tools.map((tool: any) => tool.function.name).sort(),
                ['read', 'research_submit']);
            const turn = requests.length;
            const delta = turn === 1 ? { role: 'assistant', tool_calls: [{ index: 0,
                id: 'research-read', type: 'function', function: { name: 'read',
                    arguments: '{"path":"README.md"}' } }] } : turn === 2 ?
                { role: 'assistant', tool_calls: [{ index: 0, id: 'research-findings',
                    type: 'function', function: { name: 'research_submit',
                        arguments: JSON.stringify({ findings: [{ observationId: 'research-tool-1',
                            quote: 'stable source', summary: 'README.md establishes the source baseline.' }] }) } }] } :
                { role: 'assistant', content: 'Research settled.' };
            const choice = { index: 0, delta, finish_reason: turn < 3 ? 'tool_calls' : 'stop' };
            response.writeHead(200, { 'content-type': 'text/event-stream' });
            response.end('data: ' + JSON.stringify({ id: 'research-' + turn,
                object: 'chat.completion.chunk', created: 1, model: 'fixture-model',
                choices: [choice] }) + '\n\ndata: [DONE]\n\n');
        } catch (error) {
            providerErrors.push(error);
            response.writeHead(500); response.end();
        }
    });
    provider.listen(0, '127.0.0.1');
    await once(provider, 'listening');
    let workspace: ExecutionWorkspace | undefined;
    let planning: { contextId: string; host: { currentWorkContextId?: string }; release(): void } | undefined;
    try {
        await mkdir(project);
        await writeFile(join(project, 'README.md'), 'stable source\n');
        await writeFile(join(project, 'AGENTS.md'), 'Read README.md before concluding.\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'README.md', 'AGENTS.md'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'fixture'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const store = new AgentStore();
        await store.createTask(project, { version: 1, id: 'provider-task', createdAt: at,
            objective: 'Inspect README.md', instructions: 'Report its source baseline.',
            projectRoot: '.', executionStrategy: 'guided', modelPolicy: { kind: 'follow-coding-agent' },
            controls: {}, authority: { profile: 'phase-8b-project' },
            completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' } });
        await store.createRun(project, { version: 1, id: 'provider-run', taskId: 'provider-task',
            status: 'pending', executionStrategy: 'guided', grantId: 'provider-grant', grantRevision: 0,
            requestedPolicy: { kind: 'follow-coding-agent' }, projectRoot: '.', createdAt: at,
            changedFiles: [], validationResults: [] });
        const grant = createDefaultExecutionGrant({ id: 'provider-grant', revision: 0,
            taskId: 'provider-task', acceptedAt: new Date().toISOString(),
            toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project,
                taskId: 'provider-task', grantRevision: 0, connectionId: 'local',
                modelId: 'fixture-model', grantId: 'provider-grant', executionMode: 'isolated' },
            ['read', 'write', 'bash', 'run_validation']) });
        const endpoint = 'http://127.0.0.1:' + (provider.address() as { port: number }).port + '/v1';
        const model = { id: 'fixture-model', name: 'Fixture', provider: 'dope-local',
            api: 'openai-completions', baseUrl: endpoint, reasoning: false, input: ['text'],
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
            contextWindow: 8192, maxTokens: 512 };
        const events: any[] = [];
        const adapter = new PiWorkExecutionAdapter({ async bind(_selection: unknown, host: any,
            cwd: string, options: { workToolNames: string[] }) {
            const opened = await host.openWorkSession(model, cwd, undefined, undefined, [],
                options.workToolNames);
            assert.deepEqual(opened.tools.sort(), ['read', 'research_submit']);
            return { endpoint, registryRevision: 1 };
        }, async assertWorkSelection() {} } as any, new PiRuntimeFactory(), () => workspace!, () => []);
        const handle = await adapter.startGuidedResearch({ projectRoot: project,
            executionRoot: workspace.root, grant, taskId: 'provider-task', runId: 'provider-run',
            executionStrategy: 'guided', executionMode: 'isolated', connectionId: 'local',
            registrationId: 'local', modelId: 'fixture-model', prompt: 'Unrelated prior text',
            acceptedTask: { objective: 'Inspect README.md', instructions: 'Report its source baseline.' },
            onEvent: event => events.push(event) }, store);
        await handle.result;
        planning = await handle.planningContext;
        assert.equal(planning.contextId, planning.host.currentWorkContextId);
        assert.equal(requests.length, 3);
        assert.match(JSON.stringify(requests[0].messages), /Read README.md before concluding/);
        assert.match(JSON.stringify(requests[0].messages), /Report its source baseline/);
        assert.doesNotMatch(JSON.stringify(requests[0].messages), /Unrelated prior text/);
        assert.match(JSON.stringify(requests[1].messages), /stable source/);
        const records = (await new AgentStore().readPhaseArchive(project, 'provider-run')).records;
        assert.deepEqual(records.map(record => record.kind), ['tool-result', 'finding']);
        assert.equal(records[1].effectId, records[0].recordId);
        assert.match(records[0].sourceHash ?? '', /^[a-f0-9]{64}$/);
        assert.ok(events.some(event => event.kind === 'work-observation' &&
            event.toolName === 'read' && event.phase === 'completed' && event.brokerInvoked));
        assert.deepEqual(providerErrors, []);
        assert.equal(await readFile(join(project, 'README.md'), 'utf8'), 'stable source\n');
        assert.equal(await readFile(join(workspace.root, 'README.md'), 'utf8'), 'stable source\n');
    } finally {
        planning?.release();
        await workspace?.dispose();
        await new Promise<void>(resolve => provider.close(() => resolve()));
        await rm(base, { recursive: true, force: true });
    }
});

test('internal Guided Research archives a broker read and preserves the settled Pi context for Planning', async () => {
    const base = await mkdtemp(join(tmpdir(), 'dope-guided-research-'));
    const project = join(base, 'project');
    let workspace: ExecutionWorkspace | undefined;
    try {
        await mkdir(project);
        await writeFile(join(project, 'README.md'), 'This project demonstrates safe research.\n');
        await writeFile(join(project, 'AGENTS.md'), 'Read README.md before making claims.\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'README.md', 'AGENTS.md'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'fixture'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const store = new AgentStore();
        await store.createTask(project, { version: 1, id: 'research-task', createdAt: at,
            objective: 'Inspect README.md', instructions: 'Find the project purpose in README.md.',
            projectRoot: '.', executionStrategy: 'guided', modelPolicy: { kind: 'follow-coding-agent' }, controls: {},
            authority: { profile: 'phase-8b-project' },
            completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' } });
        await store.createRun(project, { version: 1, id: 'research-run', taskId: 'research-task',
            status: 'pending', executionStrategy: 'guided', grantId: 'research-grant', grantRevision: 0,
            requestedPolicy: { kind: 'follow-coding-agent' }, projectRoot: '.', createdAt: at,
            changedFiles: [], validationResults: [] });
        const grant = createDefaultExecutionGrant({ id: 'research-grant', revision: 0,
            taskId: 'research-task', acceptedAt: new Date().toISOString(),
            toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project,
                taskId: 'research-task', grantRevision: 0, connectionId: 'local',
                modelId: 'fixture-model', grantId: 'research-grant', executionMode: 'isolated' },
            ['read', 'write', 'bash', 'run_validation', 'find']) });
        const offered: string[][] = [];
        const prompts: string[] = [];
        let releases = 0;
        const host: any = { currentWorkContextId: 'research-context-1', async start() {},
            async runWork(prompt: string, tool: (value: any) => Promise<any>) {
                prompts.push(prompt);
                const read = await call(tool, 1, 'read', { path: 'README.md', limit: 4 });
                assert.equal(read.status, 'completed');
                const submitted = await call(tool, 2, 'research_submit', { findings: [{
                    observationId: 'research-tool-1', quote: 'safe research',
                    summary: 'README.md describes the project.' }] });
                assert.equal(submitted.status, 'completed');
                return { modelId: 'fixture-model', text: 'Research complete.', terminal: true };
            }, dispose() { releases++; } };
        const adapter = new PiWorkExecutionAdapter({ async bind(_selection: unknown, _host: unknown,
            _cwd: string, options: { workToolNames: string[] }) {
            offered.push(options.workToolNames);
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release(value: any) { value.dispose(); } } as any,
        () => workspace!, () => []);
        const handle = await adapter.startGuidedResearch({ projectRoot: project,
            executionRoot: workspace.root, grant, taskId: 'research-task', runId: 'research-run',
            executionStrategy: 'guided', executionMode: 'isolated', connectionId: 'local',
            registrationId: 'local', modelId: 'fixture-model', prompt: 'Prior segment text',
            acceptedTask: { objective: 'Inspect README.md',
                instructions: 'Find the project purpose in README.md.' }, onEvent() {} }, store);
        await handle.result;
        const planning = await handle.planningContext;
        assert.equal(planning.host, host);
        assert.equal(planning.contextId, 'research-context-1');
        assert.equal(releases, 0);
        assert.deepEqual(offered, [['read', 'find', 'research_submit']]);
        assert.match(prompts[0], /Inspect README\.md/);
        assert.match(prompts[0], /Find the project purpose in README\.md/);
        assert.match(prompts[0], /Read README\.md before making claims/);
        assert.doesNotMatch(prompts[0], /Prior segment text/);
        const records = (await new AgentStore().readPhaseArchive(project, 'research-run')).records;
        assert.deepEqual(records.map(record => record.kind), ['tool-result', 'finding']);
        assert.equal(records[1].effectId, records[0].recordId);
        assert.equal(records[0].path, 'README.md');
        planning.release();
        assert.equal(releases, 1);
        assert.ok((await readFile(join(project, 'README.md'), 'utf8')).length);
    } finally { await workspace?.dispose(); await rm(base, { recursive: true, force: true }); }
});

test('Research denies mutations and rejects unsupported findings without advancing', async () => {
    const base = await mkdtemp(join(tmpdir(), 'dope-guided-denials-'));
    const project = join(base, 'project');
    let workspace: ExecutionWorkspace | undefined;
    try {
        await mkdir(project);
        await writeFile(join(project, 'README.md'), 'stable source\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'README.md'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'fixture'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const store = new AgentStore();
        await store.createTask(project, { version: 1, id: 'denial-task', createdAt: at,
            objective: 'Inspect README.md', instructions: 'Report source evidence.', projectRoot: '.',
            executionStrategy: 'guided', modelPolicy: { kind: 'follow-coding-agent' }, controls: {},
            authority: { profile: 'phase-8b-project' },
            completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' } });
        for (const [index, scenario] of [
            { name: 'selected write', tool: 'write', args: { path: 'README.md', content: 'changed\n' } },
            { name: 'indirect Bash write', tool: 'bash', args: { command: 'echo changed > README.md' } },
            { name: 'indirect validation', tool: 'run_validation', args: { targetId: 'validation-1' } },
            { name: 'unselected edit', tool: 'edit', args: { path: 'README.md', edits: [{ oldText: 'stable', newText: 'changed' }] } },
            { name: 'stale finding', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-999', quote: 'stable source', summary: 'Unsupported claim.' }] } },
            { name: 'empty findings', tool: 'research_submit', args: { findings: [] } },
            { name: 'duplicate findings', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-1', quote: 'stable source', summary: 'One.' },
                { observationId: 'research-tool-1', quote: 'stable source', summary: 'Two.' }] }, readFirst: true },
            { name: 'unsupported quote', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-1', quote: 'unrelated source',
                    summary: 'This is not in the cited read.' }] }, readFirst: true },
            { name: 'truncated final', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-1', quote: 'stable source',
                    summary: 'Source is stable.' }] },
                readFirst: true, truncated: true },
            { name: 'empty final', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-1', quote: 'stable source',
                    summary: 'Source is stable.' }] },
                readFirst: true, emptyFinal: true }
        ].entries()) {
            const runId = `denial-run-${index + 1}`;
            await store.createRun(project, { version: 1, id: runId, taskId: 'denial-task',
                status: 'pending', executionStrategy: 'guided', grantId: 'denial-grant', grantRevision: 0,
                requestedPolicy: { kind: 'follow-coding-agent' }, projectRoot: '.',
                createdAt: at, changedFiles: [], validationResults: [] });
            const grant = createDefaultExecutionGrant({ id: 'denial-grant', revision: 0,
                taskId: 'denial-task', acceptedAt: new Date().toISOString(),
                toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project,
                    taskId: 'denial-task', grantRevision: 0, connectionId: 'local',
                    modelId: 'fixture-model', grantId: 'denial-grant', executionMode: 'isolated' },
                ['read', 'write', 'bash', 'run_validation', 'find']) });
            let released = false;
            const host: any = { currentWorkContextId: `research-context-${index + 1}`,
                async start() {}, async runWork(_prompt: string, tool: (value: any) => Promise<any>) {
                    if (scenario.readFirst) assert.equal((await call(tool, 1, 'read',
                        { path: 'README.md' })).status, 'completed');
                    try { await call(tool, scenario.readFirst ? 2 : 1,
                        scenario.tool, scenario.args); }
                    catch { /* Denial is checked through the run result and archive. */ }
                    return { modelId: 'fixture-model', text: scenario.emptyFinal ? '' : 'Attempted.',
                        textTruncated: scenario.truncated, terminal: true };
                }, dispose() { released = true; } };
            const adapter = new PiWorkExecutionAdapter({ async bind() {
                return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
            }, async assertWorkSelection() {} } as any,
            { create: () => host, release(value: any) { value.dispose(); } } as any,
            () => workspace!, () => []);
            const handle = await adapter.startGuidedResearch({ projectRoot: project,
                executionRoot: workspace.root, grant, taskId: 'denial-task', runId,
                executionStrategy: 'guided', executionMode: 'isolated', connectionId: 'local',
                registrationId: 'local', modelId: 'fixture-model', prompt: 'Inspect source',
                acceptedTask: { objective: 'Inspect README.md', instructions: 'Report source evidence.' },
                onEvent() {} }, store);
            await assert.rejects(handle.result, undefined, scenario.name);
            assert.equal(released, true, scenario.name);
            assert.equal(await readFile(join(project, 'README.md'), 'utf8'), 'stable source\n');
            assert.equal(await readFile(join(workspace.root, 'README.md'), 'utf8'), 'stable source\n');
            const archive = (await store.readPhaseArchive(project, runId)).records;
            assert.equal(archive.some(record => record.kind === 'finding'), false, scenario.name);
            for (const failure of archive.filter(record => record.kind === 'failure'))
                assert.equal(failure.sourceHash, undefined, scenario.name);
        }
    } finally { await workspace?.dispose(); await rm(base, { recursive: true, force: true }); }
});

test('cancelled Research and a failed finding archive cannot settle or retain Pi', async () => {
    const base = await mkdtemp(join(tmpdir(), 'dope-guided-settlement-'));
    const project = join(base, 'project');
    let workspace: ExecutionWorkspace | undefined;
    try {
        await mkdir(project);
        await writeFile(join(project, 'README.md'), 'stable source\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'README.md'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'fixture'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const store = new AgentStore();
        await store.createTask(project, { version: 1, id: 'settlement-task', createdAt: at,
            objective: 'Inspect README.md', instructions: 'Report the source baseline.',
            projectRoot: '.', executionStrategy: 'guided', modelPolicy: { kind: 'follow-coding-agent' },
            controls: {}, authority: { profile: 'phase-8b-project' },
            completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' } });
        const grant = createDefaultExecutionGrant({ id: 'settlement-grant', revision: 0,
            taskId: 'settlement-task', acceptedAt: new Date().toISOString(),
            toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project,
                taskId: 'settlement-task', grantRevision: 0, connectionId: 'local',
                modelId: 'fixture-model', grantId: 'settlement-grant', executionMode: 'isolated' },
            ['read']) });
        const start = async (runId: string, host: any, runStore: AgentStore) => {
            await store.createRun(project, { version: 1, id: runId, taskId: 'settlement-task',
                status: 'pending', executionStrategy: 'guided', grantId: 'settlement-grant',
                grantRevision: 0, requestedPolicy: { kind: 'follow-coding-agent' },
                projectRoot: '.', createdAt: at, changedFiles: [], validationResults: [] });
            const adapter = new PiWorkExecutionAdapter({ async bind() {
                return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
            }, async assertWorkSelection() {} } as any,
            { create: () => host, release(value: any) { value.dispose(); } } as any,
            () => workspace!, () => []);
            return adapter.startGuidedResearch({ projectRoot: project,
                executionRoot: workspace!.root, grant, taskId: 'settlement-task', runId,
                executionStrategy: 'guided', executionMode: 'isolated', connectionId: 'local',
                registrationId: 'local', modelId: 'fixture-model', prompt: 'Inspect source',
                acceptedTask: { objective: 'Inspect README.md',
                    instructions: 'Report the source baseline.' }, onEvent() {} }, runStore);
        };
        let ready!: () => void;
        const readFinished = new Promise<void>(resolve => { ready = resolve; });
        let rejectWork: ((error: Error) => void) | undefined;
        let cancelledHostReleased = false;
        const cancellingHost: any = { currentWorkContextId: 'cancel-context-1', async start() {},
            async runWork(_prompt: string, tool: (value: any) => Promise<any>) {
                assert.equal((await call(tool, 1, 'read', { path: 'README.md' })).status, 'completed');
                return new Promise((_resolve, reject) => { rejectWork = reject; ready(); });
            }, dispose() { cancelledHostReleased = true; rejectWork?.(new Error('stopped')); } };
        const cancelled = await start('cancel-run', cancellingHost, store);
        await readFinished;
        await cancelled.cancel();
        await assert.rejects(cancelled.result);
        await assert.rejects(cancelled.planningContext);
        assert.equal(cancelledHostReleased, true);
        assert.deepEqual((await store.readPhaseArchive(project, 'cancel-run')).records.map(record => record.kind),
            ['tool-result']);

        const faultStore = new AgentStore();
        const append = faultStore.appendPhaseArchive.bind(faultStore);
        faultStore.appendPhaseArchive = async (root, runId, input) => {
            if (input.kind === 'finding') throw new Error('injected finding archive failure');
            return append(root, runId, input);
        };
        let failedHostReleased = false;
        const failingHost: any = { currentWorkContextId: 'archive-context-1', async start() {},
            async runWork(_prompt: string, tool: (value: any) => Promise<any>) {
                assert.equal((await call(tool, 1, 'read', { path: 'README.md' })).status, 'completed');
                assert.equal((await call(tool, 2, 'research_submit', { findings: [{
                    observationId: 'research-tool-1', quote: 'stable source',
                    summary: 'README.md provides the source baseline.' }] })).status, 'completed');
                return { modelId: 'fixture-model', text: 'Research settled.', terminal: true };
            }, dispose() { failedHostReleased = true; } };
        const failed = await start('archive-run', failingHost, faultStore);
        await assert.rejects(failed.result, /injected finding archive failure/);
        await assert.rejects(failed.planningContext);
        assert.equal(failedHostReleased, true);
        assert.deepEqual((await store.readPhaseArchive(project, 'archive-run')).records.map(record => record.kind),
            ['tool-result']);
        assert.equal(await readFile(join(project, 'README.md'), 'utf8'), 'stable source\n');
        assert.equal(await readFile(join(workspace.root, 'README.md'), 'utf8'), 'stable source\n');
    } finally { await workspace?.dispose(); await rm(base, { recursive: true, force: true }); }
});
