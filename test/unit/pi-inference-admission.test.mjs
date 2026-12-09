import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { InferenceAdmission } from '../../packages/theia-extension/lib/node/inference-admission.js';
import { PiRuntimeFactory, PiRuntimeHost } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';
import { observeProviderBody } from '../../packages/pi-runtime/worker.mjs';

const tick = () => new Promise(resolve => setTimeout(resolve, 20));
function mockHost(admission) {
    const host = new PiRuntimeHost('/tmp/unused-pi-worker', process.execPath, admission);
    let inferenceId = 0;
    const emit = frame => setImmediate(() => host.acceptOutput(`${JSON.stringify(frame)}\n`));
    host.child = { exitCode: null, killed: false, kill() { this.killed = true; },
        stdin: { writableLength: 0, write(line, callback) {
            const message = JSON.parse(line);
            if (message.type === 'complete' || message.type === 'turn') {
                emit({ id: message.id, inference: { stage: 'admit', inferenceId: ++inferenceId,
                    sessionId: 'test-session', endpoint: 'http://127.0.0.1:1234/v1/chat/completions',
                    modelId: 'test-model' } });
            } else if (message.type === 'inference-grant' && message.grant) {
                if (hold) return;
                emit({ id: message.id, inference: { stage: 'settle', inferenceId: message.inferenceId,
                    grant: message.grant, outcome: 'verified' } });
                if (turn) emit({ id: message.id, tool: { id: 1, name: 'read', arguments: {} } });
                else emit({ id: message.id, ok: true, data: { text: 'done' } });
            } else if (message.type === 'tool-result') {
                emit({ id: message.id, ok: true, data: { received: true,
                    requestId: message.requestId, toolId: message.toolId } });
                emit({ id: message.requestId, event: { type: 'result_chunk', sequence: 1,
                    offset: 0, text: 'done' } });
                emit({ id: message.requestId, event: { type: 'result_end', sequence: 2, bytes: 4,
                    sha256: createHash('sha256').update('done').digest('hex') } });
                emit({ id: message.requestId, ok: true, data: { text: '', segmentIndex: 1,
                    modelId: 'test-model', finishReason: 'stop', usage: { tokenMeasurement: 'unavailable' } } });
            }
            callback?.();
        } } };
    let hold = false;
    let turn = false;
    host.inferenceBinding = { sessionId: 'test-session' };
    host.bindInference({ endpoint: 'http://127.0.0.1:1234', modelId: 'test-model',
        connectionId: 'selected', ownerId: 'owner', priority: 'interactive', chatId: 'chat' });
    return { host, hold: () => { hold = true; }, turn: () => { turn = true; } };
}

test('shared owner, grant before generation, queued cancellation and quarantine', async () => {
    const admission = new InferenceAdmission();
    assert.equal(new PiRuntimeFactory(admission).admission, admission);
    const first = mockHost(admission);
    const second = mockHost(admission);
    first.hold();
    try {
        const held = first.host.completeSynthetic('hold');
        await tick();
        assert.deepEqual(admission.snapshot, { capacity: 1, occupied: 1, queued: 0, uncertain: 0 });
        const queued = second.host.completeSynthetic('done');
        await tick();
        assert.equal(admission.snapshot.queued, 1);
        second.host.dispose();
        await assert.rejects(queued);
        assert.equal(admission.snapshot.queued, 0);
        first.host.dispose();
        await assert.rejects(held);
        assert.equal(admission.snapshot.uncertain, 1);
    } finally { first.host.dispose(); second.host.dispose(); }
});

test('verified settlement releases slot before broker callback', async () => {
    const admission = new InferenceAdmission();
    const mock = mockHost(admission);
    mock.turn();
    try {
        let callback = false;
        for await (const event of mock.host.streamTurn([{ role: 'user', content: 'x' }], 32,
            undefined, async () => {
                assert.equal(admission.snapshot.occupied, 0);
                callback = true;
                return { status: 'completed', output: 'ok' };
            })) assert.equal(event.type, 'complete');
        assert.equal(callback, true);
        assert.equal(admission.snapshot.occupied, 0);
    } finally { mock.host.dispose(); }
});

test('worker observes body EOF and treats early close as uncertain', async () => {
    let controller;
    const source = () => new Response(new ReadableStream({ start(value) { controller = value; } }));
    const outcomes = [];
    const reader = observeProviderBody(source(), outcome => outcomes.push(outcome)).body.getReader();
    controller.enqueue(new Uint8Array([1]));
    assert.equal((await reader.read()).done, false);
    assert.deepEqual(outcomes, []);
    controller.close();
    assert.equal((await reader.read()).done, true);
    assert.deepEqual(outcomes, ['verified']);
    const cancelled = observeProviderBody(source(), outcome => outcomes.push(outcome));
    await cancelled.body.cancel();
    assert.deepEqual(outcomes, ['verified', 'uncertain']);
    const done = observeProviderBody(source(), outcome => outcomes.push(outcome));
    const doneReader = done.body.getReader();
    controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
    await doneReader.read();
    await doneReader.cancel();
    assert.deepEqual(outcomes, ['verified', 'uncertain', 'verified']);
});

test('host denies a worker request for a different selected endpoint', async () => {
    const admission = new InferenceAdmission();
    const { host } = mockHost(admission);
    const pending = host.completeSynthetic('x');
    host.acceptOutput(`${JSON.stringify({ id: 1, inference: { stage: 'admit', inferenceId: 1,
        sessionId: 'test-session', endpoint: 'http://127.0.0.1:9999/v1/chat/completions',
        modelId: 'test-model' } })}\n`);
    await assert.rejects(pending);
    assert.equal(admission.snapshot.occupied, 0);
});
