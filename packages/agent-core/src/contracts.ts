/** Portable, provider-neutral Phase 8B execution records. All persisted input goes through parsers. */
import { parseWorkMCPObservationReceipt } from './authority';
import type { WorkMCPObservationReceipt } from './authority';
import { parseWorkToolSelection, type WorkToolSelection } from './work-tool-selection';
export const AGENT_SCHEMA_VERSION = 1 as const;
export type AgentOrigin =
    | { kind: 'direct' }
    | { kind: 'phase-stack'; promptId: string }
    | { kind: 'work-item'; projectId: string; planningMapId: string; workItemId: string;
        mapRevision: number; basis: WorkItemBasis; scope: WorkItemScope }
    | { kind: 'future-session'; sessionId: string };
export interface WorkItemBasis {
    architectureRevision: number; architectureFingerprint: string;
    physicalInputFingerprint: string; physicalGeneration: number;
}
export interface WorkItemScope {
    assignment: 'AI' | 'SHARED'; workingSet: string[];
    delegablePaths: string[]; humanReservedPaths: string[];
}
export type AgentModelPolicy =
    | { kind: 'follow-coding-agent' }
    | { kind: 'exact'; connectionId: string; modelId: string };
export type ReasoningEffort = 'off' | 'low' | 'medium' | 'high' | 'xhigh';
export interface ExecutionControls { reasoningEffort?: ReasoningEffort }
export interface ValidationTarget { kind: 'test' | 'build' | 'typecheck'; label: string; command?: string }
export interface CompletionPolicy { validation: ValidationTarget[]; requireValidationPass: boolean }
export type ExecutionMode = 'isolated' | 'direct';
export type WorkExecutionStrategy = 'standard' | 'guided' | 'reasoning-autocomplete';
export function parseWorkLintCommand(value: unknown): string[] {
    if (typeof value !== 'string' || !value || value.length > 160 || value.trim() !== value)
        throw new Error('Lint command must be 1–160 characters');
    const words = value.split(/ +/u);
    if (words.length < 2 || words.length > 16 || words.filter(word => word === '{file}').length !== 1 ||
        words.some(word => word !== '{file}' && !/^[A-Za-z0-9_./:=,+-]+$/u.test(word)) ||
        words.some(word => word !== '{file}' && word.includes('{')) ||
        words[0] === '{file}' || words[0].startsWith('-') ||
        ['sh', 'bash', 'dash', 'zsh', 'fish'].includes(words[0].split('/').at(-1)!) ||
        words.some(word => word.split('/').includes('..')) ||
        words[0].includes('/') && !words[0].startsWith('./') && !words[0].startsWith('/usr/bin/'))
        throw new Error('Lint command needs one literal {file} argument and safe command arguments');
    return words;
}
export interface AgentTask {
    version: typeof AGENT_SCHEMA_VERSION; id: string; createdAt: string;
    objective: string; instructions: string; projectRoot: '.';
    projectId?: string; modelPolicy: AgentModelPolicy; controls: ExecutionControls;
    authority: { profile: 'phase-8b-project' }; completion: CompletionPolicy;
    /** Frozen with the task. Missing historical fields are isolated. */
    executionMode?: ExecutionMode;
    /** Local Pi only. Missing historical fields use Standard Agent. */
    executionStrategy?: WorkExecutionStrategy;
    autocompleteModel?: { connectionId: string; modelId: string };
    /** Guided Research & Planning only; null means no wall-clock limit. */
    researchPlanLimitMinutes?: number | null;
    /** Exact Start Work per-file lint command; {file} is one literal argument. */
    lintCommand?: string;
    origin: AgentOrigin; planningMapId?: string; reviewPolicy?: { kind: 'required' };
    /** A new, separately reviewed direct task; no grant or candidate is inherited. */
    forkedFromRunId?: string;
    phaseStack?: { stackFingerprint: string; recommendedModel: 'gpt-6-sol';
        versionPolicy: { kind: 'target' | 'unchanged'; version: string } };
}
export type AgentRunStatus = 'pending' | 'running' | 'blocked' | 'cancelling' |
    'cancelled' | 'failed' | 'completed' | 'interrupted';
export interface ExecutionProvenance {
    version: typeof AGENT_SCHEMA_VERSION; connectionId: string; modelId: string;
    providerId: string; runtimeKind: 'local' | 'hosted'; adapterId: string; policyRevision?: number;
}
export interface ValidationResult {
    version: typeof AGENT_SCHEMA_VERSION; kind: ValidationTarget['kind']; label: string;
    status: 'passed' | 'failed' | 'skipped' | 'cancelled' | 'not-started'; durationMs?: number; summary?: string;
    owner?: 'dope'; command?: string; candidateFingerprint?: string; workspaceId?: string;
    exitCode?: number; stdout?: string; stderr?: string; stdoutTruncated?: boolean;
    stderrTruncated?: boolean; reason?: string;
}
export interface ChangeSummary {
    version: typeof AGENT_SCHEMA_VERSION; filesChanged: number; insertions: number;
    deletions: number; summary: string; truncated: boolean;
}
export interface FolderBasis {
    kind: 'folder'; fingerprint: string; rootDevice: number; rootInode: number; gitControl: boolean;
    directories: Record<string, { device: number; inode: number; mode: number }>;
    files: Record<string, { hash: string; size: number; mode: number;
        device: number; inode: number; mtimeMs: number; ctimeMs: number }>;
}
/** Legacy Git runs have no folder field. A folder basis never claims a Git HEAD. */
export interface GitBasis { head: string | null; clean: boolean; metadataChanged?: boolean; folder?: FolderBasis }
export const sourceBasisId = (basis: GitBasis): string | null => basis.folder?.fingerprint ?? basis.head;
export interface GitFinal {
    head: string | null; clean: boolean; headChanged: boolean; metadataChanged: boolean;
    statuses: { code: string; path: string; previousPath?: string }[]; truncated: boolean;
}
export interface CommandEvidence {
    version: typeof AGENT_SCHEMA_VERSION; commandSummary: string; durationMs: number;
    exitCode: number; result: 'passed' | 'failed'; matchedTargets: string[];
}
export interface CandidateEffect { kind: 'create' | 'modify' | 'delete' | 'rename'; path: string;
    previousPath?: string; before?: string; after?: string }
export interface CandidateDelta { version: typeof AGENT_SCHEMA_VERSION; effects: CandidateEffect[] }
export interface CandidateReview {
    state: 'ready'; revision: number; candidateFingerprint: string; diff: string; diffTruncated: boolean;
    changedPaths: string[]; validation: ValidationResult[];
}
export interface CandidateReviewDecision {
    kind: 'accept' | 'reject'; revision: number; at: string; candidateFingerprint: string;
}
export interface AuthorityDecision { allowed: boolean; blocked: { kind: CandidateEffect['kind']; path: string }[] }
export interface DirtyPath { path: string; code: string; hash: string | null; size: number; mode: number | null }
export interface AcceptedDirtyBasis { head: string; paths: DirtyPath[] }
export interface AgentRun {
    version: typeof AGENT_SCHEMA_VERSION; id: string; taskId: string; status: AgentRunStatus;
    grantId: string; grantRevision: number; requestedPolicy: AgentModelPolicy;
    /** Frozen with the run. Missing historical fields are isolated. */
    executionMode?: ExecutionMode;
    executionStrategy?: WorkExecutionStrategy;
    researchPlanLimitMinutes?: number | null;
    toolSelection?: WorkToolSelection;
    projectRoot: '.'; projectId?: string; createdAt: string; startedAt?: string; endedAt?: string;
    executionWorkspace?: { id: string; basisHead: string };
    directJournal?: { id: string; path: string };
    directApplied?: { path: string; operation: 'create' | 'modify'; before: string | null;
        after: string; result: 'applied' | 'uncertain' }[];
    directReverts?: { path: string; at: string; result: 'reverted' | 'conflict'; reason?: string }[];
    provenance?: ExecutionProvenance; basis?: GitBasis; acceptedDirty?: AcceptedDirtyBasis;
    finalGit?: GitFinal; changedFiles: string[];
    commandEvidence?: CommandEvidence[];
    validationResults: ValidationResult[]; changeSummary?: ChangeSummary;
    validationBasis?: 'execution-workspace' | 'direct-applied-snapshot'; candidateDelta?: CandidateDelta;
    candidateFingerprint?: string;
    /** Checked owner projection captured at Start. It conveys no authority of its own. */
    taskContract?: TaskContractSnapshot;
    /** Broker-observed document ranges, not claims that their requirements were followed. */
    documentReads?: WorkDocumentRead[];
    /** Factual broker outcome only; never a Criterion or Gate award. */
    mcpObservations?: WorkMCPObservationReceipt[];
    contextCompactions?: { result: 'succeeded' | 'failed'; reason: 'threshold' | 'overflow' | 'manual' }[];
    contextUtilization?: WorkContextUtilization[];
    resumedFrom?: { runId: string; candidateFingerprint: string };
    candidateReview?: CandidateReview;
    reviewDecision?: CandidateReviewDecision;
    authorityDecision?: AuthorityDecision; appliedFiles?: string[];
    recovery?: { adapterId: string; handle: string }; outcome?: { code: 'authority-denied' | 'provider-error' |
        'validation-failed' | 'capacity-exhausted' | 'cancelled' | 'interrupted' | 'other'; summary: string };
    capacityRetries?: number;
}
export interface WorkContextUtilization {
    contextId: string; phase?: 'research-planning' | 'implementation' | 'verification'; stepIndex?: number;
    contextWindow?: number; reservedOutputTokens?: number; effectiveInputLimit?: number;
    observedRequests: number; reportedRequests: number; unavailableRequests: number;
    lastRequestIndex: number; lastAt?: string; currentInputTokens?: number; currentMeasurement: 'pending' | 'provider-reported' | 'unavailable';
    highestInputTokens?: number; peakUtilization?: number; peakFullUtilization?: number;
    peakInputTokens?: number; peakRequestIndex?: number; peakAt?: string;
    peakEffectiveInputLimit?: number; peakContextWindow?: number; minimumHeadroom?: number;
    observedCompactions: number;
    compactions: { at: string; result: 'succeeded' | 'failed'; reason: 'threshold' | 'overflow' | 'manual';
        beforeEstimate?: number; afterEstimate?: number }[];
}
export interface WorkDocumentRead {
    path: string; section?: string; question: string; sourceHash: string;
    /** Digest of the file bytes, independent of the isolated candidate identity. */
    contentHash?: string;
    offset: number; endOffset: number; fileBytes: number;
}
export interface TaskContractSnapshot {
    taskId: string; taskHash: string; objective: string; instructionsHash: string;
    acceptance: string[] | 'unknown'; validation: ValidationTarget[];
    planning: { projectId: string; mapId: string; mapRevision: number; workItemId: string;
        workItemHash: string } | 'unknown';
    roadmap: { projectId: string; phaseId: string; approvalId: string; sourceRevision: number;
        sourceHash: string; links: { gateId: string; criterionId: string; expectedResult: string }[] } | 'unknown';
    grant: { id: string; revision: number; acceptedAt: string; permissionsHash: string }; sourceHead: string;
    sourceKind?: 'git' | 'folder';
}
export interface AgentRunEvent {
    version: typeof AGENT_SCHEMA_VERSION; runId: string; sequence: number; at: string;
    kind: 'status' | 'file' | 'process' | 'validation' | 'authority' | 'message';
    summary: string; path?: string; status?: AgentRunStatus;
}

export function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
    if (value === null || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).some(key => !keys.includes(key))) throw new Error('Invalid agent record fields');
    return value as Record<string, unknown>;
}
export function select<T extends string>(value: unknown, values: readonly T[]): T {
    if (typeof value !== 'string' || !values.includes(value as T)) throw new Error('Invalid agent enum');
    return value as T;
}
export function bounded(value: unknown, max: number, name = 'text'): string {
    if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value))
        throw new Error(`Invalid agent ${name}`);
    return value;
}
export function id(value: unknown): string {
    const result = bounded(value, 120, 'identity');
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(result) || result === '.' || result === '..')
        throw new Error('Invalid agent identity');
    return result;
}
export function modelKey(value: unknown): string {
    const result = bounded(value, 200, 'model key');
    if (!/^[A-Za-z0-9][A-Za-z0-9._:/+@-]*$/u.test(result) || result.includes('://'))
        throw new Error('Invalid model key');
    return result;
}
export function integer(value: unknown, max = Number.MAX_SAFE_INTEGER): number {
    if (!Number.isSafeInteger(value) || (value as number) < 0 || (value as number) > max)
        throw new Error('Invalid agent integer');
    return value as number;
}
export function bool(value: unknown): boolean {
    if (typeof value !== 'boolean') throw new Error('Invalid agent boolean');
    return value;
}
export function timestamp(value: unknown): string {
    const result = bounded(value, 35, 'timestamp');
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/u.test(result) ||
        Number.isNaN(Date.parse(result))) throw new Error('Invalid agent timestamp');
    return result;
}
export function projectPath(value: unknown, root = false): string {
    if (root && value === '.') return '.';
    const path = bounded(value, 1024, 'project path');
    if (path === '.' || path.startsWith('/') || path.includes('\\') || path.includes(':') ||
        path.split('/').some(segment => !segment || segment === '.' || segment === '..') ||
        path.startsWith('~') || path.split('/').some(segment => segment.toLowerCase() === '.git'))
        throw new Error('Invalid project path');
    return path;
}
export function array<T>(value: unknown, limit: number, parse: (item: unknown) => T): T[] {
    if (!Array.isArray(value) || value.length > limit) throw new Error('Invalid agent array');
    return value.map(parse);
}
export function freeze<T>(value: T): T {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        for (const nested of Object.values(value)) freeze(nested);
        Object.freeze(value);
    }
    return value;
}
function version(value: unknown): typeof AGENT_SCHEMA_VERSION {
    if (value !== AGENT_SCHEMA_VERSION) throw new Error('Invalid agent schema version');
    return AGENT_SCHEMA_VERSION;
}
export function parseAgentModelPolicy(value: unknown): AgentModelPolicy {
    const kind = record(value, ['kind', 'connectionId', 'modelId']).kind;
    if (kind === 'follow-coding-agent') {
        record(value, ['kind']); return { kind };
    }
    if (kind === 'exact') {
        const item = record(value, ['kind', 'connectionId', 'modelId']);
        return { kind, connectionId: id(item.connectionId), modelId: modelKey(item.modelId) };
    }
    throw new Error('Invalid agent model policy');
}
export function parseAgentTask(value: unknown): AgentTask {
    const x = record(value, ['version', 'id', 'createdAt', 'objective', 'instructions', 'projectRoot',
        'projectId', 'modelPolicy', 'controls', 'authority', 'completion', 'origin', 'planningMapId',
        'phaseStack', 'reviewPolicy', 'forkedFromRunId', 'executionMode', 'executionStrategy', 'autocompleteModel', 'researchPlanLimitMinutes', 'lintCommand']);
    const controls = record(x.controls, ['reasoningEffort']);
    const authority = record(x.authority, ['profile']);
    const completion = record(x.completion, ['validation', 'requireValidationPass']);
    const origin = record(x.origin, ['kind', 'promptId', 'projectId', 'planningMapId', 'workItemId',
        'mapRevision', 'basis', 'scope', 'sessionId']);
    const kind = select(origin.kind, ['direct', 'phase-stack', 'work-item', 'future-session'] as const);
    const originKeys = { direct: ['kind'], 'phase-stack': ['kind', 'promptId'],
        'work-item': ['kind', 'projectId', 'planningMapId', 'workItemId', 'mapRevision', 'basis', 'scope'],
        'future-session': ['kind', 'sessionId'] } as const;
    record(x.origin, originKeys[kind]);
    const parsedOrigin: AgentOrigin = kind === 'direct' ? { kind } : kind === 'phase-stack' ?
        { kind, promptId: id(origin.promptId) } : kind === 'work-item' ?
            parseWorkItemOrigin(origin) : { kind, sessionId: id(origin.sessionId) };
    if (x.forkedFromRunId !== undefined && kind !== 'direct')
        throw new Error('Only a new direct Work task may fork a run');
    if (kind === 'work-item' && x.reviewPolicy === undefined ||
        x.reviewPolicy !== undefined && !['direct', 'work-item', 'phase-stack'].includes(kind))
        throw new Error('Review policy requires a direct, WorkItem or phase-stack task');
    const reviewPolicy = x.reviewPolicy === undefined ? undefined : record(x.reviewPolicy, ['kind']);
    if (reviewPolicy && reviewPolicy.kind !== 'required') throw new Error('Invalid review policy');
    if (parsedOrigin.kind === 'work-item' && (x.projectId !== parsedOrigin.projectId ||
        x.planningMapId !== parsedOrigin.planningMapId))
        throw new Error('WorkItem origin identity mismatch');
    if (kind === 'phase-stack' !== (x.phaseStack !== undefined)) throw new Error('Phase-stack snapshot required only for phase-stack tasks');
    const phaseStack = x.phaseStack === undefined ? undefined : record(x.phaseStack,
        ['stackFingerprint', 'recommendedModel', 'versionPolicy']);
    const versionPolicy = phaseStack ? record(phaseStack.versionPolicy, ['kind', 'version']) : undefined;
    if (phaseStack && (typeof phaseStack.stackFingerprint !== 'string' || !/^[a-f0-9]{64}$/u.test(phaseStack.stackFingerprint) ||
        phaseStack.recommendedModel !== 'gpt-6-sol' ||
        !/^\d+\.\d+\.\d+$/u.test(String(versionPolicy?.version)))) throw new Error('Invalid phase-stack snapshot');
    const validation = array(completion.validation, 12, item => {
        const target = record(item, ['kind', 'label', 'command']);
        return { kind: select(target.kind, ['test', 'build', 'typecheck'] as const), label: bounded(target.label, 160),
            ...(target.command === undefined ? {} : { command: bounded(target.command, 160) }) };
    });
    if (authority.profile !== 'phase-8b-project') throw new Error('Invalid authority profile');
    if (projectPath(x.projectRoot, true) !== '.') throw new Error('Invalid project root');
    if (x.researchPlanLimitMinutes !== undefined &&
        (x.executionStrategy !== 'guided' || x.researchPlanLimitMinutes !== null &&
            (!Number.isSafeInteger(x.researchPlanLimitMinutes) || (x.researchPlanLimitMinutes as number) < 1 ||
                (x.researchPlanLimitMinutes as number) > 35791)))
        throw new Error('Invalid Guided Research & Planning time limit');
    if (x.lintCommand !== undefined) parseWorkLintCommand(x.lintCommand);
    if ((x.executionStrategy === 'reasoning-autocomplete') !== (x.autocompleteModel !== undefined))
        throw new Error('Reasoning + Autocomplete requires one exact autocomplete model');
    const autocompleteModel = x.autocompleteModel === undefined ? undefined : record(x.autocompleteModel, ['connectionId', 'modelId']);
    return freeze({ version: version(x.version), id: id(x.id), createdAt: timestamp(x.createdAt),
        objective: bounded(x.objective, 1000), instructions: bounded(x.instructions, 20000), projectRoot: '.',
        ...(x.projectId === undefined ? {} : { projectId: id(x.projectId) }),
        modelPolicy: parseAgentModelPolicy(x.modelPolicy),
        controls: { ...(controls.reasoningEffort === undefined ? {} :
            { reasoningEffort: select(controls.reasoningEffort, ['off', 'low', 'medium', 'high', 'xhigh'] as const) }) },
        authority: { profile: 'phase-8b-project' },
        ...(x.executionMode === undefined ? {} : { executionMode: select(x.executionMode, ['isolated', 'direct'] as const) }),
        ...(x.executionStrategy === undefined ? {} : { executionStrategy: select(x.executionStrategy,
            ['standard', 'guided', 'reasoning-autocomplete'] as const) }),
        ...(autocompleteModel === undefined ? {} : { autocompleteModel: {
            connectionId: id(autocompleteModel.connectionId), modelId: modelKey(autocompleteModel.modelId) } }),
        ...(x.researchPlanLimitMinutes === undefined ? {} : { researchPlanLimitMinutes: x.researchPlanLimitMinutes as number | null }),
        ...(x.lintCommand === undefined ? {} : { lintCommand: x.lintCommand as string }),
        completion: { validation, requireValidationPass: bool(completion.requireValidationPass) },
        origin: parsedOrigin, ...(x.planningMapId === undefined ? {} : { planningMapId: id(x.planningMapId) }),
        ...(reviewPolicy ? { reviewPolicy: { kind: 'required' as const } } : {}),
        ...(x.forkedFromRunId === undefined ? {} : { forkedFromRunId: id(x.forkedFromRunId) }),
        ...(phaseStack && versionPolicy ? { phaseStack: { stackFingerprint: phaseStack.stackFingerprint as string,
            recommendedModel: 'gpt-6-sol', versionPolicy: {
                kind: select(versionPolicy.kind, ['target', 'unchanged'] as const), version: versionPolicy.version as string } } } : {}) });
}
function parseWorkItemOrigin(origin: Record<string, unknown>): Extract<AgentOrigin, { kind: 'work-item' }> {
    const basis = record(origin.basis, ['architectureRevision', 'architectureFingerprint',
        'physicalInputFingerprint', 'physicalGeneration']);
    const scope = record(origin.scope, ['assignment', 'workingSet', 'delegablePaths', 'humanReservedPaths']);
    const paths = (value: unknown): string[] => {
        const result = array(value, 100, item => projectPath(item));
        if (new Set(result).size !== result.length) throw new Error('Duplicate WorkItem scope path');
        return result;
    };
    const workingSet = paths(scope.workingSet);
    const delegablePaths = paths(scope.delegablePaths);
    const humanReservedPaths = paths(scope.humanReservedPaths);
    const assignment = select(scope.assignment, ['AI', 'SHARED'] as const);
    const contains = (parent: string, child: string): boolean => child === parent || child.startsWith(`${parent}/`);
    if (!workingSet.length || !delegablePaths.length ||
        (assignment === 'AI' && humanReservedPaths.length > 0) ||
        (assignment === 'SHARED' && humanReservedPaths.length === 0) ||
        [...delegablePaths, ...humanReservedPaths].some(path => !workingSet.some(root => contains(root, path))) ||
        delegablePaths.some(delegated => humanReservedPaths.some(reserved =>
            contains(delegated, reserved) || contains(reserved, delegated))))
        throw new Error('Invalid WorkItem delegation scope');
    return { kind: 'work-item', projectId: id(origin.projectId), planningMapId: id(origin.planningMapId),
        workItemId: id(origin.workItemId), mapRevision: integer(origin.mapRevision),
        basis: { architectureRevision: integer(basis.architectureRevision),
            architectureFingerprint: bounded(basis.architectureFingerprint, 128),
            physicalInputFingerprint: bounded(basis.physicalInputFingerprint, 128),
            physicalGeneration: integer(basis.physicalGeneration) },
        scope: { assignment, workingSet, delegablePaths, humanReservedPaths } };
}
export function parseExecutionProvenance(value: unknown): ExecutionProvenance {
    const x = record(value, ['version', 'connectionId', 'modelId', 'providerId', 'runtimeKind', 'adapterId', 'policyRevision']);
    return freeze({ version: version(x.version), connectionId: id(x.connectionId), modelId: modelKey(x.modelId),
        providerId: id(x.providerId), runtimeKind: select(x.runtimeKind, ['local', 'hosted'] as const), adapterId: id(x.adapterId),
        ...(x.policyRevision === undefined ? {} : { policyRevision: integer(x.policyRevision) }) });
}
export function parseValidationResult(value: unknown): ValidationResult {
    const x = record(value, ['version', 'kind', 'label', 'status', 'durationMs', 'summary', 'owner',
        'command', 'candidateFingerprint', 'workspaceId', 'exitCode', 'stdout', 'stderr',
        'stdoutTruncated', 'stderrTruncated', 'reason']);
    if (x.owner === 'dope' &&
        (x.command === undefined || x.status === 'skipped' ||
        (['passed', 'failed'].includes(String(x.status)) &&
            (x.candidateFingerprint === undefined || x.workspaceId === undefined ||
                x.durationMs === undefined || x.exitCode === undefined || x.stdout === undefined ||
                x.stderr === undefined || x.stdoutTruncated === undefined || x.stderrTruncated === undefined)) ||
        (['cancelled', 'not-started'].includes(String(x.status)) && x.reason === undefined)))
        throw new Error('Incomplete Dope-owned validation result');
    return freeze({ version: version(x.version), kind: select(x.kind, ['test', 'build', 'typecheck'] as const),
        label: bounded(x.label, 160), status: select(x.status, ['passed', 'failed', 'skipped', 'cancelled', 'not-started'] as const),
        ...(x.durationMs === undefined ? {} : { durationMs: integer(x.durationMs, 86_400_000) }),
        ...(x.summary === undefined ? {} : { summary: bounded(x.summary, 1000) }),
        ...(x.owner === undefined ? {} : { owner: select(x.owner, ['dope'] as const) }),
        ...(x.command === undefined ? {} : { command: bounded(x.command, 1000) }),
        ...(x.candidateFingerprint === undefined ? {} : { candidateFingerprint: hash(x.candidateFingerprint) }),
        ...(x.workspaceId === undefined ? {} : { workspaceId: id(x.workspaceId) }),
        ...(x.exitCode === undefined ? {} : { exitCode: integer(x.exitCode, 255) }),
        ...(x.stdout === undefined ? {} : { stdout: output(x.stdout) }),
        ...(x.stderr === undefined ? {} : { stderr: output(x.stderr) }),
        ...(x.stdoutTruncated === undefined ? {} : { stdoutTruncated: bool(x.stdoutTruncated) }),
        ...(x.stderrTruncated === undefined ? {} : { stderrTruncated: bool(x.stderrTruncated) }),
        ...(x.reason === undefined ? {} : { reason: bounded(x.reason, 500) }) });
}
function output(value: unknown): string {
    if (typeof value !== 'string' || value.length > 8192 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value))
        throw new Error('Invalid validation output');
    return value;
}
export function parseChangeSummary(value: unknown): ChangeSummary {
    const x = record(value, ['version', 'filesChanged', 'insertions', 'deletions', 'summary', 'truncated']);
    return freeze({ version: version(x.version), filesChanged: integer(x.filesChanged, 100_000),
        insertions: integer(x.insertions, 10_000_000), deletions: integer(x.deletions, 10_000_000),
        summary: bounded(x.summary, 2000), truncated: bool(x.truncated) });
}
export function parseGitFinal(value: unknown): GitFinal {
    const x = record(value, ['head', 'clean', 'headChanged', 'metadataChanged', 'statuses', 'truncated']);
    return freeze({ head: x.head === null ? null : id(x.head), clean: bool(x.clean),
        headChanged: bool(x.headChanged), metadataChanged: bool(x.metadataChanged),
        statuses: array(x.statuses, 500, item => {
            const entry = record(item, ['code', 'path', 'previousPath']);
            return { code: bounded(entry.code, 2), path: projectPath(entry.path),
                ...(entry.previousPath === undefined ? {} : { previousPath: projectPath(entry.previousPath) }) };
        }), truncated: bool(x.truncated) });
}
export function parseCommandEvidence(value: unknown): CommandEvidence {
    const x = record(value, ['version', 'commandSummary', 'durationMs', 'exitCode', 'result', 'matchedTargets']);
    if (typeof x.exitCode !== 'number' || !Number.isSafeInteger(x.exitCode) || x.exitCode < -1 || x.exitCode > 255)
        throw new Error('Invalid command exit code');
    return freeze({ version: version(x.version), commandSummary: bounded(x.commandSummary, 160),
        durationMs: integer(x.durationMs, 86_400_000), exitCode: x.exitCode,
        result: select(x.result, ['passed', 'failed'] as const),
        matchedTargets: array(x.matchedTargets, 12, item => bounded(item, 160)) });
}
const hash = (value: unknown): string => {
    if (typeof value !== 'string' || !/^[a-f0-9]{64}$/u.test(value)) throw new Error('Invalid candidate hash');
    return value;
};
export function parseCandidateDelta(value: unknown): CandidateDelta {
    const x = record(value, ['version', 'effects']);
    const effects = array(x.effects, 500, item => {
        const effect = record(item, ['kind', 'path', 'previousPath', 'before', 'after']);
        const kind = select(effect.kind, ['create', 'modify', 'delete', 'rename'] as const);
        const path = projectPath(effect.path);
        if (kind === 'rename' && effect.previousPath === undefined || kind !== 'rename' && effect.previousPath !== undefined ||
            kind === 'create' && (effect.before !== undefined || effect.after === undefined) ||
            kind === 'delete' && (effect.before === undefined || effect.after !== undefined) ||
            kind === 'modify' && (effect.before === undefined || effect.after === undefined))
            throw new Error('Invalid candidate effect');
        return { kind, path, ...(effect.previousPath === undefined ? {} : { previousPath: projectPath(effect.previousPath) }),
            ...(effect.before === undefined ? {} : { before: hash(effect.before) }),
            ...(effect.after === undefined ? {} : { after: hash(effect.after) }) };
    });
    if (new Set(effects.map(item => item.path)).size !== effects.length) throw new Error('Duplicate candidate path');
    return freeze({ version: version(x.version), effects });
}
export function parseAuthorityDecision(value: unknown): AuthorityDecision {
    const x = record(value, ['allowed', 'blocked']);
    const blocked = array(x.blocked, 500, item => {
        const entry = record(item, ['kind', 'path']);
        return { kind: select(entry.kind, ['create', 'modify', 'delete', 'rename'] as const), path: projectPath(entry.path) };
    });
    if (bool(x.allowed) === Boolean(blocked.length)) throw new Error('Invalid authority decision');
    return freeze({ allowed: x.allowed as boolean, blocked });
}
export const RUN_STATUSES = freeze(['pending', 'running', 'blocked', 'cancelling',
    'cancelled', 'failed', 'completed', 'interrupted'] as const);
export function parseAgentRunStatus(value: unknown): AgentRunStatus { return select(value, RUN_STATUSES); }
function parseTaskContract(value: unknown): TaskContractSnapshot {
    const x = record(value, ['taskId', 'taskHash', 'objective', 'instructionsHash', 'acceptance',
        'validation', 'planning', 'roadmap', 'grant', 'sourceHead', 'sourceKind']);
    const grant = record(x.grant, ['id', 'revision', 'acceptedAt', 'permissionsHash']);
    const planning = x.planning === 'unknown' ? 'unknown' as const : (() => {
        const p = record(x.planning, ['projectId', 'mapId', 'mapRevision', 'workItemId', 'workItemHash']);
        return { projectId: id(p.projectId), mapId: id(p.mapId), mapRevision: integer(p.mapRevision),
            workItemId: id(p.workItemId), workItemHash: hash(p.workItemHash) };
    })();
    const roadmap = x.roadmap === 'unknown' ? 'unknown' as const : (() => {
        const r = record(x.roadmap, ['projectId', 'phaseId', 'approvalId', 'sourceRevision', 'sourceHash', 'links']);
        return { projectId: id(r.projectId), phaseId: id(r.phaseId), approvalId: id(r.approvalId),
            sourceRevision: integer(r.sourceRevision), sourceHash: hash(r.sourceHash),
            links: array(r.links, 128, item => {
                const link = record(item, ['gateId', 'criterionId', 'expectedResult']);
                return { gateId: id(link.gateId), criterionId: id(link.criterionId),
                    expectedResult: bounded(link.expectedResult, 4096) };
            }) };
    })();
    return freeze({ taskId: id(x.taskId), taskHash: hash(x.taskHash), objective: bounded(x.objective, 1000),
        instructionsHash: hash(x.instructionsHash),
        acceptance: x.acceptance === 'unknown' ? 'unknown' : array(x.acceptance, 128, item => bounded(item, 4096)),
        validation: array(x.validation, 12, item => {
            const v = record(item, ['kind', 'label', 'command']);
            return { kind: select(v.kind, ['test', 'build', 'typecheck'] as const), label: bounded(v.label, 160),
                ...(v.command === undefined ? {} : { command: bounded(v.command, 160) }) };
        }), planning, roadmap,
        grant: { id: id(grant.id), revision: integer(grant.revision), acceptedAt: timestamp(grant.acceptedAt),
            permissionsHash: hash(grant.permissionsHash) },
        sourceHead: id(x.sourceHead),
        ...(x.sourceKind === undefined ? {} : { sourceKind: select(x.sourceKind, ['git', 'folder'] as const) }) });
}
function parseWorkDocumentRead(value: unknown): WorkDocumentRead {
    const x = record(value, ['path', 'section', 'question', 'sourceHash', 'contentHash', 'offset', 'endOffset', 'fileBytes']);
    const offset = integer(x.offset), endOffset = integer(x.endOffset), fileBytes = integer(x.fileBytes);
    if (!/\.(?:md|txt)$/iu.test(String(x.path)) || endOffset < offset || endOffset > fileBytes)
        throw new Error('Invalid Work document range');
    return freeze({ path: projectPath(x.path),
        ...(x.section === undefined ? {} : { section: bounded(x.section, 100) }),
        question: bounded(x.question, 100), sourceHash: hash(x.sourceHash),
        ...(x.contentHash === undefined ? {} : { contentHash: hash(x.contentHash) }),
        offset, endOffset, fileBytes });
}
export function parseAgentRun(value: unknown): AgentRun {
    const x = record(value, ['version', 'id', 'taskId', 'status', 'grantId', 'grantRevision', 'requestedPolicy',
        'projectRoot', 'projectId', 'toolSelection', 'createdAt', 'startedAt', 'endedAt', 'provenance', 'basis', 'acceptedDirty',
        'changedFiles', 'validationResults', 'changeSummary', 'finalGit', 'commandEvidence', 'recovery', 'outcome',
        'validationBasis', 'candidateDelta', 'candidateFingerprint', 'resumedFrom', 'candidateReview', 'reviewDecision', 'authorityDecision', 'appliedFiles', 'executionWorkspace', 'capacityRetries', 'taskContract', 'documentReads', 'mcpObservations', 'contextCompactions', 'contextUtilization', 'executionMode', 'executionStrategy', 'researchPlanLimitMinutes', 'directJournal', 'directApplied', 'directReverts']);
    if (projectPath(x.projectRoot, true) !== '.') throw new Error('Invalid project root');
    const status = parseAgentRunStatus(x.status);
    if (x.researchPlanLimitMinutes !== undefined &&
        (x.executionStrategy !== 'guided' || x.researchPlanLimitMinutes !== null &&
            (!Number.isSafeInteger(x.researchPlanLimitMinutes) || (x.researchPlanLimitMinutes as number) < 1 ||
                (x.researchPlanLimitMinutes as number) > 35791)))
        throw new Error('Invalid Guided run time limit');
    const basis = x.basis === undefined ? undefined : record(x.basis, ['head', 'clean', 'metadataChanged', 'folder']);
    const folder = basis?.folder === undefined ? undefined : (() => {
        const item = record(basis.folder, ['kind', 'fingerprint', 'rootDevice', 'rootInode', 'gitControl', 'directories', 'files']);
        if (item.kind !== 'folder' || basis.head !== null || basis.clean !== true ||
            !Number.isSafeInteger(item.rootDevice) || !Number.isSafeInteger(item.rootInode) ||
            (item.rootDevice as number) < 0 || (item.rootInode as number) < 0 ||
            typeof item.gitControl !== 'boolean')
            throw new Error('Invalid folder source basis');
        const entries = record(item.files, Object.keys(item.files as object));
        const rawDirectories = record(item.directories, Object.keys(item.directories as object));
        if (Object.keys(entries).length + Object.keys(rawDirectories).length > 250)
            throw new Error('Folder source basis exceeds limits');
        const directories: FolderBasis['directories'] = Object.create(null);
        for (const [path, value] of Object.entries(rawDirectories)) {
            const directory = record(value, ['device', 'inode', 'mode']);
            directories[projectPath(path)] = { device: integer(directory.device),
                inode: integer(directory.inode), mode: integer(directory.mode, 0o777) };
        }
        const files: FolderBasis['files'] = Object.create(null);
        for (const [path, value] of Object.entries(entries)) {
            const file = record(value, ['hash', 'size', 'mode', 'device', 'inode', 'mtimeMs', 'ctimeMs']);
            files[projectPath(path)] = { hash: hash(file.hash), size: integer(file.size, 32 * 1024 * 1024),
                mode: integer(file.mode, 0o777), device: integer(file.device), inode: integer(file.inode),
                mtimeMs: Number(file.mtimeMs), ctimeMs: Number(file.ctimeMs) };
            if (!Number.isFinite(files[path].mtimeMs) || !Number.isFinite(files[path].ctimeMs))
                throw new Error('Invalid folder file identity');
        }
        return { kind: 'folder' as const, fingerprint: hash(item.fingerprint),
            rootDevice: item.rootDevice as number, rootInode: item.rootInode as number,
            gitControl: item.gitControl, directories, files };
    })();
    const taskContract = x.taskContract === undefined ? undefined : parseTaskContract(x.taskContract);
    const acceptedDirty = x.acceptedDirty === undefined ? undefined : record(x.acceptedDirty, ['head', 'paths']);
    const dirtyPaths = acceptedDirty === undefined ? undefined : array(acceptedDirty.paths, 500, value => {
        const path = record(value, ['path', 'code', 'hash', 'size', 'mode']);
        const code = select(path.code, [' M', ' D', '??'] as const);
        const size = integer(path.size);
        const mode = path.mode === null ? null : integer(path.mode);
        if (size > 32 * 1024 * 1024 || mode !== null && mode > 0o777 ||
            (code === ' D' ? path.hash !== null || size !== 0 || mode !== null :
                typeof path.hash !== 'string' || !/^[a-f0-9]{64}$/u.test(path.hash) || mode === null))
            throw new Error('Invalid accepted dirty path');
        return { path: projectPath(path.path), code, hash: path.hash as string | null, size, mode };
    });
    const toolSelection = x.toolSelection === undefined ? undefined : parseWorkToolSelection(x.toolSelection);
    if (toolSelection && (toolSelection.taskId !== x.taskId || toolSelection.grantRevision !== x.grantRevision))
        throw new Error('Work tool selection does not match run');
    const documentReads = x.documentReads === undefined ? undefined : array(x.documentReads, 24, parseWorkDocumentRead);
    const mcpObservations = x.mcpObservations === undefined ? undefined : array(x.mcpObservations, 1,
        parseWorkMCPObservationReceipt);
    const contextCompactions = x.contextCompactions === undefined ? undefined : array(x.contextCompactions, 16, item => {
        const compact = record(item, ['result', 'reason']);
        return { result: select(compact.result, ['succeeded', 'failed'] as const),
            reason: select(compact.reason, ['threshold', 'overflow', 'manual'] as const) };
    });
    const contextUtilization = x.contextUtilization === undefined ? undefined : array(x.contextUtilization, 32, item => {
        const value = record(item, ['contextId', 'phase', 'stepIndex', 'contextWindow', 'reservedOutputTokens',
            'effectiveInputLimit', 'observedRequests', 'reportedRequests', 'unavailableRequests', 'lastRequestIndex', 'lastAt',
            'currentInputTokens', 'currentMeasurement', 'highestInputTokens', 'peakUtilization',
            'peakFullUtilization', 'peakInputTokens', 'peakRequestIndex', 'peakAt', 'peakEffectiveInputLimit',
            'peakContextWindow', 'minimumHeadroom', 'observedCompactions', 'compactions']);
        const optional = (key: string) => value[key] === undefined ? {} : { [key]: integer(value[key]) };
        const percent = (key: string) => value[key] === undefined ? {} : (() => {
            const n = value[key];
            if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) throw new Error('Invalid context utilization');
            return { [key]: n };
        })();
        if (typeof value.contextId !== 'string' || !/^[A-Za-z0-9-]{8,80}$/u.test(value.contextId))
            throw new Error('Invalid context identity');
        return { contextId: value.contextId,
            ...(value.phase === undefined ? {} : { phase: select(value.phase,
                ['research-planning', 'implementation', 'verification'] as const) }),
            ...optional('stepIndex'), ...optional('contextWindow'), ...optional('reservedOutputTokens'),
            ...optional('effectiveInputLimit'), observedRequests: integer(value.observedRequests),
            reportedRequests: integer(value.reportedRequests), unavailableRequests: integer(value.unavailableRequests),
            lastRequestIndex: integer(value.lastRequestIndex),
            ...(value.lastAt === undefined ? {} : { lastAt: timestamp(value.lastAt) }),
            currentMeasurement: select(value.currentMeasurement, ['pending', 'provider-reported', 'unavailable'] as const),
            ...optional('currentInputTokens'), ...optional('highestInputTokens'),
            ...percent('peakUtilization'), ...percent('peakFullUtilization'), ...optional('peakInputTokens'),
            ...optional('peakRequestIndex'),
            ...(value.peakAt === undefined ? {} : { peakAt: timestamp(value.peakAt) }),
            ...optional('peakEffectiveInputLimit'), ...optional('peakContextWindow'), ...optional('minimumHeadroom'),
            observedCompactions: integer(value.observedCompactions),
            compactions: array(value.compactions, 32, entry => {
                const c = record(entry, ['at', 'result', 'reason', 'beforeEstimate', 'afterEstimate']);
                return { at: timestamp(c.at), result: select(c.result, ['succeeded', 'failed'] as const),
                    reason: select(c.reason, ['threshold', 'overflow', 'manual'] as const),
                    ...(c.beforeEstimate === undefined ? {} : { beforeEstimate: integer(c.beforeEstimate) }),
                    ...(c.afterEstimate === undefined ? {} : { afterEstimate: integer(c.afterEstimate) }) };
            }) };
    });
    if (taskContract && (taskContract.sourceKind === 'folder' !== Boolean(folder) ||
        taskContract.taskId !== x.taskId || taskContract.grant.id !== x.grantId ||
        taskContract.grant.revision !== x.grantRevision || taskContract.sourceHead !==
            (folder?.fingerprint ?? basis?.head)))
        throw new Error('Task Contract does not match run basis');
    const recovery = x.recovery === undefined ? undefined : record(x.recovery, ['adapterId', 'handle']);
    const outcome = x.outcome === undefined ? undefined : record(x.outcome, ['code', 'summary']);
    const executionWorkspace = x.executionWorkspace === undefined ? undefined : record(x.executionWorkspace, ['id', 'basisHead']);
    const directJournal = x.directJournal === undefined ? undefined : record(x.directJournal, ['id', 'path']);
    if (directJournal && (x.executionMode !== 'direct' ||
        directJournal.path !== `.dope/agent/direct-journals/${directJournal.id}.json`))
        throw new Error('Direct journal identity mismatch');
    if (x.directApplied !== undefined && !directJournal) throw new Error('Direct effects require a journal');
    if (executionWorkspace && (!basis || executionWorkspace.basisHead !== (folder?.fingerprint ?? basis.head)))
        throw new Error('Execution workspace basis does not match run');
    const changedFiles = array(x.changedFiles, 500, item => projectPath(item));
    if (new Set(changedFiles).size !== changedFiles.length) throw new Error('Duplicate changed file');
    const candidateDelta = x.candidateDelta === undefined ? undefined : parseCandidateDelta(x.candidateDelta);
    const review = x.candidateReview === undefined ? undefined : record(x.candidateReview,
        ['state', 'revision', 'candidateFingerprint', 'diff', 'diffTruncated', 'changedPaths', 'validation']);
    const reviewDecision = x.reviewDecision === undefined ? undefined : record(x.reviewDecision,
        ['kind', 'revision', 'at', 'candidateFingerprint']);
    if (review && (review.state !== 'ready' || integer(review.revision) !== 0 || !candidateDelta ||
        review.candidateFingerprint !== x.candidateFingerprint ||
        (!reviewDecision && status !== 'blocked') ||
        (!reviewDecision && (x.authorityDecision !== undefined || x.appliedFiles !== undefined)) ||
        !Array.isArray(review.changedPaths) ||
        JSON.stringify(review.changedPaths) !== JSON.stringify(candidateDelta.effects.map(effect => effect.path)) ||
        !Array.isArray(review.validation) || review.validation.some(item =>
            !x.validationResults || !(x.validationResults as unknown[]).some(result => JSON.stringify(result) === JSON.stringify(item)) ||
            (item as ValidationResult).status !== 'passed' || (item as ValidationResult).owner !== 'dope' ||
            (item as ValidationResult).candidateFingerprint !== x.candidateFingerprint)))
        throw new Error('Invalid candidate review hold');
    if (reviewDecision && (!review || integer(reviewDecision.revision) !== 1 ||
        reviewDecision.candidateFingerprint !== review.candidateFingerprint ||
        !['accept', 'reject'].includes(reviewDecision.kind as string) ||
        (reviewDecision.kind === 'reject' ? status !== 'cancelled' || x.appliedFiles !== undefined :
            !['blocked', 'completed', 'failed', 'interrupted'].includes(status))))
        throw new Error('Invalid candidate review decision');
    const authorityDecision = x.authorityDecision === undefined ? undefined : parseAuthorityDecision(x.authorityDecision);
    const appliedFiles = x.appliedFiles === undefined ? undefined : array(x.appliedFiles, 500, projectPath);
    if (reviewDecision?.kind === 'accept' && status === 'completed' &&
        (!authorityDecision?.allowed || !appliedFiles || !candidateDelta ||
            JSON.stringify(appliedFiles) !== JSON.stringify(candidateDelta.effects.map(effect => effect.path))))
        throw new Error('Completed review lacks complete promotion evidence');
    if (reviewDecision?.kind === 'reject' && (x.authorityDecision !== undefined ||
        x.outcome === undefined || (x.outcome as { code?: unknown }).code !== 'cancelled'))
        throw new Error('Rejected review has invalid outcome');
    if (authorityDecision && !candidateDelta || appliedFiles && !authorityDecision ||
        appliedFiles && new Set(appliedFiles).size !== appliedFiles.length ||
        authorityDecision && authorityDecision.blocked.some(blocked => !candidateDelta?.effects.some(effect =>
            effect.kind === blocked.kind && effect.path === blocked.path)) ||
        appliedFiles && appliedFiles.some(path => !candidateDelta?.effects.some(effect =>
            effect.path === path && ['create', 'modify'].includes(effect.kind))) ||
        authorityDecision?.allowed === false && appliedFiles?.length)
        throw new Error('Inconsistent candidate promotion evidence');
    const startedAt = x.startedAt === undefined ? undefined : timestamp(x.startedAt);
    const endedAt = x.endedAt === undefined ? undefined : timestamp(x.endedAt);
    const terminal = ['cancelled', 'failed', 'completed', 'interrupted'].includes(status);
    if (x.finalGit !== undefined && !terminal) throw new Error('Final Git evidence requires terminal run');
    if ((status === 'pending' && (startedAt || endedAt)) ||
        (!['pending', 'failed', 'interrupted'].includes(status) && !startedAt) ||
        terminal !== Boolean(endedAt))
        throw new Error('Invalid run lifecycle timestamps');
    if (startedAt && startedAt < timestamp(x.createdAt) ||
        endedAt && endedAt < (startedAt ?? timestamp(x.createdAt)))
        throw new Error('Invalid run timestamp order');
    return freeze({ version: version(x.version), id: id(x.id), taskId: id(x.taskId), status,
        grantId: id(x.grantId), grantRevision: integer(x.grantRevision),
        ...(x.executionMode === undefined ? {} : { executionMode: select(x.executionMode, ['isolated', 'direct'] as const) }),
        ...(x.executionStrategy === undefined ? {} : { executionStrategy: select(x.executionStrategy,
            ['standard', 'guided', 'reasoning-autocomplete'] as const) }),
        ...(x.researchPlanLimitMinutes === undefined ? {} : { researchPlanLimitMinutes: x.researchPlanLimitMinutes as number | null }),
        requestedPolicy: parseAgentModelPolicy(x.requestedPolicy), projectRoot: '.',
        ...(x.projectId === undefined ? {} : { projectId: id(x.projectId) }),
        ...(toolSelection === undefined ? {} : { toolSelection }),
        ...(taskContract === undefined ? {} : { taskContract }),
        ...(documentReads === undefined ? {} : { documentReads }),
        ...(mcpObservations === undefined ? {} : { mcpObservations }),
        ...(contextCompactions === undefined ? {} : { contextCompactions }),
        ...(contextUtilization === undefined ? {} : { contextUtilization }),
        createdAt: timestamp(x.createdAt), ...(startedAt ? { startedAt } : {}), ...(endedAt ? { endedAt } : {}),
        ...(executionWorkspace === undefined ? {} : { executionWorkspace: {
            id: id(executionWorkspace.id), basisHead: id(executionWorkspace.basisHead) } }),
        ...(directJournal === undefined ? {} : { directJournal: {
            id: id(directJournal.id), path: projectPath(directJournal.path) } }),
        ...(x.directApplied === undefined ? {} : { directApplied: array(x.directApplied, 500, value => {
            const effect = record(value, ['path', 'operation', 'before', 'after', 'result']);
            return { path: projectPath(effect.path), operation: select(effect.operation, ['create', 'modify'] as const),
                before: effect.before === null ? null : hash(effect.before), after: hash(effect.after),
                result: select(effect.result, ['applied', 'uncertain'] as const) };
        }) }),
        ...(x.directReverts === undefined ? {} : { directReverts: array(x.directReverts, 500, value => {
            const entry = record(value, ['path', 'at', 'result', 'reason']);
            return { path: projectPath(entry.path), at: timestamp(entry.at),
                result: select(entry.result, ['reverted', 'conflict'] as const),
                ...(entry.reason === undefined ? {} : { reason: bounded(entry.reason, 500) }) };
        }) }),
        ...(x.provenance === undefined ? {} : { provenance: parseExecutionProvenance(x.provenance) }),
        ...(basis === undefined ? {} : { basis: { head: basis.head === null ? null : id(basis.head),
            ...(folder ? { folder } : {}),
            clean: bool(basis.clean), ...(basis.metadataChanged === undefined ? {} :
                { metadataChanged: bool(basis.metadataChanged) }) } }),
        ...(acceptedDirty === undefined ? {} : { acceptedDirty: {
            head: id(acceptedDirty.head), paths: dirtyPaths! } }), changedFiles,
        validationResults: array(x.validationResults, 24, parseValidationResult),
        ...(x.commandEvidence === undefined ? {} : { commandEvidence: array(x.commandEvidence, 24, parseCommandEvidence) }),
        ...(x.finalGit === undefined ? {} : { finalGit: parseGitFinal(x.finalGit) }),
        ...(x.changeSummary === undefined ? {} : { changeSummary: parseChangeSummary(x.changeSummary) }),
        ...(x.validationBasis === undefined ? {} : { validationBasis: select(x.validationBasis,
            ['execution-workspace', 'direct-applied-snapshot'] as const) }),
        ...(candidateDelta === undefined ? {} : { candidateDelta }),
        ...(x.candidateFingerprint === undefined ? {} : { candidateFingerprint: hash(x.candidateFingerprint) }),
        ...(x.resumedFrom === undefined ? {} : { resumedFrom: (() => {
            const source = record(x.resumedFrom, ['runId', 'candidateFingerprint']);
            return { runId: id(source.runId), candidateFingerprint: hash(source.candidateFingerprint) };
        })() }),
        ...(review === undefined ? {} : { candidateReview: {
            state: 'ready' as const, revision: integer(review.revision), candidateFingerprint: hash(review.candidateFingerprint),
            diff: typeof review.diff === 'string' && review.diff.length <= 48_000 ? review.diff : (() => { throw new Error('Invalid review diff'); })(),
            diffTruncated: bool(review.diffTruncated),
            changedPaths: array(review.changedPaths, 500, projectPath),
            validation: array(review.validation, 24, parseValidationResult) } }),
        ...(reviewDecision === undefined ? {} : { reviewDecision: {
            kind: select(reviewDecision.kind, ['accept', 'reject'] as const),
            revision: integer(reviewDecision.revision), at: timestamp(reviewDecision.at),
            candidateFingerprint: hash(reviewDecision.candidateFingerprint) } }),
        ...(authorityDecision === undefined ? {} : { authorityDecision }),
        ...(appliedFiles === undefined ? {} : { appliedFiles }),
        ...(recovery === undefined ? {} : { recovery: { adapterId: id(recovery.adapterId),
            handle: bounded(recovery.handle, 256) } }),
        ...(x.capacityRetries === undefined ? {} : { capacityRetries: integer(x.capacityRetries, 3) }),
        ...(outcome === undefined ? {} : { outcome: { code: select(outcome.code,
            ['authority-denied', 'provider-error', 'validation-failed', 'capacity-exhausted', 'cancelled', 'interrupted', 'other'] as const),
            summary: bounded(outcome.summary, 1000) } }) });
}
export function parseAgentRunEvent(value: unknown): AgentRunEvent {
    const x = record(value, ['version', 'runId', 'sequence', 'at', 'kind', 'summary', 'path', 'status']);
    const kind = select(x.kind, ['status', 'file', 'process', 'validation', 'authority', 'message'] as const);
    if ((kind === 'file') !== (x.path !== undefined) || (kind === 'status') !== (x.status !== undefined))
        throw new Error('Invalid agent event details');
    return freeze({ version: version(x.version), runId: id(x.runId), sequence: integer(x.sequence),
        at: timestamp(x.at), kind, summary: bounded(x.summary, 1000),
        ...(x.path === undefined ? {} : { path: projectPath(x.path) }),
        ...(x.status === undefined ? {} : { status: parseAgentRunStatus(x.status) }) });
}
