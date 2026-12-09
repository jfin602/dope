import { randomUUID } from 'node:crypto';
import { InferenceAdmission, type InferenceIdentity } from './inference-admission';

/** One physical generation request. The caller returns only after a provider terminal proof. */
export async function admittedInference<T>(admission: InferenceAdmission | undefined,
    identity: Omit<InferenceIdentity, 'requestId'>, signal: AbortSignal | undefined,
    stillValid: () => boolean | Promise<boolean>, request: () => Promise<T>): Promise<T> {
    if (!admission) return request();
    const lease = await admission.acquire({ ...identity, requestId: randomUUID() }, signal);
    let verified = false;
    let dispatched = false;
    try {
        if (signal?.aborted || !await stillValid() || signal?.aborted)
            throw new Error('Queued inference source or model changed');
        dispatched = true;
        const result = await request();
        verified = true;
        return result;
    } finally { admission.settle(lease, verified || !dispatched ? 'verified' : 'uncertain'); }
}
