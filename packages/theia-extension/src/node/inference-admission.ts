/** Backend admission for individual provider requests, never for a logical Chat or Work session. */
export interface InferenceIdentity {
    ownerId: string;
    requestId: string;
    connectionId: string;
    modelId: string;
    priority: 'interactive' | 'background';
    chatId?: string;
}

export interface InferenceLease { readonly identity: Readonly<InferenceIdentity>; readonly token: symbol }

interface Waiting {
    identity: Readonly<InferenceIdentity>;
    signal?: AbortSignal;
    resolve: (lease: InferenceLease) => void;
    reject: (error: Error) => void;
    abort: () => void;
}

export class InferenceAdmission {
    private capacity: 1 | 2;
    private readonly waiting: Waiting[] = [];
    private readonly active = new Map<symbol, { lease: InferenceLease; state: 'active' | 'uncertain' }>();
    private disposed = false;

    constructor(capacity: 1 | 2 = 1, private readonly maxQueue = 64) {
        if (![1, 2].includes(capacity) || !Number.isSafeInteger(maxQueue) || maxQueue < 1)
            throw new Error('Invalid inference admission limits');
        this.capacity = capacity;
    }

    acquire(identity: InferenceIdentity, signal?: AbortSignal): Promise<InferenceLease> {
        if (this.disposed) return Promise.reject(new Error('Inference admission disposed'));
        if (!identity || !['ownerId', 'requestId', 'connectionId', 'modelId'].every(key =>
            typeof identity[key as keyof InferenceIdentity] === 'string' &&
            (identity[key as keyof InferenceIdentity] as string).length > 0 &&
            (identity[key as keyof InferenceIdentity] as string).length <= 256) ||
            !['interactive', 'background'].includes(identity.priority) ||
            (identity.chatId !== undefined && (typeof identity.chatId !== 'string' ||
                !identity.chatId || identity.chatId.length > 256)))
            return Promise.reject(new Error('Invalid inference identity'));
        if (signal?.aborted) return Promise.reject(new Error('Inference request cancelled'));
        const copy = Object.freeze({ ...identity });
        if (this.waiting.some(item => this.sameRequest(item.identity, copy)) ||
            [...this.active.values()].some(item => this.sameRequest(item.lease.identity, copy)))
            return Promise.reject(new Error('Inference request already admitted or queued'));
        const canRunNow = this.active.size < this.capacity && (!copy.chatId ||
            ![...this.active.values()].some(item => item.lease.identity.chatId === copy.chatId));
        if (this.waiting.length >= this.maxQueue && !canRunNow)
            return Promise.reject(new Error('Inference queue full'));
        return new Promise((resolve, reject) => {
            const item: Waiting = { identity: copy, signal, resolve, reject,
                abort: () => {
                    const index = this.waiting.indexOf(item);
                    if (index < 0) return;
                    this.waiting.splice(index, 1);
                    signal?.removeEventListener('abort', item.abort);
                    reject(new Error('Inference request cancelled'));
                    this.drain();
                } };
            this.waiting.push(item);
            signal?.addEventListener('abort', item.abort, { once: true });
            if (signal?.aborted) item.abort();
            else this.drain();
        });
    }

    resize(capacity: 1 | 2): void {
        if (this.disposed || ![1, 2].includes(capacity)) throw new Error('Invalid inference capacity');
        this.capacity = capacity;
        this.drain();
    }

    /** Only a verified provider terminal result frees capacity. Abort, headers and worker exit do not. */
    settle(lease: InferenceLease, outcome: 'verified' | 'uncertain'): boolean {
        const entry = this.active.get(lease?.token);
        if (this.disposed || !entry || entry.lease !== lease || entry.state !== 'active' ||
            !['verified', 'uncertain'].includes(outcome)) return false;
        if (outcome === 'uncertain') entry.state = 'uncertain';
        else { this.active.delete(lease.token); this.drain(); }
        return true;
    }

    /** Explicit reconciliation requires independent proof that the provider request ended. */
    reconcile(lease: InferenceLease): boolean {
        const entry = this.active.get(lease?.token);
        if (this.disposed || !entry || entry.lease !== lease || entry.state !== 'uncertain') return false;
        this.active.delete(lease.token);
        this.drain();
        return true;
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        for (const item of this.waiting.splice(0)) {
            item.signal?.removeEventListener('abort', item.abort);
            item.reject(new Error('Inference admission disposed'));
        }
        // Active and uncertain requests remain occupied until the backend itself is gone.
    }

    get snapshot(): { capacity: number; occupied: number; queued: number; uncertain: number } {
        return { capacity: this.capacity, occupied: this.active.size, queued: this.waiting.length,
            uncertain: [...this.active.values()].filter(item => item.state === 'uncertain').length };
    }

    private sameRequest(a: InferenceIdentity, b: InferenceIdentity): boolean {
        return a.ownerId === b.ownerId && a.requestId === b.requestId;
    }

    private drain(): void {
        while (!this.disposed && this.active.size < this.capacity) {
            const occupiedChats = new Set([...this.active.values()].map(item => item.lease.identity.chatId).filter(Boolean));
            // Preserve FIFO within priority while allowing a different Chat to use free capacity.
            const eligible = this.waiting.map((item, index) => ({ item, index }))
                .filter(({ item }) => !item.identity.chatId || !occupiedChats.has(item.identity.chatId));
            const next = eligible.find(({ item }) => item.identity.priority === 'interactive') ?? eligible[0];
            if (!next) return;
            this.waiting.splice(next.index, 1);
            next.item.signal?.removeEventListener('abort', next.item.abort);
            const lease: InferenceLease = Object.freeze({ identity: next.item.identity, token: Symbol() });
            this.active.set(lease.token, { lease, state: 'active' });
            next.item.resolve(lease);
        }
    }
}
