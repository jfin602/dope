import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { observeWorkRequest } from '../../packages/pi-runtime/request-observation.mjs';
import { PiRuntimeHost } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';
import { prepareAgentTranscriptRecord } from '../../packages/agent-core/lib/transcript.js';
import { chooseWorkInspectorBinding } from '../../packages/theia-extension/lib/browser/work-inspector-binding.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const card = (index, secret = '') => {
  const text = `DOPE WORK STEP (fixture)\nTask: Step ${index + 1}. ${secret}`;
  return { text, sha256: hash(text), sources: ['task:' + 'a'.repeat(64),
    `step:step-${index + 1}:` + 'b'.repeat(64)], stepIndex: index, stepId: `step-${index + 1}` };
};

test('request composition uses exact outgoing JSON buckets and redacts card before record creation', () => {
  const injected = card(0, 'password=do-not-save secrets/token.txt');
  const body = { model: 'fixture', messages: [
    { role: 'system', content: 'System instruction' },
    { role: 'user', content: 'Dope execution reference: task checked.' },
    { role: 'tool', content: 'protected tool output stays counted, not stored' },
    { role: 'user', content: [{ type: 'text', text: injected.text }] }],
    tools: [{ type: 'function', function: { name: 'read', parameters: {} } }] };
  const raw = JSON.stringify(body);
  const observation = observeWorkRequest(body, raw, 'context-12345678', 1,
    injected.text, injected.sha256, injected.sources, 0, 4096);
  assert.equal(observation.requestBytes, Buffer.byteLength(raw));
  assert.equal(Object.values(observation.counts).reduce((a, b) => a + b, 0), observation.requestBytes);
  assert.ok(observation.counts.instructions > 0 && observation.counts.tools > 0 &&
    observation.counts.history > 0 && observation.counts.card > 0);
  assert.equal(observation.cardBytes, Buffer.byteLength(injected.text));
  assert.doesNotMatch(JSON.stringify(observation), /do-not-save|protected tool output|secrets\/token\.txt/);
  assert.match(observation.cardText, /\[redacted\]/);
  const saved = prepareAgentTranscriptRecord('run-1', 1,
    { kind: 'context', at: new Date().toISOString(), observation });
  assert.equal(saved.kind, 'context');
  assert.deepEqual(saved.observation.counts, observation.counts);
  const summaryBody = { messages: [{ role: 'user', content: 'Summarize the retained context.' }] };
  const summary = observeWorkRequest(summaryBody, JSON.stringify(summaryBody), 'context-12345678', 2,
    injected.text, injected.sha256, injected.sources, 0, 4096);
  assert.equal(summary.cardBytes, 0, 'a configured card is not attributed unless it is in the outgoing request');
  assert.equal(summary.counts.card, 0);
  const settled = prepareAgentTranscriptRecord('run-1', 2, { kind: 'context-usage',
    at: new Date().toISOString(), requestIndex: 1, measurement: 'provider-reported',
    inputTokens: 40, outputTokens: 3 });
  assert.equal(settled.measurement, 'provider-reported');
  assert.equal(prepareAgentTranscriptRecord('run-1', 3, { kind: 'marker',
    at: new Date().toISOString(), code: 'context-omitted' }).code, 'context-omitted');
  assert.throws(() => prepareAgentTranscriptRecord('run-1', 4,
    { kind: 'context', at: new Date().toISOString(), observation: {
      ...observation, cardText: 'password=unredacted' } }), /Unsafe transcript text/);
});

test('Inspector binding keeps exact project, handle and run through focus changes', async () => {
  const one = { workspace: 'file:///one', handle: 'handle-one', runId: 'run-1' };
  const two = { workspace: 'file:///two', handle: 'handle-two', runId: 'run-2' };
  assert.deepEqual(chooseWorkInspectorBinding([{ ...one, active: false }]), one);
  assert.deepEqual(chooseWorkInspectorBinding([{ ...one, active: false }, { ...two, active: true }], one), two);
  assert.deepEqual(chooseWorkInspectorBinding([{ ...one, active: false }, { ...two, active: false }], one), one);
  assert.equal(chooseWorkInspectorBinding([{ ...one, active: false }, { ...two, active: false }],
    { ...one, handle: 'stale-handle' }), undefined);
  const source = await readFile(new URL('../../packages/theia-extension/src/browser/work-inspector-widget.ts', import.meta.url), 'utf8');
  const module = await readFile(new URL('../../packages/theia-extension/src/browser/frontend-module.ts', import.meta.url), 'utf8');
  const css = await readFile(new URL('../../packages/theia-extension/src/browser/work-inspector.css', import.meta.url), 'utf8');
  assert.match(source, /async initializeLayout\(\): Promise<void> \{ await this\.openView\(\{ activate: false, reveal: true \}\); \}/);
  assert.doesNotMatch(source, /onDidInitializeLayout/);
  assert.match(source, /onActivateRequest/);
  assert.match(source, /aria-current/);
  assert.match(source, /Return to live/);
  assert.match(css, /@container \(max-width: 720px\)/);
  assert.match(css, /--theia-focusBorder/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/iu);
  assert.match(module, /bindViewContribution\(bind, WorkInspectorContribution\)/);
  assert.match(module, /WORK_INSPECTOR_ID\)\?\.scheduleRefresh\(\)/);
});

test('actual mock-provider Work requests are observed after card injection for Off, A, B and C', async t => {
  const payloads = [];
  const server = createServer(async (request, response) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    payloads.push(JSON.parse(raw));
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    const base = { id: 'context-fixture', object: 'chat.completion.chunk', created: 1,
      model: 'offline-fixture' };
    const withoutUsage = raw.includes('Off no usage');
    const summarizing = raw.includes('context summarization assistant');
    const compacting = raw.includes('Continuation 0: context');
    response.end([
      { choices: [{ index: 0, delta: { role: 'assistant', content: summarizing ?
        '## Goal\nContinue the active reviewed step.\n## Progress\nPrior provider turn settled.' :
        'Reported done.' }, finish_reason: null }] },
      { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
        ...(withoutUsage ? {} : { usage: { prompt_tokens: compacting ? 3300 : 40,
          completion_tokens: 3, total_tokens: compacting ? 3303 : 43 } }) }
    ].map(item => `data: ${JSON.stringify({ ...base, ...item })}\n\n`).join('') + 'data: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const cwd = await mkdtemp(join(tmpdir(), 'dope-work-inspector-'));
  const host = new PiRuntimeHost();
  const model = { id: 'offline-fixture', name: 'Offline Fixture', api: 'openai-completions',
    provider: 'dope-local', baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    reasoning: false, input: ['text'], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 4096, maxTokens: 512 };
  const overheads = [];
  try {
    await host.start();
    for (const mode of ['Off', 'A', 'B', 'C']) {
      const seen = [];
      await host.openWorkSession(model, cwd, undefined, undefined, [], []);
      const first = mode === 'Off' ? undefined : mode === 'A' ?
        { text: 'DOPE WORK RULE REMINDER (fixture)', sha256: hash('DOPE WORK RULE REMINDER (fixture)'),
          sources: ['task:' + 'a'.repeat(64)] } : card(0);
      const start = payloads.length;
      const answer = await host.runWork(mode === 'Off' ? 'Off no usage' : 'First.',
        async () => { throw new Error('No tool was selected'); },
        event => seen.push(event), undefined, undefined, first);
      assert.equal(answer.text, 'Reported done.');
      if (mode === 'B' || mode === 'C') {
        if (mode === 'C') await host.resetWorkContext(1);
        await host.runWork('Current reviewed Work step 2. Verified candidate fingerprint abc; prior step model-reported done.',
          async () => { throw new Error('No tool was selected'); }, event => seen.push(event),
          undefined, undefined, card(1));
      }
      const requests = seen.filter(event => event.kind === 'context_request').map(event => event.observation);
      const usage = seen.filter(event => event.kind === 'context_usage');
      assert.equal(requests.length, mode === 'B' || mode === 'C' ? 2 : 1, mode);
      assert.equal(usage.length, requests.length, mode);
      assert.ok(usage.every(event => mode === 'Off' ?
        event.measurement === 'unavailable' && event.inputTokens === undefined :
        event.measurement === 'provider-reported' && event.inputTokens === 40), mode);
      assert.equal(requests[0].cardBytes, mode === 'Off' ? 0 : Buffer.byteLength(first.text), mode);
      assert.equal(requests[0].counts.card > 0, mode !== 'Off', mode);
      assert.equal(payloads.length - start, requests.length, mode);
      assert.equal(requests[0].contextId === requests.at(-1).contextId, mode !== 'C', mode);
      if (mode === 'C') assert.ok(requests[1].counts.knowledge > 0);
      overheads.push(...requests.map(item => item.overheadMs));
      await host.closeSession();
    }
    assert.ok(overheads.every(value => value >= 0 && value < 100));
    t.diagnostic(`Observed request capture overhead in mock provider: ${Math.min(...overheads)}–${Math.max(...overheads)} ms across ${overheads.length} requests`);
    await host.openWorkSession(model, cwd, undefined, undefined, [], []);
    const compactEvents = [];
    const rule = { text: 'DOPE WORK RULE REMINDER (compaction fixture)',
      sha256: hash('DOPE WORK RULE REMINDER (compaction fixture)'), sources: ['task:' + 'a'.repeat(64)] };
    for (let turn = 0; turn < 20 && !compactEvents.some(event => event.kind === 'compaction_succeeded'); turn++) {
      try {
        await host.runWork(`Continuation ${turn}: ${'context '.repeat(160)}`,
          async () => { throw new Error('No tool was selected'); }, event => compactEvents.push(event),
          undefined, undefined, turn === 0 ? rule : undefined);
      } catch (error) { t.diagnostic(`Compaction fixture failed at Work turn ${turn}`); throw error; }
    }
    assert.ok(compactEvents.some(event => event.kind === 'compaction_succeeded'));
    const requestEvents = compactEvents.filter(event => event.kind === 'context_request');
    const usageEvents = compactEvents.filter(event => event.kind === 'context_usage');
    assert.deepEqual(usageEvents.map(event => event.requestIndex).sort((a, b) => a - b),
      requestEvents.map(event => event.observation.requestIndex).sort((a, b) => a - b));
    assert.ok(requestEvents.some(event => event.observation.cardBytes === 0),
      'the native summary request has no injected card');
    await host.closeSession();
  } finally {
    host.dispose();
    await new Promise(resolve => server.close(resolve));
    await rm(cwd, { recursive: true, force: true });
  }
});
