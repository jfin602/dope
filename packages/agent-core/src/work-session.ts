import { array, bounded, freeze, id, integer, record, select, timestamp } from './contracts';
import { EFFECT_KINDS, WORK_PERMISSION_MAXIMUM, type EffectKind, type ExecutionGrant } from './authority';
import type { AgentRun, ExecutionMode, WorkExecutionStrategy } from './contracts';

export type WorkSessionStatus = 'running' | 'awaiting-input' | 'finishing' |
    'completed' | 'stopped' | 'recovery-required';
export type WorkMessageStatus = 'queued' | 'delivering' | 'delivered' | 'abandoned';

/** A terminal authority denial is no-effect only when saved run and Git receipts agree. */
export function verifiedNoEffectWorkRun(run: AgentRun): boolean {
    return run.status === 'failed' && run.outcome?.code === 'authority-denied' &&
        !!run.basis?.clean && !run.basis.metadataChanged && !!run.finalGit?.clean &&
        !run.finalGit.truncated && !run.finalGit.statuses.length &&
        !run.finalGit.headChanged && !run.finalGit.metadataChanged &&
        run.finalGit.head === run.basis.head && !run.changedFiles.length &&
        !!run.candidateDelta && !run.candidateDelta.effects.length && !run.appliedFiles?.length &&
        !run.commandEvidence?.length && !run.candidateReview;
}

/** Unacknowledged delivery remains uncertain even when the Git tree is clean. */
export function verifiedNoEffectWorkSegment(run: AgentRun, session: WorkSession): boolean {
    return verifiedNoEffectWorkRun(run) && !session.messages.some(message =>
        (!run.startedAt || message.queuedAt >= run.startedAt) &&
        (message.status === 'delivering' || message.status === 'abandoned' && !!message.deliveryStartedAt)) &&
        session.candidateSnapshot?.runId !== run.id;
}

export interface WorkSessionMessage {
    id: string; text: string; queuedAt: string; status: WorkMessageStatus;
    deliveryStartedAt?: string; deliveredAt?: string; abandonedAt?: string;
}

export interface WorkSessionSegment {
    runId: string; taskId: string; grantId: string; grantRevision: number;
    basisHead: string; startedAt: string;
    /** Folder segments use a SHA-256 tree fingerprint; legacy segments are Git HEADs. */
    sourceKind?: 'git' | 'folder';
    /** Required for new segments. Absence on saved segments is preserved as legacy evidence. */
    executionMode?: ExecutionMode;
    executionStrategy?: WorkExecutionStrategy;
    researchPlanLimitMinutes?: number | null;
    stepProgress?: WorkStepProgress;
    guided?: GuidedPhaseState;
    /** Present for new segments; older saved segments retain their original run/task evidence. */
    connectionId?: string; modelId?: string; toolSelectionHash?: string; sandboxHash?: string;
    permissions?: ExecutionGrant['permissions'];
    prompt?: string;
}
/** Run-local identities. A phase cannot advance from model text alone. */
export interface GuidedPhaseState {
    phase: 'research-planning' | 'implementation' | 'verification' | 'research' | 'planning';
    phaseIndex: number; planRevision: number; planId?: string;
    stepIndex?: number; stepId?: string; contextIndex: number;
    status: 'active' | 'blocked' | 'settled';
}

export interface WorkStepProgress {
    activeIndex: number;
    steps: { id: string; title: string; text: string; sourceHash: string;
        cardHash?: string; cardSources?: string[]; reportedAt?: string }[];
}
export interface WorkCandidateSnapshot {
    id: string; runId: string; sequence: number; at: string; fingerprint: string; deltaHash: string;
}

export interface WorkLockPolicy {
    project: string; revision: number; explicit: string[]; protectedInputsHash: string;
}

/** A Work session is the durable conversation owner; an AgentRun remains immutable execution evidence. */
export interface WorkSession {
    version: 1; id: string; taskId: string; runId: string; createdAt: string;
    grantId: string; grantRevision: number; connectionId: string; modelId: string;
    toolSelectionHash: string; sandboxHash: string;
    permissionCeiling: ExecutionGrant['permissions'];
    status: WorkSessionStatus; revision: number; messages: WorkSessionMessage[];
    segments: WorkSessionSegment[]; candidateSnapshot?: WorkCandidateSnapshot;
    /** Frozen at the first Start Work; absent only on historical sessions. */
    lockPolicy?: WorkLockPolicy;
}

const statusTransitions: Readonly<Record<WorkSessionStatus, readonly WorkSessionStatus[]>> = {
    running: ['awaiting-input', 'finishing', 'stopped', 'recovery-required'],
    'awaiting-input': ['running', 'finishing', 'stopped', 'recovery-required'],
    finishing: ['completed', 'stopped', 'recovery-required'],
    completed: ['running'], stopped: ['running'], 'recovery-required': ['running', 'stopped']
};
export function canTransitionWorkSession(from: WorkSessionStatus, to: WorkSessionStatus): boolean {
    return from === to || statusTransitions[from].includes(to);
}

const hash = (value: unknown): string => {
    if (typeof value !== 'string' || !/^[a-f0-9]{64}$/u.test(value))
        throw new Error('Invalid Work session binding hash');
    return value;
};

export function parseGuidedPhaseState(value: unknown): GuidedPhaseState {
    const x = record(value, ['phase', 'phaseIndex', 'planRevision', 'planId', 'stepIndex',
        'stepId', 'contextIndex', 'status']);
    const phase = select(x.phase, ['research-planning', 'implementation', 'verification',
        'research', 'planning'] as const);
    const phaseIndex = integer(x.phaseIndex, 3);
    const phases = phase === 'research' || phase === 'planning' ||
        phase === 'implementation' && phaseIndex === 2 ||
        phase === 'verification' && phaseIndex === 3 ?
        ['research', 'planning', 'implementation', 'verification'] :
        ['research-planning', 'implementation', 'verification'];
    if (phaseIndex !== phases.indexOf(phase))
        throw new Error('Guided phase identity changed');
    const planRevision = integer(x.planRevision, 128);
    const stepIndex = x.stepIndex === undefined ? undefined : integer(x.stepIndex, 15);
    const implementationIndex = phases.length === 4 ? 2 : 1;
    if (phaseIndex < implementationIndex && (x.planId !== undefined || stepIndex !== undefined || x.stepId !== undefined) ||
        phaseIndex >= implementationIndex && (!planRevision || x.planId === undefined) ||
        (stepIndex === undefined) !== (x.stepId === undefined))
        throw new Error('Invalid Guided phase identity');
    return freeze({ phase, phaseIndex, planRevision,
        ...(x.planId === undefined ? {} : { planId: id(x.planId) }),
        ...(stepIndex === undefined ? {} : { stepIndex, stepId: id(x.stepId) }),
        contextIndex: integer(x.contextIndex, 128),
        status: select(x.status, ['active', 'blocked', 'settled'] as const) });
}

export function canTransitionGuidedPhase(before: GuidedPhaseState, after: GuidedPhaseState): boolean {
    if (before.phaseIndex > 2 || after.phaseIndex > 2 ||
        before.phase === 'implementation' && before.phaseIndex !== 1 ||
        after.phase === 'implementation' && after.phaseIndex !== 1) return false;
    if (after.phaseIndex < before.phaseIndex || after.phaseIndex > before.phaseIndex + 1 ||
        after.contextIndex < before.contextIndex || after.planRevision < before.planRevision ||
        before.planId && after.planId !== before.planId ||
        before.stepIndex !== undefined && after.stepIndex !== undefined &&
            (after.stepIndex < before.stepIndex || after.stepIndex > before.stepIndex + 1)) return false;
    if (after.phaseIndex > before.phaseIndex && before.status !== 'settled') return false;
    if (before.phase === 'research' || before.phase === 'planning' ||
        after.phase === 'research' || after.phase === 'planning') return false;
    if (after.phaseIndex >= 1 && (!after.planId || !after.planRevision)) return false;
    return true;
}

export function parseWorkSession(value: unknown): WorkSession {
    const x = record(value, ['version', 'id', 'taskId', 'runId', 'createdAt', 'grantId',
        'grantRevision', 'connectionId', 'modelId', 'toolSelectionHash', 'sandboxHash',
        'permissionCeiling', 'status', 'revision', 'messages', 'segments', 'candidateSnapshot', 'lockPolicy']);
    if (x.version !== 1 || !Array.isArray(x.messages) || x.messages.length > 128 ||
        !Array.isArray(x.segments) || !x.segments.length || x.segments.length > 32)
        throw new Error('Invalid Work session');
    const segments = x.segments.map(raw => {
        const s = record(raw, ['runId', 'taskId', 'grantId', 'grantRevision', 'basisHead', 'startedAt',
            'connectionId', 'modelId', 'toolSelectionHash', 'sandboxHash', 'permissions', 'prompt', 'executionMode', 'executionStrategy', 'researchPlanLimitMinutes', 'stepProgress', 'guided', 'sourceKind']);
        if (typeof s.basisHead !== 'string' || (s.sourceKind === 'folder' ?
            !/^[a-f0-9]{64}$/u.test(s.basisHead) : !/^[a-f0-9]{40}$/u.test(s.basisHead)))
            throw new Error('Invalid Work segment basis');
        if (s.guided !== undefined && s.executionStrategy !== 'guided' ||
            s.executionStrategy === 'guided' && s.guided === undefined)
            throw new Error('Guided phase state and strategy mismatch');
        if (s.researchPlanLimitMinutes !== undefined &&
            (s.executionStrategy !== 'guided' || s.researchPlanLimitMinutes !== null &&
                (!Number.isSafeInteger(s.researchPlanLimitMinutes) || (s.researchPlanLimitMinutes as number) < 1 ||
                    (s.researchPlanLimitMinutes as number) > 35791)))
            throw new Error('Invalid Guided Work time limit');
        const permissions = s.permissions === undefined ? undefined : record(s.permissions, EFFECT_KINDS);
        if (permissions && EFFECT_KINDS.some(kind => typeof permissions[kind] !== 'boolean' ||
            permissions[kind] && !WORK_PERMISSION_MAXIMUM[kind]))
            throw new Error('Invalid Work segment permissions');
        let stepProgress: WorkStepProgress | undefined;
        if (s.stepProgress !== undefined) {
            const progress = record(s.stepProgress, ['activeIndex', 'steps']);
            const steps = array(progress.steps, 16, rawStep => {
                const step = record(rawStep, ['id', 'title', 'text', 'sourceHash', 'cardHash', 'cardSources', 'reportedAt']);
                return { id: id(step.id), title: bounded(step.title, 160), text: bounded(step.text, 22000),
                    sourceHash: hash(step.sourceHash),
                    ...(step.cardHash === undefined ? {} : { cardHash: hash(step.cardHash) }),
                    ...(step.cardSources === undefined ? {} : { cardSources: array(step.cardSources, 32,
                        value => bounded(value, 600)) }),
                    ...(step.reportedAt === undefined ? {} : { reportedAt: timestamp(step.reportedAt) }) };
            });
            const activeIndex = integer(progress.activeIndex, steps.length);
            if (!steps.length || s.executionStrategy !== 'guided' ||
                steps.some((step, index) => Boolean(step.reportedAt) !== (index < activeIndex)) ||
                steps.some(step => Boolean(step.cardHash) !== Boolean(step.cardSources)) ||
                new Set(steps.map(step => step.id)).size !== steps.length)
                throw new Error('Invalid Work step progress');
            stepProgress = { activeIndex, steps };
        }
        return { runId: id(s.runId), taskId: id(s.taskId), grantId: id(s.grantId),
            grantRevision: integer(s.grantRevision), basisHead: s.basisHead, startedAt: timestamp(s.startedAt),
            ...(s.sourceKind === undefined ? {} : { sourceKind: select(s.sourceKind, ['git', 'folder'] as const) }),
            ...(s.executionMode === undefined ? {} : { executionMode: select(s.executionMode, ['direct', 'isolated'] as const) }),
            ...(s.executionStrategy === undefined ? {} : { executionStrategy: select(s.executionStrategy,
                ['standard', 'guided', 'reasoning-autocomplete'] as const) }),
            ...(s.researchPlanLimitMinutes === undefined ? {} : { researchPlanLimitMinutes: s.researchPlanLimitMinutes as number | null }),
            ...(stepProgress ? { stepProgress } : {}),
            ...(s.guided === undefined ? {} : { guided: parseGuidedPhaseState(s.guided) }),
            ...(s.connectionId === undefined ? {} : { connectionId: id(s.connectionId) }),
            ...(s.modelId === undefined ? {} : { modelId: bounded(s.modelId, 200, 'model') }),
            ...(s.toolSelectionHash === undefined ? {} : { toolSelectionHash: hash(s.toolSelectionHash) }),
            ...(s.sandboxHash === undefined ? {} : { sandboxHash: hash(s.sandboxHash) }),
            ...(permissions === undefined ? {} : { permissions: freeze(permissions as Record<EffectKind, boolean>) }),
            ...(s.prompt === undefined ? {} : { prompt: bounded(s.prompt, 20_000, 'Work segment prompt') }) };
    });
    if (new Set(segments.map(segment => segment.runId)).size !== segments.length ||
        segments[0].runId !== x.runId || segments[0].taskId !== x.taskId ||
        segments[0].grantId !== x.grantId || segments[0].grantRevision !== x.grantRevision ||
        segments.some((segment, index) => index > 0 && segment.startedAt < segments[index - 1].startedAt))
        throw new Error('Invalid Work segment order');
    let candidateSnapshot: WorkCandidateSnapshot | undefined;
    const rawPermissions = record(x.permissionCeiling, EFFECT_KINDS);
    const permissionCeiling = {} as Record<EffectKind, boolean>;
    for (const kind of EFFECT_KINDS) {
        if (typeof rawPermissions[kind] !== 'boolean') throw new Error('Invalid Work permission ceiling');
        permissionCeiling[kind] = rawPermissions[kind] as boolean;
    }
    if (x.candidateSnapshot !== undefined) {
        const snapshot = record(x.candidateSnapshot, ['id', 'runId', 'sequence', 'at', 'fingerprint', 'deltaHash']);
        const fingerprint = hash(snapshot.fingerprint);
        const deltaHash = hash(snapshot.deltaHash);
        const runId = id(snapshot.runId);
        if (!segments.some(segment => segment.runId === runId) || integer(snapshot.sequence) < 1)
            throw new Error('Invalid Work candidate snapshot');
        candidateSnapshot = { id: id(snapshot.id), runId, sequence: snapshot.sequence as number, at: timestamp(snapshot.at),
            fingerprint, deltaHash };
    }
    const messages = x.messages.map(raw => {
        const m = record(raw, ['id', 'text', 'queuedAt', 'status', 'deliveryStartedAt', 'deliveredAt', 'abandonedAt']);
        const status = select(m.status, ['queued', 'delivering', 'delivered', 'abandoned'] as const);
        const queuedAt = timestamp(m.queuedAt);
        const deliveryStartedAt = m.deliveryStartedAt === undefined ? undefined : timestamp(m.deliveryStartedAt);
        const deliveredAt = m.deliveredAt === undefined ? undefined : timestamp(m.deliveredAt);
        const abandonedAt = m.abandonedAt === undefined ? undefined : timestamp(m.abandonedAt);
        if ((status === 'queued' || status === 'abandoned' && !deliveryStartedAt) !== (deliveryStartedAt === undefined) ||
            (status === 'delivered') !== (deliveredAt !== undefined) ||
            (status === 'abandoned') !== (abandonedAt !== undefined) ||
            deliveryStartedAt && deliveryStartedAt < queuedAt ||
            deliveredAt && deliveredAt < deliveryStartedAt! ||
            abandonedAt && (abandonedAt < queuedAt || deliveryStartedAt && abandonedAt < deliveryStartedAt))
            throw new Error('Invalid Work message delivery evidence');
        return { id: id(m.id), text: bounded(m.text, 16_000, 'Work message'), queuedAt,
            status, ...(deliveryStartedAt ? { deliveryStartedAt } : {}),
            ...(deliveredAt ? { deliveredAt } : {}), ...(abandonedAt ? { abandonedAt } : {}) };
    });
    if (new Set(messages.map(message => message.id)).size !== messages.length ||
        messages.some((message, index) => index > 0 && message.queuedAt < messages[index - 1].queuedAt) ||
        messages.some((message, index) => message.status !== 'queued' &&
            messages.slice(0, index).some(previous => previous.status === 'queued')) ||
        messages.filter(message => message.status === 'delivering').length > 1)
        throw new Error('Invalid Work message order');
    let lockPolicy: WorkLockPolicy | undefined;
    if (x.lockPolicy !== undefined) {
        const policy = record(x.lockPolicy, ['project', 'revision', 'explicit', 'protectedInputsHash']);
        if (!Array.isArray(policy.explicit) || policy.explicit.length > 4096 ||
            policy.explicit.some(path => typeof path !== 'string' || !path || path.includes('\\') ||
                path.split('/').some(part => !part || part === '.' || part === '..')) ||
            new Set(policy.explicit).size !== policy.explicit.length)
            throw new Error('Invalid Work lock policy');
        lockPolicy = { project: hash(policy.project), revision: integer(policy.revision),
            explicit: [...policy.explicit] as string[], protectedInputsHash: hash(policy.protectedInputsHash) };
    }
    return freeze({ version: 1 as const, id: id(x.id), taskId: id(x.taskId), runId: id(x.runId),
        createdAt: timestamp(x.createdAt), grantId: id(x.grantId),
        grantRevision: integer(x.grantRevision), connectionId: id(x.connectionId),
        modelId: bounded(x.modelId, 200, 'model'), toolSelectionHash: hash(x.toolSelectionHash),
        sandboxHash: hash(x.sandboxHash), permissionCeiling: freeze(permissionCeiling),
        status: select(x.status, ['running', 'awaiting-input',
            'finishing', 'completed', 'stopped', 'recovery-required'] as const),
        revision: integer(x.revision), messages, segments,
        ...(candidateSnapshot ? { candidateSnapshot } : {}), ...(lockPolicy ? { lockPolicy } : {}) });
}
