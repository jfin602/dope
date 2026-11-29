// Bounded local diagnostic: capture the exact Pi Find tool message in the next
// request delivered to the real local model. The first tool call is synthetic;
// the result traverses the current Pi worker and current built Dope Find broker.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultExecutionGrant } from '../../../../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../../../../packages/agent-core/lib/work-tool-selection.js';
import { ExecutionWorkspace } from '../../../../../packages/agent-core/lib/node/execution-workspace.js';
import { findWorkPaths } from '../../../../../packages/agent-core/lib/node/work-find.js';
import { dispatch } from '../../../../../packages/pi-runtime/worker.mjs';

const evidence = fileURLToPath(new URL('.', import.meta.url));
const base = process.argv[2];
if (!base) throw new Error('Provide disposable Git fixture base');
const project = `/tmp/dope-c14-r2-pi-message-${randomUUID().slice(0, 8)}`;
execFileSync('git', ['clone', '-q', '--no-hardlinks', base, project]);
const head = execFileSync('git', ['-C', project, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const workspace = await ExecutionWorkspace.create(project);
const taskId = 'pi-message-capture';
const grantId = 'pi-message-grant';
const grant = createDefaultExecutionGrant({ id: grantId, revision: 1, taskId,
  acceptedAt: new Date().toISOString(), toolSelection: makeWorkToolSelection({
    projectUri: `file://${project}`, taskId, grantRevision: 1,
    connectionId: 'local-pi-diagnostic', modelId: 'gemma-4-a4b-98e-v7-coderx-it',
    grantId, executionMode: 'isolated' }, ['find']) });
const request = { projectRoot: project, executionRoot: workspace.root,
  grant, taskId, executionMode: 'isolated' };
const originalFetch = globalThis.fetch;
const originalWrite = process.stdout.write;
const captured = { tier: 'actual Pi worker + built Dope Find broker + next request to real local model; synthetic initial tool call',
  sourceHead: head, project, workspaceRoot: workspace.root, model: 'gemma-4-a4b-98e-v7-coderx-it',
  provider: 'http://127.0.0.1:1234/v1', selectedTools: ['find'], grantId,
  rawBrokerOutput: null, modelVisibleToolMessages: [], providerCalls: 0, workerToolCalls: 0,
  finalText: null, error: null };
const pending = [];
function syntheticToolStream() {
  const chunks = [
    { delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'capture-find-1',
      type: 'function', function: { name: 'find', arguments: JSON.stringify({ path: 'scripts/', pattern: '*.sh' }) } }] }, finish_reason: null },
    { delta: {}, finish_reason: 'tool_calls' }
  ];
  const output = chunks.map((choice, index) => `data: ${JSON.stringify({
    id: `p4r1-${index}`, object: 'chat.completion.chunk', created: 1,
    model: captured.model, choices: [{ index: 0, ...choice }] })}\n\n`);
  output.push('data: [DONE]\n\n');
  return new Response(output.join(''), { status: 200,
    headers: { 'content-type': 'text/event-stream' } });
}
globalThis.fetch = async (url, options) => {
  captured.providerCalls++;
  const wire = JSON.parse(String(options?.body || '{}'));
  if (captured.providerCalls === 1) return syntheticToolStream();
  const toolMessages = (wire.messages || []).filter(message => message.role === 'tool');
  captured.modelVisibleToolMessages.push(...toolMessages.map(message => ({
    tool_call_id: message.tool_call_id, content: message.content })));
  return originalFetch(url, options);
};
process.stdout.write = function (chunk, ...args) {
  try {
    const record = JSON.parse(String(chunk));
    if (record.tool) {
      captured.workerToolCalls++;
      pending.push((async () => {
        const result = await findWorkPaths(request, workspace, record.tool.arguments);
        captured.rawBrokerOutput = result.output;
        await dispatch({ type: 'tool-result', requestId: record.id,
          toolId: record.tool.id, result });
      })());
      return true;
    }
  } catch { /* ordinary worker progress */ }
  return originalWrite.call(this, chunk, ...args);
};
try {
  await dispatch({ type: 'open', mode: 'work',
    model: { id: captured.model, name: 'P4R1 local diagnostic', provider: 'dope-local',
      api: 'openai-completions', baseUrl: captured.provider, reasoning: false, input: ['text'],
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      contextWindow: 65536, maxTokens: 400 }, cwd: workspace.root, workToolNames: ['find'] });
  const result = await dispatch({ type: 'work', id: 10,
    prompt: 'Call find for scripts/*.sh once, then say done.' });
  await Promise.all(pending);
  captured.finalText = String(result?.text || '').slice(0, 1000);
} catch (error) {
  captured.error = String(error?.message || error).slice(0, 500);
} finally {
  globalThis.fetch = originalFetch;
  process.stdout.write = originalWrite;
  await dispatch({ type: 'close' }).catch(() => {});
  const source = await readFile(join(project, 'src', 'game.js'), 'utf8');
  captured.sourceUnchanged = source.includes('y: point.y');
  await writeFile(join(evidence, 'P4R1-r2-pi-find-message-capture.json'), JSON.stringify(captured, null, 2));
  await workspace.dispose();
}
console.log(JSON.stringify({ calls: captured.providerCalls, workerToolCalls: captured.workerToolCalls,
  raw: captured.rawBrokerOutput, modelVisible: captured.modelVisibleToolMessages,
  final: captured.finalText, error: captured.error }));
