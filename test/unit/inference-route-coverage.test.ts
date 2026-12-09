import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, readdir } from 'node:fs/promises';

const root = new URL('../../packages/theia-extension/src/node/', import.meta.url);
const routes = ['pi-runtime-host.ts', 'local-tool-turn.ts', 'conversational-providers.ts',
    'lmstudio-synthesis-provider.ts', 'openai-conversational-provider.ts',
    'gemini-synthesis-provider.ts', 'codex-app-server.ts', 'pi-model-bridge.ts',
    'codex-agent-execution.ts'];

test('each production generation seam has a shared admission owner', async () => {
    const files = (await readdir(root, { recursive: true })).filter(file => file.endsWith('.ts'));
    const found: string[] = [];
    for (const file of files) {
        const source = await readFile(new URL(file, root), 'utf8');
        if (/\/chat\/completions|\/responses|generateContent(?:Stream)?\(|turn\/start/u.test(source)) found.push(file);
    }
    assert.deepEqual(found.sort(), routes.slice().sort());
    const read = (file: string) => readFile(new URL(file, root), 'utf8');
    for (const file of routes.filter(file => !['conversational-providers.ts', 'openai-conversational-provider.ts'].includes(file))) {
        const source = await read(file);
        assert.match(source, /admission\.acquire|admittedInference|this\.admission\?\.acquire/u, file);
    }
    assert.match(await read('model-connections.ts'), /this\.admission\.acquire/u);
    assert.match(await read('model-connections.ts'), /live\.runtime\.generateConversation/u);
    const module = await read('backend-module.ts');
    assert.match(module, /bind\(InferenceAdmission\)\.toSelf\(\)\.inSingletonScope/u);
    for (const constructor of ['PiRuntimeFactory', 'PiModelBridge', 'ModelConnectionsRegistry',
        'CodexAppServer', 'CodexAgentExecutionAdapter', 'SoftwareMapBackend', 'LocalToolTurnTransport'])
        assert.match(module, new RegExp(`new ${constructor}\\(`), constructor);
    assert.match(await readFile(new URL('../../packages/pi-runtime/worker.mjs', import.meta.url), 'utf8'),
        /inference-grant/u);
});
