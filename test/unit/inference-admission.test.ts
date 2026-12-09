import assert from 'node:assert/strict';
import test from 'node:test';
import { InferenceAdmission } from '../../packages/theia-extension/lib/node/inference-admission.js';

const request = (requestId: string, priority: 'interactive' | 'background' = 'background', chatId?: string) =>
    ({ ownerId: 'owner', requestId, connectionId: 'selected-connection', modelId: 'selected-model',
        priority, ...(chatId ? { chatId } : {}) });
const tick = () => new Promise(resolve => setImmediate(resolve));

test('default one slot, priority for free capacity, FIFO, and bounded queue', async () => {
    const gate = new InferenceAdmission(1, 3);
    const first = await gate.acquire(request('first'));
    const order: string[] = [];
    const work = gate.acquire(request('work')).then(lease => { order.push('work'); return lease; });
    const a = gate.acquire(request('a', 'interactive')).then(lease => { order.push('a'); return lease; });
    const b = gate.acquire(request('b', 'interactive')).then(lease => { order.push('b'); return lease; });
    await assert.rejects(gate.acquire(request('overflow')), /full/);
    assert.deepEqual(gate.snapshot, { capacity: 1, occupied: 1, queued: 3, uncertain: 0 });
    assert.equal(gate.settle(first, 'verified'), true);
    const aLease = await a;
    assert.equal(gate.settle(aLease, 'verified'), true);
    const bLease = await b;
    assert.equal(gate.settle(bLease, 'verified'), true);
    const workLease = await work;
    assert.deepEqual(order, ['a', 'b', 'work']);
    gate.settle(workLease, 'verified');
});

test('queued cancellation, resize, stale and duplicate settlement', async () => {
    const gate = new InferenceAdmission();
    const one = await gate.acquire(request('one'));
    await assert.rejects(gate.acquire(request('one')), /already admitted/);
    const cancel = new AbortController();
    const cancelled = gate.acquire(request('cancelled'), cancel.signal);
    cancel.abort();
    await assert.rejects(cancelled, /cancelled/);
    const two = gate.acquire(request('two'));
    gate.resize(2);
    const second = await two;
    assert.equal(gate.snapshot.occupied, 2);
    gate.resize(1);
    const third = gate.acquire(request('three'));
    await tick();
    assert.equal(gate.snapshot.queued, 1);
    assert.equal(gate.settle(one, 'verified'), true);
    assert.equal(gate.settle(one, 'verified'), false);
    assert.equal(gate.settle({ ...second, token: Symbol() }, 'verified'), false);
    assert.equal(gate.snapshot.queued, 1);
    assert.equal(gate.settle(second, 'verified'), true);
    const final = await third;
    assert.equal(gate.settle(final, 'verified'), true);
    assert.throws(() => gate.resize(3 as 1), /capacity/);
});

test('same mutable Chat excludes competing generation, unrelated Work can progress', async () => {
    const gate = new InferenceAdmission(2);
    const chat = await gate.acquire(request('chat-turn', 'interactive', 'project/chat'));
    const next = gate.acquire(request('next-turn', 'interactive', 'project/chat'));
    const work = await gate.acquire(request('work'));
    assert.equal(gate.snapshot.queued, 1);
    assert.equal(gate.settle(work, 'verified'), true);
    await tick();
    assert.equal(gate.snapshot.queued, 1);
    assert.equal(gate.settle(chat, 'verified'), true);
    const nextLease = await next;
    gate.settle(nextLease, 'verified');
});

test('blocked same-Chat queue cannot strand a free second slot', async () => {
    const gate = new InferenceAdmission(2, 1);
    const chat = await gate.acquire(request('chat', 'interactive', 'project/chat'));
    const waiting = gate.acquire(request('waiting', 'interactive', 'project/chat'));
    const other = await gate.acquire(request('other', 'interactive', 'project/other'));
    assert.equal(gate.snapshot.occupied, 2);
    gate.settle(other, 'verified');
    gate.settle(chat, 'verified');
    gate.settle(await waiting, 'verified');
});

test('nested dependency proceeds after parent provider settles, not after logical session ends', async () => {
    const gate = new InferenceAdmission();
    const parent = await gate.acquire(request('parent'));
    const child = gate.acquire(request('quill'));
    assert.equal(gate.snapshot.queued, 1);
    gate.settle(parent, 'verified');
    const childLease = await child;
    assert.equal(gate.snapshot.occupied, 1);
    gate.settle(childLease, 'verified');
});

test('uncertain completion quarantines capacity until reconciliation; disposal denies waiting', async () => {
    const gate = new InferenceAdmission();
    const first = await gate.acquire(request('first'));
    const pending = gate.acquire(request('pending'));
    assert.equal(gate.settle(first, 'uncertain'), true);
    assert.equal(gate.settle(first, 'verified'), false);
    await tick();
    assert.deepEqual(gate.snapshot, { capacity: 1, occupied: 1, queued: 1, uncertain: 1 });
    assert.equal(gate.reconcile(first), true);
    assert.equal(gate.reconcile(first), false);
    const second = await pending;
    const denied = gate.acquire(request('denied'));
    gate.dispose();
    await assert.rejects(denied, /disposed/);
    assert.equal(gate.settle(second, 'verified'), false);
    await assert.rejects(gate.acquire(request('late')), /disposed/);
});
