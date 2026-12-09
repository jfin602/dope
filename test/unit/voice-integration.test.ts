import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { InferenceAdmission } from '../../packages/theia-extension/lib/node/inference-admission.js';
import { VoiceBackend } from '../../packages/theia-extension/lib/node/voice-backend.js';
import { PiRuntimeFactory } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';
import { ChatPanelController } from '../../packages/theia-extension/lib/browser/chat-panel-controller.js';

const identity = (ownerId: string, requestId: string, priority: 'interactive' | 'background', chatId?: string) =>
    ({ ownerId, requestId, priority, connectionId: 'selected', modelId: 'gemma', ...(chatId ? { chatId } : {}) });
const tick = () => new Promise(resolve => setImmediate(resolve));

test('Voice P8 production routes share Chat, Voice service and one admission owner', async () => {
    const [backend, frontend] = await Promise.all([
        readFile('packages/theia-extension/src/node/backend-module.ts', 'utf8'),
        readFile('packages/theia-extension/src/browser/frontend-module.ts', 'utf8')
    ]);
    assert.match(backend, /bind\(InferenceAdmission\)\.toSelf\(\)\.inSingletonScope\(\)/);
    for (const owner of ['PiRuntimeFactory', 'VoiceBackend', 'PiModelBridge', 'ModelConnectionsRegistry',
        'LocalToolTurnTransport', 'CodexAppServer', 'CodexAgentExecutionAdapter', 'SoftwareMapBackend'])
        assert.match(backend, new RegExp(`(?:new ${owner}\\(|context\\.container\\.get\\(${owner}\\))[\\s\\S]{0,500}context\\.container\\.get\\(InferenceAdmission\\)`), owner);
    assert.match(backend, /RpcConnectionHandler\(voiceServicePath,[\s\S]{0,100}VoiceBackend/);
    assert.match(backend, /RpcConnectionHandler<ChatClient>\(`\$\{chatServicePath\}\/\:panelId`/);
    assert.match(frontend, /bind\(VoiceService\)[\s\S]{0,180}voiceServicePath/);
    assert.match(frontend, /const createChatWidget =[\s\S]*?new ChatPanelWidget\([\s\S]*?context\.container\.get\(VoiceService\)\);/);
});

test('Voice P8 same Chat sends once while Work and Quill obey shared capacity', async () => {
    const gate = new InferenceAdmission(2);
    const voice = new VoiceBackend(undefined, fetch, gate);
    assert.equal(new PiRuntimeFactory(gate).admission, gate);
    assert.equal((await voice.readInferenceCapacity()).capacity, 2);
    const work = await gate.acquire(identity('guided-work', 'work', 'background'));
    let sends = 0;
    const controller = new ChatPanelController(() => { throw new Error('unused'); }, () => {});
    const owner = { workspace: 'project', chatId: 'chat' };
    const connection = { runTurn: async () => {
        sends++;
        const lease = await gate.acquire(identity('chat', 'voice', 'interactive', 'project/chat'));
        const second = gate.acquire(identity('chat', 'text', 'interactive', 'project/chat'));
        const quill = gate.acquire(identity('quill', 'completion', 'background'));
        await tick();
        assert.deepEqual(gate.snapshot, { capacity: 2, occupied: 2, queued: 2, uncertain: 0 });
        assert.equal(gate.settle(work, 'uncertain'), true);
        assert.equal(gate.settle(work, 'verified'), false);
        assert.equal(gate.snapshot.occupied, 2);
        assert.equal(gate.settle(lease, 'verified'), true);
        const text = await second;
        assert.equal(gate.snapshot.queued, 1);
        assert.equal(gate.reconcile(work), true);
        const completion = await quill;
        assert.equal(gate.snapshot.occupied, 2);
        gate.settle(text, 'verified');
        gate.settle(completion, 'verified');
        return {};
    } };
    Object.assign(controller, { workspace: owner.workspace, chatId: owner.chatId, mode: 'chat',
        snapshot: { chats: [{ id: owner.chatId, messages: [] }] }, draft: 'unsent draft',
        lease: { ...owner, handle: 'project', token: 'lease', connection }, refresh: async () => {} });
    try {
        assert.equal(await controller.runVoiceTurn(owner, 'spoken', { connectionId: 'selected', modelId: 'gemma' }), true);
        assert.equal(sends, 1);
        assert.equal(controller.draft, 'unsent draft');
        assert.equal(gate.snapshot.occupied, 0);
    } finally { controller.dispose(); gate.dispose(); }
});
