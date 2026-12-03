import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { chmod, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection, workToolRegistration, WORK_PI_VERSION,
    WORK_TOOL_CATALOG_REVISION } from '../../packages/agent-core/lib/work-tool-selection.js';
import { ExecutionWorkspace } from '../../packages/agent-core/lib/node/execution-workspace.js';
import { DirectWorkJournal } from '../../packages/agent-core/lib/node/direct-work-journal.js';
import { ChangeLockAuthority } from '../../packages/agent-core/lib/node/change-lock-authority.js';
import { PiWorkExecutionAdapter, composeWorkRuleCard, canonicalPiListPath, parsePiFindOperation, piFileArgumentDetail, projectPathForPiFile } from '../../packages/theia-extension/lib/node/pi-work-execution.js';
import { brokerPiFileOperation, localWorkspaceBroker } from '../../packages/theia-extension/lib/node/local-agent-turn-loop.js';
import { dispatch } from '../../packages/pi-runtime/worker.mjs';

const execute = promisify(execFile);
const selectedGrant = (project: string, id: string, taskId: string, modelId: string,
    tools: Parameters<typeof makeWorkToolSelection>[1] =
        ['read', 'ls', 'write'], mode: 'isolated' | 'direct' = 'isolated') =>
    createDefaultExecutionGrant({ id, revision: 0, taskId, acceptedAt: new Date().toISOString(),
        toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project, taskId,
            grantRevision: 0, connectionId: 'local', modelId, grantId: id,
            executionMode: mode }, tools) });
const brokerCall = (tool: (call: any) => Promise<any>, call: any) => {
    const registration = workToolRegistration(call.name);
    return tool({ ...call, contract: registration ? {
        revision: WORK_TOOL_CATALOG_REVISION, piVersion: WORK_PI_VERSION,
        schemaHash: registration.schemaHash } : undefined });
};

test('Pi Work freezes one checked rule card across continuation without changing grants or validation', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-rule-card-'));
    let workspace: ExecutionWorkspace | undefined;
    let handle: Awaited<ReturnType<PiWorkExecutionAdapter['start']>> | undefined;
    try {
        await writeFile(join(project, 'AGENTS.md'), 'Review source before edits.\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'AGENTS.md'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'rule-grant', 'rule-task', 'rule-model', ['read']);
        const grantBefore = JSON.stringify(grant);
        const validationTargets = [{ kind: 'test' as const, label: 'focused', command: 'node --test focused.test.js' }];
        const targetsBefore = JSON.stringify(validationTargets);
        const cards: any[] = [];
        const prompts: string[] = [];
        const events: any[] = [];
        const host: any = { async start() {}, async runWork(prompt: string, _tool: unknown,
            stream: (event: unknown) => void, _recovery: unknown, messageId: string | undefined, card: unknown) {
            prompts.push(prompt); cards.push(card);
            if (messageId) stream({ sequence: 1, kind: 'message_accepted', messageId });
            return { modelId: 'rule-model', text: 'Checked.', terminal: true };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind(_selection: unknown, _host: unknown,
            _cwd: string, options: { workToolNames: string[] }) {
            assert.deepEqual(options.workToolNames, ['read']);
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => []);
        handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'rule-task', connectionId: 'local', registrationId: 'local',
            modelId: 'rule-model', prompt: 'Prior run: old task.\n\nImplement the accepted task.',
            acceptedTask: { objective: 'Current objective.', instructions: 'Implement the accepted task.' },
            validationTargets,
            onEvent: event => events.push(event), workSession: {
                async onTurnSettled() {
                    if (prompts.length === 1) handle!.submitWorkMessage!('continue-1', 'Continue.');
                    else handle!.finishWorkSession!();
                }, async onMessageAccepted() {}
            } });
        await handle.result;
        assert.equal(cards.length, 2);
        assert.match(cards[0].text, /Review source before edits/);
        assert.match(cards[0].text, /Current objective/);
        assert.doesNotMatch(cards[0].text, /Prior run|old task/);
        assert.match(prompts[0], /Review source before edits/);
        assert.equal(cards[1], undefined);
        assert.match(prompts[1], /continuation/);
        assert.equal(events.filter(event => event.kind === 'provider-event' &&
            /AGENTS AGENTS\.md: Dope brokered read/.test(event.summary)).length, 1);
        assert.ok(events.some(event => event.kind === 'provider-event' &&
            event.summary === `Pi Work rule card SHA-256 ${cards[0].sha256}`));
        assert.ok(events.some(event => event.kind === 'provider-event' &&
            event.summary === `Pi Work rule card source ${cards[0].sources.find((source: string) => source.startsWith('AGENTS.md:'))}`));
        assert.equal(JSON.stringify(grant), grantBefore);
        assert.equal(JSON.stringify(validationTargets), targetsBefore);
    } finally { handle?.terminate?.(); await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('Pi Work rule card identity changes with a verified AGENTS source', () => {
    const source = (body: string) => [{ path: 'AGENTS.md',
        hash: createHash('sha256').update(body).digest('hex'), body }];
    const targets = [{ kind: 'test' as const, label: 'focused', command: 'node --test focused.test.js' }];
    const first = composeWorkRuleCard('Implement the accepted task.', source('Check A.'), targets);
    const changed = composeWorkRuleCard('Implement the accepted task.', source('Check B.'), targets);
    assert.notEqual(first.sha256, changed.sha256);
    assert.notDeepEqual(first.sources, changed.sources);
    assert.match(changed.text, /Check B/);
    assert.match(changed.text, /node --test focused\.test\.js/);
});

test('Off has no Work card and sequential Work replaces only the active card after settlement', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-steps-'));
    let workspace: ExecutionWorkspace | undefined;
    let handle: Awaited<ReturnType<PiWorkExecutionAdapter['start']>> | undefined;
    try {
        await execute('git', ['init', '-q', project]);
        await writeFile(join(project, 'file.txt'), 'basis\n');
        await writeFile(join(project, 'AGENTS.md'), 'Review source before edits.\n');
        await execute('git', ['add', 'file.txt', 'AGENTS.md'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'step-grant', 'step-task', 'step-model', ['read']);
        const requests: { prompt: string; card: any }[] = [];
        const reports: string[] = [];
        const settlements: boolean[] = [];
        const events: any[] = [];
        let blockOnce = true;
        const host: any = { async start() {}, async runWork(prompt: string, tool: any,
            stream: (event: unknown) => void, _recovery: unknown, messageId: string | undefined, card: any) {
            requests.push({ prompt, card });
            if (messageId) stream({ sequence: 1, kind: 'message_accepted', messageId });
            if (blockOnce && card?.stepIndex === 0 && requests.length === 2) {
                const failed = await brokerCall(tool, { id: 1, name: 'read',
                    arguments: { path: '.git/private-secret' } });
                assert.notEqual(failed.status, 'completed');
            }
            return { modelId: 'step-model', text: blockOnce && card?.stepIndex === 0 && requests.length === 1 ?
                'STEP_BLOCKED' : 'Reported done.', terminal: true };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() {
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => []);
        handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'step-task', connectionId: 'local', registrationId: 'local',
            modelId: 'step-model', executionStrategy: 'off', prompt: 'Original accepted task.',
            onEvent: event => events.push(event) });
        await handle.result;
        assert.equal(requests.length, 1);
        assert.equal(requests[0].card, undefined);
        requests.length = 0;
        const instructions = 'Original requirements retained in Dope.';
        const texts = ['Implement first change.', 'Implement second change.'];
        const steps = texts.map((text, index) => ({ id: `step-${index + 1}`, title: text, text,
            sourceHash: createHash('sha256').update(`step-task\0${instructions}\0${text}`).digest('hex') }));
        handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'step-task', connectionId: 'local', registrationId: 'local',
            modelId: 'step-model', executionStrategy: 'sequential',
            prompt: `First.\nFuture hidden.`, acceptedTask: { objective: 'Original task', instructions },
            stepProgress: { activeIndex: 0, steps }, onEvent: event => events.push(event), workSession: {
                async onStepCard(index, hash, sources) { assert.equal(hash.length, 64);
                    assert.ok(sources.some(source => source.startsWith(`step:step-${index + 1}:`))); },
                async onStepReported(index, id) { reports.push(`${index}:${id}`); },
                async onTurnSettled(terminal) {
                    settlements.push(terminal);
                    if (!terminal) handle!.submitWorkMessage!(`continue-step-${requests.length}`, 'Blocker resolved.');
                    if (reports.length === 2) handle!.finishWorkSession!();
                },
                async onMessageAccepted() {}
            } });
        await handle.result;
        assert.deepEqual(reports, ['0:step-1', '1:step-2']);
        assert.deepEqual(settlements, [false, false, true, true]);
        assert.equal(requests.length, 4);
        assert.equal(requests[0].card.stepIndex, 0);
        assert.equal(requests[1].card.stepIndex, 0);
        assert.equal(requests[1].card.sha256, requests[0].card.sha256);
        assert.equal(requests[2].card.stepIndex, 0);
        assert.equal(requests[3].card.stepIndex, 1);
        assert.doesNotMatch(requests[0].prompt, /Future hidden|second change/);
        assert.doesNotMatch(requests[0].card.text, /second change/);
        assert.doesNotMatch(requests[3].card.text, /first change/);
        assert.equal(events.filter(event => event.kind === 'provider-event' &&
            /AGENTS AGENTS\.md: Dope brokered read/.test(event.summary)).length, 2,
        'one checked AGENTS load per Work run, never once per model request');
        await workspace.dispose();
        workspace = await ExecutionWorkspace.create(project);
        requests.length = 0; reports.length = 0; blockOnce = false;
        handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'step-task', connectionId: 'local', registrationId: 'local',
            modelId: 'step-model', executionStrategy: 'sequential', prompt: 'First reviewed step.',
            acceptedTask: { objective: 'Original task', instructions },
            stepProgress: { activeIndex: 0, steps }, onEvent() {}, workSession: {
                async onStepCard() {}, async onStepReported(index, id) { reports.push(`${index}:${id}`);
                    if (index === 0) await writeFile(join(workspace!.root, 'AGENTS.md'), 'Changed rules.\n'); },
                async onTurnSettled() {}, async onMessageAccepted() {}
            } });
        await assert.rejects(handle.result, /SOURCE_DRIFT: Work instructions changed/);
        assert.deepEqual(reports, ['0:step-1']);
    } finally { handle?.terminate?.(); await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('C keeps blocked repair in one context and fails closed when the settled reset fails', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-reset-failure-'));
    let workspace: ExecutionWorkspace | undefined;
    let handle: Awaited<ReturnType<PiWorkExecutionAdapter['start']>> | undefined;
    try {
        await writeFile(join(project, 'README.md'), 'basis\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'README.md'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const instructions = 'Accepted requirements.';
        const texts = ['First reviewed step.', 'Second reviewed step.'];
        const steps = texts.map((text, index) => ({ id: `step-${index + 1}`, title: text, text,
            sourceHash: createHash('sha256').update(`reset-task\0${instructions}\0${text}`).digest('hex') }));
        const calls: { prompt: string; step: number }[] = [];
        const reported: number[] = [];
        const settled: boolean[] = [];
        let boundaries = 0;
        let resets = 0;
        const host: any = { currentWorkContextId: 'context-0001', async start() {},
            async runWork(prompt: string, _tool: unknown, stream: (event: unknown) => void,
                _recovery: unknown, messageId: string | undefined, card: any) {
                calls.push({ prompt, step: card.stepIndex });
                if (messageId) stream({ sequence: 1, kind: 'message_accepted', messageId });
                return { modelId: 'reset-model', text: calls.length === 1 ? 'STEP_BLOCKED' : 'Reported done.',
                    terminal: true };
            },
            async resetWorkContext(index: number) { resets++; assert.equal(index, 1);
                throw new Error('reset failed'); }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() {
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => []);
        const events: any[] = [];
        handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant: selectedGrant(project, 'reset-grant', 'reset-task', 'reset-model', []),
            taskId: 'reset-task', runId: 'reset-run', connectionId: 'local', registrationId: 'local',
            modelId: 'reset-model', executionStrategy: 'isolated-steps', prompt: 'First reviewed step.',
            acceptedTask: { objective: 'Accepted task', instructions },
            stepProgress: { activeIndex: 0, steps }, onEvent: event => events.push(event), workSession: {
                async onStepCard() {}, async onStepReported(index) { reported.push(index); },
                async onTurnSettled(terminal) { settled.push(terminal);
                    if (!terminal) handle!.submitWorkMessage!('repair-1', 'Repair this step.'); },
                async onMessageAccepted() {}, async assertStepBoundary() { boundaries++; }
            } });
        await assert.rejects(handle.result, /reset failed/);
        assert.deepEqual(calls.map(call => call.step), [0, 0]);
        assert.deepEqual(reported, [0]);
        assert.deepEqual(settled, [false, true]);
        assert.equal(boundaries, 1);
        assert.equal(resets, 1);
        assert.ok(events.some(event => event.kind === 'agent-message' && event.text === 'STEP_BLOCKED'));
    } finally { handle?.terminate?.(); await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('native Bash adapter binds selected Pi calls to one bounded broker receipt', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-bash-adapter-'));
    let workspace: ExecutionWorkspace | undefined;
    const events: any[] = [];
    const seen: any[] = [];
    try {
        await writeFile(join(project, 'file.txt'), 'safe\n');
        await writeFile(join(project, 'smoke.test.js'),
            "require('node:fs').writeFileSync('/work/scratch-only', 'ok');\n");
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'file.txt', 'smoke.test.js'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'bash-grant', 'bash-task', 'model', ['bash']);
        const host: any = { async start() {}, async runWork(_prompt: string,
            onTool: (call: any) => Promise<any>) {
            const run = async (id: number, command: string) => {
                const response = await brokerCall(onTool, { id, name: 'bash',
                    piCallIdHash: String(id).padStart(64, 'a'), arguments: { command } });
                const result = JSON.parse(response.output);
                assert.equal(response.status, result.status);
                seen.push(result);
                assert.equal(result.receipt.status, result.status);
                assert.equal(result.receipt.outputSha256,
                    createHash('sha256').update(result.piResult.output).digest('hex'));
                return result;
            };
            assert.equal((await run(1, 'pwd')).status, 'completed');
            assert.equal((await run(2, 'cat file.txt')).status, 'completed');
            assert.equal((await run(3, 'echo changed > /work/file.txt')).status, 'failed');
            assert.equal((await run(4, 'touch /work/new.txt')).status, 'failed');
            const testResult = await run(5, '/dope-node --test smoke.test.js');
            assert.equal(testResult.status, 'completed', testResult.output);
            return { modelId: 'model', text: 'Checked.' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind(_selection: unknown, _host: unknown,
            _cwd: string, options: { workToolNames: string[] }) {
            assert.deepEqual(options.workToolNames, ['bash']);
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!,
        () => [{ id: 'smoke', kind: 'test', executable: 'node', argv: ['--test', 'smoke.test.js'] }]);
        const handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'bash-task', connectionId: 'local', registrationId: 'local',
            modelId: 'model', prompt: 'Inspect.', onEvent: event => events.push(event) });
        await handle.result;
        assert.equal(seen.length, 5);
        assert.equal(await readFile(join(project, 'file.txt'), 'utf8'), 'safe\n');
        assert.equal(await readFile(join(workspace.root, 'file.txt'), 'utf8'), 'safe\n');
        await assert.rejects(readFile(join(project, 'scratch-only')));
        await assert.rejects(readFile(join(workspace.root, 'scratch-only')));
        assert.equal(events.filter(event => event.kind === 'work-observation' &&
            event.toolName === 'bash' && ['completed', 'failed', 'denied'].includes(event.phase)).length, 5);
        assert.deepEqual(events.filter(event => event.kind === 'work-observation' &&
            event.toolName === 'bash' && ['completed', 'failed', 'denied'].includes(event.phase))
            .map(event => event.toolId), ['pi-1', 'pi-2', 'pi-3', 'pi-4', 'pi-5']);
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('Direct Work Bash keeps canonical files unchanged after denied shell writes', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-bash-direct-'));
    let workspace: ExecutionWorkspace | undefined;
    try {
        await writeFile(join(project, 'file.txt'), 'safe\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'file.txt'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        const head = (await execute('git', ['rev-parse', 'HEAD'], { cwd: project })).stdout.trim();
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'bash-direct', 'bash-direct-task', 'model', ['bash'], 'direct');
        const journal = await DirectWorkJournal.create(project, head, 'bash-direct-task', 'bash-direct-run', grant);
        workspace.bindDirectBasis(journal);
        const host: any = { async start() {}, async runWork(_prompt: string,
            onTool: (call: any) => Promise<any>) {
            const reply = await brokerCall(onTool, { id: 1, name: 'bash',
                piCallIdHash: 'b'.repeat(64), arguments: { command: 'echo changed > /work/file.txt' } });
            const result = JSON.parse(reply.output);
            assert.equal(reply.status, 'failed');
            assert.equal(result.status, 'failed');
            assert.equal(result.receipt.code, 'EXIT_NONZERO');
            return { modelId: 'model', text: 'Denied.' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() {
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => [], undefined,
        () => ({ journal, unsaved: async () => false }));
        const handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            executionMode: 'direct', grant, taskId: 'bash-direct-task', runId: 'bash-direct-run',
            connectionId: 'local', registrationId: 'local', modelId: 'model', prompt: 'Inspect.', onEvent() {} });
        await handle.result;
        assert.equal(await readFile(join(project, 'file.txt'), 'utf8'), 'safe\n');
        assert.equal(journal.changes.length, 0);
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('Pi Work lifetime tool budget spans turns and records the first refused call without a broker effect', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-pi-work-budget-'));
    const project = join(parent, 'project');
    let workspace: ExecutionWorkspace | undefined;
    let handle: Awaited<ReturnType<PiWorkExecutionAdapter['start']>> | undefined;
    const results: any[] = [];
    const events: any[] = [];
    let turn = 0;
    try {
        await mkdir(project);
        await writeFile(join(project, 'README.md'), 'Budget fixture\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['-C', project, 'add', 'README.md']);
        await execute('git', ['-C', project, '-c', 'user.name=Fixture',
            '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture']);
        workspace = await ExecutionWorkspace.create(project);
        const host: any = { async start() {}, async runWork(_prompt: string, tool: (call: any) => Promise<any>,
            stream: (event: any) => void, _recovery: unknown, messageId?: string) {
            turn++;
            if (messageId) stream({ sequence: 1, kind: 'message_accepted', messageId });
            for (let id = (turn - 1) * 16 + 1; id <= Math.min(turn * 16, 33); id++)
                results.push(await brokerCall(tool, { id, name: 'read', arguments: { path: 'README.md' } }));
            return { modelId: 'fixture-model', text: `Turn ${turn}`, terminal: true };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() { return { endpoint: 'http://127.0.0.1:9/v1' }; },
            async assertWorkSelection() {} } as any,
        { create() { return host; }, release() {} } as any, () => workspace!, () => []);
        const grant = selectedGrant(project, 'grant-budget', 'task-budget', 'fixture-model', ['read']);
        handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'task-budget', connectionId: 'local', registrationId: 'local',
            modelId: 'fixture-model', prompt: 'Read README', onEvent: event => events.push(event),
            workSession: { async onTurnSettled() {
                if (turn < 3) handle!.submitWorkMessage!(`next-${turn}`, 'Continue.');
            }, async onMessageAccepted() {} } });
        await assert.rejects(handle.result, /tool budget exhausted/i);
        assert.equal(turn, 3);
        assert.equal(results.length, 33);
        assert.ok(results.slice(0, 32).every(result => result.status === 'completed'));
        assert.equal(results[32].status, 'failed');
        assert.match(results[32].output, /WORK_TOOL_BUDGET_EXHAUSTED/);
        assert.ok(events.some(event => event.toolId === 'pi-33' && event.phase === 'recoverable' &&
            event.code === 'WORK_TOOL_BUDGET_EXHAUSTED' && event.effectExecuted === false));
        assert.equal(events.some(event => event.kind === 'authority-denied'), false);
    } finally { handle?.terminate?.(); await workspace?.dispose(); await rm(parent, { recursive: true, force: true }); }
});

test('Pi Work file diagnostics distinguish absolute paths without retaining private path bytes or source', () => {
    assert.deepEqual(piFileArgumentDetail({ path: '/home/owner/private/project', limit: 12 }),
        { fields: ['path', 'limit'], pathStatus: 'absolute', limit: 12 });
    assert.deepEqual(piFileArgumentDetail({ path: '.', limit: 12 }),
        { fields: ['path', 'limit'], path: '.', pathStatus: 'project-relative', limit: 12 });
    assert.deepEqual(piFileArgumentDetail({ path: 'src/main.ts', content: 'private source' }),
        { fields: ['path', 'content'], path: 'src/main.ts', pathStatus: 'project-relative', contentBytes: 14 });
    assert.deepEqual(piFileArgumentDetail({ path: './src/main.ts' }),
        { fields: ['path'], path: './src/main.ts', pathStatus: 'project-relative' });
    assert.equal(piFileArgumentDetail({ path: './.git/config' }).pathStatus, 'protected');
    assert.deepEqual(piFileArgumentDetail({ path: '.git/private-secret', content: 'x' }),
        { fields: ['path', 'content'], pathStatus: 'protected', contentBytes: 1 });
});

test('Pi Work absolute file paths resolve only inside the exact execution workspace', () => {
    const workspace = { root: '/tmp/dope-execution-test/work' };
    assert.equal(projectPathForPiFile(workspace.root, workspace), '.');
    assert.equal(projectPathForPiFile(`${workspace.root}/src/main.ts`, workspace), 'src/main.ts');
    assert.equal(projectPathForPiFile('src/main.ts', workspace), 'src/main.ts');
    assert.equal(projectPathForPiFile('./src/main.ts', workspace), 'src/main.ts');
    for (const path of ['/tmp/elsewhere', `${workspace.root}-sibling`, '/project/src/main.ts',
        `${workspace.root}/../elsewhere`, `${workspace.root}//src`, `${workspace.root}/`,
        `${workspace.root}/src/./main.ts`, 'src/../main.ts', '', '~/file', 'C:\\file',
        `${workspace.root}/src\\main.ts`, `${workspace.root}/src\u0000main.ts`])
        assert.throws(() => projectPathForPiFile(path, workspace), /Pi file path/u, path);
});

test('Pi list directory spelling stays narrow and retains strict file paths', () => {
    const workspace = { root: '/tmp/dope-execution-test/work' };
    assert.equal(canonicalPiListPath('.', workspace), '.');
    assert.equal(canonicalPiListPath('scripts', workspace), 'scripts');
    assert.equal(canonicalPiListPath('scripts/', workspace), 'scripts');
    assert.equal(canonicalPiListPath('./scripts/', workspace), 'scripts');
    assert.equal(canonicalPiListPath(`${workspace.root}/scripts/`, workspace), 'scripts');
    assert.equal(canonicalPiListPath(`${workspace.root}/`, workspace), '.');
    for (const path of ['scripts//', 'scripts/../', './.dope/', '.dope/', '.git/',
        '/tmp/outside/', `${workspace.root}-sibling/scripts/`, `${workspace.root}/src/../`,
        'scripts/./', 'scripts\\', 'a'.repeat(512) + '/', 'é'.repeat(256) + '/', ''])
        assert.throws(() => canonicalPiListPath(path, workspace), /Pi file path/u, path);
    assert.throws(() => projectPathForPiFile('scripts/', workspace), /Pi file path/u);
});

test('Pi Find directory paths share list canonicalization without widening file paths', () => {
    const workspace = { root: '/tmp/dope-execution-test/work' };
    const expected = { pattern: '*.ts', path: 'scripts', limit: 1000 };
    for (const path of ['scripts', 'scripts/', './scripts/', `${workspace.root}/scripts`, `${workspace.root}/scripts/`])
        assert.deepEqual(parsePiFindOperation({ pattern: '*.ts', path }, workspace), expected);
    for (const path of ['.', './', workspace.root, `${workspace.root}/`])
        assert.equal(parsePiFindOperation({ pattern: '*.ts', path }, workspace)?.path, '.');
    for (const path of ['scripts//', 'scripts/../', '.git/', '/tmp/outside',
        `${workspace.root}-sibling/scripts`, `${workspace.root}/src/../scripts`,
        'scripts\\', 'scripts\u0000', ''])
        assert.throws(() => parsePiFindOperation({ pattern: '*.ts', path }, workspace), /Pi file path/u, path);
    assert.equal(parsePiFindOperation({ pattern: '../*', path: 'scripts/' }, workspace), undefined);
    assert.equal(parsePiFindOperation({ pattern: '*.ts', path: '.dope' }, workspace), undefined);
    assert.throws(() => projectPathForPiFile('scripts/', workspace), /Pi file path/u);
});

test('Pi Find terminal broker JSON precedes its correlated worker model result', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-find-receipt-'));
    let workspace: ExecutionWorkspace | undefined;
    const events: any[] = [];
    try {
        await mkdir(join(project, 'scripts'));
        await writeFile(join(project, 'scripts', 'check.sh'), 'ok\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'scripts/check.sh'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'find-grant', 'find-task', 'model', ['find']);
        const host: any = { async start() {}, async runWork(_prompt: string,
            onTool: (call: any) => Promise<any>, stream: (event: any) => void) {
            const result = await brokerCall(onTool, { id: 1, name: 'find',
                arguments: { pattern: '*.sh', path: 'scripts/' } });
            assert.equal(result.status, 'completed');
            stream({ sequence: 1, kind: 'tool_execution_end', toolName: 'find', toolId: 1,
                modelText: 'check.sh', isError: false });
            return { modelId: 'model', text: 'Found it.' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() {
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => []);
        const run = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'find-task', connectionId: 'local', registrationId: 'local',
            modelId: 'model', prompt: 'Find.', onEvent: event => events.push(event) });
        await run.result;
        const terminal = events.filter(event => event.kind === 'work-observation' && event.toolId === 'pi-1' &&
            ['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(event.phase));
        assert.equal(terminal.length, 1);
        assert.deepEqual(JSON.parse(JSON.parse(terminal[0].detail).rawOutput),
            { exists: true, results: ['check.sh'] });
        const position = events.indexOf(terminal[0]);
        const modelResult = events.find(event => event.kind === 'work-model-result' && event.toolId === 'pi-1');
        assert.ok(events.indexOf(modelResult) > position);
        assert.deepEqual(modelResult, { kind: 'work-model-result', toolId: 'pi-1', text: 'check.sh' });
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

for (const mode of ['isolated', 'direct'] as const)
test(`Pi ${mode} Work finds files and reruns exact approved script after a brokered edit`, async () => {
    const project = await mkdtemp(join(tmpdir(), `dope-pi-repository-${mode}-`));
    let workspace: ExecutionWorkspace | undefined;
    const observations: any[] = [];
    try {
        await mkdir(join(project, 'src')); await mkdir(join(project, 'scripts'));
        await writeFile(join(project, 'src/file.txt'), 'symbolNeedle FAIL\n');
        await writeFile(join(project, 'scripts/check-phase01.sh'),
            '#!/bin/sh\ngrep -q PASS src/file.txt || { echo expected-PASS; exit 1; }\necho validation-passed\n');
        await chmod(join(project, 'scripts/check-phase01.sh'), 0o755);
        await execute('git', ['init', '-q', project]);
        await writeFile(join(project, '.git', 'protected-canary'), 'protected-canary\n');
        await execute('git', ['add', 'src/file.txt', 'scripts/check-phase01.sh'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        const head = (await execute('git', ['rev-parse', 'HEAD'], { cwd: project })).stdout.trim();
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, `repository-${mode}`, `repository-task-${mode}`, 'model',
            ['find', 'run_validation', 'edit'], mode);
        const journal = mode === 'direct' ? await DirectWorkJournal.create(project, head,
            `repository-task-${mode}`, `repository-run-${mode}`, grant) : undefined;
        if (journal) workspace.bindDirectBasis(journal);
        const host: any = { async start() {}, async runWork(prompt: string,
            onTool: (call: any) => Promise<any>) {
            assert.doesNotMatch(prompt, /inspect_repository/);
            assert.match(prompt, /run_validation with only the targetId on a fingerprint-verified snapshot/);
            assert.doesNotMatch(prompt, /Bash investigations run/);
            let id = 0;
            const call = (name: string, args: unknown) => brokerCall(onTool,
                { id: ++id, name, arguments: args });
            assert.match((await call('find', { pattern: '*check-phase01*' })).output,
                /scripts\/check-phase01.sh/);
            for (const path of ['scripts/', './scripts/', `${workspace!.root}/scripts`, `${workspace!.root}/scripts/`]) {
                const found = await call('find', { pattern: 'check-phase01.sh', path });
                assert.equal(found.status, 'completed');
                assert.match(found.output, /check-phase01.sh/);
            }
            const unknown = await call('run_validation', { targetId: 'validation-999' });
            assert.equal(unknown.status, 'failed');
            assert.match(unknown.output, /VALIDATION_UNAVAILABLE/);
            const missing = await call('run_validation', { targetId: 'validation-2' });
            assert.equal(missing.status, 'failed');
            assert.doesNotMatch(missing.output, /"status":"passed"/);
            const failed = await call('run_validation', { targetId: 'validation-1' });
            assert.equal(failed.status, 'failed');
            assert.match(failed.output, /expected-PASS/);
            assert.equal((await call('edit', { path: './src/file.txt', edits: [
                { oldText: 'FAIL', newText: 'PASS' }] })).status, 'completed');
            const delta = await workspace!.delta();
            assert.ok(delta.effects.some(effect => effect.path === 'src/file.txt'));
            if (mode === 'isolated')
                assert.match((await workspace!.reviewDiff(delta)).diff, /\+symbolNeedle PASS/);
            const passed = await call('run_validation', { targetId: 'validation-1' });
            assert.equal(passed.status, 'completed');
            assert.match(passed.output, /validation-passed/);
            assert.match(passed.output, /finalValidationRequired/);
            assert.match(passed.output, /"workspaceId":"[^"]+"/);
            assert.match(passed.output, /"snapshot":"[a-f0-9]{64}"/);
            return { modelId: 'model', text: 'Validation repaired.' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() {
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => [], undefined,
        journal ? () => ({ journal, unsaved: async () => false, refresh: async () => true }) : undefined);
        const run = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            executionMode: mode, grant, taskId: `repository-task-${mode}`, runId: `repository-run-${mode}`,
            connectionId: 'local', registrationId: 'local', modelId: 'model',
            validationTargets: [{ kind: 'test', label: 'Required validation', command: 'scripts/check-phase01.sh' },
                { kind: 'test', label: 'Missing validation', command: 'scripts/missing.sh' }],
            prompt: 'Inspect, edit and validate.', onEvent: event => observations.push(event) });
        await run.result;
        assert.equal(await readFile(join(project, 'src/file.txt'), 'utf8'),
            mode === 'direct' ? 'symbolNeedle PASS\n' : 'symbolNeedle FAIL\n');
        assert.equal(await readFile(join(workspace.root, 'src/file.txt'), 'utf8'), 'symbolNeedle PASS\n');
        assert.ok(observations.some(event => event.kind === 'work-observation' &&
            event.toolName === 'run_validation' && event.phase === 'completed' &&
            event.brokerInvoked === true && event.effectExecuted === true));
        assert.ok(observations.some(event => event.kind === 'work-observation' &&
            event.toolName === 'run_validation' && event.phase === 'recoverable' &&
            event.brokerInvoked === false && event.effectExecuted === false));
        assert.doesNotMatch(JSON.stringify(observations), /protected-canary/);
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('Pi Work denies retired inspection and forged validation or file arguments', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-repository-denial-'));
    let workspace: ExecutionWorkspace | undefined;
    const observations: any[] = [];
    try {
        await writeFile(join(project, 'file.txt'), 'safe\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'file.txt'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'denial-grant', 'denial-task', 'model',
            ['run_validation', 'read', 'ls', 'write', 'edit']);
        const host: any = { async start() {}, async runWork(_prompt: string,
            onTool: (call: any) => Promise<any>) {
            for (const [id, name, args] of [
                [1, 'inspect_repository', { operation: 'status' }],
                [2, 'run_validation', { targetId: 'validation-1', command: 'rm -rf .' }],
                [3, 'find', { pattern: '*.txt' }],
                [4, 'read', { path: null }],
                [5, 'ls', { path: null }],
                [6, 'write', { path: null, content: 'bad' }],
                [7, 'edit', { path: null, edits: [{ oldText: 'safe', newText: 'bad' }] }]
            ] as const) await assert.rejects(brokerCall(onTool,
                { id, name, arguments: args }), /denied/);
            return { modelId: 'model', text: 'Denied.' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() {
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => []);
        await assert.rejects(adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'denial-task', connectionId: 'local', registrationId: 'local', modelId: 'model',
            validationTargets: [], prompt: 'Inspect.', onEvent() {} }), /validation target is unavailable/);
        const run = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'denial-task', connectionId: 'local', registrationId: 'local', modelId: 'model',
            validationTargets: [{ kind: 'test', label: 'approved', command: 'scripts/check.sh' }],
            prompt: 'Inspect.', onEvent: event => observations.push(event) });
        await assert.rejects(run.result, /denied/);
        for (let id = 1; id <= 7; id++) {
            const terminal = observations.filter(event => event.kind === 'work-observation' &&
                event.toolId === `pi-${id}` && ['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(event.phase));
            assert.equal(terminal.length, 1);
            assert.equal(terminal[0].phase, 'denied');
            assert.equal(terminal[0].brokerInvoked, false);
            assert.equal(terminal[0].effectExecuted, false);
        }
        assert.equal(await readFile(join(project, 'file.txt'), 'utf8'), 'safe\n');
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('Pi ls trailing slash reaches the broker with the same listing', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-list-slash-'));
    let workspace: ExecutionWorkspace | undefined;
    const events: any[] = [];
    try {
        await mkdir(join(project, 'scripts'));
        await writeFile(join(project, 'scripts', 'check.sh'), 'ok\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'scripts/check.sh'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'list-grant', 'list-task', 'model', ['ls', 'read', 'write']);
        const host: any = { async start() {}, async runWork(_prompt: string,
            onTool: (call: any) => Promise<any>) {
            const call = (id: number, name: string, path: string, extra = {}) =>
                brokerCall(onTool, { id, name, arguments: { path, ...extra } });
            const root = await call(1, 'ls', '.');
            const plain = await call(2, 'ls', 'scripts');
            const slash = await call(3, 'ls', 'scripts/');
            assert.equal(root.status, 'completed');
            assert.match(root.output, /scripts\//);
            assert.deepEqual(slash, plain);
            const malformed = await brokerCall(onTool, { id: 4, name: 'ls',
                arguments: { path: 'scripts' }, argumentError: true });
            assert.equal(malformed.status, 'failed');
            assert.match(malformed.output, /^INVALID_ARGUMENTS:/);
            const omitted = await brokerCall(onTool, { id: 5, name: 'ls', arguments: {} });
            assert.deepEqual(omitted, root);
            assert.deepEqual(await call(6, 'ls', './scripts/'), plain);
            assert.deepEqual(await call(7, 'ls', `${workspace!.root}/scripts/`), plain);
            return { modelId: 'model', text: 'Listed.' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() {
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => []);
        const run = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'list-task', connectionId: 'local', registrationId: 'local',
            modelId: 'model', prompt: 'List.', onEvent: event => events.push(event) });
        await run.result;
        assert.ok(events.some(event => event.kind === 'work-observation' && event.toolId === 'pi-3' &&
            event.phase === 'completed' && event.brokerInvoked === true && event.effectExecuted === false &&
            JSON.parse(event.detail).path === 'scripts'));
        assert.ok(events.some(event => event.kind === 'work-observation' && event.toolId === 'pi-4' &&
            event.phase === 'recoverable' && event.brokerInvoked === false && event.effectExecuted === false));
        assert.equal(await readFile(join(workspace.root, 'scripts', 'check.sh'), 'utf8'), 'ok\n');
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('Pi ls trailing slash cannot list through a symlink', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-list-link-'));
    let workspace: ExecutionWorkspace | undefined;
    const events: any[] = [];
    try {
        await mkdir(join(project, 'scripts'));
        await writeFile(join(project, 'scripts', 'check.sh'), 'ok\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'scripts/check.sh'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'link-grant', 'link-task', 'model', ['ls']);
        const host: any = { async start() {}, async runWork(_prompt: string,
            onTool: (call: any) => Promise<any>) {
            await symlink('/tmp', join(workspace!.root, 'scripts', 'escape'));
            const response = await brokerCall(onTool, { id: 1, name: 'ls', arguments: {
                path: 'scripts/escape/' } });
            assert.notEqual(response.status, 'completed');
            await rm(join(workspace!.root, 'scripts', 'escape'));
            return { modelId: 'model', text: '' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() {
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => []);
        const run = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'link-task', connectionId: 'local', registrationId: 'local',
            modelId: 'model', prompt: 'List.', onEvent: event => events.push(event) });
        await run.result;
        const terminal = events.filter(event => event.kind === 'work-observation' && event.toolId === 'pi-1' &&
            ['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(event.phase));
        assert.equal(terminal.length, 1);
        assert.notEqual(terminal[0].phase, 'completed');
        assert.equal(terminal[0].effectExecuted, false);
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('Pi Work Direct write updates canonical source only through the broker', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-direct-'));
    let workspace: ExecutionWorkspace | undefined;
    try {
        await mkdir(join(project, 'src'));
        await writeFile(join(project, 'src', 'file.txt'), 'before\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'src/file.txt'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        const head = (await execute('git', ['rev-parse', 'HEAD'], { cwd: project })).stdout.trim();
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'grant-direct', 'task-direct', 'model', ['write'], 'direct');
        const journal = await DirectWorkJournal.create(project, head, 'task-direct', 'run-direct', grant);
        workspace.bindDirectBasis(journal);
        const host: any = { async start() {}, async runWork(_prompt: string,
            onTool: (call: any) => Promise<any>) {
            const result = await brokerCall(onTool, { id: 1, name: 'write', arguments: {
                path: 'src/file.txt', content: 'direct\n' }, contract: {
                    revision: 4, piVersion: '1.4.0',
                    schemaHash: 'e98a2484f667cf7c22d76ca103bf2022bf9113dc63fe38b899e71c328cb1e833' } });
            assert.equal(result.status, 'completed');
            return { modelId: 'model', text: 'Edited through Dope.' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() {
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => [], undefined,
        () => ({ journal, unsaved: async () => false }));
        const run = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            executionMode: 'direct', grant, taskId: 'task-direct', runId: 'run-direct',
            connectionId: 'local', registrationId: 'local', modelId: 'model',
            prompt: 'Modify the source file.', onEvent() {} });
        await run.result;
        assert.equal(await readFile(join(project, 'src', 'file.txt'), 'utf8'), 'direct\n');
        assert.equal(journal.changes[0].result, 'completed');
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('Pi Work serializes parallel Direct write and edit calls in Pi call order', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-direct-parallel-'));
    let workspace: ExecutionWorkspace | undefined;
    try {
        await writeFile(join(project, 'index.html'), '<title>Before</title>\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'index.html'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        const head = (await execute('git', ['rev-parse', 'HEAD'], { cwd: project })).stdout.trim();
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'grant-parallel', 'task-parallel', 'model',
            ['write', 'edit'], 'direct');
        const journal = await DirectWorkJournal.create(project, head, 'task-parallel', 'run-parallel', grant);
        workspace.bindDirectBasis(journal);
        const host: any = { async start() {}, async runWork(_prompt: string,
            onTool: (call: any) => Promise<any>) {
            const [written, edited] = await Promise.all([
                brokerCall(onTool, { id: 1, name: 'write', arguments: {
                    path: join(workspace!.root, 'src/main.ts'), content: 'export const ready = true;\n' } }),
                brokerCall(onTool, { id: 2, name: 'edit', arguments: {
                    path: join(workspace!.root, 'index.html'), edits: [
                        { oldText: 'Before', newText: 'After' }] } })
            ]);
            assert.equal(written.status, 'completed', JSON.stringify(written));
            assert.equal(edited.status, 'completed', JSON.stringify(edited));
            return { modelId: 'model', text: 'Done.' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() {
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => [], undefined,
        () => ({ journal, unsaved: async () => false, refresh: async () => true }));
        const run = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            executionMode: 'direct', grant, taskId: 'task-parallel', runId: 'run-parallel',
            connectionId: 'local', registrationId: 'local', modelId: 'model',
            prompt: 'Create the source and edit the page.', onEvent() {} });
        await run.result;
        assert.equal(await readFile(join(project, 'src/main.ts'), 'utf8'), 'export const ready = true;\n');
        assert.equal(await readFile(join(project, 'index.html'), 'utf8'), '<title>After</title>\n');
        assert.deepEqual(journal.changes.map(change => change.path), ['src/main.ts', 'index.html']);
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

for (const mode of ['isolated', 'direct'] as const)
test(`Pi native selected file calls traverse the ${mode} Work bridge`, async () => {
    const project = await mkdtemp(join(tmpdir(), `dope-pi-native-bridge-${mode}-`));
    let workspace: ExecutionWorkspace | undefined;
    try {
        await mkdir(join(project, 'src'));
        await writeFile(join(project, 'src', 'file.txt'), 'before\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'src/file.txt'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        const head = (await execute('git', ['rev-parse', 'HEAD'], { cwd: project })).stdout.trim();
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'native-grant', 'native-task', 'model',
            ['read', 'ls', 'write', 'edit'], mode);
        const journal = mode === 'direct' ? await DirectWorkJournal.create(project, head,
            'native-task', 'native-run', grant) : undefined;
        if (journal) workspace.bindDirectBasis(journal);
        const hashes = {
            read: '134f19bcabe3e29d63c5cebb38f1d2556759fd08adad6bc90a4b4d3cd1fb8441',
            write: 'e98a2484f667cf7c22d76ca103bf2022bf9113dc63fe38b899e71c328cb1e833',
            edit: '55866598f02c5e00ddfcbcae3df78081e3712de09a622bac7a6bc02ef2acc1bc',
            ls: 'ad4ee18683e9c3d6bfa7969709a0683bc9f896099ed6a74db0b6c49444718a0c'
        };
        const observations: any[] = [];
        let savedEditorRefreshes = 0;
        const host: any = { async start() {}, async runWork(_prompt: string,
            onTool: (call: any) => Promise<any>) {
            let id = 0;
            const call = (name: keyof typeof hashes, args: unknown) => brokerCall(onTool, { id: ++id, name,
                arguments: args, contract: { revision: 4, schemaHash: hashes[name], piVersion: '1.4.0' } });
            assert.match((await call('ls', { path: workspace!.root })).output, /src\//);
            assert.match((await call('read', { path: join(workspace!.root, 'src/file.txt') })).output, /before/);
            assert.match((await call('write', { path: join(workspace!.root, 'src/nested/new.txt'), content: 'one\n' })).output,
                /Successfully wrote/);
            assert.equal((await call('write', { path: 'src/nested/new.txt', content: 'two\n' })).status,
                'completed');
            assert.match((await call('edit', { path: join(workspace!.root, 'src/nested/new.txt'), edits: [
                { oldText: 'two', newText: 'three' }] })).output, /Successfully edited/);
            assert.match((await call('edit', { path: join(workspace!.root, 'src/file.txt'), edits: [
                { oldText: 'before', newText: 'after' }] })).output, /Successfully edited/);
            assert.match((await call('ls', { path: 'src/nested' })).output, /new.txt/);
            assert.equal((await call('write', { path: '.git/private-secret', content: 'x' })).status, 'denied');
            assert.equal((await call('write', { path: join(workspace!.root, '.git/config'),
                content: 'x' })).status, 'denied');
            await symlink('/tmp', join(workspace!.root, 'src', 'escape'));
            assert.notEqual((await call('write', { path: join(workspace!.root, 'src/escape/foreign.txt'),
                content: 'x' })).status, 'completed');
            await rm(join(workspace!.root, 'src', 'escape'));
            return { modelId: 'model', text: 'Native calls completed.' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() {
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => [], undefined,
        journal ? () => ({ journal, unsaved: async () => false,
            refresh: async () => { savedEditorRefreshes++; return true; } }) : undefined);
        const run = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            executionMode: mode, grant, taskId: 'native-task', runId: 'native-run',
            connectionId: 'local', registrationId: 'local', modelId: 'model',
            prompt: 'Use native file tools.', onEvent(event: unknown) { observations.push(event); } });
        await run.result;
        for (let id = 1; id <= 10; id++) assert.equal(observations.filter(event =>
            event.kind === 'work-observation' && event.toolId === `pi-${id}` &&
            ['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(event.phase)).length, 1);
        assert.ok(observations.some(event => event.kind === 'work-observation' &&
            event.toolId === 'pi-1' && event.phase === 'requested' &&
            JSON.parse(event.detail).rawArguments.path === workspace!.root));
        assert.ok(observations.some(event => event.kind === 'work-observation' &&
            event.toolId === 'pi-1' && event.phase === 'validating' &&
            JSON.parse(event.detail).resolvedProjectPath === '.'));
        assert.match(JSON.stringify(observations), /private-secret/u);
        assert.ok(observations.some(event => event.kind === 'work-observation' &&
            event.toolId === 'pi-8' && event.phase === 'requested' &&
            JSON.parse(event.detail).rawArguments.path === '.git/private-secret'));
        assert.equal(await readFile(join(workspace.root, 'src/nested/new.txt'), 'utf8'), 'three\n');
        assert.equal(await readFile(join(workspace.root, 'src/file.txt'), 'utf8'), 'after\n');
        assert.equal(savedEditorRefreshes > 0, mode === 'direct');
        assert.equal(await readFile(join(project, 'src/nested/new.txt'), 'utf8').catch(() => ''),
            mode === 'direct' ? 'three\n' : '');
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('Pi Work rejects foreign project, task and model selections before opening a session', async () => {
    const adapter = new PiWorkExecutionAdapter({} as any, {} as any,
        () => { throw new Error('workspace must not open'); }, () => []);
    const grant = selectedGrant('/tmp/approved-project', 'grant', 'task', 'model', ['read']);
    const request: any = { projectRoot: '/tmp/approved-project', executionRoot: '/tmp/candidate',
        grant, taskId: 'task', connectionId: 'local', registrationId: 'local', modelId: 'model',
        prompt: 'Inspect.', onEvent() {} };
    await assert.rejects(adapter.start({ ...request, projectRoot: '/tmp/foreign-project' }),
        /selection binding changed/);
    await assert.rejects(adapter.start({ ...request, taskId: 'foreign-task' }),
        /selection binding changed/);
    await assert.rejects(adapter.start({ ...request, modelId: 'foreign-model' }),
        /selection binding changed/);
});

test('Pi Work broker rejects a forged unselected edit before candidate mutation', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-pi-denied-tool-'));
    const project = join(parent, 'project');
    let workspace: ExecutionWorkspace | undefined;
    try {
        await execute('git', ['clone', '--no-local', '--quiet', '--', resolve('.'), project]);
        workspace = await ExecutionWorkspace.create(project);
        await writeFile(join(workspace.root, 'AGENTS.md'), 'Inspect the candidate only.\n');
        const selection = makeWorkToolSelection({ projectUri: 'file://' + project,
            taskId: 'selected-task', grantRevision: 1, connectionId: 'local', modelId: 'model',
            grantId: 'selected-grant', executionMode: 'isolated' }, ['read']);
        const grant = createDefaultExecutionGrant({ id: 'selected-grant', revision: 1,
            taskId: 'selected-task', acceptedAt: new Date().toISOString(), toolSelection: selection });
        const events: any[] = [];
        const host: any = { async start() {}, async runWork(_prompt: string,
            onTool: (call: any) => Promise<any>) {
            await assert.rejects(brokerCall(onTool, { id: 2, name: 'inspect_repository',
                arguments: { operation: 'search', query: 'forged' } }), /denied/);
            await assert.rejects(brokerCall(onTool, { id: 1, name: 'write', arguments: {
                path: 'forged.txt', content: 'forged' }, contract: { revision: 4,
                piVersion: '1.4.0', schemaHash: 'e98a2484f667cf7c22d76ca103bf2022bf9113dc63fe38b899e71c328cb1e833' } }), /denied/);
            return { modelId: 'model', text: 'No change.' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind(_model: any, _host: any, _cwd: any, options: any) {
            assert.deepEqual(options.workToolNames, ['read']);
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => []);
        const run = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            executionMode: 'isolated',
            grant, taskId: 'selected-task', connectionId: 'local', registrationId: 'local',
            modelId: 'model', prompt: 'Inspect only.', onEvent(event: unknown) { events.push(event); } });
        await assert.rejects(run.result, /denied/);
        await assert.rejects(readFile(join(workspace.root, 'forged.txt')), { code: 'ENOENT' });
        assert.ok(events.some(event => event.kind === 'work-observation' && event.toolName === 'write' &&
            event.phase === 'denied' && event.brokerInvoked === false));
        assert.equal(events.some(event => event.kind === 'work-observation' &&
            event.toolName === 'inspect_repository' && event.brokerInvoked === true), false);
    } finally { await workspace?.dispose(); await rm(parent, { recursive: true, force: true }); }
});

test('Pi Work rejects a revoked callback and ignores late Pi events after cancellation', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-pi-work-cancel-'));
    const project = join(parent, 'project');
    let workspace: ExecutionWorkspace | undefined;
    let callTool: ((call: any) => Promise<any>) | undefined;
    let toolReady!: () => void;
    const ready = new Promise<void>(resolve => { toolReady = resolve; });
    let stream: ((event: any) => void) | undefined;
    let rejectTurn: ((error: Error) => void) | undefined;
    let revoked = false;
    const host: any = { async start() {}, runWork(_prompt: string, tool: typeof callTool, event: typeof stream) {
        callTool = tool; stream = event; toolReady();
        return new Promise((_resolve, reject) => { rejectTurn = reject; });
    }, dispose() { rejectTurn?.(new Error('Pi session cancelled')); } };
    const factory: any = { create() { return host; }, release() { host.dispose(); } };
    try {
        await execute('git', ['clone', '--no-local', '--quiet', '--', resolve('.'), project]);
        workspace = await ExecutionWorkspace.create(project);
        await writeFile(join(workspace.root, 'AGENTS.md'), 'Use the approved Work tools and keep changes in the candidate.\n');
        const grant = selectedGrant(project, 'grant-cancel', 'task-cancel', 'fixture-model');
        const events: any[] = [];
        const adapter = new PiWorkExecutionAdapter({ async bind() { return { endpoint: 'http://127.0.0.1:9/v1' }; },
            async assertWorkSelection() {} } as any, factory, () => {
            if (revoked) throw new Error('Run revoked');
            return workspace!;
        }, () => []);
        const handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'task-cancel', connectionId: 'local', registrationId: 'local',
            modelId: 'fixture-model', prompt: 'Read README', onEvent: event => events.push(event) });
        let setupTimer: ReturnType<typeof setTimeout> | undefined;
        try {
            await Promise.race([ready, handle.result.then(() => { throw new Error('Pi Work ended before tool setup'); }),
                new Promise<never>((_, reject) => { setupTimer = setTimeout(() =>
                    reject(new Error('Pi Work tool setup timed out')), 30_000); })]);
        } finally { if (setupTimer) clearTimeout(setupTimer); }
        assert.ok(callTool);
        revoked = true;
        await assert.rejects(brokerCall(callTool!, { id: 1, name: 'read', arguments: { path: 'README.md' } }),
            /denied/);
        assert.ok(events.some(event => event.kind === 'authority-denied' &&
            event.summary === 'Pi Work tool denied at workspace-check'));
        assert.ok(events.some(event => event.kind === 'provider-event' &&
            event.summary === 'Pi Work tool stopped at workspace-check'));
        await handle.cancel();
        const count = events.length;
        stream!({ type: 'work', sequence: 1, kind: 'agent_start' });
        await assert.rejects(brokerCall(callTool!, { id: 2, name: 'read', arguments: { path: 'README.md' } }),
            /stopped/);
        assert.equal(events.filter(event => event.kind === 'work-observation' && event.toolId === 'pi-2' &&
            ['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(event.phase)).length, 1);
        assert.equal(events.filter(event => event.kind === 'provider-event' && event.summary === 'Pi session started').length, 0);
        assert.equal(events.length, count + 2);
        adapter.dispose();
    } finally {
        await workspace?.dispose();
        await rm(parent, { recursive: true, force: true });
    }
});

test('Pi Direct Work reports a protected developer edit as source drift before any broker effect', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-pi-protected-drift-'));
    const project = join(parent, 'project');
    const previousConfig = process.env.XDG_CONFIG_HOME;
    process.env.XDG_CONFIG_HOME = join(parent, 'config');
    let workspace: ExecutionWorkspace | undefined;
    try {
        await mkdir(project);
        await writeFile(join(project, 'acceptance.test.js'), 'original\n');
        await writeFile(join(project, 'implementation.js'), 'unchanged\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', '.'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        const head = (await execute('git', ['rev-parse', 'HEAD'], { cwd: project })).stdout.trim();
        const locks = new ChangeLockAuthority();
        await locks.setExplicit(project, 'acceptance.test.js', true, 0);
        const lockPolicy = await locks.withStartingPolicy(project, async policy => policy);
        workspace = await ExecutionWorkspace.create(project);
        const grant = selectedGrant(project, 'drift-grant', 'drift-task', 'model', ['ls', 'write'], 'direct');
        const journal = await DirectWorkJournal.create(project, head, 'drift-task', 'drift-run', grant);
        workspace.bindDirectBasis(journal);
        const request: any = { projectRoot: project, executionRoot: workspace.root, grant,
            taskId: 'drift-task', runId: 'drift-run', executionMode: 'direct', lockPolicy,
            connectionId: 'local', modelId: 'model' };
        await writeFile(join(project, 'implementation.js'), 'ordinary owner edit\n');
        await assert.rejects(localWorkspaceBroker(request, workspace).assertActive(),
            /Concurrent or dirty owner source changes/);
        await writeFile(join(project, 'implementation.js'), 'unchanged\n');
        const events: any[] = [];
        const host: any = { async start() {}, async runWork(_prompt: string,
            onTool: (call: any) => Promise<any>) {
            await writeFile(join(project, 'acceptance.test.js'), 'developer edit\n');
            await assert.rejects(brokerCall(onTool, { id: 1, name: 'ls', arguments: { path: '.' } }),
                /denied: SOURCE_DRIFT/);
            return { modelId: 'model', text: 'Stopped.' };
        }, dispose() {} };
        const adapter = new PiWorkExecutionAdapter({ async bind() { return { endpoint: 'http://127.0.0.1:9/v1' }; },
            async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => [], undefined,
        () => ({ journal, unsaved: async () => false, refresh: async () => true }));
        const handle = await adapter.start({ ...request, registrationId: 'local', prompt: 'Inspect.',
            onEvent: event => events.push(event) });
        await assert.rejects(handle.result, /denied/);
        assert.ok(events.some(event => event.kind === 'work-observation' && event.toolId === 'pi-1' &&
            event.phase === 'denied' && event.code === 'SOURCE_DRIFT' &&
            event.brokerInvoked === false && event.effectExecuted === false));
        assert.deepEqual(journal.changes, []);
        assert.equal(await readFile(join(project, 'implementation.js'), 'utf8'), 'unchanged\n');
        adapter.dispose();
    } finally {
        if (previousConfig === undefined) delete process.env.XDG_CONFIG_HOME;
        else process.env.XDG_CONFIG_HOME = previousConfig;
        await workspace?.dispose();
        await rm(parent, { recursive: true, force: true });
    }
});

test('Pi Work returns broker denials to the model and permits a corrected tool call', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-pi-work-source-hash-'));
    const project = join(parent, 'project');
    let workspace: ExecutionWorkspace | undefined;
    const events: any[] = [];
    let reply: any;
    let listDenied: any;
    let listRetry: any;
    let parseReply: any;
    const host: any = { async start() {}, async runWork(_prompt: string, tool: (call: any) => Promise<any>) {
        reply = await brokerCall(tool, { id: 1, name: 'read', arguments: {
            path: 'missing-source.txt' } });
        listDenied = await brokerCall(tool, { id: 2, name: 'ls', arguments: {
            path: 'missing-directory', limit: 100 } });
        listRetry = await brokerCall(tool, { id: 3, name: 'ls', arguments: {
            path: '.', limit: 100 } });
        parseReply = await brokerCall(tool, { id: 4, name: 'read', arguments: {},
            argumentError: true, piCallIdHash: 'a'.repeat(64) });
        return { modelId: 'fixture-model', text: 'No file content read' };
    }, dispose() {} };
    const factory: any = { create() { return host; }, release() {} };
    try {
        await execute('git', ['clone', '--no-local', '--quiet', '--', resolve('.'), project]);
        workspace = await ExecutionWorkspace.create(project);
        await writeFile(join(workspace.root, 'AGENTS.md'), 'Use the authorized candidate tools.\n');
        await writeFile(join(workspace.root, 'safe-source.txt'), 'safe source\n');
        const grant = selectedGrant(project, 'grant-source-hash', 'task-source-hash', 'fixture-model');
        const adapter = new PiWorkExecutionAdapter({ async bind() { return { endpoint: 'http://127.0.0.1:9/v1' }; },
            async assertWorkSelection() {} } as any, factory, () => workspace!, () => []);
        const handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'task-source-hash', connectionId: 'local', registrationId: 'local',
            modelId: 'fixture-model', prompt: 'Read README', onEvent: event => events.push(event) });
        await handle.result;
        assert.equal(reply.status, 'failed');
        assert.match(reply.output, /^MISSING_FILE:/);
        assert.equal(listDenied.status, 'failed');
        assert.match(listDenied.output, /^MISSING_DIRECTORY:/);
        assert.equal(listRetry.status, 'completed');
        assert.match(parseReply.output, /^INVALID_ARGUMENTS:/);
        const call = events.filter(event => event.kind === 'work-observation' && event.toolId === 'pi-4');
        assert.equal(call.filter(event => ['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(event.phase)).length, 1);
        assert.match(call[0].detail, /"piCallIdHash":"a{64}"/);
        for (let id = 1; id <= 4; id++) assert.equal(events.filter(event =>
            event.kind === 'work-observation' && event.toolId === `pi-${id}` &&
            ['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(event.phase)).length, 1);
        assert.equal(events.some(event => event.kind === 'authority-denied'), false);
        assert.ok(events.some(event => event.kind === 'work-observation' && event.toolName === 'read' &&
            event.phase === 'recoverable' && event.code === 'MISSING_FILE' &&
            event.brokerInvoked === true && event.effectExecuted === false));
    } finally {
        await workspace?.dispose();
        await rm(parent, { recursive: true, force: true });
    }
});

test('Pi Work native read ranges return candidate content and retain emitted reasoning', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-pi-work-recovery-'));
    const project = join(parent, 'project');
    let workspace: ExecutionWorkspace | undefined;
    const observed: any[] = [];
    const host: any = { async start() {}, async runWork(_prompt: string, tool: (call: any) => Promise<any>, stream: (event: any) => void) {
        stream({ type: 'work', sequence: 1, kind: 'reasoning', text: 'Check the candidate range. password=' });
        stream({ type: 'work', sequence: 2, kind: 'reasoning', text: 'hiddenvalue ' });
        const first = await brokerCall(tool, { id: 1, name: 'read', arguments: { path: 'CANDIDATE.txt', offset: 1, limit: 5 } });
        observed.push(first);
        observed.push(await brokerCall(tool, { id: 2, name: 'read', arguments: {
            path: 'CANDIDATE.txt', offset: 2, limit: 3 } }));
        const later = await brokerCall(tool, { id: 3, name: 'read', arguments: {
            path: 'CANDIDATE.txt', offset: 501, limit: 2 } });
        observed.push(later);
        observed.push(await brokerCall(tool, { id: 4, name: 'read', arguments: {
            path: 'CANDIDATE.txt', offset: 1000 } }));
        observed.push(await brokerCall(tool, { id: 5, name: 'read', arguments: {
            path: 'CANDIDATE.txt', offset: 1100, limit: 999 } }));
        stream({ type: 'work', sequence: 3, kind: 'reasoning_omitted' });
        return { modelId: 'fixture-model', text: 'Candidate read complete' };
    }, dispose() {} };
    const factory: any = { create() { return host; }, release() {} };
    try {
        await execute('git', ['clone', '--no-local', '--quiet', '--', resolve('.'), project]);
        workspace = await ExecutionWorkspace.create(project);
        await writeFile(join(workspace.root, 'AGENTS.md'), 'Use the approved Work tools and keep changes in the candidate.\n');
        await writeFile(join(workspace.root, 'CANDIDATE.txt'),
            `${'safe candidate line\n'.repeat(999)}debug candidate line\n${'safe candidate line\n'.repeat(1000)}TAIL-9247\n`);
        const original = await readFile(join(workspace.root, 'CANDIDATE.txt'));
        const grant = selectedGrant(project, 'grant-recovery', 'task-recovery', 'fixture-model');
        const events: any[] = [];
        const adapter = new PiWorkExecutionAdapter({ async bind() { return { endpoint: 'http://127.0.0.1:9/v1' }; },
            async assertWorkSelection() {} } as any, factory, () => workspace!, () => []);
        const handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'task-recovery', connectionId: 'local', registrationId: 'local',
            modelId: 'fixture-model', prompt: 'Read candidate', onEvent: event => events.push(event) });
        await handle.result;
        assert.equal(observed[0].status, 'completed');
        assert.match(observed[0].output, /safe candidate line/);
        assert.equal(observed[1].status, 'completed');
        assert.equal(observed[2].status, 'completed');
        assert.match(observed[2].output, /safe candidate line/);
        const bounded = JSON.parse(observed[3].output);
        assert.equal(observed[3].status, 'completed');
        assert.deepEqual([bounded.lineOffset, bounded.effectiveLimit, bounded.linesReturned,
            bounded.nextLine, bounded.truncated], [1000, 50, 50, 1050, true]);
        assert.match(bounded.text, /debug candidate line/);
        const capped = JSON.parse(observed[4].output);
        assert.deepEqual([capped.effectiveLimit, capped.linesReturned, capped.nextLine], [200, 200, 1300]);
        assert.ok(events.some(event => event.kind === 'reasoning'));
        assert.match(JSON.stringify(events.filter(event => event.kind === 'reasoning')), /hiddenvalue|password=/);
        assert.ok(events.some(event => event.kind === 'work-observation' && event.toolId === 'pi-1' &&
            event.phase === 'completed' && event.brokerInvoked === true));
        assert.ok(events.some(event => event.kind === 'work-observation' && event.toolId === 'pi-2' &&
            event.phase === 'completed' && event.brokerInvoked === true));
        assert.ok(events.some(event => event.kind === 'work-observation' && event.toolId === 'pi-3' &&
            event.phase === 'completed'));
        assert.ok(events.some(event => event.kind === 'observation-gap'));
        assert.equal(events.some(event => event.kind === 'authority-denied'), false);
        assert.deepEqual(await readFile(join(workspace.root, 'CANDIDATE.txt')), original);
        adapter.dispose();
    } finally { await workspace?.dispose(); await rm(parent, { recursive: true, force: true }); }
});

test('Pi Work read continuation rejects a changed source', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-pi-read-source-'));
    let workspace: ExecutionWorkspace | undefined;
    try {
        await writeFile(join(project, 'source.md'), 'basis\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['-C', project, 'add', 'source.md']);
        await execute('git', ['-C', project, '-c', 'user.name=Fixture',
            '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'basis']);
        workspace = await ExecutionWorkspace.create(project);
        await writeFile(join(workspace.root, 'source.md'), 'one\ntwo\nthree\n');
        const grant = selectedGrant(project, 'read-source-grant', 'read-source-task', 'model', ['read']);
        const request = { projectRoot: project, executionRoot: workspace.root, grant,
            taskId: 'read-source-task', connectionId: 'local', registrationId: 'local',
            modelId: 'model', prompt: '', onEvent() {} };
        const first = await brokerPiFileOperation(request, workspace, undefined,
            { id: 'first', kind: 'read', path: 'source.md', limit: 1 }, new AbortController().signal);
        assert.equal(first.status, 'completed');
        assert.equal(JSON.parse(first.output).nextLine, 2);
        await writeFile(join(workspace.root, 'source.md'), 'one\nchanged debug\nthree\n');
        const stale = await brokerPiFileOperation(request, workspace, undefined,
            { id: 'later', kind: 'read', path: 'source.md', offset: 2 }, new AbortController().signal);
        assert.equal(stale.status, 'failed');
        assert.match(stale.output, /^STALE_SOURCE:/);
        const fresh = await brokerPiFileOperation(request, workspace, undefined,
            { id: 'fresh', kind: 'read', path: 'source.md' }, new AbortController().signal);
        assert.equal(fresh.status, 'completed');
        assert.match(JSON.parse(fresh.output).text, /changed debug/);
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('Pi file results report current change locks without hiding allowed reads', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-pi-change-lock-'));
    const project = join(parent, 'project');
    let workspace: ExecutionWorkspace | undefined;
    try {
        await mkdir(project);
        await writeFile(join(project, 'source.md'), 'basis\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['-C', project, 'add', 'source.md']);
        await execute('git', ['-C', project, '-c', 'user.name=Fixture',
            '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'basis']);
        workspace = await ExecutionWorkspace.create(project);
        const locks = new ChangeLockAuthority(join(parent, 'locks'));
        const grant = selectedGrant(project, 'lock-grant', 'lock-task', 'model', ['read', 'write', 'edit']);
        const request = { projectRoot: project, executionRoot: workspace.root, grant,
            taskId: 'lock-task', connectionId: 'local', registrationId: 'local',
            modelId: 'model', prompt: '', onEvent() {} };
        await locks.setExplicit(project, 'source.md', true, 0);
        const call = (input: any) => brokerPiFileOperation(request, workspace!, undefined,
            input, new AbortController().signal, locks);
        assert.equal((await call({ id: 'read-1', kind: 'read', path: 'source.md' })).status, 'completed');
        const denied = await call({ id: 'write-1', kind: 'write', path: 'source.md', content: 'bad' });
        assert.equal(denied.status, 'denied');
        assert.equal(denied.output, 'CHANGE_LOCKED: source.md');
        assert.equal(await readFile(join(workspace.root, 'source.md'), 'utf8'), 'basis\n');
    } finally { await workspace?.dispose(); await rm(parent, { recursive: true, force: true }); }
});

test('Pi Work native list handles missing and file targets before a directory retry', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-pi-list-recovery-'));
    const project = join(parent, 'project');
    let workspace: ExecutionWorkspace | undefined;
    const replies: any[] = [];
    const host: any = { async start() {}, async runWork(_prompt: string, tool: (call: any) => Promise<any>) {
        replies.push(await brokerCall(tool, { id: 1, name: 'ls', arguments: { path: 'missing-directory', limit: 20 } }));
        replies.push(await brokerCall(tool, { id: 2, name: 'ls', arguments: { path: 'README.md', limit: 20 } }));
        replies.push(await brokerCall(tool, { id: 3, name: 'ls', arguments: { path: '.', limit: 20 } }));
        return { modelId: 'fixture-model', text: 'Directory listed' };
    }, dispose() {} };
    try {
        await execute('git', ['clone', '--no-local', '--quiet', '--', resolve('.'), project]);
        workspace = await ExecutionWorkspace.create(project);
        await writeFile(join(workspace.root, 'AGENTS.md'), 'Use the approved candidate tools.\n');
        const grant = selectedGrant(project, 'grant-list-recovery', 'task-list-recovery', 'fixture-model');
        const events: any[] = [];
        const adapter = new PiWorkExecutionAdapter({ async bind(_model: any, _host: any, _cwd: any, options: any) {
            assert.ok(options.workToolNames.includes('ls'));
            return { endpoint: 'http://127.0.0.1:9/v1' };
        }, async assertWorkSelection() {} } as any,
        { create: () => host, release() {} } as any, () => workspace!, () => []);
        const handle = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'task-list-recovery', connectionId: 'local', registrationId: 'local',
            modelId: 'fixture-model', prompt: 'List the candidate.', onEvent: event => events.push(event) });
        await handle.result;
        assert.deepEqual(replies.map(reply => reply.status), ['failed', 'failed', 'completed']);
        assert.match(replies[0].output, /^MISSING_DIRECTORY:/);
        assert.match(replies[2].output, /README\.md/);
        assert.ok(events.some(event => event.kind === 'work-observation' &&
            event.toolName === 'ls' && event.phase === 'completed' && event.brokerInvoked === true));
        assert.equal(events.some(event => event.kind === 'authority-denied'), false);
    } finally { await workspace?.dispose(); await rm(parent, { recursive: true, force: true }); }
});
