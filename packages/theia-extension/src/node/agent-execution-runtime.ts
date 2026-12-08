import { randomUUID } from 'node:crypto';
import { AGENT_SCHEMA_VERSION, checkEffect, createBlockedProposedAction, isModelCapacityFailure, parseAgentTask, parseExecutionGrant, parseWorkMCPObservationReceipt, projectPath, sourceBasisId, verifiedNoEffectWorkSegment, recordContextRequest, recordContextUsage } from '@dope/agent-core';
import type { AgentExecutionAdapter, AgentExecutionEvent, AgentExecutionHandle, AgentModelPolicy, AgentRun,
    AgentRunEvent, AgentTask, ExecutionGrant, ExecutionProvenance, AgentExecutionRequest, AgentTranscriptInput,
    WorkDocumentRead, WorkSession, WorkStepProgress, FolderBasis } from '@dope/agent-core';
import { AgentStore } from '@dope/agent-core/lib/node/agent-store';
import { captureGitBasis, captureGitFinal, captureGitPathStats } from '@dope/agent-core/lib/node/git-evidence';
import { assertSourceBasis, captureSourceBasis } from '@dope/agent-core/lib/node/source-evidence';
import { captureFolderEvidence } from '@dope/agent-core/lib/node/folder-evidence';
import { ExecutionWorkspace, PromotionFailure } from '@dope/agent-core/lib/node/execution-workspace';
import { DirectWorkJournal } from '@dope/agent-core/lib/node/direct-work-journal';
import type { DirectChange } from '@dope/agent-core/lib/node/direct-work-journal';
import { preflightLocalToolSandbox } from '@dope/agent-core/lib/node/local-tool-sandbox';
import type { LocalSandboxPreflight } from '@dope/agent-core/lib/node/local-tool-sandbox';
import type { LocalProcessCommand } from '@dope/agent-core/lib/node/local-tool-broker';
import { CandidateValidationRunner } from '@dope/agent-core/lib/node/candidate-validation';
import { ChangeLockAuthority } from '@dope/agent-core/lib/node/change-lock-authority';
import { WORK_TOOL_CATALOG_REVISION } from '@dope/agent-core/lib/work-tool-selection';
import { AcceptedDirtyBasis, assertDirtyBasis, captureDirtyBasis } from '@dope/agent-core/lib/node/dirty-basis';
import type { AIInventoryController } from './ai-registry-backend';
import type { AIRoleRoutingService } from './ai-role-routing';
import { futureFeatureRoleRequest } from '@dope/ai';
import type { SoftwareMapIndex } from '@dope/code-analysis/lib/node/software-map-index';
import { appliedMapImpact } from './agent-map-impact';
import { providerSetup } from './provider-setup';
import { projectWorkTaskContract } from './work-task-contract';
import { verifyRecoveryReads, workRecoveryContext } from './work-recovery';
import { verifiedBenignDirectListDenial } from './work-no-effect-recovery';
import type { PlanningStore } from '@dope/visual-planning/lib/node/planning-store';
import type { RoadmapStore } from '@dope/project-intelligence/lib/node/roadmap-store';
import type { DirectWorkReview } from '@dope/contracts/lib/agent-runtime-service';
import type { PiWorkExecutionAdapter } from './pi-work-execution';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { lstat, realpath } from 'node:fs/promises';

interface Active {
    root: string; run?: AgentRun; task?: AgentTask; handle?: AgentExecutionHandle; workspace?: ExecutionWorkspace; grant?: ExecutionGrant;
    interrupting?: Promise<void>;
    ready: Promise<void>; releaseReady(): void;
    finished: Promise<void>; releaseFinished(): void;
    tail: Promise<unknown>; sequence: number; observations: number;
    stopping: boolean; denied: boolean; interruptionFailed: boolean;
    sourceDriftDenied?: boolean; terminalError?: Error;
    toolRequested?: boolean; initialCandidateFingerprint?: string;
    validationAbort?: AbortController;
    wakeWait?: () => void;
    commands: Map<string, { command: string; started: number }>;
    transcriptCommands: Set<string>; lastMessage?: string; transcriptAt?: string; transcriptIncomplete?: boolean;
    workCalls: Map<string, { name: string; phase: string }>;
    contextRequests: Map<number, import('@dope/agent-core').ContextRequestMetric>;
    lastContextId?: string;
    workSessionId?: string;
    lockPolicy?: NonNullable<WorkSession['lockPolicy']>;
    releaseLockProcess?: () => void;
    budgetExhausted?: boolean; reasoningObservations?: number; reasoningGap?: boolean;
    directJournal?: DirectWorkJournal;
}

/** Codex reports the shell invocation, not only its argument. Keep the match exact so a
 * compound or extended command cannot satisfy a required validation target. */
function matchesValidationCommand(observed: string, target: string): boolean {
    const command = observed.trim();
    return command === target || command === `/bin/bash -lc ${target}` ||
        (!target.includes("'") && command === `/bin/bash -lc '${target}'`);
}

/** Persist only checked broker read identities. Model interpretations remain unknown. */
function observedDocumentRead(observation: AgentExecutionEvent): WorkDocumentRead | undefined {
    if (observation.kind !== 'work-observation' || observation.toolName !== 'read' ||
        observation.phase !== 'completed' || !observation.brokerInvoked || !observation.detail) return undefined;
    try {
        const detail = JSON.parse(observation.detail) as { document?: Record<string, unknown> };
        const doc = detail.document;
        if (!doc || doc.read !== true || doc.clipped !== false ||
            typeof doc.path !== 'string' || !/\.(?:md|txt)$/iu.test(doc.path) ||
            typeof doc.sourceHash !== 'string' || !/^[a-f0-9]{64}$/u.test(doc.sourceHash) ||
            typeof doc.contentHash !== 'string' || !/^[a-f0-9]{64}$/u.test(doc.contentHash) ||
            typeof doc.question !== 'string' || !doc.question.trim() || doc.question.length > 100 ||
            ![doc.offset, doc.endOffset, doc.fileBytes].every(value => Number.isSafeInteger(value) && (value as number) >= 0) ||
            (doc.offset as number) > (doc.endOffset as number) ||
            (doc.endOffset as number) > (doc.fileBytes as number)) return undefined;
        return { path: projectPath(doc.path),
            ...(typeof doc.section === 'string' && doc.section.length <= 100 ? { section: doc.section } : {}),
            question: doc.question, sourceHash: doc.sourceHash,
            contentHash: doc.contentHash,
            offset: doc.offset as number, endOffset: doc.endOffset as number, fileBytes: doc.fileBytes as number };
    } catch { return undefined; }
}

function phaseStackReviewScope(instructions: string): { delegablePaths: string[]; humanReservedPaths: string[] } | undefined {
    const lines = instructions.split('\n');
    const paths = (heading: string): string[] | undefined => {
        const start = lines.indexOf(heading);
        if (start < 0) return undefined;
        const values: string[] = [];
        for (let index = start + 1; lines[index]?.startsWith('- '); index++) values.push(lines[index].slice(2));
        return values;
    };
    const delegated = paths('Delegable paths:');
    const reserved = paths('Human reserved paths:');
    if (!delegated && !reserved) return undefined; // Historical authored stacks had no structured scope.
    if (!delegated?.length || !reserved?.length) throw new Error('Incomplete phase-stack delegation scope');
    const delegablePaths = delegated.map(path => projectPath(path));
    const humanReservedPaths = reserved.length === 1 && reserved[0] === 'none' ? [] :
        reserved.map(path => projectPath(path));
    if (new Set([...delegablePaths, ...humanReservedPaths]).size !==
        delegablePaths.length + humanReservedPaths.length)
        throw new Error('Duplicate phase-stack delegation scope');
    return { delegablePaths, humanReservedPaths };
}
function directApplied(changes: readonly DirectChange[]): NonNullable<AgentRun['directApplied']> {
    const first = new Map<string, DirectChange>();
    const latest = new Map<string, DirectChange>();
    for (const change of changes) {
        if (change.result === 'not-applied') continue;
        if (!first.has(change.path)) first.set(change.path, change);
        latest.set(change.path, change);
    }
    return [...latest].map(([path, change]) => ({ path, operation: first.get(path)!.operation,
        before: first.get(path)!.before, after: change.after,
        result: change.result === 'completed' ? 'applied' as const : 'uncertain' as const }));
}

/** Owns mutation lifecycle and restart reconciliation across RPC connections. */
export class AgentExecutionRuntime {
    private readonly active = new Map<string, Active>();
    private readonly reviewDecisions = new Set<string>();
    private readonly directReverts = new Set<string>();
    private readonly editorGuards = new Map<string, Set<{
        unsaved(path: string): Promise<boolean>; refresh(path: string): Promise<boolean> }>>();
    private disposed = false;

    constructor(private readonly store: AgentStore,
        private readonly routing: Pick<AIRoleRoutingService, 'resolve'>,
        private readonly inventory: Pick<AIInventoryController, 'inventory'>,
        private readonly adapters: ReadonlyMap<string, AgentExecutionAdapter>,
        private readonly capacityRetryDelayMs = 20_000,
        private readonly validationRunner = new CandidateValidationRunner(),
        private readonly mapIndex?: Pick<SoftwareMapIndex, 'status' | 'snapshot'>,
        private readonly localSandboxPreflight: () => Promise<LocalSandboxPreflight> = preflightLocalToolSandbox,
        private readonly planning?: Pick<PlanningStore, 'read'>,
        private readonly roadmap?: Pick<RoadmapStore, 'read'>) {}

    registerEditorGuard(root: string, unsaved: (path: string) => Promise<boolean>,
        refresh: (path: string) => Promise<boolean>): () => void {
        const guards = this.editorGuards.get(root) ?? new Set();
        const guard = { unsaved, refresh };
        guards.add(guard); this.editorGuards.set(root, guards);
        return () => { guards.delete(guard); if (!guards.size) this.editorGuards.delete(root); };
    }

    localDirect(request: AgentExecutionRequest): { journal: DirectWorkJournal;
        unsaved(path: string): Promise<boolean>; refresh(path: string): Promise<boolean> } {
        const active = this.active.get(request.projectRoot);
        if (request.executionMode !== 'direct' || !active?.directJournal ||
            active.run?.id !== request.runId || active.run?.executionMode !== 'direct' ||
            active.task?.id !== request.taskId || !this.editorGuards.get(request.projectRoot)?.size)
            throw new Error('Direct Work editor conflict enforcement unavailable');
        return { journal: active.directJournal,
            unsaved: async path => {
                const guards = this.editorGuards.get(request.projectRoot);
                if (!guards?.size) throw new Error('Direct Work editor guard disconnected');
                const states = await Promise.all([...guards].map(guard => guard.unsaved(path)));
                return states.some(Boolean);
            },
            refresh: async path => {
                const guards = this.editorGuards.get(request.projectRoot);
                if (!guards?.size) return false;
                return (await Promise.all([...guards].map(guard => guard.refresh(path)))).every(Boolean);
            } };
    }
    private async unsavedDirect(root: string, path: string): Promise<boolean> {
        const guards = this.editorGuards.get(root);
        if (!guards?.size) throw new Error('Direct Work editor guard disconnected');
        return (await Promise.all([...guards].map(guard => guard.unsaved(path)))).some(Boolean);
    }
    async reviewDirectWork(root: string, runId: string): Promise<DirectWorkReview> {
        const run = await this.store.readRun(root, runId);
        if (!run || run.executionMode !== 'direct' || !run.directJournal ||
            !['completed', 'cancelled', 'failed', 'interrupted'].includes(run.status))
            throw new Error('Direct Work review is available after this run stops');
        const review = await DirectWorkJournal.review(root, join(root, run.directJournal.path));
        const completed = review.changes.filter(change => change.result === 'completed');
        const paths = [...new Set(completed.map(change => change.path))];
        const render = (bytes: string | null): string => {
            if (bytes === null) return '';
            const buffer = Buffer.from(bytes, 'base64');
            if (buffer.length > 8000 || buffer.includes(0)) return '[Binary or large file: inspect in editor]';
            try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
            catch { return '[Non-text file: inspect in editor]'; }
        };
        const files = paths.map(path => {
            const edits = completed.filter(change => change.path === path);
            const first = edits[0], last = edits.at(-1)!;
            const before = render(first.beforeBytes), after = render(last.afterBytes);
            const diff = `--- a/${path}\n+++ b/${path}\n` +
                `${before.split('\n').filter(Boolean).map(line => `-${line}`).join('\n')}\n` +
                `${after.split('\n').filter(Boolean).map(line => `+${line}`).join('\n')}`;
            return { path, operation: first.operation, before: first.before, after: last.after,
                diff: diff.slice(0, 20_000), conflict: review.conflicts.includes(path),
                reverted: review.reverts.some(item => item.path === path && item.result === 'reverted') };
        });
        const uncertain = review.changes.some(change => change.result === 'uncertain' || change.result === 'prepared') ||
            review.reverts.some(item => item.result === 'uncertain' || item.result === 'prepared');
        const basis = run.basis?.folder ? undefined : await captureGitBasis(root).catch(() => undefined);
        const dirty = run.basis?.folder ? undefined : await captureDirtyBasis(root).catch(() => undefined);
        const applied = new Map<string, string | null>(run.acceptedDirty?.paths.map(item => [item.path, item.hash]) ?? []);
        for (const item of review.inherited) applied.set(item.path, item.after);
        for (const change of completed) applied.set(change.path, change.after);
        let exactSource = !!dirty && dirty.paths.length === applied.size && dirty.paths.every(item =>
            applied.get(item.path) === item.hash);
        if (run.basis?.folder) {
            const current = await captureFolderEvidence(root).catch(() => undefined);
            const original = run.basis.folder;
            const changed = new Map(completed.map(change => [change.path, change]));
            exactSource = !!current && current.rootDevice === original.rootDevice &&
                current.rootInode === original.rootInode && current.gitControl === original.gitControl &&
                Object.keys(current.files).length === new Set([...Object.keys(original.files),
                    ...[...changed.keys()].filter(path => !original.files[path])]).size &&
                Object.entries(current.files).every(([path, state]) => changed.has(path) ?
                    state.hash === changed.get(path)!.after :
                    JSON.stringify(state) === JSON.stringify(original.files[path]));
        }
        const validationCurrent = !uncertain && !review.conflicts.length &&
            !review.reverts.some(item => item.result === 'reverted') &&
            (run.basis?.folder ? exactSource : basis?.head === run.basis?.head) &&
            exactSource &&
            !!run.validationResults.length && run.validationResults.every(result => result.owner === 'dope' &&
                result.status === 'passed' && result.candidateFingerprint === run.candidateFingerprint);
        return { files, uncertain, validationCurrent };
    }
    async readWorkGitChanges(root: string, runId: string) {
        const run = await this.store.readRun(root, runId);
        if (!run || run.executionMode !== 'direct' || !run.directJournal || !run.basis?.head)
            return { files: [], added: 0, removed: 0 };
        const active = this.active.get(root);
        const review = active?.run?.id === runId && active.directJournal ?
            { changes: active.directJournal.changes, reverts: [] as { path: string; result: string }[] } :
            await DirectWorkJournal.review(root, join(root, run.directJournal.path));
        const reverted = new Set(review.reverts.filter(item => item.result === 'reverted').map(item => item.path));
        const paths = review.changes.filter(item => item.result === 'completed' && !reverted.has(item.path))
            .map(item => item.path);
        return captureGitPathStats(root, paths);
    }
    async revertDirectWork(root: string, runId: string, paths: string[]): Promise<DirectWorkReview> {
        if (this.directReverts.has(runId)) throw new Error('Direct Work revert already in progress');
        this.directReverts.add(runId);
        try {
        const run = await this.store.readRun(root, runId);
        if (!run || run.executionMode !== 'direct' || !run.directJournal ||
            !['completed', 'cancelled', 'failed', 'interrupted'].includes(run.status) || this.active.has(root))
            throw new Error('Stop active Work before reverting recorded Direct changes');
        const results = await DirectWorkJournal.revert(root, join(root, run.directJournal.path), paths,
            path => this.unsavedDirect(root, path));
        const latest = await this.store.readRun(root, runId);
        if (!latest) throw new Error('Direct Work run disappeared after revert');
        await this.store.updateRun(root, latest, { ...latest,
            directReverts: [...(latest.directReverts ?? []), ...results.map(result => ({ ...result,
                at: new Date().toISOString() }))] });
        return this.reviewDirectWork(root, runId);
        } finally { this.directReverts.delete(runId); }
    }
    private async assertDirectSnapshot(active: Active, delta: NonNullable<AgentRun['candidateDelta']>): Promise<void> {
        const journal = active.directJournal!;
        await journal.assertActive();
        const latest = new Map(journal.changes.filter(change => change.result === 'completed')
            .map(change => [change.path, change]));
        if (delta.effects.some(effect => !['create', 'modify'].includes(effect.kind) ||
            latest.get(effect.path)?.after !== effect.after) ||
            [...latest.keys()].some(path => !delta.effects.some(effect => effect.path === path)))
            throw new Error('Direct Work canonical and frozen validation snapshot differ');
    }

    localWorkspace(request: AgentExecutionRequest): ExecutionWorkspace {
        const active = this.active.get(request.projectRoot);
        if (!active?.workspace || active.workspace.root !== request.executionRoot ||
            active.task?.id !== request.taskId || active.grant?.id !== request.grant.id ||
            active.grant.revision !== request.grant.revision || active.stopping || active.denied ||
            active.run?.status !== 'running')
            throw new Error('Active Local execution workspace unavailable');
        return active.workspace;
    }

    localCommands(request: AgentExecutionRequest): readonly LocalProcessCommand[] {
        const active = this.active.get(request.projectRoot);
        if (!active?.task || active.task.id !== request.taskId || !active.workspace ||
            active.workspace.root !== request.executionRoot) return [];
        return active.task.completion.validation.flatMap((target, index) => {
            const words = target.command?.split(' ');
            if (!words || words[0] !== 'node' || words.length < 2 || words.some(word => !word)) return [];
            const kind = target.kind === 'test' ? 'test' : target.kind === 'build' ? 'build' : undefined;
            return kind ? [{ id: `validation-${index + 1}`, kind, executable: 'node' as const,
                argv: words.slice(1) }] : [];
        });
    }

    private async recordMapImpact(root: string, run: AgentRun): Promise<void> {
        if (run.authorityDecision?.allowed && run.appliedFiles?.length && !await this.store.readMapImpact(root, run.id))
            await this.store.writeMapImpact(root, appliedMapImpact(run, this.mapIndex, root));
    }

    activeRunId(root: string): string | undefined { return this.active.get(root)?.run?.id; }
    private async recordBlockedEffects(active: Active, effects: { kind: 'create' | 'modify' | 'delete' | 'rename'; path: string }[],
        scopeBlock?: 'delegation-scope' | 'human-reserved-scope'): Promise<void> {
        if (!active.run || !active.grant) return;
        for (const effect of effects) {
            const proposed = { kind: `project-${effect.kind}` as const, scope: 'project' as const, path: effect.path };
            if (checkEffect(active.grant, proposed).allowed && !scopeBlock) continue;
            const action = createBlockedProposedAction({ id: `action-${randomUUID()}`,
                taskId: active.run.taskId, runId: active.run.id, createdAt: new Date().toISOString(),
                effect: proposed, grant: active.grant, scopeBlock,
                rationale: scopeBlock ? 'Candidate exceeds delegated or human-reserved scope' :
                    'Candidate effect is denied by the fixed execution grant' });
            await this.store.createAction(active.root, action);
        }
    }
    async waitForRun(root: string, runId: string): Promise<AgentRun> {
        const active = this.active.get(root);
        if (active?.run?.id === runId) await active.finished;
        if (active?.run?.id === runId && active.terminalError) throw active.terminalError;
        const run = await this.store.readRun(root, runId);
        if (!run || !(['completed', 'cancelled', 'failed', 'interrupted'].includes(run.status) ||
            run.status === 'blocked' && run.candidateReview?.state === 'ready'))
            throw new Error('Agent run did not reach a durable terminal state or review hold');
        return run;
    }

    async decideCandidate(root: string, runId: string, expectedRevision: number,
        candidateFingerprint: string, decision: 'accept' | 'reject', offeredGrant?: ExecutionGrant): Promise<AgentRun> {
        if (!Number.isSafeInteger(expectedRevision) || expectedRevision !== 0 ||
            !/^[a-f0-9]{64}$/u.test(candidateFingerprint) || !['accept', 'reject'].includes(decision))
            throw new Error('Invalid candidate review decision');
        if (this.active.has(root) || this.reviewDecisions.has(root)) throw new Error('Project execution or review is active');
        this.reviewDecisions.add(root);
        let workspace: ExecutionWorkspace | undefined;
        try {
            const run = await this.store.readRun(root, runId);
            if (!run?.candidateReview || run.candidateReview.revision !== expectedRevision ||
                run.candidateReview.candidateFingerprint !== candidateFingerprint)
                throw new Error('Stale candidate review revision or fingerprint');
            if (run.reviewDecision) {
                if (run.reviewDecision.kind !== decision) throw new Error('Candidate review already decided');
                return run;
            }
            if (run.status !== 'blocked' || !run.basis || !sourceBasisId(run.basis) || !run.candidateDelta ||
                !run.executionWorkspace || run.executionWorkspace.basisHead !== sourceBasisId(run.basis))
                throw new Error('Candidate review is not ready');
            const task = await this.store.readTask(root, run.taskId);
            if (!task || !['direct', 'work-item', 'phase-stack'].includes(task.origin.kind) ||
                task.reviewPolicy?.kind !== 'required' || task.projectId !== run.projectId ||
                task.origin.kind === 'work-item' && task.origin.projectId !== run.projectId)
                throw new Error('Review task identity changed');
            const at = new Date().toISOString();
            const reviewDecision = { kind: decision, revision: expectedRevision + 1, at,
                candidateFingerprint } as const;
            if (decision === 'reject') return this.store.updateRun(root, run, { ...run,
                reviewDecision, status: 'cancelled', endedAt: at < run.startedAt! ? run.startedAt : at,
                outcome: { code: 'cancelled', summary: 'Developer rejected candidate' } });

            const grant = parseExecutionGrant(offeredGrant);
            if (grant.id !== run.grantId || grant.revision !== run.grantRevision ||
                grant.taskId !== task.id || grant.projectRoot !== task.projectRoot ||
                grant.acceptedAt < task.createdAt)
                throw new Error('Execution grant changed since candidate review');
            if (task.completion.validation.some(target =>
                !run.candidateReview!.validation.some(result => result.owner === 'dope' &&
                    result.kind === target.kind && result.label === target.label &&
                    result.status === 'passed' && result.candidateFingerprint === candidateFingerprint)))
                throw new Error('Required candidate validation is missing or stale');
            const acceptedDirty = task.origin.kind === 'phase-stack' ?
                (await this.store.listSequences(root)).find(sequence => sequence.taskId === task.id &&
                    sequence.runIds?.includes(run.id))?.acceptedDirty : run.acceptedDirty;
            if (run.basis.folder) await assertSourceBasis(root, run.basis);
            else {
                const authoritative = await captureGitBasis(root);
                if (authoritative.head !== run.basis.head ||
                    (acceptedDirty ? acceptedDirty.head !== run.basis.head : !authoritative.clean))
                    throw new Error('Authoritative Git basis changed before review decision');
            }
            if (acceptedDirty) await assertDirtyBasis(root, acceptedDirty);
            const savedRoot = await this.store.reviewCandidateRoot(root, run.id);
            if (!savedRoot) throw new Error('Frozen review candidate missing');
            workspace = await ExecutionWorkspace.restoreReview(root, savedRoot, run.candidateDelta,
                candidateFingerprint, acceptedDirty, run.basis.folder);
            const within = (parent: string, child: string): boolean => child === parent || child.startsWith(`${parent}/`);
            const scope = task.origin.kind === 'work-item' ? task.origin.scope :
                task.origin.kind === 'phase-stack' ? phaseStackReviewScope(task.instructions) : undefined;
            if (run.candidateDelta.effects.some(effect => !['create', 'modify'].includes(effect.kind) ||
                scope && !scope.delegablePaths.some(path => within(path, effect.path)) ||
                scope?.humanReservedPaths.some(path => within(path, effect.path) || within(effect.path, path)) ||
                !checkEffect(grant, { kind: `project-${effect.kind}`, scope: 'project', path: effect.path }).allowed))
                throw new Error('Review candidate exceeds delegation or execution authority');
            // The durable decision claim prevents a retry after a crash from applying twice.
            const claimed = await this.store.updateRun(root, run, { ...run, reviewDecision });
            let status: AgentRun['status'] = 'completed';
            let outcome: AgentRun['outcome'];
            let authorityDecision: AgentRun['authorityDecision'];
            let appliedFiles: string[] | undefined;
            try {
                const session = (await this.store.listWorkSessions(root)).find(item =>
                    item.segments.some(segment => segment.runId === run.id));
                if (session?.lockPolicy) await new ChangeLockAuthority().assertPolicy(root, session.lockPolicy);
                const promoted = await workspace.promote(grant, run.candidateDelta);
                authorityDecision = promoted.decision;
                appliedFiles = promoted.applied;
                if (!promoted.decision.allowed) {
                    status = 'failed';
                    outcome = { code: 'authority-denied', summary: 'Candidate promotion denied by execution grant' };
                }
            } catch (error) {
                status = 'failed';
                if (error instanceof PromotionFailure) {
                    authorityDecision = { allowed: true, blocked: [] };
                    appliedFiles = error.appliedFiles;
                }
                outcome = error instanceof Error && error.message.startsWith('CHANGE_LOCKED:') ?
                    { code: 'authority-denied', summary: error.message } :
                    { code: 'other', summary: 'Candidate promotion failed; inspect applied files' };
            }
            const evidence = run.basis.folder ? undefined : await captureGitFinal(root, run.basis).catch(() => undefined);
            if (!run.basis.folder && (!evidence || evidence.final.headChanged)) {
                status = 'failed';
                outcome = { code: 'other', summary: 'Git evidence changed or could not be captured after review' };
            }
            const endedAt = new Date().toISOString();
            const decided = await this.store.updateRun(root, claimed, { ...claimed, status,
                endedAt: endedAt < run.startedAt! ? run.startedAt : endedAt,
                ...(authorityDecision ? { authorityDecision } : {}),
                ...(appliedFiles ? { appliedFiles } : {}),
                ...(evidence ? { finalGit: evidence.final, changedFiles: evidence.changedFiles,
                    changeSummary: evidence.changeSummary } : run.basis.folder ? {
                    changedFiles: appliedFiles ?? [],
                    changeSummary: { version: AGENT_SCHEMA_VERSION, filesChanged: appliedFiles?.length ?? 0,
                        insertions: 0, deletions: 0,
                        summary: 'Folder candidate promotion recorded; no Git diff available', truncated: false }
                } : {}),
                ...(outcome ? { outcome } : {}) });
            await this.recordMapImpact(root, decided);
            return decided;
        } finally {
            await workspace?.dispose();
            this.reviewDecisions.delete(root);
        }
    }

    private serial<T>(active: Active, action: () => Promise<T>): Promise<T> {
        const next = active.tail.then(action);
        active.tail = next.catch(() => {});
        return next;
    }

    private async update(active: Active, change: (run: AgentRun) => AgentRun): Promise<AgentRun> {
        if (!active.run) throw new Error('Agent run has not started');
        const next = await this.store.updateRun(active.root, active.run, change(active.run));
        active.run = next;
        return next;
    }

    private async event(active: Active, kind: AgentRunEvent['kind'], summary: string,
        details: { path?: string; status?: AgentRun['status'] } = {}): Promise<void> {
        if (!active.run) return;
        const event: AgentRunEvent = { version: AGENT_SCHEMA_VERSION, runId: active.run.id,
            sequence: active.sequence + 1, at: new Date().toISOString(), kind, summary, ...details };
        await this.store.appendEvent(active.root, event);
        active.sequence = event.sequence;
    }

    private async transcript(active: Active, input: AgentTranscriptInput): Promise<void> {
        if (!active.run || active.transcriptIncomplete) return;
        const at = new Date().toISOString();
        const orderedAt = active.transcriptAt && at < active.transcriptAt ? active.transcriptAt : at;
        const result = await this.store.appendTranscript(active.root, active.run.id, { ...input, at: orderedAt });
        active.transcriptAt = orderedAt;
        active.transcriptIncomplete = result.incomplete;
    }

    private interrupt(active: Active): Promise<void> {
        if (!active.handle) return Promise.resolve();
        if (!active.interrupting) {
            const handle = active.handle;
            active.interrupting = Promise.resolve().then(() => handle.cancel()).catch(() => {
                active.interruptionFailed = true;
                handle.terminate?.();
            });
        }
        return active.interrupting;
    }

    private observed(active: Active, observation: AgentExecutionEvent): void {
        if ((active.stopping && observation?.kind !== 'mcp-observation') || active.denied || !active.run ||
            ['completed', 'cancelled', 'failed', 'interrupted'].includes(active.run.status)) return;
        if (!observation || !['context-request', 'context-request-summary', 'context-usage', 'context-omitted', 'context-compaction', 'reasoning', 'observation-gap', 'work-observation', 'work-model-result', 'mcp-observation', 'agent-message', 'command-started', 'command-completed',
            'file-changed', 'status', 'warning', 'authority-denied', 'provider-event'].includes(observation.kind)) {
            active.denied = true;
            void this.serial(active, () => this.event(active, 'authority', 'Invalid adapter observation')).catch(() => {});
            void this.interrupt(active);
            return;
        }
        if (active.workSessionId && observation.kind === 'reasoning' &&
            (active.reasoningObservations = (active.reasoningObservations ?? 0) + 1) > 500) {
            if (!active.reasoningGap) {
                active.reasoningGap = true;
                this.observed(active, { kind: 'observation-gap' });
            }
            return;
        }
        const terminalWorkReceipt = active.workSessionId && observation.kind === 'work-observation' &&
            ['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(observation.phase);
        if (++active.observations > 1000 && !terminalWorkReceipt && observation.kind !== 'work-model-result') {
            if (active.workSessionId) {
                if (!active.budgetExhausted) {
                    active.budgetExhausted = true;
                    void this.serial(active, () => this.event(active, 'status', 'Work observation budget exhausted; review saved effects and start a fresh approved segment')).catch(() => {});
                }
            } else {
                active.denied = true;
                void this.serial(active, () => this.event(active, 'authority', 'Agent event limit exceeded')).catch(() => {});
            }
            void this.interrupt(active);
            return;
        }
        if (observation.kind === 'authority-denied') active.denied = true;
        if (observation.kind === 'work-observation' && observation.phase === 'denied' &&
            observation.code === 'SOURCE_DRIFT') active.sourceDriftDenied = true;
        if (observation.kind === 'mcp-observation') {
            try {
                const receipt = parseWorkMCPObservationReceipt(observation.receipt);
                if (receipt.approval.grantId !== active.grant?.id ||
                    receipt.approval.grantRevision !== active.grant.revision ||
                    receipt.approval.taskId !== active.task?.id ||
                    receipt.approval.workspaceId !== active.workspace?.id ||
                    receipt.approval.projectKey !== active.grant.mcpObservation?.projectKey)
                    throw new Error('MCP receipt owner changed');
                void this.serial(active, async () => {
                    await this.update(active, run => run.mcpObservations?.length ? run :
                        ({ ...run, mcpObservations: [receipt] }));
                    await this.event(active, 'message', `MCP observation ${receipt.status}`);
                }).catch(() => {});
            } catch {
                active.denied = true;
                void this.interrupt(active);
            }
            return;
        }
        if (observation.kind === 'work-observation' && observation.phase === 'requested' ||
            observation.kind === 'command-started' || observation.kind === 'file-changed')
            active.toolRequested = true;
        const kind: AgentRunEvent['kind'] = observation.kind === 'file-changed' ? 'file' :
            observation.kind.startsWith('command-') ? 'process' : observation.kind === 'authority-denied' ?
                'authority' : 'message';
        const observedSummary = 'summary' in observation ? observation.summary : '';
        const piSummary = (observedSummary === 'Plan Revision Required' ||
            observedSummary === 'Pi plan_submit failed' ||
            /^Guided Implementation step-[1-9][0-9]* (?:overgeneration: \d+ streamed bytes \(generation [12]\/2\)|repetition: \d+ repeated characters, pattern \d+ characters \(\d+ streamed bytes\)|incomplete: (?:overgeneration|repetition|old_context_too_large|old_context_contains_accepted_task|recovery_edit_unselected|recovery_verified_read_unavailable|recovery_tool_effect_uncertain|recovery_source_stale|recovery_next_call_not_edit))$/u.test(observedSummary) ||
            /^Guided Research overgeneration: \d+ streamed bytes \(generation [12]\/2\)$/u.test(observedSummary) ||
            /^Guided (?:Research|Implementation step-[1-9][0-9]*) continuation in fresh Pi context [A-Za-z0-9-]{8,80}$/u.test(observedSummary) ||
            /^Guided Research & Planning final answer lacked plan_submit; retry [1-3]\/3$/u.test(observedSummary) ||
            /^Pi (?:session (?:started|ended|settled|aborted)|model turn (?:running|ended)|(?:read|write|edit|ls|bash|dope_(?:read|list|edit|process)) (?:started|ended|failed)|Work tool stopped at (?:request-check|request-parse|workspace-check|model-check|candidate-check|broker-execute))$/u
            .test(observedSummary) ||
            /^Context compacted \((?:threshold|overflow|manual) trigger; estimated context \d+ → (?:\d+|unavailable) tokens; \d+ summary bytes; \d+ ms(?:; \d+ provider reported summarization tokens)?\)$/u
                .test(observedSummary) ||
            /^Context compaction failed \((?:threshold|overflow|manual)\)$/u.test(observedSummary) ||
            /^Pi context [a-f0-9-]{36} for Work run [a-f0-9-]{36}, step (?:[1-9]|1[0-6])$/u.test(observedSummary) ||
            /^Optional document pointers offered: [1-4]; \d{1,5} bytes; no document body read$/u.test(observedSummary)) ?
            observedSummary : undefined;
        const summary = piSummary ?? (observation.kind === 'agent-message' ? 'Agent message received' :
            observation.kind === 'command-started' ? 'Project command started' :
            observation.kind === 'command-completed' ? 'Project command completed' :
            observation.kind === 'file-changed' ? 'Project file changed' :
            observation.kind === 'authority-denied' ? 'Execution authority denied' :
            observation.kind === 'warning' ? 'Execution warning' :
            'Provider status received');
        let path: string | undefined;
        try { path = observation.kind === 'file-changed' ? projectPath(observation.path) : undefined; }
        catch {
            active.denied = true;
            void this.serial(active, () => this.event(active, 'authority', 'Execution authority denied')).catch(() => {});
            void this.interrupt(active);
            return;
        }
        if (observation.kind === 'command-started' && observation.commandId && observation.commandId.length <= 120)
            active.commands.set(observation.commandId, { command: observation.command && observation.command.length <= 160 ?
                observation.command : '', started: Date.now() });
        void this.serial(active, async () => {
            if (observation.kind === 'context-request' || observation.kind === 'context-request-summary') {
                const metric = observation.kind === 'context-request' ? observation.metric ?? {
                    requestIndex: observation.observation.requestIndex, contextId: observation.observation.contextId,
                    stepIndex: observation.observation.stepIndex,
                    contextWindow: observation.observation.contextWindow,
                    reservedOutputTokens: observation.observation.reservedOutputTokens,
                    effectiveInputLimit: observation.observation.effectiveInputLimit } : observation.metric;
                const timedMetric = { ...metric, at: new Date().toISOString() };
                active.contextRequests.set(metric.requestIndex, timedMetric);
                active.lastContextId = metric.contextId;
                if (observation.kind === 'context-request') {
                    try { await this.transcript(active, { kind: 'context', at: '', observation: observation.observation }); }
                    catch { await this.transcript(active, { kind: 'marker', at: '', code: 'observation-omitted' }); }
                }
                await this.update(active, run => ({ ...run, contextUtilization:
                    recordContextRequest(run.contextUtilization ?? [], timedMetric) }));
                return;
            }
            if (observation.kind === 'context-usage') {
                const metric = active.contextRequests.get(observation.requestIndex);
                if (metric) {
                    await this.update(active, run => ({ ...run, contextUtilization: recordContextUsage(
                        run.contextUtilization ?? [], metric.contextId, metric, new Date().toISOString(),
                        observation.measurement, observation.inputTokens) }));
                    active.contextRequests.delete(observation.requestIndex);
                }
                if (observation.requestIndex <= 64) await this.transcript(active, { kind: 'context-usage', at: '',
                    requestIndex: observation.requestIndex, measurement: observation.measurement,
                    ...(observation.inputTokens === undefined ? {} : { inputTokens: observation.inputTokens }),
                    ...(observation.outputTokens === undefined ? {} : { outputTokens: observation.outputTokens }) });
                return;
            }
            if (observation.kind === 'context-compaction') {
                if (active.lastContextId) await this.update(active, run => ({ ...run,
                    contextUtilization: (run.contextUtilization ?? []).map(item => item.contextId === active.lastContextId ?
                        { ...item, observedCompactions: item.observedCompactions + 1,
                            compactions: [...item.compactions, { at: new Date().toISOString(),
                            result: observation.result, reason: observation.reason,
                            ...(observation.beforeEstimate === undefined ? {} : { beforeEstimate: observation.beforeEstimate }),
                            ...(observation.afterEstimate === undefined ? {} : { afterEstimate: observation.afterEstimate })
                        }].slice(-32) } : item) }));
                return;
            }
            if (observation.kind === 'context-omitted') {
                await this.transcript(active, { kind: 'marker', at: '', code: 'context-omitted' });
                return;
            }
            if (active.run?.provenance?.adapterId === 'pi-local-work') {
                const read = observedDocumentRead(observation);
                if (read) await this.update(active, run => {
                    const prior = run.documentReads ?? [];
                    return prior.some(item => JSON.stringify(item) === JSON.stringify(read)) || prior.length >= 24 ? run :
                        { ...run, documentReads: [...prior, read] };
                });
                const compact = observation.kind === 'provider-event' || observation.kind === 'warning' ?
                    /^Context (compacted|compaction failed) \((threshold|overflow|manual)(?: trigger;.*)?\)$/u.exec(observation.summary) : null;
                if (compact) await this.update(active, run => (run.contextCompactions?.length ?? 0) >= 16 ? run :
                    ({ ...run, contextCompactions: [ ...(run.contextCompactions ?? []),
                        { result: compact[1] === 'compacted' ? 'succeeded' as const : 'failed' as const,
                            reason: compact[2] as 'threshold' | 'overflow' | 'manual' }] }));
            }
            if (observation.kind !== 'reasoning' && observation.kind !== 'work-observation' &&
                observation.kind !== 'work-model-result' && observation.kind !== 'observation-gap')
                await this.event(active, kind, summary, path ? { path } : {});
            if (observation.kind === 'observation-gap') {
                await this.transcript(active, { kind: 'marker', at: '', code: 'observation-omitted' });
            } else if (observation.kind === 'reasoning' && observation.text) {
                await this.transcript(active, { kind: 'reasoning', at: '', text: observation.text,
                    ...(active.run?.provenance?.adapterId === 'pi-local-work' ? { verbatim: true } : {}) });
            } else if (observation.kind === 'work-observation') {
                const prior = active.workCalls.get(observation.toolId);
                if (prior && ['completed', 'failed', 'recoverable', 'denied', 'cancelled', 'interrupted'].includes(prior.phase))
                    return;
                active.workCalls.set(observation.toolId, { name: observation.toolName, phase: observation.phase });
                await this.transcript(active, { kind: 'work', at: '', toolId: observation.toolId,
                    toolName: observation.toolName, phase: observation.phase,
                    ...(observation.detail === undefined ? {} : { detail: observation.detail }),
                    ...(observation.stage === undefined ? {} : { stage: observation.stage }),
                    ...(observation.code === undefined ? {} : { code: observation.code }),
                    ...(observation.brokerInvoked === undefined ? {} : { brokerInvoked: observation.brokerInvoked }),
                    ...(observation.effectExecuted === undefined ? {} : { effectExecuted: observation.effectExecuted }) });
            } else if (observation.kind === 'work-model-result') {
                if (active.workCalls.get(observation.toolId)?.name !== 'find' ||
                    !['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(
                        active.workCalls.get(observation.toolId)?.phase ?? ''))
                    throw new Error('Orphan Pi Find model result');
                await this.transcript(active, { kind: 'work-model-result', at: '',
                    toolId: observation.toolId, text: observation.text });
            } else if (observation.kind === 'agent-message' && observation.text && observation.text !== active.lastMessage) {
                await this.transcript(active, { kind: 'message', at: '', text: observation.text,
                    truncated: observation.truncated,
                    ...(active.run?.provenance?.adapterId === 'pi-local-work' ? { verbatim: true } : {}) });
                active.lastMessage = observation.text;
            } else if (observation.kind === 'command-started' && observation.commandId && observation.command &&
                !active.transcriptCommands.has(observation.commandId)) {
                await this.transcript(active, { kind: 'command-start', at: '', commandId: observation.commandId,
                    command: observation.command, ...(observation.cwd === undefined ? {} : { cwd: observation.cwd }) });
                active.transcriptCommands.add(observation.commandId);
                active.lastMessage = undefined;
            } else if (observation.kind === 'command-completed' && observation.commandId &&
                active.transcriptCommands.has(observation.commandId)) {
                const started = active.commands.get(observation.commandId);
                await this.transcript(active, { kind: 'command-finish', at: '', commandId: observation.commandId,
                    status: observation.status && observation.status !== 'running' ? observation.status :
                        observation.exitCode === 0 ? 'completed' : observation.exitCode === undefined ? 'interrupted' : 'failed',
                    ...(observation.exitCode === undefined ? {} : { exitCode: observation.exitCode }),
                    ...(started ? { durationMs: Math.min(86_400_000, Math.max(0, Date.now() - started.started)) } : {}),
                    ...(observation.stdout === undefined ? {} : { stdout: observation.stdout,
                        stdoutTruncated: observation.stdoutTruncated ?? false }),
                    ...(observation.stderr === undefined ? {} : { stderr: observation.stderr,
                        stderrTruncated: observation.stderrTruncated ?? false }),
                    ...(observation.output === undefined ? {} : { output: observation.output,
                        outputTruncated: observation.outputTruncated ?? false }) });
                active.transcriptCommands.delete(observation.commandId);
                active.lastMessage = undefined;
            }
            if (observation.kind === 'command-completed' && active.run) {
                const started = observation.commandId ? active.commands.get(observation.commandId) : undefined;
                if (observation.commandId) active.commands.delete(observation.commandId);
                if (started && Number.isSafeInteger(observation.exitCode) && observation.exitCode! >= 0) {
                    const task = await this.store.readTask(active.root, active.run.taskId);
                    const matched = task?.completion.validation.filter(target =>
                        matchesValidationCommand(started.command, target.command ?? target.label)) ?? [];
                    const durationMs = Math.min(86_400_000, Math.max(0, Date.now() - started.started));
                    if ((active.run.commandEvidence?.length ?? 0) < 24) {
                        await this.update(active, run => ({ ...run, commandEvidence: [...(run.commandEvidence ?? []),
                            { version: AGENT_SCHEMA_VERSION, commandSummary: matched.length ?
                                (matched[0].command ?? matched[0].label) : 'Other project command',
                                durationMs, exitCode: observation.exitCode!, result: observation.exitCode === 0 ? 'passed' : 'failed',
                                matchedTargets: matched.map(target => target.label) }] }));
                    }
                }
            }
        }).catch(() => { active.denied = true; void this.interrupt(active); });
        if (observation.kind === 'authority-denied') void this.interrupt(active);
    }

    async codingAgentReady(): Promise<boolean> {
        try { await this.select({ kind: 'follow-coding-agent' }, true); return true; }
        catch { return false; }
    }

    private async select(modelPolicy: AgentModelPolicy, hostedAuthorized: boolean): Promise<{
        provenance: ExecutionProvenance; registrationId: string; adapter: AgentExecutionAdapter;
        loadedContext?: number; registryRevision?: number; configuration?: string }> {
        if (typeof hostedAuthorized !== 'boolean') throw new Error('Explicit hosted project-data authorization required');
        let connectionId: string;
        let modelId: string;
        let policyRevision: number | undefined;
        if (modelPolicy.kind === 'follow-coding-agent') {
            const request = futureFeatureRoleRequest('coding-agent', hostedAuthorized);
            const { resolution } = await this.routing.resolve('coding-agent', request.requestHard, hostedAuthorized);
            const target = resolution.candidates[0]?.target;
            if (!target) throw new Error('No eligible Coding Agent target');
            connectionId = target.connectionId; modelId = target.modelId;
            policyRevision = resolution.policyRevision;
        } else {
            connectionId = modelPolicy.connectionId;
            modelId = modelPolicy.modelId;
        }
        const state = await this.inventory.inventory();
        const registry = state.registry;
        const connection = registry.connections.find(item => item.id === connectionId);
        const model = registry.models.find(item => item.connectionId === connectionId &&
            item.providerModelKey === modelId);
        if (!connection || !model || connection.lifecycle !== 'enabled' || !model.enabled ||
            model.state !== 'ready' || state.observations.find(item => item.connectionId === connectionId)?.health !== 'ready' ||
            model.capabilities.agentExecution?.value !== true ||
            model.capabilities.agentExecution.source !== 'adapter-known')
            throw new Error('Selected Coding Agent connection/model is unavailable or ineligible');
        let registrationId: string;
        let loadedContext: number | undefined;
        let configuration: string | undefined;
        if (connection.config.type === 'codex') {
            if (model.locality !== 'hosted' || !hostedAuthorized)
                throw new Error('Hosted project-data authorization required');
            if (connection.config.runtime !== 'app-server' || !connection.codexAccount?.accountId ||
                connection.codexAccount.status !== 'signed-in' || connection.codexAccount.planUsage !== 'available')
                throw new Error('Selected Coding Agent execution adapter unavailable');
            registrationId = connection.codexAccount.accountId;
        } else if (connection.config.type === 'local') {
            if (connection.config.runtime !== 'lm-studio' || model.locality !== 'local')
                throw new Error('Selected Local execution adapter unavailable');
            try { providerSetup(connection); }
            catch { throw new Error('Selected Local endpoint must be localhost LM Studio'); }
            loadedContext = state.loadedLocalModels?.find(item => item.connectionId === connectionId &&
                item.providerModelKey === modelId)?.contextWindowTokens;
            if (!Number.isSafeInteger(loadedContext) || loadedContext! < 2304)
                throw new Error('Selected Local model has insufficient observed loaded context');
            if (!(await this.localSandboxPreflight()).available)
                throw new Error('Local OS sandbox unavailable');
            registrationId = connection.id;
            configuration = JSON.stringify(connection.config);
        } else throw new Error('Selected Coding Agent execution adapter unavailable');
        const adapter = this.adapters.get(connection.config.type);
        if (!adapter) throw new Error('Selected Coding Agent execution adapter unavailable');
        return { adapter, registrationId, loadedContext, configuration,
            ...(loadedContext === undefined ? {} : { registryRevision: state.registry.revision }),
            provenance: { version: AGENT_SCHEMA_VERSION, connectionId, modelId,
                providerId: connection.config.type, runtimeKind: model.locality, adapterId: adapter.id,
                ...(policyRevision === undefined ? {} : { policyRevision }) } };
    }

    async start(root: string, folderUri: string, taskId: string, offeredGrant: ExecutionGrant,
        hostedAuthorized: boolean, acceptedDirty?: AcceptedDirtyBasis, folderBasis?: FolderBasis): Promise<AgentRun> {
        return this.startInternal(root, folderUri, taskId, offeredGrant, hostedAuthorized, false, acceptedDirty,
            undefined, false, undefined, folderBasis);
    }

    async startWorkSession(root: string, folderUri: string, taskId: string, offeredGrant: ExecutionGrant,
        hostedAuthorized: boolean, acceptedDirty?: AcceptedDirtyBasis, folderBasis?: FolderBasis): Promise<AgentRun> {
        return this.startInternal(root, folderUri, taskId, offeredGrant, hostedAuthorized, false, acceptedDirty,
            undefined, true, undefined, folderBasis);
    }

    async continueWorkSession(root: string, folderUri: string, sessionId: string, previousRunId: string,
        newTaskId: string, offeredGrant: ExecutionGrant, hostedAuthorized: boolean,
        expectedSourceHead: string, discardUnverifiedCandidate: boolean,
        acceptedDirty?: AcceptedDirtyBasis, folderBasis?: FolderBasis): Promise<AgentRun> {
        if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(expectedSourceHead) ||
            typeof discardUnverifiedCandidate !== 'boolean')
            throw new Error('Verified Work continuation basis required');
        return this.startInternal(root, folderUri, newTaskId, offeredGrant, hostedAuthorized, false,
            acceptedDirty, undefined, true, { sessionId, previousRunId, expectedSourceHead,
                discardUnverifiedCandidate }, folderBasis);
    }

    private async guidedContinuation(root: string, session: WorkSession, source: AgentRun,
        task: AgentTask): Promise<{ progress: WorkStepProgress; planRunId: string }> {
        const prior = session.segments.at(-1);
        const original = session.segments[0];
        const progress = prior?.stepProgress;
        const snapshot = session.candidateSnapshot;
        if (!prior || prior.runId !== source.id || prior.executionStrategy !== 'guided' ||
            !progress || !prior.guided?.planId || original.executionStrategy !== 'guided' ||
            !source.candidateDelta || !source.candidateFingerprint ||
            !snapshot || snapshot.runId !== source.id ||
            snapshot.fingerprint !== source.candidateFingerprint ||
            snapshot.deltaHash !== createHash('sha256').update(JSON.stringify(source.candidateDelta)).digest('hex') ||
            !await this.store.readWorkCandidateSnapshot(root, source.id, snapshot.id) ||
            session.messages.some(message => message.status === 'delivering' ||
                message.status === 'abandoned' && message.deliveryStartedAt))
            throw new Error('Guided recovery required: candidate or Work authority is uncertain');
        const plans = (await this.store.readPhaseArchive(root, original.runId,
            { phase: 'research-planning', kind: 'plan', limit: 50 })).records;
        if (plans.length !== 1 || plans[0].recordId !== prior.guided.planId ||
            !plans[0].essential || plans[0].omitted || !plans[0].excerpt)
            throw new Error('Plan Revision Required: sealed Guided plan unavailable');
        let sealed: { hash?: string; steps?: { id: string; task: string }[] };
        try { sealed = JSON.parse(plans[0].excerpt); }
        catch { throw new Error('Plan Revision Required: sealed Guided plan changed'); }
        if (!Array.isArray(sealed.steps) || sealed.steps.length !== progress.steps.length ||
            plans[0].recordId !== `guided-plan-${sealed.hash?.slice(0, 24)}` ||
            sealed.steps.some((step, index) => step.id !== progress.steps[index].id ||
                step.task !== progress.steps[index].text))
            throw new Error('Plan Revision Required: sealed Guided steps changed');
        const archived = new Map<number, { at: string; sourceHash?: string }>();
        const effectful = new Set<number>();
        for (const segment of session.segments) {
            let cursor = 0;
            for (let page = 0; page < 20; page++) {
                const batch = await this.store.readPhaseArchive(root, segment.runId,
                    { phase: 'implementation', afterSequence: cursor, limit: 50 });
                for (const record of batch.records) {
                    const index = progress.steps.findIndex(step => step.id === record.stepId);
                    if (index < 0 || record.kind === 'failure' && index >= progress.activeIndex)
                        throw new Error('Guided recovery required: unsettled effect or step evidence');
                    if (record.kind === 'tool-result' &&
                        /^(?:write|edit|bash|run_validation|mcp_)/u.test(record.excerpt ?? '')) effectful.add(index);
                    if (record.kind !== 'status') continue;
                    let value: { planHash?: string; stepId?: string; result?: string };
                    try { value = JSON.parse(record.excerpt ?? ''); }
                    catch { throw new Error('Guided recovery required: settled step record changed'); }
                    if (!record.essential || record.omitted || !record.sourceHash ||
                        value.planHash !== sealed.hash || value.stepId !== progress.steps[index].id ||
                        value.result !== 'model-reported-done')
                        throw new Error('Guided recovery required: settled step record changed');
                    archived.set(index, { at: record.at, sourceHash: record.sourceHash });
                }
                if (!batch.hasMore) break;
                cursor = batch.nextSequence;
                if (page === 19) throw new Error('Guided recovery required: archive pagination limit');
            }
        }
        const count = archived.size;
        if (count < progress.activeIndex || count > progress.activeIndex + 1 ||
            [...archived.keys()].some(index => index >= count) ||
            [...effectful].some(index => index >= count) ||
            archived.get(count - 1)?.sourceHash !== snapshot.fingerprint && count > 0 ||
            progress.steps.some((step, index) => index < progress.activeIndex &&
                (!step.reportedAt || !archived.has(index))))
            throw new Error('Guided recovery required: archive and progress disagree');
        let resumeIndex = count;
        if (count === progress.steps.length) {
            if (source.outcome?.code !== 'validation-failed' ||
                !source.validationResults.some(result => result.owner === 'dope' && result.status !== 'passed'))
                throw new Error('Guided recovery required: no unfinished step or failed validation');
            resumeIndex = count - 1;
        }
        const steps = progress.steps.map((step, index) => ({ ...step,
            sourceHash: createHash('sha256').update(`${task.id}\0${task.instructions}\0${step.text}`).digest('hex'),
            ...(index < resumeIndex ? { reportedAt: step.reportedAt ?? archived.get(index)!.at } : {}),
            ...(index >= resumeIndex ? { cardHash: undefined, cardSources: undefined, reportedAt: undefined } : {}) }));
        return { progress: { activeIndex: resumeIndex, steps }, planRunId: original.runId };
    }

    private async workContinuationContext(root: string, session: WorkSession): Promise<string> {
        const lines: { at: string; text: string }[] = [];
        let unavailable = false;
        for (const segment of session.segments) {
            const task = await this.store.readTask(root, segment.taskId);
            if (task) lines.push({ at: segment.startedAt,
                text: `Historical objective for run ${segment.runId}: ${task.objective.slice(0, 500)}` });
            if (task) lines.push({ at: segment.startedAt,
                text: `Historical task instructions for run ${segment.runId}: ${task.instructions.slice(0, 500)}` });
            let cursor = 0;
            let recorded = false;
            for (let page = 0; page < 20; page++) {
                const batch = await this.store.readTranscript(root, segment.runId, cursor, 100);
                recorded ||= batch.state === 'recorded';
                unavailable ||= batch.incomplete;
                for (const entry of batch.entries) {
                    if (entry.kind === 'message') lines.push({ at: entry.at,
                        text: `UNVERIFIED model output from ${segment.runId}: ${entry.text.slice(0, 350)}` });
                    if (entry.kind === 'work' && ['completed', 'denied', 'failed', 'recoverable', 'cancelled', 'interrupted'].includes(entry.phase))
                        lines.push({ at: entry.at,
                            text: `SAVED broker tool receipt from ${segment.runId}: ${entry.toolName} ${entry.phase}` });
                }
                if (!batch.hasMore) break;
                cursor = batch.nextSequence;
                if (page === 19) unavailable = true;
            }
            if (!recorded) unavailable = true;
            const run = await this.store.readRun(root, segment.runId);
            if (run?.endedAt) lines.push({ at: run.endedAt,
                text: `SAVED run result ${run.id}: ${run.status}; candidate ${run.reviewDecision?.kind ??
                    (run.executionMode === 'direct' ? 'direct applied source' :
                        run.candidateReview ? 'pending review' : 'none recorded')}; ` +
                    `applied files ${run.appliedFiles?.length ?? 0}; validation ` +
                    run.validationResults.filter(result => result.owner === 'dope').slice(0, 3)
                        .map(result => `${result.label}: ${result.status}`).join(', ') });
        }
        for (const message of session.messages) if (message.status === 'delivered')
            lines.push({ at: message.queuedAt,
                text: `Historical delivered Work message ${message.id}: ${message.text.slice(0, 500)}` });
        lines.sort((a, b) => a.at.localeCompare(b.at));
        const excerpt = lines.slice(-12).map(item => item.text).join('\n');
        return '\n\nDOPE SAVED WORK CONTEXT (recorded history, not current instructions or an authority grant)\n' +
            (unavailable || lines.length > 12 ? 'Earlier or incomplete turns are unavailable in this excerpt. ' +
                'Do not infer their content.\n' : '') +
            excerpt.slice(0, 6000) + '\nA newer developer request can supersede earlier task content within this Work session. ' +
            'The prior objective, instructions, messages and run results are historical context only; do not perform ' +
            'or replay them. Use this history only to understand verified prior results. The new segment remains ' +
            'subject to its exact grant, selected tools, project and source basis, mode, and broker checks.';
    }

    async previewCandidateResume(root: string, runId: string): Promise<{
        eligible: boolean; reason?: string; sourceRunId: string; task?: AgentTask;
        candidateFingerprint?: string; effects?: AgentRun['candidateDelta']; outcome?: AgentRun['outcome'];
        uncertainCommands?: string[]; transcriptIncomplete?: boolean;
    }> {
        const unavailable = (reason: string) => ({ eligible: false, reason, sourceRunId: runId });
        const run = await this.store.readRun(root, runId);
        if (!run || !['failed', 'cancelled', 'interrupted'].includes(run.status) ||
            run.executionMode === 'direct' ||
            this.active.has(root) && this.active.get(root)?.run?.id === runId || run.candidateReview || run.reviewDecision ||
            run.authorityDecision || run.appliedFiles?.length)
            return unavailable('Run is not a stopped, unpromoted candidate');
        const task = await this.store.readTask(root, run.taskId);
        if (run.taskContract && (!task || run.taskContract.taskHash !==
            createHash('sha256').update(JSON.stringify(task)).digest('hex') ||
            run.taskContract.objective !== task.objective ||
            run.taskContract.instructionsHash !== createHash('sha256').update(task.instructions).digest('hex')))
            return unavailable('Stored Task Contract no longer matches accepted task');
        if (!task || !['direct', 'work-item'].includes(task.origin.kind) ||
            !run.basis || !sourceBasisId(run.basis) || !run.basis.clean || !run.executionWorkspace ||
            !run.candidateDelta?.effects.length || !run.candidateFingerprint || !run.provenance)
            return unavailable('Original task, source, or candidate evidence is incomplete');
        if (run.candidateDelta.effects.some(effect => !['create', 'modify'].includes(effect.kind)))
            return unavailable('Archive contains unsupported deletion or rename effects');
        if ((await this.store.listRuns(root)).some(other => other.resumedFrom?.runId === runId))
            return unavailable('This archive already has a continuation run');
        if (this.active.has(root) && this.active.get(root)?.run)
            return unavailable('Another Work run is active');
        let saved: string | undefined;
        try { saved = await this.store.partialCandidateRoot(root, runId); }
        catch { return unavailable('Archived candidate directory is unsafe'); }
        if (!saved) return unavailable('Archived candidate bytes are missing');
        try {
            await assertSourceBasis(root, run.basis);
            const workspace = await ExecutionWorkspace.restorePartial(root, saved, run.candidateDelta,
                run.candidateFingerprint, run.basis.folder);
            await workspace.dispose();
            const uncertainCommands: string[] = [];
            let transcriptIncomplete = false;
            let cursor = 0;
            for (let page = 0; page < 20; page++) {
                const batch = await this.store.readTranscript(root, runId, cursor, 100);
                transcriptIncomplete ||= batch.incomplete || batch.state === 'not-recorded';
                for (const entry of batch.entries) if (entry.kind === 'command' &&
                    ['running', 'interrupted'].includes(entry.status) && uncertainCommands.length < 10)
                    uncertainCommands.push(entry.command.slice(0, 160));
                cursor = batch.nextSequence;
                if (!batch.hasMore) break;
                if (page === 19) transcriptIncomplete = true;
            }
            return { eligible: true, sourceRunId: run.id, task,
                candidateFingerprint: run.candidateFingerprint, effects: run.candidateDelta,
                outcome: run.outcome, uncertainCommands, transcriptIncomplete };
        } catch { return unavailable('Archived candidate failed integrity or source verification'); }
    }

    async resumeCandidate(root: string, folderUri: string, runId: string, expectedFingerprint: string,
        newTask: AgentTask, grant: ExecutionGrant, hostedAuthorized: boolean): Promise<AgentRun> {
        return this.startInternal(root, folderUri, newTask.id, grant, hostedAuthorized, false, undefined,
            { runId, expectedFingerprint, newTask });
    }

    async startSequence(root: string, folderUri: string, taskId: string, offeredGrant: ExecutionGrant,
        hostedAuthorized: boolean, acceptedDirty?: AcceptedDirtyBasis): Promise<AgentRun> {
        return this.startInternal(root, folderUri, taskId, offeredGrant, hostedAuthorized, true, acceptedDirty);
    }

    private async startInternal(root: string, folderUri: string, taskId: string, offeredGrant: ExecutionGrant,
        hostedAuthorized: boolean, sequence: boolean, acceptedDirty?: AcceptedDirtyBasis,
        resume?: { runId: string; expectedFingerprint: string; newTask: AgentTask },
        persistentWork = false,
        followUp?: { sessionId: string; previousRunId: string; expectedSourceHead: string;
            discardUnverifiedCandidate: boolean }, folderBasis?: FolderBasis,
        internalGuided = false): Promise<AgentRun> {
        if (this.disposed) throw new Error('Agent Runtime disposed');
        if (await this.store.root(folderUri) !== root) throw new Error('Accepted project root does not match attached project');
        const prior = this.active.get(root);
        if (prior && prior.run && ['completed', 'cancelled', 'failed', 'interrupted'].includes(prior.run.status))
            await prior.finished;
        if (this.active.has(root)) throw new Error('A mutation run is already active for this project');
        let releaseReady!: () => void;
        let releaseFinished!: () => void;
        const active: Active = { root, ready: new Promise(resolve => { releaseReady = resolve; }), releaseReady: () => releaseReady(),
            finished: new Promise(resolve => { releaseFinished = resolve; }), releaseFinished: () => releaseFinished(),
            tail: Promise.resolve(), sequence: 0, observations: 0,
            stopping: false, denied: false, interruptionFailed: false, commands: new Map(), transcriptCommands: new Set(),
            workCalls: new Map(), contextRequests: new Map() };
        this.active.set(root, active);
        try {
            const existing = await this.store.listRuns(root);
            if (existing.some(run => ['running', 'cancelling', 'blocked'].includes(run.status)))
                throw new Error('A mutation run requires restart reconciliation before another start');
            let sourceRun: AgentRun | undefined;
            let benignDirectDenial = false;
            let priorWorkSession: WorkSession | undefined;
            let followUpSourceTask: AgentTask | undefined;
            let inheritedDirect: { path: string; after: string;
                afterIdentity: { device: number; inode: number; mtimeNs: string; ctimeNs: string } }[] = [];
            let resumeEvidence: Awaited<ReturnType<AgentExecutionRuntime['previewCandidateResume']>> | undefined;
            let guidedRecovery: Awaited<ReturnType<AgentExecutionRuntime['guidedContinuation']>> | undefined;
            let task = await this.store.readTask(root, taskId);
            if (followUp) {
                priorWorkSession = await this.store.readWorkSession(root, followUp.sessionId);
                sourceRun = await this.store.readRun(root, followUp.previousRunId);
                const originalTask = priorWorkSession ? await this.store.readTask(root, priorWorkSession.taskId) : undefined;
                followUpSourceTask = originalTask;
                if (priorWorkSession?.segments.at(-1)?.executionStrategy === 'guided') {
                    if (followUp.discardUnverifiedCandidate)
                        throw new Error('Guided recovery requires retaining checked candidate bytes');
                    internalGuided = true;
                }
                if (!priorWorkSession || !sourceRun || !originalTask || !task ||
                    priorWorkSession.segments.at(-1)?.runId !== sourceRun.id ||
                    !sourceRun.executionMode ||
                    priorWorkSession.segments.at(-1)?.executionMode &&
                        priorWorkSession.segments.at(-1)?.executionMode !== sourceRun.executionMode ||
                    originalTask.executionMode && originalTask.executionMode !== sourceRun.executionMode ||
                    !['completed', 'stopped', 'recovery-required'].includes(priorWorkSession.status) ||
                    !sourceRun.endedAt || task.id === originalTask.id ||
                    task.createdAt < sourceRun.endedAt ||
                    task.objective !== originalTask.objective ||
                    (task.executionStrategy ?? 'standard') !== (originalTask.executionStrategy ?? 'standard') ||
                    task.projectId !== originalTask.projectId ||
                    JSON.stringify(task.origin) !== JSON.stringify(originalTask.origin) ||
                    task.modelPolicy.kind !== 'exact' ||
                    JSON.stringify(task.controls) !== JSON.stringify(originalTask.controls) ||
                    JSON.stringify(task.authority) !== JSON.stringify(originalTask.authority) ||
                    JSON.stringify(task.completion) !== JSON.stringify(originalTask.completion) ||
                    task.lintCommand !== originalTask.lintCommand ||
                    JSON.stringify(task.reviewPolicy) !== JSON.stringify(originalTask.reviewPolicy) ||
                    (sourceRun.candidateReview && !sourceRun.reviewDecision) ||
                    (sourceRun.executionMode !== 'direct' && sourceRun.status === 'interrupted' && !followUp.discardUnverifiedCandidate) ||
                    (sourceRun.executionMode !== 'direct' && sourceRun.status === 'failed' && !followUp.discardUnverifiedCandidate && !internalGuided &&
                        !verifiedNoEffectWorkSegment(sourceRun, priorWorkSession)) ||
                    (sourceRun.executionMode !== 'direct' && sourceRun.status === 'cancelled' && !followUp.discardUnverifiedCandidate &&
                        !!sourceRun.candidateDelta?.effects.length))
                    throw new Error('Work continuation requires reviewed predecessor or explicit recovery decision');
                if (sourceRun.executionMode === 'direct' && sourceRun.status === 'failed' &&
                    sourceRun.outcome?.code === 'authority-denied') {
                    benignDirectDenial = await verifiedBenignDirectListDenial(this.store, root,
                        sourceRun, priorWorkSession);
                    if (!benignDirectDenial)
                        throw new Error('Direct Work authority denial requires independent source recovery');
                }
                const inherited = new Map<string, typeof inheritedDirect[number]>();
                for (const segment of priorWorkSession.segments) {
                    const priorRun = await this.store.readRun(root, segment.runId);
                    if (!priorRun) throw new Error('Prior Work segment missing');
                    if (priorRun.executionMode !== 'direct') continue;
                    if (benignDirectDenial && priorRun.id === sourceRun.id) continue;
                    if (!priorRun.directJournal) throw new Error('Direct Work journal missing');
                    const review = await DirectWorkJournal.review(root, join(root, priorRun.directJournal.path));
                    if (review.changes.some(change => ['prepared', 'uncertain'].includes(change.result)))
                        throw new Error('Uncertain Direct Work effects require source reconciliation');
                    for (const change of review.changes.filter(item => item.result === 'completed')) {
                        if (review.reverts.some(item => item.path === change.path && item.result === 'reverted')) continue;
                        if (!change.afterIdentity) throw new Error('Prior Direct Work file identity unavailable');
                        inherited.set(change.path, { path: change.path, after: change.after,
                            afterIdentity: change.afterIdentity });
                    }
                }
                inheritedDirect = [...inherited.values()];
                if (folderBasis) {
                    // The fresh Start review explicitly binds the complete current folder.
                    // Still require every inherited agent effect to retain its exact
                    // after-state identity before carrying it into a new segment.
                    for (const item of inherited.values()) {
                        const state = folderBasis.files[item.path];
                        const info = await lstat(join(root, projectPath(item.path)), { bigint: true }).catch(() => undefined);
                        if (!state || state.hash !== item.after ||
                            info?.dev !== BigInt(item.afterIdentity.device) ||
                            info?.ino !== BigInt(item.afterIdentity.inode) ||
                            info?.mtimeNs.toString() !== item.afterIdentity.mtimeNs ||
                            info?.ctimeNs.toString() !== item.afterIdentity.ctimeNs)
                            throw new Error('Prior Direct Work source changed');
                    }
                } else {
                    const dirty = await captureDirtyBasis(root);
                    const originalRun = await this.store.readRun(root, priorWorkSession.runId);
                    const ownerBasis = new Map(originalRun?.acceptedDirty?.paths.map(item => [item.path, item]) ?? []);
                    if (dirty.paths.some(item => !inherited.has(item.path) &&
                        JSON.stringify(ownerBasis.get(item.path)) !== JSON.stringify(item)) ||
                        [...ownerBasis.keys()].some(path => !inherited.has(path) &&
                            !dirty.paths.some(item => item.path === path)))
                        throw new Error('Owner source changes require reconciliation before another Work segment');
                    for (const item of dirty.paths) {
                        const expected = inherited.get(item.path);
                        if (!expected) continue;
                        if (item.hash !== expected.after) throw new Error('Prior Direct Work source changed');
                    }
                }
            }
            if (resume) {
                const preview = await this.previewCandidateResume(root, resume.runId);
                if (!preview.eligible || preview.candidateFingerprint !== resume.expectedFingerprint || !preview.task)
                    throw new Error(preview.reason ?? 'Candidate resume evidence changed');
                resumeEvidence = preview;
                sourceRun = await this.store.readRun(root, resume.runId);
                folderBasis = sourceRun?.basis?.folder;
                const proposed = parseAgentTask(resume.newTask);
                const original = preview.task;
                if (task || proposed.id !== taskId || proposed.id === original.id ||
                    !sourceRun?.endedAt || proposed.createdAt < sourceRun.endedAt ||
                    JSON.stringify({ ...proposed, id: original.id, createdAt: original.createdAt }) !== JSON.stringify(original))
                    throw new Error('Continuation task differs from original task or already exists');
                task = proposed;
            }
            if (!task) throw new Error('Persisted AgentTask required');
            active.task = task;
            const executionMode = task.executionMode ?? 'isolated';
            if (executionMode === 'direct') for (const previous of existing) {
                if (previous.executionMode !== 'direct' || !previous.directJournal) continue;
                if (benignDirectDenial && previous.id === sourceRun?.id) continue;
                const review = await DirectWorkJournal.review(root, join(root, previous.directJournal.path));
                if (review.changes.some(change => ['prepared', 'uncertain'].includes(change.result)) ||
                    review.reverts.some(item => ['prepared', 'uncertain'].includes(item.result)))
                    throw new Error('Prior Direct Work effects require journal reconciliation before a new Direct run');
            }
            if (executionMode === 'direct' && (sequence || resume || !this.editorGuards.get(root)?.size))
                throw new Error('Direct Work requires an editor conflict guard and a fresh local run');
            if (!resume && task.origin.kind === 'work-item' && existing.some(run => run.taskId === task.id))
                throw new Error('WorkItem AgentTask already has an AgentRun; launch a new task for another attempt');
            if (!(sequence ? task.origin.kind === 'phase-stack' :
                task.origin.kind === 'direct' || task.origin.kind === 'work-item') ||
                task.authority.profile !== 'phase-8b-project')
                throw new Error('AgentTask origin does not match execution path');
            if (task.origin.kind === 'work-item' &&
                (!task.completion.requireValidationPass || !task.completion.validation.length ||
                    task.completion.validation.some(target => !target.command)))
                throw new Error('WorkItem task requires approved Dope validation before Start');
            if (task.origin.kind === 'direct' &&
                (task.reviewPolicy?.kind !== 'required' ||
                    task.completion.requireValidationPass !== !!task.completion.validation.length ||
                    task.completion.validation.some(target => !target.command?.trim())))
                throw new Error('Direct Work validation or applied-source review is invalid');
            const grant = parseExecutionGrant(offeredGrant);
            if (grant.taskId !== task.id || grant.projectRoot !== task.projectRoot ||
                grant.acceptedAt < task.createdAt || resume && sourceRun &&
                    (grant.id === sourceRun.grantId || grant.acceptedAt < sourceRun.endedAt!))
                throw new Error('Accepted ExecutionGrant does not match the task/project');
            if (followUp && (!grant.toolSelection || grant.mcpObservation ||
                grant.acceptedAt < sourceRun!.endedAt!))
                throw new Error('Work segment requires fresh accepted tool and permission review');
            const selected = await this.select(task.modelPolicy, hostedAuthorized);
            const executionStrategy = task.executionStrategy ?? 'standard';
            if (executionStrategy === 'guided') {
                if (!persistentWork || selected.adapter.id !== 'pi-local-work' || sequence || resume)
                    throw new Error('Guided Agent requires an embedded local Pi Work session');
                internalGuided = true;
            }
            if (task.lintCommand && selected.adapter.id !== 'pi-local-work')
                throw new Error('Per-file lint requires the protected local Pi Work runtime');
            const stepProgress: WorkStepProgress | undefined = undefined;
            if (persistentWork && (selected.adapter.id !== 'pi-local-work' || sequence || resume))
                throw new Error('Persistent Work requires an embedded local Pi session');
            if (executionMode === 'direct' && selected.adapter.id !== 'pi-local-work')
                throw new Error('Direct Work requires the brokered local Pi runtime');
            if (executionMode === 'direct' && task.completion.validation.some(target => !target.command?.trim()))
                throw new Error('Direct Work validation command is invalid');
            if (followUp && selected.adapter.id !== 'pi-local-work')
                throw new Error('A new Work segment requires an eligible local Pi model');
            if (selected.adapter.id === 'pi-local-work' && (!grant.toolSelection ||
                grant.toolSelection.catalogRevision !== WORK_TOOL_CATALOG_REVISION ||
                grant.toolSelection.grantId !== grant.id ||
                grant.toolSelection.executionMode !== executionMode))
                throw new Error('Local Pi Work requires a reviewed tool selection');
            if (grant.toolSelection && (selected.provenance.runtimeKind !== 'local' ||
                grant.toolSelection.projectUri !== folderUri || grant.toolSelection.taskId !== task.id ||
                grant.toolSelection.connectionId !== selected.provenance.connectionId ||
                grant.toolSelection.modelId !== selected.provenance.modelId))
                throw new Error('Work tool selection changed; review tools and start again');
            if (selected.provenance.runtimeKind === 'local' &&
                (grant.toolSelection?.executionStrategy ?? 'standard') !== executionStrategy ||
                executionStrategy === 'reasoning-autocomplete' &&
                (task.modelPolicy.kind !== 'exact' || !task.autocompleteModel ||
                    !grant.toolSelection?.tools.some(tool => tool.id === 'ask_quill_for_code') ||
                    JSON.stringify(grant.toolSelection.autocompleteModel) !== JSON.stringify(task.autocompleteModel)) ||
                executionStrategy !== 'reasoning-autocomplete' &&
                (task.autocompleteModel || grant.toolSelection?.autocompleteModel ||
                    grant.toolSelection?.tools.some(tool => tool.id === 'ask_quill_for_code')))
                throw new Error('Work strategy, autocomplete model, or selected tool changed');
            if (grant.mcpObservation && selected.provenance.runtimeKind !== 'local')
                throw new Error('Work MCP observation requires the selected Local Pi agent');
            if (resume && JSON.stringify(selected.provenance) !== JSON.stringify(sourceRun?.provenance))
                throw new Error('Original model binding changed; choose and authorize a new Work task');
            if (selected.provenance.runtimeKind === 'local' && task.controls.reasoningEffort &&
                selected.adapter.id !== 'pi-local-work')
                throw new Error('Local Coding Agent does not support reasoning effort controls');
            if (this.disposed || active.stopping) throw new Error('Agent Runtime stopped before execution');
            const basis = folderBasis ? await captureSourceBasis(root) : await captureGitBasis(root);
            if (folderBasis && (!basis.folder || basis.folder.fingerprint !== folderBasis.fingerprint))
                throw new Error('Folder source changed since Start approval');
            if (!basis.head && !basis.folder) throw new Error('Phase 8B requires a committed Git HEAD');
            const sourceId = sourceBasisId(basis)!;
            if (followUp && sourceId !== followUp.expectedSourceHead)
                throw new Error(basis.folder ? 'Work continuation folder source changed' :
                    'Work continuation source HEAD changed');
            if (acceptedDirty) {
                if (acceptedDirty.head !== basis.head) throw new Error('Dirty basis requires matching HEAD');
                await assertDirtyBasis(root, acceptedDirty);
            } else if (!basis.clean) throw new Error('Phase 8B requires a clean project worktree');
            const taskContract = await projectWorkTaskContract(root, task, grant, sourceId,
                this.planning, this.roadmap, followUpSourceTask, basis.folder ? 'folder' : 'git');
            if (internalGuided && followUp) {
                if (!priorWorkSession || !sourceRun || executionMode !== 'isolated' ||
                    sourceRun.status !== 'failed' ||
                    sourceRun.provenance?.connectionId !== selected.provenance.connectionId ||
                    sourceRun.provenance?.modelId !== selected.provenance.modelId)
                    throw new Error('Guided recovery required: prior model, mode or run changed');
                guidedRecovery = await this.guidedContinuation(root, priorWorkSession, sourceRun, task);
                for (const effect of sourceRun.candidateDelta!.effects)
                    if (!checkEffect(grant, { kind: `project-${effect.kind}`, scope: 'project', path: effect.path }).allowed)
                        throw new Error('Guided recovery required: candidate exceeds fresh grant');
            }
            if (resume) {
                if (!sourceRun?.candidateDelta || !sourceRun.candidateFingerprint)
                    throw new Error('Original candidate evidence missing');
                for (const effect of sourceRun.candidateDelta.effects) {
                    if (!checkEffect(grant, { kind: `project-${effect.kind}`, scope: 'project', path: effect.path }).allowed ||
                        task.origin.kind === 'work-item' && (
                            !task.origin.scope.delegablePaths.some(path => effect.path === path || effect.path.startsWith(`${path}/`)) ||
                            task.origin.scope.humanReservedPaths.some(path => effect.path === path || effect.path.startsWith(`${path}/`))))
                        throw new Error('Restored candidate exceeds fresh grant or delegated scope');
                }
                const saved = await this.store.partialCandidateRoot(root, resume.runId);
                if (!saved) throw new Error('Archived candidate bytes missing');
                active.workspace = await ExecutionWorkspace.restorePartial(root, saved,
                    sourceRun.candidateDelta, sourceRun.candidateFingerprint, sourceRun.basis?.folder);
                await active.workspace.assertActiveBasis(root, active.workspace.root);
                if (sourceRun.basis) await assertSourceBasis(root, sourceRun.basis);
                await this.store.createTask(root, task);
            } else if (guidedRecovery && sourceRun && priorWorkSession?.candidateSnapshot) {
                const snapshotRoot = await this.store.workCandidateSnapshotRoot(root, sourceRun.id,
                    priorWorkSession.candidateSnapshot.id);
                if (!snapshotRoot) throw new Error('Guided recovery required: candidate bytes unavailable');
                active.workspace = sourceRun.candidateDelta!.effects.length ?
                    await ExecutionWorkspace.restorePartial(root, snapshotRoot, sourceRun.candidateDelta!,
                        sourceRun.candidateFingerprint!, basis.folder) :
                    await ExecutionWorkspace.create(root, acceptedDirty, basis.folder);
                if (await active.workspace.fingerprint() !== sourceRun.candidateFingerprint)
                    throw new Error('Guided recovery required: candidate fingerprint changed');
            } else active.workspace = await ExecutionWorkspace.create(root, acceptedDirty, basis.folder);
            const runId = randomUUID();
            if (executionMode === 'direct') {
                active.directJournal = await DirectWorkJournal.create(root, basis.folder ?? basis.head!, task.id, runId, grant,
                    task.origin.kind === 'work-item' ? { authorizedPaths: task.origin.scope.delegablePaths,
                        reservedPaths: task.origin.scope.humanReservedPaths } : undefined,
                    inheritedDirect, acceptedDirty);
                active.workspace.bindDirectBasis(active.directJournal);
            }
            const checkedRecovery = workRecoveryContext(taskContract, resume ? sourceRun : undefined);
            if (resume && checkedRecovery.reads.length) {
                await verifyRecoveryReads(active.workspace.root, grant, checkedRecovery.reads);
                await active.workspace.assertActiveBasis(root, active.workspace.root);
            }
            active.initialCandidateFingerprint = await active.workspace.fingerprint();
            active.grant = grant;
            const now = new Date().toISOString();
            const pending: AgentRun = { version: AGENT_SCHEMA_VERSION, id: runId, taskId: task.id,
                status: 'pending', grantId: grant.id, grantRevision: grant.revision,
                executionMode,
                ...(selected.adapter.id === 'pi-local-work' ? { executionStrategy } : {}),
                ...(executionStrategy === 'guided' ? { researchPlanLimitMinutes: task.researchPlanLimitMinutes ?? null } : {}),
                ...(active.directJournal ? { directJournal: { id: active.directJournal.id,
                    path: `.dope/agent/direct-journals/${active.directJournal.id}.json` }, directApplied: [] } : {}),
                ...(grant.toolSelection ? { toolSelection: grant.toolSelection } : {}),
                ...(acceptedDirty ? { acceptedDirty } : {}),
                requestedPolicy: task.modelPolicy, projectRoot: '.', ...(task.projectId ? { projectId: task.projectId } : {}),
                createdAt: now, basis, executionWorkspace: { id: active.workspace.id, basisHead: active.workspace.head },
                taskContract,
                changedFiles: [], validationResults: [],
                ...(checkedRecovery.reads.length ? { documentReads: checkedRecovery.reads } : {}),
                ...(resume ? { resumedFrom: { runId: resume.runId, candidateFingerprint: resume.expectedFingerprint } } : {}) };
            active.run = await this.store.createRun(root, pending);
            await this.update(active, run => ({ ...run, status: 'running', startedAt: now,
                provenance: selected.provenance }));
            if (persistentWork) {
                const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
                const segment = { runId: active.run.id, taskId: task.id, grantId: grant.id,
                    grantRevision: grant.revision, basisHead: sourceId,
                    sourceKind: basis.folder ? 'folder' as const : 'git' as const,
                    startedAt: now, executionMode,
                    executionStrategy,
                    ...(executionStrategy === 'guided' ? { researchPlanLimitMinutes: task.researchPlanLimitMinutes ?? null } : {}),
                    ...(stepProgress ? { stepProgress } : {}),
                    ...(guidedRecovery && priorWorkSession ? { stepProgress: guidedRecovery.progress,
                        guided: { phase: 'implementation' as const, phaseIndex: 1,
                            planRevision: priorWorkSession.segments.at(-1)!.guided!.planRevision,
                            planId: priorWorkSession.segments.at(-1)!.guided!.planId,
                            stepIndex: guidedRecovery.progress.activeIndex,
                            stepId: guidedRecovery.progress.steps[guidedRecovery.progress.activeIndex].id,
                            contextIndex: priorWorkSession.segments.at(-1)!.guided!.contextIndex + 1,
                            status: 'active' as const } } :
                        internalGuided ? { guided: { phase: 'research-planning' as const, phaseIndex: 0,
                            planRevision: 0, contextIndex: 0, status: 'active' as const } } : {}),
                    connectionId: selected.provenance.connectionId, modelId: selected.provenance.modelId,
                    toolSelectionHash: digest(grant.toolSelection ?? null),
                    sandboxHash: digest({ adapter: selected.adapter.id, sandbox: 'local-tool-sandbox', executionMode }),
                    permissions: grant.permissions, prompt: task.instructions };
                if (followUp && priorWorkSession) {
                    const abandonedAt = new Date().toISOString();
                    await this.store.updateWorkSession(root, priorWorkSession, { ...priorWorkSession,
                        status: 'running', revision: priorWorkSession.revision + 1,
                        segments: [...priorWorkSession.segments, segment],
                        // A queued message has never crossed the Pi delivery boundary. Keep it
                        // for FIFO delivery in the verified new segment. Only an in-flight
                        // message has an uncertain effect and must never be injected again.
                        messages: priorWorkSession.messages.map(message =>
                            message.status === 'delivering' ?
                                { ...message, status: 'abandoned' as const, abandonedAt } : message) });
                    active.workSessionId = priorWorkSession.id;
                } else {
                    const workSession: WorkSession = { version: 1, id: active.run.id, taskId: task.id,
                        runId: active.run.id, createdAt: now, grantId: grant.id, grantRevision: grant.revision,
                        connectionId: selected.provenance.connectionId, modelId: selected.provenance.modelId,
                        toolSelectionHash: digest(grant.toolSelection ?? null),
                        sandboxHash: digest({ adapter: selected.adapter.id, sandbox: 'local-tool-sandbox', executionMode }),
                        permissionCeiling: grant.permissions,
                        status: 'running', revision: 0, messages: [], segments: [segment] };
                    await this.store.createWorkSession(root, workSession);
                    active.workSessionId = workSession.id;
                }
                active.releaseLockProcess = await new ChangeLockAuthority().holdWorkProcess(root);
                const frozen = await this.store.readWorkSession(root, active.workSessionId!);
                if (!frozen?.lockPolicy) throw new Error('Work lock policy was not durably bound');
                active.lockPolicy = frozen.lockPolicy;
                await new ChangeLockAuthority().assertPolicy(root, frozen.lockPolicy);
            }
            await this.event(active, 'status', resume ? 'Resumed from verified saved candidate' : 'Agent run started', { status: 'running' });
            await this.transcript(active, { kind: 'marker', at: '', code: 'run-started' });
            if (this.disposed || active.stopping) throw new Error('Agent Runtime stopped before execution');
            if (selected.provenance.runtimeKind === 'local') {
                const current = await this.select(task.modelPolicy, hostedAuthorized);
                if (JSON.stringify(current.provenance) !== JSON.stringify(selected.provenance) ||
                    current.loadedContext !== selected.loadedContext || current.configuration !== selected.configuration ||
                    current.registryRevision !== selected.registryRevision ||
                    current.adapter !== selected.adapter)
                    throw new Error('Selected Local Coding Agent target, role or capacity changed before start');
            }
            const savedConversation = followUp && priorWorkSession ?
                await this.workContinuationContext(root, priorWorkSession) : '';
            const continuation = followUp && sourceRun && active.run ?
                `\n\nThis is a new immutable AgentRun segment ${active.run.id} in Work session ${followUp.sessionId}. ` +
                `Prior run ${sourceRun.id} ended ${sourceRun.status}. Its tool calls and messages were not replayed. ` +
                `The current source ${basis.folder ? 'folder fingerprint' : 'HEAD'} ${sourceId} and this segment's ${executionMode} mode are authoritative. ` +
                `Inspect the source before editing; previously applied Direct changes remain in the project only when verified.` +
                savedConversation :
                resume && sourceRun && active.run ?
                `\n\nEarlier Work run ${sourceRun.id} stopped (${sourceRun.status}). ` +
                `This new run is ${active.run.id}; its isolated workspace contains verified saved candidate ` +
                `${sourceRun.candidateFingerprint}. Changed files: ` +
                `${sourceRun.candidateDelta?.effects.slice(0, 20).map(effect => `${effect.kind} ${effect.path}`).join(', ') ?? 'none'}` +
                `${(sourceRun.candidateDelta?.effects.length ?? 0) > 20 ? ' (additional paths omitted)' : ''}. ` +
                `Prior failure: ${sourceRun.outcome?.summary ?? 'inspect original run'}. ` +
                `Prior successful commands: ${sourceRun.commandEvidence?.filter(item => item.result === 'passed')
                    .slice(0, 5).map(item => item.commandSummary).join(', ') || 'none recorded'}. ` +
                `Uncertain commands: ${resumeEvidence?.uncertainCommands?.slice(0, 5).join(', ') || 'none recorded'}` +
                `${resumeEvidence?.transcriptIncomplete ? ' (prior transcript incomplete)' : ''}. ` +
                `No old tool request was replayed. Inspect restored files before editing; complete the original task ` +
                `under this run's grant, required validation, and human review.` : '';
            const request: AgentExecutionRequest = { projectRoot: root, executionRoot: active.workspace.root,
                executionMode,
                executionStrategy,
                ...(task.autocompleteModel ? { autocompleteModel: task.autocompleteModel } : {}),
                ...(executionStrategy === 'guided' ? { researchPlanLimitMinutes: task.researchPlanLimitMinutes ?? null } : {}),
                grant, taskId: task.id, runId: active.run!.id,
                ...(active.lockPolicy ? { lockPolicy: active.lockPolicy } : {}),
                validationTargets: task.completion.validation.map(target => ({ ...target })),
                ...(task.lintCommand ? { lintCommand: task.lintCommand } : {}),
                workingPaths: task.origin.kind === 'work-item' ? task.origin.scope.workingSet :
                    task.origin.kind === 'phase-stack' ? phaseStackReviewScope(task.instructions)?.delegablePaths : undefined,
                authorizedPaths: task.origin.kind === 'work-item' ? task.origin.scope.delegablePaths :
                    task.origin.kind === 'phase-stack' ? phaseStackReviewScope(task.instructions)?.delegablePaths : undefined,
                reservedPaths: task.origin.kind === 'work-item' ? task.origin.scope.humanReservedPaths :
                    task.origin.kind === 'phase-stack' ? phaseStackReviewScope(task.instructions)?.humanReservedPaths : undefined,
                ...(checkedRecovery.reads.length ? { priorDocumentReads: checkedRecovery.reads } : {}),
                recoveryContext: checkedRecovery.text,
                acceptedTask: { objective: task.objective, instructions: task.instructions },
                connectionId: selected.provenance.connectionId, registrationId: selected.registrationId,
                modelId: selected.provenance.modelId,
                ...(selected.loadedContext === undefined ? {} : {
                    selectedLoadedContextTokens: selected.loadedContext,
                    selectedRegistryRevision: selected.registryRevision }),
                prompt: continuation ?
                    `${checkedRecovery.text}${continuation}\n\nCURRENT APPROVED DEVELOPER REQUEST FOR THIS SEGMENT\n` +
                    `${task.instructions}\n\nIf this current request conflicts with itself or applicable authority, ` +
                    `report that conflict before the affected action.` :
                    `${task.objective}\n\n${task.instructions}\n\n${checkedRecovery.text}`,
                ...(persistentWork ? { workSession: {
                    onTurnSettled: terminal => this.workTurnSettled(active, terminal),
                    onMessageAccepted: (id: string) => this.workMessageAccepted(active, id),
                    onStepCard: (index: number, hash: string, sources: string[]) =>
                        this.workStepCard(active, index, hash, sources),
                    onStepReported: (index: number, stepId: string) =>
                        this.workStepReported(active, index, stepId),
                    assertStepBoundary: (nextIndex: number) => this.assertWorkStepBoundary(active, nextIndex)
                } } : {}),
                ...(guidedRecovery ? { stepProgress: guidedRecovery.progress } :
                    stepProgress ? { stepProgress } : {}),
                ...(internalGuided ? { guidedRecallRunIds: priorWorkSession ?
                    [...priorWorkSession.segments.map(segment => segment.runId), active.run.id] : [active.run.id] } : {}),
                ...(task.controls.reasoningEffort ? { reasoningEffort: task.controls.reasoningEffort } : {}),
                onEvent: observation => this.observed(active, observation) };
            const handle = guidedRecovery ? await (selected.adapter as PiWorkExecutionAdapter)
                .startGuidedImplementation(request, this.store, undefined, guidedRecovery.planRunId) :
                internalGuided ? await this.startInternalGuided(active,
                    selected.adapter as PiWorkExecutionAdapter, request) : await selected.adapter.start(request);
            active.handle = handle;
            if (handle.recovery) await this.serial(active, () => this.update(active, run => ({ ...run, recovery: handle.recovery })));
            active.releaseReady();
            if (active.stopping || active.denied || this.disposed) void this.interrupt(active);
            void this.settle(active, handle.result, sequence ? selected.adapter : undefined, request).catch(async error => {
                if (active.terminalError) {
                    console.error('Agent run terminal persistence failed', error);
                    return;
                }
                if (active.run && ['completed', 'cancelled', 'failed', 'interrupted'].includes(active.run.status)) return;
                // A failed evidence write must not leave a live workspace or a held mutation slot.
                await this.finish(active, 'interrupted', 'interrupted',
                    'Agent execution could not record completion').catch(fallbackError => {
                    console.error('Agent run fallback terminal persistence failed', fallbackError);
                });
            });
            return active.run!;
        } catch (error) {
            active.releaseReady();
            if (active.handle) {
                active.handle.result.catch(() => {});
                await this.interrupt(active);
            }
            if (active.run?.status === 'pending') {
                await this.update(active, run => ({ ...run, status: 'failed', endedAt: new Date().toISOString(),
                    outcome: { code: 'provider-error', summary: 'Agent start failed before execution' } }))
                    .catch(() => {});
            }
            if (active.run && ['running', 'cancelling'].includes(active.run.status))
                await this.finish(active, active.stopping && !active.interruptionFailed ? 'cancelled' :
                    active.interruptionFailed ? 'interrupted' : 'failed',
                active.stopping && !active.interruptionFailed ? 'cancelled' :
                    active.interruptionFailed ? 'interrupted' : 'provider-error',
                active.stopping ? 'Agent run stopped' : 'Agent start failed');
            else { if (this.active.get(root) === active) this.active.delete(root);
                await active.workspace?.dispose(); active.releaseLockProcess?.(); active.releaseFinished(); }
            throw error;
        }
    }

    private async guidedPhase(active: Active,
        guided: NonNullable<WorkSession['segments'][number]['guided']>): Promise<void> {
        await this.serial(active, async () => {
            const current = await this.store.readWorkSession(active.root, active.workSessionId!);
            const segment = current?.segments.at(-1);
            if (!current || !segment || segment.runId !== active.run?.id ||
                segment.executionStrategy !== 'guided') throw new Error('Guided Work owner changed');
            await this.store.updateWorkSession(active.root, current, { ...current,
                revision: current.revision + 1,
                segments: current.segments.map(item => item.runId === segment.runId ?
                    { ...item, guided } : item) });
        });
    }

    private async startInternalGuided(active: Active, adapter: PiWorkExecutionAdapter,
        request: AgentExecutionRequest): Promise<AgentExecutionHandle> {
        if (typeof adapter.startGuidedResearch !== 'function' ||
            typeof adapter.startGuidedImplementation !== 'function' || !request.workSession)
            throw new Error('Internal Guided Pi lifecycle unavailable');
        const research = await adapter.startGuidedResearch(request, this.store);
        let current: AgentExecutionHandle = research;
        let cancelled = false;
        const assertLive = () => {
            if (cancelled || active.stopping || this.disposed)
                throw new Error('Guided phase transition cancelled');
        };
        const result = (async () => {
            await research.result;
            assertLive();
            const sealed = await research.sealedPlan;
            assertLive();
            await this.guidedPhase(active, { phase: 'research-planning', phaseIndex: 0, planRevision: 0,
                contextIndex: 0, status: 'settled' });
            let implementation: AgentExecutionHandle;
            try { implementation = await adapter.startGuidedImplementation({ ...request,
                selectedRegistryRevision: research.boundRegistryRevision }, this.store,
                async (steps, planId) => {
                    if (sealed.recordId !== planId) throw new Error('Guided plan seal changed');
                    assertLive();
                    await this.guidedPhase(active, { phase: 'implementation', phaseIndex: 1,
                        planRevision: 1, planId, stepIndex: 0, stepId: steps[0].id,
                        contextIndex: 1, status: 'active' });
                    await this.serial(active, async () => {
                        const session = await this.store.readWorkSession(active.root, active.workSessionId!);
                        const segment = session?.segments.at(-1);
                        if (!session || !segment || segment.runId !== active.run?.id || segment.stepProgress ||
                            segment.guided?.phase !== 'implementation')
                            throw new Error('Guided plan progression changed');
                        await this.store.updateWorkSession(active.root, session, { ...session,
                            revision: session.revision + 1,
                            segments: session.segments.map(item => item.runId === segment.runId ?
                                { ...item, stepProgress: { activeIndex: 0, steps } } : item) });
                    });
                }); } catch (error) {
                const reason = error instanceof Error && error.message ===
                    'AI Center selection changed; reselect the Local model' ?
                    'AI Center selection changed during handoff' :
                    'Work owner or Pi context could not start';
                throw new Error(`Guided Implementation startup failed before provider request: ${reason}`, { cause: error });
            }
            current = implementation;
            if (cancelled) { await implementation.cancel(); throw new Error('Guided phase transition cancelled'); }
            await implementation.result;
        })();
        result.catch(() => {});
        return { result,
            cancel: async () => { cancelled = true; await current.cancel(); },
            terminate: () => { cancelled = true; current.terminate?.(); },
            submitWorkMessage: (id, text) => {
                if (current === research) throw new Error('Guided implementation is not ready for a Work message');
                current.submitWorkMessage?.(id, text);
            },
            finishWorkSession: () => {
                if (current === research) throw new Error('Guided implementation is not ready to Finish');
                current.finishWorkSession?.();
            } };
    }

    private async workStepCard(active: Active, index: number, cardHash: string, cardSources: string[]): Promise<void> {
        await this.serial(active, async () => {
            const current = active.workSessionId ? await this.store.readWorkSession(active.root, active.workSessionId) : undefined;
            const segment = current?.segments.at(-1);
            const progress = segment?.stepProgress;
            if (!current || !segment || segment.runId !== active.run?.id || !progress ||
                progress.activeIndex !== index || progress.steps[index]?.cardHash &&
                progress.steps[index].cardHash !== cardHash || !/^[a-f0-9]{64}$/u.test(cardHash))
                throw new Error('Work step card identity changed');
            await active.workspace?.assertActiveBasis(active.root, active.workspace.root);
            const steps = progress.steps.map((step, position) => position === index ?
                { ...step, cardHash, cardSources } : step);
            await this.store.updateWorkSession(active.root, current, { ...current, revision: current.revision + 1,
                segments: current.segments.map(item => item.runId === segment.runId ?
                    { ...item, stepProgress: { activeIndex: index, steps } } : item) });
        });
        if (index > 0) {
            const session = await this.store.readWorkSession(active.root, active.workSessionId!);
            const guided = session?.segments.at(-1)?.guided;
            if (!guided || guided.phase !== 'implementation' || guided.stepIndex !== index)
                throw new Error('Guided reset step identity changed');
            await this.guidedPhase(active, { ...guided, contextIndex: guided.contextIndex + 1 });
        }
    }

    private async workStepReported(active: Active, index: number, stepId: string): Promise<void> {
        await this.serial(active, async () => {
            const current = active.workSessionId ? await this.store.readWorkSession(active.root, active.workSessionId) : undefined;
            const segment = current?.segments.at(-1);
            const progress = segment?.stepProgress;
            const step = progress?.steps[index];
            if (!current || !segment || segment.runId !== active.run?.id || !step ||
                progress!.activeIndex !== index || step.id !== stepId || !step.cardHash ||
                step.sourceHash !== createHash('sha256').update(`${active.task?.id}\0${active.task?.instructions}\0${step.text}`).digest('hex'))
                throw new Error('Work step settlement identity changed');
            await active.workspace?.assertActiveBasis(active.root, active.workspace.root);
            const steps = progress!.steps.map((item, position) => position === index ?
                { ...item, reportedAt: new Date().toISOString() } : item);
            await this.store.updateWorkSession(active.root, current, { ...current, revision: current.revision + 1,
                segments: current.segments.map(item => item.runId === segment.runId ?
                    { ...item, stepProgress: { activeIndex: index + 1, steps } } : item) });
            await this.event(active, 'message', `Step ${index + 1}/${steps.length} reported done: ${step.title}`);
        });
        const session = await this.store.readWorkSession(active.root, active.workSessionId!);
        const guided = session?.segments.at(-1)?.guided;
        const progress = session?.segments.at(-1)?.stepProgress;
        if (!guided || !progress || guided.phase !== 'implementation' || progress.activeIndex !== index + 1)
            throw new Error('Guided progress identity changed');
        const next = progress.steps[index + 1];
        await this.guidedPhase(active, { ...guided, stepIndex: next ? index + 1 : index,
            stepId: next?.id ?? stepId, status: next ? 'active' : 'settled' });
    }

    private async assertWorkStepBoundary(active: Active, nextIndex: number): Promise<void> {
        if (active.stopping || active.denied || this.disposed || !active.workSessionId ||
            !active.run || !active.workspace || !active.lockPolicy)
            throw new Error('Work step boundary authority unavailable');
        await this.serial(active, async () => {
            const current = await this.store.readWorkSession(active.root, active.workSessionId!);
            const segment = current?.segments.at(-1);
            if (!current || !segment || !['running', 'awaiting-input'].includes(current.status) || segment.runId !== active.run?.id ||
                segment.taskId !== active.task?.id || segment.grantId !== active.grant?.id ||
                segment.grantRevision !== active.grant?.revision ||
                segment.executionStrategy !== 'guided' ||
                segment.stepProgress?.activeIndex !== nextIndex ||
                !segment.stepProgress.steps[nextIndex - 1]?.reportedAt ||
                JSON.stringify(current.lockPolicy) !== JSON.stringify(active.lockPolicy))
                throw new Error('Work step boundary identity changed');
            await active.workspace!.assertActiveBasis(active.root, active.workspace!.root);
            await new ChangeLockAuthority().assertPolicy(active.root, active.lockPolicy!);
        });
    }

    private async workTurnSettled(active: Active, terminal: boolean): Promise<void> {
        if (!active.workSessionId || active.stopping || active.denied) return;
        await this.serial(active, async () => {
            const current = await this.store.readWorkSession(active.root, active.workSessionId!);
            if (!current || !active.run || !active.workspace)
                throw new Error('Work session missing after Pi turn');
            await active.workspace.assertActiveBasis(active.root, active.workspace.root);
            const delta = await active.workspace.delta();
            const fingerprint = await active.workspace.fingerprint();
            const sequence = current.candidateSnapshot?.runId === active.run.id ?
                current.candidateSnapshot.sequence + 1 : 1;
            const candidateSnapshot = await this.store.saveWorkCandidateSnapshot(active.root,
                active.run.id, active.workspace.root, delta, fingerprint, sequence);
            const pending = current.messages.some(message => message.status === 'queued' || message.status === 'delivering');
            const progress = current.segments?.at(-1)?.stepProgress;
            const moreSteps = progress && progress.activeIndex < progress.steps.length;
            const status = current.status === 'finishing' || terminal && !pending && !moreSteps ? 'finishing' :
                moreSteps && !pending && terminal ? 'running' : 'awaiting-input';
            await this.store.updateWorkSession(active.root, current,
                { ...current, status, candidateSnapshot, revision: current.revision + 1,
                    ...(status === 'finishing' && current.segments ? { segments: current.segments.map(segment =>
                        segment.runId === active.run?.id && segment.guided?.phase === 'implementation' ?
                            { ...segment, guided: { ...segment.guided, phase: 'verification' as const,
                                phaseIndex: 2, status: 'active' as const } } : segment) } : {}) });
            if (status === 'finishing' && current.status !== 'finishing') active.handle?.finishWorkSession?.();
        });
        await this.scheduleWorkMessage(active);
    }

    private async workMessageAccepted(active: Active, messageId: string): Promise<void> {
        if (!active.workSessionId) throw new Error('Work session unavailable');
        await this.serial(active, async () => {
            const current = await this.store.readWorkSession(active.root, active.workSessionId!);
            const index = current?.messages.findIndex(message => message.id === messageId) ?? -1;
            if (!current || index < 0 || current.messages[index].status !== 'delivering')
                throw new Error('Unmatched Pi Work delivery acknowledgment');
            const deliveredAt = new Date().toISOString();
            await this.store.updateWorkSession(active.root, current, { ...current,
                revision: current.revision + 1,
                messages: current.messages.map((message, position) => position === index ?
                    { ...message, status: 'delivered' as const, deliveredAt } : message) });
        });
    }

    private async scheduleWorkMessage(active: Active): Promise<void> {
        if (!active.workSessionId || !active.handle?.submitWorkMessage || active.stopping || active.denied) return;
        await this.serial(active, async () => {
            const current = await this.store.readWorkSession(active.root, active.workSessionId!);
            if (!current || current.status !== 'awaiting-input' ||
                current.messages.some(message => message.status === 'delivering')) return;
            const index = current.messages.findIndex(message => message.status === 'queued');
            if (index < 0) return;
            const message = current.messages[index];
            const deliveryStartedAt = new Date().toISOString();
            await this.store.updateWorkSession(active.root, current, { ...current,
                status: 'running', revision: current.revision + 1,
                messages: current.messages.map((item, position) => position === index ?
                    { ...item, status: 'delivering' as const, deliveryStartedAt } : item) });
            try { active.handle!.submitWorkMessage!(message.id, message.text); }
            catch {
                const uncertain = await this.store.readWorkSession(active.root, active.workSessionId!);
                if (uncertain) await this.store.updateWorkSession(active.root, uncertain,
                    { ...uncertain, status: 'recovery-required', revision: uncertain.revision + 1 });
                active.handle?.terminate?.();
            }
        });
    }

    private async settleWorkSession(active: Active, status: 'completed' | 'stopped' | 'recovery-required'): Promise<void> {
        if (!active.workSessionId) return;
        const current = await this.store.readWorkSession(active.root, active.workSessionId);
        if (!current || ['completed', 'stopped', 'recovery-required'].includes(current.status)) return;
        const target = status === 'completed' && current.status !== 'finishing' ? 'recovery-required' : status;
        await this.store.updateWorkSession(active.root, current,
            { ...current, status: target, revision: current.revision + 1 });
    }

    private async archiveGuidedVerification(active: Active, status: AgentRun['status'], reason?: string): Promise<void> {
        if (active.run?.executionStrategy !== 'guided') return;
        const prior = (await this.store.readPhaseArchive(active.root, active.run.id,
            { phase: 'verification', kind: 'validation', limit: 50 })).records
            .find(record => record.recordId === 'guided-verification-1');
        await this.store.appendPhaseArchive(active.root, active.run.id, {
            recordId: 'guided-verification-1', eventId: 'guided-final-validation',
            phase: 'verification', kind: 'validation', provenance: 'validator',
            excerpt: JSON.stringify({ status, reason: reason ?? null,
                targets: active.run.validationResults.filter(result => result.owner === 'dope')
                    .map(result => ({ kind: result.kind, label: result.label,
                        status: result.status, candidateFingerprint: result.candidateFingerprint })) }),
            essential: true, at: prior?.at ?? new Date().toISOString()
        });
    }

    async submitWorkMessage(root: string, sessionId: string, messageId: string, text: string): Promise<WorkSession> {
        const active = this.active.get(root);
        if (!active?.workSessionId || active.workSessionId !== sessionId || !active.handle?.submitWorkMessage)
            throw new Error('Work session cannot accept messages');
        const scriptsPath = active.workspace && `${join(active.workspace.root, 'scripts')}/`;
        let allowedPath: string | undefined;
        if (scriptsPath && text.includes(scriptsPath)) {
            const selected = active.grant?.toolSelection;
            const target = scriptsPath.slice(0, -1);
            if (!active.run || active.run.status !== 'running' || !active.task ||
                active.grant?.id !== active.run.grantId || active.grant.revision !== active.run.grantRevision ||
                active.grant.taskId !== active.task.id || active.run.taskId !== active.task.id ||
                !selected || JSON.stringify(selected) !== JSON.stringify(active.run.toolSelection) ||
                !active.grant.permissions['workspace-read'] ||
                !['ls', 'find'].every(id => selected.tools.some(tool => tool.id === id)) ||
                !(await lstat(target)).isDirectory() || await realpath(target) !== target)
                throw new Error('Work message absolute path requires the active reviewed workspace and selected tools');
            await active.workspace!.assertActiveBasis(root, active.workspace!.root);
            allowedPath = scriptsPath;
        }
        const updated = await this.serial(active, async () => {
            const current = await this.store.readWorkSession(root, sessionId);
            if (!current) throw new Error('Work session missing');
            const existing = current.messages.find(message => message.id === messageId);
            if (existing) {
                if (existing.text !== text) throw new Error('Work message ID already used');
                return current;
            }
            if (!['running', 'awaiting-input'].includes(current.status))
                throw new Error('Work session cannot accept messages');
            if (current.messages.length >= 128)
                throw new Error('Work conversation storage budget exhausted; finish this session and start a fresh reviewed Work task');
            if (current.messages.filter(message => message.queuedAt >= current.segments.at(-1)!.startedAt).length >= 31)
                throw new Error('Work turn budget exhausted; finish this session and start a fresh reviewed segment');
            const queuedAt = new Date().toISOString();
            return this.store.updateWorkSession(root, current, { ...current,
                revision: current.revision + 1,
                messages: [...current.messages, { id: messageId, text, queuedAt, status: 'queued' }] }, allowedPath);
        });
        await this.scheduleWorkMessage(active);
        return await this.store.readWorkSession(root, sessionId) ?? updated;
    }

    async finishWorkSession(root: string, sessionId: string): Promise<WorkSession> {
        const active = this.active.get(root);
        if (!active?.workSessionId || active.workSessionId !== sessionId || !active.handle?.finishWorkSession)
            throw new Error('Work session is not live');
        return this.serial(active, async () => {
            const current = await this.store.readWorkSession(root, sessionId);
            if (current?.status === 'finishing') return current;
            if (!current || !['running', 'awaiting-input'].includes(current.status) ||
                current.segments?.at(-1)?.executionStrategy === 'guided' &&
                    (current.segments.at(-1)?.guided?.phase !== 'implementation' ||
                        !current.segments.at(-1)?.stepProgress) ||
                current.segments?.at(-1)?.stepProgress &&
                    current.segments.at(-1)!.stepProgress!.activeIndex <
                    current.segments.at(-1)!.stepProgress!.steps.length ||
                current.messages.some(message => message.status === 'queued' || message.status === 'delivering'))
                throw new Error('Work session has pending messages or cannot finish');
            const finishing = await this.store.updateWorkSession(root, current,
                { ...current, status: 'finishing', revision: current.revision + 1,
                    ...(current.segments ? { segments: current.segments.map(segment =>
                        segment.runId === active.run?.id && segment.guided?.phase === 'implementation' ?
                            { ...segment, guided: { ...segment.guided, phase: 'verification' as const,
                                phaseIndex: 2, status: 'active' as const } } : segment) } : {}) });
            active.handle!.finishWorkSession!();
            return finishing;
        });
    }

    private async settle(active: Active, result: Promise<void>, retryAdapter?: AgentExecutionAdapter,
        request?: AgentExecutionRequest): Promise<void> {
        let failed = false;
        let guidedResearchFailure: string | undefined;
        let guidedImplementationFailure: string | undefined;
        let guidedStartupFailure: string | undefined;
        let capacityExhausted = false;
        let capacityFailure = false;
        let compactionFailed = false;
        for (let retry = 0; ; ) {
            let error: unknown;
            try { await result; } catch (caught) { error = caught; }
            if (!error) break;
            failed = true;
            if (request?.executionStrategy === 'guided' && error instanceof Error &&
                /^Guided Research (?:incomplete|blocked):/u.test(error.message))
                guidedResearchFailure = error.message.slice(0, 240);
            if (request?.executionStrategy === 'guided' && error instanceof Error &&
                /^Guided Implementation step-[1-9][0-9]* incomplete: (?:overgeneration|repetition|old_context_too_large|old_context_contains_accepted_task|recovery_edit_unselected|recovery_verified_read_unavailable|recovery_tool_effect_uncertain|recovery_source_stale|recovery_next_call_not_edit)$/u.test(error.message))
                guidedImplementationFailure = error.message;
            if (request?.executionStrategy === 'guided' && error instanceof Error &&
                error.message.startsWith('Guided Implementation startup failed before provider request:'))
                guidedStartupFailure = error.message;
            capacityFailure = isModelCapacityFailure(error);
            compactionFailed = /cannot be compacted safely|cannot be compacted/u.test(String(error));
            if (!retryAdapter || retryAdapter.id !== 'pi-local-work' || !request ||
                active.stopping || active.denied || active.interruptionFailed || active.toolRequested ||
                !isModelCapacityFailure(error)) break;
            // Pi reports a tool request before broker dispatch. A fresh Pi session is safe
            // only when no tool was requested and the candidate/source are unchanged.
            try {
                if (!active.workspace || !active.initialCandidateFingerprint ||
                    await active.workspace.fingerprint() !== active.initialCandidateFingerprint) break;
                await active.workspace.assertActiveBasis(active.root, active.workspace.root);
            } catch { break; }
            if (retry >= 3) { capacityExhausted = true; break; }
            retry++;
            active.handle = undefined;
            await this.serial(active, async () => {
                await this.update(active, run => ({ ...run, capacityRetries: retry }));
                await this.event(active, 'status', `Model at capacity; retry ${retry}/3 after 20 seconds`,
                    { status: 'running' });
            });
            await new Promise<void>(resolveWait => {
                const timer = setTimeout(() => { active.wakeWait = undefined; resolveWait(); }, this.capacityRetryDelayMs);
                active.wakeWait = () => { clearTimeout(timer); active.wakeWait = undefined; resolveWait(); };
                if (active.stopping || this.disposed) active.wakeWait();
            });
            if (active.stopping || this.disposed) break;
            try {
                const handle = await retryAdapter.start({ ...request,
                    prompt: `CAPACITY RETRY CONTINUATION\nA previous attempt of this same AgentTask stopped because the model was at capacity. ` +
                        `Inspect the current ExecutionWorkspace and continue from its ${active.directJournal ?
                            'verified Direct source state' : 'partial candidate state'}.\n\n${request.prompt}` });
                active.handle = handle;
                if (active.stopping) void this.interrupt(active);
                result = handle.result;
                failed = false;
                active.interrupting = undefined;
            } catch (caught) { result = Promise.reject(caught); result.catch(() => {}); }
        }
        if (active.interrupting) await active.interrupting;
        await active.tail;
        const task = active.run ? await this.store.readTask(active.root, active.run.taskId) : undefined;
        let validationMissing = false;
        let promotionBlocked = false;
        let promotionError = false;
        let changeLockDenial: string | undefined;
        let promotionSucceeded = false;
        let candidateChanged = false;
        let reviewHoldError = false;
        let reviewScopeDenied = false;
        let reviewStage = 'candidate-check';
        const reviewRequired = !active.directJournal && task?.reviewPolicy?.kind === 'required' &&
            ['direct', 'work-item', 'phase-stack'].includes(task.origin.kind);
        if (active.workspace && active.run) {
            try {
                const { delta, fingerprint } = await active.workspace.freezeCandidate();
                if (active.directJournal) await this.assertDirectSnapshot(active, delta);
                await this.serial(active, () => this.update(active, run => ({ ...run,
                    validationBasis: active.directJournal ? 'direct-applied-snapshot' : 'execution-workspace',
                    candidateDelta: delta, candidateFingerprint: fingerprint,
                    ...(active.directJournal ? { directApplied: directApplied(active.directJournal.changes) } : {}) })));
                if (active.directJournal) {
                    const applied = [...new Set(active.directJournal.changes
                        .filter(change => change.result === 'completed').map(change => change.path))].sort();
                    await this.serial(active, () => this.update(active, run => ({ ...run,
                        authorityDecision: { allowed: true, blocked: [] }, appliedFiles: applied })));
                }
                if (!active.directJournal && (failed || active.stopping || active.denied) && delta.effects.length) {
                    try {
                        await this.store.savePartialCandidate(active.root, active.run.id, active.workspace.root, delta);
                    } catch {
                        await this.event(active, 'message', 'Partial candidate bytes could not be retained; inspect recorded hashes');
                    }
                }
                if (!failed && !active.stopping && !active.denied &&
                    (task?.completion.requireValidationPass || reviewRequired)) {
                    active.validationAbort = new AbortController();
                    for (const target of task.completion.validation) {
                        if (active.stopping || active.validationAbort.signal.aborted) break;
                        const result = await this.validationRunner.run({ projectRoot: active.workspace.projectRoot,
                            candidateRoot: active.workspace.root,
                            candidateFingerprint: fingerprint, target, signal: active.validationAbort.signal,
                            ...(active.lockPolicy ? { lockPolicy: active.lockPolicy } : {}) },
                        async evidence => {
                            await this.serial(active, async () => {
                                await this.update(active, run => ({ ...run, validationResults: [...run.validationResults, evidence] }));
                                await this.event(active, 'validation', `Dope validation ${evidence.status}`);
                            });
                        });
                        if (result.status !== 'passed') break;
                    }
                    active.validationAbort = undefined;
                }
                validationMissing = !failed && !active.stopping && !active.denied && Boolean((task?.completion.requireValidationPass || reviewRequired) && task?.completion.validation.some(target =>
                    active.run?.validationResults.find(result => result.owner === 'dope' &&
                        result.kind === target.kind && result.label === target.label)?.status !== 'passed'));
                if (!failed && !active.stopping && !active.denied && !validationMissing && active.grant) {
                    if (await active.workspace.fingerprint() !== fingerprint)
                        throw new Error('Frozen candidate changed after validation');
                    if (reviewRequired) {
                        await active.workspace.assertActiveBasis(active.root, active.workspace.root);
                        const scope = task.origin.kind === 'work-item' ? task.origin.scope :
                            task.origin.kind === 'phase-stack' ? phaseStackReviewScope(task.instructions) : undefined;
                        const within = (parent: string, child: string): boolean =>
                            child === parent || child.startsWith(`${parent}/`);
                        const scopeBlocked = delta.effects.filter(effect =>
                            !['create', 'modify'].includes(effect.kind) ||
                            effect.path.split('/').some(part => ['.git', '.dope', '.codex', '.ssh', '.aws', '.npmrc', '.yarnrc', '.env'].includes(part) ||
                                part.startsWith('.env.') || part.endsWith('.pem') || part.endsWith('.key')) ||
                            scope && !scope.delegablePaths.some(path => within(path, effect.path)) ||
                            scope?.humanReservedPaths.some(path => within(path, effect.path) || within(effect.path, path)) ||
                            !checkEffect(active.grant!, { kind: `project-${effect.kind}`, scope: 'project', path: effect.path }).allowed);
                        if (scopeBlocked.length) {
                            for (const effect of scopeBlocked) await this.recordBlockedEffects(active, [effect],
                                scope?.humanReservedPaths.some(path => within(path, effect.path) || within(effect.path, path)) ?
                                    'human-reserved-scope' : 'delegation-scope');
                            throw new Error('Review candidate exceeds delegation or execution authority');
                        }
                        reviewStage = 'diff-preview';
                        const preview = await active.workspace.reviewDiff(delta);
                        reviewStage = 'candidate-save';
                        await this.store.saveReviewCandidate(active.root, active.run.id, active.workspace.root, delta);
                        reviewStage = 'post-save-check';
                        if (await active.workspace.fingerprint() !== fingerprint)
                            throw new Error('Frozen candidate changed after validation');
                        await active.workspace.assertActiveBasis(active.root, active.workspace.root);
                        reviewStage = 'review-record';
                        await this.archiveGuidedVerification(active, 'blocked');
                        await this.serial(active, async () => {
                            await this.update(active, run => ({ ...run, status: 'blocked',
                                candidateReview: { state: 'ready', revision: 0, candidateFingerprint: fingerprint,
                                    ...preview, changedPaths: delta.effects.map(effect => effect.path),
                                    validation: run.validationResults.filter(result => result.owner === 'dope') } }));
                            await this.event(active, 'status', 'Candidate ready for developer review', { status: 'blocked' });
                            await this.transcript(active, { kind: 'marker', at: '', code: 'run-ended' });
                            await this.settleWorkSession(active, 'completed');
                        });
                        if (this.active.get(active.root) === active) this.active.delete(active.root);
                        await active.workspace.dispose();
                        active.releaseLockProcess?.();
                        active.releaseFinished();
                        return;
                    }
                    if (active.directJournal) {
                        await this.assertDirectSnapshot(active, delta);
                        await this.serial(active, () => this.update(active, run => ({ ...run,
                            authorityDecision: { allowed: true, blocked: [] },
                            appliedFiles: delta.effects.map(effect => effect.path) })));
                        promotionSucceeded = true;
                    } else {
                        if (active.lockPolicy) await new ChangeLockAuthority().assertPolicy(active.root, active.lockPolicy);
                        const result = await active.workspace.promote(active.grant, delta);
                        await this.serial(active, () => this.update(active, run => ({ ...run,
                            authorityDecision: result.decision, appliedFiles: result.applied })));
                        promotionBlocked = !result.decision.allowed;
                        promotionSucceeded = result.decision.allowed;
                        if (promotionBlocked) {
                            await this.recordBlockedEffects(active, delta.effects.filter(effect =>
                                result.decision.blocked.some(blocked => blocked.kind === effect.kind && blocked.path === effect.path)));
                            await this.event(active, 'authority', 'Candidate changes blocked by execution grant');
                        }
                    }
                }
            } catch (error) {
                promotionBlocked = true;
                if (error instanceof Error && error.message.startsWith('CHANGE_LOCKED:'))
                    changeLockDenial = error.message;
                reviewHoldError = reviewRequired;
                reviewScopeDenied = reviewHoldError && error instanceof Error &&
                    error.message.includes('delegation or execution authority');
                promotionError = !reviewScopeDenied && !changeLockDenial;
                if (error instanceof Error && error.message.includes('Frozen candidate')) {
                    validationMissing = true;
                    candidateChanged = true;
                }
                if (error instanceof PromotionFailure) await this.serial(active, () => this.update(active, run => ({ ...run,
                    authorityDecision: { allowed: true, blocked: [] }, appliedFiles: error.appliedFiles })));
                await this.event(active, 'authority', changeLockDenial ?? (active.directJournal ?
                    'Direct applied-source review or validation failed' : reviewHoldError ?
                    `Candidate review hold failed at ${reviewStage}` : 'Candidate classification or promotion failed'));
            }
        }
        const status = active.denied || active.budgetExhausted || validationMissing || promotionBlocked ? 'failed' : promotionSucceeded ? 'completed' : active.stopping ?
            active.interruptionFailed ? 'interrupted' : 'cancelled' : failed ? 'failed' : 'completed';
        const code = active.denied || reviewScopeDenied || changeLockDenial ? 'authority-denied' : active.budgetExhausted ? 'other' : guidedStartupFailure ? 'provider-error' : candidateChanged || validationMissing ? 'validation-failed' : promotionError ? 'other' : promotionBlocked ? 'authority-denied' : promotionSucceeded ? undefined : active.stopping ?
            active.interruptionFailed ? 'interrupted' : 'cancelled' : capacityExhausted ? 'capacity-exhausted' : failed ? 'provider-error' : undefined;
        const directChanges = active.directJournal ? directApplied(active.directJournal.changes) : [];
        const directSummary = active.directJournal ?
            `Direct Work: ${directChanges.filter(change => change.result === 'applied').length} applied file(s), ` +
            `${directChanges.filter(change => change.result === 'uncertain').length} uncertain file(s); ` +
            (guidedImplementationFailure ?? guidedStartupFailure ?? (active.sourceDriftDenied ? 'SOURCE_DRIFT: frozen Work lock policy or protected inputs changed' :
                candidateChanged ? 'source changed before validation' :
                validationMissing ? 'required validation did not pass' : active.budgetExhausted ?
                    'observation budget exhausted; review applied changes and start a fresh approved segment' : promotionError ?
                    'applied-source review failed' : active.denied ? 'authority denied' :
                    active.stopping ? 'run stopped; review applied changes' : failed ?
                        'run failed; review applied changes' : 'run completed; review applied changes')) : undefined;
        await this.finish(active, status, code, directSummary ?? (candidateChanged ? 'Frozen candidate changed after validation' :
            changeLockDenial ? changeLockDenial : reviewHoldError ? reviewScopeDenied ? 'Candidate exceeds delegation or execution authority' :
                'Candidate review hold failed; inspect run evidence' :
            promotionError ? 'Candidate promotion failed; inspect applied files' :
            active.denied || promotionBlocked ? 'Execution authority denied' :
            active.budgetExhausted ? 'Work observation budget exhausted; review candidate and start a fresh approved segment' :
            guidedImplementationFailure ? guidedImplementationFailure : guidedStartupFailure ? guidedStartupFailure :
            validationMissing ? 'Required validation did not pass' :
            status === 'completed' ? 'Agent run completed' : active.stopping ? 'Agent run stopped' :
                guidedResearchFailure ? guidedResearchFailure : guidedStartupFailure ? guidedStartupFailure :
                capacityExhausted ? 'Model capacity retries exhausted' :
                compactionFailed ? 'Context could not be compacted; inspect candidate and tool evidence before another run' :
                capacityFailure ? 'Model capacity stopped execution; inspect candidate and tool evidence before another run' :
                'Agent execution failed'));
    }

    private async finish(active: Active, status: 'completed' | 'cancelled' | 'failed' | 'interrupted',
        code: NonNullable<AgentRun['outcome']>['code'] | undefined, summary: string): Promise<void> {
        try {
            await this.serial(active, async () => {
                if (!active.run || ['completed', 'cancelled', 'failed', 'interrupted'].includes(active.run.status)) return;
                const task = await this.store.readTask(active.root, active.run.taskId);
                if (task?.completion.requireValidationPass) for (const target of task.completion.validation) {
                    if (active.run.validationResults.some(result => result.owner === 'dope' &&
                        result.kind === target.kind && result.label === target.label)) continue;
                    await this.update(active, run => ({ ...run, validationResults: [...run.validationResults,
                        { version: AGENT_SCHEMA_VERSION, kind: target.kind, label: target.label,
                            command: target.command ?? target.label, owner: 'dope',
                            status: active.stopping ? 'cancelled' : 'not-started',
                            reason: active.stopping ? 'Validation cancelled' : active.directJournal ?
                                'Provider or applied source did not reach validation' :
                                'Provider or candidate did not reach validation' }] }));
                }
                let finalStatus = status, finalCode = code, finalSummary = summary;
                let evidence: Awaited<ReturnType<typeof captureGitFinal>> | undefined;
                try {
                    if (active.lockPolicy) await new ChangeLockAuthority().assertPolicy(active.root, active.lockPolicy);
                    if (!active.run.basis) throw new Error('Missing starting source basis');
                    if (active.run.basis.folder) {
                        const current = await captureFolderEvidence(active.root);
                        const source = active.run.basis.folder;
                        if (current.rootDevice !== source.rootDevice || current.rootInode !== source.rootInode ||
                            current.gitControl !== source.gitControl)
                            throw new Error('Folder source identity changed during AgentRun');
                        if (!active.directJournal) await assertSourceBasis(active.root, active.run.basis);
                    } else {
                        evidence = await captureGitFinal(active.root, active.run.basis);
                        if (evidence.final.headChanged) {
                            finalStatus = 'failed'; finalCode = 'other'; finalSummary = 'Git HEAD changed during AgentRun';
                        }
                    }
                } catch (error) {
                    finalStatus = 'failed'; finalCode = error instanceof Error &&
                        error.message.startsWith('SOURCE_DRIFT:') ? 'authority-denied' : 'other'; finalSummary =
                        error instanceof Error ? error.message : 'Source evidence could not be captured';
                }
                for (const commandId of active.transcriptCommands) {
                    await this.transcript(active, { kind: 'command-finish', at: '', commandId, status: 'interrupted' });
                }
                active.transcriptCommands.clear();
                for (const [toolId, call] of active.workCalls) {
                    if (['completed', 'failed', 'recoverable', 'denied', 'cancelled', 'interrupted'].includes(call.phase)) continue;
                    await this.transcript(active, { kind: 'work', at: '', toolId, toolName: call.name,
                        phase: 'interrupted', code: active.directJournal ? 'EFFECT_REVIEW_REQUIRED' : 'TOOL_INTERRUPTED',
                        detail: 'The tool did not return before the run ended; review recorded effects.' });
                    active.workCalls.set(toolId, { ...call, phase: 'interrupted' });
                }
                await this.archiveGuidedVerification(active, finalStatus, finalCode);
                const applied = active.directJournal ? directApplied(active.directJournal.changes) : undefined;
                await this.update(active, run => ({ ...run, status: finalStatus, endedAt: new Date().toISOString(),
                    ...(applied ? { directApplied: applied,
                        ...(run.candidateDelta && run.authorityDecision ? { appliedFiles: [...new Set(
                            active.directJournal!.changes.filter(change => change.result === 'completed')
                                .map(change => change.path))].sort() } : {}) } : {}),
                    ...(evidence ? { finalGit: evidence.final, changedFiles: evidence.changedFiles,
                        changeSummary: evidence.changeSummary } : run.basis?.folder ? {
                        changedFiles: [...new Set(active.directJournal?.changes.filter(change =>
                            change.result === 'completed').map(change => change.path) ?? run.appliedFiles ?? [])].sort(),
                        changeSummary: { version: AGENT_SCHEMA_VERSION,
                            filesChanged: active.directJournal ? new Set(active.directJournal.changes.filter(change =>
                                change.result === 'completed').map(change => change.path)).size : run.appliedFiles?.length ?? 0,
                            insertions: 0, deletions: 0,
                            summary: 'Folder source effects recorded by Work; no Git diff available', truncated: false }
                    } : {}),
                    ...(finalCode ? { outcome: { code: finalCode, summary: finalSummary } } : {}) }));
                await this.transcript(active, { kind: 'marker', at: '', code: 'run-ended' });
                const saved = active.workSessionId ?
                    await this.store.readWorkSession(active.root, active.workSessionId) : undefined;
                await this.settleWorkSession(active, finalStatus === 'completed' ? 'completed' :
                    finalStatus === 'cancelled' || saved && verifiedNoEffectWorkSegment(active.run!, saved) ?
                        'stopped' : 'recovery-required');
                await this.recordMapImpact(active.root, active.run!);
                await this.event(active, 'status', finalSummary, { status: finalStatus });
            });
        } catch (error) {
            if (!active.run || !['completed', 'cancelled', 'failed', 'interrupted'].includes(active.run.status))
                active.terminalError = error instanceof Error ? error : new Error(String(error));
            throw error;
        } finally {
            if (active.run && ['completed', 'cancelled', 'failed', 'interrupted'].includes(active.run.status) &&
                this.active.get(active.root) === active) this.active.delete(active.root);
            await active.workspace?.dispose();
            if (this.active.get(active.root) !== active) active.releaseLockProcess?.();
            active.releaseFinished();
        }
    }

    async stop(root: string, runId: string): Promise<AgentRun> {
        const active = this.active.get(root);
        if (!active) {
            const run = await this.store.readRun(root, runId);
            const session = (await this.store.listWorkSessions(root)).find(item =>
                item.segments.at(-1)?.runId === runId);
            if (!run || run.status !== 'interrupted' || run.executionMode !== 'direct' ||
                !run.directJournal || !run.endedAt || session?.status !== 'recovery-required' ||
                run.candidateReview && !run.reviewDecision ||
                session.messages.some(message => message.status === 'delivering' ||
                    message.status === 'abandoned' && !!message.deliveryStartedAt))
                throw new Error('Interrupted Direct Work still needs recovery review');
            const review = await DirectWorkJournal.review(root, join(root, run.directJournal.path));
            if (review.conflicts.length || review.changes.some(change =>
                change.result === 'prepared' || change.result === 'uncertain') ||
                review.reverts.some(revert => revert.result === 'prepared' || revert.result === 'uncertain'))
                throw new Error('Direct Work journal has unresolved effects; inspect recovery before unlocking');
            await this.store.updateWorkSession(root, session, { ...session,
                status: 'stopped', revision: session.revision + 1 });
            return run;
        }
        if (active.run?.id !== runId) throw new Error('Agent run is not active');
        let transitionFailed = false;
        if (!active.stopping) {
            active.stopping = true;
            active.validationAbort?.abort();
            active.wakeWait?.();
            try {
                await this.serial(active, async () => {
                    if (active.run?.status === 'running') {
                        await this.update(active, run => ({ ...run, status: 'cancelling' }));
                        await this.event(active, 'status', 'Agent run cancelling', { status: 'cancelling' });
                    }
                });
            } catch { transitionFailed = true; active.interruptionFailed = true; }
        }
        await active.ready;
        await this.interrupt(active);
        await active.finished;
        const run = await this.store.readRun(root, runId);
        if (!run || !['completed', 'cancelled', 'failed', 'interrupted'].includes(run.status))
            throw new Error('Agent process stopped, but terminal state could not be persisted');
        if (transitionFailed) throw new Error('Agent process stopped, but cancelling state could not be persisted');
        return run;
    }

    /** Fresh backend attachment records abandoned executions; it never starts an adapter. */
    async reconcile(root: string): Promise<void> {
        if (this.active.has(root)) return;
        for (const session of await this.store.listWorkSessions(root)) {
            if (!['completed', 'stopped', 'recovery-required'].includes(session.status))
                await this.store.updateWorkSession(root, session,
                    { ...session, status: 'recovery-required', revision: session.revision + 1 });
        }
        for (const run of await this.store.listRuns(root)) {
            let directUncertain = false;
            let recoveredDirect: AgentRun['directApplied'];
            let preparedCalls: readonly DirectChange[] = [];
            if (run.executionMode === 'direct' && run.directJournal) {
                try {
                    const changes = await DirectWorkJournal.reconcile(root, join(root, run.directJournal.path));
                    preparedCalls = changes.filter(change => ['not-applied', 'uncertain'].includes(change.result));
                    directUncertain = changes.some(change => change.result === 'uncertain');
                    recoveredDirect = directApplied(changes);
                } catch { directUncertain = true; }
            }
            if (run.status === 'pending') {
                const endedAt = new Date().toISOString();
                await this.store.updateRun(root, run, { ...run, status: 'interrupted', endedAt,
                    ...(recoveredDirect ? { directApplied: recoveredDirect } : {}),
                    outcome: { code: 'interrupted', summary: 'Agent start abandoned before execution' } });
                await this.store.appendEvent(root, { version: AGENT_SCHEMA_VERSION, runId: run.id,
                    sequence: 1, at: endedAt, kind: 'status', status: 'interrupted',
                    summary: 'Agent run interrupted before execution after backend restart' });
                continue;
            }
            if (!['running', 'cancelling', 'blocked'].includes(run.status) ||
                run.status === 'blocked' && !run.reviewDecision && run.candidateReview?.state === 'ready' &&
                await this.store.reviewCandidateRoot(root, run.id)) continue;
            const evidence = run.basis ? await captureGitFinal(root, run.basis).catch(() => undefined) : undefined;
            const reconciledAt = new Date().toISOString();
            const next = await this.store.updateRun(root, run, { ...run, status: 'interrupted',
                ...(recoveredDirect ? { directApplied: recoveredDirect } : {}),
                endedAt: reconciledAt < run.startedAt! ? run.startedAt : reconciledAt,
                ...(evidence ? { finalGit: evidence.final, changedFiles: evidence.changedFiles,
                    changeSummary: evidence.changeSummary } : {}),
                outcome: { code: 'interrupted', summary: directUncertain ?
                    'Direct Work journal has uncertain canonical effects; inspect source before another run' :
                    evidence?.final.headChanged ? 'Execution abandoned; Git HEAD changed' :
                        'Execution abandoned after backend restart' } });
            let cursor = 0;
            let lastAt = run.startedAt ?? run.createdAt;
            for (;;) {
                const page = await this.store.readEvents(root, run.id, cursor, 100);
                cursor = page.nextSequence;
                lastAt = page.events.at(-1)?.at ?? lastAt;
                if (!page.hasMore) break;
            }
            await this.store.appendEvent(root, { version: AGENT_SCHEMA_VERSION, runId: next.id,
                sequence: cursor + 1, at: reconciledAt < lastAt ? lastAt : reconciledAt,
                kind: 'status', status: 'interrupted',
                summary: 'Agent run interrupted after backend restart' });
            let transcriptCursor = 0;
            let transcriptAt = run.startedAt ?? run.createdAt;
            const unfinished: string[] = [];
            const workCalls = new Map<string, { name: string; phase: string }>();
            for (;;) {
                const page = await this.store.readTranscript(root, run.id, transcriptCursor, 100);
                for (const entry of page.entries) {
                    if (entry.kind === 'command' && entry.status === 'running') unfinished.push(entry.commandId);
                    if (entry.kind === 'work') workCalls.set(entry.toolId, { name: entry.toolName, phase: entry.phase });
                    if (entry.at > transcriptAt) transcriptAt = entry.at;
                }
                transcriptCursor = page.nextSequence;
                if (!page.hasMore) {
                    if (page.state === 'recorded' && !page.incomplete) {
                        const at = reconciledAt < transcriptAt ? transcriptAt : reconciledAt;
                        for (const commandId of unfinished) await this.store.appendTranscript(root, run.id,
                            { kind: 'command-finish', at, commandId, status: 'interrupted' });
                        for (const [toolId, call] of workCalls) if (['requested', 'validating', 'executing'].includes(call.phase))
                            await this.store.appendTranscript(root, run.id, { kind: 'work', at,
                                toolId, toolName: call.name, phase: 'interrupted',
                                detail: 'Backend stopped before the tool returned; inspect the journal before another run.' });
                        if (![...workCalls.values()].some(call => ['write', 'edit'].includes(call.name)))
                            for (const change of preparedCalls) await this.store.appendTranscript(root, run.id,
                                { kind: 'work', at, toolId: change.id, toolName: 'unknown', phase: 'interrupted',
                                    detail: JSON.stringify({ path: change.path, operation: change.operation }),
                                    stage: 'journal-recovered', brokerInvoked: true,
                                    ...(change.result === 'not-applied' ? { effectExecuted: false } : {}) });
                        await this.store.appendTranscript(root, run.id, { kind: 'marker', at, code: 'run-ended' });
                    }
                    break;
                }
            }
        }
    }

    async dispose(): Promise<void> {
        if (this.disposed) return;
        this.disposed = true;
        // Adapter disposal synchronously kills its owned process group, including during startup.
        for (const adapter of this.adapters.values()) adapter.dispose();
        await Promise.all([...this.active.values()].map(active => active.run ?
            this.stop(active.root, active.run.id).catch(() => {}) : active.ready));
        for (const active of this.active.values()) if (active.terminalError) {
            active.releaseLockProcess?.();
            this.active.delete(active.root);
        }
    }
}
