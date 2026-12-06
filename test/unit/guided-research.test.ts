import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { parseAgentTask } from '../../packages/agent-core/lib/contracts.js';
import { canTransitionGuidedPhase, parseGuidedPhaseState } from '../../packages/agent-core/lib/work-session.js';
import { ExecutionWorkspace } from '../../packages/agent-core/lib/node/execution-workspace.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { checkedGuidedPlan } from '../../packages/theia-extension/lib/node/guided-plan.js';
import { PiWorkExecutionAdapter } from '../../packages/theia-extension/lib/node/pi-work-execution.js';
import { PiRuntimeFactory, PiRuntimeHost } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';
import { GUIDED_GENERATION_MIN_BYTES, GUIDED_GENERATION_MIN_MS,
    guidedGenerationOvergenerated, guidedGenerationRepetition } from '../../packages/pi-runtime/worker.mjs';
import { projectInspectorArchive } from '../../packages/theia-extension/lib/browser/work-inspector-binding.js';

const execute = promisify(execFile);
const at = '2026-12-03T12:00:00Z';
const acceptedTask = { objective: 'Update README.md', instructions: 'Add its source baseline and create STATUS.md with a baseline note.' };
const researchSystem = 'Read relevant source, then call plan_submit with 2–12 ordered, distinct, self-contained code-change steps that divide the accepted task into manageable deliverables. Each step is the sole task in a fresh context: name a concrete workspace change, its target file, relevant requirements and exact values or API shape, and how to check the result. Include necessary source reads within the step that makes the change. Do not bundle the whole task into one step or add standalone read, inspect, validation, or no-op steps. If two meaningful changes are impossible, report planning incomplete. Dope owns final Verification. Do not modify files during Research & Planning.';
const submitted = { steps: ['Edit README.md to add the stable source baseline; read relevant lines first and check the saved text.',
    'Create STATUS.md with the stable source baseline note; read README.md first and check the saved note.'] };
const attempt28Step = 'Update `game/game.js` to replace the smoke-test scene with a 960×540 logical playfield using `assets/sprites/background.png`. The implementation will use `engineInit` with the background image in `imageSources`, set up the camera to fit the 32x18 world units (representing 960x540 pixels) and handle resizing with letterboxing, and draw the background using `tile(..., 0)` at the correct position. Check result by running `node tests/run-phase.mjs 01`.';
const typoStep = 'Update `tests/README.md` to expose `globalThis.__meteorDdodgeTest`; check the adapter.';
const correctedStep = 'Update `tests/README.md` to expose `globalThis.__meteorDodgeTest`; check the adapter.';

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

async function fixture(limit?: number | null, task = acceptedTask) {
    const base = await mkdtemp(join(tmpdir(), 'dope-guided-combined-'));
    const project = join(base, 'project');
    await mkdir(project);
    await writeFile(join(project, 'README.md'), 'stable source\n');
    await mkdir(join(project, 'tests'));
    await writeFile(join(project, 'tests/README.md'), 'Adapter: `globalThis.__meteorDodgeTest`.\n');
    await writeFile(join(project, 'AGENTS.md'), 'Read README.md before concluding.\n');
    await execute('git', ['init', '-q', project]);
    await execute('git', ['add', 'README.md', 'AGENTS.md', 'tests/README.md'], { cwd: project });
    await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        'commit', '-qm', 'fixture'], { cwd: project });
    const workspace = await ExecutionWorkspace.create(project);
    const store = new AgentStore();
    await store.createTask(project, { version: 1, id: 'guided-task', createdAt: at,
        ...task, projectRoot: '.', executionStrategy: 'guided',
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
        modelId: 'fixture-model', prompt: 'Old unrelated text', acceptedTask: task,
        ...(limit === undefined ? {} : { researchPlanLimitMinutes: limit }),
        onEvent: (_event: unknown) => {} };
    return { base, project, workspace, store, grant, request,
        close: async () => { await workspace.dispose(); await rm(base, { recursive: true, force: true }); } };
}

function mockProvider(mode: 'valid' | 'post-plan-read' | 'prose' | 'prose-recovery' | 'plan-recovery' | 'read-only-step' | 'one-step-recovery' | 'one-step-uncorrected' | 'typo-recovery' | 'typo-repeat' | 'mutation' | 'invalid-step' |
    'failed-settlement' | 'cancelled' | 'overgen-recovery' | 'overgen-repeat' |
    'repeat-recovery' | 'repeat-repeat' = 'valid',
    onRequest?: (turn: number) => void | Promise<void>, task = acceptedTask) {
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
            if (mode === 'failed-settlement' && turn === 2) {
                response.writeHead(500); response.end(); return;
            }
            if (mode === 'cancelled' && turn === 2)
                await new Promise(resolve => setTimeout(resolve, 1200));
            assert.deepEqual(body.tools.map((tool: any) => tool.function.name).sort(),
                ['plan_submit', 'read']);
            assert.deepEqual(body.tools.find((tool: any) => tool.function.name === 'plan_submit')
                .function.parameters,
                { additionalProperties: false, properties: { steps: { items: { type: 'string' }, type: 'array' } },
                    required: ['steps'], type: 'object' });
            assert.match(body.tools.find((tool: any) => tool.function.name === 'plan_submit')
                .function.description, /2–12 ordered, distinct, self-contained code-change steps.*sole task in a fresh context.*concrete workspace change.*target file.*requirements and exact values or API shape.*check the result.*necessary reads within the change step.*No single broad task step or standalone read, inspect, validation, or no-op steps/);
            assert.deepEqual(body.messages.filter((message: any) => message.role === 'system')
                .map((message: any) => message.content), [researchSystem]);
            if (turn === 1) {
                const prompt = JSON.stringify(body.messages);
                assert.match(prompt, /Research & Planning task: Update README\.md/);
                assert.match(prompt, /Exact accepted instructions:/);
                assert.equal(prompt.includes(task.instructions), true);
                assert.doesNotMatch(prompt, /instruction-1|evidenceRefs|requirementRefs/);
                assert.doesNotMatch(prompt, /Read README\.md before concluding/);
                assert.doesNotMatch(prompt, /A final prose answer is not a plan submission|If evidence is insufficient, report incomplete/);
                assert.doesNotMatch(prompt, /ACCEPTED TASK|Report its source baseline\..*Report its source baseline\./);
                assert.match(prompt, /Time limit: (?:none|[0-9]+m)/);
                assert.doesNotMatch(prompt, /Old unrelated text/);
            }
            if (turn === 2) assert.match(JSON.stringify(body.messages),
                /Source observation ID: research-plan-tool-1/);
            if ((mode.startsWith('overgen-') || mode.startsWith('repeat-')) &&
                (turn === 2 || (mode === 'overgen-repeat' || mode === 'repeat-repeat') && turn === 3)) {
                if (mode.startsWith('overgen-')) await new Promise(resolve => setTimeout(resolve, 1400));
                const content = mode.startsWith('overgen-') ?
                    Array.from({ length: 1000 }, (_, index) => `entry-${index}\n`).join('').slice(0, 6500) :
                    '/n'.repeat(800);
                response.writeHead(200, { 'content-type': 'text/event-stream' });
                response.write('data: ' + JSON.stringify({ id: `guided-${turn}`,
                    object: 'chat.completion.chunk', created: 1, model: 'fixture-model',
                    choices: [{ index: 0, delta: { role: 'assistant', content: content.slice(0, 800) },
                        finish_reason: null }] }) + '\n\n');
                response.write('data: ' + JSON.stringify({ id: `guided-${turn}`,
                    object: 'chat.completion.chunk', created: 1, model: 'fixture-model',
                    choices: [{ index: 0, delta: { content: content.slice(800) },
                        finish_reason: null }] }) + '\n\n');
                return;
            }
            if ((mode.startsWith('overgen-') || mode.startsWith('repeat-')) && turn === 3)
                assert.doesNotMatch(JSON.stringify(body.messages), /entry-0|(?:\/n){100}/);
            const delta = turn === 1 || (mode === 'overgen-recovery' || mode === 'repeat-recovery') && turn === 3 ? { role: 'assistant', tool_calls: [{ index: 0,
                id: 'read-1', type: 'function', function: { name: 'read',
                    arguments: JSON.stringify({ path: mode.startsWith('typo-') ? 'tests/README.md' : 'README.md' }) } }] } :
                mode === 'mutation' ? { role: 'assistant', tool_calls: [{ index: 0,
                    id: 'write-2', type: 'function', function: { name: 'write',
                    arguments: '{"path":"README.md","content":"changed"}' } }] } :
                mode === 'post-plan-read' && turn === 3 ?
                    { role: 'assistant', tool_calls: [{ index: 0,
                        id: 'late-read', type: 'function', function: { name: 'read',
                            arguments: '{"path":"README.md"}' } }] } :
                mode === 'prose' || mode === 'prose-recovery' && turn === 2 ?
                    { role: 'assistant', content: 'Here is a plan in prose.' } :
                turn === 2 || (mode === 'overgen-recovery' || mode === 'repeat-recovery') && turn === 4 ||
                    mode === 'prose-recovery' && turn === 3 ||
                    (mode === 'plan-recovery' || mode === 'read-only-step' ||
                        mode === 'one-step-recovery' || mode.startsWith('typo-')) && turn === 3 ?
                    { role: 'assistant', tool_calls: [{ index: 0,
                    id: 'plan-2', type: 'function', function: { name: 'plan_submit',
                    arguments: JSON.stringify(mode === 'read-only-step' && turn === 2 ?
                        { steps: ['Read README.md and inspect the existing source.', submitted.steps[1]] } :
                        mode.startsWith('one-step-') && turn === 2 ? { steps: [attempt28Step] } : mode === 'invalid-step' ||
                        mode === 'plan-recovery' && turn === 2 ? { steps: [''] } :
                        mode.startsWith('typo-') ? { steps: [submitted.steps[0],
                            mode === 'typo-repeat' || turn === 2 ? typoStep : correctedStep] } : submitted) } }] } :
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

async function runProvider(mode: 'valid' | 'post-plan-read' | 'prose' | 'prose-recovery' | 'plan-recovery' | 'read-only-step' | 'one-step-recovery' | 'one-step-uncorrected' | 'typo-recovery' | 'typo-repeat' | 'mutation' | 'invalid-step' |
    'failed-settlement' | 'cancelled' | 'overgen-recovery' | 'overgen-repeat' |
    'repeat-recovery' | 'repeat-repeat', limit?: number | null,
    clock?: ReturnType<typeof controlledClock>, onRequest?: (turn: number) => void | Promise<void>,
    task = acceptedTask) {
    const f = await fixture(limit, task);
    const provider = mockProvider(mode, onRequest, task);
    provider.server.listen(0, '127.0.0.1');
    await once(provider.server, 'listening');
    const endpoint = 'http://127.0.0.1:' + (provider.server.address() as { port: number }).port + '/v1';
    const model = { id: 'fixture-model', name: 'Fixture', provider: 'dope-local',
        api: 'openai-completions', baseUrl: endpoint, reasoning: false, input: ['text'],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: 8192, maxTokens: 512 };
    const events: any[] = [];
    let workerPath: string | undefined;
    if (mode.startsWith('overgen-')) {
        workerPath = join(f.base, 'accelerated-worker.mjs');
        await writeFile(workerPath, `const now = performance.now.bind(performance);\nperformance.now = () => now() * 60;\nconst { runWorkerStdio } = await import(${JSON.stringify(pathToFileURL(join(process.cwd(), 'packages/pi-runtime/worker.mjs')).href)});\nrunWorkerStdio();\n`);
    }
    const adapter = new PiWorkExecutionAdapter({ async bind(_selection: unknown, host: any,
        cwd: string, options: { workToolNames: string[] }) {
        const opened = await host.openWorkSession(model, cwd, undefined, undefined, [],
            options.workToolNames);
        assert.deepEqual(opened.tools.sort(), options.workToolNames.slice().sort());
        return { endpoint, registryRevision: 1 };
    }, async assertWorkSelection() {} } as any, Object.assign(new PiRuntimeFactory(),
        workerPath ? { create() { return new PiRuntimeHost(workerPath); } } : {}), () => f.workspace, () => [],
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
        assert.equal(f.requests.length, 2);
        const records = (await new AgentStore().readPhaseArchive(f.project, 'guided-run')).records;
        assert.deepEqual(records.map(record => record.kind), ['tool-result', 'plan']);
        assert.ok(records.every(record => record.phase === 'research-planning'));
        assert.equal(records[1].recordId, sealed.recordId);
        const plan = JSON.parse(records[1].excerpt!);
        assert.equal(plan.steps[0].id, 'step-1');
        assert.equal(plan.steps[0].position, 1);
        assert.equal(plan.steps[0].task, submitted.steps[0]);
        assert.deepEqual(plan.observationRefs, ['research-plan-tool-1']);
        assert.equal(plan.ruleDigests[0].path, 'AGENTS.md');
        assert.match(plan.taskHash, /^[a-f0-9]{64}$/);
        assert.match(records[0].sourceHash ?? '', /^[a-f0-9]{64}$/);
        assert.equal(projectInspectorArchive(records, sealed.recordId).groups.length, 3);
        assert.equal(await readFile(join(f.project, 'README.md'), 'utf8'), 'stable source\n');
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('first Research provider request carries the complete long accepted instructions once',
    { timeout: 30_000 }, async () => {
    const instructions = `Read README.md. ${'Keep this requirement verbatim; '.repeat(75)}` +
        'Final requirement: preserve café, 東京, and 🧭 exactly.';
    assert.ok(Buffer.byteLength(instructions, 'utf8') > 1800);
    const f = await runProvider('valid', undefined, undefined, undefined,
        { objective: 'Update README.md', instructions });
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        await handle.sealedPlan;
        const first = JSON.stringify(f.requests[0].messages);
        assert.equal(first.split(instructions).length - 1, 1);
        assert.match(first, /Final requirement: preserve café, 東京, and 🧭 exactly\./);
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('over-bound Research task stops before any provider request or plan seal',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('valid', undefined, undefined, undefined,
        { objective: 'Update README.md', instructions: `Read README.md. ${'🧭'.repeat(9000)}` });
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await assert.rejects(handle.result, /complete accepted task exceeds bounded Pi Work context/);
        await assert.rejects(handle.sealedPlan);
        assert.equal(f.requests.length, 0);
        assert.equal((await f.store.readPhaseArchive(f.project, 'guided-run')).records.some(
            record => record.kind === 'plan'), false);
    } finally { await f.close(); }
});

test('accepted plan_submit ends Research before another model request or denied read',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('post-plan-read');
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        await handle.sealedPlan;
        assert.equal(f.requests.length, 2);
        assert.equal(f.events.some(event => event.kind === 'work-observation' &&
            event.phase === 'denied'), false);
        assert.equal((await f.store.readPhaseArchive(f.project, 'guided-run')).records
            .filter(record => record.kind === 'plan').length, 1);
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('generation guard needs sustained output and time without a tool call', () => {
    assert.equal(guidedGenerationOvergenerated(GUIDED_GENERATION_MIN_MS - 1,
        GUIDED_GENERATION_MIN_BYTES, false), false);
    assert.equal(guidedGenerationOvergenerated(GUIDED_GENERATION_MIN_MS,
        GUIDED_GENERATION_MIN_BYTES - 1, false), false);
    assert.equal(guidedGenerationOvergenerated(GUIDED_GENERATION_MIN_MS,
        GUIDED_GENERATION_MIN_BYTES, true), false);
    assert.equal(guidedGenerationOvergenerated(GUIDED_GENERATION_MIN_MS,
        GUIDED_GENERATION_MIN_BYTES, false), true);
});

test('repetition guard catches long literal, character, and phrase loops but not ordinary repeated terms', () => {
    assert.deepEqual(guidedGenerationRepetition('Source read. ' + '/n'.repeat(512)),
        { patternChars: 2, repeatedChars: 1024 });
    assert.deepEqual(guidedGenerationRepetition('x'.repeat(1024)),
        { patternChars: 1, repeatedChars: 1024 });
    const phrase = 'Read the source, then submit the plan. ';
    assert.deepEqual(guidedGenerationRepetition(phrase.repeat(30)),
        { patternChars: phrase.length, repeatedChars: 1024 });
    assert.equal(guidedGenerationRepetition('/n'.repeat(511)), undefined);
    assert.equal(guidedGenerationRepetition('─'.repeat(200)), undefined);
    assert.equal(guidedGenerationRepetition(Array.from({ length: 300 },
        (_, index) => `Read source ${index}; check the current file. `).join('')), undefined);
});

test('one repeated stream recovers in a fresh Research context without carrying the loop',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('repeat-recovery');
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        await handle.sealedPlan;
        assert.equal(f.requests.length, 4);
        assert.equal(f.events.filter(event => event.summary?.includes('Research repetition:')).length, 1);
        assert.equal(f.events.filter(event => event.summary?.includes('fresh Pi context')).length, 1);
        assert.equal((await f.store.readPhaseArchive(f.project, 'guided-run')).records
            .filter(record => record.kind === 'plan').length, 1);
        assert.equal(await readFile(join(f.project, 'README.md'), 'utf8'), 'stable source\n');
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('second repeated stream ends Research incomplete with no plan or source change',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('repeat-repeat');
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await assert.rejects(handle.result, /repetition/);
        await assert.rejects(handle.sealedPlan);
        assert.equal(f.requests.length, 3);
        assert.equal(f.events.filter(event => event.summary?.includes('Research repetition:')).length, 2);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.some(record => record.kind === 'plan'), false);
        assert.match(records.at(-1)?.excerpt ?? '', /repetition/);
        assert.equal(await readFile(join(f.project, 'README.md'), 'utf8'), 'stable source\n');
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('one overgeneration recovers in a fresh Research context and seals only a settled plan',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('overgen-recovery', null);
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        await handle.sealedPlan;
        assert.equal(f.requests.length, 4);
        assert.match(JSON.stringify(f.requests[2].messages), /Read the linked source topic/);
        assert.equal(f.events.filter(event => event.summary?.includes('overgeneration:')).length, 1);
        assert.equal(f.events.filter(event => event.summary?.includes('fresh Pi context')).length, 1);
        assert.equal(f.events.some(event => event.kind === 'agent-message'), false);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.filter(record => record.kind === 'tool-result').length, 2);
        assert.equal(records.filter(record => record.kind === 'plan').length, 1);
        assert.equal(records.some(record => record.kind === 'decision' && /entry-0/.test(record.excerpt ?? '')), false);
        assert.equal(await readFile(join(f.project, 'README.md'), 'utf8'), 'stable source\n');
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('second overgeneration ends incomplete with durable evidence and no plan',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('overgen-repeat', null);
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await assert.rejects(handle.result, /overgeneration/);
        await assert.rejects(handle.sealedPlan);
        assert.equal(f.requests.length, 3);
        assert.equal(f.events.filter(event => event.summary?.includes('overgeneration:')).length, 2);
        assert.equal(f.events.some(event => event.kind === 'agent-message'), false);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.some(record => record.kind === 'plan'), false);
        assert.match(records.at(-1)?.excerpt ?? '', /overgeneration/);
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
        assert.equal(f.requests.length, 3);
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
        assert.equal(f.requests.length, 3);
        assert.match(JSON.stringify(f.requests[2].messages), /Plan rejected: Guided plan needs 2–12 nonempty steps/);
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

test('read-only step is rejected before seal and corrected in the same Research context',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('read-only-step');
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        await handle.sealedPlan;
        assert.equal(f.requests.length, 3);
        assert.match(JSON.stringify(f.requests[2].messages), /Plan rejected: Guided step 1 is read-only; make a concrete workspace change/);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.filter(record => record.kind === 'plan').length, 1);
        assert.equal(JSON.parse(records.find(record => record.kind === 'plan')!.excerpt!).steps[0].task,
            submitted.steps[0]);
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('attempt 28 one-step plan is rejected, then two distinct changes seal once in the same Research context',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('one-step-recovery');
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        await handle.sealedPlan;
        assert.equal(f.requests.length, 3);
        assert.match(JSON.stringify(f.requests[2].messages), /Plan rejected: Guided plan needs 2–12 distinct code-change steps; split the task into concrete changes/);
        assert.equal(f.events.filter(event => event.kind === 'work-observation' &&
            event.toolName === 'plan_submit' && event.phase === 'failed').length, 1);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.filter(record => record.kind === 'plan').length, 1);
        assert.deepEqual(JSON.parse(records.find(record => record.kind === 'plan')!.excerpt!).steps
            .map((step: { task: string }) => step.task), submitted.steps);
        assert.equal(records.some(record => record.phase === 'implementation'), false);
        assert.equal(await readFile(join(f.project, 'README.md'), 'utf8'), 'stable source\n');
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('uncorrected attempt 28 one-step plan stops without a seal or source effect',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('one-step-uncorrected');
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await assert.rejects(handle.result, /typed plan or provider settlement unavailable/);
        await assert.rejects(handle.sealedPlan);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.some(record => record.kind === 'plan' || record.phase === 'implementation'), false);
        assert.match(JSON.stringify(f.requests[2].messages), /Plan rejected: Guided plan needs 2–12 distinct code-change steps/);
        assert.equal(await readFile(join(f.project, 'README.md'), 'utf8'), 'stable source\n');
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('attempt 31 identifier typo is rejected, then corrected in the same read-only Research context',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('typo-recovery', undefined, undefined, undefined,
        { objective: 'Update README.md', instructions: 'Document the observation adapter in tests/README.md.' });
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await handle.result;
        await handle.sealedPlan;
        assert.equal(f.requests.length, 3);
        assert.match(JSON.stringify(f.requests[2].messages),
            /Plan rejected: Guided step 2 identifier globalThis\.__meteorDdodgeTest differs from tests\/README\.md's verified globalThis\.__meteorDodgeTest/);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.filter(record => record.kind === 'plan').length, 1);
        assert.equal(JSON.parse(records.find(record => record.kind === 'plan')!.excerpt!).steps[1].task, correctedStep);
        assert.equal(records.some(record => record.phase === 'implementation'), false);
        assert.equal(f.events.filter(event => event.kind === 'work-observation' &&
            event.toolName === 'plan_submit' && event.phase === 'failed').length, 1);
        assert.equal(await readFile(join(f.project, 'tests/README.md'), 'utf8'),
            'Adapter: `globalThis.__meteorDodgeTest`.\n');
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

test('identical attempt 31 typo twice stops Research without a plan seal',
    { timeout: 30_000 }, async () => {
    const f = await runProvider('typo-repeat', undefined, undefined, undefined,
        { objective: 'Update README.md', instructions: 'Document the observation adapter in tests/README.md.' });
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await assert.rejects(handle.result, /identical identifier typo rejected twice/);
        await assert.rejects(handle.sealedPlan);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.some(record => record.kind === 'plan' || record.phase === 'implementation'), false);
        assert.equal(f.events.some(event => event.kind === 'authority-denied'), false);
        assert.equal(await readFile(join(f.project, 'tests/README.md'), 'utf8'),
            'Adapter: `globalThis.__meteorDodgeTest`.\n');
        assert.deepEqual(f.errors, []);
    } finally { await f.close(); }
});

for (const mode of ['prose', 'mutation', 'invalid-step', 'failed-settlement'] as const)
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

test('cancellation before typed submission cannot seal a plan', { timeout: 30_000 }, async () => {
    const f = await runProvider('cancelled');
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        for (let attempt = 0; attempt < 300 && f.requests.length < 2; attempt++)
            await new Promise(resolve => setTimeout(resolve, 10));
        assert.equal(f.requests.length, 2);
        await handle.cancel();
        await assert.rejects(handle.result);
        await assert.rejects(handle.sealedPlan);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.some(record => record.kind === 'plan'), false);
        assert.match(records.at(-1)?.excerpt ?? '', /cancelled/);
        assert.equal(f.events.some(event => event.kind === 'agent-message'), false);
    } finally { await f.close(); }
});

for (const conflict of ['source-drift', 'authority-conflict'] as const)
test(`${conflict} before submission prevents plan sealing`, { timeout: 30_000 }, async () => {
    let f: Awaited<ReturnType<typeof runProvider>>;
    f = await runProvider('valid', undefined, undefined, async turn => {
        if (turn !== 2) return;
        if (conflict === 'source-drift')
            await writeFile(join(f.workspace.root, 'README.md'), 'drifted source\n');
        else f.request.modelId = 'changed-model';
    });
    try {
        const handle = await f.adapter.startGuidedResearch(f.request, f.store);
        await assert.rejects(handle.result);
        await assert.rejects(handle.sealedPlan);
        const records = (await f.store.readPhaseArchive(f.project, 'guided-run')).records;
        assert.equal(records.some(record => record.kind === 'plan'), false);
        assert.deepEqual(f.errors, []);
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
        assert.equal(f.requests.length, 2);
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
        assert.deepEqual(timing.map(messages => messages.length), [1, 1]);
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


for (const minutes of [5, 6]) test(`${minutes} minute limit stops an unsettled provider at its own boundary`,
    { timeout: 30_000 }, async () => {
        const clock = controlledClock();
        const f = await runProvider('cancelled', minutes, clock, turn => {
            if (turn === 2) clock.advance(minutes * 60_000);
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

test('plan validation accepts plain strings and rejects missing evidence or malformed steps', async () => {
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
        const input = { task: acceptedTask, records: [record], rules: [] as { path: string; digest: string }[],
            runId: 'guided-run', taskId: 'guided-task', contextId: 'context-1', rootHash: 'b'.repeat(64) };
        const plan = await checkedGuidedPlan({ steps: ['  Edit first file.  ', 'Modify second file.'] }, input);
        assert.deepEqual(plan.steps, [{ id: 'step-1', position: 1, task: '  Edit first file.  ' },
            { id: 'step-2', position: 2, task: 'Modify second file.' }]);
        const readThenEdit = await checkedGuidedPlan({ steps: [
            'Read the API in docs, then edit README.md to add its exact value; check the result.',
            'Create STATUS.md with the source baseline note; check the saved file.'] }, input);
        assert.equal(readThenEdit.steps.length, 2);
        for (const step of ['Read README.md to understand the code.',
            'Inspect game/game.js and index.html.', 'Run validation using node tests/run-phase.mjs 01.'])
            await assert.rejects(checkedGuidedPlan({ steps: [step, submitted.steps[1]] }, input), /Guided step 1 is read-only/);
        await assert.rejects(checkedGuidedPlan({ steps: [attempt28Step] }, input), /2–12 distinct code-change steps/);
        await assert.rejects(checkedGuidedPlan({ steps: [submitted.steps[0], submitted.steps[0]] }, input), /duplicate steps/);
        assert.deepEqual(plan.observationRefs, ['research-plan-tool-1']);
        const largeTask = await checkedGuidedPlan(submitted, { ...input,
            task: { ...acceptedTask, instructions: 'x'.repeat(20_000) } });
        assert.notEqual(largeTask.taskHash, plan.taskHash);
        assert.ok(JSON.stringify(largeTask).length < 8192);
        for (const value of [{ steps: [] }, { steps: [''] }, { steps: [7] },
            { steps: ['x'.repeat(501)] }, { steps: Array(13).fill('step') },
            { steps: [{ task: 'obsolete' }] }, { steps: ['fine'], requirementRefs: [] }])
            await assert.rejects(checkedGuidedPlan(value, input));
        for (const records of [[], [{ ...record, runId: 'foreign-run' }],
            [{ ...record, projectId: 'foreign-project' }],
            [{ ...record, omitted: 'oversized' as const }]])
            await assert.rejects(checkedGuidedPlan(submitted, { ...input, records }), /evidence/);
    } finally { await f.close(); }
});

test('identifier guard skips intentional, ambiguous, insufficient, and unverified names', async () => {
    const sourceHash = 'a'.repeat(64);
    const record = { version: 1 as const, runId: 'guided-run', taskId: 'guided-task',
        rootHash: 'b'.repeat(64), sequence: 1, recordId: 'research-plan-tool-1',
        eventId: 'pi-1', phase: 'research-planning' as const, contextId: 'context-1',
        kind: 'tool-result' as const, provenance: 'broker' as const, path: 'tests/README.md',
        sourceHash, excerpt: JSON.stringify({ text: '`globalThis.__meteorDodgeTest`', sourceHash }),
        essential: false, at };
    const input = { task: { objective: 'Update adapter', instructions: 'Implement the test adapter.' },
        records: [record], rules: [], runId: 'guided-run', taskId: 'guided-task',
        contextId: 'context-1', rootHash: 'b'.repeat(64) };
    const steps = (name: string) => ({ steps: [submitted.steps[0],
        `Update \`tests/README.md\` to expose \`${name}\`; check the adapter.`] });
    await checkedGuidedPlan(steps('globalThis.__meteorDdodgeTest'), { ...input,
        task: { ...input.task, instructions: 'Use `globalThis.__meteorDdodgeTest` as the new public name.' } });
    await checkedGuidedPlan(steps('globalThis.__meteorDdodgeTest'), { ...input,
        records: [{ ...record, excerpt: JSON.stringify({ text: 'No identifier here.', sourceHash }) }] });
    await checkedGuidedPlan(steps('globalThis.__meteorDodgTest'), { ...input,
        records: [{ ...record, excerpt: JSON.stringify({ text:
            '`globalThis.__meteorDodgeTest` and `globalThis.__meteorDodgyTest`', sourceHash }) }] });
    await checkedGuidedPlan(steps('globalThis.__meteorDdodgeTest'), { ...input,
        records: [{ ...record, excerpt: JSON.stringify({ text: 'No identifier here.', sourceHash }) },
            { ...record, recordId: 'model-claim', sequence: 2, provenance: 'model-visible' as const,
                excerpt: JSON.stringify({ text: '`globalThis.__meteorDodgeTest`', sourceHash }) }] });
    for (const unverified of [
        { ...record, recordId: 'foreign', sequence: 2, runId: 'foreign-run' },
        { ...record, recordId: 'omitted', sequence: 2, omitted: 'oversized' as const },
        { ...record, recordId: 'wrong-hash', sequence: 2, sourceHash: 'c'.repeat(64) }
    ]) await checkedGuidedPlan(steps('globalThis.__meteorDdodgeTest'), { ...input,
        records: [{ ...record, excerpt: JSON.stringify({ text: 'No identifier here.', sourceHash }) },
            unverified] });
    await checkedGuidedPlan(steps('globalThis.x'), input);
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
