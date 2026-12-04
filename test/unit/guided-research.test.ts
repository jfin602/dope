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
    WORK_TOOL_CATALOG_REVISION, GUIDED_RESEARCH_SUBMIT_SCHEMA_HASH,
    GUIDED_PLAN_SUBMIT_SCHEMA_HASH } from '../../packages/agent-core/lib/work-tool-selection.js';
import { checkedGuidedPlan } from '../../packages/theia-extension/lib/node/guided-plan.js';
import { PiWorkExecutionAdapter } from '../../packages/theia-extension/lib/node/pi-work-execution.js';
import { PiRuntimeFactory } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';
import { projectInspectorArchive } from '../../packages/theia-extension/lib/browser/work-inspector-binding.js';

const execute = promisify(execFile);
const at = '2026-12-03T12:00:00Z';
const submitContract = { revision: WORK_TOOL_CATALOG_REVISION,
    piVersion: WORK_PI_VERSION, schemaHash: GUIDED_RESEARCH_SUBMIT_SCHEMA_HASH };
const call = (tool: (value: any) => Promise<any>, id: number, name: string, args: unknown) => {
    const registration = workToolRegistration(name);
    return tool({ id, name, arguments: args, contract: registration ? {
        revision: WORK_TOOL_CATALOG_REVISION, piVersion: WORK_PI_VERSION,
        schemaHash: registration.schemaHash } : name === 'plan_submit' ? {
        ...submitContract, schemaHash: GUIDED_PLAN_SUBMIT_SCHEMA_HASH } : submitContract });
};

test('mock provider reaches the real Pi host, broker and durable Research archive',
    { timeout: 30_000 }, async () => {
    const base = await mkdtemp(join(tmpdir(), 'dope-guided-provider-'));
    const project = join(base, 'project');
    const acceptedInstructions = 'Report its source baseline. Later edit game/game.js and run validation-1.';
    const requests: any[] = [];
    const providerErrors: unknown[] = [];
    const provider = createServer(async (request, response) => {
        try {
            let json = '';
            for await (const chunk of request) json += chunk;
            const body = JSON.parse(json);
            requests.push(body);
            const turn = requests.length;
            assert.deepEqual(body.tools.map((tool: any) => tool.function.name).sort(),
                turn <= 3 ? ['read', 'research_submit'] : turn <= 5 ? ['plan_submit', 'read'] :
                    ['archive_recall', 'read', 'write']);
            if (turn === 1) {
                const prompt = JSON.stringify(body.messages);
                assert.ok(prompt.indexOf('Current phase: Research only') <
                    prompt.indexOf('ACCEPTED TASK — requirements for later phases'));
                assert.match(prompt, /Start with paths named in the accepted task/);
                assert.doesNotMatch(prompt, /list the project root for orientation/);
                assert.match(prompt, /Read README\.md before concluding/);
                assert.ok(prompt.includes(acceptedInstructions));
                assert.ok(prompt.indexOf('Current phase: Research only') <
                    prompt.indexOf(acceptedInstructions));
            }
            if (turn === 2) assert.match(JSON.stringify(body.messages), /Research observation ID: research-tool-1/);
            const delta = turn === 1 ? { role: 'assistant', tool_calls: [{ index: 0,
                id: 'research-read', type: 'function', function: { name: 'read',
                    arguments: '{"path":"README.md"}' } }] } : turn === 2 ?
                { role: 'assistant', tool_calls: [{ index: 0, id: 'research-findings',
                    type: 'function', function: { name: 'research_submit',
                        arguments: JSON.stringify({ findings: [{ observationId: 'research-tool-1',
                            summary: 'README.md establishes the source baseline.' }] }) } }] } :
                turn === 4 ? { role: 'assistant', tool_calls: [{ index: 0, id: 'plan-submit',
                    type: 'function', function: { name: 'plan_submit', arguments: JSON.stringify({
                        steps: [{ id: 'inspect-source', position: 1, task: 'Report README baseline',
                            context: 'The brokered README read says stable source.',
                            evidenceRefs: ['research-finding-1'],
                            rules: [{ path: 'AGENTS.md', hash:
                                /broker source ([a-f0-9]{64})/u.exec(JSON.stringify(requests[0].messages))![1] }],
                            completion: 'Report the observed baseline.',
                            requirementRefs: ['objective', 'instruction-1'],
                            files: [{ path: 'README.md', status: 'observed' }] },
                        { id: 'confirm-source', position: 2, task: 'Confirm README baseline',
                            context: 'The brokered README read says stable source.',
                            evidenceRefs: ['research-finding-1'],
                            rules: [{ path: 'AGENTS.md', hash:
                                /broker source ([a-f0-9]{64})/u.exec(JSON.stringify(requests[0].messages))![1] }],
                            completion: 'Confirm the baseline from current source.',
                            requirementRefs: ['objective', 'instruction-1'],
                            files: [{ path: 'README.md', status: 'observed' }] }] }) } }] } :
                turn === 6 ? { role: 'assistant', tool_calls: [{ index: 0,
                    id: 'implementation-recall', type: 'function', function: { name: 'archive_recall',
                        arguments: '{"phase":"research","text":"README.md establishes","limit":1}' } }] } :
                { role: 'assistant', content: turn === 3 ? 'Research settled.' :
                    turn === 5 ? 'Planning settled.' : 'Current step reported done.' };
            const choice = { index: 0, delta, finish_reason: [1, 2, 4, 6].includes(turn) ? 'tool_calls' : 'stop' };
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
            objective: 'Inspect README.md', instructions: acceptedInstructions,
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
            ['read', 'write']) });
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
            assert.deepEqual(opened.tools.sort(), options.workToolNames.slice().sort());
            return { endpoint, registryRevision: 1 };
        }, async assertWorkSelection() {} } as any, new PiRuntimeFactory(), () => workspace!, () => []);
        const handle = await adapter.startGuidedResearch({ projectRoot: project,
            executionRoot: workspace.root, grant, taskId: 'provider-task', runId: 'provider-run',
            executionStrategy: 'guided', executionMode: 'isolated', connectionId: 'local',
            registrationId: 'local', modelId: 'fixture-model', prompt: 'Unrelated prior text',
            acceptedTask: { objective: 'Inspect README.md', instructions: acceptedInstructions },
            onEvent: event => events.push(event) }, store);
        await handle.result;
        planning = await handle.planningContext;
        assert.equal(planning.contextId, planning.host.currentWorkContextId);
        const sealed = await (planning as any).capturePlan();
        assert.match(sealed.hash, /^[a-f0-9]{64}$/);
        assert.equal(planning.contextId, planning.host.currentWorkContextId);
        assert.equal(requests.length, 5);
        assert.match(JSON.stringify(requests[0].messages), /Read README.md before concluding/);
        assert.match(JSON.stringify(requests[0].messages), /Report its source baseline/);
        assert.doesNotMatch(JSON.stringify(requests[0].messages), /Unrelated prior text/);
        assert.match(JSON.stringify(requests[1].messages), /stable source/);
        assert.match(JSON.stringify(requests[3].messages), /Research settled/);
        assert.match(JSON.stringify(requests[3].messages), /stable source/);
        const records = (await new AgentStore().readPhaseArchive(project, 'provider-run')).records;
        assert.deepEqual(records.map(record => record.kind), ['tool-result', 'finding', 'plan']);
        assert.equal(records[2].recordId, sealed.recordId);
        assert.equal(JSON.parse(records[2].excerpt!).hash, sealed.hash);
        assert.equal(records[1].effectId, records[0].recordId);
        assert.match(records[1].excerpt ?? '', /Model interpretation: README.md establishes/);
        assert.match(records[1].excerpt ?? '', /Broker source evidence: research-tool-1/);
        assert.doesNotMatch(records[1].excerpt ?? '', /stable source/);
        const readPage = JSON.parse(records[0].excerpt!);
        assert.equal(readPage.text, 'stable source\n');
        assert.equal(records[1].sourceHash, records[0].sourceHash);
        assert.notEqual(records[1].sourceHash, readPage.contentHash);
        assert.match(records[0].sourceHash ?? '', /^[a-f0-9]{64}$/);
        assert.ok(events.some(event => event.kind === 'work-observation' &&
            event.toolName === 'read' && event.phase === 'completed' && event.brokerInvoked));
        assert.ok(events.some(event => event.kind === 'work-observation' &&
            event.toolName === 'research_submit' && event.phase === 'completed'));
        let implementation: Awaited<ReturnType<typeof adapter.startGuidedImplementation>> | undefined;
        const reported: string[] = [];
        implementation = await adapter.startGuidedImplementation({ projectRoot: project,
            executionRoot: workspace.root, grant, taskId: 'provider-task', runId: 'provider-run',
            executionStrategy: 'guided', executionMode: 'isolated', connectionId: 'local',
            registrationId: 'local', modelId: 'fixture-model', prompt: 'Unrelated prior text',
            guidedRecallRunIds: ['provider-run'],
            acceptedTask: { objective: 'Inspect README.md', instructions: acceptedInstructions },
            workSession: { async onTurnSettled() {
                    if (reported.length === 2) implementation?.finishWorkSession?.();
                },
                async onMessageAccepted() {}, async onStepCard(index, hash) {
                    assert.ok(index === 0 || index === 1); assert.match(hash, /^[a-f0-9]{64}$/);
                }, async onStepReported(index, id) {
                    assert.equal(index, reported.length); reported.push(id);
                }, async assertStepBoundary() {} },
            onEvent: event => events.push(event) }, store);
        await implementation.result;
        assert.deepEqual(reported, ['inspect-source', 'confirm-source']);
        assert.equal(requests.length, 8);
        const firstImplementation = JSON.stringify(requests[5].messages);
        assert.match(firstImplementation, /Report README baseline/);
        assert.doesNotMatch(firstImplementation, /Research settled|Planning settled|Unrelated prior text/);
        const withinStep = JSON.stringify(requests[6].messages);
        assert.match(withinStep, /Report README baseline|stable source/);
        const secondImplementation = JSON.stringify(requests[7].messages);
        assert.match(secondImplementation, /Confirm README baseline/);
        assert.doesNotMatch(secondImplementation, /Report README baseline|Research settled|Planning settled/);
        const after = (await store.readPhaseArchive(project, 'provider-run')).records;
        assert.ok(after.some(record => record.kind === 'tool-result' &&
            record.excerpt?.includes('research-finding-1')));
        assert.equal(after.at(-1)?.recordId, 'implementation-step-2');
        assert.ok(after.findIndex(record => record.recordId === 'implementation-step-1') <
            after.findIndex(record => record.recordId === 'implementation-step-2'));
        const contexts = events.filter(event => event.kind === 'context-request')
            .map(event => event.observation.contextId);
        assert.ok(contexts.length >= 2);
        assert.notEqual(contexts.at(-2), contexts.at(-1));
        const restarted = (await new AgentStore().readPhaseArchive(project, 'provider-run')).records;
        assert.deepEqual(restarted.map(record => record.recordId), after.map(record => record.recordId));
        const projected = projectInspectorArchive(restarted, sealed.recordId);
        assert.equal(projected.plan.recordId, sealed.recordId);
        assert.ok(projected.markers.some(marker => marker.summary.includes('recall')));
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
            ['read', 'ls', 'write', 'bash', 'run_validation', 'find']) });
        const offered: string[][] = [];
        const prompts: string[] = [];
        let releases = 0;
        const active: string[][] = [];
        const host: any = { currentWorkContextId: 'research-context-1', async start() {},
            async setActiveWorkTools(names: string[]) { active.push(names); },
            async runWork(prompt: string, tool: (value: any) => Promise<any>) {
                prompts.push(prompt);
                if (prompt.includes('Guided Planning')) {
                    const submitted = await call(tool, 4, 'plan_submit', { steps: [{
                        id: 'report-baseline', position: 1, task: 'Report the project purpose',
                        context: 'README.md describes safe research.',
                        evidenceRefs: ['research-finding-1'],
                        rules: [{ path: 'AGENTS.md',
                            hash: /broker source ([a-f0-9]{64})/u.exec(prompts[0])![1] }],
                        completion: 'State the source-grounded purpose.',
                        requirementRefs: ['objective', 'instruction-1'],
                        files: [{ path: 'README.md', status: 'observed' }]
                    }] });
                    assert.equal(submitted.status, 'completed');
                    return { modelId: 'fixture-model', text: 'Planning complete.', terminal: true };
                }
                if (prompt.includes('Research handoff')) {
                    const duplicate = await call(tool, 5, 'research_submit', { findings: [
                        { observationId: 'research-tool-2', summary: 'First interpretation.' },
                        { observationId: 'research-tool-2', summary: 'Second interpretation.' }] });
                    assert.equal(duplicate.status, 'failed');
                    assert.match(duplicate.output, /duplicate observation ID/);
                    const submitted = await call(tool, 6, 'research_submit', { findings: [{
                        observationId: 'research-tool-2',
                        summary: 'README.md describes the project.' }] });
                    assert.equal(submitted.status, 'completed');
                    return { modelId: 'fixture-model', text: 'Research complete.', terminal: true };
                }
                const listing = await call(tool, 1, 'ls', { path: '.' });
                assert.equal(listing.status, 'completed');
                assert.match(listing.output, /README\.md/);
                const read = await call(tool, 2, 'read', { path: 'README.md', limit: 4 });
                assert.equal(read.status, 'completed');
                assert.match(read.output, /Research observation ID: research-tool-2/);
                const uncitable = await call(tool, 3, 'research_submit', { findings: [{
                    observationId: 'research-tool-1', summary: 'A directory listing proves project behavior.' }] });
                assert.equal(uncitable.status, 'failed');
                assert.match(uncitable.output, /observation ID research-tool-1 unavailable/);
                const archiveRead = store.readPhaseArchiveRecord.bind(store);
                store.readPhaseArchiveRecord = async (...args) => {
                    const record = await archiveRead(...args);
                    return record && { ...record, omitted: 'oversized' };
                };
                try {
                    const omitted = await call(tool, 4, 'research_submit', { findings: [{
                        observationId: 'research-tool-2', summary: 'README.md describes the project.' }] });
                    assert.equal(omitted.status, 'failed');
                    assert.match(omitted.output, /observation ID research-tool-2 noncitable/);
                } finally { store.readPhaseArchiveRecord = archiveRead; }
                return { modelId: 'fixture-model', text: '', terminal: true };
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
        assert.deepEqual(offered, [['read', 'ls', 'find', 'research_submit', 'plan_submit']]);
        assert.deepEqual(active, [['read', 'ls', 'find', 'research_submit'], ['research_submit']]);
        assert.match(prompts[0], /Inspect README\.md/);
        assert.match(prompts[0], /Find the project purpose in README\.md/);
        assert.match(prompts[0], /Read README\.md before making claims/);
        assert.match(prompts[0], /distinct completed read observation IDs and concise relevance summaries/);
        assert.ok(prompts[0].indexOf('Current phase: Research only') <
            prompts[0].indexOf('ACCEPTED TASK — requirements for later phases'));
        assert.doesNotMatch(prompts[0], /Prior segment text/);
        assert.match(prompts[1], /Research handoff/);
        assert.match(prompts[1], /research-tool-2: README\.md/);
        const records = (await new AgentStore().readPhaseArchive(project, 'research-run')).records;
        assert.deepEqual(records.map(record => record.kind), ['tool-result', 'tool-result', 'finding']);
        assert.equal(records[0].path, undefined);
        assert.equal(records[2].effectId, records[1].recordId);
        assert.equal(records[1].path, 'README.md');
        const sealed = await planning.capturePlan();
        assert.deepEqual(active, [['read', 'ls', 'find', 'research_submit'], ['research_submit'],
            ['read', 'plan_submit']]);
        assert.equal(planning.contextId, host.currentWorkContextId);
        assert.match(prompts[2], /Guided Planning/);
        const archived = (await new AgentStore().readPhaseArchive(project, 'research-run')).records;
        assert.deepEqual(archived.map(record => record.kind), ['tool-result', 'tool-result', 'finding', 'plan']);
        assert.equal(archived[3].recordId, sealed.recordId);
        assert.equal(JSON.parse(archived[3].excerpt!).hash, sealed.hash);
        await assert.rejects(planning.capturePlan(), /already claimed|unavailable/);
        const valid = JSON.parse(archived[3].excerpt!).steps;
        const input = { task: { objective: 'Inspect README.md',
            instructions: 'Find the project purpose in README.md.' }, records: archived,
            rules: valid[0].rules, executionRoot: workspace.root, grant };
        const rechecked = await checkedGuidedPlan({ steps: valid }, input);
        assert.equal(rechecked.hash, sealed.hash);
        assert.equal(rechecked.recordId, sealed.recordId);
        assert.deepEqual(JSON.parse(archived[3].excerpt!).requirements, rechecked.requirements);
        const reject = async (steps: any[], pattern: RegExp) =>
            assert.rejects(checkedGuidedPlan({ steps }, input), pattern);
        await reject([{ ...valid[0], evidenceRefs: ['foreign-finding'] }], /evidence/);
        await reject([{ ...valid[0], evidenceRefs: ['research-finding-1', 'research-finding-1'] }], /partial/);
        await reject([{ ...valid[0], requirementRefs: ['objective'] }], /requirements/);
        await reject([{ ...valid[0], requirementRefs: ['objective', 'foreign-requirement'] }], /requirement/);
        await reject([{ ...valid[0], rules: [] }], /partial|rules/);
        await reject([{ ...valid[0], rules: [{ path: 'AGENTS.md', hash: 'f'.repeat(64) }] }], /rule/);
        await reject([{ ...valid[0], unexpected: 'field' }], /partial/);
        await reject([{ ...valid[0], position: 2 }], /partial/);
        await reject([valid[0], { ...valid[0], position: 2 }], /duplicate/);
        await reject([{ ...valid[0], context: 'x'.repeat(9000) }], /limit/);
        await reject([{ ...valid[0], files: [{ path: 'missing.md', status: 'observed' }] }], /source/);
        await reject([{ ...valid[0], files: [{ path: 'README.md', status: 'proposed' }] }], /source/);
        await assert.rejects(checkedGuidedPlan({ steps: valid }, { ...input,
            records: archived.map(record => record.kind === 'tool-result' ?
                { ...record, sourceHash: 'f'.repeat(64) } : record) }), /evidence/);
        assert.equal((await new AgentStore().readPhaseArchive(project, 'research-run')).records.length, 4);
        assert.equal(releases, 1);
        assert.equal(await readFile(join(project, 'README.md'), 'utf8'),
            'This project demonstrates safe research.\n');
        assert.equal(await readFile(join(workspace.root, 'README.md'), 'utf8'),
            'This project demonstrates safe research.\n');
    } finally { await workspace?.dispose(); await rm(base, { recursive: true, force: true }); }
});

test('Planning refuses unsettled, denied, stale and uncommitted plan seals', async () => {
    for (const scenario of ['archive-failure', 'cancelled', 'source-drift', 'denied-write',
        'denied-bash', 'denied-validation', 'invalid-plan', 'duplicate-submit',
        'partial-turn', 'truncated-turn'] as const) {
        const base = await mkdtemp(join(tmpdir(), `dope-guided-plan-${scenario}-`));
        const project = join(base, 'project');
        let workspace: ExecutionWorkspace | undefined;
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
            await store.createTask(project, { version: 1, id: 'plan-task', createdAt: at,
                objective: 'Inspect README.md', instructions: 'Report the source baseline.',
                projectRoot: '.', executionStrategy: 'guided', modelPolicy: { kind: 'follow-coding-agent' },
                controls: {}, authority: { profile: 'phase-8b-project' },
                completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' } });
            await store.createRun(project, { version: 1, id: 'plan-run', taskId: 'plan-task',
                status: 'pending', executionStrategy: 'guided', grantId: 'plan-grant', grantRevision: 0,
                requestedPolicy: { kind: 'follow-coding-agent' }, projectRoot: '.', createdAt: at,
                changedFiles: [], validationResults: [] });
            const grant = createDefaultExecutionGrant({ id: 'plan-grant', revision: 0,
                taskId: 'plan-task', acceptedAt: new Date().toISOString(),
                toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project,
                    taskId: 'plan-task', grantRevision: 0, connectionId: 'local',
                    modelId: 'fixture-model', grantId: 'plan-grant', executionMode: 'isolated' },
                ['read', 'write', 'bash', 'run_validation']) });
            if (scenario === 'archive-failure') {
                const append = store.appendPhaseArchive.bind(store);
                store.appendPhaseArchive = async (root, runId, input) => {
                    if (input.kind === 'plan') throw new Error('injected plan archive failure');
                    return append(root, runId, input);
                };
            }
            let firstPrompt = '';
            let planningReady!: () => void;
            const planningSubmitted = new Promise<void>(resolve => { planningReady = resolve; });
            let rejectPlanning: ((error: Error) => void) | undefined;
            let released = false;
            const host: any = { currentWorkContextId: 'shared-context', async start() {},
                async setActiveWorkTools() {},
                async runWork(prompt: string, tool: (value: any) => Promise<any>) {
                    if (!prompt.includes('Guided Planning')) {
                        firstPrompt = prompt;
                        assert.equal((await call(tool, 1, 'read', { path: 'README.md' })).status, 'completed');
                        assert.equal((await call(tool, 2, 'research_submit', { findings: [{
                            observationId: 'research-tool-1',
                            summary: 'README.md establishes the source baseline.' }] })).status, 'completed');
                        return { modelId: 'fixture-model', text: 'Research settled.', terminal: true };
                    }
                    const denied = { 'denied-write': ['write', { path: 'README.md', content: 'changed\n' }],
                        'denied-bash': ['bash', { command: 'echo changed > README.md' }],
                        'denied-validation': ['run_validation', { targetId: 'validation-1' }] } as const;
                    if (scenario in denied) {
                        const [name, args] = denied[scenario as keyof typeof denied];
                        await assert.rejects(call(tool, 3, name, args), /read only|permits selected read/i);
                    }
                    const steps = [{ id: 'report-source', position: 1, task: 'Report README baseline',
                        context: 'README.md says stable source.', evidenceRefs: ['research-finding-1'],
                        rules: [{ path: 'AGENTS.md',
                            hash: /broker source ([a-f0-9]{64})/u.exec(firstPrompt)![1] }],
                        completion: 'Report the observed baseline.',
                        requirementRefs: scenario === 'invalid-plan' ? ['objective'] :
                            ['objective', 'instruction-1'],
                        files: [{ path: 'README.md', status: 'observed' }] }];
                    assert.equal((await call(tool, 4, 'plan_submit', { steps })).status, 'completed');
                    if (scenario === 'duplicate-submit')
                        await assert.rejects(call(tool, 5, 'plan_submit', { steps }), /duplicate/);
                    if (scenario === 'source-drift')
                        await writeFile(join(workspace!.root, 'README.md'), 'external drift\n');
                    if (scenario === 'cancelled') {
                        planningReady();
                        return new Promise((_resolve, reject) => { rejectPlanning = reject; });
                    }
                    return { modelId: 'fixture-model', text: 'Planning settled.',
                        terminal: scenario !== 'partial-turn', textTruncated: scenario === 'truncated-turn' };
                }, dispose() { released = true; rejectPlanning?.(new Error('planning cancelled')); } };
            const adapter = new PiWorkExecutionAdapter({ async bind() {
                return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
            }, async assertWorkSelection() {} } as any,
            { create: () => host, release(value: any) { value.dispose(); } } as any,
            () => workspace!, () => []);
            const handle = await adapter.startGuidedResearch({ projectRoot: project,
                executionRoot: workspace.root, grant, taskId: 'plan-task', runId: 'plan-run',
                executionStrategy: 'guided', executionMode: 'isolated', connectionId: 'local',
                registrationId: 'local', modelId: 'fixture-model', prompt: 'Prior text',
                acceptedTask: { objective: 'Inspect README.md', instructions: 'Report the source baseline.' },
                onEvent() {} }, store);
            await handle.result;
            const planning = await handle.planningContext;
            const pending = planning.capturePlan();
            if (scenario === 'cancelled') { await planningSubmitted; await handle.cancel(); }
            await assert.rejects(pending, undefined, scenario);
            assert.equal(released, true, scenario);
            assert.equal((await new AgentStore().readPhaseArchive(project, 'plan-run')).records
                .some(record => record.kind === 'plan'), false, scenario);
            assert.equal(await readFile(join(project, 'README.md'), 'utf8'), 'stable source\n');
            assert.equal(await readFile(join(workspace.root, 'README.md'), 'utf8'),
                scenario === 'source-drift' ? 'external drift\n' : 'stable source\n');
        } finally { await workspace?.dispose(); await rm(base, { recursive: true, force: true }); }
    }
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
            { name: 'premature plan submission', tool: 'plan_submit', args: { steps: [] } },
            { name: 'stale finding', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-999', summary: 'Unsupported claim.' }] } },
            { name: 'empty findings', tool: 'research_submit', args: { findings: [] } },
            { name: 'duplicate findings', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-1', summary: 'One.' },
                { observationId: 'research-tool-1', summary: 'Two.' }] }, readFirst: true },
            { name: 'foreign observation', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-1', summary: 'A different run read this file.' }] } },
            { name: 'failed read observation', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-1', summary: 'A failed read cannot support a claim.' }] },
                failedRead: true },
            { name: 'empty summary', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-1', summary: ' ' }] }, readFirst: true },
            { name: 'oversized summary', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-1', summary: 'x'.repeat(1001) }] }, readFirst: true },
            { name: 'retired quote schema', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-1', quote: 'unrelated source',
                    summary: 'This is not in the cited read.' }] }, readFirst: true },
            { name: 'truncated final', tool: 'research_submit', args: { findings: [
                { observationId: 'research-tool-1',
                    summary: 'Source is stable.' }] },
                readFirst: true, truncated: true },
            { name: 'empty final', tool: 'read', args: { path: 'README.md' },
                emptyFinal: true },
            { name: 'prose-only final', tool: 'read', args: { path: 'README.md' } }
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
                async start() {}, async setActiveWorkTools() {},
                async runWork(prompt: string, tool: (value: any) => Promise<any>) {
                    if (prompt.includes('Research handoff'))
                        return { modelId: 'fixture-model', text: '', terminal: true };
                    if (scenario.readFirst) assert.equal((await call(tool, 1, 'read',
                        { path: 'README.md' })).status, 'completed');
                    if ('failedRead' in scenario) await assert.rejects(call(tool, 1, 'read',
                        { path: 'missing.md' }));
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
        const start = async (runId: string, host: any, runStore: AgentStore, runGrant = grant) => {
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
                executionRoot: workspace!.root, grant: runGrant, taskId: 'settlement-task', runId,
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
            async setActiveWorkTools() {},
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
            ['tool-result', 'failure']);

        const faultStore = new AgentStore();
        const append = faultStore.appendPhaseArchive.bind(faultStore);
        faultStore.appendPhaseArchive = async (root, runId, input) => {
            if (input.kind === 'finding') throw new Error('injected finding archive failure');
            return append(root, runId, input);
        };
        let failedHostReleased = false;
        const failingHost: any = { currentWorkContextId: 'archive-context-1', async start() {},
            async setActiveWorkTools() {},
            async runWork(_prompt: string, tool: (value: any) => Promise<any>) {
                assert.equal((await call(tool, 1, 'read', { path: 'README.md' })).status, 'completed');
                assert.equal((await call(tool, 2, 'research_submit', { findings: [{
                    observationId: 'research-tool-1',
                    summary: 'README.md provides the source baseline.' }] })).status, 'completed');
                return { modelId: 'fixture-model', text: 'Research settled.', terminal: true };
            }, dispose() { failedHostReleased = true; } };
        const failed = await start('archive-run', failingHost, faultStore);
        await assert.rejects(failed.result, /injected finding archive failure/);
        await assert.rejects(failed.planningContext);
        assert.equal(failedHostReleased, true);
        assert.deepEqual((await store.readPhaseArchive(project, 'archive-run')).records.map(record => record.kind),
            ['tool-result', 'failure']);
        const driftingHost: any = { currentWorkContextId: 'drift-context-1', async start() {},
            async setActiveWorkTools() {},
            async runWork(_prompt: string, tool: (value: any) => Promise<any>) {
                assert.equal((await call(tool, 1, 'read', { path: 'README.md' })).status, 'completed');
                assert.equal((await call(tool, 2, 'research_submit', { findings: [{
                    observationId: 'research-tool-1', summary: 'README.md provides the source baseline.' }] })).status,
                'completed');
                await writeFile(join(workspace!.root, 'README.md'), 'external drift\n');
                return { modelId: 'fixture-model', text: 'Research settled.', terminal: true };
            }, dispose() {} };
        const drifted = await start('drift-run', driftingHost, store);
        await assert.rejects(drifted.result);
        await assert.rejects(drifted.planningContext);
        assert.deepEqual((await store.readPhaseArchive(project, 'drift-run')).records.map(record => record.kind),
            ['tool-result', 'failure']);
        const mutableGrant = structuredClone(grant);
        const grantDriftHost: any = { currentWorkContextId: 'grant-drift-context-1', async start() {},
            async setActiveWorkTools() {},
            async runWork(_prompt: string, tool: (value: any) => Promise<any>) {
                assert.equal((await call(tool, 1, 'read', { path: 'README.md' })).status, 'completed');
                assert.equal((await call(tool, 2, 'research_submit', { findings: [{
                    observationId: 'research-tool-1', summary: 'README.md provides a source baseline.' }] })).status,
                'completed');
                (mutableGrant as any).revision = 1;
                return { modelId: 'fixture-model', text: 'Research settled.', terminal: true };
            }, dispose() {} };
        const grantDrifted = await start('grant-drift-run', grantDriftHost, store, mutableGrant);
        await assert.rejects(grantDrifted.result, /Work authority changed/);
        await assert.rejects(grantDrifted.planningContext);
        assert.deepEqual((await store.readPhaseArchive(project, 'grant-drift-run')).records.map(record => record.kind),
            ['tool-result', 'failure']);
        assert.equal(await readFile(join(project, 'README.md'), 'utf8'), 'stable source\n');
        assert.equal(await readFile(join(workspace.root, 'README.md'), 'utf8'), 'external drift\n');
    } finally { await workspace?.dispose(); await rm(base, { recursive: true, force: true }); }
});

test('Research clock cues submission, closes investigation, and settles a stalled provider at 270 seconds', async () => {
    const base = await mkdtemp(join(tmpdir(), 'dope-guided-deadline-'));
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
        await store.createTask(project, { version: 1, id: 'deadline-task', createdAt: at,
            objective: 'Inspect README.md', instructions: 'Report source evidence.', projectRoot: '.',
            executionStrategy: 'guided', modelPolicy: { kind: 'follow-coding-agent' }, controls: {},
            authority: { profile: 'phase-8b-project' },
            completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' } });
        const grant = createDefaultExecutionGrant({ id: 'deadline-grant', revision: 0,
            taskId: 'deadline-task', acceptedAt: new Date().toISOString(),
            toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project,
                taskId: 'deadline-task', grantRevision: 0, connectionId: 'local',
                modelId: 'fixture-model', grantId: 'deadline-grant', executionMode: 'isolated' },
            ['read']) });
        const clock = { time: 0, nextId: 0, timers: new Map<number, { at: number; callback: () => void }>(),
            now() { return this.time; },
            setTimeout(callback: () => void, ms: number) {
                const id = ++this.nextId;
                this.timers.set(id, { at: this.time + ms, callback });
                return id as any;
            },
            clearTimeout(id: number) { this.timers.delete(id); },
            advance(ms: number) {
                this.time += ms;
                for (const [id, timer] of [...this.timers]) if (timer.at <= this.time) {
                    this.timers.delete(id); timer.callback();
                }
            } };
        for (const scenario of ['slow read loop', 'provider stall']) {
            clock.time = 0;
            const runId = scenario === 'slow read loop' ? 'slow-run' : 'stall-run';
            await store.createRun(project, { version: 1, id: runId, taskId: 'deadline-task',
                status: 'pending', executionStrategy: 'guided', grantId: 'deadline-grant', grantRevision: 0,
                requestedPolicy: { kind: 'follow-coding-agent' }, projectRoot: '.',
                createdAt: at, changedFiles: [], validationResults: [] });
            let ready!: (tool: (value: any) => Promise<any>) => void;
            const started = new Promise<(value: any) => Promise<any>>(resolve => { ready = resolve; });
            let rejectWork: ((error: Error) => void) | undefined;
            let disposed = false;
            const events: any[] = [];
            const host: any = { currentWorkContextId: `deadline-${runId}`, async start() {},
                async setActiveWorkTools() {},
                runWork(_prompt: string, tool: (value: any) => Promise<any>) {
                    ready(tool);
                    return new Promise((_resolve, reject) => { rejectWork = reject; });
                }, dispose() { disposed = true; rejectWork?.(new Error('worker stopped')); } };
            const adapter = new PiWorkExecutionAdapter({ async bind() {
                return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
            }, async assertWorkSelection() {} } as any,
            { create: () => host, release(value: any) { value.dispose(); } } as any,
            () => workspace!, () => [], undefined, undefined, clock as any);
            const handle = await adapter.startGuidedResearch({ projectRoot: project,
                executionRoot: workspace.root, grant, taskId: 'deadline-task', runId,
                executionStrategy: 'guided', executionMode: 'isolated', connectionId: 'local',
                registrationId: 'local', modelId: 'fixture-model', prompt: 'Inspect source',
                acceptedTask: { objective: 'Inspect README.md', instructions: 'Report source evidence.' },
                onEvent(event: any) { events.push(event); } }, store);
            const tool = await started;
            if (scenario === 'slow read loop') {
                clock.advance(210_000);
                const read = await call(tool, 1, 'read', { path: 'README.md' });
                assert.equal(read.status, 'completed');
                assert.match(read.output, /Research time is low/);
                assert.ok(events.some(event => event.kind === 'provider-event' &&
                    event.summary === 'Guided Research deadline submission cue delivered after read'));
                clock.advance(30_000);
                const denied = await call(tool, 2, 'read', { path: 'README.md' });
                assert.equal(denied.status, 'failed');
                assert.match(denied.output, /investigation closed/);
                assert.equal((await store.readPhaseArchive(project, runId)).records.filter(
                    record => record.kind === 'tool-result').length, 1);
                clock.advance(30_000);
            } else clock.advance(270_000);
            await assert.rejects(handle.result, /deadline exceeded/);
            await assert.rejects(handle.planningContext);
            assert.equal(disposed, true);
            const records = (await new AgentStore().readPhaseArchive(project, runId)).records;
            assert.equal(records.some(record => record.kind === 'finding'), false);
            const failure = records.find(record => record.recordId === 'research-incomplete');
            assert.ok(failure);
            assert.deepEqual(JSON.parse(failure.excerpt!), { reason: 'deadline exceeded', elapsedMs: 270_000 });
            assert.equal(await readFile(join(project, 'README.md'), 'utf8'), 'stable source\n');
            assert.equal(await readFile(join(workspace.root, 'README.md'), 'utf8'), 'stable source\n');
        }
    } finally { await workspace?.dispose(); await rm(base, { recursive: true, force: true }); }
});
