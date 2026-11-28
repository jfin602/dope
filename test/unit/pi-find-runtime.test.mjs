import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dispatch } from '../../packages/pi-runtime/worker.mjs';
import { createFindToolDefinition } from '../../packages/pi-runtime/node_modules/@earendil-works/pi-coding-agent/dist/index.js';
import { WORK_TOOL_CATALOG_REVISION, workToolRegistration } from '../../packages/agent-core/lib/work-tool-selection.js';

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
    const answer = await dispatch({ type: 'work', id: 51, prompt: 'Find TypeScript files.' });
    assert.equal(answer.text, 'Found both.');
    assert.equal(forwarded.length, 1);
    assert.deepEqual(forwarded[0].arguments, { pattern: '**/*.ts', limit: 2 });
    assert.equal(forwarded[0].contract.schemaHash, workToolRegistration('find').schemaHash);
  } finally {
    process.stdout.write = originalWrite;
    globalThis.fetch = originalFetch;
    await dispatch({ type: 'close' });
    await rm(cwd, { recursive: true, force: true });
  }
});
