import { createDefaultExecutionGrant, sequenceNeedsDirtyAcceptance } from '@dope/agent-core';
import type { AgentModelPolicy, AgentRun, AgentTaskSequence } from '@dope/agent-core';
import type { AgentRuntimeService, DiscoveredTaskStack, OpenTaskStackResult } from '@dope/contracts/lib/agent-runtime-service';
import type { AgentTarget } from './agent-run-controller';
import { hasApprovedWorkCommand, type WorkToolPreferences } from './work-tool-preferences';

export type StackEvidence = Awaited<ReturnType<AgentRuntimeService['sequenceEvidence']>>;
const retryable = ['run-failed', 'run-cancelled', 'authority-denied', 'validation-failed', 'capacity-exhausted'];

export class PhaseStackController {
    project?: string;
    handle?: string;
    sequences: AgentTaskSequence[] = [];
    stacks: DiscoveredTaskStack[] = [];
    selected?: AgentTaskSequence;
    evidence?: StackEvidence;
    codingAgentReady = false;
    run?: AgentRun;
    tasksRoot = 'docs/tasks/';
    validationCommand = '';
    acceptedGrant = false;
    isolatedModeConfirmed = false;
    hostedProjectDataAuthorized = false;
    modelPolicy: AgentModelPolicy = { kind: 'follow-coding-agent' };
    exactTargets: AgentTarget[] = [];
    resolvedTarget?: AgentTarget;
    targetReason = 'Coding Agent target is loading.';
    dirtyPromptDismissed = false;
    message = '';
    busy = false;
    private serial = 0;
    private refreshing = false;
    private lastView = '';
    private validationTaskId?: string;

    private async bounded<T>(operation: Promise<T>): Promise<T> {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
            return await Promise.race([operation, new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error('attach-timeout')), this.attachLimitMs);
            })]);
        } finally { if (timer) clearTimeout(timer); }
    }

    constructor(private readonly runtime: AgentRuntimeService, private readonly changed: () => void,
        private readonly attachLimitMs = 10000,
        private readonly resolveTarget?: (policy: AgentModelPolicy) => Promise<{
            target?: AgentTarget; targets?: AgentTarget[]; reason: string }>,
        private readonly tools?: WorkToolPreferences) {}
    setModelPolicy(policy: AgentModelPolicy): void {
        this.modelPolicy = policy; this.acceptedGrant = false; this.hostedProjectDataAuthorized = false;
        this.resolvedTarget = undefined; this.targetReason = 'Coding Agent target is loading.';
        void this.resolveModel(); this.changed();
    }
    private async resolveModel(): Promise<void> {
        if (!this.resolveTarget) return;
        const serial = this.serial, policy = this.modelPolicy;
        try {
            const result = await this.resolveTarget(policy);
            if (serial !== this.serial || policy !== this.modelPolicy) return;
            this.exactTargets = result.targets ?? [];
            this.resolvedTarget = result.target;
            this.targetReason = result.reason;
        } catch {
            if (serial !== this.serial || policy !== this.modelPolicy) return;
            this.exactTargets = []; this.resolvedTarget = undefined;
            this.targetReason = 'Coding Agent target could not be resolved.';
        }
        this.changed();
    }
    cancelSelection(): void {
        ++this.serial;
        this.busy = false; this.refreshing = false;
        this.selected = undefined; this.run = undefined; this.message = ''; this.isolatedModeConfirmed = false;
        this.changed();
    }
    async attach(project?: string): Promise<void> {
        const serial = ++this.serial;
        this.busy = false; this.refreshing = false;
        this.project = project; this.handle = undefined; this.sequences = []; this.stacks = []; this.selected = undefined;
        this.evidence = undefined; this.codingAgentReady = false; this.run = undefined; this.acceptedGrant = false;
        this.isolatedModeConfirmed = false;
        this.hostedProjectDataAuthorized = false; this.modelPolicy = { kind: 'follow-coding-agent' };
        this.exactTargets = []; this.resolvedTarget = undefined; this.targetReason = 'Coding Agent target is loading.';
        this.dirtyPromptDismissed = false;
        this.validationCommand = ''; this.validationTaskId = undefined;
        this.message = ''; this.lastView = ''; this.changed();
        if (!project) return;
        try {
            // An RPC can remain pending across a backend restart. Bound this read-only
            // attachment and invalidate its eventual reply; Retry starts a fresh epoch.
            const { projectHandle } = await this.bounded(this.runtime.attach(project));
            if (serial !== this.serial) return;
            this.handle = projectHandle;
            await this.bounded(this.scan());
            // A project can support direct Work before it has a docs/tasks folder.
            // Phase Stack discovery reports that absence, but must not prevent the
            // independent Git/model evidence needed by the Work composer.
            if (!this.evidence) await this.bounded(this.refresh());
            await this.bounded(this.resolveModel());
            if (serial === this.serial && !this.evidence)
                throw new Error(this.message || 'Phase Stack sequence evidence unavailable');
        } catch (error) { if (serial === this.serial) {
            ++this.serial;
            this.handle = undefined; this.busy = false; this.refreshing = false;
            this.message = error instanceof Error && error.message === 'attach-timeout' ?
                'Phase Stack discovery did not respond. Retry the connection.' :
                `Phase Stack discovery failed: ${error instanceof Error ? error.message : 'unknown error'}`;
            this.changed();
        } }
    }
    setTasksRoot(value: string): void {
        this.tasksRoot = value; this.stacks = []; this.selected = undefined;
        this.acceptedGrant = false; this.message = '';
    }
    async scan(): Promise<void> {
        if (!this.handle || this.busy) return;
        const handle = this.handle, tasksRoot = this.tasksRoot, serial = this.serial;
        this.busy = true; this.message = ''; this.changed();
        try {
            const stacks = await this.runtime.listTaskStacks(handle, tasksRoot.trim());
            if (serial !== this.serial || this.handle !== handle || this.tasksRoot !== tasksRoot) return;
            this.stacks = stacks;
            if (!stacks.length) this.message = `No Phase Stacks found in ${tasksRoot.trim() || 'the tasks folder'}.`;
            await this.refresh();
        } catch (error) {
            if (serial === this.serial && this.handle === handle) { this.stacks = []; this.message = this.errorMessage(error); }
        } finally { if (serial === this.serial) { this.busy = false; this.changed(); } }
    }
    async refresh(): Promise<void> {
        if (!this.handle || this.refreshing) return;
        this.refreshing = true;
        const handle = this.handle, serial = this.serial;
        try {
            const [stored, evidence, codingAgentReady] = await Promise.all([
                this.runtime.listSequences(handle), this.runtime.sequenceEvidence(handle),
                this.runtime.codingAgentReady(handle)]);
            if (serial !== this.serial || this.handle !== handle) return;
            const previous = this.evidence;
            const evidenceChanged = previous && (previous.head !== evidence.head ||
                previous.packageVersion !== evidence.packageVersion ||
                previous.worktreeFingerprint !== evidence.worktreeFingerprint);
            const selectedId = this.selected?.id;
            const reconciled = selectedId && evidenceChanged ?
                await this.runtime.reconcileSequence(handle, selectedId) : undefined;
            if (serial !== this.serial || this.handle !== handle) return;
            const sequences = reconciled ? stored.map(item => item.id === selectedId ? reconciled : item) : stored;
            this.sequences = sequences;
            this.evidence = evidence;
            this.codingAgentReady = codingAgentReady;
            this.selected = sequences.find(item => item.id === this.selected?.id);
            const taskId = this.selected?.taskId;
            if (taskId && taskId !== this.validationTaskId) {
                const task = await this.runtime.readTask(handle, taskId);
                if (serial !== this.serial || this.handle !== handle) return;
                this.validationCommand = task?.completion.validation[0]?.command ?? '';
                this.validationTaskId = taskId;
            } else if (!taskId && this.validationTaskId) this.validationTaskId = undefined;
            const runId = this.selected?.runIds?.at(-1);
            this.run = runId ? await this.runtime.readRun(handle, runId) : undefined;
            if (serial !== this.serial || this.handle !== handle) return;
            const view = JSON.stringify([this.sequences, this.evidence, this.codingAgentReady, this.run, this.message]);
            if (view !== this.lastView) { this.lastView = view; this.changed(); }
        } catch (error) { if (serial === this.serial) {
            this.message = `Phase Stack sequence evidence could not be read: ${error instanceof Error ? error.message : 'unknown error'}`;
            this.evidence = undefined; this.changed(); } }
        finally { if (serial === this.serial) this.refreshing = false; }
    }
    async select(folderName: string): Promise<AgentTaskSequence | undefined> {
        if (!this.handle || this.busy) return;
        const candidate = this.stacks.find(stack => stack.folderName === folderName);
        if (!candidate) return;
        if (!candidate.valid && !candidate.sequenceId) {
            this.message = `${folderName} is not a valid Phase Stack: ${candidate.error ?? 'check its prompt files.'}`;
            this.changed(); return;
        }
        const handle = this.handle, tasksRoot = this.tasksRoot, serial = this.serial;
        this.busy = true; this.message = ''; this.changed();
        try {
            const result = await this.runtime.openTaskStack(handle, tasksRoot.trim(), folderName);
            if (serial !== this.serial || this.handle !== handle || this.tasksRoot !== tasksRoot) return;
            if (result.kind === 'opened') {
                this.selected = result.sequence;
                this.isolatedModeConfirmed = false;
                this.acceptedGrant = false; this.dirtyPromptDismissed = false;
                this.validationCommand = ''; this.validationTaskId = undefined; this.run = undefined;
                await this.refresh();
                if (serial !== this.serial || this.handle !== handle) return;
                if (this.selected?.id !== result.sequence.id) this.selected = result.sequence;
                return this.selected;
            } else this.message = this.selectionError(folderName, result);
        } catch (error) { if (serial === this.serial) this.message = this.errorMessage(error); }
        finally { if (serial === this.serial) { this.busy = false; this.changed(); } }
    }
    async selectStored(sequenceId: string, refresh = true): Promise<AgentTaskSequence | undefined> {
        if (!this.handle) return;
        const handle = this.handle, serial = this.serial;
        let sequence = this.sequences.find(item => item.id === sequenceId);
        if (!sequence) {
            try { sequence = await this.runtime.readSequence(handle, sequenceId); }
            catch { if (serial === this.serial) { this.message = 'Saved Prompt Stack could not be read.'; this.changed(); } return; }
        }
        if (serial !== this.serial || handle !== this.handle) return;
        if (!sequence) return;
        this.selected = sequence;
        this.isolatedModeConfirmed = false;
        this.acceptedGrant = false; this.dirtyPromptDismissed = false;
        this.validationCommand = ''; this.validationTaskId = undefined; this.run = undefined;
        if (refresh) await this.refresh();
        if (serial !== this.serial || handle !== this.handle) return;
        if (this.selected?.id !== sequenceId) this.selected = sequence;
        this.changed();
        return this.selected?.id === sequenceId ? this.selected : undefined;
    }
    private selectionError(folder: string, result: Exclude<OpenTaskStackResult, { kind: 'opened' }>): string {
        return ({ 'invalid-stack': `${folder} is not a valid Phase Stack. Check its prompt files.`,
            'version-mismatch': 'Stack version does not match the current project version.',
            'unsafe-source': `Stack source is missing or unsafe: ${folder}.`,
            'source-changed': 'Stack files changed while opening. Refresh and try again.',
            'checkpoint-mismatch': 'Repository checkpoints do not match this stack. Reconcile Git history first.' } as const)[result.kind];
    }
    private errorMessage(error: unknown): string {
        if (error instanceof Error && /^(Tasks folder|Dirty worktree|Sequence has another reconciliation blocker)/u.test(error.message))
            return error.message;
        return 'Phase Stack operation failed. Inspect repository and sequence state, then retry.';
    }
    cancelDirty(): void { this.dirtyPromptDismissed = true; this.changed(); }
    async continueDirty(): Promise<void> {
        if (!this.handle || !this.selected || !this.evidence || this.busy || !this.needsDirtyAcceptance) return;
        const id = this.selected.id, fingerprint = this.evidence.worktreeFingerprint;
        await this.perform(async () => {
            this.selected = await this.runtime.acceptSequenceDirtyBasis(this.handle!, id, fingerprint);
            this.dirtyPromptDismissed = false;
            this.message = 'Dirty worktree basis accepted. Review the tools and validation command.';
        });
    }
    get current() { return this.selected?.stack.entries[this.selected.currentEntryNumber - 1]; }
    get needsDirtyAcceptance(): boolean {
        return sequenceNeedsDirtyAcceptance(this.selected, this.evidence);
    }
    get readinessMessage(): string {
        if (!this.selected || this.current?.execution !== 'agent-task' || this.selected.status === 'running') return '';
        if (!this.isolatedModeConfirmed) return 'Direct Work is unavailable for Prompt Stack runs with candidate checkpoints. Select Isolated Work to continue.';
        if (this.selected.status === 'blocked' && !this.needsDirtyAcceptance &&
            !retryable.includes(this.selected.blockedReason ?? ''))
            return this.selected.blockedReason === 'source-drift' ?
                'Stack files changed after this sequence started.' :
                this.selected.blockedReason === 'version-mismatch' ?
                    'Stack version does not match the current project version.' :
                    `Resolve repository blocker: ${this.selected.blockedReason ?? 'unknown'}.`;
        if (this.evidence && this.evidence.head !== (this.selected.checkpoints.at(-1)?.sha ?? this.selected.basis.head))
            return 'Repository HEAD changed. Reconcile the sequence before continuing.';
        if (this.needsDirtyAcceptance) return 'Worktree is dirty: continue?';
        if (!this.validationCommand.trim()) return 'Enter a required validation command to continue.';
        if (this.validationCommand.trim().length > 160) return 'Validation command is too long.';
        if (this.resolveTarget && !this.resolvedTarget) return this.targetReason;
        if (this.resolvedTarget?.locality === 'local' && this.tools) {
            const unavailable = this.tools.resolve(this.project ?? '', `sequence:${this.selected.id}`,
                hasApprovedWorkCommand(this.validationCommand), false, !!this.validationCommand.trim()).unavailable;
            if (unavailable.length) return `Review unavailable Work tools: ${unavailable.join('; ')}`;
        }
        if (this.resolvedTarget?.locality === 'hosted' && !this.hostedProjectDataAuthorized)
            return 'Authorize sending this project data to the hosted Coding Agent for this start.';
        if (this.modelPolicy.kind === 'follow-coding-agent' && !this.codingAgentReady)
            return 'Configure and test an eligible Coding Agent in AI Center.';
        return '';
    }
    get canStart(): boolean {
        const s = this.selected;
        const acceptedBasisRetry = Boolean(s?.acceptedDirty && s.status === 'blocked' &&
            retryable.includes(s.blockedReason ?? ''));
        return Boolean(this.isolatedModeConfirmed && this.handle && this.project && this.evidence && s &&
            this.evidence.head === (s.checkpoints.at(-1)?.sha ?? s.basis.head) &&
            (this.evidence.clean || Boolean(s.acceptedDirty) && !this.needsDirtyAcceptance || acceptedBasisRetry) &&
            this.current?.execution === 'agent-task' &&
            (s.status === 'ready' || s.status === 'blocked' && retryable.includes(s.blockedReason ?? '')) &&
            !this.needsDirtyAcceptance &&
            (!this.resolveTarget || !!this.resolvedTarget) &&
            (this.modelPolicy.kind === 'exact' || this.codingAgentReady) &&
            (this.resolvedTarget?.locality !== 'hosted' || this.hostedProjectDataAuthorized) &&
            (this.resolvedTarget?.locality !== 'local' || !this.tools ||
                !this.tools.resolve(this.project ?? '', `sequence:${s.id}`,
                    hasApprovedWorkCommand(this.validationCommand), false, !!this.validationCommand.trim()).unavailable.length) &&
            this.validationCommand.trim().length > 0 && this.validationCommand.trim().length <= 160 && !this.busy);
    }
    async start(): Promise<void> {
        if (!this.canStart || !this.handle || !this.project || !this.selected) return;
        const id = this.selected.id;
        const toolChoice = this.tools && JSON.stringify(this.tools.choice(this.project, `sequence:${id}`));
        const approvedCommand = this.validationCommand.trim();
        const policy = this.modelPolicy;
        await this.perform(async () => {
            const shown = this.resolvedTarget;
            const fresh = await this.resolveTarget?.(policy);
            if (policy !== this.modelPolicy ||
                this.resolveTarget && (!shown || !fresh?.target ||
                shown.connectionId !== fresh.target.connectionId || shown.modelId !== fresh.target.modelId ||
                shown.locality !== fresh.target.locality ||
                (shown.locality === 'hosted' && !this.hostedProjectDataAuthorized)))
                throw new Error('Coding Agent selection changed. Review the target and approve again.');
            if (this.tools && toolChoice !== JSON.stringify(this.tools.choice(this.project!, `sequence:${id}`)))
                throw new Error('Work tool selection changed. Review the tools and start again.');
            if (approvedCommand !== this.validationCommand.trim())
                throw new Error('Validation command changed. Review the command and start again.');
            const command = approvedCommand;
            const task = await this.runtime.prepareSequenceTask(this.handle!, id, policy,
                { validation: [{ kind: 'test', label: 'phase-stack', command }], requireValidationPass: true });
            if (this.tools && toolChoice !== JSON.stringify(this.tools.choice(this.project!, `sequence:${id}`)))
                throw new Error('Work tool selection changed. Review the tools and start again.');
            const grantId = crypto.randomUUID();
            const grant = createDefaultExecutionGrant({ id: grantId, revision: 1, taskId: task.id,
                acceptedAt: new Date().toISOString(),
                ...(shown?.locality === 'local' && this.tools ? { toolSelection: this.tools.snapshot(this.project!,
                    `sequence:${id}`, task.id, 1, shown, hasApprovedWorkCommand(command), false,
                    grantId, task.executionMode ?? 'isolated', !!command.trim()) } : {}) });
            this.acceptedGrant = false;
            this.run = await this.runtime.startSequence(this.handle!, this.project!, id, grant,
                shown?.locality === 'hosted' && this.hostedProjectDataAuthorized);
            this.message = 'Sequence task started.';
        });
    }
    async stop(): Promise<void> {
        if (!this.handle || this.selected?.status !== 'running' || this.busy) return;
        const id = this.selected.id;
        await this.perform(async () => { await this.runtime.stopSequence(this.handle!, id); this.message = 'Stop requested.'; });
    }
    async reconcile(): Promise<void> {
        if (!this.handle || !this.selected || this.busy) return;
        const id = this.selected.id;
        await this.perform(async () => {
            const current = this.current;
            const result = current?.execution === 'manual-gate' ?
                await this.runtime.reconcileManualGate(this.handle!, id) :
                await this.runtime.reconcileSequence(this.handle!, id);
            this.message = result.gateMessage ?? (result.blockedReason ? `Blocked: ${result.blockedReason}` :
                `Reconciled: ${result.status}.`);
        });
    }
    async checkpoint(): Promise<void> {
        if (!this.handle || !this.selected ||
            !['checkpoint-pending', 'checkpoint-failed'].includes(this.selected.blockedReason ?? '') ||
            this.busy) return;
        const id = this.selected.id;
        await this.perform(async () => { await this.runtime.checkpointSequence(this.handle!, id);
            this.message = 'Checkpoint verified.'; });
    }
    private async perform(action: () => Promise<void>): Promise<void> {
        this.busy = true; this.message = ''; this.changed();
        try { await action(); }
        catch (error) {
            if (error instanceof Error && /Dirty worktree changed since acceptance/u.test(error.message)) {
                this.message = 'Worktree changed after acceptance. Review and accept the current dirty basis again.';
            } else this.message = this.errorMessage(error);
        }
        finally { this.busy = false; await this.refresh(); this.changed(); }
    }
}
