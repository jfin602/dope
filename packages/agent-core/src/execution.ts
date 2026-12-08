import type { ExecutionGrant, WorkMCPObservationReceipt } from './authority';
import type { WorkDocumentRead } from './contracts';
import type { ValidationTarget } from './contracts';
import type { WorkContextObservation } from './transcript';

/** Ephemeral provider observations. The runtime decides what bounded subset to persist. */
export type AgentExecutionEvent =
    | { kind: 'context-request'; observation: WorkContextObservation;
        metric?: import('./context-utilization').ContextRequestMetric }
    | { kind: 'context-request-summary'; metric: import('./context-utilization').ContextRequestMetric }
    | { kind: 'context-usage'; requestIndex: number; measurement: 'provider-reported' | 'unavailable';
        inputTokens?: number; outputTokens?: number }
    | { kind: 'context-omitted' }
    | { kind: 'context-compaction'; result: 'succeeded' | 'failed'; reason: 'threshold' | 'overflow' | 'manual';
        beforeEstimate?: number; afterEstimate?: number }
    | { kind: 'mcp-observation'; receipt: WorkMCPObservationReceipt }
    | { kind: 'observation-gap' }
    | { kind: 'reasoning'; text: string }
    | { kind: 'work-observation'; toolId: string; toolName: string;
        phase: import('./transcript').WorkPhase; detail?: string; stage?: string; code?: string;
        brokerInvoked?: boolean; effectExecuted?: boolean }
    | { kind: 'work-model-result'; toolId: string; text: string }
    | { kind: 'agent-message'; summary: string; text: string; truncated: boolean; redacted: boolean }
    | { kind: 'command-started' | 'command-completed'; summary: string; commandId?: string;
        command?: string; commandTruncated?: boolean; commandRedacted?: boolean; commandDropped?: boolean; cwd?: string;
        status: 'running' | 'completed' | 'failed' | 'cancelled' | 'interrupted'; exitCode?: number;
        stdout?: string; stderr?: string; output?: string; stdoutPresent?: boolean; stderrPresent?: boolean;
        stdoutTruncated?: boolean; stderrTruncated?: boolean; outputTruncated?: boolean;
        stdoutDropped?: boolean; stderrDropped?: boolean; outputDropped?: boolean }
    | { kind: 'file-changed'; summary: string; path: string }
    | { kind: 'status' | 'warning' | 'authority-denied' | 'provider-event'; summary: string };

export interface AgentExecutionRequest {
    projectRoot: string; executionRoot: string; grant: ExecutionGrant; taskId: string;
    executionMode?: 'isolated' | 'direct';
    executionStrategy?: import('./contracts').WorkExecutionStrategy;
    autocompleteModel?: { connectionId: string; modelId: string };
    /** Exact Dope run owning any pending one-call approval. */
    runId?: string;
    /** Frozen by Dope at Start Work; never sourced from the model. */
    lockPolicy?: import('./work-session').WorkLockPolicy;
    connectionId: string; registrationId: string; modelId: string;
    /** Ephemeral Local selection evidence; adapters reject a changed inventory before tool use. */
    selectedLoadedContextTokens?: number; selectedRegistryRevision?: number;
    /** Approved working paths from the task owner; advisory for instruction scope, never a grant. */
    workingPaths?: readonly string[];
    /** Trusted delegated mutation scope; the model cannot supply this list. */
    authorizedPaths?: readonly string[];
    reservedPaths?: readonly string[];
    /** Exact Start Work validation targets; model calls may select only their ordinal ID. */
    validationTargets?: readonly ValidationTarget[];
    /** Exact per-file command bound by the accepted task at Start Work. */
    lintCommand?: string;
    /** Prior broker-observed ranges. Adapter must verify current bytes before relying on them. */
    priorDocumentReads?: readonly WorkDocumentRead[];
    /** Checked owner snapshot to retain across native Pi compaction; never a grant. */
    recoveryContext?: string;
    /** Current accepted task fields, without prior-run recovery or conversation history. */
    acceptedTask?: { objective: string; instructions: string };
    researchPlanLimitMinutes?: number | null;
    stepProgress?: import('./work-session').WorkStepProgress;
    /** Backend-selected segments of this authorized Guided Work session, oldest first. */
    guidedRecallRunIds?: readonly string[];
    prompt: string; reasoningEffort?: 'off' | 'low' | 'medium' | 'high' | 'xhigh';
    /** Opt-in conversational Work. The Dope runtime owns the durable queue and state. */
    workSession?: { onTurnSettled(terminal: boolean): Promise<void>; onMessageAccepted(id: string): Promise<void>;
        onStepCard?(index: number, hash: string, sources: string[]): Promise<void>;
        onStepReported?(index: number, stepId: string): Promise<void>;
        assertStepBoundary?(nextIndex: number): Promise<void> };
    onEvent(event: AgentExecutionEvent): void;
}

export interface AgentExecutionHandle {
    /** Provider thread identity is ephemeral and never canonical task identity. */
    readonly recovery?: { adapterId: string; handle: string };
    readonly result: Promise<void>;
    cancel(): Promise<void>;
    /** Emergency termination of this run's dedicated process when interruption fails. */
    terminate?(): void;
    submitWorkMessage?(id: string, text: string): void;
    finishWorkSession?(): void;
}

export interface AgentExecutionAdapter {
    readonly id: string;
    start(request: AgentExecutionRequest): Promise<AgentExecutionHandle>;
    dispose(): void;
}
