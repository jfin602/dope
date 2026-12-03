import { AGENT_SCHEMA_VERSION, createDefaultExecutionGrant, createMCPObservationExecutionGrant, parseAgentTask } from '@dope/agent-core';
import type { AgentModelPolicy, AgentRun, AgentRunEvent, AgentTask, AgentTaskSequence,
    WorkExecutionStrategy } from '@dope/agent-core';
import type { WorkMCPObservationScope } from '@dope/agent-core/lib/authority';
import { compileWorkStep, type WorkStepDraft, type WorkStepDraftStep } from '@dope/agent-core/lib/work-step-draft';
import { findEligibleModels, futureFeatureRoleRequest, resolveAIRole } from '@dope/ai';
import type { AIInventoryState } from '@dope/contracts/lib/ai-registry-service';
import type { AIRegistryService } from '@dope/contracts/lib/ai-registry-service';
import type { AIRolePolicyService } from '@dope/contracts/lib/ai-role-policy-service';
import type { AgentRuntimeService, PendingWorkMCPObservation, WorktreeReview } from '@dope/contracts/lib/agent-runtime-service';
import { hasApprovedWorkCommand, type WorkToolPreferences } from './work-tool-preferences';

export type PiReasoningLevel = 'off' | 'low' | 'medium' | 'high';
const piReasoningLevels: readonly PiReasoningLevel[] = ['off', 'low', 'medium', 'high'];
export interface AgentTarget { connectionId: string; modelId: string; label: string; locality: 'local' | 'hosted';
    context?: number; reasoningLevels: readonly PiReasoningLevel[] }
export class AgentRunController {
    project?: string;
    handle?: string;
    runs: AgentRun[] = [];
    sequences: AgentTaskSequence[] = [];
    selected?: AgentRun;
    task?: AgentTask;
    events: AgentRunEvent[] = [];
    exactTargets: AgentTarget[] = [];
    resolved?: AgentTarget;
    targetMessage = '';
    message = '';
    busy = false;
    accepted = false;
    hostedProjectDataAuthorized = false;
    mcpOffer?: WorkMCPObservationScope;
    mcpAccepted = false;
    pendingMCP: PendingWorkMCPObservation[] = [];
    objective = '';
    instructions = '';
    forkedFromRunId?: string;
    validationCommand = '';
    executionMode: 'isolated' | 'direct' = 'direct';
    executionStrategy: WorkExecutionStrategy = 'standard';
    stepDraft?: WorkStepDraft;
    draftSteps: WorkStepDraftStep[] = [];
    draftBusy = false;
    draftError = '';
    draftRevision = 0;
    reasoningLevel: PiReasoningLevel = 'off';
    worktreeReview?: WorktreeReview;
    commitMessage = 'Checkpoint before Work';
    policy: AgentModelPolicy = { kind: 'follow-coding-agent' };
    private sequence = 0;
    private refreshing = false;
    private serial = 0;

    constructor(private readonly runtime: AgentRuntimeService, private readonly registry: AIRegistryService,
        private readonly roles: AIRolePolicyService, private readonly changed: () => void,
        private readonly tools?: WorkToolPreferences) {}

    async attach(project?: string): Promise<void> {
        const serial = ++this.serial;
        this.project = project; this.handle = undefined; this.runs = []; this.sequences = []; this.selected = undefined;
        this.task = undefined; this.events = []; this.sequence = 0; this.accepted = false; this.hostedProjectDataAuthorized = false;
        this.mcpOffer = undefined; this.mcpAccepted = false; this.pendingMCP = [];
        this.objective = ''; this.instructions = ''; this.validationCommand = ''; this.executionMode = 'direct';
        this.executionStrategy = 'standard'; this.stepDraft = undefined; this.draftSteps = [];
        this.draftBusy = false; this.draftError = ''; this.draftRevision++;
        this.reasoningLevel = 'off';
        this.worktreeReview = undefined;
        this.forkedFromRunId = undefined;
        this.changed();
        if (!project) return;
        try {
            const { projectHandle } = await this.runtime.attach(project);
            if (serial !== this.serial) return;
            this.handle = projectHandle;
            await this.refresh();
            await this.resolveTarget();
        } catch {
            if (serial === this.serial) { this.message = 'Agent Run could not attach to this project.'; this.changed(); }
        }
    }

    private localEndpointReady(endpoint: string): boolean {
        try { const url = new URL(endpoint); return url.protocol === 'http:' && !url.username && !url.password &&
            !url.search && !url.hash && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
            ['/', '/v1', '/v1/'].includes(url.pathname); } catch { return false; }
    }
    async resolvePolicyTarget(policy: AgentModelPolicy): Promise<{ target?: AgentTarget; targets: AgentTarget[]; reason: string }> {
        const inventory = await this.registry.inventory();
        const eligible = findEligibleModels(inventory.registry, { capabilities: ['agentExecution'],
            enabledOnly: true, usableOnly: true, loadedLocalModels: inventory.loadedLocalModels }, inventory.observations);
        const targets = eligible.models.filter(model => {
            const connection = inventory.registry.connections.find(item => item.id === model.connectionId);
            return model.capabilities.agentExecution?.source === 'adapter-known' &&
                (model.locality === 'local' ? connection?.config.type === 'local' && connection.config.runtime === 'lm-studio' &&
                    this.localEndpointReady(connection.config.endpoint) &&
                    (inventory.loadedLocalModels?.find(item => item.connectionId === model.connectionId &&
                        item.providerModelKey === model.providerModelKey)?.contextWindowTokens ?? 0) >= 2304 :
                    connection?.config.type === 'codex' && connection.config.runtime === 'app-server' &&
                    connection.codexAccount?.status === 'signed-in' && connection.codexAccount.planUsage === 'available' &&
                    Boolean(connection.codexAccount.accountId));
        }).map(model => this.labelTarget(inventory, model.connectionId, model.providerModelKey));
        const roles = await this.roles.list();
        const request = futureFeatureRoleRequest('coding-agent', true);
        const resolution = resolveAIRole({ policy: roles, inventory: inventory.registry, observations: inventory.observations,
            loadedLocalModels: inventory.loadedLocalModels ?? [], roleId: 'coding-agent',
            requestHard: request.requestHard, hostedProjectDataAuthorized: true });
        const candidate = resolution.candidates[0]?.target;
        const target = policy.kind === 'exact' ? targets.find(item => item.connectionId === policy.connectionId &&
            item.modelId === policy.modelId) : candidate && targets.find(item => item.connectionId === candidate.connectionId &&
                item.modelId === candidate.modelId);
        const reason = target ? '' : policy.kind === 'exact' ? 'Selected Coding Agent is unavailable, unprobed or has insufficient observed context.' :
            resolution.excluded[0]?.reason ? `Coding Agent unavailable: ${resolution.excluded[0].reason}. Check AI Center readiness and loaded context.` :
            'No eligible Coding Agent target. Configure a ready model in AI Center.';
        return { target, targets, reason };
    }
    async resolveTarget(): Promise<void> {
        const serial = this.serial, policy = this.policy;
        try {
            const result = await this.resolvePolicyTarget(policy);
            if (serial !== this.serial || policy !== this.policy) return;
            const previous = this.resolved;
            this.exactTargets = result.targets;
            this.resolved = result.target;
            if (result.target?.locality === 'local' &&
                !result.target.reasoningLevels.includes(this.reasoningLevel))
                this.reasoningLevel = result.target.reasoningLevels[0];
            if (previous && (!result.target || previous.connectionId !== result.target.connectionId ||
                previous.modelId !== result.target.modelId || previous.locality !== result.target.locality)) {
                this.accepted = false; this.hostedProjectDataAuthorized = false;
                this.draftRevision++;
            }
            this.targetMessage = result.target ? `Coding Agent target: ${result.target.label} (${result.target.locality}${
                result.target.context ? `, observed context ${result.target.context} tokens` : ''})` : result.reason;
            this.mcpOffer = undefined;
            this.mcpAccepted = false;
            if (this.handle && result.target?.locality === 'local' && this.runtime.workMCPObservationOffer) {
                const offer = await this.runtime.workMCPObservationOffer(this.handle,
                    result.target.connectionId, result.target.modelId).catch(() => undefined);
                if (serial !== this.serial || policy !== this.policy) return;
                this.mcpOffer = offer;
            }
            this.changed();
        } catch {
            if (serial === this.serial) { this.resolved = undefined; this.exactTargets = [];
                this.accepted = false; this.hostedProjectDataAuthorized = false;
                this.targetMessage = 'Coding Agent target could not be resolved.'; this.changed(); }
        }
    }
    private labelTarget(state: AIInventoryState, connectionId: string, modelId: string): AgentTarget {
        const connection = state.registry.connections.find(item => item.id === connectionId);
        const model = state.registry.models.find(item => item.connectionId === connectionId && item.providerModelKey === modelId);
        const reasoning = model?.capabilities.localReasoning?.source === 'provider-reported' ?
            model.capabilities.localReasoning.value : undefined;
        const reasoningLevels = reasoning?.format === 'qwen-chat-template' ?
            (reasoning.values.includes('on') ? ['medium'] : []) :
            piReasoningLevels.filter(level => level === 'off' || reasoning?.values.includes(level));
        return { connectionId, modelId, label: `${connection?.alias ?? 'Connection'} · ${model?.label ?? 'Model'}`,
            reasoningLevels: model?.locality === 'local' ? reasoningLevels as PiReasoningLevel[] : [],
            locality: model?.locality ?? 'hosted', context: state.loadedLocalModels?.find(item =>
                item.connectionId === connectionId && item.providerModelKey === modelId)?.contextWindowTokens };
    }
    setPolicy(policy: AgentModelPolicy): void { this.policy = policy; this.accepted = false; this.hostedProjectDataAuthorized = false;
        this.draftRevision++;
        this.worktreeReview = undefined;
        this.mcpOffer = undefined; this.mcpAccepted = false; this.resolved = undefined; void this.resolveTarget(); this.changed(); }
    edit(objective: string, instructions: string): void { this.objective = objective; this.instructions = instructions;
        this.accepted = false; this.worktreeReview = undefined; this.draftRevision++; }
    prepareNewWork(): void {
        this.objective = ''; this.instructions = ''; this.validationCommand = '';
        this.executionMode = 'direct'; this.reasoningLevel = 'off'; this.policy = { kind: 'follow-coding-agent' };
        this.executionStrategy = 'standard'; this.stepDraft = undefined; this.draftSteps = [];
        this.draftBusy = false; this.draftError = ''; this.draftRevision++;
        this.forkedFromRunId = undefined; this.worktreeReview = undefined;
        this.commitMessage = 'Checkpoint before Work'; this.message = '';
        this.accepted = false; this.hostedProjectDataAuthorized = false; this.mcpAccepted = false;
        this.mcpOffer = undefined; this.resolved = undefined;
        this.targetMessage = 'Resolving Coding Agent…';
        void this.resolveTarget(); this.changed();
    }
    setValidation(command: string, notify = true): void { this.validationCommand = command; this.accepted = false;
        this.worktreeReview = undefined; if (notify) this.changed(); }
    setExecutionMode(mode: 'isolated' | 'direct'): void {
        this.executionMode = mode; this.worktreeReview = undefined; this.changed();
    }
    setExecutionStrategy(strategy: WorkExecutionStrategy): void {
        this.executionStrategy = strategy; this.worktreeReview = undefined; this.draftRevision++; this.changed();
    }
    get draftCurrent(): boolean { return !!this.stepDraft && this.stepDraft.objective === this.objective.trim() &&
        this.stepDraft.taskText === this.instructions.trim() &&
        this.resolved?.locality === 'local' && this.stepDraft.connectionId === this.resolved.connectionId &&
        this.stepDraft.modelId === this.resolved.modelId; }
    get acceptedSteps(): boolean { return this.draftCurrent && this.stepDraft?.status === 'accepted' &&
        JSON.stringify(this.draftSteps) === JSON.stringify(this.stepDraft.steps); }
    setDraftStep(index: number, field: keyof WorkStepDraftStep, value: string | string[]): void {
        if (!this.stepDraft || this.stepDraft.status !== 'draft' || !this.draftSteps[index]) return;
        this.draftSteps[index] = { ...this.draftSteps[index], [field]: value };
        this.draftRevision++; this.worktreeReview = undefined; this.changed();
    }
    async draftWorkSteps(): Promise<void> {
        if (!this.handle || !this.resolved || this.resolved.locality !== 'local' ||
            !this.objective.trim() || !this.instructions.trim() || this.draftBusy) return;
        const serial = this.serial, handle = this.handle, objective = this.objective.trim(),
            taskText = this.instructions.trim();
        const target = this.resolved!;
        this.stepDraft = undefined; this.draftSteps = []; this.draftRevision++;
        this.draftBusy = true; this.draftError = ''; this.changed();
        try {
            const draft = await this.runtime.draftWorkSteps(handle, objective, taskText,
                target.connectionId, target.modelId, this.reasoningLevel);
            if (serial !== this.serial || handle !== this.handle || objective !== this.objective.trim() ||
                taskText !== this.instructions.trim() ||
                this.resolved?.connectionId !== target.connectionId || this.resolved?.modelId !== target.modelId) return;
            this.stepDraft = draft; this.draftSteps = draft.steps.map(step => ({ ...step, provenance: [...step.provenance] }));
            this.draftError = draft.error ?? '';
            this.draftRevision++;
        } catch (error) {
            if (serial === this.serial && handle === this.handle)
                this.draftError = error instanceof Error ? error.message : 'Work Step drafting unavailable';
        } finally { if (serial === this.serial && handle === this.handle) {
            this.draftBusy = false; this.changed(); } }
    }
    async reviewDraft(decision: 'accepted' | 'rejected'): Promise<void> {
        const draft = this.stepDraft, handle = this.handle, target = this.resolved;
        if (!draft || draft.status !== 'draft' || !handle || !target || !this.draftCurrent || this.draftBusy) return;
        const serial = this.serial, revision = this.draftRevision;
        this.draftBusy = true; this.draftError = ''; this.changed();
        try {
            const reviewed = await this.runtime.reviewWorkStepDraft(handle, draft.id, draft.revision,
                decision, this.draftSteps, this.objective.trim(), this.instructions.trim(),
                target.connectionId, target.modelId);
            if (serial !== this.serial || handle !== this.handle || revision !== this.draftRevision ||
                !this.draftCurrent || this.stepDraft?.id !== draft.id) return;
            this.stepDraft = reviewed; this.draftSteps = reviewed.steps; this.draftRevision++;
        } catch (error) { if (serial === this.serial && handle === this.handle)
            this.draftError = error instanceof Error ? error.message : 'Work Step review unavailable'; }
        finally { if (serial === this.serial && handle === this.handle) {
            this.draftBusy = false; this.changed(); } }
    }
    setReasoningLevel(level: PiReasoningLevel): void {
        if (!piReasoningLevels.includes(level)) return;
        this.reasoningLevel = level; this.worktreeReview = undefined; this.changed();
    }
    cancelWorktreeReview(): void { this.worktreeReview = undefined; this.message = ''; this.changed(); }
    async commitWorktree(): Promise<AgentRun | undefined> {
        if (!this.handle || !this.worktreeReview || this.busy) return;
        this.busy = true; this.message = ''; this.changed();
        try {
            await this.runtime.commitWorktree(this.handle, this.worktreeReview.fingerprint, this.commitMessage);
            this.worktreeReview = undefined;
        } catch (error) {
            this.message = error instanceof Error ? error.message : 'Commit failed. Review project changes and retry.';
            this.busy = false; this.changed(); return;
        }
        this.busy = false; this.changed();
        return this.start();
    }
    acceptGrant(accepted: boolean): void { this.accepted = accepted; this.changed(); }
    acceptMCPObservation(accepted: boolean): void { this.mcpAccepted = accepted && !!this.mcpOffer;
        this.accepted = false; this.changed(); }
    async decideMCPObservation(runId: string, requestId: string, approved: boolean): Promise<void> {
        if (!this.handle) return;
        try { await this.runtime.decideWorkMCPObservation(this.handle, runId, requestId, approved); }
        catch { this.message = 'MCP observation approval expired or no longer belongs to this Work run.'; }
        await this.refresh(); this.changed();
    }
    authorizeHostedProjectData(authorized: boolean): void { this.hostedProjectDataAuthorized = authorized; this.changed(); }
    get canStart(): boolean { return Boolean((this.executionMode !== 'direct' ||
        this.resolved?.locality === 'local') &&
        (this.resolved?.locality !== 'hosted' || this.hostedProjectDataAuthorized) && this.handle && this.project && this.resolved &&
        (this.resolved?.locality !== 'local' || !this.tools ||
            !this.tools.resolve(this.project ?? '', 'direct', hasApprovedWorkCommand(this.validationCommand),
                this.mcpAccepted, !!this.validationCommand.trim()).unavailable.length) &&
        (this.resolved?.locality !== 'local' || this.resolved.reasoningLevels.includes(this.reasoningLevel)) &&
        (this.resolved?.locality === 'local' || this.executionStrategy === 'standard') &&
        (!['sequential', 'isolated-steps'].includes(this.executionStrategy) || this.acceptedSteps) &&
        this.objective.trim() && this.instructions.trim() && !this.busy && !this.runs.some(run =>
            ['pending', 'running', 'blocked', 'cancelling'].includes(run.status))); }
    async start(continueDirty = false): Promise<AgentRun | undefined> {
        if (!this.canStart || !this.handle || !this.project) return;
        const toolChoice = this.tools && JSON.stringify(this.tools.choice(this.project, 'direct'));
        const approvedDraft = JSON.stringify([this.objective, this.instructions, this.validationCommand,
            this.policy, this.executionMode, this.reasoningLevel, this.executionStrategy, this.stepDraft?.id,
            this.draftRevision]);
        this.busy = true; this.message = ''; this.changed();
        try {
            const review = await this.runtime.previewWorktree(this.handle);
            if (continueDirty && review.fingerprint !== this.worktreeReview?.fingerprint) {
                this.worktreeReview = review;
                this.message = 'Project source changed since review. Review the current files and choose Start again.';
                return;
            }
            if (!review.clean && !continueDirty) {
                this.worktreeReview = review; return;
            }
            this.worktreeReview = undefined;
            const shown = this.resolved!;
            const fresh = (await this.resolvePolicyTarget(this.policy)).target;
            if (!fresh || fresh.connectionId !== shown.connectionId || fresh.modelId !== shown.modelId ||
                fresh.locality !== shown.locality || (fresh.locality === 'hosted' && !this.hostedProjectDataAuthorized))
                throw new Error('Coding Agent selection changed. Review the target and approve again.');
            if (fresh.locality === 'local' && !fresh.reasoningLevels.includes(this.reasoningLevel))
                throw new Error('Selected Pi reasoning level is unavailable for this model. Review the choice and start again.');
            if (this.tools && toolChoice !== JSON.stringify(this.tools.choice(this.project, 'direct')))
                throw new Error('Work tool selection changed. Review the tools and start again.');
            if (approvedDraft !== JSON.stringify([this.objective, this.instructions, this.validationCommand,
                this.policy, this.executionMode, this.reasoningLevel, this.executionStrategy, this.stepDraft?.id,
                this.draftRevision]))
                throw new Error('Work task changed. Review the task and start again.');
            let mcpScope: WorkMCPObservationScope | undefined;
            if (this.mcpAccepted && this.tools?.resolve(this.project, 'direct',
                hasApprovedWorkCommand(this.validationCommand), true).tools.includes('mcp_godot_server_info')) {
                if (!this.mcpOffer || fresh.locality !== 'local') throw new Error('Work MCP observation offer changed');
                const offered = await this.runtime.workMCPObservationOffer(this.handle,
                    fresh.connectionId, fresh.modelId);
                if (!offered || offered.projectKey !== this.mcpOffer.projectKey ||
                    offered.serverId !== this.mcpOffer.serverId ||
                    offered.registrationRevision !== this.mcpOffer.registrationRevision ||
                    offered.catalogRevision !== this.mcpOffer.catalogRevision ||
                    offered.toolName !== this.mcpOffer.toolName)
                    throw new Error('Work MCP observation offer changed');
                mcpScope = offered;
            }
            const hostedAuthorized = shown.locality === 'hosted' && this.hostedProjectDataAuthorized;
            const task = parseAgentTask({ version: AGENT_SCHEMA_VERSION, id: crypto.randomUUID(), createdAt: new Date().toISOString(),
                objective: this.objective.trim(), instructions: this.instructions.trim(), projectRoot: '.',
                modelPolicy: ['sequential', 'isolated-steps'].includes(this.executionStrategy) ?
                    { kind: 'exact', connectionId: fresh.connectionId, modelId: fresh.modelId } : this.policy,
                controls: fresh.locality === 'local' ?
                    { reasoningEffort: this.reasoningLevel } : {}, authority: { profile: 'phase-8b-project' },
                executionMode: this.executionMode,
                ...(fresh.locality === 'local' ? { executionStrategy: this.executionStrategy,
                    ...(['sequential', 'isolated-steps'].includes(this.executionStrategy) && this.acceptedSteps ?
                        { reviewedSteps: this.draftSteps.map(compileWorkStep), stepDraftId: this.stepDraft!.id } : {}) } : {}),
                completion: { validation: this.validationCommand.trim() ?
                    [{ kind: 'test', label: 'Required validation', command: this.validationCommand.trim() }] : [],
                    requireValidationPass: !!this.validationCommand.trim() }, origin: { kind: 'direct' },
                ...(this.forkedFromRunId ? { forkedFromRunId: this.forkedFromRunId } : {}),
                reviewPolicy: { kind: 'required' as const } });
            this.task = await this.runtime.createTask(this.handle, task);
            if (approvedDraft !== JSON.stringify([this.objective, this.instructions, this.validationCommand,
                this.policy, this.executionMode, this.reasoningLevel, this.executionStrategy, this.stepDraft?.id,
                this.draftRevision]))
                throw new Error('Work task or strategy changed. Review the setup and start again.');
            if (this.tools && toolChoice !== JSON.stringify(this.tools.choice(this.project, 'direct')))
                throw new Error('Work tool selection changed. Review the tools and start again.');
            const grantId = crypto.randomUUID();
            const grantInput = { id: grantId, revision: 1, taskId: task.id,
                acceptedAt: new Date().toISOString(), ...(fresh.locality === 'local' && this.tools ?
                    { toolSelection: this.tools.snapshot(this.project, 'direct', task.id, 1, fresh,
                        hasApprovedWorkCommand(this.validationCommand), !!mcpScope, grantId,
                        task.executionMode ?? 'direct', !!this.validationCommand.trim()) } : {}) };
            const grant = mcpScope ? createMCPObservationExecutionGrant({ ...grantInput,
                mcpObservation: mcpScope }) : createDefaultExecutionGrant(grantInput);
            const start = fresh.locality === 'local' ? this.runtime.startWorkSession.bind(this.runtime) :
                this.runtime.start.bind(this.runtime);
            const run = await start(this.handle, this.project, task.id, grant, hostedAuthorized,
                review.sourceKind === 'folder' || continueDirty && !review.clean ? review.fingerprint : undefined);
            this.selected = run; this.accepted = false; this.hostedProjectDataAuthorized = false; this.mcpAccepted = false;
            this.forkedFromRunId = undefined;
            await this.refresh();
            return run;
        } catch (error) { this.message = error instanceof Error ? error.message :
            'Agent Run could not start. Review the project, target and tools, then retry.'; }
        finally { this.busy = false; this.changed(); }
    }
    async stop(): Promise<void> {
        if (!this.handle || !this.selected || !['pending', 'running', 'blocked'].includes(this.selected.status) || this.busy) return;
        this.busy = true; this.changed();
        try { this.selected = await this.runtime.stop(this.handle, this.selected.id); await this.refresh(); }
        catch { this.message = 'Stop request failed. Check the run status and retry.'; }
        finally { this.busy = false; this.changed(); }
    }
    async select(runId: string): Promise<void> {
        if (!this.handle) return;
        const run = await this.runtime.readRun(this.handle, runId);
        if (!run) return;
        this.selected = run; this.task = await this.runtime.readTask(this.handle, run.taskId);
        this.events = []; this.sequence = 0;
        await this.refresh();
    }
    async resumeManualGate(sequenceId: string): Promise<void> {
        if (!this.handle || this.busy) return;
        this.busy = true; this.message = ''; this.changed();
        try {
            const result = await this.runtime.reconcileManualGate(this.handle, sequenceId);
            this.message = result.gateMessage ?? (result.status === 'completed' ?
                'Manual closeout checkpoint verified.' : 'Manual checkpoint verified; next entry is ready.');
            this.sequences = await this.runtime.listSequences(this.handle);
        } catch { this.message = 'Manual gate reconciliation failed. Inspect the repository and retry.'; }
        finally { this.busy = false; this.changed(); }
    }
    async refresh(): Promise<void> {
        if (!this.handle || this.refreshing) return;
        this.refreshing = true;
        const handle = this.handle;
        try {
            const before = JSON.stringify(this.runs.map(run => [run.id, run.status, run.endedAt, run.changedFiles.length, run.validationResults.length, run.changeSummary?.summary]));
            const priorGates = JSON.stringify(this.sequences);
            const priorMCP = JSON.stringify(this.pendingMCP);
            const priorSequence = this.sequence;
            [this.runs, this.sequences, this.pendingMCP] = await Promise.all([this.runtime.listRuns(handle),
                this.runtime.listSequences(handle), this.runtime.pendingWorkMCPObservations ?
                    this.runtime.pendingWorkMCPObservations(handle) : Promise.resolve([])]);
            if (this.handle !== handle) return;
            if (this.selected) this.selected = this.runs.find(item => item.id === this.selected?.id) ?? this.selected;
            else if (this.runs.length) { this.selected = this.runs[0]; this.task = await this.runtime.readTask(handle, this.selected.taskId); }
            if (this.selected) {
                for (let page = 0; page < 4; page++) {
                    const result = await this.runtime.readEvents(handle, this.selected.id, this.sequence, 100);
                    if (this.handle !== handle) return;
                    this.events.push(...result.events); this.events = this.events.slice(-300);
                    this.sequence = result.nextSequence;
                    if (!result.hasMore) break;
                }
            }
            if (priorGates !== JSON.stringify(this.sequences) ||
                priorMCP !== JSON.stringify(this.pendingMCP) ||
                before !== JSON.stringify(this.runs.map(run => [run.id, run.status, run.endedAt, run.changedFiles.length, run.validationResults.length, run.changeSummary?.summary])) ||
                priorSequence !== this.sequence) this.changed();
        } catch { this.message = 'Agent Run activity could not be refreshed.'; this.changed(); }
        finally { this.refreshing = false; }
    }
}
