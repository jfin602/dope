import type { AgentMapImpact, AgentRun, AgentSteeringRequest, AgentSteeringState, AgentTask, WorkSession,
    AgentRunEvent, AgentTranscriptEntry, AgentTaskSequence, ProposedAction } from '@dope/agent-core';
import type { AgentRuntimeService, DirectWorkReview, WorkGitChanges } from '@dope/contracts/lib/agent-runtime-service';
import type { WorkMCPObservationScope } from '@dope/agent-core/lib/authority';
import type { CandidateResumePreview, WorktreeReview } from '@dope/contracts/lib/agent-runtime-service';
import { createDefaultExecutionGrant, createMCPObservationExecutionGrant, makeWorkToolSelection,
    parseAgentTask, parseExecutionGrant, sourceBasisId, verifiedNoEffectWorkSegment } from '@dope/agent-core';
import type { EffectKind } from '@dope/agent-core/lib/authority';
import { WORK_TOOL_CATALOG, WORK_TOOL_CATALOG_REVISION, type WorkToolId } from '@dope/agent-core/lib/work-tool-selection';
import { PhaseStackController } from './phase-stack-controller';
import type { WorkSelection } from './shared-panel-state';
import type { AgentTarget } from './agent-run-controller';
import { hasApprovedWorkCommand, type WorkToolPreferences } from './work-tool-preferences';

export function compactWorkTitle(objective: string): string {
    const normalized = objective.replace(/\s+/g, ' ').trim();
    const words = normalized.split(' ');
    const prefix = words.slice(0, 8).join(' ');
    return words.length > 8 ? `${prefix}…` : prefix;
}

export function directBatchRevertPaths(review: DirectWorkReview): string[] {
    const pending = review.files.filter(file => !file.reverted);
    return pending.some(file => !file.conflict) ? pending.map(file => file.path) : [];
}

export function workTitle(selection: WorkSelection, run?: AgentRun, task?: AgentTask,
    sequence?: AgentTaskSequence): string {
    if (selection.kind === 'sequence') return sequence?.stack.folderName ?? 'Prompt Stack';
    if (run) return task ? compactWorkTitle(task.objective) : `Work - ${run.id.slice(0, 8)}`;
    return task ? compactWorkTitle(task.objective) : `Work - ${selection.id.slice(0, 8)}`;
}

/** Only saved owner state supplies these claims; agent prose is never validation evidence. */
export function workRunOverview(run: AgentRun, task?: AgentTask): { state: string; validation: string; next: string } {
    const reverted = new Set(run.directReverts?.filter(item => item.result === 'reverted').map(item => item.path));
    const directCount = run.directApplied?.filter(item => item.result === 'applied' && !reverted.has(item.path)).length ??
        run.appliedFiles?.filter(path => !reverted.has(path)).length ?? 0;
    const review = workReviewState(run, task);
    const required = task?.completion.validation ?? [];
    const results = run.candidateReview && !run.reviewDecision ? run.candidateReview.validation : run.validationResults;
    const matching = required.map(target => results.find(result =>
        result.owner === 'dope' && result.kind === target.kind && result.label === target.label &&
        (!run.candidateReview || result.candidateFingerprint === run.candidateReview.candidateFingerprint)));
    const passed = required.length > 0 && matching.every(result => result?.status === 'passed');
    const failed = matching.some(result => result?.status === 'failed');
    const validation = failed ? 'Required validation failed' : passed ? 'Required validation passed' :
        required.length ? 'Required validation has not passed' : 'No validation command requested';
    const state = review === 'pending' ? 'Candidate held for review; no changes applied' :
        review === 'accepted' ? `Candidate accepted; ${run.appliedFiles?.length ?? 0} ` +
            `file${run.appliedFiles?.length === 1 ? '' : 's'} applied` :
        review === 'rejected' ? 'Candidate rejected; no changes applied' :
        run.executionMode === 'direct' && run.status === 'running' ? 'Running; edits appear in the project as they occur' :
        run.executionMode === 'direct' && run.status === 'completed' ?
            `Finished; ${directCount} agent file${directCount === 1 ? '' : 's'} applied` :
        run.executionMode === 'direct' && run.status === 'cancelled' ?
            `Stopped; ${directCount} agent file${directCount === 1 ? '' : 's'} remain applied` :
        run.executionMode === 'direct' && ['failed', 'interrupted'].includes(run.status) && directCount > 0 ?
            `Partial; ${directCount} agent file${directCount === 1 ? '' : 's'} remain applied after ${run.status}` :
        run.status === 'completed' ? 'Agent run completed; review and qualification remain separate' :
        `Agent run ${run.status}`;
    const next = run.executionMode === 'direct' ? 'Review Changes, validation and source conflicts before continuing or reverting.' :
        review === 'pending' ? workReviewCanAccept(run, task) ?
        'Review the candidate diff, then accept or reject it.' :
        'Inspect required validation before deciding; acceptance is unavailable.' :
        review === 'stale' ? 'Refresh Work and inspect the changed source before another decision.' :
        review === 'accepted' ? 'Inspect the checkpoint and Planning Map; qualification is a separate decision.' :
        review === 'rejected' ? 'Return to the Prompt Stack to revise or continue safely.' :
        run.status === 'failed' || run.status === 'blocked' ? 'Inspect run diagnostics and the transcript before retrying.' :
        run.status === 'running' ? 'Wait for the run or use Stop Work if available.' :
        'Inspect the transcript and validation before continuing.';
    return { state, validation, next };
}

export function workManualGateReady(sequence: AgentTaskSequence): boolean {
    return sequence.status === 'waiting-manual' &&
        sequence.stack.entries[sequence.currentEntryNumber - 1]?.execution === 'manual-gate';
}

/** Read-only projection. Action flags must come from the existing controller eligibility checks;
 * this model never grants permission or dispatches an operation. */
export interface WorkViewInput {
    selection: WorkSelection;
    task?: AgentTask;
    run?: AgentRun;
    sequence?: AgentTaskSequence;
    projectId?: string;
    eligible?: Partial<Record<WorkViewAction, boolean>>;
}
export type WorkViewAction = 'start' | 'stop' | 'review-candidate' | 'accept-candidate' |
    'reject-candidate' | 'continue-dirty' | 'verify-checkpoint' | 'verify-manual-gate' | 'reconcile';
export type WorkValidationState = 'passed' | 'failed' | 'not-run' | 'unavailable' | 'unknown';
export interface WorkViewModel {
    title: string;
    origin: 'direct' | 'work-item' | 'prompt-stack' | 'unknown';
    status: string;
    next: string;
    current?: { number: number; total: number; execution: 'agent-task' | 'manual-gate' };
    steps: { number: number; title: string; execution: 'agent-task' | 'manual-gate';
        checkpoint: 'verified' | 'pending'; sha?: string }[];
    runState: AgentRun['status'] | 'not-started' | 'unknown';
    validation: WorkValidationState;
    candidate: 'none' | 'held' | 'accepted' | 'rejected' | 'stale' | 'unknown';
    promotion: 'applied' | 'held' | 'not-applicable' | 'unknown';
    checkpoint: 'verified' | 'pending' | 'not-applicable';
    qualification: 'unknown';
    blockedReason?: AgentTaskSequence['blockedReason'];
    gateMessage?: string;
    actions: WorkViewAction[];
}

function requiredValidation(task?: AgentTask, run?: AgentRun): WorkValidationState {
    if (!task || !run || !task.completion.requireValidationPass || !task.completion.validation.length)
        return 'unknown';
    const results = run.candidateReview && !run.reviewDecision ? run.candidateReview.validation : run.validationResults;
    const relevant = task.completion.validation.map(target => results.find(result =>
        result.owner === 'dope' && result.kind === target.kind && result.label === target.label &&
        (!run.candidateReview || result.candidateFingerprint === run.candidateReview.candidateFingerprint)));
    if (relevant.some(result => result?.status === 'failed')) return 'failed';
    if (relevant.every(result => result?.status === 'passed')) return 'passed';
    if (relevant.some(result => result && ['skipped', 'cancelled', 'not-started'].includes(result.status) && result.reason))
        return 'unavailable';
    return 'not-run';
}

export function selectWorkView(input: WorkViewInput): WorkViewModel {
    const { selection, sequence } = input;
    const sequenceIdentity = selection.kind === 'sequence' && sequence?.id === selection.id;
    const runIdentity = input.run && (selection.kind === 'run' ? input.run.id === selection.id :
        sequenceIdentity ? sequence.runIds?.includes(input.run.id) && sequence.taskId === input.run.taskId : false);
    const run = runIdentity ? input.run : undefined;
    const task = input.task && (selection.kind === 'task' ? input.task.id === selection.id :
        run ? input.task.id === run.taskId : sequenceIdentity && sequence.taskId === input.task.id) &&
        (!input.projectId || !input.task.projectId || input.task.projectId === input.projectId) &&
        (!run || !run.projectId || run.projectId === input.task.projectId) ? input.task : undefined;
    const saved = sequenceIdentity ? sequence : undefined;
    const identityValid = selection.kind === 'sequence' ? !!saved : selection.kind === 'run' ? !!run && !!task : !!task;
    const steps = saved?.stack.entries.map(entry => {
        const proof = saved.checkpoints.find(checkpoint => checkpoint.entryNumber === entry.number && !!checkpoint.sha);
        return { number: entry.number, title: entry.title, execution: entry.execution,
            checkpoint: proof ? 'verified' as const : 'pending' as const, sha: proof?.sha };
    }) ?? [];
    const entry = saved?.stack.entries[saved.currentEntryNumber - 1];
    const current = entry ? { number: entry.number, total: steps.length, execution: entry.execution } : undefined;
    const origin = saved ? 'prompt-stack' : task?.origin.kind === 'work-item' ? 'work-item' :
        task?.origin.kind === 'direct' ? 'direct' : 'unknown';
    const title = saved?.stack.folderName ?? task?.objective ?? 'Work unavailable';
    const validation = requiredValidation(task, run);
    const review = workReviewState(run, task);
    const candidate = review === 'pending' ? 'held' : review === 'accepted' || review === 'rejected' || review === 'stale' ? review :
        run?.candidateDelta ? 'unknown' : 'none';
    const promotion = run?.executionMode === 'direct' ? run.directApplied?.some(item => item.result === 'applied') ||
        run.appliedFiles?.length ? 'applied' : 'not-applicable' :
        candidate === 'held' || candidate === 'stale' || candidate === 'rejected' ? 'held' :
        candidate === 'accepted' ? run?.status === 'completed' && Array.isArray(run.appliedFiles) ? 'applied' : 'unknown' :
        'not-applicable';
    const checkpoint = saved ? saved.checkpoints.some(proof => proof.entryNumber === saved.currentEntryNumber && !!proof.sha) ?
        'verified' : 'pending' : 'not-applicable';
    const actions: WorkViewAction[] = [];
    const add = (action: WorkViewAction, allowed: boolean) => {
        if (identityValid && allowed && input.eligible?.[action] === true) actions.push(action);
    };
    add('start', !!task && !run && (!saved || saved.status === 'ready' || saved.status === 'blocked'));
    add('stop', !!run && run.status === 'running' && (!saved || saved.status === 'running'));
    add('review-candidate', candidate === 'held');
    add('accept-candidate', candidate === 'held' && workReviewCanAccept(run, task));
    add('reject-candidate', candidate === 'held');
    add('continue-dirty', !!saved && ['dirty-acceptance-required', 'worktree-drift'].includes(saved.blockedReason ?? ''));
    add('verify-checkpoint', !!saved && ['checkpoint-pending', 'checkpoint-failed'].includes(saved.blockedReason ?? ''));
    add('verify-manual-gate', !!saved && workManualGateReady(saved));
    add('reconcile', !!saved && saved.status !== 'running' && saved.status !== 'completed');
    let status = 'Ready to start';
    let next = 'Review Work before starting.';
    if (!identityValid) { status = 'Work unavailable'; next = 'Refresh Work and check the selected project.'; }
    else if (saved?.blockedReason && ['source-drift', 'head-drift', 'worktree-drift', 'git-history',
        'checkpoint-mismatch'].includes(saved.blockedReason)) {
        status = 'Project changed—review'; next = 'Inspect the source and reconcile before continuing.';
    } else if (saved?.blockedReason === 'dirty-acceptance-required') {
        status = 'Needs authorization'; next = 'Review the changed files before continuing.';
    } else if (candidate === 'held') {
        status = 'Candidate ready for review'; next = 'Inspect the candidate and required validation before deciding.';
    } else if (saved && ['checkpoint-pending', 'checkpoint-failed'].includes(saved.blockedReason ?? '')) {
        status = 'Checkpoint needs verification'; next = 'Inspect the Git checkpoint evidence.';
    } else if (run?.executionMode === 'direct' && run.status === 'cancelled') {
        status = 'Stopped'; next = 'Review the applied changes and validation before another segment.';
    } else if (run?.executionMode === 'direct' && ['failed', 'interrupted'].includes(run.status) &&
        (run.directApplied?.some(item => item.result === 'applied') || !!run.appliedFiles?.length)) {
        status = 'Partial'; next = 'Review applied changes and unresolved effects.';
    } else if (run?.executionMode === 'direct' && run.status === 'completed') {
        status = 'Finished'; next = validation === 'failed' ?
            'Required validation failed. Review Changes and the applied source.' :
            'Review Changes and the saved validation.';
    } else if (validation === 'failed') {
        status = 'Validation failed'; next = 'Inspect the failed check and preserve its evidence.';
    } else if (run && ['blocked', 'failed', 'interrupted', 'cancelled'].includes(run.status)) {
        status = run.executionMode === 'direct' ?
            run.status === 'interrupted' ? 'Interrupted' : run.status === 'failed' ? 'Failed' : 'Work needs review' :
            'Work needs review';
        next = 'Inspect the run diagnostics.';
    } else if (validation === 'unavailable' || validation === 'not-run' && run && run.status !== 'running') {
        status = validation === 'unavailable' ? 'Validation unavailable' : 'Validation not run';
        next = 'Inspect the required check before continuing.';
    } else if (saved?.status === 'waiting-manual') {
        status = 'Manual review needed'; next = 'Review the manual gate and its source evidence.';
    } else if (run?.status === 'running' && (!saved || saved.status === 'running')) {
        status = current ? `Running P${current.number} of ${current.total}` : 'Running';
        next = 'Inspect current activity.';
    } else if (run?.status === 'running' || saved?.status === 'running') {
        status = 'Status needs review'; next = 'Refresh Work to reconcile run and sequence state.';
    } else if (saved?.status === 'completed' && saved.stack.entries.every(step =>
        step.execution === 'manual-gate' || steps.find(item => item.number === step.number)?.checkpoint === 'verified') &&
        validation === 'passed') {
        status = 'Completed with evidence'; next = 'Inspect the saved checkpoints and qualification record.';
    } else if (!saved && run?.status === 'completed' && validation === 'passed' &&
        (task?.reviewPolicy?.kind !== 'required' || promotion === 'applied')) {
        status = run.executionMode === 'direct' ? 'Finished' : 'Completed with evidence';
        next = run.executionMode === 'direct' ? 'Review Changes and the saved validation.' :
            'Inspect the saved validation and decision.';
    } else if (saved?.status === 'blocked' || saved?.status === 'interrupted') {
        status = 'Work needs review'; next = 'Inspect the saved blocker and reconcile if available.';
    } else if (run?.status === 'completed' || saved?.status === 'completed') {
        status = 'Agent finished'; next = 'Inspect validation, checkpoint and manual qualification separately.';
    }
    return { title, origin, status, next, current, steps, runState: run?.status ??
        (saved?.status === 'running' ? 'unknown' : 'not-started'), validation, candidate, checkpoint,
        promotion, qualification: 'unknown', blockedReason: saved?.blockedReason, gateMessage: saved?.gateMessage, actions };
}

export interface WorkRow {
    selection: WorkSelection;
    title: string;
    fullTitle?: string;
    status: string;
    activity: string;
    updatedAt: string;
    running: boolean;
    stack?: string;
    elapsedMs?: number;
    startedAt?: string;
    endedAt?: string;
}

export function workReviewState(run?: AgentRun, task?: AgentTask, busy = false):
    'pending' | 'busy' | 'stale' | 'accepted' | 'rejected' | 'unavailable' {
    if (!run?.candidateReview || !task || !['direct', 'work-item', 'phase-stack'].includes(task.origin.kind) ||
        task.reviewPolicy?.kind !== 'required' || task.id !== run.taskId || task.projectId !== run.projectId) return 'unavailable';
    if (run.reviewDecision) return run.reviewDecision.kind === 'accept' ? 'accepted' : 'rejected';
    if (busy) return 'busy';
    if (run.status !== 'blocked' || run.candidateReview.state !== 'ready' || !run.basis ||
        !sourceBasisId(run.basis) ||
        run.candidateReview.candidateFingerprint !== run.candidateFingerprint || !run.candidateDelta ||
        run.candidateReview.changedPaths.some((path, index) => path !== run.candidateDelta?.effects[index]?.path) ||
        run.candidateReview.changedPaths.length !== run.candidateDelta.effects.length) return 'stale';
    return 'pending';
}

export function workReviewCanAccept(run?: AgentRun, task?: AgentTask): boolean {
    if (workReviewState(run, task) !== 'pending' || !run?.candidateReview || !task) return false;
    return task.completion.validation.every(target => run.candidateReview!.validation.some(result =>
        result.owner === 'dope' && result.kind === target.kind && result.label === target.label &&
        result.status === 'passed' && result.candidateFingerprint === run.candidateReview!.candidateFingerprint));
}

/** A sequence is one Work session; its child tasks and runs are details of that session. */
export function workRows(tasks: AgentTask[], runs: AgentRun[], sequences: AgentTaskSequence[], now = Date.now()):
    { running: WorkRow[]; history: WorkRow[] } {
    const tasksById = new Map(tasks.map(task => [task.id, task]));
    const runsById = new Map(runs.map(run => [run.id, run]));
    const childTasks = new Set<string>();
    const childRuns = new Set<string>();
    const rows: WorkRow[] = [];
    for (const sequence of sequences) {
        if (sequence.taskId) childTasks.add(sequence.taskId);
        for (const checkpoint of sequence.checkpoints) {
            if (checkpoint.taskId) childTasks.add(checkpoint.taskId);
            if (checkpoint.runId) childRuns.add(checkpoint.runId);
        }
        for (const id of sequence.runIds ?? []) childRuns.add(id);
        const current = sequence.stack.entries[sequence.currentEntryNumber - 1];
        const currentRunId = sequence.runIds?.at(-1);
        const run = currentRunId ? runsById.get(currentRunId) : undefined;
        const running = sequence.status === 'running' && run?.status === 'running';
        rows.push({ selection: { kind: 'sequence', id: sequence.id },
            title: sequence.stack.folderName,
            status: sequence.status === 'running' && !running ? run?.status ?? 'pending' : sequence.status,
            activity: current ? `P${current.number} · ${current.title}` :
                sequence.status === 'completed' ? 'All prompt entries complete' : 'Prompt Stack',
            updatedAt: sequence.updatedAt, running, stack: `${sequence.stack.folderName} · P${Math.min(sequence.currentEntryNumber,
                sequence.stack.entries.length)} of ${sequence.stack.entries.length}`,
            elapsedMs: running && run?.startedAt ? Math.max(0, now - Date.parse(run.startedAt)) : undefined,
            startedAt: run?.startedAt, endedAt: run?.endedAt });
    }
    for (const run of runs) {
        if (childRuns.has(run.id)) continue;
        const task = tasksById.get(run.taskId);
        rows.push({ selection: { kind: 'run', id: run.id },
            title: workTitle({ kind: 'run', id: run.id }, run, task), fullTitle: task?.objective, status: run.status,
            activity: run.outcome?.summary ?? run.commandEvidence?.at(-1)?.commandSummary ??
                run.changeSummary?.summary ?? (run.status === 'running' ? 'Agent working' : `Run ${run.status}`),
            updatedAt: run.endedAt ?? run.startedAt ?? run.createdAt, running: run.status === 'running',
            elapsedMs: run.status === 'running' && run.startedAt ? Math.max(0, now - Date.parse(run.startedAt)) : undefined,
            startedAt: run.startedAt, endedAt: run.endedAt });
    }
    for (const task of tasks) {
        if (childTasks.has(task.id) || task.origin.kind === 'phase-stack' || runs.some(run => run.taskId === task.id)) continue;
        rows.push({ selection: { kind: 'task', id: task.id }, title: compactWorkTitle(task.objective),
            fullTitle: task.objective, status: 'pending',
            activity: 'Awaiting execution', updatedAt: task.createdAt, running: false });
    }
    rows.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.title.localeCompare(b.title));
    return { running: rows.filter(row => row.running), history: rows.filter(row => !row.running) };
}

export class WorkSelectionController {
    readonly phase: PhaseStackController;
    project?: string;
    handle?: string;
    attachState: 'idle' | 'loading' | 'attached' | 'unavailable' = 'idle';
    selectionState: 'idle' | 'loading' | 'attached' | 'unavailable' | 'not-found' = 'idle';
    tasks: AgentTask[] = [];
    runs: AgentRun[] = [];
    selectedRun?: AgentRun;
    directReview?: DirectWorkReview;
    directReviewError = '';
    directReviewBusy = false;
    gitChanges?: WorkGitChanges;
    gitChangesError = '';
    private gitChangesBusy = false;
    private lastGitChangesAt = 0;
    session?: WorkSession;
    sessionBusy = false;
    sessionError = '';
    followUpOpen = false;
    followUpMode: 'direct' | 'isolated' = 'direct';
    followUpInstructions = '';
    followUpAccepted = false;
    followUpRecoveryDiscardAccepted = false;
    followUpBusy = false;
    followUpDirtyReview?: WorktreeReview;
    followUpError = '';
    followUpTargets: AgentTarget[] = [];
    followUpTarget?: AgentTarget;
    followUpTargetsBusy = false;
    followUpTargetReason = '';
    private followUpTargetsEpoch = 0;
    followUpToolIds: WorkToolId[] = [];
    followUpPermissions?: Record<EffectKind, boolean>;
    private readonly pendingSessionMessages = new Map<string, { id: string; text: string }>();
    get sessionRetryText(): string {
        return this.session ? this.pendingSessionMessages.get(this.session.id)?.text ?? '' : '';
    }
    get sessionRetryId(): string {
        return this.session ? this.pendingSessionMessages.get(this.session.id)?.id ?? '' : '';
    }
    selectedTask?: AgentTask;
    resumePreview?: CandidateResumePreview;
    resumeOpen = false;
    resumeAccepted = false;
    resumeHostedAuthorized = false;
    resumeBusy = false;
    resumeTarget?: AgentTarget;
    transcript: AgentTranscriptEntry[] = [];
    events: AgentRunEvent[] = [];
    transcriptState: 'recorded' | 'not-recorded' = 'not-recorded';
    transcriptIncomplete = false;
    transcriptUnavailableSegments: string[] = [];
    message = '';
    reviewBusy = false;
    steering?: AgentSteeringState;
    steeringKind: AgentSteeringRequest['kind'] = 'instruction';
    steeringText = '';
    steeringBusy = false;
    actions: ProposedAction[] = [];
    actionBusy = false;
    mapImpact?: AgentMapImpact;
    startBusy = false;
    acceptedStartGrant = false;
    hostedProjectDataAuthorized = false;
    startTarget?: AgentTarget;
    startMCPOffer?: WorkMCPObservationScope;
    startMCPAccepted = false;
    startTargetReason = 'Coding Agent target is loading.';
    startWorktreeReview?: WorktreeReview;
    startCommitMessage = 'Checkpoint before Work';
    private selectedTaskId?: string;
    private startEpoch = 0;
    private serial = 0;

    constructor(private readonly runtime: AgentRuntimeService, private readonly changed: () => void,
        private readonly resolveTarget?: (policy: AgentTask['modelPolicy']) => Promise<{
            target?: AgentTarget; targets?: AgentTarget[]; reason: string }>,
        private readonly attachLimitMs = 10000, private readonly tools?: WorkToolPreferences) {
        this.phase = new PhaseStackController(runtime, changed, attachLimitMs, resolveTarget, tools);
    }
    async reviewDirect(): Promise<void> {
        const run = this.selectedRun, handle = this.handle;
        if (!run || !handle || run.executionMode !== 'direct') return;
        this.directReviewBusy = true; this.directReviewError = ''; this.changed();
        try {
            this.directReview = await this.runtime.reviewDirectWork(handle, run.id);
        } catch (error) { this.directReviewError = error instanceof Error ? error.message : 'Direct review unavailable'; }
        finally { this.directReviewBusy = false; this.changed(); }
    }
    async refreshGitChanges(force = false): Promise<void> {
        const run = this.selectedRun, handle = this.handle;
        if (!run || !handle || run.executionMode !== 'direct' || this.gitChangesBusy ||
            !force && Date.now() - this.lastGitChangesAt < 1500) return;
        this.gitChangesBusy = true; this.lastGitChangesAt = Date.now();
        try {
            const result = await this.runtime.readWorkGitChanges(handle, run.id);
            if (this.selectedRun?.id !== run.id || this.handle !== handle) return;
            this.gitChanges = result; this.gitChangesError = '';
        } catch (error) {
            if (this.selectedRun?.id !== run.id || this.handle !== handle) return;
            this.gitChangesError = error instanceof Error ? error.message : 'Git changes unavailable';
        } finally { this.gitChangesBusy = false; this.changed(); }
    }
    async revertDirect(paths: string[]): Promise<void> {
        const run = this.selectedRun, handle = this.handle;
        if (!run || !handle || run.executionMode !== 'direct' || this.directReviewBusy) return;
        this.directReviewBusy = true; this.directReviewError = ''; this.changed();
        try {
            this.directReview = await this.runtime.revertDirectWork(handle, run.id, paths);
            this.selectedRun = await this.runtime.readRun(handle, run.id);
            void this.refreshGitChanges(true);
        } catch (error) { this.directReviewError = error instanceof Error ? error.message : 'Direct revert unavailable'; }
        finally { this.directReviewBusy = false; this.changed(); }
    }
    /** Adapter for the UI: capture only existing controller eligibility, then project it without effects. */
    view(selection: WorkSelection): WorkViewModel {
        const sequence = selection.kind === 'sequence' && this.phase.selected?.id === selection.id ?
            this.phase.selected : undefined;
        const run = sequence ? this.phase.run : selection.kind === 'run' && this.selectedRun?.id === selection.id ?
            this.selectedRun : undefined;
        const task = sequence ? this.tasks.find(item => item.id === sequence.taskId) :
            this.selectedTask;
        const reviewPending = workReviewState(run, task, this.reviewBusy) === 'pending';
        const phase = this.phase;
        return selectWorkView({ selection, sequence, run, task,
            eligible: sequence ? {
                start: phase.canStart,
                stop: sequence.status === 'running' && !phase.busy,
                'review-candidate': sequence.blockedReason === 'candidate-review-pending' &&
                    !!run?.candidateReview && !phase.busy,
                'continue-dirty': phase.needsDirtyAcceptance && !phase.dirtyPromptDismissed && !phase.busy,
                'verify-checkpoint': ['checkpoint-pending', 'checkpoint-failed'].includes(sequence.blockedReason ?? '') && !phase.busy,
                'verify-manual-gate': workManualGateReady(sequence) && !phase.busy,
                reconcile: sequence.status !== 'running' && sequence.status !== 'completed' && !phase.busy
            } : {
                start: selection.kind === 'task' && this.startBlockReason === '',
                'review-candidate': reviewPending,
                'accept-candidate': reviewPending && workReviewCanAccept(run, task),
                'reject-candidate': reviewPending
            } });
    }
    async attach(project?: string): Promise<void> {
        const serial = ++this.serial;
        ++this.startEpoch;
        this.project = project; this.handle = undefined; this.attachState = project ? 'loading' : 'idle';
        this.tasks = []; this.runs = [];
        this.startBusy = false; this.acceptedStartGrant = false; this.hostedProjectDataAuthorized = false;
        this.selectedTaskId = undefined; this.startTarget = undefined; this.startWorktreeReview = undefined;
        this.startMCPOffer = undefined; this.startMCPAccepted = false;
        this.selectedRun = undefined; this.selectedTask = undefined; this.session = undefined; this.transcript = []; this.message = '';
        this.followUpOpen = false; this.followUpInstructions = ''; this.followUpAccepted = false;
        this.followUpRecoveryDiscardAccepted = false;
        this.followUpDirtyReview = undefined; this.followUpError = '';
        this.pendingSessionMessages.clear();
        this.resumePreview = undefined; this.resumeOpen = false; this.resumeAccepted = false;
        this.selectionState = 'idle';
        this.steering = undefined; this.actions = []; this.mapImpact = undefined; this.steeringText = '';
        this.changed();
        if (!project) { await this.phase.attach(undefined); return; }
        let attachTimer: ReturnType<typeof setTimeout> | undefined;
        try {
            const attached = await Promise.race([this.runtime.attach(project), new Promise<never>((_, reject) => {
                attachTimer = setTimeout(() => reject(new Error('work-attach-timeout')), this.attachLimitMs);
            })]);
            if (serial !== this.serial) return;
            this.handle = attached.projectHandle;
        } catch (error) {
            if (serial !== this.serial) return;
            ++this.serial;
            this.attachState = 'unavailable';
            this.message = error instanceof Error && error.message === 'work-attach-timeout' ?
                'Work connection did not respond. Retry connection.' : error instanceof Error ?
                `Work could not attach: ${error.message}` :
                'Work could not attach to this project.';
            this.changed();
            return;
        } finally { if (attachTimer) clearTimeout(attachTimer); }
        // Stack discovery has its own preflight. Its absence or version policy must
        // never hide saved Work or the standalone New Work composer.
        void this.phase.attach(project);
        this.attachState = 'attached';
        this.changed();
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            await Promise.race([this.refresh(true), new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error('work-read-timeout')), this.attachLimitMs);
            })]);
        } catch (error) {
            if (serial === this.serial) {
                ++this.serial;
                this.handle = undefined; this.attachState = 'unavailable';
                this.message = error instanceof Error && error.message === 'work-read-timeout' ?
                    'Work history did not respond. Retry connection.' :
                    'Work history could not be read. Retry connection.';
                this.changed();
            }
        } finally { if (timer) clearTimeout(timer); }
    }
    async refresh(strict = false): Promise<void> {
        const handle = this.handle, serial = this.serial;
        if (!handle) return;
        try {
            const [tasks, runs] = await Promise.all([this.runtime.listTasks(handle), this.runtime.listRuns(handle)]);
            if (serial !== this.serial || handle !== this.handle) return;
            this.tasks = tasks; this.runs = runs;
            if (this.selectedRun) this.selectedRun = runs.find(run => run.id === this.selectedRun?.id) ?? this.selectedRun;
            this.changed();
        } catch (error) { if (serial === this.serial) { this.message = 'Work history could not be read.'; this.changed(); }
            if (strict) throw error; }
    }
    async submitSessionMessage(text: string): Promise<void> {
        const handle = this.handle, session = this.session, run = this.selectedRun;
        if (!handle || !session || !run || this.sessionBusy || run.status !== 'running' || !text.trim() ||
            session.segments.at(-1)?.runId !== run.id ||
            !['running', 'awaiting-input'].includes(session.status)) return;
        const body = text.trim();
        const retry = this.pendingSessionMessages.get(session.id);
        if (retry && retry.text !== body) {
            this.sessionError = 'Retry the pending message unchanged before writing a new one.';
            this.changed(); return;
        }
        const pending = retry ?? { id: crypto.randomUUID(), text: body };
        this.pendingSessionMessages.set(session.id, pending);
        this.sessionBusy = true; this.sessionError = ''; this.changed();
        try {
            await this.runtime.submitWorkMessage(handle, session.id, pending.id, pending.text);
            this.pendingSessionMessages.delete(session.id);
        } catch (error) {
            if (this.selectedRun?.id === run.id && this.session?.id === session.id)
                this.sessionError = error instanceof Error ? error.message : 'Work message could not be queued.';
        } finally { this.sessionBusy = false; this.changed(); }
        if (!this.pendingSessionMessages.has(session.id) && this.selectedRun?.id === run.id)
            await this.select({ kind: 'run', id: run.id }).catch(() => {});
    }
    async finishSession(): Promise<void> {
        const handle = this.handle, session = this.session, run = this.selectedRun;
        if (!handle || !session || !run || this.sessionBusy || run.status !== 'running' ||
            session.segments.at(-1)?.runId !== run.id ||
            !['running', 'awaiting-input'].includes(session.status)) return;
        this.sessionBusy = true; this.sessionError = ''; this.changed();
        try {
            await this.runtime.finishWorkSession(handle, session.id);
            if (this.selectedRun?.id === run.id) await this.select({ kind: 'run', id: run.id });
        } catch (error) {
            this.sessionError = error instanceof Error ? error.message : 'Work could not finish.';
        } finally { this.sessionBusy = false; this.changed(); }
    }
    async stopSession(): Promise<void> {
        const handle = this.handle, session = this.session, run = this.selectedRun;
        const recovering = run?.status === 'interrupted' && run.executionMode === 'direct' &&
            session?.status === 'recovery-required';
        if (!handle || !session || !run || this.sessionBusy || run.status !== 'running' && !recovering ||
            session.segments.at(-1)?.runId !== run.id) return;
        this.sessionBusy = true; this.sessionError = ''; this.changed();
        try {
            await this.runtime.stop(handle, run.id);
            if (this.selectedRun?.id === run.id) await this.select({ kind: 'run', id: run.id });
        } catch (error) {
            this.sessionError = error instanceof Error ? error.message : 'Work could not stop.';
        } finally { this.sessionBusy = false; this.changed(); }
    }
    async stopOneShot(): Promise<void> {
        const handle = this.handle, run = this.selectedRun, task = this.selectedTask;
        if (!handle || !run || !task || task.id !== run.taskId || this.session || this.sessionBusy ||
            run.status !== 'running' || task.origin.kind !== 'work-item') return;
        this.sessionBusy = true; this.changed();
        try {
            await this.runtime.stop(handle, run.id);
            if (this.selectedRun?.id === run.id) await this.select({ kind: 'run', id: run.id });
        } catch (error) {
            if (this.selectedRun?.id === run.id)
                this.sessionError = error instanceof Error ? error.message : 'Work could not stop.';
        } finally { this.sessionBusy = false; this.changed(); }
    }
    openFollowUp(): void {
        if (!this.session || !this.selectedRun || !this.selectedTask ||
            !['completed', 'stopped', 'recovery-required'].includes(this.session.status) ||
            this.session.segments.at(-1)?.runId !== this.selectedRun.id) return;
        this.followUpOpen = true;
        this.followUpMode = 'direct';
        this.followUpAccepted = false;
        this.followUpRecoveryDiscardAccepted = false;
        this.followUpDirtyReview = undefined;
        this.followUpError = '';
        const segment = this.session.segments.at(-1)!;
        this.followUpTarget = undefined;
        this.followUpTargets = [];
        this.followUpToolIds = this.selectedRun.toolSelection?.catalogRevision === WORK_TOOL_CATALOG_REVISION ?
            this.selectedRun.toolSelection.tools.map(tool => tool.id) : [];
        this.followUpPermissions = { ...(segment.permissions ?? this.session.permissionCeiling) };
        void this.refreshFollowUpTargets();
        this.changed();
    }
    async refreshFollowUpTargets(): Promise<void> {
        const segment = this.session?.segments.at(-1);
        if (!this.followUpOpen || !segment) return;
        const epoch = ++this.followUpTargetsEpoch;
        const prior = this.followUpTarget ?? { connectionId: segment.connectionId ?? this.session!.connectionId,
            modelId: segment.modelId ?? this.session!.modelId };
        this.followUpTargetsBusy = true;
        this.followUpTargetReason = 'Checking eligible local models…';
        this.followUpAccepted = false;
        this.changed();
        try {
            const result = await this.resolveTarget?.({ kind: 'follow-coding-agent' });
            if (epoch !== this.followUpTargetsEpoch || !this.followUpOpen ||
                this.session?.segments.at(-1)?.runId !== segment.runId) return;
            this.followUpTargets = result?.targets?.filter(target => target.locality === 'local') ?? [];
            this.followUpTarget = this.followUpTargets.find(target => target.connectionId === prior.connectionId &&
                target.modelId === prior.modelId);
            this.followUpTargetReason = this.followUpTargets.length ?
                this.followUpTarget ? '' : 'The previous model is unavailable. Select an eligible local model.' :
                result?.reason || 'No eligible loaded local model. Reconnect and verify Coding Agent tools in AI Center.';
        } catch {
            if (epoch !== this.followUpTargetsEpoch) return;
            this.followUpTargets = []; this.followUpTarget = undefined;
            this.followUpTargetReason = 'Eligible local models could not be read. Check AI Center and refresh.';
        } finally {
            if (epoch === this.followUpTargetsEpoch) { this.followUpTargetsBusy = false; this.changed(); }
        }
    }
    cancelFollowUp(): void {
        ++this.followUpTargetsEpoch;
        this.followUpOpen = false; this.followUpAccepted = false;
        this.followUpRecoveryDiscardAccepted = false;
        this.followUpDirtyReview = undefined; this.followUpError = '';
        this.changed();
    }
    async continueSession(acceptDirty = false): Promise<AgentRun | undefined> {
        const handle = this.handle, project = this.project, shown = this.selectedRun;
        const session = this.session, task = this.selectedTask;
        const selectedToolIds = [...this.followUpToolIds];
        const selectedMode = this.followUpMode;
        const approvedInstructions = this.followUpInstructions.trim();
        if (!handle || !project || !shown || !session || !task || this.followUpBusy ||
            !this.followUpOpen || !approvedInstructions ||
            !['completed', 'stopped', 'recovery-required'].includes(session.status) ||
            session.segments.at(-1)?.runId !== shown.id || task.id !== shown.taskId) return;
        this.followUpBusy = true; this.followUpError = ''; this.changed();
        try {
            const [freshSession, freshRun, freshTask, review, target] = await Promise.all([
                this.runtime.readWorkSession(handle, session.id), this.runtime.readRun(handle, shown.id),
                this.runtime.readTask(handle, task.id),
                this.runtime.previewWorktree(handle),
                this.followUpTarget && this.resolveTarget?.({ kind: 'exact',
                    connectionId: this.followUpTarget.connectionId, modelId: this.followUpTarget.modelId })
            ]);
            if (handle !== this.handle || project !== this.project ||
                this.selectedRun?.id !== shown.id || this.session?.id !== session.id ||
                JSON.stringify(freshSession) !== JSON.stringify(session) ||
                JSON.stringify(freshRun) !== JSON.stringify(shown) ||
                JSON.stringify(freshTask) !== JSON.stringify(task) ||
                !freshSession || !shown.toolSelection || !target?.target || target.target.locality !== 'local' ||
                target.target.connectionId !== this.followUpTarget?.connectionId ||
                target.target.modelId !== this.followUpTarget?.modelId)
                throw new Error('Saved Work or selected local model changed. Review the segment again.');
            if (shown.candidateReview && !shown.reviewDecision)
                throw new Error('Resolve the pending candidate review before another Work segment.');
            const priorSegment = freshSession.segments.at(-1);
            if (!shown.executionMode || !priorSegment ||
                priorSegment.executionMode && priorSegment.executionMode !== shown.executionMode ||
                task.executionMode && task.executionMode !== shown.executionMode)
                throw new Error('Saved Work execution mode is unavailable or inconsistent. Review the run before another segment.');
            if (shown.executionMode !== 'direct' && shown.status !== 'completed' && shown.appliedFiles?.length)
                throw new Error('Earlier run applied project files; verify or restore that source before another segment.');
            const verifiedNoEffect = verifiedNoEffectWorkSegment(shown, session);
            const uncertain = shown.executionMode !== 'direct' && (shown.status === 'interrupted' ||
                shown.status === 'failed' && !verifiedNoEffect ||
                shown.status === 'cancelled' && !!shown.candidateDelta?.effects.length);
            if (uncertain && !this.followUpRecoveryDiscardAccepted)
                throw new Error('Review and discard uncertain isolated effects before starting another segment.');
            if (!review.clean && (!acceptDirty || review.fingerprint !== this.followUpDirtyReview?.fingerprint)) {
                this.followUpDirtyReview = review; return;
            }
            if (review.clean && acceptDirty) throw new Error('Project changed since Work review');
            if (selectedMode === 'direct' && shown.executionMode !== 'direct' && !review.clean)
                throw new Error('Direct Work requires a clean source after an Isolated segment. Review and checkpoint its applied files first.');
            if (!review.head && review.sourceKind !== 'folder')
                throw new Error('Current source identity unavailable for new segment');
            if (approvedInstructions !== this.followUpInstructions.trim() || selectedMode !== this.followUpMode ||
                JSON.stringify(selectedToolIds) !== JSON.stringify(this.followUpToolIds) ||
                selectedToolIds.includes('mcp_godot_server_info') ||
                selectedToolIds.some(id => !WORK_TOOL_CATALOG.some(tool => tool.id === id)) ||
                selectedToolIds.includes('run_validation') &&
                    !task.completion.validation.some(item => !!item.command?.trim()))
                throw new Error('Selected tools require a fresh valid review.');
            const newTask = parseAgentTask({ ...task, id: crypto.randomUUID(),
                createdAt: new Date().toISOString(), instructions: approvedInstructions,
                executionMode: selectedMode,
                modelPolicy: { kind: 'exact', connectionId: target.target.connectionId,
                    modelId: target.target.modelId } });
            const grantId = crypto.randomUUID();
            const selection = makeWorkToolSelection({ projectUri: project, taskId: newTask.id,
                grantRevision: 1, connectionId: target.target.connectionId, modelId: target.target.modelId,
                grantId, executionMode: selectedMode,
                executionStrategy: newTask.executionStrategy ?? 'standard',
                ...(newTask.autocompleteModel ? { autocompleteModel: newTask.autocompleteModel } : {}) },
                selectedToolIds);
            const base = createDefaultExecutionGrant({ id: grantId, revision: 1,
                taskId: newTask.id, acceptedAt: new Date().toISOString(), toolSelection: selection });
            const priorPermissions = freshSession.segments.at(-1)?.permissions ?? freshSession.permissionCeiling;
            const grant = parseExecutionGrant({ ...base, permissions: priorPermissions });
            await this.runtime.createTask(handle, newTask);
            const run = await this.runtime.continueWorkSession(handle, project, session.id, shown.id,
                newTask.id, grant, false, review.head ?? review.fingerprint,
                this.followUpRecoveryDiscardAccepted,
                review.sourceKind === 'folder' || !review.clean ? review.fingerprint : undefined);
            this.cancelFollowUp();
            await this.refresh();
            await this.select({ kind: 'run', id: run.id });
            return run;
        } catch (error) {
            this.followUpError = error instanceof Error ? error.message : 'Work continuation could not start.';
        } finally { this.followUpBusy = false; this.changed(); }
    }
    async scan(): Promise<void> {
        await Promise.all([this.phase.scan(), this.refresh()]);
    }
    async select(selection: WorkSelection | undefined, navigationOnly = false): Promise<WorkSelection | undefined> {
        if (!selection) return this.selectInternal(undefined, navigationOnly);
        const pending = this.selectInternal(selection, navigationOnly);
        const serial = this.serial;
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            return await Promise.race([pending, new Promise<undefined>(resolve => {
                timer = setTimeout(() => {
                    if (serial === this.serial) {
                        ++this.serial;
                        this.phase.cancelSelection();
                        this.selectionState = 'unavailable';
                        this.message = 'Work detail did not respond. Retry to load it again.';
                        this.changed();
                    }
                    resolve(undefined);
                }, this.attachLimitMs);
            })]);
        } finally { if (timer) clearTimeout(timer); }
    }
    private async selectInternal(selection: WorkSelection | undefined, navigationOnly = false): Promise<WorkSelection | undefined> {
        const handle = this.handle;
        const sameRun = selection?.kind === 'run' && this.selectedRun?.id === selection.id;
        const keepVisible = sameRun && this.selectionState === 'attached';
        // Back during initial attachment clears presentation without cancelling
        // the project attach that the Select Work page still needs.
        const serial = !selection && !handle && this.attachState === 'loading' ? this.serial : ++this.serial;
        if (!keepVisible) this.selectionState = !selection ? 'idle' : handle ? 'loading' : 'unavailable';
        this.selectedTaskId = selection?.kind === 'task' ? selection.id : undefined;
        this.acceptedStartGrant = false; this.hostedProjectDataAuthorized = false; this.startTarget = undefined;
        this.startWorktreeReview = undefined;
        this.startMCPOffer = undefined; this.startMCPAccepted = false;
        if (!keepVisible) {
            this.selectedRun = undefined; this.selectedTask = undefined; this.session = undefined;
            this.transcript = []; this.events = []; this.transcriptState = 'not-recorded'; this.transcriptIncomplete = false;
            this.transcriptUnavailableSegments = [];
        }
        this.sessionError = '';
        if (!sameRun) {
            this.followUpOpen = false; this.followUpInstructions = ''; this.followUpAccepted = false;
            this.followUpRecoveryDiscardAccepted = false;
            this.followUpDirtyReview = undefined; this.followUpError = '';
        }
        this.resumePreview = undefined; this.resumeOpen = false; this.resumeAccepted = false;
        this.steering = undefined; this.actions = []; this.mapImpact = undefined; this.steeringText = '';
        this.message = ''; this.phase.message = ''; this.phase.selected = undefined; this.phase.run = undefined;
        if (!selection && this.phase.handle) this.phase.cancelSelection();
        if (!keepVisible) this.changed();
        if (!handle || !selection) return;
        if (selection.kind === 'sequence') {
            let sequence: AgentTaskSequence | undefined;
            const candidate = this.phase.stacks.find(item =>
                item.folderName === selection.id || item.sequenceId === selection.id);
            if (this.phase.sequences.some(item => item.id === selection.id) ||
                candidate?.sequenceId === selection.id || !candidate)
                sequence = await this.phase.selectStored(selection.id, !navigationOnly);
            else if (!navigationOnly) sequence = await this.phase.select(candidate.folderName);
            if (serial !== this.serial || handle !== this.handle) return;
            if (!sequence) {
                if (!this.phase.message) this.phase.message = 'Prompt Stack could not be opened. Refresh and try again.';
                this.selectionState = this.phase.message.includes('could not be read') ? 'unavailable' : 'not-found';
                this.changed();
                return;
            }
            this.selectionState = 'attached';
            this.changed();
            return { kind: 'sequence', id: sequence.id };
        }
        try {
            const run = selection.kind === 'run' ? await this.runtime.readRun(handle, selection.id) : undefined;
            const task = run ? await this.runtime.readTask(handle, run.taskId) :
                selection.kind === 'task' ? await this.runtime.readTask(handle, selection.id) : undefined;
            if (serial !== this.serial || handle !== this.handle) return;
            const changedRun = this.selectedRun?.id !== run?.id;
            this.selectedRun = run; this.selectedTask = task;
            if (changedRun) { this.gitChanges = undefined; this.gitChangesError = '';
                this.lastGitChangesAt = 0; if (run?.executionMode === 'direct') void this.refreshGitChanges(true); }
            this.directReview = undefined; this.directReviewError = '';
            this.session = run ? await (this.runtime.readWorkSessionForRun?.(handle, run.id) ??
                this.runtime.readWorkSession?.(handle, run.id)) : undefined;
            if (serial !== this.serial || handle !== this.handle) return;
            if (run?.executionMode === 'direct' && ['completed', 'cancelled', 'failed', 'interrupted'].includes(run.status))
                void this.reviewDirect();
            if (run && ['failed', 'cancelled', 'interrupted'].includes(run.status)) {
                void this.runtime.previewCandidateResume(handle, run.id).then(preview => {
                    if (serial !== this.serial || handle !== this.handle || this.selectedRun?.id !== run.id) return;
                    this.resumePreview = preview; this.changed();
                }).catch(() => {
                    if (serial !== this.serial || handle !== this.handle || this.selectedRun?.id !== run.id) return;
                    this.resumePreview = { eligible: false, reason: 'Saved candidate could not be verified', sourceRunId: run.id };
                    this.changed();
                });
            }
            if (!navigationOnly && selection.kind === 'task' && task?.origin.kind === 'work-item' && this.resolveTarget) {
                try {
                    const result = await this.resolveTarget(task.modelPolicy);
                    if (serial !== this.serial || handle !== this.handle) return;
                    this.startTarget = result.target; this.startTargetReason = result.reason;
                    if (result.target?.locality === 'local' && this.runtime.workMCPObservationOffer) {
                        this.startMCPOffer = await this.runtime.workMCPObservationOffer(handle,
                            result.target.connectionId, result.target.modelId).catch(() => undefined);
                        if (serial !== this.serial || handle !== this.handle) return;
                    }
                } catch { this.startTargetReason = 'Coding Agent target could not be resolved.'; }
            }
            if (run) {
                // Keep the previous transcript mounted until the refreshed snapshot is ready.
                const transcript: AgentTranscriptEntry[] = [];
                const events: AgentRunEvent[] = [];
                let transcriptState: 'recorded' | 'not-recorded' = 'not-recorded';
                let transcriptIncomplete = false;
                const transcriptUnavailableSegments: string[] = [];
                const [steering, actions, impact] = await Promise.all([
                    this.runtime.readSteering(handle, run.id), this.runtime.listActions(handle, run.taskId),
                    this.runtime.readMapImpact(handle, run.id)
                ]);
                if (serial !== this.serial || handle !== this.handle) return;
                this.steering = steering;
                this.actions = actions.filter(action => action.runId === run.id);
                this.mapImpact = impact;
                const runIds = this.session?.segments.map(segment => segment.runId) ?? [run.id];
                for (const runId of runIds) {
                    let cursor = 0;
                    let recorded = false;
                    while (true) {
                        const result = await this.runtime.readTranscript(handle, runId, cursor, 100);
                        if (serial !== this.serial || handle !== this.handle) return;
                        if (result.state === 'recorded') { transcriptState = 'recorded'; recorded = true; }
                        transcriptIncomplete ||= result.incomplete;
                        transcript.push(...result.entries);
                        if (!result.hasMore) break;
                        if (result.nextSequence <= cursor) throw new Error('Transcript pagination did not advance');
                        cursor = result.nextSequence;
                    }
                    if (!recorded) transcriptUnavailableSegments.push(runId);
                    cursor = 0;
                    while (true) {
                        const result = await this.runtime.readEvents(handle, runId, cursor, 100);
                        if (serial !== this.serial || handle !== this.handle) return;
                        events.push(...result.events);
                        if (!result.hasMore) break;
                        if (result.nextSequence <= cursor) throw new Error('Event pagination did not advance');
                        cursor = result.nextSequence;
                    }
                }
                this.transcript = transcript; this.events = events;
                this.transcriptState = transcriptState; this.transcriptIncomplete = transcriptIncomplete;
                this.transcriptUnavailableSegments = transcriptUnavailableSegments;
            }
            if (task && (selection.kind === 'task' || run?.taskId === task.id)) {
                this.selectionState = 'attached'; this.changed(); return selection;
            }
            this.selectionState = 'not-found';
            this.message = 'Work was not found in this project.';
            this.changed();
        } catch {
            if (serial === this.serial) {
                this.selectionState = 'unavailable'; this.message = 'Work detail could not be read.'; this.changed();
            }
        }
    }
    acceptStartGrant(accepted: boolean): void { this.acceptedStartGrant = accepted; this.changed(); }
    acceptStartMCPObservation(accepted: boolean): void {
        this.startMCPAccepted = accepted && !!this.startMCPOffer;
        this.acceptedStartGrant = false; this.changed();
    }
    async openResumePreview(): Promise<void> {
        const handle = this.handle, run = this.selectedRun;
        if (!handle || !run || this.resumeBusy) return;
        this.resumeBusy = true; this.changed();
        try {
            const preview = await this.runtime.previewCandidateResume(handle, run.id);
            if (handle !== this.handle || this.selectedRun?.id !== run.id) return;
            this.resumePreview = preview; this.resumeOpen = preview.eligible;
            this.resumeAccepted = false; this.resumeHostedAuthorized = false;
            const result = preview.eligible && preview.task ? await this.resolveTarget?.(preview.task.modelPolicy) : undefined;
            this.resumeTarget = result?.target;
            if (!preview.eligible) this.message = preview.reason ?? 'Saved candidate cannot be restored.';
        } catch { this.message = 'Saved candidate verification failed.'; }
        finally { this.resumeBusy = false; this.changed(); }
    }
    cancelResumePreview(): void {
        this.resumeOpen = false; this.resumeAccepted = false; this.resumeHostedAuthorized = false; this.changed();
    }
    async confirmResume(): Promise<AgentRun | undefined> {
        const handle = this.handle, project = this.project, run = this.selectedRun;
        const preview = this.resumePreview, task = preview?.task, target = this.resumeTarget;
        const toolChoice = this.tools && project && run &&
            JSON.stringify(this.tools.choice(project, `resume:${run.id}`));
        if (!handle || !project || !run || !preview?.eligible || !task || !target || !this.resumeOpen ||
            !(this.tools || this.resumeAccepted) || this.resumeBusy || target.locality === 'hosted' && !this.resumeHostedAuthorized) return;
        this.resumeBusy = true; this.resumeAccepted = false; this.changed();
        try {
            const fresh = await this.resolveTarget?.(task.modelPolicy);
            if (!fresh?.target || fresh.target.connectionId !== target.connectionId ||
                fresh.target.modelId !== target.modelId || fresh.target.locality !== target.locality)
                throw new Error('Selected model changed; review continuation again.');
            if (this.tools && toolChoice !== JSON.stringify(this.tools.choice(project, `resume:${run.id}`)))
                throw new Error('Work tool selection changed; review continuation again.');
            const newTask = parseAgentTask({ ...task, id: crypto.randomUUID(), createdAt: new Date().toISOString(),
                executionMode: task.executionMode ?? 'isolated' });
            const grantId = crypto.randomUUID();
            const grant = createDefaultExecutionGrant({ id: grantId, revision: 1,
                taskId: newTask.id, acceptedAt: new Date().toISOString(),
                ...(target.locality === 'local' && this.tools ? { toolSelection: this.tools.snapshot(project,
                    `resume:${run.id}`, newTask.id, 1, target,
                    newTask.completion.validation.some(item => hasApprovedWorkCommand(item.command, item.kind)), false,
                    grantId, newTask.executionMode ?? 'isolated',
                    newTask.completion.validation.some(item => !!item.command?.trim()),
                    newTask.executionStrategy ?? 'standard', newTask.autocompleteModel) } : {}) });
            const newRun = await this.runtime.resumeCandidate(handle, project, run.id,
                preview.candidateFingerprint!, newTask, grant,
                target.locality === 'hosted' && this.resumeHostedAuthorized);
            this.resumeOpen = false; this.resumeHostedAuthorized = false;
            await this.refresh();
            await this.select({ kind: 'run', id: newRun.id });
            return newRun;
        } catch (error) { this.message = error instanceof Error ? error.message : 'Continuation failed';
            this.resumeOpen = false; await this.refresh(); }
        finally { this.resumeBusy = false; this.changed(); }
    }
    authorizeHostedProjectData(authorized: boolean): void {
        this.hostedProjectDataAuthorized = authorized; this.changed();
    }
    get startBlockReason(): string {
        const task = this.selectedTask;
        if (!this.handle || !this.project || !this.selectedTaskId || !task || task.id !== this.selectedTaskId)
            return 'Select a saved pending WorkItem task in the attached project.';
        if (task.origin.kind !== 'work-item' || !task.projectId || task.projectId !== task.origin.projectId ||
            task.planningMapId !== task.origin.planningMapId || task.reviewPolicy?.kind !== 'required' ||
            task.authority.profile !== 'phase-8b-project' || task.projectRoot !== '.')
            return 'This task is not a valid saved WorkItem task for the attached project.';
        if (this.startBusy) return 'This WorkItem task is already starting.';
        if (this.runs.some(run => run.taskId === task.id))
            return 'This WorkItem task already has a run. Select its run to inspect it.';
        if (this.runs.some(run => ['pending', 'running', 'blocked', 'cancelling'].includes(run.status)))
            return 'Another AgentRun is active. Stop or resolve it before starting this task.';
        if (!task.completion.requireValidationPass || !task.completion.validation.length ||
            task.completion.validation.some(target => !target.command?.trim()))
            return 'This saved task has no required Dope validation. Return to its Planning Map and launch a new task with an approved validation command.';
        if (!this.startTarget) return this.startTargetReason;
        if (task.executionMode === 'direct' && this.startTarget.locality !== 'local')
            return 'Direct Work is unavailable for this hosted model. Launch a new Isolated Work task from the Planning Map.';
        if (this.startTarget.locality === 'local' && this.tools) {
            const unavailable = this.tools.resolve(this.project, `task:${task.id}`,
                task.completion.validation.some(item => hasApprovedWorkCommand(item.command, item.kind)),
                this.startMCPAccepted, task.completion.validation.some(item => !!item.command?.trim())).unavailable;
            if (unavailable.length) return `Review unavailable Work tools: ${unavailable.join('; ')}`;
        }
        if (this.startTarget?.locality === 'hosted' && !this.hostedProjectDataAuthorized)
            return 'Authorize sending this project data to the hosted Coding Agent for this start.';
        return '';
    }
    cancelStartWorktreeReview(): void { this.startWorktreeReview = undefined; this.message = ''; this.changed(); }
    async commitStartWorktree(): Promise<AgentRun | undefined> {
        if (!this.handle || !this.startWorktreeReview || this.startBusy) return;
        this.startBusy = true; this.message = ''; this.changed();
        try {
            await this.runtime.commitWorktree(this.handle, this.startWorktreeReview.fingerprint, this.startCommitMessage);
            this.startWorktreeReview = undefined;
        } catch (error) {
            this.message = error instanceof Error ? error.message : 'Commit failed. Review project changes and retry.';
            this.startBusy = false; this.changed(); return;
        }
        this.startBusy = false; this.changed();
        return this.startSelectedWorkItemTask();
    }
    async startSelectedWorkItemTask(continueDirty = false): Promise<AgentRun | undefined> {
        const reason = this.startBlockReason;
        if (reason) { this.message = reason; this.changed(); return; }
        const handle = this.handle!, project = this.project!, shown = this.selectedTask!;
        const toolChoice = this.tools && JSON.stringify(this.tools.choice(project, `task:${shown.id}`));
        const serial = this.serial, shownTarget = this.startTarget!;
        let review: WorktreeReview;
        try { review = await this.runtime.previewWorktree(handle); }
        catch (error) { this.message = error instanceof Error ? error.message : 'Project changes could not be reviewed';
            this.changed(); return; }
        if (continueDirty && review.fingerprint !== this.startWorktreeReview?.fingerprint) {
            this.startWorktreeReview = review;
            this.message = 'Project source changed since review. Review the current files and choose Start again.';
            this.changed(); return;
        }
        if (!review.clean && !continueDirty) {
            this.startWorktreeReview = review; this.changed(); return;
        }
        this.startWorktreeReview = undefined;
        const startEpoch = ++this.startEpoch;
        this.startBusy = true; this.message = ''; this.changed();
        try {
            const [task, runs, ready, freshTarget] = await Promise.all([
                this.runtime.readTask(handle, shown.id), this.runtime.listRuns(handle),
                this.runtime.codingAgentReady(handle),
                this.resolveTarget?.(shown.modelPolicy)
            ]);
            if (serial !== this.serial || handle !== this.handle || project !== this.project ||
                this.selectedTaskId !== shown.id ||
                (shownTarget.locality === 'hosted' && !this.hostedProjectDataAuthorized))
                throw new Error('Selection or project changed. Review and accept Start again.');
            if (this.tools && toolChoice !== JSON.stringify(this.tools.choice(project, `task:${shown.id}`)))
                throw new Error('Work tool selection changed. Review the tools and start again.');
            if (!task || JSON.stringify(task) !== JSON.stringify(shown))
                throw new Error('Saved task changed. Refresh Work and select the task again.');
            if (runs.some(run => run.taskId === task.id))
                throw new Error('This WorkItem task already has a run. Select its run to inspect it.');
            if (runs.some(run => ['pending', 'running', 'blocked', 'cancelling'].includes(run.status)))
                throw new Error('Another AgentRun is active. Stop or resolve it before starting this task.');
            if ((task.modelPolicy.kind === 'follow-coding-agent' && !ready) || !freshTarget?.target || freshTarget.target.connectionId !== shownTarget.connectionId ||
                freshTarget.target.modelId !== shownTarget.modelId || freshTarget.target.locality !== shownTarget.locality)
                throw new Error('Coding Agent selection changed or became unavailable. Review Start again.');
            // Recheck the fresh persisted snapshot, including its immutable validation policy.
            if (task.origin.kind !== 'work-item' || task.projectId !== task.origin.projectId ||
                task.planningMapId !== task.origin.planningMapId || task.reviewPolicy?.kind !== 'required' ||
                !task.completion.requireValidationPass || !task.completion.validation.length ||
                task.completion.validation.some(target => !target.command?.trim()))
                throw new Error('Saved WorkItem task lacks required Dope validation. Launch a new validated task from its Planning Map.');
            const selectedExternal = this.startMCPAccepted && this.tools?.resolve(project, `task:${task.id}`,
                task.completion.validation.some(item => hasApprovedWorkCommand(item.command, item.kind)), true)
                .tools.includes('mcp_godot_server_info');
            let offered: WorkMCPObservationScope | undefined;
            if (selectedExternal) {
                if (!this.startMCPOffer || shownTarget.locality !== 'local')
                    throw new Error('Work MCP observation offer changed');
                offered = await this.runtime.workMCPObservationOffer(handle,
                    shownTarget.connectionId, shownTarget.modelId);
                if (!offered || offered.projectKey !== this.startMCPOffer.projectKey ||
                    offered.serverId !== this.startMCPOffer.serverId ||
                    offered.registrationRevision !== this.startMCPOffer.registrationRevision ||
                    offered.catalogRevision !== this.startMCPOffer.catalogRevision ||
                    offered.toolName !== this.startMCPOffer.toolName)
                    throw new Error('Work MCP observation offer changed');
            }
            if (this.tools && toolChoice !== JSON.stringify(this.tools.choice(project, `task:${shown.id}`)))
                throw new Error('Work tool selection changed. Review the tools and start again.');
            const grantId = crypto.randomUUID();
            const grantInput = { id: grantId, revision: 1, taskId: task.id,
                acceptedAt: new Date().toISOString(),
                ...(shownTarget.locality === 'local' && this.tools ? { toolSelection: this.tools.snapshot(project,
                    `task:${task.id}`, task.id, 1, shownTarget,
                    task.completion.validation.some(item => hasApprovedWorkCommand(item.command, item.kind)), !!offered,
                    grantId, task.executionMode ?? 'isolated',
                    task.completion.validation.some(item => !!item.command?.trim())) } : {}) };
            const grant = offered ? createMCPObservationExecutionGrant({ ...grantInput, mcpObservation: offered }) :
                createDefaultExecutionGrant(grantInput);
            // Consume separate hosted and MCP consent before the RPC.
            const hostedAuthorized = shownTarget.locality === 'hosted' && this.hostedProjectDataAuthorized;
            this.acceptedStartGrant = false; this.hostedProjectDataAuthorized = false; this.startMCPAccepted = false;
            const start = shownTarget.locality === 'local' ? this.runtime.startWorkSession.bind(this.runtime) :
                this.runtime.start.bind(this.runtime);
            const run = await start(handle, project, task.id, grant, hostedAuthorized,
                review.sourceKind === 'folder' || continueDirty && !review.clean ? review.fingerprint : undefined);
            if (run.taskId !== task.id || run.projectId !== task.projectId)
                throw new Error('AgentRun identity did not match the selected saved task. Refresh Work.');
            if (serial !== this.serial || handle !== this.handle || project !== this.project) return run;
            await this.refresh();
            await this.select({ kind: 'run', id: run.id });
            return run;
        } catch (error) {
            if (serial === this.serial && handle === this.handle)
                this.message = `WorkItem task could not start: ${error instanceof Error ? error.message : 'State could not be verified'}`;
            if (handle === this.handle) await this.refresh();
        } finally {
            if (startEpoch === this.startEpoch) {
                this.startBusy = false; this.acceptedStartGrant = false; this.hostedProjectDataAuthorized = false;
                this.changed();
            }
        }
    }
    async requestSteering(): Promise<void> {
        const handle = this.handle, run = this.selectedRun, task = this.selectedTask;
        const text = this.steeringText.trim();
        if (!handle || !run || !task || run.taskId !== task.id || run.status !== 'running' ||
            run.candidateReview || run.candidateDelta || !text || this.steeringBusy) return;
        this.steeringBusy = true; this.message = ''; this.changed();
        try {
            const state = await this.runtime.requestSteering(handle, task.id, run.id,
                this.steering?.revision ?? 0, { kind: this.steeringKind, text });
            if (handle === this.handle && this.selectedRun?.id === run.id) {
                this.steering = state; this.steeringText = '';
            }
        } catch (error) {
            if (handle === this.handle && this.selectedRun?.id === run.id) {
                this.message = `Steering request failed: ${error instanceof Error ? error.message : 'State could not be verified'}`;
                this.steering = await this.runtime.readSteering(handle, run.id).catch(() => this.steering);
            }
        } finally { this.steeringBusy = false; this.changed(); }
    }
    async decideAction(actionId: string, decision: 'acknowledged' | 'rejected'): Promise<void> {
        const handle = this.handle, run = this.selectedRun, shown = this.actions.find(item => item.id === actionId);
        if (!handle || !run || !shown || shown.runId !== run.id || shown.decision || this.actionBusy) return;
        this.actionBusy = true; this.message = ''; this.changed();
        try {
            const current = await this.runtime.readAction(handle, actionId);
            if (handle !== this.handle || this.selectedRun?.id !== run.id) return;
            if (!current || current.revision !== shown.revision || current.decision || current.runId !== run.id) {
                this.message = 'Blocked action changed. Refresh Work before deciding.';
                return;
            }
            const next = await this.runtime.decideAction(handle, actionId, current.revision, decision);
            if (handle === this.handle && this.selectedRun?.id === run.id)
                this.actions = this.actions.map(item => item.id === actionId ? next : item);
        } catch (error) {
            if (handle === this.handle && this.selectedRun?.id === run.id)
                this.message = `Action decision failed: ${error instanceof Error ? error.message : 'State could not be verified'}`;
        } finally { this.actionBusy = false; this.changed(); }
    }
    async decideCandidate(decision: 'accept' | 'reject'): Promise<void> {
        const handle = this.handle, shown = this.selectedRun, task = this.selectedTask;
        if (!handle || !shown?.candidateReview || workReviewState(shown, task, this.reviewBusy) !== 'pending') return;
        if (decision === 'accept' && !workReviewCanAccept(shown, task)) return;
        this.reviewBusy = true; this.message = ''; this.changed();
        try {
            const current = await this.runtime.readRun(handle, shown.id);
            if (handle !== this.handle || this.selectedRun?.id !== shown.id) return;
            if (!current?.candidateReview || workReviewState(current, task) !== 'pending' ||
                current.candidateReview.revision !== shown.candidateReview.revision ||
                current.candidateReview.candidateFingerprint !== shown.candidateReview.candidateFingerprint) {
                this.message = 'Candidate review changed. Refresh Work before deciding.';
                this.selectedRun = current;
                return;
            }
            if (decision === 'accept' && !workReviewCanAccept(current, task)) {
                this.message = 'Required Dope validation is missing or stale. Candidate cannot be accepted.';
                this.selectedRun = current;
                return;
            }
            const review = current.candidateReview;
            const grant = decision === 'accept' ? createDefaultExecutionGrant({ id: current.grantId,
                revision: current.grantRevision, taskId: current.taskId, acceptedAt: new Date().toISOString() }) : undefined;
            this.selectedRun = await this.runtime.decideCandidate(handle, current.id, review.revision,
                review.candidateFingerprint, decision, grant);
            await this.refresh();
            await this.phase.refresh();
        } catch (error) {
            this.message = `Candidate ${decision} failed: ${error instanceof Error ? error.message : 'Review state could not be verified'}`;
            const current = await this.runtime.readRun(handle, shown.id).catch(() => undefined);
            if (handle === this.handle && this.selectedRun?.id === shown.id && current) this.selectedRun = current;
        } finally { this.reviewBusy = false; this.changed(); }
    }
}
