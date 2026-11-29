import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { dispatch } from '../../packages/pi-runtime/worker.mjs';
import { createFindToolDefinition } from '../../packages/pi-runtime/node_modules/@earendil-works/pi-coding-agent/dist/index.js';
import { WORK_TOOL_CATALOG_REVISION, workToolRegistration } from '../../packages/agent-core/lib/work-tool-selection.js';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { AgentExecutionRuntime } from '../../packages/theia-extension/lib/node/agent-execution-runtime.js';
import { AgentRuntimeBackend } from '../../packages/theia-extension/lib/node/agent-runtime-backend.js';
import { PiWorkExecutionAdapter } from '../../packages/theia-extension/lib/node/pi-work-execution.js';
import { PiRuntimeFactory } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';

const execute = promisify(execFile);

const model = { id: 'offline-fixture', name: 'Offline Fixture', api: 'openai-completions',
  provider: 'dope-local', baseUrl: 'http://127.0.0.1:9/v1', reasoning: false,
  input: ['text'], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 4096, maxTokens: 512 };

test('selected Pi 1.4.0 find uses its schema, description, and result formatter through one broker call', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'dope-pi-find-'));
  const originalFetch = globalThis.fetch;
  const originalWrite = process.stdout.write;
  const forwarded = [];
  const requests = [];
  const events = [];
  try {
    process.stdout.write = function (chunk, ...args) {
      try {
        const frame = JSON.parse(String(chunk));
        if (frame.tool) {
          forwarded.push(frame.tool);
          queueMicrotask(() => { void dispatch({ type: 'tool-result', requestId: frame.id,
            toolId: frame.tool.id, result: { status: 'completed',
              output: JSON.stringify({ exists: true, results: ['src/a.ts', 'src/b.ts'] }) } }); });
          return true;
        }
      } catch { /* ordinary output */ }
      return originalWrite.call(this, chunk, ...args);
    };
    globalThis.fetch = async (_url, options) => {
      const body = JSON.parse(String(options.body)); requests.push(body);
      assert.deepEqual(body.tools.map(tool => tool.function.name), ['find']);
      const expected = createFindToolDefinition('/dope-broker-only',
        { operations: { exists: () => true, glob: () => [] } });
      assert.deepEqual(body.tools[0].function.parameters, expected.parameters);
      assert.equal(body.tools[0].function.description, expected.description);
      if (requests.length === 2) {
        const tool = body.messages.find(message => message.role === 'tool');
        assert.match(JSON.stringify(tool), /src\/a\.ts/);
        assert.match(JSON.stringify(tool), /2 results limit reached/);
      }
      const choices = requests.length === 1 ? [
        { index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'find-1',
          type: 'function', function: { name: 'find',
            arguments: '{"pattern":"**/*.ts","limit":2}' } }] }, finish_reason: null },
        { index: 0, delta: {}, finish_reason: 'tool_calls' }
      ] : [
        { index: 0, delta: { role: 'assistant', content: 'Found both.' }, finish_reason: null },
        { index: 0, delta: {}, finish_reason: 'stop' }
      ];
      return new Response(choices.map((choice, index) => `data: ${JSON.stringify({
        id: `find-${requests.length}-${index}`, object: 'chat.completion.chunk', created: 1,
        model: 'offline-fixture', choices: [choice] })}\n\n`).join('') + 'data: [DONE]\n\n',
      { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    const opened = await dispatch({ type: 'open', mode: 'work', cwd, model,
      workToolNames: ['find'] });
    assert.deepEqual(opened.tools, ['find']);
    assert.equal(opened.workCatalogRevision, WORK_TOOL_CATALOG_REVISION);
    const answer = await dispatch({ type: 'work', id: 51, prompt: 'Find TypeScript files.',
      emit: event => events.push(event) });
    assert.equal(answer.text, 'Found both.');
    assert.equal(forwarded.length, 1);
    assert.deepEqual(forwarded[0].arguments, { pattern: '**/*.ts', limit: 2 });
    assert.equal(forwarded[0].contract.schemaHash, workToolRegistration('find').schemaHash);
    const modelResult = events.find(event => event.kind === 'tool_execution_end' && event.toolName === 'find');
    assert.equal(modelResult.toolId, forwarded[0].id);
    assert.equal(modelResult.modelText, requests[1].messages.find(message => message.role === 'tool').content);
  } finally {
    process.stdout.write = originalWrite;
    globalThis.fetch = originalFetch;
    await dispatch({ type: 'close' });
    await rm(cwd, { recursive: true, force: true });
  }
});

for (const [label, args, broker] of [
  ['empty', { pattern: '*.ts', path: 'scripts/' }, { status: 'completed', output: JSON.stringify({ exists: true, results: [] }) }],
  ['no-match', { pattern: '*.ts', path: 'scripts/' }, { status: 'completed', output: JSON.stringify({ exists: false, results: [] }) }],
  ['invalid', { pattern: '*.ts', path: null }, { status: 'failed', output: 'INVALID_ARGUMENTS: path is invalid' }],
  ['denied', { pattern: '*.ts', path: '.git/' }, { status: 'denied', output: 'Invalid or unauthorized find request' }]
]) test(`Pi Find ${label} result event matches the provider tool message`, async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'dope-pi-find-result-'));
  const originalFetch = globalThis.fetch;
  const originalWrite = process.stdout.write;
  const forwarded = [];
  const events = [];
  let providerText;
  let calls = 0;
  const store = new AgentStore();
  try {
    process.stdout.write = function (chunk, ...rest) {
      try {
        const frame = JSON.parse(String(chunk));
        if (frame.tool) {
          forwarded.push(frame.tool);
          queueMicrotask(() => { void dispatch({ type: 'tool-result', requestId: frame.id,
            toolId: frame.tool.id, result: broker }); });
          return true;
        }
      } catch { /* ordinary output */ }
      return originalWrite.call(this, chunk, ...rest);
    };
    globalThis.fetch = async (_url, options) => {
      const body = JSON.parse(String(options.body));
      calls++;
      if (calls === 2) providerText = body.messages.find(message => message.role === 'tool')?.content;
      const choices = calls === 1 ? [
        { index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: `find-${label}`,
          type: 'function', function: { name: 'find', arguments: JSON.stringify(args) } }] }, finish_reason: null },
        { index: 0, delta: {}, finish_reason: 'tool_calls' }
      ] : [
        { index: 0, delta: { role: 'assistant', content: 'Done.' }, finish_reason: null },
        { index: 0, delta: {}, finish_reason: 'stop' }
      ];
      return new Response(choices.map((choice, index) => `data: ${JSON.stringify({
        id: `${label}-${calls}-${index}`, object: 'chat.completion.chunk', created: 1,
        model: 'offline-fixture', choices: [choice] })}\n\n`).join('') + 'data: [DONE]\n\n',
      { status: 200, headers: { 'content-type': 'text/event-stream' } });
    };
    await dispatch({ type: 'open', mode: 'work', cwd, model, workToolNames: ['find'] });
    await dispatch({ type: 'work', id: 52, prompt: 'Find files.', emit: event => events.push(event) });
    const result = events.find(event => event.kind === 'tool_execution_end' && event.toolName === 'find');
    assert.equal(forwarded.length, 1);
    assert.equal(result.toolId, forwarded[0].id);
    assert.equal(result.modelText, providerText);
    assert.equal(events.filter(event => event.kind === 'tool_execution_end' && event.toolName === 'find').length, 1);
    const at = '2026-11-29T12:00:00Z';
    await store.createTask(cwd, { version: 1, id: 'task-1', createdAt: at, objective: 'Find',
      instructions: 'Find files', projectRoot: '.', modelPolicy: { kind: 'follow-coding-agent' },
      controls: {}, authority: { profile: 'phase-8b-project' },
      completion: { validation: [], requireValidationPass: false }, origin: { kind: 'direct' } });
    await store.createRun(cwd, { version: 1, id: 'run-1', taskId: 'task-1', status: 'pending',
      grantId: 'grant-1', grantRevision: 0, requestedPolicy: { kind: 'follow-coding-agent' },
      projectRoot: '.', createdAt: at, changedFiles: [], validationResults: [] });
    await store.appendTranscript(cwd, 'run-1', { kind: 'work', at, toolId: `pi-${result.toolId}`,
      toolName: 'find', phase: 'requested' });
    await store.appendTranscript(cwd, 'run-1', { kind: 'work', at, toolId: `pi-${result.toolId}`,
      toolName: 'find', phase: broker.status, detail: JSON.stringify({ rawOutput: broker.output }) });
    await store.appendTranscript(cwd, 'run-1', { kind: 'work-model-result', at,
      toolId: `pi-${result.toolId}`, text: result.modelText });
    const saved = (await new AgentStore().readTranscript(cwd, 'run-1', 0, 10)).entries;
    assert.deepEqual(saved.map(entry => entry.kind), ['work', 'work', 'work-model-result']);
    assert.equal(JSON.parse(saved[1].detail).rawOutput, broker.output);
    assert.equal(saved[2].text, providerText);
  } finally {
    process.stdout.write = originalWrite;
    globalThis.fetch = originalFetch;
    await dispatch({ type: 'close' });
    await rm(cwd, { recursive: true, force: true });
  }
});

test('real Pi worker saves its model-facing Find result through host, adapter, runtime and transcript',
  { timeout: 120_000 }, async () => {
    const cases = [
      ['positive trailing slash', { pattern: '*.ts', path: 'scripts/' }, 'completed', true],
      ['positive dot slash', { pattern: '*.ts', path: './scripts/' }, 'completed', true],
      ['positive absolute', { pattern: '*.ts', path: 'ABSOLUTE_SCRIPTS' }, 'completed', true],
      ['empty directory', { pattern: '*.ts', path: 'empty/' }, 'completed', true],
      ['no match', { pattern: '*.nomatch', path: 'scripts/' }, 'completed', true],
      ['invalid argument', { pattern: '*.ts', path: null }, 'recoverable', false],
      ['protected path', { pattern: '*.ts', path: '.git/' }, 'denied', false],
      ['outside path', { pattern: '*.ts', path: 'OUTSIDE_SCRIPTS' }, 'denied', false]
    ];
    for (const [caseIndex, [label, suppliedArgs, phase, brokerInvoked]] of cases.entries()) {
      const root = await mkdtemp(join(tmpdir(), 'dope-pi-find-production-'));
      const store = new AgentStore();
      const factory = new PiRuntimeFactory();
      let runtime;
      let run;
      let workspaceRoot;
      let requests = [];
      const provider = createServer(async (request, response) => {
        let body = '';
        for await (const chunk of request) body += chunk;
        const received = JSON.parse(body);
        requests.push(received);
        const args = { ...suppliedArgs,
          ...(suppliedArgs.path === 'ABSOLUTE_SCRIPTS' ? { path: `${workspaceRoot}/scripts/` } : {}),
          ...(suppliedArgs.path === 'OUTSIDE_SCRIPTS' ? { path: `${root}-outside/scripts/` } : {}) };
        const delta = requests.length === 1 ? { role: 'assistant', tool_calls: [{ index: 0,
          id: `find-${caseIndex}`, type: 'function',
          function: { name: 'find', arguments: JSON.stringify(args) } }] } :
          { role: 'assistant', content: 'Done.' };
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        for (const [index, choice] of [
          { index: 0, delta, finish_reason: null },
          { index: 0, delta: {}, finish_reason: requests.length === 1 ? 'tool_calls' : 'stop' }
        ].entries()) response.write(`data: ${JSON.stringify({ id: `${label}-${index}`,
          object: 'chat.completion.chunk', created: 1, model: 'offline-find', choices: [choice] })}\n\n`);
        response.end('data: [DONE]\n\n');
      });
      try {
        await mkdir(join(root, 'scripts'));
        await mkdir(join(root, 'empty'));
        await writeFile(join(root, 'scripts', 'one.ts'), 'export const one = 1;\n');
        await writeFile(join(root, 'empty', '.keep'), 'tracked directory\n');
        await writeFile(join(root, 'README.md'), 'Find fixture\n');
        await execute('git', ['init', '-q', root]);
        await execute('git', ['-C', root, 'add', 'README.md', 'scripts/one.ts', 'empty/.keep']);
        await execute('git', ['-C', root, '-c', 'user.name=Fixture',
          '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture']);
        provider.listen(0, '127.0.0.1');
        await once(provider, 'listening');
        const endpoint = `http://127.0.0.1:${provider.address().port}/v1`;
        const model = { id: 'offline-find', name: 'Offline Find', provider: 'dope-local',
          api: 'openai-completions', baseUrl: endpoint, reasoning: false, input: ['text'],
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 4096, maxTokens: 512 };
        const inventory = { registry: { version: 1, revision: 1, connections: [{ version: 1,
          id: 'local', alias: 'Local', lifecycle: 'enabled',
          config: { type: 'local', runtime: 'lm-studio', endpoint } }], models: [{
          connectionId: 'local', providerModelKey: model.id, enabled: true, state: 'ready',
          locality: 'local', capabilities: { agentExecution: { source: 'adapter-known', value: true } }
        }] }, observations: [{ connectionId: 'local', health: 'ready' }],
          loadedLocalModels: [{ connectionId: 'local', providerModelKey: model.id, contextWindowTokens: 4096 }] };
        const bridge = { async bind(_selection, host, cwd, options) {
          workspaceRoot = cwd;
          await host.openWorkSession(model, cwd, undefined, undefined, false, [], options.workToolNames);
          return { endpoint, registryRevision: 1 };
        }, async assertWorkSelection() {} };
        const adapter = new PiWorkExecutionAdapter(bridge, factory,
          request => runtime.localWorkspace(request), request => runtime.localCommands(request));
        runtime = new AgentExecutionRuntime(store, { async resolve() { throw new Error('Exact model required'); } },
          { async inventory() { return inventory; } }, new Map([['local', adapter]]));
        const backend = new AgentRuntimeBackend(store, { notifyAgentStateChanged() {} }, runtime);
        const uri = pathToFileURL(root).href;
        const handle = (await backend.attach(uri)).projectHandle;
        const taskId = 'task-find';
        await backend.createTask(handle, { version: 1, id: taskId, createdAt: new Date().toISOString(),
          objective: 'Find files', instructions: 'Call Find once.', projectRoot: '.',
          modelPolicy: { kind: 'exact', connectionId: 'local', modelId: model.id }, controls: {},
          authority: { profile: 'phase-8b-project' }, origin: { kind: 'direct' },
          reviewPolicy: { kind: 'required' }, completion: { validation: [], requireValidationPass: false } });
        const grantId = 'grant-find';
        const grant = createDefaultExecutionGrant({ id: grantId, revision: 0, taskId,
          acceptedAt: new Date().toISOString(), toolSelection: makeWorkToolSelection({
            projectUri: uri, taskId, grantRevision: 0, grantId, executionMode: 'isolated',
            connectionId: 'local', modelId: model.id }, ['find']) });
        run = await backend.startWorkSession(handle, uri, taskId, grant, false);
        let session;
        for (let attempt = 0; attempt < 500; attempt++) {
          session = await backend.readWorkSession(handle, run.id);
          if (session?.status === 'awaiting-input' || session?.status === 'recovery-required') break;
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        assert.ok(session?.status === 'awaiting-input' || session?.status === 'recovery-required',
          `${label}: ${JSON.stringify(await backend.readRun(handle, run.id))}`);
        const entries = (await new AgentStore().readTranscript(root, run.id, 0, 100)).entries;
        const work = entries.filter(entry => entry.kind === 'work' && entry.toolName === 'find');
        const terminal = work.filter(entry => ['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(entry.phase));
        const modelResult = entries.filter(entry => entry.kind === 'work-model-result');
        assert.equal(terminal.length, 1, label);
        assert.equal(terminal[0].phase, phase, label);
        assert.equal(terminal[0].brokerInvoked, brokerInvoked, label);
        assert.equal(work.filter(entry => entry.phase === 'requested').length, 1, label);
        assert.equal(modelResult.length, 1, label);
        assert.equal(modelResult[0].toolId, terminal[0].toolId, label);
        assert.ok(modelResult[0].sequence > terminal[0].sequence, label);
        assert.equal(requests.length, 2, `${label}: provider requests ${requests.length}`);
        const sent = requests[1].messages.find(message => message.role === 'tool');
        assert.equal(modelResult[0].text, sent?.content, label);
        const receipt = JSON.parse(terminal[0].detail);
        assert.equal(typeof receipt.rawOutput, 'string', label);
        if (phase === 'completed') {
          const parsed = JSON.parse(receipt.rawOutput);
          assert.equal(parsed.exists, true, label);
          assert.equal(parsed.results.length, label === 'empty directory' || label === 'no match' ? 0 : 1, label);
        } else if (phase === 'denied') {
          assert.equal(session.status, 'recovery-required', label);
          assert.equal((await backend.readRun(handle, run.id)).outcome.code, 'authority-denied', label);
          assert.equal(receipt.rawOutput, 'Invalid or unauthorized find request', label);
        }
        if (session.status === 'awaiting-input') {
          await backend.finishWorkSession(handle, run.id);
          await runtime.waitForRun(root, run.id);
        }
      } finally {
        if (runtime && run) await runtime.stop(root, run.id).catch(() => {});
        provider.closeAllConnections();
        await new Promise(resolve => provider.close(resolve));
        await rm(root, { recursive: true, force: true });
      }
    }
  });
