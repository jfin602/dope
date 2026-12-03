import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { compileWorkStep } from '../../packages/agent-core/lib/work-step-draft.js';
import { AgentRuntimeBackend } from '../../packages/theia-extension/lib/node/agent-runtime-backend.js';
import { ChatProjectGrounder } from '../../packages/theia-extension/lib/node/chat-project-grounder.js';
import { PiRuntimeFactory } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';

const run = promisify(execFile);
test('Work Step drafting is a saved no-tool model pass with explicit source-bound acceptance',
    { timeout: 40_000 }, async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-step-draft-'));
    const payloads: any[] = [];
    let answer = JSON.stringify({ steps: [{ title: 'Inspect', task: 'Inspect README.md and report findings.',
        context: 'README.md is the target.', rules: 'Read project instructions.',
        completion: 'Report the observed README content.', provenance: ['accepted task', 'README.md'] }] });
    const provider = createServer(async (request, response) => {
        let body = ''; for await (const part of request) body += part;
        payloads.push(JSON.parse(body));
        const frame = { id: 'draft', object: 'chat.completion.chunk', created: 1,
            model: 'offline-work', choices: [{ index: 0, delta: { role: 'assistant', content: answer },
                finish_reason: 'stop' }] };
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        response.end(`data: ${JSON.stringify(frame)}\n\ndata: [DONE]\n\n`);
    });
    provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
    const endpoint = `http://127.0.0.1:${(provider.address() as any).port}/v1`;
    const model = { id: 'offline-work', name: 'Offline Work', provider: 'dope-local',
        api: 'openai-completions', baseUrl: endpoint, reasoning: false, input: ['text'],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 16384, maxTokens: 8192 };
    const inventory: any = { registry: { revision: 1, connections: [], models: [{
        connectionId: 'local', providerModelKey: model.id, enabled: true, state: 'ready', locality: 'local',
        capabilities: { agentExecution: { source: 'adapter-known', value: true } } }] },
        observations: [{ connectionId: 'local', health: 'ready' }],
        loadedLocalModels: [{ connectionId: 'local', providerModelKey: model.id, contextWindowTokens: 16384 }] };
    const bridge: any = { async bind(_selection: unknown, host: any, cwd: string) {
        await host.openNoToolSession(model, cwd);
        return { contextWindowTokens: 16384, maxOutputTokens: 8192, reasoningEnabled: false };
    } };
    const store = new AgentStore(), factory = new PiRuntimeFactory();
    const backend = new AgentRuntimeBackend(store, { notifyAgentStateChanged() {} }, undefined,
        undefined, undefined, new ChatProjectGrounder({} as any), bridge, factory,
        { async inventory() { return inventory; } } as any);
    try {
        await writeFile(join(root, 'README.md'), 'Fixture read target.\n');
        await writeFile(join(root, 'AGENTS.md'), 'Read only while preparing Work.\n');
        await run('git', ['init', '-q', root]);
        await run('git', ['-C', root, 'add', 'README.md', 'AGENTS.md']);
        await run('git', ['-C', root, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'fixture']);
        const handle = (await backend.attach(pathToFileURL(root).href)).projectHandle;
        const objective = 'Inspect README.md', taskText = 'Inspect README.md and report findings.';
        const draft = await backend.draftWorkSteps(handle, objective, taskText, 'local', model.id, 'off');
        assert.equal(draft.status, 'draft');
        assert.equal(draft.projectKey, createHash('sha256').update(JSON.stringify([root, ''])).digest('hex'));
        assert.deepEqual(await backend.readWorkStepDraft(handle, draft.id), draft);
        assert.equal(draft.taskHash, createHash('sha256').update(JSON.stringify([objective, taskText])).digest('hex'));
        assert.equal(draft.response, answer);
        assert.deepEqual(draft.sources.map(source => source.path), ['AGENTS.md', 'README.md']);
        assert.match(draft.request, /Read only while preparing Work/);
        assert.match(draft.request, /Fixture read target/);
        assert.equal(payloads.length, 1);
        assert.equal(payloads[0].tools, undefined, 'drafting has no Work tools or grant');
        const task = (id: string, draftId?: string) => ({ version: 1, id,
            createdAt: new Date().toISOString(), objective, instructions: taskText,
            projectRoot: '.', modelPolicy: { kind: 'exact', connectionId: 'local', modelId: model.id },
            controls: {}, authority: { profile: 'phase-8b-project' }, origin: { kind: 'direct' },
            executionStrategy: 'sequential', ...(draftId ? { stepDraftId: draftId } : {}),
            reviewedSteps: draft.steps.map(compileWorkStep),
            completion: { validation: [], requireValidationPass: false }, reviewPolicy: { kind: 'required' } });
        await assert.rejects(backend.createTask(handle, task('missing') as any), /Accepted Work Steps/);
        const accepted = await backend.reviewWorkStepDraft(handle, draft.id, 0, 'accepted', draft.steps,
            objective, taskText, 'local', model.id);
        assert.equal(accepted.status, 'accepted');
        await assert.rejects(backend.reviewWorkStepDraft(handle, draft.id, 0, 'accepted', draft.steps,
            objective, taskText, 'local', model.id), /identity changed/);
        await backend.createTask(handle, task('accepted', draft.id) as any);
        await assert.rejects(backend.createTask(handle, { ...task('wrong-model', draft.id),
            modelPolicy: { kind: 'exact', connectionId: 'local', modelId: 'other' } } as any), /Accepted Work Steps/);
        await writeFile(join(root, 'README.md'), 'Changed target.\n');
        await assert.rejects(backend.createTask(handle, task('stale-source', draft.id) as any), /source changed/);
        const redraft = await backend.draftWorkSteps(handle, objective, taskText, 'local', model.id, 'off');
        assert.equal(redraft.status, 'draft');
        assert.notEqual(redraft.sourceFingerprint, draft.sourceFingerprint);
        await assert.rejects(backend.reviewWorkStepDraft(handle, redraft.id, 0, 'accepted', redraft.steps,
            'Changed objective', taskText, 'local', model.id), /identity changed/);
        const rejected = await backend.reviewWorkStepDraft(handle, redraft.id, 0, 'rejected', redraft.steps,
            objective, taskText, 'local', model.id);
        assert.equal(rejected.status, 'rejected');
        await assert.rejects(backend.createTask(handle, task('rejected', redraft.id) as any), /Accepted Work Steps/);
        answer = 'not JSON';
        const unavailable = await backend.draftWorkSteps(handle, objective, taskText, 'local', model.id, 'off');
        assert.equal(unavailable.status, 'unavailable');
        assert.equal(unavailable.response, 'not JSON');
        await assert.rejects(backend.reviewWorkStepDraft(handle, unavailable.id, 0, 'accepted', [],
            objective, taskText, 'local', model.id), /identity changed/);
        answer = '```json\n' + JSON.stringify({ steps: redraft.steps }) + '\n```';
        const fenced = await backend.draftWorkSteps(handle, objective, taskText, 'local', model.id, 'off');
        assert.equal(fenced.status, 'draft');
        assert.equal(fenced.response, answer, 'the saved response retains the complete model fence');
        answer = JSON.stringify({ steps: [{ title: 'Unsafe', task: 'Read /tmp/private/file',
            context: '', rules: '', completion: 'Report the file.', provenance: ['accepted task'] }] });
        const protectedOutput = await backend.draftWorkSteps(handle, objective, taskText, 'local', model.id, 'off');
        assert.equal(protectedOutput.status, 'unavailable');
        assert.equal(protectedOutput.response, '');
        assert.match(protectedOutput.error ?? '', /source-safety gate/);
    } finally { backend.dispose(); factory.dispose(); provider.close(); await rm(root, { recursive: true, force: true }); }
});
