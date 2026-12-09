import assert from 'node:assert/strict';
import test from 'node:test';
import { InferenceAdmission } from '../../packages/theia-extension/lib/node/inference-admission.js';
import { PiModelBridge } from '../../packages/theia-extension/lib/node/pi-model-bridge.js';

const selection = { connectionId: 'local', modelId: 'quill' };
const state: any = { registry: { revision: 1, connections: [{ version: 1, id: 'local', alias: 'Local', lifecycle: 'enabled',
    config: { type: 'local', runtime: 'lm-studio', endpoint: 'http://127.0.0.1:1234/v1' } }],
    models: [{ connectionId: 'local', providerModelKey: 'quill', enabled: true, state: 'ready',
        locality: 'local', capabilities: { conversationalText: { value: true } } }] },
    observations: [{ connectionId: 'local', health: 'ready' }],
    loadedLocalModels: [{ connectionId: 'local', providerModelKey: 'quill', contextWindowTokens: 4096 }] };
const identity = (requestId: string) => ({ ownerId: 'gemma', requestId, connectionId: 'local',
    modelId: 'gemma', priority: 'background' as const });
const tick = () => new Promise(resolve => setImmediate(resolve));

test('Quill waits for settled Gemma and a third request waits in two-slot mode', async () => {
    const gate = new InferenceAdmission();
    const bridge = new PiModelBridge({ inventory: async () => state, refreshModels: async () => state,
        credential: async () => undefined }, gate);
    const bound = await bridge.assertAutocompleteReady(selection);
    const original = globalThis.fetch;
    let requests = 0;
    try {
        globalThis.fetch = (async () => {
            requests++;
            return new Response(JSON.stringify({ model: 'quill', choices: [{ message: { content: 'code' } }] }));
        }) as typeof fetch;
        const gemma = await gate.acquire(identity('first'));
        const completion = bridge.completeAutocomplete(selection, 'candidate only', new AbortController().signal, bound);
        await tick();
        assert.equal(requests, 0);
        assert.equal(gate.snapshot.queued, 1);
        gate.settle(gemma, 'verified');
        assert.equal(await completion, 'code');
        assert.equal(requests, 1);
        assert.equal(gate.snapshot.occupied, 0);

        gate.resize(2);
        const first = await gate.acquire(identity('two-a'));
        const second = await gate.acquire(identity('two-b'));
        const third = bridge.completeAutocomplete(selection, 'candidate only', new AbortController().signal, bound);
        await tick();
        assert.equal(requests, 1);
        assert.equal(gate.snapshot.queued, 1);
        gate.settle(first, 'verified');
        assert.equal(await third, 'code');
        assert.equal(requests, 2);
        gate.settle(second, 'verified');
    } finally { globalThis.fetch = original; }
});

test('uncertain Gemma settlement cannot admit Quill', async () => {
    const gate = new InferenceAdmission();
    const bridge = new PiModelBridge({ inventory: async () => state, refreshModels: async () => state,
        credential: async () => undefined }, gate);
    const bound = await bridge.assertAutocompleteReady(selection);
    const gemma = await gate.acquire(identity('uncertain'));
    const abort = new AbortController();
    const completion = bridge.completeAutocomplete(selection, 'candidate only', abort.signal, bound);
    await tick();
    gate.settle(gemma, 'uncertain');
    await tick();
    assert.equal(gate.snapshot.queued, 1);
    assert.equal(gate.snapshot.uncertain, 1);
    abort.abort();
    await assert.rejects(completion, /cancelled/);
    assert.equal(gate.snapshot.queued, 0);
    assert.equal(gate.snapshot.occupied, 1);
});
