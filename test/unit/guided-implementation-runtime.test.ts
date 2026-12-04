import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { AgentExecutionRuntime } from '../../packages/theia-extension/lib/node/agent-execution-runtime.js';
import { PiWorkExecutionAdapter } from '../../packages/theia-extension/lib/node/pi-work-execution.js';
import { PiRuntimeFactory } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';
import { projectInspectorArchive } from '../../packages/theia-extension/lib/browser/work-inspector-binding.js';

const execute = promisify(execFile);

for (const scenario of ['passing', 'research-prose', 'recall', 'recall-continuation', 'no-target', 'blocked', 'empty', 'queued',
    'archive-failure', 'reset-failure', 'reset-recovery', 'validation-failure',
    'validation-repair', 'archive-ahead', 'archive-missing', 'candidate-missing',
    'candidate-changed',
    'uncertain-effect', 'denied-recovery', 'inflight-recovery', 'rule-recovery-drift',
    'source-recovery-drift', 'compaction', 'source-drift',
    'cancelled', 'denied'] as const)
test(`Guided Work ${scenario} retains phase and validation truth`,
    { timeout: 40_000 }, async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-guided-runtime-'));
    const store = new AgentStore();
    const requests: any[] = [];
    const compactionRequests: any[] = [];
    const providerOrder: string[] = [];
    const providerErrors: unknown[] = [];
    let releaseStepTwo: (() => void) | undefined;
    const stepTwoHeld = new Promise<void>(resolve => { releaseStepTwo = resolve; });
    const provider = createServer(async (request, response) => {
        try {
            let body = '';
            for await (const part of request) body += part;
            const payload = JSON.parse(body);
            if (JSON.stringify(payload.messages).includes('context summarization assistant')) {
                compactionRequests.push(payload);
                providerOrder.push('compact');
                response.writeHead(200, { 'content-type': 'text/event-stream' });
                response.end('data: ' + JSON.stringify({ id: 'guided-compaction',
                    object: 'chat.completion.chunk', created: 1, model: 'fixture-model',
                    choices: [{ index: 0, delta: { role: 'assistant',
                        content: '## Goal\nFinish the checked current step.\n## Progress\nA brokered read completed; verify source before relying on it.' },
                        finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n');
                return;
            }
            requests.push(payload);
            const turn = requests.length;
            if (turn <= 3) assert.deepEqual(payload.tools.map((item: any) => item.function.name).sort(),
                scenario === 'research-prose' && turn === 3 ? ['research_submit'] : ['read', 'research_submit']);
            if (turn === 4 || turn === 5) assert.deepEqual(payload.tools.map((item: any) => item.function.name).sort(),
                ['plan_submit', 'read']);
            providerOrder.push(`turn-${turn}`);
            if (scenario === 'queued' && turn === 8 || scenario === 'cancelled' && turn === 6)
                await stepTwoHeld;
            const ruleHash = /broker source ([a-f0-9]{64})/u.exec(JSON.stringify(requests[0].messages))?.[1];
            const step = (id: string, position: number, task: string) => ({ id, position, task,
                context: 'The brokered README read says stable source.',
                evidenceRefs: ['research-finding-1'], rules: [{ path: 'AGENTS.md', hash: ruleHash }],
                completion: 'Confirm the baseline from current source.',
                requirementRefs: ['objective', 'instruction-1'],
                files: [{ path: 'README.md', status: 'observed' }] });
            const tool = (name: string, id: string, args: unknown) => ({ role: 'assistant',
                tool_calls: [{ index: 0, id, type: 'function',
                    function: { name, arguments: JSON.stringify(args) } }] });
            const delta = turn === 1 ? tool('read', 'research-read', { path: 'README.md' }) :
                turn === 2 && scenario === 'research-prose' ? { role: 'assistant', content: 'Plan: keep reading.' } :
                turn === 2 ? tool('research_submit', 'research-findings', { findings: [{
                    observationId: 'research-tool-1',
                    summary: 'README.md establishes the source baseline.' }] }) :
                turn === 4 ? tool('plan_submit', 'plan-submit', { steps: [
                    step('inspect-source', 1, 'Inspect README baseline'),
                    step('confirm-source', 2, 'Confirm README baseline')] }) :
                turn === 6 && scenario === 'recall' ?
                    tool('archive_recall', 'requested-recall', { phase: 'research',
                        text: 'stable source', limit: 1 }) :
                turn === 8 && scenario === 'recall-continuation' ?
                    tool('archive_recall', 'continued-recall', { phase: 'research',
                        text: 'stable source', limit: 1 }) :
                turn === 6 && scenario === 'denied' ?
                    tool('write', 'denied-write', { path: '.env', content: 'unsafe' }) :
                turn === 6 && scenario === 'compaction' ?
                    tool('read', 'implementation-large-read', { path: 'LARGE.md', limit: 100 }) :
                turn === 6 && scenario === 'candidate-changed' ?
                    tool('write', 'implementation-write', { path: 'ARTIFACT.md', content: 'verified\n' }) :
                turn === 6 && !['blocked', 'empty'].includes(scenario) ?
                    tool('read', 'implementation-read', { path: 'README.md' }) :
                turn === 9 && scenario === 'validation-repair' ?
                    tool('write', 'repair-write', { path: 'MISSING.md', content: 'repaired\n' }) :
                { role: 'assistant', content: turn === 3 ? 'Research settled.' :
                    turn === 5 ? 'Planning settled.' :
                    scenario === 'blocked' ? 'STEP_BLOCKED' :
                    scenario === 'empty' ? '' : 'Current step reported done.' };
            response.writeHead(200, { 'content-type': 'text/event-stream' });
            response.end('data: ' + JSON.stringify({ id: `guided-${turn}`,
                object: 'chat.completion.chunk', created: 1, model: 'fixture-model',
                    choices: [{ index: 0, delta,
                    finish_reason: (turn === 1 || turn === 2 && scenario !== 'research-prose' || turn === 4) || turn === 8 &&
                        scenario === 'recall-continuation' || turn === 9 &&
                        scenario === 'validation-repair' || turn === 6 &&
                        !['blocked', 'empty'].includes(scenario) ?
                        'tool_calls' : 'stop' }],
                ...(scenario === 'compaction' && turn === 6 ? { usage: {
                    prompt_tokens: 3200, completion_tokens: 32, total_tokens: 3232 } } : {}) }) +
                (scenario === 'compaction' && turn === 6 ?
                    '\n\ndata: ' + JSON.stringify({ id: `guided-${turn}`, object: 'chat.completion.chunk',
                        created: 1, model: 'fixture-model', choices: [],
                        usage: { prompt_tokens: 3200, completion_tokens: 32, total_tokens: 3232 } }) : '') +
                '\n\ndata: [DONE]\n\n');
        } catch (error) {
            providerErrors.push(error);
            response.writeHead(500); response.end();
        }
    });
    provider.listen(0, '127.0.0.1');
    await once(provider, 'listening');
    const endpoint = `http://127.0.0.1:${(provider.address() as { port: number }).port}/v1`;
    const model = { id: 'fixture-model', name: 'Fixture', provider: 'dope-local',
        api: 'openai-completions', baseUrl: endpoint, reasoning: false, input: ['text'],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: scenario === 'compaction' ? 4096 : 8192, maxTokens: 512 };
    const inventory: any = { registry: { version: 1, revision: 1, connections: [{
        version: 1, id: 'local', alias: 'Local', lifecycle: 'enabled',
        config: { type: 'local', runtime: 'lm-studio', endpoint } }], models: [{
            connectionId: 'local', providerModelKey: model.id, enabled: true, state: 'ready',
            locality: 'local', capabilities: { agentExecution: { source: 'adapter-known', value: true } } }] },
        observations: [{ connectionId: 'local', health: 'ready' }],
        loadedLocalModels: [{ connectionId: 'local', providerModelKey: model.id,
            contextWindowTokens: model.contextWindow }] };
    const factory = new PiRuntimeFactory();
    if (['reset-failure', 'reset-recovery', 'recall-continuation', 'archive-ahead', 'archive-missing',
        'candidate-missing', 'candidate-changed', 'uncertain-effect', 'denied-recovery', 'inflight-recovery',
        'rule-recovery-drift', 'source-recovery-drift'].includes(scenario)) {
        const create = factory.create.bind(factory);
        let opened = 0;
        (factory as any).create = () => {
            const host = create();
            if (++opened === 2) (host as any).resetWorkContext = async () => {
                throw new Error('injected reset failure');
            };
            return host;
        };
    }
    let runtime!: AgentExecutionRuntime;
    const adapter = new PiWorkExecutionAdapter({ async bind(_selection: unknown, host: any,
        cwd: string, options: { workToolNames: string[] }) {
        await host.openWorkSession(model, cwd, undefined, undefined, [], options.workToolNames,
            (options as any).initialStepIndex);
        return { endpoint, registryRevision: 1 };
    }, async assertWorkSelection() {} } as any, factory,
    request => runtime.localWorkspace(request), request => runtime.localCommands(request));
    if (scenario === 'source-drift') {
        const start = adapter.startGuidedImplementation.bind(adapter);
        (adapter as any).startGuidedImplementation = async (request: any, ...rest: any[]) => {
            await writeFile(join(request.executionRoot, 'README.md'), 'changed source\n');
            return (start as any)(request, ...rest);
        };
    }
    if (scenario === 'rule-recovery-drift') {
        const start = adapter.startGuidedImplementation.bind(adapter);
        (adapter as any).startGuidedImplementation = async (request: any, ...rest: any[]) => {
            if (request.taskId === 'guided-task-2')
                await writeFile(join(request.executionRoot, 'AGENTS.md'), 'Changed applicable rule.\n');
            return (start as any)(request, ...rest);
        };
    }
    runtime = new AgentExecutionRuntime(store, { async resolve() { throw new Error('Exact model required'); } } as any,
        { async inventory() { return inventory; } } as any, new Map([['local', adapter]]));
    try {
        await writeFile(join(root, 'README.md'), 'stable source\n');
        if (scenario === 'compaction') await writeFile(join(root, 'LARGE.md'),
            Array.from({ length: 100 }, (_, index) =>
                `distinct-observation-${index} alpha beta gamma delta epsilon zeta eta theta iota kappa`).join('\n') + '\n');
        await writeFile(join(root, 'AGENTS.md'), 'Read README.md before concluding.\n');
        await execute('git', ['init', '-q', root]);
        await execute('git', ['-C', root, 'add', '.']);
        await execute('git', ['-C', root, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'fixture']);
        const uri = pathToFileURL(root).href;
        await store.createTask(root, { version: 1, id: 'guided-task',
            createdAt: new Date(Date.now() - 2000).toISOString(),
            objective: 'Inspect README.md', instructions: 'Report its source baseline.',
            projectRoot: '.', executionStrategy: 'guided',
            modelPolicy: { kind: 'exact', connectionId: 'local', modelId: model.id }, controls: {},
            authority: { profile: 'phase-8b-project' }, origin: { kind: 'direct' },
            reviewPolicy: { kind: 'required' },
            completion: { validation: scenario === 'no-target' ? [] :
                [{ kind: 'test', label: 'README exists', command: scenario === 'validation-failure' ||
                    scenario === 'validation-repair' ?
                    'test -f MISSING.md' : 'test -f README.md' }],
                requireValidationPass: scenario !== 'no-target' } });
        const grant = createDefaultExecutionGrant({ id: 'guided-grant', revision: 0,
            taskId: 'guided-task', acceptedAt: new Date().toISOString(),
            toolSelection: makeWorkToolSelection({ projectUri: uri, taskId: 'guided-task',
                grantRevision: 0, connectionId: 'local', modelId: model.id,
                grantId: 'guided-grant', executionMode: 'isolated' }, ['read', 'write']) });
        if (scenario === 'archive-failure') {
            const append = store.appendPhaseArchive.bind(store);
            (store as any).appendPhaseArchive = async (...args: any[]) => {
                if (args[2]?.recordId === 'implementation-step-1')
                    throw new Error('injected archive failure');
                return append(...args);
            };
        }
        const started = await runtime.startWorkSession(root, uri, 'guided-task', grant, false);
        if (scenario === 'cancelled') {
            for (let n = 0; n < 300 && requests.length < 6; n++)
                await new Promise(resolve => setTimeout(resolve, 10));
            assert.equal(requests.length, 6);
            const stopping = runtime.stop(root, started.id);
            releaseStepTwo?.();
            await stopping;
            const ended = await runtime.waitForRun(root, started.id);
            const records = (await store.readPhaseArchive(root, started.id, { limit: 50 })).records;
            assert.ok(['cancelled', 'interrupted'].includes(ended.status));
            assert.equal(records.filter(record => record.phase === 'implementation' &&
                record.kind === 'status').length, 0);
            return;
        }
        if (scenario === 'queued') {
            for (let n = 0; n < 300 && requests.length < 8; n++)
                await new Promise(resolve => setTimeout(resolve, 10));
            assert.equal(requests.length, 8);
            await runtime.submitWorkMessage(root, started.id, 'queued-note', 'Confirm the saved result.');
            releaseStepTwo?.();
        }
        if (scenario === 'blocked' || scenario === 'empty' || scenario === 'denied') {
            for (let n = 0; n < 300; n++) {
                const state = await store.readWorkSession(root, started.id);
                if (state?.status === 'awaiting-input') break;
                await new Promise(resolve => setTimeout(resolve, 10));
            }
            const held = await store.readWorkSession(root, started.id);
            const records = (await store.readPhaseArchive(root, started.id, { limit: 50 })).records;
            assert.equal(held?.status, 'awaiting-input');
            assert.equal(held.segments[0].stepProgress?.activeIndex, 0);
            assert.equal(records.filter(record => record.phase === 'implementation' &&
                record.kind === 'failure').length, scenario === 'denied' ? 2 : 1);
            assert.equal(records.filter(record => record.phase === 'implementation' &&
                record.kind === 'status').length, 0);
            await runtime.stop(root, started.id);
            await runtime.waitForRun(root, started.id);
            return;
        }
        const ended = await runtime.waitForRun(root, started.id);
        const session = await store.readWorkSession(root, started.id);
        const archive = (await store.readPhaseArchive(root, started.id, { limit: 50 })).records;
        if (scenario === 'research-prose') {
            assert.equal(ended.status, 'failed');
            assert.match(ended.outcome?.summary ?? '', /Guided Research incomplete: no valid research_submit after handoff/);
            assert.equal(requests.length, 3);
            assert.equal(archive.some(record => record.kind === 'finding' || record.phase === 'planning'), false);
            assert.ok(archive.some(record => record.recordId === 'research-incomplete'));
            assert.equal(await readFile(join(root, 'README.md'), 'utf8'), 'stable source\n');
            return;
        }
        if (['reset-recovery', 'recall-continuation', 'validation-repair', 'archive-ahead', 'archive-missing',
            'candidate-missing', 'candidate-changed', 'uncertain-effect', 'denied-recovery', 'inflight-recovery',
            'rule-recovery-drift', 'source-recovery-drift'].includes(scenario)) {
            assert.equal(ended.status, 'failed');
            assert.equal(session?.status, 'recovery-required');
            if (scenario === 'archive-ahead') {
                const path = join(root, '.dope', 'agent', 'work-sessions', started.id, 'session.json');
                const saved = JSON.parse(await readFile(path, 'utf8'));
                saved.segments[0].stepProgress.activeIndex = 0;
                delete saved.segments[0].stepProgress.steps[0].reportedAt;
                await writeFile(path, JSON.stringify(saved));
            }
            if (scenario === 'archive-missing') {
                const path = join(root, '.dope', 'agent', 'runs', started.id, 'phase-archive.jsonl');
                const saved = (await readFile(path, 'utf8')).split('\n').filter(line =>
                    line && !line.includes('"recordId":"implementation-step-1"'));
                await writeFile(path, saved.join('\n') + '\n');
            }
            if (scenario === 'candidate-missing') await rm(join(root, '.dope', 'agent', 'runs',
                started.id, 'work-snapshots', session!.candidateSnapshot!.id), { recursive: true, force: true });
            if (scenario === 'candidate-changed') await writeFile(join(root, '.dope', 'agent', 'runs',
                started.id, 'work-snapshots', session!.candidateSnapshot!.id, 'ARTIFACT.md'), 'changed\n');
            if (scenario === 'uncertain-effect' || scenario === 'denied-recovery')
                await store.appendPhaseArchive(root, started.id, {
                recordId: 'fixture-effect-failure', eventId: 'fixture-effect-failure',
                phase: 'implementation', stepId: 'confirm-source',
                contextId: archive.find(record => record.phase === 'implementation')!.contextId,
                kind: 'failure',
                provenance: 'broker', excerpt: scenario === 'uncertain-effect' ?
                    'uncertain effect' : 'denied effect', essential: true,
                at: new Date().toISOString() });
            if (scenario === 'inflight-recovery') {
                const path = join(root, '.dope', 'agent', 'work-sessions', started.id, 'session.json');
                const saved = JSON.parse(await readFile(path, 'utf8'));
                saved.messages.push({ id: 'inflight-fixture', text: 'Unacknowledged message',
                    queuedAt: new Date().toISOString(), status: 'delivering',
                    deliveryStartedAt: new Date().toISOString() });
                await writeFile(path, JSON.stringify(saved));
            }
            if (scenario === 'source-recovery-drift') await writeFile(join(root, 'README.md'), 'owner drift\n');
            const original = (await store.readTask(root, 'guided-task'))!;
            await store.createTask(root, { ...original, id: 'guided-task-2',
                createdAt: new Date().toISOString() });
            const nextGrant = createDefaultExecutionGrant({ id: 'guided-grant-2', revision: 0,
                taskId: 'guided-task-2', acceptedAt: new Date().toISOString(),
                toolSelection: makeWorkToolSelection({ projectUri: uri, taskId: 'guided-task-2',
                    grantRevision: 0, connectionId: 'local', modelId: model.id,
                    grantId: 'guided-grant-2', executionMode: 'isolated' }, ['read', 'write']) });
            const head = (await execute('git', ['-C', root, 'rev-parse', 'HEAD'])).stdout.trim();
            if (['archive-missing', 'candidate-missing', 'candidate-changed', 'uncertain-effect', 'denied-recovery',
                'inflight-recovery',
                'source-recovery-drift'].includes(scenario)) {
                await assert.rejects(runtime.continueWorkSession(root, uri, started.id, started.id,
                    'guided-task-2', nextGrant, false, head, false),
                /Guided recovery required|Work candidate snapshot bytes changed|Corrupt or unsupported phase archive|Owner source changes require reconciliation/u);
                assert.equal(requests.length, 7, 'rejected recovery made no model request');
                assert.equal((await store.readWorkSession(root, started.id))?.segments.length, 1);
                return;
            }
            if (scenario === 'rule-recovery-drift') {
                const rejected = await runtime.continueWorkSession(root, uri, started.id, started.id,
                    'guided-task-2', nextGrant, false, head, false);
                const failed = await runtime.waitForRun(root, rejected.id);
                assert.equal(failed.status, 'failed');
                assert.equal(requests.length, 7);
                assert.ok((await store.readEvents(root, rejected.id, 0, 100)).events
                    .some(event => event.summary === 'Plan Revision Required'));
                return;
            }
            const continued = await runtime.continueWorkSession(root, uri, started.id, started.id,
                'guided-task-2', nextGrant, false, head, false);
            const repaired = await runtime.waitForRun(root, continued.id);
            const updated = await store.readWorkSession(root, started.id);
            assert.equal(updated?.segments.length, 2,
                JSON.stringify({ run: repaired, requests: requests.length,
                    events: (await store.readEvents(root, continued.id, 0, 100)).events }));
            assert.equal(updated?.segments[0].runId, started.id);
            assert.equal(updated?.segments[1].stepProgress?.activeIndex, 2,
                JSON.stringify({ run: repaired, requests: requests.length,
                    events: (await store.readEvents(root, continued.id, 0, 100)).events }));
            assert.equal(repaired.validationResults[0]?.status, 'passed');
            assert.equal(repaired.candidateReview?.state, 'ready');
            assert.equal(updated?.status, 'completed');
            const continuationRequests = requests.slice(scenario === 'validation-repair' ? 8 : 7);
            assert.equal(continuationRequests.length,
                ['validation-repair', 'recall-continuation'].includes(scenario) ? 2 : 1);
            assert.match(JSON.stringify(continuationRequests[0].messages), /Confirm README baseline/);
            assert.doesNotMatch(JSON.stringify(continuationRequests[0].messages),
                /Inspect README baseline|Inspect README\.md|Report its source baseline\.|Research settled|Planning settled|plan_submit/);
            if (scenario === 'recall-continuation') {
                assert.match(JSON.stringify(continuationRequests[1].messages),
                    /research-tool-1.*stable source/);
                assert.doesNotMatch(JSON.stringify(continuationRequests[1].messages),
                    /Research settled|Planning settled|plan_submit/);
                assert.ok((await store.readPhaseArchive(root, continued.id, { limit: 50 })).records
                    .some(record => record.recordId.startsWith('recall-')));
                const reopened = new AgentStore();
                const priorArchive = (await reopened.readPhaseArchive(root, started.id, { limit: 50 })).records;
                const continuedArchive = (await reopened.readPhaseArchive(root, continued.id, { limit: 50 })).records;
                const planId = updated?.segments[0].guided?.planId;
                assert.ok(planId);
                const projected = projectInspectorArchive([...priorArchive, ...continuedArchive], planId);
                assert.equal(projected.plan.recordId, planId);
                assert.deepEqual(projected.groups.map(group => group.phase),
                    ['research', 'planning', 'implementation', 'verification']);
                assert.ok(projected.markers.some(marker => marker.summary.includes('recall')));
                assert.equal((await reopened.readWorkSession(root, started.id))?.status, 'completed');
            }
            const nextArchive = (await store.readPhaseArchive(root, continued.id, { limit: 50 })).records;
            assert.deepEqual(nextArchive.filter(record => record.kind === 'status').map(record => record.stepId),
                ['confirm-source']);
            assert.equal(nextArchive.filter(record => record.phase === 'verification' &&
                record.kind === 'validation').length, 1);
            if (scenario === 'validation-repair') {
                assert.equal(ended.validationResults[0]?.status, 'failed');
                assert.equal(repaired.candidateDelta?.effects[0]?.path, 'MISSING.md');
            }
            return;
        }
        if (scenario === 'archive-failure' || scenario === 'reset-failure' ||
            scenario === 'source-drift') {
            assert.equal(ended.status, 'failed');
            assert.equal(session?.segments[0].stepProgress?.activeIndex,
                scenario === 'reset-failure' ? 1 : scenario === 'source-drift' ? undefined : 0);
            assert.equal(archive.filter(record => record.phase === 'implementation' &&
                record.kind === 'status').length, scenario === 'reset-failure' ? 1 : 0);
            assert.equal(archive.filter(record => record.stepId === 'confirm-source').length, 0);
            if (scenario === 'source-drift') assert.ok((await store.readEvents(root, started.id, 0, 100))
                .events.some(event => event.summary === 'Plan Revision Required'));
            return;
        }
        assert.deepEqual(providerErrors, []);
        assert.equal(requests.length, scenario === 'queued' ? 9 : 8,
            JSON.stringify({ ended, events: (await store.readEvents(root, started.id, 0, 100)).events,
                transcript: (await store.readTranscript(root, started.id, 0, 100)).entries }));
        assert.equal(session?.segments.length, 1);
        assert.equal(session?.segments[0].stepProgress?.activeIndex, 2);
        assert.equal(session?.segments[0].guided?.phase, 'verification',
            JSON.stringify({ runStatus: ended.status, outcome: ended.outcome,
                sessionStatus: session?.status, guided: session?.segments[0].guided,
                progress: session?.segments[0].stepProgress?.activeIndex,
                validation: ended.validationResults,
                events: (await store.readEvents(root, started.id, 0, 100)).events.map(event => event.summary) }));
        assert.deepEqual(archive.filter(record => record.phase === 'implementation' &&
            record.kind === 'status').map(record => record.stepId), ['inspect-source', 'confirm-source']);
        if (scenario === 'passing') {
            const settled = archive.find(record => record.recordId === 'implementation-step-1')!;
            assert.equal((await store.appendPhaseArchive(root, started.id, settled)).duplicate, true);
            await assert.rejects(store.appendPhaseArchive(root, started.id,
                { ...settled, excerpt: 'conflicting settlement' }),
            /Conflicting phase archive record identity/u);
            await assert.rejects(store.updateWorkSession(root,
                { ...session!, revision: session!.revision - 1 }, session!),
            /Stale Work session revision/u);
        }
        assert.equal(archive.filter(record => record.phase === 'verification' &&
            record.kind === 'validation').length, 1);
        assert.equal(ended.validationResults.filter(result => result.owner === 'dope').length,
            scenario === 'no-target' ? 0 : 1);
        if (scenario === 'validation-failure') {
            assert.equal(ended.status, 'failed');
            assert.equal(ended.validationResults[0].status, 'failed');
            assert.equal(session?.status, 'recovery-required');
        } else if (scenario !== 'no-target') assert.equal(ended.validationResults[0].status, 'passed');
        if (scenario === 'queued') assert.deepEqual(session?.messages.map(message => message.status), ['delivered']);
        assert.equal(archive.find(record => record.recordId === 'implementation-step-1')?.sequence! <
            archive.find(record => record.recordId === 'implementation-step-2')?.sequence!, true);
        assert.doesNotMatch(JSON.stringify(requests[7].messages),
            /Inspect README baseline|Research settled|Planning settled/);
        assert.match(JSON.stringify(requests[7].messages), /Confirm README baseline/);
        const firstObservation = (await store.readTranscript(root, started.id, 0, 100)).entries
            .find(entry => entry.kind === 'context');
        assert.ok(firstObservation?.kind === 'context' && firstObservation.observation.counts.originalTask > 0 &&
            firstObservation.observation.counts.projectInstructions > 0);
        assert.ok(firstObservation.observation.effectiveInputLimit! > 0 &&
            firstObservation.observation.effectiveInputLimit! < firstObservation.observation.contextWindow,
            JSON.stringify({ keys: Object.keys(requests[0]), maxTokens: requests[0].max_tokens,
                maxCompletionTokens: requests[0].max_completion_tokens,
                observation: firstObservation.observation.effectiveInputLimit }));
        const lastObservation = (await store.readTranscript(root, started.id, 0, 100)).entries
            .filter(entry => entry.kind === 'context').at(-1);
        assert.ok(lastObservation?.kind === 'context' &&
            lastObservation.observation.counts.originalTask === 0 &&
            lastObservation.observation.counts.workCard > 0,
            JSON.stringify(lastObservation?.kind === 'context' ? lastObservation.observation.counts : lastObservation));
        if (scenario === 'recall') {
            const actual = JSON.stringify(requests[6].messages);
            assert.match(actual, /research-tool-1.*stable source/);
            assert.doesNotMatch(actual, /Research settled|Planning settled|plan_submit/);
            const receipt = archive.find(record => record.recordId.startsWith('recall-'));
            assert.equal(receipt?.kind, 'tool-result');
            assert.match(receipt?.excerpt ?? '', /"category":"recall"/);
            const observed = (await store.readTranscript(root, started.id, 0, 100)).entries
                .filter(entry => entry.kind === 'context').map(entry => entry.observation);
            assert.ok(observed.some(item => (item.counts.recalledContext ?? 0) > 0));
        }
        if (scenario === 'compaction') {
            assert.ok(compactionRequests.length > 0,
                JSON.stringify({ context: ended.contextCompactions, requests: requests.length,
                    bytes: requests.map(item => JSON.stringify(item.messages).length),
                    afterTool: requests[6].messages.map((item: any) =>
                        ({ role: item.role, bytes: JSON.stringify(item).length,
                            text: JSON.stringify(item).slice(0, 250) })),
                    usage: (await store.readTranscript(root, started.id, 0, 100)).entries
                        .filter(item => item.kind === 'context-usage') }));
            assert.equal(ended.contextCompactions?.some(item => item.result === 'succeeded'), true);
            const compactedObservations = (await store.readTranscript(root, started.id, 0, 100)).entries
                .filter(entry => entry.kind === 'context').map(entry => entry.observation);
            assert.ok(compactedObservations.some(item => item.counts.compactionSummary > 0));
            assert.deepEqual(providerOrder.filter(item => item === 'compact'), ['compact']);
            assert.ok(providerOrder.indexOf('turn-6') < providerOrder.indexOf('compact'));
            assert.ok(providerOrder.indexOf('compact') < providerOrder.indexOf('turn-7'));
            const afterTool = JSON.stringify(requests[6].messages);
            assert.equal((afterTool.match(/DOPE WORK STEP/gu) ?? []).length, 1);
            assert.match(afterTool, /Inspect README baseline/);
            assert.doesNotMatch(afterTool,
                /Confirm README baseline|Inspect README\.md|Report its source baseline\.|Research settled|Planning settled/);
            assert.match(afterTool, /brokered read completed|distinct-observation/u);
        }
    } finally {
        releaseStepTwo?.();
        await runtime.dispose();
        factory.dispose();
        provider.closeAllConnections(); provider.close();
        await rm(root, { recursive: true, force: true });
    }
});
