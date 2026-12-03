import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { compileWorkStep } from '../../packages/agent-core/lib/work-step-draft.js';
import { createDefaultExecutionGrant, parseExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { AgentExecutionRuntime } from '../../packages/theia-extension/lib/node/agent-execution-runtime.js';
import { AgentRuntimeBackend } from '../../packages/theia-extension/lib/node/agent-runtime-backend.js';
import { PiWorkExecutionAdapter } from '../../packages/theia-extension/lib/node/pi-work-execution.js';
import { PiRuntimeFactory } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';

const execute = promisify(execFile);
const tick = () => new Promise(resolve => setTimeout(resolve, 10));

test('real Work service presents Coral as history and Violet as the linked, ceiling-bound request',
    { timeout: 40_000 }, async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-work-session-runtime-'));
    const store = new AgentStore();
    const seen: any[] = [];
    let repairToolIssued = false;
    let releaseFirst!: () => void;
    const firstResponseHeld = new Promise<void>(resolve => { releaseFirst = resolve; });
    const provider = createServer(async (request, response) => {
        let body = '';
        for await (const part of request) body += part;
        seen.push(JSON.parse(body));
        if (seen.length === 1) await firstResponseHeld;
        const base = { id: `reply-${seen.length}`, object: 'chat.completion.chunk', created: 1,
            model: 'offline-work' };
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        const repair = body.includes('Create MISSING.md for the approved final check.') && !repairToolIssued;
        if (repair) repairToolIssued = true;
        response.write(`data: ${JSON.stringify({ ...base, choices: [{ index: 0,
            delta: repair ? { role: 'assistant', tool_calls: [{ index: 0, id: 'repair-write',
                type: 'function', function: { name: 'write',
                    arguments: '{"path":"MISSING.md","content":"repaired\\n"}' } }] } :
                { role: 'assistant', content: `Answer ${seen.length}.` },
            finish_reason: repair ? 'tool_calls' : 'stop' }] })}\n\n`);
        response.end('data: [DONE]\n\n');
    });
    provider.listen(0, '127.0.0.1');
    await once(provider, 'listening');
    const endpoint = `http://127.0.0.1:${(provider.address() as any).port}/v1`;
    const model = { id: 'offline-work', name: 'Offline Work', provider: 'dope-local',
        api: 'openai-completions', baseUrl: endpoint, reasoning: false, input: ['text'],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 4096, maxTokens: 512 };
    const connection = { version: 1, id: 'local', alias: 'Local', lifecycle: 'enabled',
        config: { type: 'local', runtime: 'lm-studio', endpoint } };
    const inventory: any = { registry: { version: 1, revision: 1, connections: [connection], models: [{
        connectionId: 'local', providerModelKey: model.id, enabled: true, state: 'ready', locality: 'local',
        capabilities: { agentExecution: { source: 'adapter-known', value: true } } }] },
        observations: [{ connectionId: 'local', health: 'ready' }],
        loadedLocalModels: [{ connectionId: 'local', providerModelKey: model.id, contextWindowTokens: 4096 }] };
    const factory = new PiRuntimeFactory();
    let runtime!: AgentExecutionRuntime;
    const bridge: any = { async bind(_selection: unknown, host: any, cwd: string, options: any) {
        await host.openWorkSession(model, cwd, undefined, undefined, [], options.workToolNames);
        return { endpoint, registryRevision: 1 };
    }, async assertWorkSelection() {} };
    const adapter = new PiWorkExecutionAdapter(bridge, factory,
        request => runtime.localWorkspace(request), request => runtime.localCommands(request));
    runtime = new AgentExecutionRuntime(store, { async resolve() { throw new Error('Exact model required'); } } as any,
        { async inventory() { return inventory; } } as any, new Map([['local', adapter]]));
    let backend = new AgentRuntimeBackend(store, { notifyAgentStateChanged() {} }, runtime,
        undefined, undefined, undefined, undefined, undefined,
        { async inventory() { return inventory; } } as any);
    try {
        await writeFile(join(root, 'README.md'), 'baseline\n');
        await execute('git', ['init', '-q', root]);
        await execute('git', ['-C', root, 'add', 'README.md']);
        await execute('git', ['-C', root, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'fixture']);
        const head = (await execute('git', ['-C', root, 'rev-parse', 'HEAD'])).stdout.trim();
        const uri = pathToFileURL(root).href;
        const handle = (await backend.attach(uri)).projectHandle;
        const task = (id: string, objective: string, createdAt: string,
            instructions = 'Answer concisely.') => ({ version: 1, id, createdAt,
            objective, instructions, projectRoot: '.',
            modelPolicy: { kind: 'exact', connectionId: 'local', modelId: model.id }, controls: {},
            authority: { profile: 'phase-8b-project' }, origin: { kind: 'direct' },
            reviewPolicy: { kind: 'required' }, completion: { validation: [
                { kind: 'test', label: 'candidate baseline', command: 'test -f README.md' }],
                requireValidationPass: true } });
        const grant = (id: string, taskId: string, tools: any[] = []) =>
            createDefaultExecutionGrant({ id, revision: 0, taskId, acceptedAt: new Date().toISOString(),
                toolSelection: makeWorkToolSelection({ projectUri: uri, taskId, grantRevision: 0,
                    grantId: id, executionMode: 'isolated', connectionId: 'local', modelId: model.id }, tools) });
        const prepared = async (base: any, texts: string[], currentHandle: string) => {
            const steps = texts.map((text, index) => ({ title: `Step ${index + 1}`, task: text,
                context: '', rules: '', completion: 'Report completion.', provenance: ['accepted task'] }));
            const draftId = `draft-${base.id}`;
            const source = await backend.previewWorktree(currentHandle);
            await store.createWorkStepDraft(root, { id: draftId, revision: 0, status: 'draft',
                projectKey: createHash('sha256').update(JSON.stringify([root, ''])).digest('hex'),
                createdAt: new Date().toISOString(), objective: base.objective, taskText: base.instructions,
                taskHash: createHash('sha256').update(JSON.stringify([base.objective, base.instructions])).digest('hex'),
                sourceFingerprint: source.fingerprint, sourceKind: source.sourceKind,
                connectionId: 'local', modelId: model.id, request: 'Mock drafting request',
                response: JSON.stringify({ steps }), sources: [],
                usage: { measurement: 'unavailable' }, durationMs: 1, steps });
            await store.reviewWorkStepDraft(root, draftId, 0, 'accepted', steps);
            return { ...base, stepDraftId: draftId, reviewedSteps: steps.map(compileWorkStep) };
        };
        const coralObjective = 'Set the fixture headline to Coral.';
        await backend.createTask(handle, task('task-one', coralObjective,
            new Date(Date.now() - 2000).toISOString(), 'Change only src/main.ts to Coral.') as any);
        const firstGrant = grant('grant-one', 'task-one', ['read']);
        const first = await backend.startWorkSession(handle, uri, 'task-one', firstGrant, false);
        for (let n = 0; n < 300 && !seen.length; n++) await tick();
        const firstPrompt = JSON.stringify(seen[0]);
        assert.match(firstPrompt, /Set the fixture headline to Coral\.\\n\\nChange only src\/main\.ts to Coral\./);
        assert.doesNotMatch(firstPrompt, /DOPE SAVED WORK CONTEXT|CURRENT APPROVED DEVELOPER REQUEST FOR THIS SEGMENT/);
        await Promise.all([
            backend.submitWorkMessage(handle, first.id, 'message-one', 'First follow-up.'),
            backend.submitWorkMessage(handle, first.id, 'message-one', 'First follow-up.')
        ]);
        await backend.submitWorkMessage(handle, first.id, 'message-two', 'Second follow-up.');
        await assert.rejects(backend.submitWorkMessage(handle, first.id, 'message-one', 'Changed text.'),
            /ID already used/);
        releaseFirst();
        for (let n = 0; n < 300; n++) {
            const state = await backend.readWorkSession(handle, first.id);
            if (state?.status === 'completed' && state.messages.every(message => message.status === 'delivered')) break;
            await tick();
        }
        const delivered = (await backend.readWorkSession(handle, first.id))!;
        assert.equal(delivered.status, 'completed');
        assert.equal(delivered.segments[0].executionMode, 'isolated');
        assert.equal(delivered.candidateSnapshot?.runId, first.id);
        assert.deepEqual(await new AgentStore().readWorkCandidateSnapshot(root, first.id,
            delivered.candidateSnapshot!.id), delivered.candidateSnapshot);
        assert.deepEqual(delivered.messages.map(message => [message.id, message.status]),
            [['message-one', 'delivered'], ['message-two', 'delivered']]);
        assert.equal(seen.length, 3, 'retry did not duplicate a model turn');
        const held = await runtime.waitForRun(root, first.id);
        assert.equal(held.status, 'blocked');
        const ruleEvents = (await store.readEvents(root, first.id, 0, 100)).events
            .map(event => event.summary).filter(summary => summary.startsWith('Pi Work rule card '));
        assert.ok(ruleEvents.some(summary => /^Pi Work rule card SHA-256 [a-f0-9]{64}$/u.test(summary)));
        assert.ok(ruleEvents.some(summary => /^Pi Work rule card source task:[a-f0-9]{64}$/u.test(summary)));
        assert.ok(ruleEvents.some(summary => /^Pi Work rule card source validation:[a-f0-9]{64}$/u.test(summary)));
        const cardHeader = 'DOPE WORK RULE REMINDER';
        const cardCounts = seen.map(payload => payload.messages.filter((message: any) => message.role === 'user' &&
            message.content?.some?.((part: any) => part.text?.startsWith(cardHeader))).length);
        assert.deepEqual(cardCounts, [1, 1, 1]);
        assert.equal(held.candidateReview?.state, 'ready');
        assert.equal(held.validationResults[0]?.status, 'passed');
        assert.equal(held.validationResults[0]?.candidateFingerprint, held.candidateFingerprint);
        await backend.createTask(handle, task('task-before-review', coralObjective,
            new Date().toISOString(), 'Do not bypass the pending candidate.') as any);
        await assert.rejects(backend.continueWorkSession(handle, uri, first.id, first.id,
            'task-before-review', grant('grant-before-review', 'task-before-review'), false,
            head, false), /reconciliation|reviewed predecessor/);
        await assert.rejects(backend.submitWorkMessage(handle, first.id, 'late-message', 'Change during review.'),
            /cannot accept messages/);
        const decided = await backend.decideCandidate(handle, first.id, 0,
            held.candidateReview!.candidateFingerprint, 'reject');
        assert.equal(decided.status, 'cancelled');
        await backend.createTask(handle, task('task-two', coralObjective,
            new Date().toISOString(), 'Change only src/main.ts to Violet.') as any);
        const secondGrant = grant('grant-two', 'task-two', []);
        await assert.rejects(backend.continueWorkSession(handle, uri, first.id, first.id,
            'task-two', secondGrant, false, 'f'.repeat(40), false), /source HEAD changed/);
        const expandedBase = grant('grant-expanded', 'task-two', ['read', 'edit']);
        const expandedGrant = parseExecutionGrant({ ...expandedBase, permissions: {
            ...expandedBase.permissions, 'workspace-write': false } });
        const second = await backend.continueWorkSession(handle, uri, first.id, first.id,
            'task-two', expandedGrant, false, head, false);
        assert.notEqual(second.id, first.id);
        const linked = await backend.readWorkSession(handle, first.id);
        assert.equal(linked?.id, first.id);
        assert.deepEqual(linked?.segments.map(segment => segment.runId), [first.id, second.id]);
        assert.deepEqual(linked?.segments.map(segment => segment.executionMode), ['isolated', 'isolated']);
        assert.equal(linked?.toolSelectionHash, delivered.toolSelectionHash);
        assert.equal(second.provenance?.modelId, first.provenance?.modelId);
        assert.deepEqual(linked?.segments[1].permissions, expandedGrant.permissions);
        assert.deepEqual(second.toolSelection?.tools.map(tool => tool.id), ['read', 'edit']);
        for (let n = 0; n < 300 && (await backend.readWorkSession(handle, first.id))?.status !== 'completed'; n++)
            await tick();
        assert.equal((await backend.readWorkSession(handle, first.id))?.status, 'completed');
        assert.equal(seen.length, 4);
        const followUpRequest = JSON.stringify(seen[3]);
        assert.match(followUpRequest, /Historical objective for run .*Set the fixture headline to Coral/);
        assert.match(followUpRequest, /Historical task instructions for run /);
        assert.match(followUpRequest, /newer developer request can supersede earlier task content/i);
        assert.match(followUpRequest, /subject to its exact grant, selected tools, project and source basis, mode, and broker checks/);
        assert.ok(followUpRequest.indexOf('DOPE SAVED WORK CONTEXT') <
            followUpRequest.lastIndexOf('CURRENT APPROVED DEVELOPER REQUEST FOR THIS SEGMENT'));
        const currentRequest = followUpRequest.slice(followUpRequest.lastIndexOf(
            'CURRENT APPROVED DEVELOPER REQUEST FOR THIS SEGMENT'),
        followUpRequest.indexOf('DOPE WORK RULE REMINDER', followUpRequest.lastIndexOf(
            'CURRENT APPROVED DEVELOPER REQUEST FOR THIS SEGMENT')));
        assert.match(currentRequest, /Change only src\/main\.ts to Violet/);
        assert.doesNotMatch(currentRequest, /Coral|Historical|First follow-up|Second follow-up/);
        assert.match(followUpRequest, /Historical delivered Work message .*First follow-up/);
        assert.match(followUpRequest, /do not perform or replay them/i);
        assert.equal((await backend.readTask(handle, 'task-two'))?.objective, coralObjective);
        assert.equal((await backend.readRun(handle, second.id))?.taskContract?.objective, coralObjective);
        const secondHeld = await runtime.waitForRun(root, second.id);
        assert.equal(secondHeld.status, 'blocked');
        assert.equal(secondHeld.validationResults[0]?.status, 'passed');
        await backend.decideCandidate(handle, second.id, 0,
            secondHeld.candidateReview!.candidateFingerprint, 'reject');

        // Model a process lost after a third segment reached the delivery boundary.
        // A fresh backend must hold that message and require explicit source reset.
        await store.createTask(root, task('task-three', 'Abandoned turn', new Date().toISOString()) as any);
        const thirdGrant = grant('grant-three', 'task-three', []);
        const thirdAt = new Date().toISOString();
        const pending: any = { version: 1, id: 'abandoned-run', taskId: 'task-three',
            status: 'pending', grantId: thirdGrant.id, grantRevision: thirdGrant.revision,
            executionMode: 'isolated',
            toolSelection: thirdGrant.toolSelection, requestedPolicy: { kind: 'exact', connectionId: 'local',
                modelId: model.id }, projectRoot: '.', createdAt: thirdAt, basis: { head, clean: true },
            changedFiles: [], validationResults: [] };
        await store.createRun(root, pending);
        await store.updateRun(root, pending, { ...pending, status: 'running', startedAt: thirdAt,
            provenance: second.provenance });
        const completedSession = (await store.readWorkSession(root, first.id))!;
        const queuedAt = new Date().toISOString();
        const recovering = await store.updateWorkSession(root, completedSession, { ...completedSession,
            status: 'running', revision: completedSession.revision + 1,
            segments: [...completedSession.segments, { runId: pending.id, taskId: pending.taskId,
                grantId: pending.grantId, grantRevision: pending.grantRevision, basisHead: head, startedAt: thirdAt,
                executionMode: 'isolated',
                connectionId: 'local', modelId: model.id, prompt: 'Answer concisely.',
                permissions: thirdGrant.permissions,
                toolSelectionHash: createHash('sha256').update(JSON.stringify(thirdGrant.toolSelection)).digest('hex'),
                sandboxHash: createHash('sha256').update(JSON.stringify({ adapter: 'pi-local-work',
                    sandbox: 'local-tool-sandbox', executionMode: 'isolated' })).digest('hex') }],
            messages: [...completedSession.messages, { id: 'uncertain-message', text: 'Do not replay me',
                queuedAt, status: 'queued' }] });
        await store.updateWorkSession(root, recovering, { ...recovering, revision: recovering.revision + 1,
            messages: [...recovering.messages.map(message => message.id === 'uncertain-message' ?
                { ...message, status: 'delivering' as const, deliveryStartedAt: new Date().toISOString() } : message),
                { id: 'safe-pending', text: 'Deliver after verified recovery',
                    queuedAt: new Date().toISOString(), status: 'queued' as const }] });
        const restartedStore = new AgentStore();
        runtime = new AgentExecutionRuntime(restartedStore,
            { async resolve() { throw new Error('Exact model required'); } } as any,
            { async inventory() { return inventory; } } as any, new Map([['local', adapter]]));
        backend = new AgentRuntimeBackend(restartedStore, { notifyAgentStateChanged() {} }, runtime,
            undefined, undefined, undefined, undefined, undefined,
            { async inventory() { return inventory; } } as any);
        const restartedHandle = (await backend.attach(uri)).projectHandle;
        assert.equal((await backend.readWorkSession(restartedHandle, first.id))?.status, 'recovery-required');
        assert.equal((await backend.readWorkSession(restartedHandle, first.id))?.candidateSnapshot?.runId, second.id);
        assert.equal((await backend.readRun(restartedHandle, pending.id))?.status, 'interrupted');
        assert.deepEqual((await backend.readWorkSession(restartedHandle, first.id))?.messages.slice(-2)
            .map(message => message.status), ['delivering', 'queued']);
        await backend.createTask(restartedHandle, task('task-four', coralObjective,
            new Date().toISOString(), 'Resume the first Work task after verified recovery.') as any);
        const fourthGrant = grant('grant-four', 'task-four', []);
        await assert.rejects(backend.continueWorkSession(restartedHandle, uri, first.id, pending.id,
            'task-four', fourthGrant, false, head, false), /explicit recovery decision/);
        const fourth = await backend.continueWorkSession(restartedHandle, uri, first.id, pending.id,
            'task-four', fourthGrant, false, head, true);
        assert.equal((await backend.readWorkSession(restartedHandle, first.id))?.messages.at(-2)?.status,
            'abandoned');
        for (let n = 0; n < 600 && (await backend.readWorkSession(restartedHandle, first.id))?.status !== 'completed'; n++)
            await tick();
        assert.equal((await backend.readWorkSession(restartedHandle, first.id))?.status, 'completed',
            JSON.stringify({ run: await backend.readRun(restartedHandle, fourth.id), seen: seen.length,
                events: await backend.readEvents(restartedHandle, fourth.id, 0, 100) }));
        for (let n = 0; n < 300; n++) {
            const state = await backend.readWorkSession(restartedHandle, first.id);
            if (state?.status === 'completed' && state.messages.at(-1)?.status === 'delivered') break;
            await tick();
        }
        assert.equal((await backend.readWorkSession(restartedHandle, first.id))?.messages.at(-1)?.status,
            'delivered', 'safe queued message is delivered after recovery');
        assert.equal(seen.length, 6, 'uncertain message was never replayed and queued message ran once');
        const stopped = await backend.readRun(restartedHandle, fourth.id);
        assert.equal(stopped?.status, 'blocked');
        assert.equal((await backend.readWorkSession(restartedHandle, first.id))?.status, 'completed');
        assert.equal((await backend.readWorkSession(restartedHandle, first.id))?.candidateSnapshot?.runId,
            fourth.id, 'Stop retains the last settled candidate snapshot');
        await backend.decideCandidate(restartedHandle, fourth.id, 0,
            stopped!.candidateReview!.candidateFingerprint, 'reject');

        // A recorded authority denial with no candidate, command, or applied effect
        // permits a fresh run in the same conversation without an uncertainty discard.
        await restartedStore.createTask(root, task('task-denied', 'Denied attempt',
            new Date().toISOString(), 'Try a read.') as any);
        const deniedGrant = grant('grant-denied', 'task-denied', ['read']);
        const deniedAt = new Date().toISOString();
        const deniedPending: any = { version: 1, id: 'denied-run', taskId: 'task-denied',
            status: 'pending', grantId: deniedGrant.id, grantRevision: deniedGrant.revision,
            executionMode: 'isolated',
            toolSelection: deniedGrant.toolSelection, requestedPolicy: { kind: 'exact', connectionId: 'local',
                modelId: model.id }, projectRoot: '.', createdAt: deniedAt,
            basis: { head, clean: true }, changedFiles: [], validationResults: [] };
        await restartedStore.createRun(root, deniedPending);
        const deniedRunning = await restartedStore.updateRun(root, deniedPending, { ...deniedPending,
            status: 'running', startedAt: deniedAt, provenance: second.provenance });
        const stoppedSession = (await restartedStore.readWorkSession(root, first.id))!;
        const deniedSegment = { runId: deniedPending.id, taskId: deniedPending.taskId,
            grantId: deniedGrant.id, grantRevision: deniedGrant.revision, basisHead: head,
            executionMode: 'isolated',
            startedAt: deniedAt, connectionId: 'local', modelId: model.id, prompt: 'Try a read.',
            permissions: deniedGrant.permissions,
            toolSelectionHash: createHash('sha256').update(JSON.stringify(deniedGrant.toolSelection)).digest('hex'),
            sandboxHash: createHash('sha256').update(JSON.stringify({ adapter: 'pi-local-work',
                sandbox: 'local-tool-sandbox', executionMode: 'isolated' })).digest('hex') };
        const denialOpen = await restartedStore.updateWorkSession(root, stoppedSession, { ...stoppedSession,
            status: 'running', revision: stoppedSession.revision + 1,
            segments: [...stoppedSession.segments, deniedSegment] });
        await restartedStore.updateRun(root, deniedRunning, { ...deniedRunning, status: 'failed',
            endedAt: new Date().toISOString(), outcome: { code: 'authority-denied', summary: 'read denied' },
            candidateDelta: { version: 1, effects: [] },
            finalGit: { head, clean: true, headChanged: false, metadataChanged: false,
                statuses: [], truncated: false } });
        await restartedStore.updateWorkSession(root, denialOpen, { ...denialOpen,
            status: 'stopped', revision: denialOpen.revision + 1 });
        await tick();
        await backend.createTask(restartedHandle, task('task-after-denial', coralObjective,
            new Date().toISOString(), 'Continue after denied read.') as any);
        const afterDenial = await backend.continueWorkSession(restartedHandle, uri, first.id, deniedPending.id,
            'task-after-denial', grant('grant-after-denial', 'task-after-denial', ['read']),
            false, head, false);
        const afterSession = (await backend.readWorkSession(restartedHandle, first.id))!;
        assert.equal(afterSession.id, first.id);
        assert.equal(afterSession.segments.at(-1)?.runId, afterDenial.id);
        assert.equal((await backend.readRun(restartedHandle, deniedPending.id))?.status, 'failed');
        await backend.stop(restartedHandle, afterDenial.id);
        await runtime.waitForRun(root, afterDenial.id);

        const stepTask = await prepared({ ...task('task-steps', 'Sequential fixture', new Date().toISOString(),
            'Keep the original accepted requirements.'), executionStrategy: 'sequential' },
            ['Inspect the fixture.', 'Report the result.'], restartedHandle);
        await backend.createTask(restartedHandle, stepTask as any);
        const stepped = await backend.startWorkSession(restartedHandle, uri, 'task-steps',
            grant('grant-steps', 'task-steps', []), false);
        for (let n = 0; n < 300 && (await backend.readWorkSession(restartedHandle, stepped.id))?.status !== 'completed'; n++)
            await tick();
        const steppedSession = (await backend.readWorkSession(restartedHandle, stepped.id))!;
        const steppedRun = await runtime.waitForRun(root, stepped.id);
        assert.equal(steppedRun.executionStrategy, 'sequential');
        assert.equal(steppedRun.status, 'blocked', JSON.stringify({ outcome: steppedRun.outcome,
            events: await backend.readEvents(restartedHandle, stepped.id, 0, 100) }));
        assert.equal(steppedRun.validationResults.filter(result => result.owner === 'dope').length, 1);
        assert.equal(steppedRun.validationResults[0].status, 'passed');
        assert.equal(steppedSession.segments[0].stepProgress?.activeIndex, 2);
        assert.equal(steppedSession.segments[0].stepProgress?.steps.filter(step => step.reportedAt).length, 2);
        await assert.rejects(restartedStore.updateWorkSession(root, steppedSession, { ...steppedSession,
            revision: steppedSession.revision + 1, segments: [{ ...steppedSession.segments[0],
                executionStrategy: 'off' }] }), /Invalid Work (step progress|segment transition)/);
        await assert.rejects(restartedStore.updateWorkSession(root, steppedSession, { ...steppedSession,
            revision: steppedSession.revision + 1, segments: [{ ...steppedSession.segments[0],
                stepProgress: { ...steppedSession.segments[0].stepProgress!,
                    steps: steppedSession.segments[0].stepProgress!.steps.map((step, index) => index ?
                        { ...step, text: 'Mutated after Start.' } : step) } }] }), /Invalid Work segment transition/);
        const [firstStepPayload, secondStepPayload] = seen.slice(-2).map(payload => JSON.stringify(payload));
        assert.match(firstStepPayload, /Inspect the fixture/);
        assert.doesNotMatch(firstStepPayload, /Report the result/);
        assert.match(secondStepPayload, /Report the result/);
        assert.doesNotMatch(secondStepPayload, /DOPE WORK STEP[^]*Inspect the fixture/);
        await backend.decideCandidate(restartedHandle, stepped.id, 0,
            steppedRun.candidateReview!.candidateFingerprint, 'reject');

        const isolatedTask = await prepared({ ...task('task-isolated-steps', 'Isolated fixture', new Date().toISOString(),
            'Keep the original accepted requirements.'), executionStrategy: 'isolated-steps' },
            ['Inspect README.md and retain REQUIRED_CARRIED_FACT.',
                'Use README.md and FUTURE_STEP_MARKER.'], restartedHandle);
        await backend.createTask(restartedHandle, isolatedTask as any);
        const beforeIsolated = seen.length;
        const isolated = await backend.startWorkSession(restartedHandle, uri, isolatedTask.id,
            grant('grant-isolated-steps', isolatedTask.id, []), false);
        const isolatedRun = await runtime.waitForRun(root, isolated.id);
        const isolatedSession = (await backend.readWorkSession(restartedHandle, isolated.id))!;
        const isolatedPayloads = seen.slice(beforeIsolated).map(payload => JSON.stringify(payload));
        assert.equal(isolatedRun.executionStrategy, 'isolated-steps');
        assert.equal(isolatedSession.segments[0].stepProgress?.activeIndex, 2,
            JSON.stringify({ outcome: isolatedRun.outcome, status: isolatedRun.status,
                sessionStatus: isolatedSession.status, events: (await store.readEvents(root,
                    isolated.id, 0, 100)).events.map(event => event.summary) }));
        assert.equal(isolatedRun.validationResults.filter(result => result.owner === 'dope').length, 1);
        assert.equal(isolatedPayloads.length, 2);
        assert.match(isolatedPayloads[0], /REQUIRED_CARRIED_FACT/);
        assert.doesNotMatch(isolatedPayloads[0], /FUTURE_STEP_MARKER/);
        assert.match(isolatedPayloads[1], /FUTURE_STEP_MARKER|REQUIRED_CARRIED_FACT/);
        assert.doesNotMatch(isolatedPayloads[1], /Answer .*\./);
        assert.deepEqual(seen.slice(beforeIsolated).map(payload => payload.tools), [undefined, undefined]);
        const contexts = (await store.readEvents(root, isolated.id, 0, 100)).events
            .map(event => event.summary).filter(summary => summary.startsWith('Pi context '));
        assert.equal(contexts.length, 2);
        assert.notEqual(contexts[0].split(' ')[2], contexts[1].split(' ')[2]);
        assert.ok(contexts.every(summary => summary.includes(`Work run ${isolated.id}`)));
        const isolatedTranscript = await store.readTranscript(root, isolated.id, 0, 100);
        assert.equal(isolatedTranscript.state, 'recorded');
        assert.equal(isolatedTranscript.entries.filter(entry => entry.kind === 'message').length, 2);
        await backend.decideCandidate(restartedHandle, isolated.id, 0,
            isolatedRun.candidateReview!.candidateFingerprint, 'reject');

        const failingTask = await prepared({ ...task('task-step-fail', 'Failed final check', new Date().toISOString(),
            'Keep the accepted task.'), executionStrategy: 'isolated-steps',
            completion: { validation: [{ kind: 'test', label: 'missing target', command: 'test -f MISSING.md' }],
                requireValidationPass: true } }, ['Keep the accepted task.'], restartedHandle);
        await backend.createTask(restartedHandle, failingTask as any);
        const failing = await backend.startWorkSession(restartedHandle, uri, 'task-step-fail',
            grant('grant-step-fail', 'task-step-fail', []), false);
        const failedRun = await runtime.waitForRun(root, failing.id);
        const failedSession = await backend.readWorkSession(restartedHandle, failing.id);
        assert.equal(failedRun.status, 'failed');
        assert.deepEqual(failedRun.validationResults.filter(result => result.owner === 'dope')
            .map(result => result.status), ['failed']);
        assert.notEqual(failedSession?.status, 'completed');
        assert.equal(failedSession?.segments[0].stepProgress?.activeIndex, 1,
            'model-reported progress remains distinct from failed Dope validation');
        const repairTask = await prepared({ ...task('task-step-repair', 'Failed final check',
            new Date().toISOString(), 'Create MISSING.md for the approved final check.'),
            executionStrategy: 'isolated-steps', completion: failingTask.completion },
            ['Create MISSING.md for the approved final check.'], restartedHandle);
        await backend.createTask(restartedHandle, repairTask as any);
        const repaired = await backend.continueWorkSession(restartedHandle, uri, failing.id,
            failing.id, repairTask.id, grant('grant-step-repair', repairTask.id, ['write']),
            false, head, true);
        const repairedRun = await runtime.waitForRun(root, repaired.id);
        assert.equal(repairedRun.executionStrategy, 'isolated-steps');
        assert.equal(repairedRun.validationResults.filter(result => result.owner === 'dope').length, 1);
        assert.equal(repairedRun.validationResults[0].status, 'passed');
        assert.equal((await backend.readWorkSession(restartedHandle, failing.id))?.segments.length, 2);
        assert.equal(repairToolIssued, true);
    } finally {
        await runtime.dispose();
        backend.dispose();
        factory.dispose();
        provider.closeAllConnections(); provider.close();
        await rm(root, { recursive: true, force: true });
    }
});
