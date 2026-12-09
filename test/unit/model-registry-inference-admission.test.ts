import assert from 'node:assert/strict';
import test from 'node:test';
import { ModelConnectionsRegistry } from '../../packages/theia-extension/lib/node/model-connections.js';
import { InferenceAdmission } from '../../packages/theia-extension/lib/node/inference-admission.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
const runtime = (run: () => AsyncIterable<any>) => ({
    async discoverModels() { return [{ id: 'model', label: 'Model', capabilities: { conversationalText: true, streaming: true } }]; },
    generateConversation: run
});
async function registry(gate: InferenceAdmission, run: () => AsyncIterable<any>) {
    const registry = new ModelConnectionsRegistry({ async read() { return [{ id: 'hosted', providerId: 'openai',
        label: 'Hosted' }]; }, async write() {} }, undefined, undefined, undefined, gate);
    await registry.connect('hosted', runtime(run));
    return registry;
}
const generate = async (registry: ModelConnectionsRegistry) => {
    const events = [];
    for await (const event of registry.generate({ connectionId: 'hosted', modelId: 'model' },
        { messages: [{ role: 'user', content: 'hello' }] })) events.push(event);
    return events;
};

test('non-Pi generation waits for the same slot and releases on terminal event', async () => {
    const gate = new InferenceAdmission();
    let calls = 0;
    const models = await registry(gate, async function* () { calls++; yield { type: 'complete', text: 'done' }; });
    const other = await gate.acquire({ ownerId: 'pi', requestId: 'parent', connectionId: 'local',
        modelId: 'gemma', priority: 'background' });
    const result = generate(models);
    await tick();
    assert.equal(calls, 0);
    gate.settle(other, 'verified');
    assert.equal((await result).at(-1)?.type, 'complete');
    assert.equal(calls, 1);
    assert.equal(gate.snapshot.occupied, 0);
});

test('non-Pi transport without terminal proof quarantines its slot', async () => {
    const gate = new InferenceAdmission();
    const models = await registry(gate, async function* () { yield { type: 'delta', text: 'partial' }; throw Error('lost'); });
    await assert.rejects(generate(models), /lost/);
    assert.equal(gate.snapshot.uncertain, 1);
});
