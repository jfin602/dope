import { array, bounded, id, integer, record, select, timestamp } from './contracts';

export interface WorkStepDraftStep {
    title: string; task: string; context: string; rules: string; completion: string; provenance: string[];
}
export interface WorkStepDraft {
    id: string; revision: number; status: 'draft' | 'accepted' | 'rejected' | 'unavailable'; createdAt: string;
    projectKey: string; objective: string; taskText: string; taskHash: string;
    sourceFingerprint: string; sourceKind: 'git' | 'folder';
    connectionId: string; modelId: string; request: string; response: string;
    sources: { path: string; hash: string }[];
    usage: { measurement: 'provider-reported' | 'unavailable'; inputTokens?: number; outputTokens?: number };
    durationMs: number; steps: WorkStepDraftStep[]; error?: string;
}
const hash = (value: unknown): string => {
    if (typeof value !== 'string' || !/^[a-f0-9]{64}$/u.test(value)) throw new Error('Invalid Work draft hash');
    return value;
};
export function parseWorkStepDraftSteps(value: unknown, allowedSources: readonly string[]): WorkStepDraftStep[] {
    const optional = (value: unknown, max: number) => value === '' ? '' : bounded(value, max);
    const steps = array(value, 16, item => {
        const step = record(item, ['title', 'task', 'context', 'rules', 'completion', 'provenance']);
        const parsed = { title: bounded(step.title, 120), task: bounded(step.task, 1000),
            context: optional(step.context, 600), rules: optional(step.rules, 600),
            completion: bounded(step.completion, 400),
            provenance: array(step.provenance, 8, source => bounded(source, 512)) };
        if (!parsed.provenance.length || parsed.provenance.some(source => !allowedSources.includes(source)) ||
            !parsed.task.trim() || !parsed.completion.trim() ||
            new TextEncoder().encode(compileWorkStep(parsed)).byteLength > 2000)
            throw new Error('Invalid Work step fields or provenance');
        return parsed;
    });
    if (!steps.length) throw new Error('Draft must contain at least one Work step');
    return steps;
}
export function compileWorkStep(step: WorkStepDraftStep): string {
    return [step.title, `Task: ${step.task}`, ...(step.context ? [`Context: ${step.context}`] : []),
        ...(step.rules ? [`Rules: ${step.rules}`] : []), `Completion: ${step.completion}`,
        `Provenance: ${step.provenance.join(', ')}`].join('\n');
}
export function parseWorkStepDraft(value: unknown): WorkStepDraft {
    const x = record(value, ['id', 'revision', 'status', 'createdAt', 'projectKey', 'objective', 'taskText', 'taskHash',
        'sourceFingerprint', 'sourceKind', 'connectionId', 'modelId', 'request', 'response',
        'sources', 'usage', 'durationMs', 'steps', 'error']);
    const sources = array(x.sources, 24, item => {
        const source = record(item, ['path', 'hash']);
        return { path: bounded(source.path, 512), hash: hash(source.hash) };
    });
    const usage = record(x.usage, ['measurement', 'inputTokens', 'outputTokens']);
    const tokens = (n: unknown) => {
        if (n === undefined) return undefined;
        if (!Number.isSafeInteger(n) || (n as number) < 0) throw new Error('Invalid draft token count');
        return n as number;
    };
    const result: WorkStepDraft = {
        id: id(x.id), revision: integer(x.revision),
        status: select(x.status, ['draft', 'accepted', 'rejected', 'unavailable'] as const),
        createdAt: timestamp(x.createdAt), projectKey: hash(x.projectKey), objective: bounded(x.objective, 1000),
        taskText: bounded(x.taskText, 22000),
        taskHash: hash(x.taskHash), sourceFingerprint: hash(x.sourceFingerprint),
        sourceKind: select(x.sourceKind, ['git', 'folder'] as const),
        connectionId: id(x.connectionId), modelId: bounded(x.modelId, 200),
        request: bounded(x.request, 48000), response: x.response === '' ? '' : bounded(x.response, 48000), sources,
        usage: { measurement: select(usage.measurement, ['provider-reported', 'unavailable'] as const),
            ...(usage.inputTokens === undefined ? {} : { inputTokens: tokens(usage.inputTokens) }),
            ...(usage.outputTokens === undefined ? {} : { outputTokens: tokens(usage.outputTokens) }) },
        durationMs: integer(x.durationMs),
        steps: x.status === 'unavailable' && Array.isArray(x.steps) && !x.steps.length ? [] :
            parseWorkStepDraftSteps(x.steps, ['accepted task', ...sources.map(source => source.path)]),
        ...(x.error === undefined ? {} : { error: bounded(x.error, 300) })
    };
    if (['accepted', 'rejected'].includes(result.status) && result.revision === 0)
        throw new Error('Invalid Work draft revision');
    return result;
}
