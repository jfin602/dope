import assert from 'node:assert/strict';
import test from 'node:test';
import { AgentExecutionRuntime } from '../../packages/theia-extension/lib/node/agent-execution-runtime.js';

for (const order of ['before', 'during'] as const) for (const mode of ['direct', 'isolated'] as const)
test(`Terminal ${order} settlement retains ${mode} snapshot and signals once`, async () => {
    let session: any = { id: 'session', status: 'running', revision: 0, messages: [] };
    let release!: () => void;
    let entered!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const saving = new Promise<void>(resolve => { entered = resolve; });
    const revisions: number[] = [];
    const store: any = {
        async readWorkSession() { return { ...session }; },
        async saveWorkCandidateSnapshot() {
            entered();
            if (order === 'during') await held;
            return { id: 'snapshot', runId: 'run', sequence: 1,
                fingerprint: 'f'.repeat(64), deltaHash: 'd'.repeat(64) };
        },
        async updateWorkSession(_root: string, expected: any, next: any) {
            assert.equal(expected.revision, session.revision);
            assert.equal(next.revision, session.revision + 1);
            session = next; revisions.push(next.revision);
            return next;
        }
    };
    const runtime: any = new AgentExecutionRuntime(store, {} as any, {} as any, new Map());
    let signals = 0;
    const active: any = { root: '/fixture', workSessionId: 'session', run: { id: 'run' },
        workspace: { root: '/candidate', async assertActiveBasis() {},
            async delta() { return { effects: mode === 'direct' ? [{ path: 'src/a.ts' }] : [] }; },
            async fingerprint() { return 'f'.repeat(64); } },
        handle: { finishWorkSession() { signals++; } }, tail: Promise.resolve(),
        stopping: false, denied: false };
    runtime.active.set('/fixture', active);
    if (order === 'before') {
        await runtime.workTurnSettled(active, true);
    } else {
        const settle = runtime.workTurnSettled(active, true);
        await saving;
        await Promise.resolve();
        assert.equal(signals, 0, 'Pi cannot finish before the snapshot save');
        release();
        await settle;
    }
    assert.equal(session.status, 'finishing');
    assert.equal(session.candidateSnapshot.id, 'snapshot');
    assert.deepEqual(revisions, [1]);
    assert.equal(signals, 1);
    assert.equal((await runtime.finishWorkSession('/fixture', 'session')).revision, 1);
    assert.equal(signals, 1);
});

test('A terminal turn with a queued message delivers it before later automatic finish', async () => {
    let session: any = { id: 'session', status: 'running', revision: 0,
        messages: [{ id: 'queued', status: 'queued' }] };
    let signals = 0, deliveries = 0;
    const store: any = { async readWorkSession() { return session; },
        async saveWorkCandidateSnapshot() { return { id: 'snapshot', runId: 'run', sequence: 1 }; },
        async updateWorkSession(_root: string, _prior: any, next: any) { session = next; return next; } };
    const runtime: any = new AgentExecutionRuntime(store, {} as any, {} as any, new Map());
    const active: any = { root: '/fixture', workSessionId: 'session', run: { id: 'run' },
        workspace: { root: '/candidate', async assertActiveBasis() {}, async delta() { return { effects: [] }; },
            async fingerprint() { return 'f'.repeat(64); } },
        handle: { finishWorkSession() { signals++; }, submitWorkMessage() { deliveries++; } },
        tail: Promise.resolve(), stopping: false, denied: false };
    runtime.active.set('/fixture', active);
    await runtime.workTurnSettled(active, true);
    assert.equal(signals, 0);
    assert.equal(deliveries, 1);
    assert.equal(session.status, 'running');
    session = { ...session, messages: [{ id: 'queued', status: 'delivered' }] };
    await runtime.workTurnSettled(active, true);
    assert.equal(session.status, 'finishing');
    assert.equal(signals, 1);
});

test('A provisional turn does not finish an empty Work session', async () => {
    let session: any = { id: 'session', status: 'running', revision: 0, messages: [] };
    let signals = 0;
    const runtime: any = new AgentExecutionRuntime({ async readWorkSession() { return session; },
        async saveWorkCandidateSnapshot() { return { id: 'snapshot', runId: 'run', sequence: 1 }; },
        async updateWorkSession(_root: string, _prior: any, next: any) { session = next; return next; } } as any,
    {} as any, {} as any, new Map());
    const active: any = { root: '/fixture', workSessionId: 'session', run: { id: 'run' },
        workspace: { root: '/candidate', async assertActiveBasis() {}, async delta() { return { effects: [] }; },
            async fingerprint() { return 'f'.repeat(64); } },
        handle: { finishWorkSession() { signals++; } }, tail: Promise.resolve(), stopping: false, denied: false };
    runtime.active.set('/fixture', active);
    await runtime.workTurnSettled(active, false);
    assert.equal(session.status, 'awaiting-input');
    assert.equal(signals, 0);
});

test('Finish leaves queued messages for delivery', async () => {
    const session: any = { id: 'session', status: 'running', revision: 1,
        messages: [{ id: 'queued', status: 'queued' }] };
    let signals = 0;
    const runtime: any = new AgentExecutionRuntime({ async readWorkSession() { return session; } } as any,
        {} as any, {} as any, new Map());
    runtime.active.set('/fixture', { root: '/fixture', workSessionId: 'session',
        handle: { finishWorkSession() { signals++; } }, tail: Promise.resolve() });
    await assert.rejects(runtime.finishWorkSession('/fixture', 'session'), /pending messages/);
    assert.equal(session.revision, 1);
    assert.equal(session.messages[0].status, 'queued');
    assert.equal(signals, 0);
});

test('reasoning-heavy Work observations have an omission receipt and a resource limit, not an authority denial', async () => {
    const records: any[] = [];
    const events: any[] = [];
    let cancelled = 0;
    const runtime: any = new AgentExecutionRuntime({
        async appendTranscript(_root: string, _run: string, item: any) {
            records.push(item); return { incomplete: false };
        },
        async appendEvent(_root: string, item: any) { events.push(item); }
    } as any, {} as any, {} as any, new Map());
    const active: any = { root: '/fixture', workSessionId: 'session', run: { id: 'run', status: 'running' },
        tail: Promise.resolve(), sequence: 0, observations: 0, stopping: false, denied: false,
        commands: new Map(), workCalls: new Map(), transcriptCommands: new Set(),
        handle: { async cancel() { cancelled++; } } };
    for (let i = 0; i < 800; i++) runtime.observed(active, { kind: 'reasoning', text: 'reasoning' });
    await active.tail;
    assert.equal(records.filter(record => record.kind === 'reasoning').length, 500);
    assert.equal(records.filter(record => record.code === 'observation-omitted').length, 1);
    assert.equal(active.budgetExhausted, undefined);
    for (let i = 0; i < 500; i++) runtime.observed(active, { kind: 'status', summary: 'progress' });
    await active.tail;
    assert.equal(active.denied, false);
    assert.equal(active.budgetExhausted, true);
    assert.equal(cancelled, 1);
    assert.ok(events.some(event => event.kind === 'status' && /observation budget exhausted/.test(event.summary)));
    assert.equal(events.some(event => event.kind === 'authority'), false);
    runtime.observed(active, { kind: 'work-observation', toolId: 'pi-32', toolName: 'edit',
        phase: 'completed', brokerInvoked: true, effectExecuted: true });
    await active.tail;
    assert.ok(records.some(record => record.kind === 'work' && record.toolId === 'pi-32' &&
        record.phase === 'completed'));
});

test('message admission names the per-segment and conversation storage ceilings', async () => {
    const startedAt = '2026-11-29T00:00:00.000Z';
    let session: any = { id: 'session', status: 'running', revision: 1,
        segments: [{ startedAt }], messages: Array.from({ length: 31 }, (_, index) => ({
            id: `message-${index}`, queuedAt: startedAt, status: 'delivered' })) };
    const runtime: any = new AgentExecutionRuntime({ async readWorkSession() { return session; } } as any,
        {} as any, {} as any, new Map());
    runtime.active.set('/fixture', { root: '/fixture', workSessionId: 'session',
        handle: { submitWorkMessage() {} }, tail: Promise.resolve() });
    await assert.rejects(runtime.submitWorkMessage('/fixture', 'session', 'next', 'Next'),
        /turn budget exhausted/);
    session = { ...session, messages: Array.from({ length: 128 }, (_, index) => ({
        id: `message-${index}`, queuedAt: startedAt, status: 'delivered' })) };
    await assert.rejects(runtime.submitWorkMessage('/fixture', 'session', 'next', 'Next'),
        /conversation storage budget exhausted/);
});
