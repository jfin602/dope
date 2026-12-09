import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ConversationRequest } from '@dope/contracts/lib/model-runtime';
import { WORK_TOOL_REGISTRY, WORK_TOOL_CATALOG_REVISION, WORK_PI_VERSION,
    GUIDED_PLAN_SUBMIT_SCHEMA_HASH,
    GUIDED_ARCHIVE_RECALL_SCHEMA_HASH } from '@dope/agent-core/lib/work-tool-selection';
import type { WorkContextObservation } from '@dope/agent-core/lib/transcript';
import type { ContextRequestMetric } from '@dope/agent-core/lib/context-utilization';
import { InferenceAdmission, type InferenceLease } from './inference-admission';

export interface PiRuntimeDiagnostics {
    version: string;
    transport: 'supervised-worker';
    tools: string[];
}

export type PiWorkEvent = { type: 'work'; sequence: number;
    kind: 'agent_start' | 'turn_start' | 'turn_end' | 'agent_end' | 'agent_settled' |
        'tool_execution_start' | 'tool_execution_end' | 'reasoning' | 'reasoning_omitted' |
        'compaction_succeeded' | 'compaction_failed' | 'message_accepted' |
        'context_request' | 'context_request_compact' | 'context_usage' | 'context_omitted' | 'overgeneration' | 'repetition' | 'context_reset';
    messageId?: string;
    toolName?: string; toolId?: number; modelText?: string;
    isError?: boolean; aborted?: boolean; text?: string; truncated?: boolean;
    reason?: 'threshold' | 'overflow' | 'manual'; durationMs?: number;
    tokensBeforeEstimate?: number; tokensAfterEstimate?: number; summaryBytes?: number;
    summarizationTokensReported?: number;
    observation?: WorkContextObservation; metric?: ContextRequestMetric; requestIndex?: number;
    measurement?: 'provider-reported' | 'unavailable'; inputTokens?: number; outputTokens?: number;
    outputBytes?: number; attempt?: number; patternChars?: number; repeatedChars?: number;
    contextId?: string };
const validContextObservation = (value: unknown): value is WorkContextObservation => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const x = value as Partial<WorkContextObservation>;
    return Object.keys(x).every(key => ['requestIndex', 'contextId', 'stepIndex', 'requestBytes', 'counts',
        'cardBytes', 'cardHash', 'cardText', 'cardTruncated', 'sources', 'knowledgeText', 'contextWindow', 'overheadMs',
        'details', 'detailsTruncated', 'contextWindowSource', 'effectiveInputLimit', 'effectiveInputLimitSource', 'reservedOutputTokens'].includes(key)) &&
        Number.isSafeInteger(x.requestIndex) && x.requestIndex! >= 1 && x.requestIndex! <= 64 &&
        typeof x.contextId === 'string' && /^[A-Za-z0-9-]{8,80}$/u.test(x.contextId) &&
        (x.stepIndex === undefined || Number.isSafeInteger(x.stepIndex) && x.stepIndex >= 0 && x.stepIndex < 16) &&
        Number.isSafeInteger(x.requestBytes) && x.requestBytes! >= 0 &&
        !!x.counts && (['card,history,instructions,knowledge,other,tools',
            'card,history,instructions,knowledge,other,recall,tools'].includes(Object.keys(x.counts).sort().join(',')) ||
            Object.keys(x.counts).sort().join(',') === ['systemInstructions', 'projectInstructions', 'originalTask',
                'userMessages', 'toolDefinitions', 'assistantResponses', 'reasoning', 'toolCalls', 'toolResults',
                'workCard', 'carriedKnowledge', 'oldContext', 'recalledContext', 'compactionSummary', 'requestMetadata', 'unclassified'].sort().join(',') ||
            Object.keys(x.counts).sort().join(',') === ['systemInstructions', 'projectInstructions', 'originalTask',
                'userMessages', 'toolDefinitions', 'assistantResponses', 'reasoning', 'toolCalls', 'toolResults',
                'workCard', 'carriedKnowledge', 'recalledContext', 'compactionSummary', 'requestMetadata', 'unclassified'].sort().join(',')) &&
        Object.values(x.counts).every(count => Number.isSafeInteger(count) && count >= 0) &&
        (x.details === undefined || Array.isArray(x.details) && x.details.length <= 48 &&
            x.details.every(detail => typeof detail.category === 'string' && detail.category in x.counts! &&
                Number.isSafeInteger(detail.bytes) && detail.bytes >= 0 &&
                typeof detail.identity === 'string' && Buffer.byteLength(detail.identity) <= 160 &&
                (detail.text === undefined ? ['protected', 'not-captured'].includes(detail.omitted!) :
                    typeof detail.text === 'string' && Buffer.byteLength(detail.text) <= 700 &&
                    typeof detail.truncated === 'boolean'))) &&
        (x.detailsTruncated === undefined || typeof x.detailsTruncated === 'boolean') &&
        Number.isSafeInteger(x.cardBytes) && x.cardBytes! >= 0 &&
        (x.cardHash === undefined || typeof x.cardHash === 'string' && /^[a-f0-9]{64}$/u.test(x.cardHash)) &&
        (x.cardText === undefined || typeof x.cardText === 'string' && Buffer.byteLength(x.cardText, 'utf8') <= 32_000) &&
        (x.cardTruncated === undefined || typeof x.cardTruncated === 'boolean') &&
        (x.sources === undefined || Array.isArray(x.sources) && x.sources.length <= 32 &&
            x.sources.every(source => typeof source === 'string' && Buffer.byteLength(source, 'utf8') <= 600)) &&
        (x.knowledgeText === undefined || typeof x.knowledgeText === 'string' &&
            Buffer.byteLength(x.knowledgeText, 'utf8') <= 2048) &&
        Number.isSafeInteger(x.contextWindow) && x.contextWindow! >= 2048 &&
        (x.contextWindowSource === undefined || x.contextWindowSource === 'sealed-loaded-model') &&
        (x.effectiveInputLimitSource === undefined || x.effectiveInputLimitSource === 'outgoing-generation-reserve') &&
        (x.effectiveInputLimitSource === undefined || x.effectiveInputLimit !== undefined) &&
        (x.effectiveInputLimit === undefined || Number.isSafeInteger(x.effectiveInputLimit) &&
            x.effectiveInputLimit >= 0 && x.effectiveInputLimit <= x.contextWindow!) &&
        (x.reservedOutputTokens === undefined || Number.isSafeInteger(x.reservedOutputTokens) &&
            x.reservedOutputTokens >= 0 && x.reservedOutputTokens <= x.contextWindow!) &&
        Number.isSafeInteger(x.overheadMs) && x.overheadMs! >= 0 && x.overheadMs! <= 10_000;
};
const validContextMetric = (value: unknown): value is ContextRequestMetric => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const x = value as Partial<ContextRequestMetric>;
    return Object.keys(x).every(key => ['requestIndex', 'contextId', 'phase', 'stepIndex',
        'contextWindow', 'reservedOutputTokens', 'effectiveInputLimit'].includes(key)) &&
        Number.isSafeInteger(x.requestIndex) && x.requestIndex! >= 1 && x.requestIndex! <= 100_000 &&
        typeof x.contextId === 'string' && /^[A-Za-z0-9-]{8,80}$/u.test(x.contextId) &&
        (x.phase === undefined || ['research-planning', 'implementation', 'verification'].includes(x.phase)) &&
        (x.stepIndex === undefined || Number.isSafeInteger(x.stepIndex) && x.stepIndex >= 0 && x.stepIndex < 16) &&
        (x.contextWindow === undefined || Number.isSafeInteger(x.contextWindow) && x.contextWindow >= 2048) &&
        (x.reservedOutputTokens === undefined || Number.isSafeInteger(x.reservedOutputTokens) &&
            x.reservedOutputTokens >= 0) &&
        (x.effectiveInputLimit === undefined || Number.isSafeInteger(x.effectiveInputLimit) &&
            x.effectiveInputLimit >= 0 && x.effectiveInputLimit <= (x.contextWindow ?? 0));
};
export interface PiContextRecord { originalSha256: string; compactedSha256: string; tokensBefore: number }
export interface PiTokenUsage { inputTokens?: number; outputTokens?: number; totalTokens?: number;
    reasoningTokens?: number;
    tokenMeasurement: 'provider-reported' | 'unavailable' }
export interface PiTurnResult { text: string; novelText?: string; segmentIndex: number; modelId: string;
    finishReason: 'stop' | 'length'; outputCeilingTokens?: number; lastCallOutputTokens?: number;
    usage: PiTokenUsage; segmentUsage?: PiTokenUsage;
    usageSegments?: PiTokenUsage[]; compaction?: PiContextRecord }
export type PiTurnEvent = { type: 'delta'; text: string } |
    { type: 'reset' } |
    { type: 'activity'; kind: 'thinking' | 'provisional'; text: string } |
    { type: 'complete' | 'paused'; result: PiTurnResult };
const validUsage = (usage: PiTokenUsage | undefined): usage is PiTokenUsage =>
    !!usage && ['provider-reported', 'unavailable'].includes(usage.tokenMeasurement) &&
    ['inputTokens', 'outputTokens', 'totalTokens', 'reasoningTokens'].every(key => {
        const value = usage[key as keyof PiTokenUsage];
        return value === undefined || typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
    }) && (usage.reasoningTokens === undefined || usage.outputTokens === undefined ||
        usage.reasoningTokens <= usage.outputTokens);
const consistentUsage = (result: PiTurnResult): boolean => {
    const segments = result.usageSegments;
    if (!segments) return true;
    if (result.segmentUsage && JSON.stringify(result.segmentUsage) !== JSON.stringify(segments.at(-1))) return false;
    if (segments.some(segment => segment.tokenMeasurement !== 'provider-reported'))
        return result.usage.tokenMeasurement === 'unavailable';
    if (result.usage.tokenMeasurement !== 'provider-reported') return false;
    return (['inputTokens', 'outputTokens', 'totalTokens', 'reasoningTokens'] as const).every(key => {
        if (segments.some(segment => segment[key] === undefined)) return result.usage[key] === undefined;
        return result.usage[key] === segments.reduce((sum, segment) => sum + (segment[key] ?? 0), 0);
    });
};
type Pending = { resolve(value: unknown): void; reject(error: Error): void; timer: NodeJS.Timeout;
    lastWorkSequence?: number;
    expectsResultChunks?: boolean; previousText?: string;
    resultChunks?: string[]; resultBytes?: number; resultSequence?: number;
    resultEnd?: { bytes: number; sha256: string };
    onEvent?: (event: { type: 'delta'; text: string } | { type: 'reset' } |
        { type: 'activity'; kind: 'thinking' | 'provisional'; text: string } | PiWorkEvent) => void;
    onTool?: (call: { id: number; name: string; arguments: unknown;
        piCallIdHash?: string; argumentError?: boolean; recoveryPreflight?: boolean;
        contract?: { revision: number; schemaHash: string; piVersion: string } }) => Promise<unknown> };

export type PiWorkerFailureCode = 'session_init' | 'provider_http' | 'provider_connection' |
    'tool_protocol' | 'model_generation' | 'worker_exit' | 'worker_protocol' |
    'context_limit' | 'output_limit' | 'worker_timeout' | 'resource_limit' | 'policy_limit' | 'policy_invalid' |
    'model_tool_call_invalid' | 'broker_tool_denied' | 'broker_tool_failed' |
    'tool_reply_invalid' | 'tool_reply_unmatched' | 'tool_reply_duplicate' |
    'tool_reply_delivery_failed' | 'worker_dispatch_failed' |
    'session_closed_with_pending_tool' | 'tool_protocol_unknown' |
    'continuation_unavailable' | 'continuation_expired' | 'continuation_result_invalid' |
    'continuation_pi_rejected' | 'continuation_model_drift';
export interface PiToolFailureDetail { stage: PiWorkerFailureCode; requestId?: number;
    toolId?: number; toolName?: string; lastConfirmed?: { requestId: number;
        toolId: number; toolName: string; outcome: string }; brokerResultAcknowledged: boolean;
    elapsedMs?: number; failureOrigin?: 'tool_budget' | 'model_call_budget' | 'overgeneration' |
        'repetition' | 'attempted_tool' |
        'missing_final_assistant' | 'response_aborted' | 'provider_failure' |
        'invalid_final_tool_call' | 'invalid_final_assistant';
    toolStarts?: number; toolAcknowledgements?: number;
    failedToolStart?: { ordinal: number; toolName: string };
    modelCallStage?: 'unknown' | 'request' | 'response_headers';
    providerSubcause?: 'unknown' | 'http' | 'connection_or_stream' | 'model_response';
    lastProviderResponseStatus?: number; httpStatus?: number;
    providerUsage?: { call: number; inputTokens?: number; outputTokens?: number;
        totalTokens: number; reasoningTokens?: number }[] }
export class PiWorkerFailure extends Error {
    constructor(readonly code: PiWorkerFailureCode, readonly httpStatus?: number,
        readonly toolFailure?: PiToolFailureDetail) {
        super(`Pi worker ${code}`);
    }
}
const workerFailureCodes = new Set<PiWorkerFailureCode>(['session_init', 'provider_http',
    'provider_connection', 'tool_protocol', 'model_generation', 'worker_exit', 'worker_protocol',
    'context_limit', 'output_limit', 'worker_timeout', 'resource_limit', 'policy_limit', 'policy_invalid',
    'model_tool_call_invalid', 'broker_tool_denied', 'broker_tool_failed',
    'tool_reply_invalid', 'tool_reply_unmatched', 'tool_reply_duplicate',
    'tool_reply_delivery_failed', 'worker_dispatch_failed',
    'session_closed_with_pending_tool', 'tool_protocol_unknown',
    'continuation_unavailable', 'continuation_expired', 'continuation_result_invalid',
    'continuation_pi_rejected', 'continuation_model_drift']);
const failureOrigins = new Set(['tool_budget', 'model_call_budget', 'generation_budget', 'overgeneration', 'repetition',
    'old_context_too_large', 'old_context_contains_accepted_task', 'recovery_edit_unselected',
    'recovery_verified_read_unavailable', 'recovery_tool_effect_uncertain', 'recovery_source_stale',
    'recovery_next_call_not_edit', 'operation_policy', 'attempted_tool',
    'missing_final_assistant', 'response_aborted', 'provider_failure',
    'invalid_final_tool_call', 'invalid_final_assistant']);
const boundedCount = (value: unknown): value is number =>
    Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= 1_000_000;
const piWorkSchemaHashes: Record<string, string> = Object.fromEntries(
    WORK_TOOL_REGISTRY.map(tool => [tool.id, tool.schemaHash]));
piWorkSchemaHashes.plan_submit = GUIDED_PLAN_SUBMIT_SCHEMA_HASH;
piWorkSchemaHashes.archive_recall = GUIDED_ARCHIVE_RECALL_SCHEMA_HASH;
const offeredToolNames = new Set(['read', 'write', 'edit', 'ls', 'search_paths', 'search_text',
    'run_validation', 'plan_submit', 'archive_recall', 'find', 'bash',
    'roadmap_read', 'roadmap_stage',
    'roadmap_cancel', 'roadmap_phase', 'roadmap_finish', 'proposal_status',
    'proposal_stage_document', 'proposal_stage_prompt', 'proposal_stage_file', 'proposal_replace_file', 'proposal_finish',
    'assessment_status', 'assessment_stage', 'assessment_finish',
    'plan_status', 'plan_stage_step', 'plan_correct_step', 'plan_stage_closeout',
    'plan_stage_efficiency', 'plan_finish']);

/** Only Dope-owned paths are considered. No PATH lookup or user Pi installation is used. */
export function resolvePiWorkerPath(runtimeDir = __dirname, resourcesPath = process.resourcesPath): string {
    const packaged = resourcesPath && join(resourcesPath, 'app/pi-runtime/worker.mjs');
    if (packaged && existsSync(packaged)) return packaged;
    // The extension runs from packages/theia-extension/lib/node in unit tests,
    // but Theia bundles it into apps/{browser,electron}/lib/backend at runtime.
    for (const development of [
        resolve(runtimeDir, '../../../pi-runtime/worker.mjs'),
        resolve(runtimeDir, '../../../../packages/pi-runtime/worker.mjs')
    ]) {
        if (existsSync(development)) return development;
    }
    throw new Error('Bundled Pi runtime unavailable');
}

export class PiRuntimeHost {
    private inferenceBinding?: { sessionId: string; endpoint: string; modelId: string;
        connectionId: string; ownerId: string; priority: 'interactive' | 'background'; chatId?: string };
    private readonly inference = new Map<number, { requestId: number; grant: string;
        lease?: InferenceLease; abort: AbortController }>();
    private workContextId?: string;
    private child?: ChildProcessWithoutNullStreams;
    private nextId = 0;
    private stdout = '';
    private readonly pending = new Map<number, Pending>();
    private readonly seenToolIds = new Set<number>();
    private readonly toolReplyRequestIds = new Set<number>();
    private readonly activeTools = new Map<number, { requestId: number; name: string; startedAt: number }>();
    private readonly workToolDeliveries = new Set<Promise<void>>();
    private lastConfirmed?: PiToolFailureDetail['lastConfirmed'];
    private paused?: { id: number; segmentIndex: number; maxOutputTokens: number; text: string };
    private mcpToolNames = new Set<string>();
    private workSessionTools?: Set<string>;
    private registeredWorkSessionTools?: Set<string>;

    constructor(private readonly workerPath = resolvePiWorkerPath(),
        private readonly executable = process.execPath,
        private readonly admission?: InferenceAdmission) {}

    bindInference(binding: { endpoint: string; modelId: string; connectionId: string;
        ownerId: string; priority: 'interactive' | 'background'; chatId?: string }): void {
        if (!this.admission || !this.inferenceBinding?.sessionId || this.inference.size)
            throw new Error('Pi inference session unavailable');
        this.inferenceBinding = { ...binding, sessionId: this.inferenceBinding.sessionId };
    }

    async start(): Promise<PiRuntimeDiagnostics> {
        if (this.child) throw new Error('Pi runtime already started');
        this.seenToolIds.clear();
        this.toolReplyRequestIds.clear();
        this.activeTools.clear();
        this.lastConfirmed = undefined;
        const child = spawn(this.executable, [this.workerPath], {
            stdio: ['pipe', 'pipe', 'pipe'],
            env: {
                ELECTRON_RUN_AS_NODE: '1',
                PI_OFFLINE: '1',
                PI_TELEMETRY: '0',
                ...(process.env.DOPE_PI_CONTINUATION_TRACE === '1' ? { DOPE_PI_CONTINUATION_TRACE: '1' } : {})
            }
        });
        this.child = child;
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk: string) => this.acceptOutput(chunk));
        child.stderr.on('data', (chunk: Buffer) => {
            if (process.env.DOPE_PI_CONTINUATION_TRACE === '1' ||
                String(chunk).includes('[dope-roadmap-generation]'))
                console.info(String(chunk).slice(0, 4096));
        });
        child.on('error', () => this.fail(new PiWorkerFailure(this.activeTools.size ?
            'session_closed_with_pending_tool' : 'worker_exit')));
        child.on('exit', () => this.fail(new PiWorkerFailure(this.activeTools.size ?
            'session_closed_with_pending_tool' : 'worker_exit')));
        try {
            const diagnostics = await this.request<PiRuntimeDiagnostics>({ type: 'diagnostics' });
            if (diagnostics.version !== '1.4.0' || diagnostics.transport !== 'supervised-worker' ||
                !Array.isArray(diagnostics.tools) || diagnostics.tools.length)
                throw new Error('Bundled Pi runtime identity mismatch');
            return diagnostics;
        } catch (error) {
            this.dispose();
            throw error;
        }
    }

    /** P2 supplies the exact local model. P1 never prompts or changes live routing. */
    openNoToolSession(model: { baseUrl: string; [key: string]: unknown }, cwd: string, credential?: string,
        thinkingLevel?: string):
        Promise<{ version: string; tools: string[]; resources: string }> {
        this.workSessionTools = undefined;
        this.registeredWorkSessionTools = undefined;
        return this.request<{ version: string; tools: string[]; resources: string; sessionId: string }>(
            { type: 'open', model, cwd, ...(credential ? { credential } : {}), thinkingLevel })
            .then(result => { this.inferenceBinding = { sessionId: result.sessionId } as typeof this.inferenceBinding;
                return result; });
    }

    openWorkSession(model: { baseUrl: string; [key: string]: unknown }, cwd: string, credential?: string,
        thinkingLevel?: string, mcpTools: NonNullable<NonNullable<ConversationRequest['projectTools']>['mcpTools']> = [],
        workToolNames?: readonly string[], initialStepIndex = 0):
        Promise<{ version: string; tools: string[]; resources: string; workCatalogRevision: number }> {
        if (mcpTools.length > 1 || mcpTools.some(tool => !/^mcp_[a-z][a-z0-9_]{0,79}$/u.test(tool.name) ||
            offeredToolNames.has(tool.name) || tool.description.length > 300 ||
            JSON.stringify(tool.parameters) !== JSON.stringify({ type: 'object', properties: {}, additionalProperties: false })))
            return Promise.reject(new Error('Invalid MCP Work manifest'));
        this.mcpToolNames = new Set(mcpTools.map(tool => tool.name));
        if (workToolNames && (new Set(workToolNames).size !== workToolNames.length ||
            workToolNames.some(name => !Object.hasOwn(piWorkSchemaHashes, name))))
            return Promise.reject(new Error('Invalid selected Pi Work tools'));
        if (!Number.isSafeInteger(initialStepIndex) || initialStepIndex < 0 || initialStepIndex > 15)
            return Promise.reject(new Error('Invalid initial Pi Work step'));
        this.workSessionTools = new Set(workToolNames ?? []);
        this.registeredWorkSessionTools = new Set([...(workToolNames ?? []),
            ...mcpTools.map(tool => tool.name)]);
        return this.request<{ version: string; tools: string[]; resources: string;
            workCatalogRevision: number; contextId: string; sessionId: string }>({ type: 'open', mode: 'work', model, cwd,
            ...(credential ? { credential } : {}), thinkingLevel,
            ...(workToolNames ? { workToolNames } : {}), initialStepIndex,
            ...(mcpTools.length ? { mcpTools } : {}) }).then(result => {
                if (!/^[A-Za-z0-9-]{8,80}$/u.test(result.contextId))
                    throw new PiWorkerFailure('worker_protocol');
                this.workContextId = result.contextId;
                this.inferenceBinding = { sessionId: result.sessionId } as typeof this.inferenceBinding;
                return result;
            });
    }

    get currentWorkContextId(): string | undefined { return this.workContextId; }

    async setActiveWorkTools(toolNames: readonly string[]): Promise<void> {
        const contextId = this.workContextId;
        if (!contextId || this.activeTools.size || this.workToolDeliveries.size ||
            !this.workSessionTools || !this.registeredWorkSessionTools || !toolNames.length ||
            new Set(toolNames).size !== toolNames.length ||
            toolNames.some(name => !this.registeredWorkSessionTools!.has(name)))
            throw new Error('Pi Work tool transition unavailable or stale');
        const result = await this.request<{ contextId: string; tools: string[] }>({
            type: 'set-work-tools', expectedContextId: contextId, toolNames });
        if (result.contextId !== contextId ||
            JSON.stringify(result.tools.slice().sort()) !== JSON.stringify([...toolNames].sort()))
            throw new PiWorkerFailure('worker_protocol');
        this.workSessionTools = new Set(toolNames);
    }

    async resetWorkContext(nextStepIndex: number): Promise<string> {
        const previous = this.workContextId;
        if (!previous || this.activeTools.size || this.workToolDeliveries.size)
            throw new Error('Pi Work context has unsettled effects');
        const result = await this.request<{ contextId: string; previousContextId: string;
            nextStepIndex: number }>({ type: 'reset-work-context', expectedContextId: previous, nextStepIndex });
        if (!result || result.previousContextId !== previous || result.nextStepIndex !== nextStepIndex ||
            !/^[A-Za-z0-9-]{8,80}$/u.test(result.contextId) || result.contextId === previous)
            throw new PiWorkerFailure('worker_protocol');
        this.workContextId = result.contextId;
        if (this.inferenceBinding) this.inferenceBinding.sessionId = result.contextId;
        return result.contextId;
    }

    openChatToolsSession(model: { baseUrl: string; [key: string]: unknown }, cwd: string, credential?: string,
        thinkingLevel?: string, roadmapTools = false, roadmapGeneration = false, proposalTools = false,
        assessmentTools = false, operationPolicy?: NonNullable<ConversationRequest['projectTools']>['operationPolicy'],
        planTools = false, directProposalTools = false,
        mcpTools: NonNullable<NonNullable<ConversationRequest['projectTools']>['mcpTools']> = []):
        Promise<{ version: string; tools: string[]; resources: string }> {
        this.workSessionTools = undefined;
        this.registeredWorkSessionTools = undefined;
        if (mcpTools.length > 8 || mcpTools.some(tool => !/^mcp_[a-z][a-z0-9_]{0,79}$/u.test(tool.name) ||
            offeredToolNames.has(tool.name) || tool.description.length > 300 ||
            JSON.stringify(tool.parameters) !== JSON.stringify({ type: 'object', properties: {}, additionalProperties: false })) ||
            new Set(mcpTools.map(tool => tool.name)).size !== mcpTools.length)
            return Promise.reject(new Error('Invalid MCP Chat manifest'));
        this.mcpToolNames = new Set(mcpTools.map(tool => tool.name));
        return this.request<{ version: string; tools: string[]; resources: string; sessionId: string }>(
            { type: 'open', mode: 'chat-tools', model, cwd, roadmapTools, roadmapGeneration,
            proposalTools, assessmentTools, planTools, directProposalTools,
            ...(mcpTools.length ? { mcpTools } : {}),
            ...(operationPolicy ? { operationPolicy } : {}),
            ...(credential ? { credential } : {}), thinkingLevel }).then(result => {
                this.inferenceBinding = { sessionId: result.sessionId } as typeof this.inferenceBinding;
                return result;
            });
    }

    async runWork(prompt: string, onTool: NonNullable<Pending['onTool']>, onEvent?: (event: PiWorkEvent) => void,
        recoveryContext?: string, messageId?: string,
        ruleCard?: { text: string; sha256: string; sources: string[] },
        promptParts?: { category: 'projectInstructions' | 'originalTask' | 'systemInstructions' | 'requestMetadata' | 'workCard' | 'userMessages'; text: string; source?: string }[],
        timing?: { elapsedMs: number; limitMinutes: number | null },
        guidedPhase?: 'research-planning' | 'implementation',
        archiveIndex?: { stepIndex: number; entries: { phase: 'research-planning' | 'implementation';
            stepId?: string; path: string }[]; omittedCount: number }, carriedKnowledge?: string,
        stepEditCompleted?: boolean):
        Promise<{ text: string; textTruncated?: boolean; terminal: true; modelId: string; usage?: PiTokenUsage; compaction?: PiContextRecord }> {
        try {
            return await this.request({ type: 'work', prompt, ...(recoveryContext ? { recoveryContext } : {}),
                ...(messageId ? { messageId } : {}), ...(ruleCard ? { ruleCard } : {}),
                ...(promptParts ? { promptParts } : {}), ...(timing ? { timing } : {}),
                ...(guidedPhase ? { guidedPhase } : {}), ...(archiveIndex ? { archiveIndex } : {}),
                ...(carriedKnowledge ? { carriedKnowledge } : {}),
                ...(stepEditCompleted === undefined ? {} : { stepEditCompleted }) }, event => {
                if (event.type !== 'work') throw new Error('Invalid Pi Work stream event');
                onEvent?.(event);
            }, onTool);
        } finally {
            // A stopped worker can finish its journal operation as the turn settles.
            // Drain callbacks before the Work runtime seals its transcript.
            await Promise.allSettled([...this.workToolDeliveries]);
        }
    }

    closeSession(): Promise<{ closed: boolean }> {
        return this.request({ type: 'close' });
    }

    /** P2 fixture only; P3 owns streamed Chat and cancellation. */
    completeSynthetic(prompt: string): Promise<{ text: string }> {
        return this.request({ type: 'complete', prompt });
    }

    async *streamTurn(messages: readonly { role: 'system' | 'user' | 'assistant'; content: string }[],
        maxOutputTokens: number, signal?: AbortSignal,
        onTool?: NonNullable<Pending['onTool']>, generationId?: string,
        operationPolicy?: NonNullable<ConversationRequest['projectTools']>['operationPolicy']): AsyncIterable<PiTurnEvent> {
        if (this.paused) throw new Error('Pi turn is awaiting a continuation decision');
        const id = ++this.nextId;
        yield* this.streamSegment({ type: 'turn', messages, maxOutputTokens,
            ...(generationId ? { generationId } : {}),
            ...(operationPolicy ? { operationPolicy } : {}) }, id, signal, onTool);
    }

    async *resumeTurn(segmentIndex: number, signal?: AbortSignal,
        onTool?: NonNullable<Pending['onTool']>): AsyncIterable<PiTurnEvent> {
        const paused = this.paused;
        if (!paused || segmentIndex !== paused.segmentIndex + 1)
            throw new PiWorkerFailure('continuation_unavailable');
        this.paused = undefined; // Claim before the first await: duplicate resumes cannot replay tools.
        yield* this.streamSegment({ type: 'resume', segmentIndex,
            maxOutputTokens: paused.maxOutputTokens }, paused.id, signal, onTool, paused.text);
    }

    async stopTurn(segmentIndex: number): Promise<{ stopped: true; segmentIndex: number }> {
        const paused = this.paused;
        if (!paused || paused.segmentIndex !== segmentIndex)
            throw new Error('Pi continuation unavailable or stale');
        this.paused = undefined;
        try {
            const result = await this.request<{ stopped: true; segmentIndex: number }>(
                { type: 'stop', segmentIndex }, undefined, undefined, paused.id);
            if (result?.stopped !== true || result.segmentIndex !== segmentIndex)
                throw new Error('Invalid Pi stop result');
            return result;
        } finally { this.dispose(); }
    }

    private async *streamSegment(record: Record<string, unknown>, id: number, signal?: AbortSignal,
        onTool?: NonNullable<Pending['onTool']>, previousText?: string): AsyncIterable<PiTurnEvent> {
        if (signal?.aborted) throw new Error('Pi turn cancelled');
        const queue: ({ type: 'delta'; text: string } | { type: 'reset' } |
            { type: 'activity'; kind: 'thinking' | 'provisional'; text: string })[] = [];
        let queueBytes = 0;
        let wake: (() => void) | undefined;
        let settled = false;
        let result: PiTurnResult | undefined;
        let failure: unknown;
        const notify = () => { wake?.(); wake = undefined; };
        const onAbort = () => this.dispose();
        signal?.addEventListener('abort', onAbort, { once: true });
        const task = this.request<PiTurnResult>(record, event => {
            if (event.type !== 'delta' && event.type !== 'activity' && event.type !== 'reset')
                throw new Error('Invalid Pi Chat stream event');
            const bytes = event.type === 'reset' ? 0 : Buffer.byteLength(event.text, 'utf8');
            if (bytes > 8192 || queue.length >= 8192 || queueBytes + bytes > 16 * 1024 * 1024)
                throw new PiWorkerFailure('resource_limit');
            queueBytes += bytes; queue.push(event); notify();
        }, onTool, id, previousText).then(value => { result = value; }, error => { failure = error; })
            .finally(() => { settled = true; notify(); });
        try {
            while (!settled || queue.length) {
                if (signal?.aborted) throw new Error('Pi turn cancelled');
                if (queue.length) {
                    const next = queue.shift()!;
                    queueBytes -= next.type === 'reset' ? 0 : Buffer.byteLength(next.text, 'utf8');
                    yield next; continue;
                }
                await new Promise<void>(resolve => { wake = resolve; });
            }
            await task;
            if (signal?.aborted) throw new Error('Pi turn cancelled');
            if (failure) throw failure;
            if (!result) throw new Error('Pi turn ended without completion');
            if (result.segmentIndex !== (record.type === 'resume' ? record.segmentIndex : 1) ||
                !['length', 'stop'].includes(result.finishReason) ||
                !Number.isSafeInteger(result.segmentIndex) || result.segmentIndex < 1 ||
                typeof result.text !== 'string' || Buffer.byteLength(result.text, 'utf8') > 1_048_576 ||
                typeof result.modelId !== 'string' || !validUsage(result.usage) ||
                (result.segmentUsage !== undefined && !validUsage(result.segmentUsage)) ||
                (result.usageSegments !== undefined && (!Array.isArray(result.usageSegments) ||
                    result.usageSegments.length !== result.segmentIndex || result.usageSegments.length > 4 ||
                    !result.usageSegments.every(validUsage))) ||
                !consistentUsage(result) ||
                (result.lastCallOutputTokens !== undefined &&
                    (!Number.isSafeInteger(result.lastCallOutputTokens) || result.lastCallOutputTokens < 0 ||
                        result.lastCallOutputTokens > Number(record.maxOutputTokens) ||
                        result.segmentUsage?.outputTokens !== undefined &&
                        result.lastCallOutputTokens > result.segmentUsage.outputTokens)) ||
                (result.lastCallOutputTokens === undefined && result.segmentUsage?.outputTokens !== undefined &&
                    result.segmentUsage.outputTokens > Number(record.maxOutputTokens)) ||
                (record.type === 'resume' && typeof result.novelText !== 'string'))
                throw new PiWorkerFailure(record.type === 'resume' ?
                    'continuation_result_invalid' : 'worker_protocol');
            if (result.finishReason === 'length') this.paused = { id, segmentIndex: result.segmentIndex,
                maxOutputTokens: Number(record.maxOutputTokens), text: result.text };
            yield { type: result.finishReason === 'length' ? 'paused' : 'complete',
                result: { ...result, outputCeilingTokens: Number(record.maxOutputTokens) } };
        } finally { signal?.removeEventListener('abort', onAbort); }
    }

    private request<T>(record: Record<string, unknown>, onEvent?: Pending['onEvent'],
        onTool?: Pending['onTool'], requestId?: number, previousText?: string): Promise<T> {
        const child = this.child;
        if (!child || child.exitCode !== null || child.killed) return Promise.reject(
            new PiWorkerFailure(record.type === 'tool-result' ? 'tool_reply_delivery_failed' : 'worker_exit',
                undefined, this.toolDetail(record.type === 'tool-result' ?
                    'tool_reply_delivery_failed' : 'worker_exit')));
        const id = requestId ?? ++this.nextId;
        if (this.pending.has(id)) return Promise.reject(new Error('Pi worker request already active'));
        const line = `${JSON.stringify({ ...record, id })}\n`;
        if (Buffer.byteLength(line, 'utf8') > 600_000 || child.stdin.writableLength > 600_000)
            return Promise.reject(new PiWorkerFailure('resource_limit'));
        if (record.type === 'tool-result') this.toolReplyRequestIds.add(id);
        return new Promise<T>((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pending.delete(id);
                const code = record.type === 'tool-result' ?
                    'tool_reply_delivery_failed' : 'worker_timeout';
                const failure = new PiWorkerFailure(code, undefined, this.toolDetail(code));
                reject(failure);
                this.fail(failure);
            }, record.type === 'work' ? 1_800_000 :
                ['complete', 'turn', 'resume'].includes(String(record.type)) ? 900_000 : 10_000);
            this.pending.set(id, { resolve: value => resolve(value as T), reject, timer, onEvent, onTool,
                expectsResultChunks: record.type === 'turn' || record.type === 'resume', previousText });
            child.stdin.write(line, error => {
                if (error) this.fail(new PiWorkerFailure(record.type === 'tool-result' ?
                    'tool_reply_delivery_failed' : 'worker_protocol'));
            });
        });
    }

    private acceptOutput(chunk: string): void {
        this.stdout += chunk;
        if (this.stdout.length > 1_000_000) {
            this.fail(new PiWorkerFailure('resource_limit'));
            return;
        }
        let newline: number;
        while ((newline = this.stdout.indexOf('\n')) >= 0) {
            const line = this.stdout.slice(0, newline);
            this.stdout = this.stdout.slice(newline + 1);
            try {
                const record = JSON.parse(line) as { id: number; ok?: boolean; data?: unknown; error?: string;
                    errorCode?: PiWorkerFailureCode; httpStatus?: number;
                    failureOrigin?: unknown; toolStarts?: unknown; toolAcknowledgements?: unknown;
                    failedToolStart?: unknown; modelCallStage?: unknown; providerSubcause?: unknown;
                    lastProviderResponseStatus?: unknown; providerUsage?: unknown;
                    lastToolReceipt?: PiToolFailureDetail['lastConfirmed'];
                    inference?: { stage: string; inferenceId: number; sessionId?: string;
                        endpoint?: string; modelId?: string; grant?: string; outcome?: string };
                    event?: { type: 'delta'; text: string } | { type: 'reset' } |
                        { type: 'activity'; kind: 'thinking' | 'provisional'; text: string } | PiWorkEvent;
                    tool?: { id: number; name: string; arguments: unknown;
                        piCallIdHash?: string; argumentError?: boolean; recoveryPreflight?: boolean;
                        contract?: { revision: number; schemaHash: string; piVersion: string } } };
                const pending = this.pending.get(record.id);
                if (record.inference) {
                    this.acceptInference(record as typeof record & { inference: {
                        stage: string; inferenceId: number; sessionId?: string; endpoint?: string;
                        modelId?: string; grant?: string; outcome?: string } });
                    continue;
                }
                if (!pending) throw new PiWorkerFailure(this.toolReplyRequestIds.has(record.id) ?
                    'tool_reply_duplicate' : 'tool_reply_unmatched');
                const resultEvent = record.event as unknown as { type?: string; sequence?: number;
                        offset?: number; text?: string; bytes?: number; sha256?: string };
                if (resultEvent?.type === 'result_chunk' || resultEvent?.type === 'result_end') {
                    if (!pending.expectsResultChunks) throw new PiWorkerFailure('worker_protocol');
                    const event = resultEvent;
                    if (event.type === 'result_chunk') {
                        const size = typeof event.text === 'string' ? Buffer.byteLength(event.text, 'utf8') : 0;
                        if (pending.resultEnd || event.sequence !== (pending.resultSequence ?? 0) + 1 ||
                            event.offset !== (pending.resultBytes ?? 0) || size < 1 || size > 8192 ||
                            (pending.resultBytes ?? 0) + size > 1_048_576)
                            throw new PiWorkerFailure('worker_protocol');
                        (pending.resultChunks ??= []).push(event.text!);
                        pending.resultSequence = event.sequence;
                        pending.resultBytes = event.offset! + size;
                    } else {
                        if (pending.resultEnd || event.sequence !== (pending.resultSequence ?? 0) + 1 ||
                            event.bytes !== (pending.resultBytes ?? 0) ||
                            typeof event.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(event.sha256))
                            throw new PiWorkerFailure('worker_protocol');
                        pending.resultEnd = { bytes: event.bytes, sha256: event.sha256 };
                    }
                    continue;
                }
                if (record.tool) {
                    if (!pending.onTool || !Number.isSafeInteger(record.tool.id) || record.tool.id < 1 ||
                        typeof record.tool.name !== 'string' ||
                        record.tool.piCallIdHash !== undefined &&
                            !/^[a-f0-9]{64}$/u.test(record.tool.piCallIdHash) ||
                        record.tool.argumentError !== undefined && typeof record.tool.argumentError !== 'boolean')
                        throw new PiWorkerFailure('tool_reply_invalid');
                    if (record.tool.recoveryPreflight !== undefined &&
                        (record.tool.recoveryPreflight !== true || record.tool.name !== 'read' || !this.workSessionTools))
                        throw new PiWorkerFailure('tool_reply_invalid');
                    if (!offeredToolNames.has(record.tool.name) && !this.mcpToolNames.has(record.tool.name))
                        throw new PiWorkerFailure('model_tool_call_invalid');
                    if (record.tool.name === 'bash' && !this.workSessionTools)
                        throw new PiWorkerFailure('model_tool_call_invalid');
                    if (this.workSessionTools && !this.workSessionTools.has(record.tool.name) &&
                        !this.mcpToolNames.has(record.tool.name))
                        throw new PiWorkerFailure('model_tool_call_invalid');
                    if (this.workSessionTools && Object.hasOwn(piWorkSchemaHashes, record.tool.name) &&
                        (record.tool.contract?.revision !== WORK_TOOL_CATALOG_REVISION ||
                            record.tool.contract.piVersion !== WORK_PI_VERSION ||
                            record.tool.contract.schemaHash !== piWorkSchemaHashes[record.tool.name]))
                        throw new PiWorkerFailure('tool_reply_invalid');
                    if (this.seenToolIds.has(record.tool.id)) throw new PiWorkerFailure('tool_reply_duplicate');
                    this.seenToolIds.add(record.tool.id);
                    this.activeTools.set(record.tool.id, { requestId: record.id,
                        name: record.tool.name, startedAt: Date.now() });
                    if (process.env.DOPE_PI_CONTINUATION_TRACE === '1')
                        console.info('[dope-pi-continuation]', JSON.stringify({ at: new Date().toISOString(),
                            stage: 'broker-received', requestId: record.id, toolId: record.tool.id,
                            toolName: record.tool.name }));
                    const delivery = pending.onTool(record.tool).then(result => {
                        if (!this.pending.has(record.id)) return;
                        if (!result || typeof result !== 'object' ||
                            !['completed', 'failed', 'denied'].includes((result as { status?: string }).status ?? '') ||
                            typeof (result as { output?: unknown }).output !== 'string')
                            throw new PiWorkerFailure('tool_reply_invalid');
                        if (process.env.DOPE_PI_CONTINUATION_TRACE === '1')
                            console.info('[dope-pi-continuation]', JSON.stringify({ at: new Date().toISOString(),
                                stage: 'broker-completed', requestId: record.id, toolId: record.tool!.id,
                                status: (result as { status?: string })?.status,
                                outputBytes: Buffer.byteLength((result as { output?: string })?.output ?? '') }));
                        return this.request({ type: 'tool-result', requestId: record.id,
                            toolId: record.tool!.id, result }).then(ack => {
                            if (!ack || typeof ack !== 'object' ||
                                (ack as { received?: unknown }).received !== true ||
                                (ack as { requestId?: unknown }).requestId !== record.id ||
                                (ack as { toolId?: unknown }).toolId !== record.tool!.id)
                                throw new PiWorkerFailure('tool_reply_invalid');
                            this.lastConfirmed = { requestId: record.id, toolId: record.tool!.id,
                                toolName: record.tool!.name, outcome: (result as { status: string }).status };
                            this.activeTools.delete(record.tool!.id);
                        });
                    }, () => {
                        if (!this.pending.has(record.id)) return;
                        return this.request({ type: 'tool-result', requestId: record.id,
                            toolId: record.tool!.id, result: { status: 'failed', output: '' } }).then(ack => {
                            if (!ack || typeof ack !== 'object' ||
                                (ack as { received?: unknown }).received !== true ||
                                (ack as { requestId?: unknown }).requestId !== record.id ||
                                (ack as { toolId?: unknown }).toolId !== record.tool!.id)
                                throw new PiWorkerFailure('tool_reply_invalid');
                            this.lastConfirmed = { requestId: record.id, toolId: record.tool!.id,
                                toolName: record.tool!.name, outcome: 'failed' };
                            this.activeTools.delete(record.tool!.id);
                        });
                    }).catch(error => this.fail(error instanceof PiWorkerFailure ? error :
                        new PiWorkerFailure('tool_reply_delivery_failed')));
                    this.workToolDeliveries.add(delivery);
                    void delivery.finally(() => this.workToolDeliveries.delete(delivery));
                    continue;
                }
                if (record.event) {
                    if (record.event.type === 'work') {
                        const event = record.event;
                        if (!pending.onTool || !pending.onEvent || !Number.isSafeInteger(event.sequence) ||
                            event.sequence !== (pending.lastWorkSequence ?? 0) + 1 || event.sequence > 512 ||
                            Object.keys(event).some(key => !['type', 'sequence', 'kind', 'toolName', 'toolId', 'modelText', 'isError', 'aborted', 'text', 'truncated', 'messageId',
                                'reason', 'durationMs', 'tokensBeforeEstimate', 'tokensAfterEstimate', 'summaryBytes', 'summarizationTokensReported',
                                'observation', 'metric', 'requestIndex', 'measurement', 'inputTokens', 'outputTokens',
                                'outputBytes', 'attempt', 'patternChars', 'repeatedChars', 'contextId'].includes(key)) ||
                            !['agent_start', 'turn_start', 'turn_end', 'agent_end', 'agent_settled',
                                'tool_execution_start', 'tool_execution_end', 'reasoning', 'reasoning_omitted',
                                'compaction_succeeded', 'compaction_failed', 'message_accepted',
                                'context_request', 'context_request_compact', 'context_usage', 'context_omitted',
                                'overgeneration', 'repetition', 'context_reset'].includes(event.kind) ||
                            (event.kind === 'overgeneration' ?
                                !Number.isSafeInteger(event.durationMs) || event.durationMs! < 0 ||
                                !Number.isSafeInteger(event.outputBytes) || event.outputBytes! < 4_000 ||
                                ![1, 2].includes(event.attempt ?? 0) :
                                event.kind === 'repetition' ?
                                    !Number.isSafeInteger(event.durationMs) || event.durationMs! < 0 ||
                                    !Number.isSafeInteger(event.outputBytes) || event.outputBytes! < 1024 ||
                                    ![1, 2].includes(event.attempt ?? 0) ||
                                    !Number.isSafeInteger(event.patternChars) || event.patternChars! < 1 || event.patternChars! > 512 ||
                                    !Number.isSafeInteger(event.repeatedChars) ||
                                    event.repeatedChars !== Math.max(1024, event.patternChars! * 4) :
                                    event.outputBytes !== undefined || event.attempt !== undefined) ||
                            (event.kind !== 'repetition' &&
                                (event.patternChars !== undefined || event.repeatedChars !== undefined)) ||
                            (event.kind === 'context_reset' ?
                                typeof event.contextId !== 'string' ||
                                !/^[A-Za-z0-9-]{8,80}$/u.test(event.contextId) ||
                                event.contextId === this.workContextId : event.contextId !== undefined) ||
                            (event.kind === 'context_request' ? !validContextObservation(event.observation) ||
                                !validContextMetric(event.metric) || event.metric!.requestIndex !== event.observation!.requestIndex ||
                                event.metric!.contextId !== event.observation!.contextId :
                                event.kind === 'context_request_compact' ? event.observation !== undefined ||
                                    !validContextMetric(event.metric) :
                                    event.observation !== undefined || event.metric !== undefined) ||
                            (event.kind === 'context_usage' ? !Number.isSafeInteger(event.requestIndex) ||
                                event.requestIndex! < 1 || event.requestIndex! > 100_000 ||
                                !['provider-reported', 'unavailable'].includes(event.measurement ?? '') ||
                                ['inputTokens', 'outputTokens'].some(key => {
                                    const value = event[key as 'inputTokens' | 'outputTokens'];
                                    return value !== undefined && (!Number.isSafeInteger(value) || value < 0);
                                }) : event.requestIndex !== undefined || event.measurement !== undefined ||
                                event.inputTokens !== undefined || event.outputTokens !== undefined) ||
                            (event.kind === 'message_accepted' ?
                                typeof event.messageId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/u.test(event.messageId) :
                                event.messageId !== undefined) ||
                            (event.toolName !== undefined &&
                                (!WORK_TOOL_REGISTRY.some(tool => tool.id === event.toolName) &&
                                    event.toolName !== 'plan_submit' &&
                                    event.toolName !== 'archive_recall' &&
                                    event.toolName !== 'mcp_godot_server_info' ||
                                    !event.kind.startsWith('tool_execution_'))) ||
                            (event.kind.startsWith('tool_execution_') !== (event.toolName !== undefined)) ||
                            (event.toolId !== undefined || event.modelText !== undefined) &&
                                (event.kind !== 'tool_execution_end' || event.toolName !== 'find' ||
                                    !Number.isSafeInteger(event.toolId) || event.toolId! < 1 ||
                                    typeof event.modelText !== 'string' || Buffer.byteLength(event.modelText, 'utf8') > 100_000) ||
                            (event.kind === 'reasoning' ? typeof event.text !== 'string' ||
                                Buffer.byteLength(event.text, 'utf8') > 8000 ||
                                (event.truncated !== undefined && typeof event.truncated !== 'boolean') :
                                event.text !== undefined || event.truncated !== undefined) ||
                            (event.isError !== undefined && (event.kind !== 'tool_execution_end' || typeof event.isError !== 'boolean')) ||
                            (event.aborted !== undefined && (event.kind !== 'agent_settled' || typeof event.aborted !== 'boolean')) ||
                            (event.kind.startsWith('compaction_') ?
                                !['threshold', 'overflow', 'manual'].includes(event.reason ?? '') ||
                                ['durationMs', 'tokensBeforeEstimate', 'tokensAfterEstimate', 'summaryBytes',
                                    'summarizationTokensReported'].some(key => {
                                    const value = event[key as keyof PiWorkEvent];
                                    return value !== undefined && (typeof value !== 'number' ||
                                        !Number.isSafeInteger(value) || value < 0);
                                }) || event.kind === 'compaction_succeeded' &&
                                (event.durationMs === undefined || event.tokensBeforeEstimate === undefined ||
                                    event.summaryBytes === undefined) :
                                event.reason !== undefined ||
                                !['overgeneration', 'repetition'].includes(event.kind) && event.durationMs !== undefined ||
                                event.tokensBeforeEstimate !== undefined || event.tokensAfterEstimate !== undefined ||
                                event.summaryBytes !== undefined || event.summarizationTokensReported !== undefined))
                            throw new Error('Invalid Pi Work event');
                        pending.lastWorkSequence = event.sequence;
                        if (event.kind === 'context_reset') {
                            this.workContextId = event.contextId;
                            if (this.inferenceBinding) this.inferenceBinding.sessionId = event.contextId!;
                        }
                    } else if (record.event.type === 'reset' ?
                        Object.keys(record.event).length !== 1 : (record.event.type !== 'delta' &&
                        !(record.event.type === 'activity' &&
                            ['thinking', 'provisional'].includes(record.event.kind))) ||
                        typeof record.event.text !== 'string' || Buffer.byteLength(record.event.text, 'utf8') > 8192)
                        throw new Error('Invalid Pi stream event');
                    pending.onEvent?.(record.event);
                    continue;
                }
                if (record.ok) {
                    if (pending.expectsResultChunks) {
                        const data = record.data as { text?: unknown; novelText?: unknown;
                            novelBytes?: unknown; novelSha256?: unknown } | undefined;
                        const text = (pending.resultChunks ?? []).join('');
                        if (!pending.resultEnd || !data || data.text !== '' ||
                            pending.resultEnd.bytes !== Buffer.byteLength(text, 'utf8') ||
                            pending.resultEnd.sha256 !== createHash('sha256').update(text).digest('hex'))
                            throw new PiWorkerFailure('worker_protocol');
                        if (pending.previousText !== undefined) {
                            if (!text.startsWith(pending.previousText) || data.novelText !== '' ||
                                typeof data.novelBytes !== 'number' || typeof data.novelSha256 !== 'string')
                                throw new PiWorkerFailure('worker_protocol');
                            const novelText = text.slice(pending.previousText.length);
                            if (data.novelBytes !== Buffer.byteLength(novelText, 'utf8') ||
                                data.novelSha256 !== createHash('sha256').update(novelText).digest('hex'))
                                throw new PiWorkerFailure('continuation_result_invalid');
                            pending.resolve({ ...data, text, novelText });
                        } else if (data.novelText !== undefined || data.novelBytes !== undefined ||
                            data.novelSha256 !== undefined) throw new PiWorkerFailure('worker_protocol');
                        else pending.resolve({ ...data, text });
                    } else pending.resolve(record.data);
                }
                else pending.reject(record.errorCode && workerFailureCodes.has(record.errorCode) ?
                    new PiWorkerFailure(record.errorCode,
                        Number.isSafeInteger(record.httpStatus) && record.httpStatus! >= 400 &&
                        record.httpStatus! <= 599 ? record.httpStatus : undefined,
                        this.toolDetail(record.errorCode, record.lastToolReceipt, record,
                            record.httpStatus)) :
                    new PiWorkerFailure('worker_protocol'));
                this.pending.delete(record.id);
                clearTimeout(pending.timer);
            } catch (error) {
                this.fail(error instanceof PiWorkerFailure ? error : new PiWorkerFailure('worker_protocol'));
                return;
            }
        }
    }

    private acceptInference(record: { id: number; inference: { stage: string; inferenceId: number;
        sessionId?: string; endpoint?: string; modelId?: string; grant?: string; outcome?: string } }): void {
        const frame = record.inference;
        const binding = this.inferenceBinding;
        if (!this.admission || !this.pending.has(record.id) ||
            !Number.isSafeInteger(frame.inferenceId) || frame.inferenceId < 1 ||
            !binding?.connectionId || !binding.sessionId)
            throw new PiWorkerFailure('worker_protocol');
        if (frame.stage === 'admit') {
            const expected = `${binding.endpoint.replace(/\/$/u, '')}${binding.endpoint.endsWith('/v1') ? '' : '/v1'}/chat/completions`;
            if (this.inference.has(frame.inferenceId) || frame.sessionId !== binding.sessionId ||
                frame.endpoint !== expected || frame.modelId !== binding.modelId)
                throw new PiWorkerFailure('worker_protocol');
            const item = { requestId: record.id, grant: randomUUID(), abort: new AbortController() } as {
                requestId: number; grant: string; lease?: InferenceLease; abort: AbortController };
            this.inference.set(frame.inferenceId, item);
            void this.admission.acquire({ ownerId: binding.ownerId,
                requestId: `${record.id}:${frame.inferenceId}:${item.grant}`,
                connectionId: binding.connectionId, modelId: binding.modelId,
                priority: binding.priority, ...(binding.chatId ? { chatId: binding.chatId } : {}) },
                item.abort.signal).then(lease => {
                    if (this.inference.get(frame.inferenceId) !== item) {
                        this.admission?.settle(lease, 'uncertain'); return;
                    }
                    item.lease = lease;
                    this.child?.stdin.write(`${JSON.stringify({ id: record.id, type: 'inference-grant',
                        inferenceId: frame.inferenceId, grant: item.grant })}\n`);
                }, () => {
                    if (this.inference.get(frame.inferenceId) !== item) return;
                    this.inference.delete(frame.inferenceId);
                    this.child?.stdin.write(`${JSON.stringify({ id: record.id, type: 'inference-grant',
                        inferenceId: frame.inferenceId })}\n`);
                });
            return;
        }
        const item = this.inference.get(frame.inferenceId);
        if (frame.stage !== 'settle' || !item?.lease || item.requestId !== record.id ||
            item.grant !== frame.grant || !['verified', 'uncertain'].includes(frame.outcome ?? '') ||
            !this.admission.settle(item.lease, frame.outcome as 'verified' | 'uncertain'))
            throw new PiWorkerFailure('worker_protocol');
        this.inference.delete(frame.inferenceId);
    }

    private fail(error: Error): void {
        for (const item of this.inference.values()) {
            item.abort.abort();
            if (item.lease) this.admission?.settle(item.lease, 'uncertain');
        }
        this.inference.clear();
        if (error instanceof PiWorkerFailure && !error.toolFailure)
            error = new PiWorkerFailure(error.code, error.httpStatus, this.toolDetail(error.code));
        this.paused = undefined;
        for (const pending of this.pending.values()) {
            clearTimeout(pending.timer);
            pending.reject(error);
        }
        this.pending.clear();
        this.activeTools.clear();
        this.stdout = '';
        this.child?.kill();
        this.child = undefined;
    }

    dispose(): void { this.fail(new Error('Pi runtime disposed')); }

    private toolDetail(stage: PiWorkerFailureCode,
        workerReceipt?: PiToolFailureDetail['lastConfirmed'],
        frame?: { failureOrigin?: unknown; toolStarts?: unknown; toolAcknowledgements?: unknown;
            failedToolStart?: unknown; modelCallStage?: unknown; providerSubcause?: unknown;
            lastProviderResponseStatus?: unknown; providerUsage?: unknown },
        httpStatus?: number): PiToolFailureDetail {
        const active = this.activeTools.entries().next().value as
            [number, { requestId: number; name: string; startedAt: number }] | undefined;
        const lastConfirmed = workerReceipt && Number.isSafeInteger(workerReceipt.requestId) &&
            workerReceipt.requestId > 0 && Number.isSafeInteger(workerReceipt.toolId) &&
            workerReceipt.toolId > 0 && typeof workerReceipt.toolName === 'string' &&
            /^[a-z_]{1,64}$/u.test(workerReceipt.toolName) &&
            ['completed', 'failed', 'denied'].includes(workerReceipt.outcome) ?
            workerReceipt : this.lastConfirmed;
        const failed = frame?.failedToolStart;
        const failedToolStart = failed && typeof failed === 'object' && !Array.isArray(failed) &&
            boundedCount((failed as { ordinal?: unknown }).ordinal) &&
            (failed as { ordinal: number }).ordinal > 0 &&
            (frame?.toolStarts === undefined || boundedCount(frame.toolStarts) &&
                (failed as { ordinal: number }).ordinal <= frame.toolStarts) &&
            typeof (failed as { toolName?: unknown }).toolName === 'string' &&
            /^[a-z_]{1,64}$/u.test((failed as { toolName: string }).toolName) ?
            failed as PiToolFailureDetail['failedToolStart'] : undefined;
        const toolStarts = boundedCount(frame?.toolStarts) ? frame.toolStarts : undefined;
        const toolAcknowledgements = boundedCount(frame?.toolAcknowledgements) &&
            (toolStarts === undefined || frame.toolAcknowledgements <= toolStarts) ?
            frame.toolAcknowledgements : undefined;
        const usage = frame?.providerUsage;
        const providerUsage = Array.isArray(usage) && usage.length <= 256 &&
            usage.every((item, index) => item && typeof item === 'object' &&
                Object.keys(item).every(key => ['call', 'inputTokens', 'outputTokens',
                    'totalTokens', 'reasoningTokens'].includes(key)) && item.call === index + 1 &&
                boundedCount(item.totalTokens) && item.totalTokens > 0 &&
                ['inputTokens', 'outputTokens', 'reasoningTokens'].every(key =>
                    item[key] === undefined || boundedCount(item[key])) &&
                (item.reasoningTokens === undefined || item.outputTokens === undefined ||
                    item.reasoningTokens <= item.outputTokens)) ? usage as PiToolFailureDetail['providerUsage'] : undefined;
        return { stage, ...(active ? { toolId: active[0], requestId: active[1].requestId,
            toolName: active[1].name, elapsedMs: Math.min(1_800_000,
                Math.max(0, Date.now() - active[1].startedAt)) } : {}),
            ...(lastConfirmed ? { lastConfirmed } : {}),
            ...(failureOrigins.has(String(frame?.failureOrigin)) ?
                { failureOrigin: frame!.failureOrigin as PiToolFailureDetail['failureOrigin'] } : {}),
            ...(toolStarts !== undefined ? { toolStarts } : {}),
            ...(toolAcknowledgements !== undefined ? { toolAcknowledgements } : {}),
            ...(failedToolStart ? { failedToolStart } : {}),
            ...(['unknown', 'request', 'response_headers'].includes(String(frame?.modelCallStage)) ?
                { modelCallStage: frame!.modelCallStage as PiToolFailureDetail['modelCallStage'] } : {}),
            ...(['unknown', 'http', 'connection_or_stream', 'model_response'].includes(String(frame?.providerSubcause)) ?
                { providerSubcause: frame!.providerSubcause as PiToolFailureDetail['providerSubcause'] } : {}),
            ...(Number.isSafeInteger(frame?.lastProviderResponseStatus) &&
                Number(frame?.lastProviderResponseStatus) >= 100 && Number(frame?.lastProviderResponseStatus) <= 599 ?
                { lastProviderResponseStatus: frame!.lastProviderResponseStatus as number } : {}),
            ...(Number.isSafeInteger(httpStatus) && httpStatus! >= 400 && httpStatus! <= 599 ?
                { httpStatus } : {}),
            ...(providerUsage ? { providerUsage } : {}),
            // lastConfirmed describes a prior result, never proof that the failed attempt arrived.
            brokerResultAcknowledged: false };
    }
}

/** Injectable host factory. An unexpected exit fails current work; a new host is explicit. */
export class PiRuntimeFactory {
    private readonly hosts = new Set<PiRuntimeHost>();

    constructor(readonly admission: InferenceAdmission = new InferenceAdmission()) {}

    create(): PiRuntimeHost {
        const host = new PiRuntimeHost(resolvePiWorkerPath(), process.execPath, this.admission);
        this.hosts.add(host);
        return host;
    }

    release(host: PiRuntimeHost): void {
        host.dispose();
        this.hosts.delete(host);
    }

    dispose(): void {
        for (const host of this.hosts) host.dispose();
        this.hosts.clear();
    }
}
