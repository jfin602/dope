import { bool, bounded, freeze, id, integer, projectPath, record, select, timestamp } from './contracts';

export const AGENT_TRANSCRIPT_VERSION = 1 as const;
export const AGENT_TRANSCRIPT_ENTRY_LIMIT = 2_000;
export const AGENT_TRANSCRIPT_PAGE_LIMIT = 100;
export const AGENT_TRANSCRIPT_BYTES_LIMIT = 64 * 1024 * 1024;
export const AGENT_TRANSCRIPT_RECORD_BYTES_LIMIT = 2 * 1024 * 1024;
export const PHASE_ARCHIVE_RECORD_LIMIT = 512;
export const PHASE_ARCHIVE_BYTES_LIMIT = 8 * 1024 * 1024;
export const PHASE_ARCHIVE_RECORD_BYTES_LIMIT = 16 * 1024;
export const PHASE_ARCHIVE_QUERY_LIMIT = 50;
export const PHASE_ARCHIVE_EXCERPT_BYTES_LIMIT = 8 * 1024;

export type PhaseArchivePhase = 'research-planning' | 'implementation' | 'verification' |
    'research' | 'planning';
export type PhaseArchiveKind = 'instruction' | 'tool-result' | 'finding' | 'decision' | 'plan' |
    'failure' | 'validation' | 'status';
export interface PhaseArchiveInput {
    recordId: string; eventId: string; phase: PhaseArchivePhase; sharedWithPlanning?: boolean;
    stepId?: string; contextId?: string; kind: PhaseArchiveKind;
    provenance: 'developer' | 'broker' | 'model-visible' | 'validator' | 'work';
    path?: string; sourceRevision?: string; sourceHash?: string; effectId?: string;
    excerpt?: string; omitted?: 'protected' | 'unavailable' | 'oversized' | 'not-captured';
    essential: boolean; at: string;
}
export interface PhaseArchiveRecord extends PhaseArchiveInput {
    version: 1; runId: string; taskId: string; projectId?: string; rootHash: string; sequence: number;
}

/** Archive text is always redacted before persistence; essential evidence cannot be clipped. */
export function preparePhaseArchiveExcerpt(value: string | undefined, essential: boolean):
    { excerpt?: string; omitted?: 'oversized' | 'protected' } {
    if (value === undefined) return {};
    const result = clean(value, PHASE_ARCHIVE_EXCERPT_BYTES_LIMIT);
    const redacted = result.text !== value && !result.truncated;
    if (essential && (result.truncated || redacted)) throw new Error('Essential phase archive evidence cannot be retained');
    return { excerpt: result.text, ...(result.truncated ? { omitted: 'oversized' as const } :
        redacted ? { omitted: 'protected' as const } : {}) };
}

export function preparePhaseArchiveRecord(owner: { runId: string; taskId: string; projectId?: string; rootHash: string },
    sequence: number, input: PhaseArchiveInput): PhaseArchiveRecord {
    const phase = select(input.phase, ['research-planning', 'implementation', 'verification',
        'research', 'planning'] as const);
    const kind = select(input.kind, ['instruction', 'tool-result', 'finding', 'decision', 'plan',
        'failure', 'validation', 'status'] as const);
    const provenance = select(input.provenance, ['developer', 'broker', 'model-visible', 'validator', 'work'] as const);
    if (input.sharedWithPlanning && phase !== 'research' ||
        phase !== 'verification' && !input.contextId ||
        phase === 'implementation' && !input.stepId ||
        input.omitted && input.essential ||
        input.excerpt === undefined && !input.omitted ||
        input.path && !(input.sourceHash || input.sourceRevision || input.effectId))
        throw new Error('Invalid or incomplete phase archive evidence');
    const excerpt = preparePhaseArchiveExcerpt(input.excerpt, input.essential);
    if (input.omitted && excerpt.omitted && input.omitted !== excerpt.omitted)
        throw new Error('Conflicting phase archive omission');
    if (!/^[a-f0-9]{64}$/u.test(owner.rootHash) ||
        input.sourceHash !== undefined && !/^[a-f0-9]{64}$/u.test(input.sourceHash))
        throw new Error('Invalid phase archive hash');
    return freeze({ version: 1, runId: id(owner.runId), taskId: id(owner.taskId),
        ...(owner.projectId === undefined ? {} : { projectId: id(owner.projectId) }),
        rootHash: owner.rootHash, sequence: integer(sequence, PHASE_ARCHIVE_RECORD_LIMIT),
        recordId: id(input.recordId), eventId: id(input.eventId), phase,
        ...(input.sharedWithPlanning ? { sharedWithPlanning: true } : {}),
        ...(input.stepId === undefined ? {} : { stepId: id(input.stepId) }),
        ...(input.contextId === undefined ? {} : { contextId: id(input.contextId) }),
        kind, provenance,
        ...(input.path === undefined ? {} : { path: projectPath(input.path) }),
        ...(input.sourceRevision === undefined ? {} : { sourceRevision: id(input.sourceRevision) }),
        ...(input.sourceHash === undefined ? {} : { sourceHash: input.sourceHash }),
        ...(input.effectId === undefined ? {} : { effectId: id(input.effectId) }),
        ...(excerpt.excerpt === undefined ? {} : { excerpt: excerpt.excerpt }),
        ...(input.omitted === undefined && excerpt.omitted === undefined ? {} : { omitted: select(input.omitted ?? excerpt.omitted,
            ['protected', 'unavailable', 'oversized', 'not-captured'] as const) }),
        essential: bool(input.essential), at: timestamp(input.at) });
}

export function parsePhaseArchiveRecord(value: unknown): PhaseArchiveRecord {
    const x = record(value, ['version', 'runId', 'taskId', 'projectId', 'rootHash', 'sequence', 'recordId',
        'eventId', 'phase', 'sharedWithPlanning', 'stepId', 'contextId', 'kind', 'provenance', 'path',
        'sourceRevision', 'sourceHash', 'effectId', 'excerpt', 'omitted', 'essential', 'at']);
    if (x.version !== 1) throw new Error('Unsupported phase archive record');
    const { version: _version, runId, taskId, projectId, rootHash, sequence, ...input } = x;
    const parsed = preparePhaseArchiveRecord({ runId: runId as string, taskId: taskId as string,
        projectId: projectId as string | undefined, rootHash: rootHash as string },
        sequence as number, input as unknown as PhaseArchiveInput);
    if (JSON.stringify(parsed) !== JSON.stringify(x)) throw new Error('Invalid phase archive record');
    return parsed;
}

export interface WorkContextObservation {
    requestIndex: number; contextId: string; stepIndex?: number; requestBytes: number;
    counts: Record<string, number>;
    details?: { category: string; bytes: number; identity: string; text?: string;
        truncated?: boolean; omitted?: 'protected' | 'not-captured' }[];
    detailsTruncated?: boolean;
    cardBytes: number; cardHash?: string; cardText?: string; cardTruncated?: boolean;
    sources?: string[]; knowledgeText?: string; contextWindow: number;
    contextWindowSource?: 'sealed-loaded-model'; effectiveInputLimit?: number;
    effectiveInputLimitSource?: 'outgoing-generation-reserve';
    reservedOutputTokens?: number; overheadMs: number;
}

export type AgentTranscriptInput =
    | { kind: 'message'; at: string; text: string; truncated?: boolean; verbatim?: boolean }
    | { kind: 'reasoning'; at: string; text: string; verbatim?: boolean }
    | { kind: 'work'; at: string; toolId: string; toolName: string; phase: WorkPhase;
        detail?: string; stage?: string; code?: string; brokerInvoked?: boolean; effectExecuted?: boolean }
    | { kind: 'work-model-result'; at: string; toolId: string; text: string }
    | { kind: 'command-start'; at: string; commandId: string; command: string; cwd?: string }
    | { kind: 'command-finish'; at: string; commandId: string; status: 'completed' | 'failed' | 'cancelled' | 'interrupted';
        exitCode?: number; durationMs?: number; stdout?: string; stderr?: string; output?: string;
        stdoutTruncated?: boolean; stderrTruncated?: boolean; outputTruncated?: boolean }
    | { kind: 'marker'; at: string; code: 'run-started' | 'run-ended' | 'observation-omitted' | 'context-omitted' }
    | { kind: 'context'; at: string; observation: WorkContextObservation }
    | { kind: 'context-usage'; at: string; requestIndex: number;
        measurement: 'provider-reported' | 'unavailable'; inputTokens?: number; outputTokens?: number };

export type AgentTranscriptEntry =
    | { version: 1; runId: string; sequence: number; at: string; kind: 'message'; text: string; truncated: boolean; verbatim?: boolean }
    | { version: 1; runId: string; sequence: number; at: string; kind: 'reasoning'; text: string; truncated: boolean; verbatim?: boolean }
    | { version: 1; runId: string; sequence: number; at: string; kind: 'work'; toolId: string; toolName: string;
        phase: WorkPhase; detail?: string; stage?: string; code?: string; brokerInvoked?: boolean; effectExecuted?: boolean }
    | { version: 1; runId: string; sequence: number; at: string; kind: 'work-model-result'; toolId: string; text: string }
    | { version: 1; runId: string; sequence: number; at: string; kind: 'command'; commandId: string;
        command: string; commandTruncated: boolean; cwd?: string; status: 'running' | 'completed' | 'failed' | 'cancelled' | 'interrupted';
        completedSequence?: number; exitCode?: number; durationMs?: number; stdout?: string; stderr?: string; output?: string;
        stdoutTruncated?: boolean; stderrTruncated?: boolean; outputTruncated?: boolean }
    | { version: 1; runId: string; sequence: number; at: string; kind: 'marker';
        code: 'run-started' | 'run-ended' | 'transcript-incomplete' | 'observation-omitted' | 'context-omitted' }
    | { version: 1; runId: string; sequence: number; at: string; kind: 'context'; observation: WorkContextObservation }
    | { version: 1; runId: string; sequence: number; at: string; kind: 'context-usage'; requestIndex: number;
        measurement: 'provider-reported' | 'unavailable'; inputTokens?: number; outputTokens?: number };

export type AgentTranscriptRecord = AgentTranscriptEntry | {
    version: 1; runId: string; sequence: number; at: string; kind: 'command-finish'; commandId: string;
    status: 'completed' | 'failed' | 'cancelled' | 'interrupted'; exitCode?: number; durationMs?: number;
    stdout?: string; stderr?: string; output?: string;
    stdoutTruncated?: boolean; stderrTruncated?: boolean; outputTruncated?: boolean;
};

export type WorkPhase = 'requested' | 'validating' | 'executing' | 'completed' | 'failed' | 'recoverable' | 'denied' | 'cancelled' | 'interrupted';
const workPhases = ['requested', 'validating', 'executing', 'completed', 'failed', 'recoverable', 'denied', 'cancelled', 'interrupted'] as const;

export interface AgentTranscriptStorage {
    appendTranscript(root: string, runId: string, input: AgentTranscriptInput): Promise<{
        recorded: boolean; incomplete: boolean; sequence: number }>;
    readTranscript(root: string, runId: string, afterSequence: number, limit: number): Promise<{
        state: 'recorded' | 'not-recorded'; entries: AgentTranscriptEntry[];
        nextSequence: number; hasMore: boolean; incomplete: boolean }>;
}

const sensitive = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]{16,}|AKIA[A-Z0-9]{16})\b|\b(?:access[_-]?token|refresh[_-]?token|id[_-]?token|api[_-]?key|authorization|password|secret)\s*[:=]\s*\S+|\b[A-Z][A-Z0-9_]*(?:API_KEY|TOKEN|PASSWORD|SECRET)\s*=\s*\S+|\bBearer\s+[A-Za-z0-9._~-]{8,}|(?:^|[\s"'(])(?:\/[A-Za-z0-9._~-]+\/[^\s"')]+|[A-Za-z]:\\Users\\[^\s"')]+)/giu;

function clean(value: unknown, max: number): { text: string; truncated: boolean } {
    if (typeof value !== 'string' || value.length > max * 16) throw new Error('Invalid transcript text');
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value) ||
        /<think(?:\s[^>]*)?>|<\/think>|^\s*(?:hidden reasoning|chain of thought)\s*:/imu.test(value) ||
        /^\s*\{[^\n]{0,256}"(?:jsonrpc|method|params)"\s*:/u.test(value) ||
        (value.match(/^\s*[A-Za-z_][A-Za-z0-9_]*=\S+/gmu)?.length ?? 0) >= 3)
        throw new Error('Unsafe transcript content');
    const redacted = value.replace(sensitive, '[redacted]');
    const encoder = new TextEncoder();
    let text = '';
    let bytes = 0;
    for (const character of redacted) {
        const size = encoder.encode(character).length;
        if (bytes + size > max) break;
        bytes += size;
        text += character;
    }
    return { text, truncated: text.length !== redacted.length };
}

function safe(value: unknown, max: number, allowEmpty = false): string {
    if (allowEmpty && value === '') return '';
    const text = bounded(value, max, 'transcript text');
    if (clean(text, max).text !== text) throw new Error('Unsafe transcript text');
    return text;
}

function contextObservation(value: unknown): WorkContextObservation {
    const x = record(value, ['requestIndex', 'contextId', 'stepIndex', 'requestBytes', 'counts',
        'cardBytes', 'cardHash', 'cardText', 'cardTruncated', 'sources', 'knowledgeText', 'contextWindow', 'overheadMs',
        'details', 'detailsTruncated', 'contextWindowSource', 'effectiveInputLimit', 'effectiveInputLimitSource', 'reservedOutputTokens']);
    const oldKeys = ['instructions', 'tools', 'history', 'knowledge', 'card', 'other'];
    const newKeys = ['systemInstructions', 'projectInstructions', 'originalTask', 'userMessages',
        'toolDefinitions', 'assistantResponses', 'reasoning', 'toolCalls', 'toolResults', 'workCard',
        'carriedKnowledge', 'oldContext', 'recalledContext', 'compactionSummary', 'requestMetadata', 'unclassified'];
    const c = record(x.counts, [...oldKeys, 'recall', ...newKeys]);
    const keys = Object.keys(c);
    if (!(oldKeys.every(key => keys.includes(key)) && keys.every(key => [...oldKeys, 'recall'].includes(key)) ||
        (newKeys.every(key => keys.includes(key)) && keys.length === newKeys.length ||
            newKeys.filter(key => key !== 'oldContext').every(key => keys.includes(key)) &&
            keys.length === newKeys.length - 1)))
        throw new Error('Invalid Work context categories');
    const counts = Object.fromEntries(Object.entries(c).map(([key, value]) => [key, integer(value)]));
    const details = x.details === undefined ? undefined : (Array.isArray(x.details) && x.details.length <= 48 ?
        x.details.map(item => {
            const d = record(item, ['category', 'bytes', 'identity', 'text', 'truncated', 'omitted']);
            if (!newKeys.includes(d.category as string) ||
                (d.text === undefined) === (d.omitted === undefined)) throw new Error('Invalid context detail');
            return { category: d.category as string, bytes: integer(d.bytes), identity: safe(d.identity, 160),
                ...(d.text === undefined ? { omitted: select(d.omitted, ['protected', 'not-captured'] as const) } :
                    { text: safe(d.text, 700, true), truncated: bool(d.truncated) }) };
        }) : (() => { throw new Error('Invalid context details'); })());
    const requestBytes = integer(x.requestBytes);
    if (integer(x.requestIndex, 64) < 1 || Object.values(counts).reduce((sum, count) => sum + count, 0) > requestBytes ||
        x.effectiveInputLimitSource !== undefined && x.effectiveInputLimit === undefined ||
        details && (details.reduce((sum, detail) => sum + detail.bytes, 0) > requestBytes ||
            details.some(detail => detail.bytes > counts[detail.category])) ||
        x.stepIndex !== undefined && integer(x.stepIndex, 15) < 0 ||
        x.cardBytes === 0 && (x.cardHash !== undefined || x.cardText !== undefined || x.sources !== undefined) ||
        x.cardBytes !== 0 && (typeof x.cardHash !== 'string' || !/^[a-f0-9]{64}$/u.test(x.cardHash) ||
            typeof x.cardText !== 'string' || x.cardTruncated === undefined || !Array.isArray(x.sources) ||
            x.sources.length > 32))
        throw new Error('Invalid Work context observation');
    return { requestIndex: x.requestIndex as number, contextId: id(x.contextId),
        ...(x.stepIndex === undefined ? {} : { stepIndex: x.stepIndex as number }), requestBytes, counts,
        cardBytes: integer(x.cardBytes),
        ...(x.cardHash === undefined ? {} : { cardHash: x.cardHash as string,
            cardText: safe(x.cardText, 32_000, true), cardTruncated: bool(x.cardTruncated),
            sources: (x.sources as unknown[]).map(item => safe(item, 600)) }),
        ...(x.knowledgeText === undefined ? {} : { knowledgeText: safe(x.knowledgeText, 2048) }),
        ...(details === undefined ? {} : { details }),
        ...(x.detailsTruncated === undefined ? {} : { detailsTruncated: bool(x.detailsTruncated) }),
        contextWindow: integer(x.contextWindow),
        ...(x.contextWindowSource === undefined ? {} :
            { contextWindowSource: select(x.contextWindowSource, ['sealed-loaded-model'] as const) }),
        ...(x.effectiveInputLimit === undefined ? {} : { effectiveInputLimit: integer(x.effectiveInputLimit) }),
        ...(x.effectiveInputLimitSource === undefined ? {} :
            { effectiveInputLimitSource: select(x.effectiveInputLimitSource, ['outgoing-generation-reserve'] as const) }),
        ...(x.reservedOutputTokens === undefined ? {} : { reservedOutputTokens: integer(x.reservedOutputTokens) }),
        overheadMs: integer(x.overheadMs) };
}

export function prepareAgentTranscriptRecord(runId: string, sequence: number, input: AgentTranscriptInput): AgentTranscriptRecord {
    const base = { version: AGENT_TRANSCRIPT_VERSION, runId: id(runId), sequence: integer(sequence, AGENT_TRANSCRIPT_ENTRY_LIMIT), at: timestamp(input.at) };
    let result: AgentTranscriptRecord;
    switch (input.kind) {
        case 'reasoning': {
            record(input, ['kind', 'at', 'text', 'verbatim']);
            const verbatim = input.verbatim === true;
            const { text, truncated } = verbatim ? { text: bounded(input.text, 2_000, 'reasoning text'), truncated: false } :
                clean(input.text, 2_000);
            if (!text) throw new Error('Empty transcript reasoning');
            result = { ...base, kind: 'reasoning', text, truncated, ...(verbatim ? { verbatim: true } : {}) }; break;
        }
        case 'work': {
            record(input, ['kind', 'at', 'toolId', 'toolName', 'phase', 'detail', 'stage', 'code', 'brokerInvoked', 'effectExecuted']);
            result = { ...base, kind: 'work', toolId: id(input.toolId), toolName: safe(input.toolName, 64),
                phase: select(input.phase, workPhases),
                ...(input.detail === undefined ? {} : { detail: bounded(input.detail, 200_000, 'work detail') }),
                ...(input.stage === undefined ? {} : { stage: safe(input.stage, 64) }),
                ...(input.code === undefined ? {} : { code: safe(input.code, 64) }),
                ...(input.brokerInvoked === undefined ? {} : { brokerInvoked: bool(input.brokerInvoked) }),
                ...(input.effectExecuted === undefined ? {} : { effectExecuted: bool(input.effectExecuted) }) }; break;
        }
        case 'work-model-result':
            record(input, ['kind', 'at', 'toolId', 'text']);
            result = { ...base, kind: 'work-model-result', toolId: id(input.toolId),
                text: bounded(input.text, 100_000, 'work model result') }; break;
        case 'message': {
            record(input, ['kind', 'at', 'text', 'truncated', 'verbatim']);
            const verbatim = input.verbatim === true;
            const { text, truncated } = verbatim ? { text: bounded(input.text, 300_000, 'message text'), truncated: false } :
                clean(input.text, 12_000);
            if (!text) throw new Error('Empty transcript message');
            result = { ...base, kind: 'message', text,
                truncated: truncated || (input.truncated === undefined ? false : bool(input.truncated)),
                ...(verbatim ? { verbatim: true } : {}) }; break;
        }
        case 'command-start': {
            record(input, ['kind', 'at', 'commandId', 'command', 'cwd']);
            const { text, truncated } = clean(input.command, 2_000);
            if (!text) throw new Error('Empty transcript command');
            result = { ...base, kind: 'command', commandId: id(input.commandId), command: text, commandTruncated: truncated,
                ...(input.cwd === undefined ? {} : { cwd: projectPath(input.cwd, true) }), status: 'running' }; break;
        }
        case 'command-finish': {
            record(input, ['kind', 'at', 'commandId', 'status', 'exitCode', 'durationMs', 'stdout', 'stderr', 'output',
                'stdoutTruncated', 'stderrTruncated', 'outputTruncated']);
            const stdout = input.stdout === undefined ? undefined : clean(input.stdout, 4_000);
            const stderr = input.stderr === undefined ? undefined : clean(input.stderr, 4_000);
            const output = input.output === undefined ? undefined : clean(input.output, 4_000);
            if ((input.stdoutTruncated !== undefined && input.stdout === undefined) ||
                (input.stderrTruncated !== undefined && input.stderr === undefined) ||
                (input.outputTruncated !== undefined && input.output === undefined)) throw new Error('Invalid transcript output flags');
            result = { ...base, kind: 'command-finish', commandId: id(input.commandId),
                status: select(input.status, ['completed', 'failed', 'cancelled', 'interrupted'] as const),
                ...(input.exitCode === undefined ? {} : { exitCode: integer(input.exitCode, 255) }),
                ...(input.durationMs === undefined ? {} : { durationMs: integer(input.durationMs) }),
                ...(stdout === undefined ? {} : { stdout: stdout.text, stdoutTruncated: stdout.truncated || input.stdoutTruncated === true }),
                ...(stderr === undefined ? {} : { stderr: stderr.text, stderrTruncated: stderr.truncated || input.stderrTruncated === true }),
                ...(output === undefined ? {} : { output: output.text, outputTruncated: output.truncated || input.outputTruncated === true }) }; break;
        }
        case 'marker':
            record(input, ['kind', 'at', 'code']);
            result = { ...base, kind: 'marker', code: select(input.code, ['run-started', 'run-ended', 'observation-omitted', 'context-omitted'] as const) }; break;
        case 'context':
            record(input, ['kind', 'at', 'observation']);
            result = { ...base, kind: 'context', observation: contextObservation(input.observation) }; break;
        case 'context-usage':
            record(input, ['kind', 'at', 'requestIndex', 'measurement', 'inputTokens', 'outputTokens']);
            result = { ...base, kind: 'context-usage', requestIndex: integer(input.requestIndex, 64),
                measurement: select(input.measurement, ['provider-reported', 'unavailable'] as const),
                ...(input.inputTokens === undefined ? {} : { inputTokens: integer(input.inputTokens) }),
                ...(input.outputTokens === undefined ? {} : { outputTokens: integer(input.outputTokens) }) }; break;
        default: throw new Error('Invalid transcript kind');
    }
    return parseAgentTranscriptRecord(result);
}

export function parseAgentTranscriptRecord(value: unknown): AgentTranscriptRecord {
    const common = record(value, ['version', 'runId', 'sequence', 'at', 'kind', 'text', 'truncated', 'verbatim', 'toolId', 'toolName', 'phase', 'detail', 'stage', 'brokerInvoked', 'effectExecuted', 'commandId', 'command', 'commandTruncated',
        'cwd', 'status', 'completedSequence', 'exitCode', 'durationMs', 'stdout', 'stderr', 'output',
        'stdoutTruncated', 'stderrTruncated', 'outputTruncated', 'code', 'observation', 'requestIndex',
        'measurement', 'inputTokens', 'outputTokens']);
    if (common.version !== AGENT_TRANSCRIPT_VERSION) throw new Error('Unsupported transcript version');
    const base = { version: AGENT_TRANSCRIPT_VERSION, runId: id(common.runId),
        sequence: integer(common.sequence, AGENT_TRANSCRIPT_ENTRY_LIMIT), at: timestamp(common.at) };
    if (!base.sequence) throw new Error('Invalid transcript sequence');
    const kind = select(common.kind, ['message', 'reasoning', 'work', 'work-model-result', 'command', 'command-finish', 'marker',
        'context', 'context-usage'] as const);
    const allowed = {
        message: ['version', 'runId', 'sequence', 'at', 'kind', 'text', 'truncated', 'verbatim'],
        reasoning: ['version', 'runId', 'sequence', 'at', 'kind', 'text', 'truncated', 'verbatim'],
        work: ['version', 'runId', 'sequence', 'at', 'kind', 'toolId', 'toolName', 'phase', 'detail', 'stage', 'code', 'brokerInvoked', 'effectExecuted'],
        'work-model-result': ['version', 'runId', 'sequence', 'at', 'kind', 'toolId', 'text'],
        command: ['version', 'runId', 'sequence', 'at', 'kind', 'commandId', 'command', 'commandTruncated', 'cwd', 'status'],
        'command-finish': ['version', 'runId', 'sequence', 'at', 'kind', 'commandId', 'status', 'exitCode', 'durationMs',
            'stdout', 'stderr', 'output', 'stdoutTruncated', 'stderrTruncated', 'outputTruncated'],
        marker: ['version', 'runId', 'sequence', 'at', 'kind', 'code'],
        context: ['version', 'runId', 'sequence', 'at', 'kind', 'observation'],
        'context-usage': ['version', 'runId', 'sequence', 'at', 'kind', 'requestIndex', 'measurement', 'inputTokens', 'outputTokens']
    } as const;
    record(value, allowed[kind]);
    if (kind === 'message') {
        const verbatim = common.verbatim === true;
        const text = verbatim ? bounded(common.text, 300_000, 'message text') : safe(common.text, 12_000);
        if (!text) throw new Error('Empty transcript message');
        return freeze({ ...base, kind, text, truncated: bool(common.truncated), ...(verbatim ? { verbatim: true } : {}) });
    }
    if (kind === 'reasoning') {
        const verbatim = common.verbatim === true;
        const text = verbatim ? bounded(common.text, 2_000, 'reasoning text') : safe(common.text, 2_000);
        if (!text) throw new Error('Empty transcript reasoning');
        return freeze({ ...base, kind, text, truncated: bool(common.truncated), ...(verbatim ? { verbatim: true } : {}) });
    }
    if (kind === 'work') return freeze({ ...base, kind,
        toolId: id(common.toolId), toolName: safe(common.toolName, 64), phase: select(common.phase, workPhases),
        ...(common.detail === undefined ? {} : { detail: bounded(common.detail, 200_000, 'work detail') }),
        ...(common.stage === undefined ? {} : { stage: safe(common.stage, 64) }),
        ...(common.code === undefined ? {} : { code: safe(common.code, 64) }),
        ...(common.brokerInvoked === undefined ? {} : { brokerInvoked: bool(common.brokerInvoked) }),
        ...(common.effectExecuted === undefined ? {} : { effectExecuted: bool(common.effectExecuted) }) });
    if (kind === 'work-model-result') return freeze({ ...base, kind, toolId: id(common.toolId),
        text: bounded(common.text, 100_000, 'work model result') });
    if (kind === 'marker') return freeze({ ...base, kind, code: select(common.code, ['run-started', 'run-ended', 'transcript-incomplete', 'observation-omitted', 'context-omitted'] as const) });
    if (kind === 'context') return freeze({ ...base, kind, observation: contextObservation(common.observation) });
    if (kind === 'context-usage') return freeze({ ...base, kind, requestIndex: integer(common.requestIndex, 64),
        measurement: select(common.measurement, ['provider-reported', 'unavailable'] as const),
        ...(common.inputTokens === undefined ? {} : { inputTokens: integer(common.inputTokens) }),
        ...(common.outputTokens === undefined ? {} : { outputTokens: integer(common.outputTokens) }) });
    const commandId = id(common.commandId);
    if (kind === 'command') {
        if (common.status !== 'running') throw new Error('Invalid transcript command start');
        const command = safe(common.command, 2_000);
        if (!command) throw new Error('Empty transcript command');
        return freeze({ ...base, kind, commandId, command, commandTruncated: bool(common.commandTruncated),
            ...(common.cwd === undefined ? {} : { cwd: projectPath(common.cwd, true) }), status: 'running' });
    }
    if ((common.stdoutTruncated !== undefined && common.stdout === undefined) ||
        (common.stderrTruncated !== undefined && common.stderr === undefined) ||
        (common.outputTruncated !== undefined && common.output === undefined)) throw new Error('Invalid transcript output flags');
    return freeze({ ...base, kind, commandId,
        status: select(common.status, ['completed', 'failed', 'cancelled', 'interrupted'] as const),
        ...(common.exitCode === undefined ? {} : { exitCode: integer(common.exitCode, 255) }),
        ...(common.durationMs === undefined ? {} : { durationMs: integer(common.durationMs) }),
        ...(common.stdout === undefined ? {} : { stdout: safe(common.stdout, 4_000, true), stdoutTruncated: bool(common.stdoutTruncated) }),
        ...(common.stderr === undefined ? {} : { stderr: safe(common.stderr, 4_000, true), stderrTruncated: bool(common.stderrTruncated) }),
        ...(common.output === undefined ? {} : { output: safe(common.output, 4_000, true), outputTruncated: bool(common.outputTruncated) }) });
}
