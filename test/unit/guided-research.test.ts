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
import { parseAgentTask } from '../../packages/agent-core/lib/contracts.js';
import { canTransitionGuidedPhase, parseGuidedPhaseState } from '../../packages/agent-core/lib/work-session.js';
import { ExecutionWorkspace } from '../../packages/agent-core/lib/node/execution-workspace.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { checkedGuidedPlan, guidedRequirements } from '../../packages/theia-extension/lib/node/guided-plan.js';
import { PiWorkExecutionAdapter } from '../../packages/theia-extension/lib/node/pi-work-execution.js';
import { PiRuntimeFactory } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';
import { projectInspectorArchive } from '../../packages/theia-extension/lib/browser/work-inspector-binding.js';

const execute = promisify(execFile);
const at = '2026-12-03T12:00:00Z';
const acceptedTask = { objective: 'Inspect README.md', instructions: 'Report its source baseline.' };
const researchSystem = 'Read the files relevant to the task.\nCreate an ordered implementation plan.\nSubmit the plan using plan_submit.\nCite the observation IDs returned by read.\nDo not modify files.';
const submitted = { steps: [{ task: 'Report README baseline',
    context: 'The archived README read says stable source.',
    evidenceRefs: ['research-plan-tool-1'], completion: 'Report the observed baseline.',
    requirementRefs: ['objective', 'instruction-1'], files: [{ path: 'README.md', status: 'observed' }] }] };

function controlledClock() {
    let now = 0;
    const timers = new Map<object, { at: number; callback: () => void }>();
    return { now: () => now, timers,
        setTimeout(callback: () => void, ms: number) {
            const id = {}; timers.set(id, { at: now + ms, callback });
            return id as ReturnType<typeof setTimeout>;
        },
        clearTimeout(id: ReturnType<typeof setTimeout>) { timers.delete(id); },
        advance(ms: number) {
            now += ms;
            for (const [id, timer] of timers) if (timer.at <= now) {
                timers.delete(id); timer.callback();
            }
        } };
}

async function fixture(limit?: number | null) {
    const base = await mkdtemp(join(tmpdir(), 'dope-guided-combined-'));
    const project = join(base, 'project');
    await mkdir(project);
    await writeFile(join(project, 'README.md'), 'stable source\n');
    await writeFile(join(project, 'AGENTS.md'), 'Read README.md before concluding.\n');
    await execute('git', ['init', '-q', project]);
    await execute('git', ['add', 'README.md', 'AGENTS.md'], { cwd: project });
    await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        'commit', '-qm', 'fixture'], { cwd: project });
    const workspace = await ExecutionWorkspace.create(project);
    const store = new AgentStore();
    await store.createTask(project, { version: 1, id: 'guided-task', createdAt: at,
        ...acceptedTask, projectRoot: '.', executionStrategy: 'guided',
        ...(limit === undefined ? {} : { researchPlanLimitMinutes: limit }),
        modelPolicy: { kind: 'follow-coding-agent' }, controls: {},
        authority: { profile: 'phase-8b-project' },
        completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' } });
    await store.createRun(project, { version: 1, id: 'guided-run', taskId: 'guided-task',
        status: 'pending', executionStrategy: 'guided', grantId: 'guided-grant', grantRevision: 0,
        ...(limit === undefined ? {} : { researchPlanLimitMinutes: limit }),
        requestedPolicy: { kind: 'follow-coding-agent' }, projectRoot: '.', createdAt: at,
        changedFiles: [], validationResults: [] });
    const grant = createDefaultExecutionGrant({ id: 'guided-grant', revision: 0,
        taskId: 'guided-task', acceptedAt: new Date().toISOString(),
        toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project,
            taskId: 'guided-task', grantRevision: 0, connectionId: 'local',
            modelId: 'fixture-model', grantId: 'guided-grant', executionMode: 'isolated' },
        ['read', 'write']) });
    const request = { projectRoot: project, executionRoot: workspace.root, grant,
        taskId: 'guided-task', runId: 'guided-run', executionStrategy: 'guided' as const,
        executionMode: 'isolated' as const, connectionId: 'local', registrationId: 'local',
        modelId: 'fixture-model', prompt: 'Old unrelated text', acceptedTask,
        ...(limit === undefined ? {} : { researchPlanLimitMinutes: limit }),
        onEvent: (_event: unknown) => {} };
    return { base, project, workspace, store, grant, request,
        close: async () => { await workspace.dispose(); await rm(base, { recursive: true, force: true }); } };
}

function mockProvider(mode: 'valid' | 'prose' | 'prose-recovery' | 'plan-recovery' | 'mutation' | 'invalid-ref' |
    'failed-settlement' | 'cancelled' = 'valid', onRequest?: (turn: number) => void | Promise<void>) {
    const requests: any[] = [];
    const errors: unknown[] = [];
    const server = createServer(async (request, response) => {
        try {
            let json = '';
            for await (const part of request) json += part;
            const body = JSON.parse(json);
            requests.push(body);
            const turn = requests.length;
            await onRequest?.(turn);
            if (mode === 'failed-settlement' && turn === 3) {
                response.writeHead(500); response.end(); return;
            }
            if (mode === 'cancelled' && turn === 3)
                await new Promise(resolve => setTimeout(resolve, 1200));
            assert.deepEqual(body.tools.map((tool: any) => tool.function.name).sort(),
                ['plan_submit', 'read']);
            assert.deepEqual(body.tools.find((tool: any) => tool.function.name === 'plan_submit')
                .function.parameters.properties.steps.items.properties.files.items.properties.status,
                { type: 'string', description: 'observed for an existing file read through Dope; proposed for a new file' });
            assert.deepEqual(body.messages.filter((message: any) => message.role === 'system')
                .map((message: any) => message.content), [researchSystem]);
            if (turn === 1) {
                const prompt = JSON.stringify(body.messages);
                assert.match(prompt, /Research & Planning task: Inspect README\.md/);
                assert.match(prompt, /instruction-1/);
                assert.doesNotMatch(prompt, /Read README\.md before concluding/);
                assert.doesNotMatch(prompt, /A final prose answer is not a plan submission|If evidence is insufficient, report incomplete/);
                assert.doesNotMatch(prompt, /ACCEPTED TASK|Report its source baseline\..*Report its source baseline\./);
                assert.match(prompt, /Time limit: (?:none|[0-9]+m)/);
                assert.doesNotMatch(prompt, /Old unrelated text/);
            }
            if (turn === 2) assert.match(JSON.stringify(body.messages),
                /Source observation ID: research-plan-tool-1/);
            const delta = turn === 1 ? { role: 'assistant', tool_calls: [{ index: 0,
                id: 'read-1', type: 'function', function: { name: 'read',
                    arguments: '{"path":"README.md"}' } }] } :
                mode === 'mutation' ? { role: 'assistant', tool_calls: [{ index: 0,
                    id: 'write-2', type: 'function', function: { name: 'write',
                    arguments: '{"path":"README.md","content":"changed"}' } }] } :
                mode === 'prose' || mode === 'prose-recovery' && turn === 2 ?
                    { role: 'assistant', content: 'Here is a plan in prose.' } :
                turn === 2 || mode === 'prose-recovery' && turn === 3 ||
                    mode === 'plan-recovery' && turn === 3 ?
                    { role: 'assistant', tool_calls: [{ index: 0,
                    id: 'plan-2', type: 'function', function: { name: 'plan_submit',
                    arguments: JSON.stringify(mode === 'invalid-ref' ||
                        mode === 'plan-recovery' && turn === 2 ? { steps: [{
                        ...submitted.steps[0], evidenceRefs: ['invented'] }] } : submitted) } }] } :
                { role: 'assistant', content: '' };
            response.writeHead(200, { 'content-type': 'text/event-stream' });
            response.end('data: ' + JSON.stringify({ id: `guided-${turn}`,
                object: 'chat.completion.chunk', created: 1, model: 'fixture-model',
                choices: [{ index: 0, delta,
                    finish_reason: delta.tool_calls ?
                        'tool_calls' : 'stop' }] }) + '\n\ndata: [DONE]\n\n');
        } catch (error) { errors.push(error); response.writeHead(500); response.end(); }
    });
    return { server, requests, errors };
}

async function runProvider(mode: 'valid' | 'prose' | 'prose-recovery' | 'plan-recovery' | 'mutation' | 'invalid-ref' |
    'failed-settlement' | 'cancelled', limit?: number | null,
    clock?: ReturnType<typeof controlledClock>, onRequest?: (turn: number) => void | Promise<void>) {
    const f = await fixture(limit);
    const provider = mockProvider(mode, onRequest);
    provider.server.listen(0, '127.0.0.1');
    await once(provider.server, 'listening');
    const endpoint = 'http://127.0.0.1:' + (provider.server.address() as { port: number }).port + '/v1';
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
    }, async assertWorkSelection() {} } as any, new PiRuntimeFactory(), () => f.workspace, () => [],
    undefined, undefined, clock);
    return { ...f, ...provider, events, adapter,
        request: { ...f.request, onEvent: (event: unknown) => events.push(event) },
        close: async () => { adapter.dispose(); await f.close();
            await new Promise<void>(resolve => provider.server.close(() => resolve())); } };
}

test('one read-only provider context seals a direct-evidence plan once without prose',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('valid');
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        const sealed = await handle.sealedPlan;
        assert.equal(f.requests.length, 3);
        console.log('GR4-R2B first mock provider request bytes:',
            Buffer.byteLength(JSON.stringify(f.requests[0]), 'utf8'));
        const records = (await new AgentStore().readPhaseArchive(f.project, 'guided-run')).records;
        assert.deepEqual(records.map(record => record.kind), ['tool-result', 'plan']);
        assert.ok(records.every(record => record.phase === 'research-planning'));
        assert.equal(records[1].recordId, sealed.recordId);
        const plan = JSON.parse(records[1].excerpt!);
        assert.equal(plan.steps[0].id, 'step-1');
        assert.equal(plan.steps[0].position, 1);
        assert.deepEqual(plan.steps[0].evidenceRefs, ['research-plan-tool-1']);
        assert.equal(plan.steps[0].rules[0].path, 'AGENTS.md');
        assert.match(records[0].sourceHash ?? '', /^[a-f0-9]{64}$/);
        assert.equal(projectInspectorArchive(records, sealed.recordId).groups.length, 3);
        assert.equal(await readFile(join(f.project, 'README.md'), 'utf8'), 'stable source\n');
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('Research final prose gets a bounded same-context plan_submit reminder',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('prose-recovery');
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        await handle.sealedPlan;
        assert.equal(f.requests.length, 4);
        assert.match(JSON.stringify(f.requests[2].messages), /Call plan_submit now/);
        assert.match(JSON.stringify(f.requests[2].messages), /Here is a plan in prose/);
        assert.equal(f.events.some(event => event.kind === 'agent-message'), false);
        assert.equal((await f.store.readPhaseArchive(f.project, 'guided-run')).records
            .filter(record => record.kind === 'plan').length, 1);
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('rejected typed plan gets tool feedback and can be corrected in the same Research context',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('plan-recovery');
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        await handle.sealedPlan;
        assert.equal(f.requests.length, 4);
        assert.match(JSON.stringify(f.requests[2].messages), /Plan rejected: Forged or foreign Guided evidence reference/);
        assert.equal(f.events.some(event => event.kind === 'work-observation' &&
            event.toolName === 'plan_submit' && event.phase === 'failed' && event.code === 'INVALID_GUIDED_PLAN'), true);
        assert.equal(f.events.some(event => event.kind === 'work-observation' &&
            event.toolName === 'plan_submit' && event.phase === 'completed'), true);
        assert.equal(f.events.some(event => event.kind === 'agent-message'), false);
        assert.equal((await f.store.readPhaseArchive(f.project, 'guided-run')).records
            .filter(record => record.kind === 'plan').length, 1);
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

for (const mode of ['prose', 'mutation', 'invalid-ref', 'failed-settlement'] as const)
test(`Guided ${mode} cannot seal or advance`, { timeout: 30_000 }, async () => {
    const f = await runProvider(mode);
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await assert.rejects(handle.result);
        await assert.rejects(handle.sealedPlan);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.some(record => record.kind === 'plan'), false);
        if (mode === 'prose') {
            assert.equal(f.requests.length, 5);
            assert.equal(f.events.filter(event => event.summary?.includes('final answer lacked plan_submit')).length, 3);
            assert.equal(f.events.some(event => event.kind === 'agent-message'), false);
        }
        assert.equal(await readFile(join(f.project, 'README.md'), 'utf8'), 'stable source\n');
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('plan archive failure cannot seal or start implementation', { timeout: 30_000 }, async () => {
    const f = await runProvider('valid');
    try {
        const append = f.store.appendPhaseArchive.bind(f.store);
        f.store.appendPhaseArchive = async (...args) => {
            if (args[2]?.kind === 'plan') throw new Error('injected plan archive failure');
            return append(...args);
        };
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await assert.rejects(handle.result, /archive failure/);
        await assert.rejects(handle.sealedPlan);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.some(record => record.kind === 'plan'), false);
        assert.equal(records.at(-1)?.kind, 'failure');
    } finally { await f.close(); }
});

test('cancellation after typed submission cannot seal a plan', { timeout: 30_000 }, async () => {
    const f = await runProvider('cancelled');
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        for (let attempt = 0; attempt < 300 && f.requests.length < 3; attempt++)
            await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(f.requests.length, 3);
        await handle.cancel();
        await assert.rejects(handle.result);
        await assert.rejects(handle.sealedPlan);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.some(record => record.kind === 'plan'), false);
    } finally { await f.close(); }
});

test('No limit passes six minutes without a phase timer', { timeout: 30_000 }, async () => {
    const clock = controlledClock();
    const f = await runProvider('valid', null, clock, turn => {
        if (turn === 1) clock.advance(360_001);
    });
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        assert.equal(f.requests.length, 3);
        assert.equal(clock.timers.size, 0);
        assert.match(JSON.stringify(f.requests[0].messages), /Time limit: none/);
        assert.equal((await f.store.readPhaseArchive(f.project, 'guided-run')).records.some(
            record => record.kind === 'plan'), true);
    } finally { await f.close(); }
});

test('request-local timing changes without accumulating in Pi history', { timeout: 30_000 }, async () => {
    const f = await runProvider('valid', 6, undefined, async turn => {
        if (turn === 1) await new Promise(resolve => setTimeout(resolve, 1100));
    });
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        const timing = f.requests.map(body => body.messages.filter((message: any) =>
            String(message.content).startsWith('Elapsed: ')));
        assert.deepEqual(timing.map(messages => messages.length), [1, 1, 1]);
        assert.match(timing[0][0].content, /Elapsed: 0m 0s.*Time limit: 6m.*Remaining: 6m 0s/);
        assert.match(timing[1][0].content, /Elapsed: 0m [1-9]s.*Time limit: 6m.*Remaining: 5m/);
    } finally { await f.close(); }
});

test('Guided time limit rejects invalid and unsafe values at task boundary', () => {
    const task = { version: 1, id: 'guided-task', createdAt: at,
        ...acceptedTask, projectRoot: '.', executionStrategy: 'guided',
        modelPolicy: { kind: 'follow-coding-agent' }, controls: {},
        authority: { profile: 'phase-8b-project' },
        completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' } };
    for (const value of [0, -1, 1.5, 35792, NaN, '5'])
        assert.throws(() => parseAgentTask({ ...task, researchPlanLimitMinutes: value }));
    assert.equal(parseAgentTask({ ...task, researchPlanLimitMinutes: null }).researchPlanLimitMinutes, null);
    assert.equal(parseAgentTask({ ...task, researchPlanLimitMinutes: 5 }).researchPlanLimitMinutes, 5);
    assert.equal(parseAgentTask({ ...task, researchPlanLimitMinutes: 6 }).researchPlanLimitMinutes, 6);
});

test('retained task-sized requirement index remains structurally coverable', () => {
    const requirements = guidedRequirements({ objective: 'Implement Phase 01',
        instructions: Array.from({ length: 33 }, (_, index) => `Requirement ${index + 1}`).join('\n') });
    assert.equal(requirements.length, 34);
    assert.equal(requirements.at(-1)?.id, 'instruction-33');
});

for (const minutes of [5, 6]) test(`${minutes} minute limit stops an unsettled provider at its own boundary`,
    { timeout: 30_000 }, async () => {
        const clock = controlledClock();
        const f = await runProvider('cancelled', minutes, clock, turn => {
            if (turn === 3) clock.advance(minutes * 60_000);
        });
        try {
            const handle = await f.adapter.startGuidedResearch(f.request, f.store);
            await assert.rejects(handle.result, /deadline exceeded/);
            await assert.rejects(handle.sealedPlan);
            assert.equal(clock.timers.size, 0);
            const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
            assert.equal(records.some(record => record.kind === 'plan'), false);
            assert.match(records.at(-1)?.excerpt ?? '', new RegExp(`"elapsedMs":${minutes * 60_000}`));
            assert.match(JSON.stringify(f.requests[0].messages), new RegExp(`Time limit: ${minutes}m`));
        } finally { await f.close(); }
    });

test('plan validation rejects invented, foreign and unsupported evidence or requirements', async () => {
    const f = await fixture();
    try {
        const sourceHash = 'a'.repeat(64);
        const record = { version: 1 as const, runId: 'guided-run', taskId: 'guided-task',
            rootHash: 'b'.repeat(64), sequence: 1, recordId: 'research-plan-tool-1',
            eventId: 'pi-1', phase: 'research-planning' as const, contextId: 'context-1',
            kind: 'tool-result' as const, provenance: 'broker' as const, path: 'README.md',
            sourceHash, effectId: 'pi-1',
            excerpt: JSON.stringify({ text: 'stable source\n', sourceHash }),
            essential: false, at };
        const input = { task: acceptedTask, records: [record], rules: [] as { path: string; hash: string }[],
            executionRoot: f.workspace.root, grant: f.grant, runId: 'guided-run',
            taskId: 'guided-task', contextId: 'context-1', rootHash: 'b'.repeat(64) };
        await checkedGuidedPlan(submitted, input);
        await assert.rejects(checkedGuidedPlan({ steps: [{ ...submitted.steps[0],
            evidenceRefs: ['invented'] }] }, input), /evidence/);
        await assert.rejects(checkedGuidedPlan(submitted, { ...input,
            records: [{ ...record, runId: 'foreign-run' }] }), /evidence/);
        await assert.rejects(checkedGuidedPlan(submitted, { ...input,
            records: [{ ...record, projectId: 'foreign-project' }] }), /evidence/);
        await assert.rejects(checkedGuidedPlan(submitted, { ...input,
            records: [{ ...record, omitted: 'oversized' as const }] }), /evidence/);
        await assert.rejects(checkedGuidedPlan({ steps: [{ ...submitted.steps[0],
            requirementRefs: ['objective'] }] }, input), /requirements/);
    } finally { await f.close(); }
});

test('three active phase identities retain four-phase inspection without old progression', () => {
    const combined = parseGuidedPhaseState({ phase: 'research-planning', phaseIndex: 0,
        planRevision: 0, contextIndex: 0, status: 'settled' });
    const implementation = parseGuidedPhaseState({ phase: 'implementation', phaseIndex: 1,
        planRevision: 1, planId: 'plan-1', contextIndex: 1, status: 'active' });
    const verification = parseGuidedPhaseState({ phase: 'verification', phaseIndex: 2,
        planRevision: 1, planId: 'plan-1', contextIndex: 1, status: 'active' });
    assert.equal(canTransitionGuidedPhase(combined, implementation), true);
    assert.equal(canTransitionGuidedPhase({ ...implementation, status: 'settled' }, verification), true);
    const historical = parseGuidedPhaseState({ phase: 'planning', phaseIndex: 1,
        planRevision: 0, contextIndex: 0, status: 'settled' });
    const historicalImplementation = parseGuidedPhaseState({ phase: 'implementation', phaseIndex: 2,
        planRevision: 1, planId: 'old-plan', contextIndex: 1, status: 'active' });
    assert.equal(canTransitionGuidedPhase(historical, historicalImplementation), false);
    assert.equal(canTransitionGuidedPhase(historicalImplementation,
        { ...historicalImplementation, status: 'settled' }), false);
});
