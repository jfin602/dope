import assert from 'node:assert/strict';
import test from 'node:test';
import { appendFile, mkdir, mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/index.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { AgentExecutionRuntime } from '../../packages/theia-extension/lib/node/agent-execution-runtime.js';
import { AgentRuntimeBackend } from '../../packages/theia-extension/lib/node/agent-runtime-backend.js';
import { captureGitBasis } from '../../packages/agent-core/lib/node/git-evidence.js';
import { checkpointSequence } from '../../packages/agent-core/lib/node/sequence-checkpoint.js';

const now = '2026-10-05T12:00:00Z';
const git = promisify(execFile);
const baseTask = (policy: any = { kind: 'follow-coding-agent' }) => ({ version: 1, id: 'task-1',
    createdAt: now, objective: 'Edit a file', instructions: 'Make the requested edit', projectRoot: '.',
    modelPolicy: policy, controls: {}, authority: { profile: 'phase-8b-project' },
    completion: { validation: [{ kind: 'test', label: 'Required validation', command: 'node --test test/fixture.test.mjs' }],
        requireValidationPass: true }, origin: { kind: 'direct' }, reviewPolicy: { kind: 'required' } });
const grant = () => createDefaultExecutionGrant({ id: 'grant-1', revision: 0, taskId: 'task-1', acceptedAt: now });
const piGrant = (root: string, id: string, taskId: string, revision = 0) =>
    createDefaultExecutionGrant({ id, revision, taskId, acceptedAt: new Date().toISOString(),
        toolSelection: makeWorkToolSelection({ projectUri: pathToFileURL(root).href, taskId,
            grantRevision: revision, connectionId: 'local-1', modelId: 'local-model',
            grantId: id, executionMode: 'isolated' },
        ['read', 'ls', 'write', 'edit', 'bash']) });

class FakeAdapter {
    id = 'fake-codex'; starts: any[] = []; cancels = 0; disposals = 0;
    onEvent?: (event: any) => void;
    private resolve!: () => void;
    private reject!: (error: Error) => void;
    result!: Promise<void>;
    async start(request: any) {
        this.result = new Promise<void>((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
        this.starts.push(request); this.onEvent = request.onEvent;
        return { result: this.result, cancel: async () => { this.cancels++; this.reject(new Error('cancelled')); } };
    }
    complete() { this.resolve(); }
    fail(message = 'provider failed') { this.reject(new Error(message)); }
    dispose() { this.disposals++; if (this.reject) this.reject(new Error('disposed')); }
}

async function fixture(work: (f: {
    root: string; store: AgentStore; runtime: AgentExecutionRuntime; backend: AgentRuntimeBackend;
    adapter: FakeAdapter; handle: string; registry: any; routing: any; validation: any;
}) => Promise<void>, policy?: any, retryDelayMs = 0, controls?: any) {
    const root = await mkdtemp(join(tmpdir(), 'dope-agent-lifecycle-'));
    await git('git', ['clone', '--quiet', '--shared', resolve(import.meta.dirname, '../..'), root]);
    // Keep sequence tests independent of the live p8c checkpoint prefix and repository version.
    const version = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version;
    const stackPath = join(root, 'docs/tasks/c8-lifecycle-test');
    await mkdir(stackPath, { recursive: true });
    await appendFile(join(root, '.git/info/exclude'), '\n/docs/tasks/c8-lifecycle-test/\n');
    await writeFile(join(stackPath, 'P1-lifecycle.txt'), `TASK: Correction 8 / P1 — Lifecycle task\n` +
        `- Recommended configuration: \`GPT-6 Sol High\`.\n- Browser required: no.\n` +
        `- Required unchanged project version: \`${version}\`.\n`);
    await writeFile(join(stackPath, 'P2-closeout.txt'), `TASK: Correction 8 / P2 — Closeout\n` +
        `- Recommended configuration: \`GPT-6 Sol High\`.\n- Browser required: no.\n` +
        `- Required unchanged project version: \`${version}\`.\n`);
    const store = new AgentStore();
    const adapter = new FakeAdapter();
    const localAdapter = new FakeAdapter();
    localAdapter.id = 'fake-local';
    const connection = { id: 'codex', lifecycle: 'enabled', config: { type: 'codex', runtime: 'app-server' },
        codexAccount: { accountId: 'account-1', status: 'signed-in', planUsage: 'available' } };
    const model = { connectionId: 'codex', providerModelKey: 'model-1', enabled: true, state: 'ready',
        locality: 'hosted', capabilities: { agentExecution: { source: 'adapter-known', value: true } } };
    const registry = { connections: [connection], models: [model], observations: [{ connectionId: 'codex', health: 'ready' }],
        loadedLocalModels: [] as { connectionId: string; providerModelKey: string; contextWindowTokens: number }[] };
    const routing = { calls: [] as any[], async resolve(...args: any[]) {
        this.calls.push(args);
        return { resolution: { policyRevision: 7, candidates: [
            { target: { connectionId: 'codex', modelId: 'model-1' } } ] } };
    } };
    const validation = { calls: [] as any[], nextStatus: 'passed', async run(input: any, persist: any) {
        this.calls.push(input);
        const result = { version: 1, kind: input.target.kind, label: input.target.label,
            command: input.target.command ?? input.target.label, owner: 'dope',
            candidateFingerprint: input.candidateFingerprint, workspaceId: 'validation-fixture',
            durationMs: 1, exitCode: this.nextStatus === 'passed' ? 0 : 1,
            stdout: '', stderr: '', stdoutTruncated: false, stderrTruncated: false,
            status: this.nextStatus };
        await persist(result); return result;
    } };
    const runtime = new AgentExecutionRuntime(store, routing as any,
        { inventory: async () => ({ registry: { version: 1, revision: 1, connections: registry.connections,
            models: registry.models }, observations: registry.observations,
            loadedLocalModels: registry.loadedLocalModels }) } as any,
        new Map([['codex', adapter as any], ['local', localAdapter as any]]), retryDelayMs, validation as any,
        undefined, async () => ({ available: true }));
    const backend = new AgentRuntimeBackend(store, { notifyAgentStateChanged() {} }, runtime);
    const handle = (await backend.attach(pathToFileURL(root).href)).projectHandle;
    try {
        await backend.createTask(handle, { ...baseTask(policy), ...(controls ? { controls } : {}) });
        await work({ root, store, runtime, backend, adapter, localAdapter, handle, registry, routing, validation } as any);
    } finally { await runtime.dispose(); backend.dispose(); await rm(root, { recursive: true, force: true }); }
}

async function terminal(store: AgentStore, root: string, runId: string) {
    for (let i = 0; i < 1200; i++) {
        const run = await store.readRun(root, runId);
        if (run && ['completed', 'cancelled', 'failed', 'interrupted', 'blocked'].includes(run.status)) return run;
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    const last = await store.readRun(root, runId);
    throw new Error(`Run did not terminate (status: ${last?.status ?? 'missing'})`);
}

async function released(runtime: AgentExecutionRuntime, root: string): Promise<void> {
    for (let i = 0; i < 300; i++) {
        if (!runtime.activeRunId(root)) return;
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error('Project execution slot was not released');
}

async function rejectHeldDirect(f: { backend: AgentRuntimeBackend; handle: string; runtime: AgentExecutionRuntime;
    root: string }, run: any): Promise<void> {
    if (run.status === 'blocked' && run.candidateReview?.state === 'ready') {
        await released(f.runtime, f.root);
        await f.backend.decideCandidate(f.handle, run.id, run.candidateReview.revision,
            run.candidateReview.candidateFingerprint, 'reject');
    }
}

async function sequenceTerminal(store: AgentStore, root: string, sequenceId: string) {
    for (let i = 0; i < 300; i++) {
        const sequence = await store.readSequence(root, sequenceId);
        if (sequence && sequence.status !== 'running') return sequence;
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error('Sequence did not stop');
}

async function acceptSequenceCandidate(f: { root: string; store: AgentStore; runtime: AgentExecutionRuntime;
    backend: AgentRuntimeBackend; handle: string }, sequenceId: string, runId: string) {
    const held = await f.runtime.waitForRun(f.root, runId);
    assert.equal(held.status, 'blocked');
    assert.equal(held.candidateReview?.state, 'ready');
    assert.equal((await sequenceTerminal(f.store, f.root, sequenceId)).blockedReason, 'candidate-review-pending');
    const grant = createDefaultExecutionGrant({ id: held.grantId, revision: held.grantRevision,
        taskId: held.taskId, acceptedAt: new Date().toISOString() });
    const accepted = await f.backend.decideCandidate(f.handle, runId, held.candidateReview!.revision,
        held.candidateReview!.candidateFingerprint, 'accept', grant);
    assert.equal(accepted.status, 'completed');
    return accepted;
}

async function preparedSequence(f: { backend: AgentRuntimeBackend; handle: string }, local = false) {
    const result = await f.backend.openTaskStack(f.handle, 'docs/tasks', 'c8-lifecycle-test');
    assert.equal(result.kind, 'opened');
    if (result.kind !== 'opened') throw new Error('Open failed');
    const sequence = result.sequence;
    assert.equal(sequence.currentEntryNumber, 1);
    const task = await f.backend.prepareSequenceTask(f.handle, sequence.id,
        local ? { kind: 'exact', connectionId: 'local-1', modelId: 'local-model' } :
            { kind: 'follow-coding-agent' }, { validation: [{ kind: 'test', label: 'focused', command: 'true' }],
            requireValidationPass: true });
    const accepted = createDefaultExecutionGrant({ id: 'sequence-grant', revision: 0, taskId: task.id,
        acceptedAt: new Date().toISOString() });
    return { sequence, task, accepted };
}

test('exact Prompt Stack target does not inherit hosted reasoning controls', async () => fixture(async f => {
    const opened = await f.backend.openTaskStack(f.handle, 'docs/tasks', 'c8-lifecycle-test');
    assert.equal(opened.kind, 'opened');
    if (opened.kind !== 'opened') return;
    const task = await f.backend.prepareSequenceTask(f.handle, opened.sequence.id,
        { kind: 'exact', connectionId: 'local-1', modelId: 'local-model' },
        { validation: [{ kind: 'test', label: 'focused', command: 'true' }], requireValidationPass: true });
    assert.equal(task.controls.reasoningEffort, undefined);
    assert.equal(task.phaseStack?.recommendedModel, 'gpt-6-sol');
    assert.deepEqual(task.modelPolicy, { kind: 'exact', connectionId: 'local-1', modelId: 'local-model' });
}));

test('dirty stack acceptance persists exact basis and starts P1 in its execution workspace', async () => fixture(async f => {
    await writeFile(join(f.root, 'notes.txt'), 'developer work\n');
    const imported = await f.backend.openTaskStack(f.handle, 'docs/tasks', 'c8-lifecycle-test');
    assert.equal(imported.kind, 'opened');
    if (imported.kind !== 'opened') return;
    assert.equal(imported.sequence.blockedReason, 'dirty-acceptance-required');
    const evidence = await f.backend.sequenceEvidence(f.handle);
    await f.backend.acceptSequenceDirtyBasis(f.handle, imported.sequence.id, evidence.worktreeFingerprint);
    const task = await f.backend.prepareSequenceTask(f.handle, imported.sequence.id,
        { kind: 'follow-coding-agent' },
        { validation: [{ kind: 'test', label: 'phase-stack', command: './validate.sh' }],
            requireValidationPass: true });
    const prepared = (await f.backend.readSequence(f.handle, imported.sequence.id))!;
    assert.equal(prepared.status, 'ready');
    assert.equal(prepared.blockedReason, undefined);
    assert.equal(prepared.acceptedDirty?.paths[0]?.path, 'notes.txt');
    assert.equal((await f.backend.reconcileSequence(f.handle, imported.sequence.id)).blockedReason, undefined);
    const accepted = createDefaultExecutionGrant({ id: 'dirty-sequence-grant', revision: 1,
        taskId: task.id, acceptedAt: new Date().toISOString() });
    const run = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href,
        imported.sequence.id, accepted, true);
    assert.equal(run.status, 'running');
    assert.ok(f.adapter.starts[0].prompt.startsWith(`${task.objective}\n\n${task.instructions}`));
    assert.doesNotMatch(f.adapter.starts[0].prompt, /DOPE REQUIRED VALIDATION/);
    assert.equal((await f.backend.readSequence(f.handle, imported.sequence.id))?.status, 'running');
    assert.equal(await readFile(join(f.adapter.starts[0].executionRoot, 'notes.txt'), 'utf8'), 'developer work\n');
    await f.backend.stopSequence(f.handle, imported.sequence.id);
    assert.equal((await f.backend.readSequence(f.handle, imported.sequence.id))?.acceptedDirty?.paths[0]?.path,
        'notes.txt');
    await released(f.runtime, f.root);
    const retry = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href,
        imported.sequence.id, accepted, true);
    assert.equal(retry.status, 'running');
    await f.backend.stopSequence(f.handle, imported.sequence.id);
}));

test('dirty phase-stack basis survives candidate hold and rejects drift before acceptance', async () => fixture(async f => {
    await writeFile(join(f.root, 'notes.txt'), 'accepted developer work\n');
    const imported = await f.backend.openTaskStack(f.handle, 'docs/tasks', 'c8-lifecycle-test');
    assert.equal(imported.kind, 'opened');
    if (imported.kind !== 'opened') return;
    const evidence = await f.backend.sequenceEvidence(f.handle);
    await f.backend.acceptSequenceDirtyBasis(f.handle, imported.sequence.id, evidence.worktreeFingerprint);
    const task = await f.backend.prepareSequenceTask(f.handle, imported.sequence.id,
        { kind: 'follow-coding-agent' },
        { validation: [{ kind: 'test', label: 'focused', command: 'true' }], requireValidationPass: true });
    const accepted = createDefaultExecutionGrant({ id: 'dirty-review-grant', revision: 1,
        taskId: task.id, acceptedAt: new Date().toISOString() });
    const run = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href,
        imported.sequence.id, accepted, true);
    await writeFile(join(f.adapter.starts[0].executionRoot, 'candidate.txt'), 'review me\n');
    f.adapter.complete();
    const held = await f.runtime.waitForRun(f.root, run.id);
    assert.equal(held.candidateReview?.state, 'ready');
    assert.equal((await sequenceTerminal(f.store, f.root, imported.sequence.id)).blockedReason,
        'candidate-review-pending');
    await assert.rejects(readFile(join(f.root, 'candidate.txt')), { code: 'ENOENT' });
    await writeFile(join(f.root, 'notes.txt'), 'changed after hold\n');
    assert.equal((await f.backend.reconcileSequence(f.handle, imported.sequence.id)).blockedReason,
        'candidate-review-pending');
    await assert.rejects(f.backend.decideCandidate(f.handle, run.id, 0,
        held.candidateReview!.candidateFingerprint, 'accept', accepted), /Dirty worktree changed/);
    await assert.rejects(readFile(join(f.root, 'candidate.txt')), { code: 'ENOENT' });
    await writeFile(join(f.root, 'notes.txt'), 'accepted developer work\n');
    const promoted = await f.backend.decideCandidate(f.handle, run.id, 0,
        held.candidateReview!.candidateFingerprint, 'accept', accepted);
    assert.equal(promoted.status, 'completed');
    assert.deepEqual(promoted.appliedFiles, ['candidate.txt']);
    assert.equal(await readFile(join(f.root, 'candidate.txt'), 'utf8'), 'review me\n');
    assert.equal(await readFile(join(f.root, 'notes.txt'), 'utf8'), 'accepted developer work\n');
}));

test('sequence retains the failed AgentRun when provider startup rejects after run creation', async () => fixture(async f => {
    const { sequence, accepted } = await preparedSequence(f);
    f.adapter.start = async () => { throw new Error('controlled startup failure'); };
    await assert.rejects(f.backend.startSequence(f.handle, pathToFileURL(f.root).href,
        sequence.id, accepted, true), /controlled startup failure/);
    const runs = (await f.store.listRuns(f.root)).filter(run => run.taskId === `${sequence.id}-P1`);
    assert.equal(runs.length, 1);
    assert.equal(runs[0].status, 'failed');
    const persisted = await f.store.readSequence(f.root, sequence.id);
    assert.equal(persisted?.blockedReason, 'run-failed');
    assert.deepEqual(persisted?.runIds, [runs[0].id]);
}));

test('capacity failure after a candidate edit stops without automatic replay and retains partial bytes', async () => fixture(async f => {
    const { sequence, task, accepted } = await preparedSequence(f);
    assert.deepEqual(task.origin, { kind: 'phase-stack', promptId: `c8-lifecycle-test-P1-${sequence.stack.fingerprint.slice(0, 12)}` });
    assert.equal(task.phaseStack?.versionPolicy.version, sequence.basis.packageVersion);
    assert.equal(task.phaseStack?.recommendedModel, 'gpt-6-sol');
    assert.equal(task.reviewPolicy?.kind, 'required');
    assert.equal(task.controls.reasoningEffort, 'high');
    assert.equal(task.instructions, sequence.stack.entries[0].promptText);
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, task.id, accepted, true), /origin/);
    const run = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true), /already active/);
    await assert.rejects(f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true), /not ready/);
    const workspace = f.adapter.starts[0].executionRoot;
    await writeFile(join(workspace, 'partial.txt'), 'candidate');
    f.adapter.fail('model_at_capacity');
    const done = await terminal(f.store, f.root, run.id);
    assert.equal(f.adapter.starts.length, 1);
    assert.equal(done.status, 'failed');
    assert.equal(done.capacityRetries, undefined);
    assert.equal(done.candidateDelta?.effects[0]?.path, 'partial.txt');
    const retained = await new AgentStore().partialCandidateRoot(f.root, run.id);
    assert.ok(retained);
    assert.equal(await readFile(join(retained, 'partial.txt'), 'utf8'), 'candidate');
    await assert.rejects(readFile(join(f.root, 'partial.txt')), { code: 'ENOENT' });
    const stopped = await sequenceTerminal(f.store, f.root, sequence.id);
    assert.equal(stopped.status, 'blocked');
    assert.equal(stopped.blockedReason, 'run-failed');
    assert.equal(stopped.currentEntryNumber, 1);
    assert.deepEqual(stopped.runIds, [run.id]);
}));

test('saved direct candidate resumes in a new run with fresh grant and immutable original', async () => fixture(async f => {
    enablePiLocal(f);
    const uri = pathToFileURL(f.root).href;
    const first = await f.backend.start(f.handle, uri, 'task-1', piGrant(f.root, 'grant-1', 'task-1'), true);
    const documentBytes = await readFile(join(f.root, 'docs/workflow.md'));
    const documentRead = { path: 'docs/workflow.md', question: 'recovery rule',
        sourceHash: 'a'.repeat(64), contentHash: createHash('sha256').update(documentBytes).digest('hex'),
        offset: 0, endOffset: Math.min(128, documentBytes.length), fileBytes: documentBytes.length };
    f.adapter.onEvent?.({ kind: 'work-observation', toolId: 'pi-1', toolName: 'read',
        phase: 'completed', brokerInvoked: true, detail: JSON.stringify({ document: {
            ...documentRead, read: true, clipped: false } }) });
    const original = await readFile(join(f.root, 'README.md'));
    const changed = Buffer.concat([original, Buffer.from('\nresume fixture\n')]);
    await writeFile(join(f.adapter.starts[0].executionRoot, 'README.md'), changed);
    await writeFile(join(f.adapter.starts[0].executionRoot, 'resume-created.txt'), 'created once\n');
    f.adapter.fail('controlled provider failure');
    const stopped = await terminal(f.store, f.root, first.id);
    await released(f.runtime, f.root);
    assert.equal(stopped.status, 'failed');
    assert.deepEqual(stopped.documentReads, [documentRead]);
    const archive = (await f.store.partialCandidateRoot(f.root, first.id))!;
    await writeFile(join(archive, 'resume-created.txt'), 'corrupt archive');
    assert.equal((await f.backend.previewCandidateResume(f.handle, first.id)).eligible, false);
    await writeFile(join(archive, 'resume-created.txt'), 'created once\n');
    await writeFile(join(f.root, 'README.md'), 'dirty authoritative source\n');
    assert.equal((await f.backend.previewCandidateResume(f.handle, first.id)).eligible, false);
    await writeFile(join(f.root, 'README.md'), original);
    const preview = await f.backend.previewCandidateResume(f.handle, first.id);
    assert.equal(preview.eligible, true);
    assert.deepEqual(preview.effects?.effects.map(effect => [effect.kind, effect.path]),
        [['modify', 'README.md'], ['create', 'resume-created.txt']]);
    const newTask = { ...preview.task!, id: 'task-resumed', createdAt: new Date().toISOString() };
    const freshGrant = piGrant(f.root, 'grant-resumed', newTask.id, 1);
    await assert.rejects(f.backend.resumeCandidate(f.handle, uri, first.id,
        '0'.repeat(64), newTask, freshGrant, true), /candidate|fingerprint|evidence/i);
    await assert.rejects(f.backend.resumeCandidate(f.handle, uri, first.id,
        preview.candidateFingerprint!, newTask,
        createDefaultExecutionGrant({ id: stopped.grantId, revision: 1, taskId: newTask.id,
            acceptedAt: new Date().toISOString() }), true), /grant/i);
    const second = await f.backend.resumeCandidate(f.handle, uri, first.id,
        preview.candidateFingerprint!, newTask, freshGrant, true);
    assert.equal(second.resumedFrom?.runId, first.id);
    assert.notEqual(second.id, first.id);
    assert.equal(second.grantId, freshGrant.id);
    assert.deepEqual(second.documentReads, [documentRead]);
    assert.deepEqual(f.adapter.starts[1].priorDocumentReads, [documentRead]);
    assert.match(f.adapter.starts[1].prompt, /Document meaning\/findings: unknown/);
    assert.equal(await readFile(join(f.adapter.starts[1].executionRoot, 'README.md'), 'utf8'), changed.toString());
    assert.equal(await readFile(join(f.adapter.starts[1].executionRoot, 'resume-created.txt'), 'utf8'), 'created once\n');
    assert.deepEqual(await readFile(join(f.root, 'README.md')), original);
    await assert.rejects(readFile(join(f.root, 'resume-created.txt')), { code: 'ENOENT' });
    await assert.rejects(f.backend.resumeCandidate(f.handle, uri, first.id,
        preview.candidateFingerprint!, { ...newTask, id: 'task-duplicate' },
        createDefaultExecutionGrant({ id: 'grant-duplicate', revision: 1, taskId: 'task-duplicate',
            acceptedAt: new Date().toISOString() }), true), /already active|already has a continuation/i);
    await writeFile(join(f.adapter.starts[1].executionRoot, 'resume-created.txt'), 'continued once\n');
    f.adapter.complete();
    const reviewed = await terminal(f.store, f.root, second.id);
    assert.equal(reviewed.status, 'blocked');
    assert.equal(reviewed.candidateReview?.state, 'ready');
    assert.equal(reviewed.validationResults.find(result => result.owner === 'dope')?.status, 'passed');
    assert.equal(await readFile(join(f.root, 'README.md'), 'utf8'), original.toString());
    await assert.rejects(readFile(join(f.root, 'resume-created.txt')), { code: 'ENOENT' });
    await released(f.runtime, f.root);
    await f.backend.decideCandidate(f.handle, reviewed.id, reviewed.candidateReview!.revision,
        reviewed.candidateReview!.candidateFingerprint, 'reject');
    assert.deepEqual(await f.store.readRun(f.root, first.id), stopped);
}));

test('phase-stack review rejects a validated candidate without promotion or checkpoint', async () => fixture(async f => {
    const { sequence, accepted } = await preparedSequence(f);
    const run = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    await writeFile(join(f.adapter.starts[0].executionRoot, 'rejected.txt'), 'candidate');
    f.adapter.complete();
    const held = await f.runtime.waitForRun(f.root, run.id);
    assert.equal((await sequenceTerminal(f.store, f.root, sequence.id)).blockedReason, 'candidate-review-pending');
    await assert.rejects(readFile(join(f.root, 'rejected.txt')), { code: 'ENOENT' });
    await assert.rejects(f.backend.checkpointSequence(f.handle, sequence.id), /no pending checkpoint/);
    await assert.rejects(f.backend.decideCandidate(f.handle, run.id, 0, '0'.repeat(64), 'accept', accepted),
        /fingerprint/);
    const rejected = await f.backend.decideCandidate(f.handle, run.id, 0,
        held.candidateReview!.candidateFingerprint, 'reject');
    assert.equal(rejected.status, 'cancelled');
    assert.equal(rejected.reviewDecision?.kind, 'reject');
    assert.equal((await f.backend.reconcileSequence(f.handle, sequence.id)).blockedReason, 'run-cancelled');
    assert.equal((await f.backend.readSequence(f.handle, sequence.id))?.checkpoints.length, 0);
    await assert.rejects(readFile(join(f.root, 'rejected.txt')), { code: 'ENOENT' });
}));

test('phase-stack review denies a candidate outside its authored delegation scope', async () => fixture(async f => {
    await appendFile(join(f.root, 'docs/tasks/c8-lifecycle-test/P1-lifecycle.txt'),
        '\nDelegable paths:\n- allowed.txt\nHuman reserved paths:\n- reserved.txt\n');
    const { sequence, accepted } = await preparedSequence(f);
    const run = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    await writeFile(join(f.adapter.starts[0].executionRoot, 'reserved.txt'), 'candidate');
    f.adapter.complete();
    const denied = await terminal(f.store, f.root, run.id);
    assert.equal(denied.outcome?.code, 'authority-denied');
    assert.equal(denied.candidateReview, undefined);
    await assert.rejects(readFile(join(f.root, 'reserved.txt')), { code: 'ENOENT' });
    assert.equal((await sequenceTerminal(f.store, f.root, sequence.id)).blockedReason, 'authority-denied');
}));

test('phase-stack review denies approval after authored prompt drift', async () => fixture(async f => {
    const { sequence, accepted } = await preparedSequence(f);
    const run = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    await writeFile(join(f.adapter.starts[0].executionRoot, 'drift.txt'), 'candidate');
    f.adapter.complete();
    const held = await f.runtime.waitForRun(f.root, run.id);
    assert.equal((await sequenceTerminal(f.store, f.root, sequence.id)).blockedReason, 'candidate-review-pending');
    await appendFile(join(f.root, 'docs/tasks/c8-lifecycle-test/P1-lifecycle.txt'), '\nChanged outside Work\n');
    await assert.rejects(f.backend.decideCandidate(f.handle, run.id, 0,
        held.candidateReview!.candidateFingerprint, 'accept', accepted), /source or sequence changed/);
    assert.equal((await f.backend.readSequence(f.handle, sequence.id))?.blockedReason, 'source-drift');
    await assert.rejects(readFile(join(f.root, 'drift.txt')), { code: 'ENOENT' });
}));

test('checkpoint failure with unchanged HEAD can be retried once after repair', async () => fixture(async f => {
    const { sequence, accepted } = await preparedSequence(f);
    const run = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    await writeFile(join(f.adapter.starts[0].executionRoot, 'retry-checkpoint.txt'), 'candidate');
    f.adapter.complete();
    assert.equal((await acceptSequenceCandidate(f, sequence.id, run.id)).status, 'completed');
    const pending = await sequenceTerminal(f.store, f.root, sequence.id);
    assert.equal(pending.blockedReason, 'checkpoint-pending');
    await f.store.updateSequence(f.root, pending, { ...pending, blockedReason: 'checkpoint-failed',
        updatedAt: new Date(Date.parse(pending.updatedAt) + 1).toISOString() });
    const next = await f.backend.checkpointSequence(f.handle, sequence.id);
    assert.equal(next.currentEntryNumber, 2);
    assert.equal(next.checkpoints.length, 1);
    assert.equal((await git('git', ['-C', f.root, 'rev-parse', 'HEAD'])).stdout.trim(), next.checkpoints[0].sha);
    assert.equal((await git('git', ['-C', f.root, 'log', '-1', '--format=%s'])).stdout.trim(),
        'c8-lifecycle-test/P1: Lifecycle task');
}));

test('reconcile adopts only the exact completed Dope checkpoint after a commit/state gap', async () => fixture(async f => {
    const { sequence, task, accepted } = await preparedSequence(f);
    const started = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    await writeFile(join(f.adapter.starts[0].executionRoot, 'gap-checkpoint.txt'), 'candidate');
    f.adapter.complete();
    const run = await acceptSequenceCandidate(f, sequence.id, started.id);
    const pending = await sequenceTerminal(f.store, f.root, sequence.id);
    assert.equal(pending.blockedReason, 'checkpoint-pending');
    const sha = await checkpointSequence(f.root, pending, task, run);
    assert.equal((await f.store.readSequence(f.root, sequence.id))?.checkpoints.length, 0);
    const recovered = await f.backend.reconcileSequence(f.handle, sequence.id);
    assert.equal(recovered.checkpoints[0].sha, sha);
    assert.equal(recovered.currentEntryNumber, 2);
    assert.equal(recovered.status, 'waiting-manual');
    assert.equal((await git('git', ['-C', f.root, 'rev-list', '--count', 'HEAD^..HEAD'])).stdout.trim(), '1');
}));

test('capacity exhaustion is bounded and leaves authoritative bytes unchanged', async () => fixture(async f => {
    const { sequence, task } = await preparedSequence(f, true);
    enablePiLocal(f);
    const accepted = piGrant(f.root, 'sequence-grant', task.id);
    const run = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    for (let attempt = 1; attempt <= 4; attempt++) {
        f.adapter.fail('Model at capacity; try again later');
        if (attempt < 4) for (let i = 0; i < 100 && f.adapter.starts.length <= attempt; i++)
            await new Promise(resolve => setTimeout(resolve, 10));
    }
    const done = await terminal(f.store, f.root, run.id);
    const stopped = await sequenceTerminal(f.store, f.root, sequence.id);
    assert.equal(f.adapter.starts.length, 4);
    assert.equal(done.outcome?.code, 'capacity-exhausted');
    assert.equal(done.capacityRetries, 3);
    assert.equal(stopped.blockedReason, 'capacity-exhausted');
    assert.equal(stopped.currentEntryNumber, 1);
    await assert.rejects(readFile(join(f.root, 'partial.txt')), { code: 'ENOENT' });
}));

test('uncertain Pi command request prevents capacity retry even with unchanged candidate', async () => fixture(async f => {
    const { sequence, task } = await preparedSequence(f, true);
    enablePiLocal(f);
    const accepted = piGrant(f.root, 'sequence-grant', task.id);
    const run = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    f.adapter.onEvent?.({ kind: 'work-observation', toolId: 'pi-1', toolName: 'bash',
        phase: 'requested', brokerInvoked: false });
    f.adapter.onEvent?.({ kind: 'work-observation', toolId: 'pi-1', toolName: 'bash',
        phase: 'executing', stage: 'broker-execute', brokerInvoked: true });
    f.adapter.fail('model_at_capacity');
    const done = await terminal(f.store, f.root, run.id);
    assert.equal(done.status, 'failed');
    assert.equal(f.adapter.starts.length, 1);
    assert.equal(done.capacityRetries, undefined);
    await assert.rejects(readFile(join(f.root, 'partial.txt')), { code: 'ENOENT' });
}));

test('stop interrupts capacity wait and non-capacity failures never retry', async () => fixture(async f => {
    const { sequence, task } = await preparedSequence(f, true);
    enablePiLocal(f);
    const accepted = piGrant(f.root, 'sequence-grant', task.id);
    const run = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    f.adapter.fail('model_at_capacity');
    for (let i = 0; i < 100; i++) {
        if ((await f.store.readRun(f.root, run.id))?.capacityRetries === 1) break;
        await new Promise(resolve => setTimeout(resolve, 10));
    }
    const stopped = await f.backend.stopSequence(f.handle, sequence.id);
    assert.equal(stopped.blockedReason, 'run-cancelled');
    assert.equal(f.adapter.starts.length, 1);
    assert.equal((await f.store.readRun(f.root, run.id))?.status, 'cancelled');
    const next = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    f.adapter.fail('rate limit exceeded');
    assert.equal((await terminal(f.store, f.root, next.id)).outcome?.code, 'provider-error');
    assert.equal((await sequenceTerminal(f.store, f.root, sequence.id)).blockedReason, 'run-failed');
    assert.equal(f.adapter.starts.length, 2);
}, undefined, 10_000));

test('sequence stays on its entry after validation and authority failure', async () => fixture(async f => {
    const result = await f.backend.openTaskStack(f.handle, 'docs/tasks', 'c8-lifecycle-test');
    assert.equal(result.kind, 'opened');
    if (result.kind !== 'opened') throw new Error('Open failed');
    const sequence = result.sequence;
    const task = await f.backend.prepareSequenceTask(f.handle, sequence.id,
        { kind: 'exact', connectionId: 'codex', modelId: 'model-1' },
        { validation: [{ kind: 'test', label: 'focused', command: 'npm test' }], requireValidationPass: true });
    const accepted = createDefaultExecutionGrant({ id: 'sequence-grant', revision: 0, taskId: task.id,
        acceptedAt: new Date().toISOString() });
    const first = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    assert.equal(f.routing.calls.length, 0);
    f.validation.nextStatus = 'failed';
    f.adapter.onEvent!({ kind: 'command-started', commandId: 'check', command: 'npm test', summary: 'start' });
    f.adapter.onEvent!({ kind: 'command-completed', commandId: 'check', exitCode: 1, summary: 'failed' });
    f.adapter.complete();
    assert.equal((await terminal(f.store, f.root, first.id)).outcome?.code, 'validation-failed');
    assert.equal((await sequenceTerminal(f.store, f.root, sequence.id)).blockedReason, 'validation-failed');
    const second = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    f.adapter.onEvent!({ kind: 'authority-denied', summary: 'denied' });
    assert.equal((await terminal(f.store, f.root, second.id)).outcome?.code, 'authority-denied');
    const stopped = await sequenceTerminal(f.store, f.root, sequence.id);
    assert.equal(stopped.blockedReason, 'authority-denied');
    assert.equal(stopped.currentEntryNumber, 1);
    assert.deepEqual(stopped.runIds, [first.id, second.id]);
}));

test('provider failure before required validation retains provider-error truth', async () => fixture(async f => {
    const task = { ...baseTask(), id: 'task-provider-before-validation', completion: {
        validation: [{ kind: 'test', label: 'unit', command: 'npm run check' }], requireValidationPass: true } };
    await f.backend.createTask(f.handle, task as any);
    const accepted = { ...grant(), id: 'grant-provider-before-validation', taskId: task.id };
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, task.id, accepted, true);
    f.adapter.fail('rate limit exceeded');
    const done = await terminal(f.store, f.root, run.id);
    assert.equal(done.status, 'failed');
    assert.equal(done.outcome?.code, 'provider-error');
    assert.equal(done.validationResults[0].status, 'not-started');
}));

test('direct execution holds the project slot and Stop interrupts a sequence provider attempt', async () => fixture(async f => {
    const { sequence, accepted } = await preparedSequence(f);
    const direct = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    await assert.rejects(f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true),
        /already active/);
    assert.equal((await f.store.readSequence(f.root, sequence.id))?.status, 'ready');
    await f.backend.stop(f.handle, direct.id);
    const run = await f.backend.startSequence(f.handle, pathToFileURL(f.root).href, sequence.id, accepted, true);
    const stopped = await f.backend.stopSequence(f.handle, sequence.id);
    assert.equal(f.adapter.cancels, 2);
    assert.equal((await f.store.readRun(f.root, run.id))?.status, 'cancelled');
    assert.equal(stopped.blockedReason, 'run-cancelled');
    assert.equal(stopped.currentEntryNumber, 1);
}));

test('start rejects absent acceptance and mismatched attached root', async () => fixture(async f => {
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1',
        { ...grant(), acceptedBy: 'model' } as any, true), /accepted/);
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1',
        { ...grant(), taskId: 'other-task' }, true), /does not match/);
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1',
        { ...grant(), acceptedAt: '2026-10-05T11:59:59Z' }, true), /does not match/);
    const other = await mkdtemp(join(tmpdir(), 'dope-other-root-'));
    try { await assert.rejects(f.backend.start(f.handle, pathToFileURL(other).href, 'task-1', grant(), true), /root/); }
    finally { await rm(other, { recursive: true, force: true }); }
    assert.equal((await f.store.listRuns(f.root)).length, 0);
}));

test('pre-existing project edits fail clean-tree preflight before run metadata is created', async () => fixture(async f => {
    await writeFile(join(f.root, 'already-dirty.txt'), 'owner work');
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true),
        /Review changed project files before starting Work/);
    assert.deepEqual(await f.store.listRuns(f.root), []);
    assert.equal(f.adapter.starts.length, 0);
    assert.equal(await readFile(join(f.root, 'already-dirty.txt'), 'utf8'), 'owner work');
}));

test('reviewed direct Work holds its validated candidate without canonical promotion', async () => fixture(async f => {
    await writeFile(join(f.root, 'review-fixture.txt'), 'original\n');
    await git('git', ['-C', f.root, 'add', 'review-fixture.txt']);
    await git('git', ['-C', f.root, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test',
        'commit', '-m', 'Add review fixture']);
    const task = await f.backend.createTask(f.handle, { ...baseTask(), id: 'reviewed-direct',
        reviewPolicy: { kind: 'required' }, completion: { validation: [
            { kind: 'test', label: 'Focused', command: 'node --test test/fixtures/ide-testing/sample.test.js' } ],
            requireValidationPass: true } });
    const accepted = createDefaultExecutionGrant({ id: 'reviewed-grant', revision: 0,
        taskId: task.id, acceptedAt: new Date().toISOString() });
    const original = await readFile(join(f.root, 'review-fixture.txt'), 'utf8');
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, task.id, accepted, true);
    await writeFile(join(f.adapter.starts[0].executionRoot, 'review-fixture.txt'), 'candidate only\n');
    f.adapter.complete();
    const held = await f.runtime.waitForRun(f.root, run.id);
    assert.equal(held.status, 'blocked');
    assert.equal(held.candidateReview?.state, 'ready');
    assert.deepEqual(held.candidateReview?.changedPaths, ['review-fixture.txt']);
    assert.equal(held.candidateReview?.validation[0]?.status, 'passed');
    assert.deepEqual(held.appliedFiles, undefined);
    assert.equal(await readFile(join(f.root, 'review-fixture.txt'), 'utf8'), original);
}));

test('unvalidated direct Work is denied before adapter execution or canonical writes', async () => fixture(async f => {
    const task = await f.backend.createTask(f.handle, { ...baseTask(), id: 'unvalidated-direct',
        completion: { validation: [], requireValidationPass: false }, reviewPolicy: undefined });
    const offered = createDefaultExecutionGrant({ id: 'unvalidated-grant', revision: 0,
        taskId: task.id, acceptedAt: new Date().toISOString() });
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, task.id, offered, true),
        /Direct Work validation or applied-source review is invalid/);
    assert.equal(f.adapter.starts.length, 0);
    assert.deepEqual(await f.store.listRuns(f.root), []);
    assert.equal((await captureGitBasis(f.root)).clean, true);
}));

test('Follow Coding Agent resolves policy and persists immutable actual provenance before adapter effects', async () => fixture(async f => {
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    assert.deepEqual(f.routing.calls[0][0], 'coding-agent');
    assert.deepEqual(f.routing.calls[0][1].requiredCapabilities, ['agentExecution']);
    assert.equal(f.routing.calls[0][2], true);
    assert.deepEqual(run.provenance, { version: 1, connectionId: 'codex', modelId: 'model-1',
        providerId: 'codex', runtimeKind: 'hosted', adapterId: 'fake-codex', policyRevision: 7 });
    assert.equal(f.adapter.starts[0].modelId, 'model-1');
    assert.equal(f.adapter.starts[0].registrationId, 'account-1');
    assert.equal(f.adapter.starts[0].grant.id, 'grant-1');
    assert.notEqual(f.adapter.starts[0].executionRoot, f.root);
    await assert.rejects(f.store.updateRun(f.root, run, { ...run,
        provenance: { ...run.provenance!, modelId: 'other' } }), /Immutable/);
    f.adapter.onEvent!({ kind: 'command-started', summary: 'secret provider output' });
    await writeFile(join(f.adapter.starts[0].executionRoot, 'edited.txt'), 'edited');
    await assert.rejects(readFile(join(f.root, 'edited.txt')), { code: 'ENOENT' });
    f.adapter.onEvent!({ kind: 'file-changed', path: 'edited.txt', summary: 'secret diff' });
    f.adapter.onEvent!({ kind: 'agent-message', summary: 'Bearer secret' });
    f.adapter.complete();
    const done = await terminal(f.store, f.root, run.id);
    assert.equal(done.status, 'blocked');
    assert.deepEqual(done.changedFiles, []);
    assert.deepEqual(done.candidateReview?.changedPaths, ['edited.txt']);
    const events = (await f.store.readEvents(f.root, run.id, 0, 20)).events;
    assert.deepEqual(events.slice(0, 4).map(event => event.kind), ['status', 'process', 'file', 'message']);
    assert.ok(!JSON.stringify(events).includes('secret'));
}));

test('exact policy uses only named current target, with no role resolution', async () => fixture(async f => {
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    assert.equal(f.routing.calls.length, 0);
    assert.deepEqual(run.requestedPolicy, { kind: 'exact', connectionId: 'codex', modelId: 'model-1' });
    assert.equal(run.provenance?.policyRevision, undefined);
    f.adapter.complete(); await terminal(f.store, f.root, run.id);
}, { kind: 'exact', connectionId: 'codex', modelId: 'model-1' }));

test('hosted authorization and unavailable/ineligible exact selection fail before any run', async () => fixture(async f => {
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), false), /Hosted/);
    f.registry.models[0].capabilities.agentExecution.value = false;
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true), /ineligible/);
    f.registry.models[0].capabilities.agentExecution.value = true;
    f.registry.models[0].capabilities.agentExecution.source = 'unknown';
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true), /ineligible/);
    f.registry.models[0].capabilities.agentExecution.source = 'adapter-known';
    f.registry.observations[0].health = 'unknown';
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true), /ineligible/);
    assert.equal(f.adapter.starts.length, 0);
    assert.equal((await f.store.listRuns(f.root)).length, 0);
}, { kind: 'exact', connectionId: 'codex', modelId: 'model-1' }));

function enableLocal(f: any) {
    f.registry.connections.push({ id: 'local-1', lifecycle: 'enabled', alias: 'Local', version: 1,
        config: { type: 'local', runtime: 'lm-studio', endpoint: 'http://127.0.0.1:1234/v1' } });
    f.registry.models.push({ connectionId: 'local-1', providerModelKey: 'local-model', enabled: true,
        state: 'ready', locality: 'local', capabilities: { agentExecution: { source: 'adapter-known', value: true } } });
    f.registry.observations.push({ connectionId: 'local-1', health: 'ready' });
    f.registry.loadedLocalModels.push({ connectionId: 'local-1', providerModelKey: 'local-model', contextWindowTokens: 8192 });
}
function enablePiLocal(f: any) {
    enableLocal(f);
    f.localAdapter.id = 'pi-local-work';
    f.adapter = f.localAdapter;
    f.routing.resolve = async () => ({ resolution: { policyRevision: 8,
        candidates: [{ target: { connectionId: 'local-1', modelId: 'local-model' } }] } });
}

test('Local exact selection starts without hosted consent and records Local provenance', async () => fixture(async f => {
    enableLocal(f);
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), false);
    assert.deepEqual(run.provenance, { version: 1, connectionId: 'local-1', modelId: 'local-model',
        providerId: 'local', runtimeKind: 'local', adapterId: 'fake-local' });
    assert.equal((f as any).localAdapter.starts[0].registrationId, 'local-1');
    assert.equal((f as any).localAdapter.starts[0].selectedLoadedContextTokens, 8192);
    assert.equal(f.adapter.starts.length, 0);
    await f.backend.stop(f.handle, run.id);
}, { kind: 'exact', connectionId: 'local-1', modelId: 'local-model' }));

test('Local Follow Coding Agent honors role target and rejects a stale role before adapter start', async () => fixture(async f => {
    enableLocal(f);
    f.routing.resolve = async () => ({ resolution: { policyRevision: 8,
        candidates: [{ target: { connectionId: 'local-1', modelId: 'local-model' } }] } });
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), false);
    assert.equal(run.provenance?.policyRevision, 8);
    assert.equal((f as any).localAdapter.starts.length, 1);
    await f.backend.stop(f.handle, run.id);
}, { kind: 'follow-coding-agent' }));

test('Local role revision change before start fails closed', async () => fixture(async f => {
    enableLocal(f);
    let revision = 8;
    f.routing.resolve = async () => ({ resolution: { policyRevision: revision++,
        candidates: [{ target: { connectionId: 'local-1', modelId: 'local-model' } }] } });
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), false), /changed before start/);
    assert.equal((f as any).localAdapter.starts.length, 0);
    assert.equal(f.adapter.starts.length, 0);
}, { kind: 'follow-coding-agent' }));

test('Local loaded capacity change before start fails closed', async () => fixture(async f => {
    enableLocal(f);
    const original = (f.runtime as any).inventory;
    let reads = 0;
    (f.runtime as any).inventory = { inventory: async () => {
        const state = await original.inventory();
        if (++reads === 2) state.loadedLocalModels[0].contextWindowTokens = 4096;
        return state;
    } };
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), false), /changed before start/);
    assert.equal((f as any).localAdapter.starts.length, 0);
}, { kind: 'exact', connectionId: 'local-1', modelId: 'local-model' }));

test('Non-Pi Local adapters reject reasoning controls before an AgentRun or effect', async () => fixture(async f => {
    enableLocal(f);
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), false),
        /does not support reasoning effort/);
    assert.deepEqual(await f.store.listRuns(f.root), []);
    assert.equal((f as any).localAdapter.starts.length, 0);
}, { kind: 'exact', connectionId: 'local-1', modelId: 'local-model' }, 0, { reasoningEffort: 'high' }));

test('Local selection rejects unprobed, unloaded, remote and unsupported controls with no hosted fallback', async () => fixture(async f => {
    enableLocal(f);
    const start = () => f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), false);
    const local = f.registry.models[1];
    local.capabilities.agentExecution.source = 'unknown';
    await assert.rejects(start(), /ineligible/);
    local.capabilities.agentExecution.source = 'adapter-known';
    f.registry.loadedLocalModels.length = 0;
    await assert.rejects(start(), /loaded context/);
    f.registry.loadedLocalModels.push({ connectionId: 'local-1', providerModelKey: 'local-model', contextWindowTokens: 8192 });
    f.registry.connections[1].config.endpoint = 'http://remote.example/v1';
    await assert.rejects(start(), /localhost/);
    f.registry.connections[1].config.endpoint = 'http://127.0.0.1:1234/v1';
    local.locality = 'hosted';
    await assert.rejects(start(), /Local execution adapter/);
    assert.equal(f.adapter.starts.length, 0);
    assert.equal((f as any).localAdapter.starts.length, 0);
    assert.deepEqual(await f.store.listRuns(f.root), []);
}, { kind: 'exact', connectionId: 'local-1', modelId: 'local-model' }));

test('stop before effects cancels and rejects a competing start', async () => fixture(async f => {
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true), /already active/);
    const second = new AgentRuntimeBackend(f.store, { notifyAgentStateChanged() {} }, f.runtime);
    const secondHandle = (await second.attach(pathToFileURL(f.root).href)).projectHandle;
    await assert.rejects(second.start(secondHandle, pathToFileURL(f.root).href, 'task-1', grant(), true), /already active/);
    second.dispose();
    const stopped = await f.backend.stop(f.handle, run.id);
    assert.equal(stopped.status, 'cancelled');
    assert.equal(f.adapter.cancels, 1);
    assert.ok((await f.store.readEvents(f.root, run.id, 0, 20)).events.some(item => item.status === 'cancelling'));
}));

test('post-effect stop preserves workspace bytes and recorded file evidence', async () => fixture(async f => {
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    await writeFile(join(f.adapter.starts[0].executionRoot, 'edited.txt'), 'changed');
    f.adapter.onEvent!({ kind: 'file-changed', path: 'edited.txt', summary: 'provider payload' });
    const stopped = await f.backend.stop(f.handle, run.id);
    assert.equal(stopped.status, 'cancelled');
    assert.deepEqual(stopped.changedFiles, []);
    assert.equal(stopped.candidateDelta?.effects[0]?.kind, 'create');
    await assert.rejects(readFile(join(f.root, 'edited.txt')), { code: 'ENOENT' });
}));

test('one denied candidate deletion blocks all project promotion and persists the decision', async () => fixture(async f => {
    const originalBoot = await readFile(join(f.root, 'BOOT.md'), 'utf8');
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    const work = f.adapter.starts[0].executionRoot;
    await writeFile(join(work, 'candidate.ts'), 'candidate');
    await rm(join(work, 'BOOT.md'));
    f.adapter.onEvent!({ kind: 'file-changed', path: 'candidate.ts', summary: 'provider claims success' });
    f.adapter.complete();
    const done = await terminal(f.store, f.root, run.id);
    assert.equal(done.status, 'failed');
    assert.equal(done.outcome?.code, 'authority-denied');
    assert.equal(done.candidateDelta?.effects.some(effect => effect.kind === 'delete' && effect.path === 'BOOT.md'), true);
    assert.equal(done.candidateReview, undefined);
    assert.deepEqual(done.appliedFiles, undefined);
    assert.deepEqual(done.changedFiles, []);
    assert.equal(await readFile(join(f.root, 'BOOT.md'), 'utf8'), originalBoot);
    await assert.rejects(readFile(join(f.root, 'candidate.ts')), { code: 'ENOENT' });
    assert.equal((await new AgentStore().readRun(f.root, run.id))?.candidateDelta?.effects.length, 2);
}));

test('provider failure after output and authority denial terminate without fallback', async () => fixture(async f => {
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    f.adapter.onEvent!({ kind: 'agent-message', summary: 'output' });
    f.adapter.fail();
    assert.equal((await terminal(f.store, f.root, run.id)).status, 'failed');
    assert.equal(f.adapter.starts.length, 1);
    const second = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    f.adapter.onEvent!({ kind: 'provider-event', summary: 'Pi Work tool stopped at request-parse' });
    f.adapter.onEvent!({ kind: 'authority-denied', summary: 'secret authority detail' });
    const denied = await terminal(f.store, f.root, second.id);
    assert.equal(denied.status, 'failed');
    assert.equal(denied.outcome?.code, 'authority-denied');
    const events = (await f.store.readEvents(f.root, second.id, 0, 20)).events;
    assert.ok(events.some(event => event.summary === 'Pi Work tool stopped at request-parse'));
    assert.ok(events.every(event => !event.summary.includes('secret authority detail')));
    assert.equal(f.adapter.starts.length, 2);
    assert.equal(f.adapter.cancels, 1);
}));

test('failed terminal persistence is surfaced and keeps the active owner through reconnect', async () => fixture(async f => {
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    const update = f.store.updateRun.bind(f.store);
    (f.store as any).updateRun = async (root: string, expected: any, next: any) => {
        if (['completed', 'cancelled', 'failed', 'interrupted'].includes(next.status))
            throw new Error('fixture terminal write failed');
        return update(root, expected, next);
    };
    f.adapter.fail();
    await assert.rejects(f.runtime.waitForRun(f.root, run.id), /fixture terminal write failed/u);
    assert.equal(f.runtime.activeRunId(f.root), run.id);
    const before = await readFile(join(f.root, '.dope/agent/runs', run.id, 'run.json'), 'utf8');
    const second = new AgentRuntimeBackend(f.store, { notifyAgentStateChanged() {} }, f.runtime);
    try { await second.attach(pathToFileURL(f.root).href); } finally { second.dispose(); }
    assert.equal(await readFile(join(f.root, '.dope/agent/runs', run.id, 'run.json'), 'utf8'), before);
    assert.equal((await f.store.readTranscript(f.root, run.id, 0, 100)).entries.filter(
        entry => entry.kind === 'marker' && entry.code === 'run-ended').length, 0);
}));

test('adapter startup failure leaves a single failed run with selected provenance', async () => fixture(async f => {
    f.adapter.start = async (_request: any): Promise<any> => { throw new Error('private provider detail'); };
    await assert.rejects(f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true),
        /private provider detail/);
    const runs = await f.store.listRuns(f.root);
    assert.equal(runs.length, 1);
    assert.equal(runs[0].status, 'failed');
    assert.equal(runs[0].provenance?.modelId, 'model-1');
    assert.ok(!JSON.stringify(runs[0]).includes('private provider detail'));
}));

test('runtime disposal terminates the owned adapter process and records terminal truth', async () => fixture(async f => {
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    await f.runtime.dispose();
    assert.equal(f.adapter.disposals, 1);
    assert.ok(['cancelled', 'interrupted', 'failed'].includes((await terminal(f.store, f.root, run.id)).status));
}));

test('Stop still interrupts when the cancelling write fails', async () => fixture(async f => {
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    const original = f.store.updateRun.bind(f.store);
    (f.store as any).updateRun = (root: string, expected: any, next: any) =>
        next.status === 'cancelling' ? Promise.reject(new Error('storage failure')) : original(root, expected, next);
    await assert.rejects(f.backend.stop(f.handle, run.id), /process stopped/);
    assert.equal(f.adapter.cancels, 1);
    assert.equal((await terminal(f.store, f.root, run.id)).status, 'interrupted');
}));

test('failed adapter interrupt invokes dedicated process termination', async () => fixture(async f => {
    let terminate = 0;
    f.adapter.start = async () => {
        let reject!: (error: Error) => void;
        const result = new Promise<void>((_resolve, fail) => { reject = fail; });
        return { result, cancel: async () => { throw new Error('interrupt unavailable'); },
            terminate: () => { terminate++; reject(new Error('process terminated')); } };
    };
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    const stopped = await f.backend.stop(f.handle, run.id);
    assert.equal(terminate, 1);
    assert.equal(stopped.status, 'interrupted');
}));

test('execution-root command cwd survives durable transcript storage and completion', async () => fixture(async f => {
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, 'task-1', grant(), true);
    f.adapter.onEvent!({ kind: 'command-started', commandId: 'root-command', command: 'printf hello',
        cwd: '.', summary: 'started' });
    f.adapter.onEvent!({ kind: 'command-completed', commandId: 'root-command', command: 'printf hello',
        cwd: '.', exitCode: 0, status: 'completed', output: 'hello', summary: 'completed' });
    f.adapter.complete();
    const done = await terminal(f.store, f.root, run.id);
    assert.equal(done.status, 'blocked');
    assert.notEqual(done.outcome?.code, 'authority-denied');
    const transcript = await f.store.readTranscript(f.root, run.id, 0, 100);
    const command = transcript.entries.find(entry => entry.kind === 'command');
    assert.equal(command?.cwd, '.');
    assert.equal(command?.status, 'completed');
    assert.equal(command?.output, 'hello');
}));

test('provider command evidence never substitutes for Dope-owned required validation', async () => fixture(async f => {
    const task = { ...baseTask(), id: 'task-validation', completion: { validation: [
        { kind: 'test', label: 'unit', command: 'node --test' } ], requireValidationPass: true } };
    await f.backend.createTask(f.handle, task as any);
    const accepted = { ...grant(), id: 'grant-validation', taskId: task.id };
    const first = await f.backend.start(f.handle, pathToFileURL(f.root).href, task.id, accepted, true);
    f.adapter.onEvent!({ kind: 'command-started', commandId: 'one', command: 'node --test', summary: 'started' });
    f.adapter.onEvent!({ kind: 'command-completed', commandId: 'one', exitCode: 0, summary: 'completed' });
    f.adapter.complete();
    const passed = await terminal(f.store, f.root, first.id);
    assert.equal(passed.status, 'blocked');
    assert.equal(passed.validationResults[0].status, 'passed');
    assert.equal(passed.validationResults[0].owner, 'dope');
    assert.equal(f.validation.calls.length, 1);
    assert.deepEqual(passed.commandEvidence?.[0].matchedTargets, ['unit']);
    assert.equal(passed.commandEvidence?.[0].exitCode, 0);
    await rejectHeldDirect(f, passed);
    await released(f.runtime, f.root);
    const second = await f.backend.start(f.handle, pathToFileURL(f.root).href, task.id, accepted, true);
    f.adapter.onEvent!({ kind: 'command-started', commandId: 'two', command: 'echo narrated success', summary: 'started' });
    f.adapter.onEvent!({ kind: 'command-completed', commandId: 'two', exitCode: 0, summary: 'completed' });
    f.adapter.complete();
    const unmatched = await terminal(f.store, f.root, second.id);
    assert.equal(unmatched.status, 'blocked');
    assert.equal(f.validation.calls.length, 2);
    assert.deepEqual(unmatched.commandEvidence?.[0].matchedTargets, []);
    await rejectHeldDirect(f, unmatched);
    await released(f.runtime, f.root);
    const third = await f.backend.start(f.handle, pathToFileURL(f.root).href, task.id, accepted, true);
    f.validation.nextStatus = 'failed';
    f.adapter.onEvent!({ kind: 'command-started', commandId: 'three', command: 'node --test', summary: 'started' });
    f.adapter.onEvent!({ kind: 'command-completed', commandId: 'three', exitCode: 1, summary: 'failed' });
    f.adapter.complete();
    const failed = await terminal(f.store, f.root, third.id);
    assert.equal(failed.validationResults[0].status, 'failed');
    assert.equal(failed.status, 'failed');
    assert.deepEqual(failed.commandEvidence?.[0].matchedTargets, ['unit']);
    await released(f.runtime, f.root);
    f.validation.nextStatus = 'passed';
    const fourth = await f.backend.start(f.handle, pathToFileURL(f.root).href, task.id, accepted, true);
    f.adapter.onEvent!({ kind: 'command-started', commandId: 'four', command: "/bin/bash -lc 'node --test'", summary: 'started' });
    f.adapter.onEvent!({ kind: 'command-completed', commandId: 'four', exitCode: 0, summary: 'completed' });
    f.adapter.complete();
    const wrapped = await terminal(f.store, f.root, fourth.id);
    assert.equal(wrapped.status, 'blocked');
    assert.deepEqual(wrapped.commandEvidence?.[0].matchedTargets, ['unit']);
    await rejectHeldDirect(f, wrapped);
    await released(f.runtime, f.root);
    const fifth = await f.backend.start(f.handle, pathToFileURL(f.root).href, task.id, accepted, true);
    f.adapter.onEvent!({ kind: 'command-started', commandId: 'five',
        command: '/bin/bash -lc node --test; echo extra', summary: 'started' });
    f.adapter.onEvent!({ kind: 'command-completed', commandId: 'five', exitCode: 0, summary: 'completed' });
    f.adapter.complete();
    const extended = await terminal(f.store, f.root, fifth.id);
    assert.equal(extended.status, 'blocked');
    assert.deepEqual(extended.commandEvidence?.[0].matchedTargets, []);
}));

test('frozen candidate mutation after Dope validation blocks authoritative promotion', async () => fixture(async f => {
    const task = { ...baseTask(), id: 'task-frozen', completion: { validation: [
        { kind: 'test', label: 'unit', command: 'npm run check' } ], requireValidationPass: true } };
    await f.backend.createTask(f.handle, task as any);
    const accepted = { ...grant(), id: 'grant-frozen', taskId: task.id };
    const original = f.validation.run.bind(f.validation);
    f.validation.run = async (input: any, persist: any) => {
        const result = await original(input, persist);
        await writeFile(join(input.candidateRoot, 'after-validation.txt'), 'changed');
        return result;
    };
    const run = await f.backend.start(f.handle, pathToFileURL(f.root).href, task.id, accepted, true);
    await writeFile(join(f.adapter.starts[0].executionRoot, 'proposed.txt'), 'candidate');
    f.adapter.complete();
    const done = await terminal(f.store, f.root, run.id);
    assert.equal(done.status, 'failed');
    assert.equal(done.outcome?.code, 'validation-failed');
    assert.equal(done.validationResults[0].status, 'passed');
    assert.equal(done.authorityDecision, undefined);
    await assert.rejects(readFile(join(f.root, 'proposed.txt')), { code: 'ENOENT' });
}));

test('fresh backend attach reconciles orphaned running and cancelling runs without resuming', async () => fixture(async f => {
    const basis = await captureGitBasis(f.root);
    for (const [id, status] of [['orphan-running', 'running'], ['orphan-cancelling', 'cancelling']] as const) {
        const pending: any = { version: 1, id, taskId: 'task-1', status: 'pending', grantId: 'grant-1',
            grantRevision: 0, requestedPolicy: { kind: 'follow-coding-agent' }, projectRoot: '.',
            createdAt: now, basis, executionWorkspace: { id: `workspace-${id}`, basisHead: basis.head },
            changedFiles: [], validationResults: [] };
        await f.store.createRun(f.root, pending);
        const running = await f.store.updateRun(f.root, pending, { ...pending, status: 'running', startedAt: now,
            recovery: { adapterId: 'fake-codex', handle: 'thread-1' } });
        if (status === 'cancelling') await f.store.updateRun(f.root, running, { ...running, status });
    }
    const terminalPending: any = { version: 1, id: 'terminal-unchanged', taskId: 'task-1', status: 'pending',
        grantId: 'grant-1', grantRevision: 0, requestedPolicy: { kind: 'follow-coding-agent' },
        projectRoot: '.', createdAt: now, basis, changedFiles: [], validationResults: [] };
    await f.store.createRun(f.root, terminalPending);
    const terminalRunning = await f.store.updateRun(f.root, terminalPending, { ...terminalPending,
        status: 'running', startedAt: now });
    const terminalBefore = await f.store.updateRun(f.root, terminalRunning, { ...terminalRunning,
        status: 'completed', endedAt: now });
    const freshAdapter = new FakeAdapter();
    const fresh = new AgentExecutionRuntime(f.store, f.routing as any,
        { inventory: async () => { throw new Error('must not resolve'); } } as any,
        new Map([['codex', freshAdapter as any]]));
    const backend = new AgentRuntimeBackend(f.store, { notifyAgentStateChanged() {} }, fresh);
    try {
        await backend.attach(pathToFileURL(f.root).href);
        for (const id of ['orphan-running', 'orphan-cancelling']) {
            const run = await f.store.readRun(f.root, id);
            assert.equal(run?.status, 'interrupted');
            assert.deepEqual(run?.changedFiles, []);
            assert.equal(run?.recovery?.handle, 'thread-1');
            assert.equal(run?.finalGit?.headChanged, false);
            assert.ok((await f.store.readEvents(f.root, id, 0, 10)).events.some(event => event.status === 'interrupted'));
        }
        await assert.rejects(readFile(join(f.root, 'partial.txt')), { code: 'ENOENT' });
        assert.equal(freshAdapter.starts.length, 0);
        assert.deepEqual(await f.store.readRun(f.root, 'terminal-unchanged'), terminalBefore);
        await backend.attach(pathToFileURL(f.root).href);
        assert.equal((await f.store.readEvents(f.root, 'orphan-running', 0, 10)).events.length, 1);
    } finally { backend.dispose(); await fresh.dispose(); }
}));
