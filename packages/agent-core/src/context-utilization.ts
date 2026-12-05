import type { WorkContextUtilization } from './contracts';

export interface ContextRequestMetric {
    requestIndex: number; contextId: string; at?: string; phase?: WorkContextUtilization['phase']; stepIndex?: number;
    contextWindow?: number; reservedOutputTokens?: number; effectiveInputLimit?: number;
}

/** Compact, provider-grounded history; request detail can be evicted independently. */
export function recordContextRequest(prior: readonly WorkContextUtilization[], request: ContextRequestMetric): WorkContextUtilization[] {
    const index = prior.findIndex(item => item.contextId === request.contextId);
    const current = index < 0 ? undefined : prior[index];
    const next: WorkContextUtilization = {
        contextId: request.contextId, phase: request.phase ?? current?.phase,
        stepIndex: request.stepIndex ?? current?.stepIndex,
        contextWindow: request.contextWindow ?? current?.contextWindow,
        reservedOutputTokens: request.reservedOutputTokens ?? current?.reservedOutputTokens,
        effectiveInputLimit: request.effectiveInputLimit ?? current?.effectiveInputLimit,
        observedRequests: (current?.observedRequests ?? 0) + 1,
        reportedRequests: current?.reportedRequests ?? 0,
        unavailableRequests: current?.unavailableRequests ?? 0,
        lastRequestIndex: request.requestIndex, lastAt: request.at, currentMeasurement: 'pending',
        highestInputTokens: current?.highestInputTokens, peakUtilization: current?.peakUtilization,
        peakFullUtilization: current?.peakFullUtilization, peakInputTokens: current?.peakInputTokens,
        peakRequestIndex: current?.peakRequestIndex, peakAt: current?.peakAt,
        peakEffectiveInputLimit: current?.peakEffectiveInputLimit, peakContextWindow: current?.peakContextWindow,
        minimumHeadroom: current?.minimumHeadroom, observedCompactions: current?.observedCompactions ?? 0,
        compactions: current?.compactions ?? []
    };
    return index < 0 ? [...prior, next] : prior.map((item, position) => position === index ? next : item);
}

export function recordContextUsage(prior: readonly WorkContextUtilization[], contextId: string,
    request: ContextRequestMetric, at: string, measurement: 'provider-reported' | 'unavailable',
    inputTokens?: number): WorkContextUtilization[] {
    const index = prior.findIndex(item => item.contextId === contextId);
    if (index < 0) return [...prior];
    const current = prior[index];
    const reported = measurement === 'provider-reported' && inputTokens !== undefined;
    const effective = request.effectiveInputLimit;
    const full = request.contextWindow;
    const utilization = reported && effective && effective > 0 ? 100 * inputTokens / effective : undefined;
    const fullUtilization = reported && full && full > 0 ? 100 * inputTokens / full : undefined;
    const establishesPeak = utilization !== undefined &&
        (current.peakUtilization === undefined || utilization > current.peakUtilization);
    const headroom = reported && effective !== undefined ? Math.max(0, effective - inputTokens) : undefined;
    const isCurrent = request.requestIndex === current.lastRequestIndex;
    const next: WorkContextUtilization = {
        ...current, reportedRequests: current.reportedRequests + (reported ? 1 : 0),
        unavailableRequests: current.unavailableRequests + (reported ? 0 : 1),
        ...(isCurrent ? { currentMeasurement: reported ? 'provider-reported' : 'unavailable',
            currentInputTokens: reported ? inputTokens : undefined } : {}),
        ...(reported ? { highestInputTokens: Math.max(current.highestInputTokens ?? 0, inputTokens) } : {}),
        ...(headroom === undefined ? {} : { minimumHeadroom: Math.min(current.minimumHeadroom ?? headroom, headroom) }),
        ...(establishesPeak ? { peakUtilization: utilization, peakFullUtilization: fullUtilization,
            peakInputTokens: inputTokens, peakRequestIndex: request.requestIndex, peakAt: at,
            peakEffectiveInputLimit: effective, peakContextWindow: full } : {})
    };
    return prior.map((item, position) => position === index ? next : item);
}
