import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { observeWorkRequest } from '../../packages/pi-runtime/request-observation.mjs';
import { PiRuntimeHost } from '../../packages/theia-extension/lib/node/pi-runtime-host.js';
import { InferenceAdmission } from '../../packages/theia-extension/lib/node/inference-admission.js';
import { prepareAgentTranscriptRecord } from '../../packages/agent-core/lib/transcript.js';
import { archiveBelongsToSegment, chooseWorkInspectorBinding, projectInspectorArchive } from '../../packages/theia-extension/lib/browser/work-inspector-binding.js';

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
  assert.ok(observation.counts.systemInstructions > 0 && observation.counts.toolDefinitions > 0 &&
    observation.counts.originalTask > 0 && observation.counts.toolResults > 0 &&
    observation.counts.workCard > 0);
  assert.equal(observation.cardBytes, Buffer.byteLength(injected.text));
  assert.doesNotMatch(JSON.stringify(observation), /do-not-save|secrets\/token\.txt/);
  assert.match(observation.cardText, /\[redacted\]/);
  const saved = prepareAgentTranscriptRecord('run-1', 1,
    { kind: 'context', at: new Date().toISOString(), observation });
  assert.equal(saved.kind, 'context');
  assert.deepEqual(saved.observation.counts, observation.counts);
  const summaryBody = { messages: [{ role: 'user', content: 'Summarize the retained context.' }] };
  const summary = observeWorkRequest(summaryBody, JSON.stringify(summaryBody), 'context-12345678', 2,
    injected.text, injected.sha256, injected.sources, 0, 4096);
  assert.equal(summary.cardBytes, 0, 'a configured card is not attributed unless it is in the outgoing request');
  assert.equal(summary.counts.workCard, 0);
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

test('same-step OLD CONTEXT has its own sent-byte category and older observations still load', () => {
  const old = 'OLD CONTEXT — previous attempt for this step\nInterrupted output (unfinished draft): example';
  const body = { messages: [{ role: 'user', content: old }] };
  const observation = observeWorkRequest(body, JSON.stringify(body), 'context-12345678', 1,
    undefined, undefined, undefined, 0, 8192, { oldContext: old, allowOriginalTask: false });
  assert.equal(observation.counts.oldContext, Buffer.byteLength(JSON.stringify(old)));
  assert.equal(observation.counts.originalTask, 0);
  assert.equal(Object.values(observation.counts).reduce((sum, count) => sum + count, 0), observation.requestBytes);
  const absent = { messages: [{ role: 'user', content: 'Current step only' }] };
  assert.equal(observeWorkRequest(absent, JSON.stringify(absent), 'context-12345678', 2,
    undefined, undefined, undefined, 0, 8192, { oldContext: old, allowOriginalTask: false })
    .counts.oldContext, 0);
  assert.equal(prepareAgentTranscriptRecord('run-1', 1,
    { kind: 'context', at: new Date().toISOString(), observation }).observation.counts.oldContext,
  observation.counts.oldContext);
  const { oldContext, ...historicCounts } = observation.counts;
  assert.equal(prepareAgentTranscriptRecord('run-1', 2, { kind: 'context', at: new Date().toISOString(),
    observation: { ...observation, counts: historicCounts, details: [],
      requestBytes: observation.requestBytes - oldContext } }).observation.counts.oldContext, undefined);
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
  assert.match(css, /@container \(max-width: 560px\)/);
  assert.doesNotMatch(css, /max-height:\s*280px/);
  assert.match(css, /dope-work-inspector-graph \{[^}]*flex:\s*1/);
  assert.match(css, /--theia-focusBorder/);
  assert.match(css, /dope-work-inspector-recall/);
  assert.match(css, /dope-work-inspector-archive/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/iu);
  assert.match(module, /bindViewContribution\(bind, WorkInspectorContribution\)/);
  assert.match(module, /WORK_INSPECTOR_ID\)\?\.scheduleRefresh\(\)/);
  assert.match(source, /projectInspectorArchive\(this\.archives, guided\.planId\)/);
  assert.match(source, /readPhaseArchive\(next\.handle, segment\.runId, cursor\)/);
  assert.match(source, /generation !== this\.generation/);
  assert.match(source, /const live = document\.createElement\('button'\)/);
  assert.match(source, /detail\.append\(el\('pre', 'dope-work-inspector-card', record\.excerpt\)\)/);
  assert.doesNotMatch(source, /innerHTML|\.start\(|\.stop\(|submitWorkMessage\(/);
});

test('Guided archive projection binds plan, four phases and recall without adding provider input', () => {
  const segment = { runId: 'run-1', taskId: 'task-1' };
  const owner = { ...segment, projectId: 'project-1' };
  assert.equal(archiveBelongsToSegment(owner, segment, 'project-1'), true);
  assert.equal(archiveBelongsToSegment({ ...owner, runId: 'late-run' }, segment, 'project-1'), false);
  assert.equal(archiveBelongsToSegment({ ...owner, projectId: 'other' }, segment, 'project-1'), false);
  const receipt = { category: 'recall', results: [{ recordId: 'research-read', provenance: 'broker',
    freshness: 'stale', path: 'README.md', excerpt: undefined }] };
  const records = [
    { phase: 'research', kind: 'tool-result', recordId: 'research-read', at: '2026-12-03T00:00:00Z', excerpt: 'safe read' },
    { phase: 'planning', kind: 'plan', recordId: 'plan-1', at: '2026-12-03T00:01:00Z', excerpt: 'sealed plan' },
    { phase: 'implementation', kind: 'tool-result', recordId: 'recall-1', at: '2026-12-03T00:03:00Z', excerpt: JSON.stringify(receipt) },
    { phase: 'implementation', kind: 'status', recordId: 'step-1', at: '2026-12-03T00:04:00Z', excerpt: 'reported done' },
    { phase: 'verification', kind: 'validation', recordId: 'validation-1', at: '2026-12-03T00:05:00Z', excerpt: 'passed' }
  ];
  const result = projectInspectorArchive(records, 'plan-1');
  assert.deepEqual(result.groups.map(group => [group.phase, group.records.length]), [
    ['research', 1], ['planning', 1], ['implementation', 2], ['verification', 1]]);
  assert.equal(result.plan.recordId, 'plan-1');
  assert.equal(result.uniqueExcerptBytes,
    records.reduce((total, record) => total + Buffer.byteLength(record.excerpt), 0));
  assert.ok(result.markers.some(marker => marker.summary.includes('recall-1')));
  assert.deepEqual(result.markers.map(marker => marker.at),
    [...result.markers.map(marker => marker.at)].sort());
  assert.deepEqual(projectInspectorArchive([], undefined).groups.map(group => group.records.length), [0, 0, 0, 0]);
});

test('recalled tool result has its own exact byte category with unknown component tokens', () => {
  const receipt = 'status: completed\n' + JSON.stringify({ category: 'recall', receiptId: 'recall-1',
    results: [{ recordId: 'research-read', freshness: 'current', excerpt: 'safe result' }] });
  const body = { messages: [{ role: 'system', content: 'Work rules' },
    { role: 'assistant', tool_calls: [{ id: 'call-1', type: 'function',
      function: { name: 'archive_recall', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'call-1', content: receipt }] };
  const observed = observeWorkRequest(body, JSON.stringify(body), 'context-1', 1,
    undefined, undefined, undefined, undefined, 4096);
  assert.equal(observed.counts.recalledContext, Buffer.byteLength(JSON.stringify(receipt)));
  assert.equal(observed.counts.workCard, 0);
  assert.equal(Object.values(observed.counts).reduce((sum, value) => sum + value, 0), observed.requestBytes);
  assert.equal(observed.inputTokens, undefined);
});

test('trusted prompt provenance and structured assistant fields have disjoint exact byte categories', () => {
  const parts = [{ category: 'projectInstructions', text: 'AGENTS rules\n\n' },
    { category: 'originalTask', text: 'Build the feature' },
    { category: 'systemInstructions', text: '\n\nDope authority' }];
  const body = { model: 'fixture', max_completion_tokens: 512, messages: [
    { role: 'system', content: 'Pi base instructions' },
    { role: 'user', content: parts.map(part => part.text).join('') },
    { role: 'assistant', content: [{ type: 'text', text: 'I will inspect.' },
      { type: 'reasoning', text: 'private thought' }],
      tool_calls: [{ id: 'read-1', type: 'function', function: { name: 'read', arguments: '{"path":"README.md"}' } }] },
    { role: 'tool', tool_call_id: 'read-1', content: 'password=hidden' },
    { role: 'user', content: 'Please continue', unsupported_field: { opaque: 'data' } }
  ] };
  const raw = JSON.stringify(body);
  const observed = observeWorkRequest(body, raw, 'context-12345678', 1,
    undefined, undefined, undefined, undefined, 8192, { initialParts: parts, initialMessageIndex: 1 });
  assert.equal(observed.requestBytes, Buffer.byteLength(raw));
  assert.equal(Object.values(observed.counts).reduce((sum, value) => sum + value, 0), observed.requestBytes);
  for (const category of ['systemInstructions', 'projectInstructions', 'originalTask', 'userMessages',
    'assistantResponses', 'reasoning', 'toolCalls', 'toolResults', 'unclassified'])
    assert.ok(observed.counts[category] > 0, category);
  assert.equal(observed.effectiveInputLimit, 7680);
  assert.equal(observed.reservedOutputTokens, 512);
  assert.equal(observed.contextWindowSource, 'sealed-loaded-model');
  assert.equal(observed.effectiveInputLimitSource, 'outgoing-generation-reserve');
  assert.doesNotMatch(JSON.stringify(observed), /hidden|private thought/);
  assert.equal(observed.details.find(item => item.category === 'toolCalls').omitted, 'protected');
  assert.equal(prepareAgentTranscriptRecord('run-1', 1,
    { kind: 'context', at: new Date().toISOString(), observation: observed }).kind, 'context');
});

test('compaction summary is classified only with trusted summary provenance', () => {
  const body = { messages: [{ role: 'user', content: [{ type: 'text',
    text: 'Summary follows: exact saved summary' }] }] };
  const observed = observeWorkRequest(body, JSON.stringify(body), 'context-12345678', 1,
    undefined, undefined, undefined, undefined, 32768,
    { compactionSummary: 'exact saved summary' });
  assert.ok(observed.counts.compactionSummary > 0);
  assert.equal(observed.effectiveInputLimit, undefined);
  assert.equal(Object.values(observed.counts).reduce((sum, value) => sum + value, 0), observed.requestBytes);
});

test('Inspector renders selected Guided run from read-only service and keeps keyboard/live selection', async () => {
  class Element {
    constructor(tag) { this.tagName = tag; this.children = []; this.attributes = {}; this.dataset = {}; this.style = {}; this._text = ''; }
    set textContent(value) { this._text = String(value); this.children = []; }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
    append(...items) { this.children.push(...items); }
    replaceChildren(...items) { this._text = ''; this.children = [...items]; }
    setAttribute(name, value) { this.attributes[name] = value; }
    get childElementCount() { return this.children.length; }
    focus() { this.focused = true; }
    querySelector(query) {
      const nodes = [this, ...this.children.flatMap(child => child.all())];
      if (query.includes('aria-current')) return nodes.find(node => node.attributes['aria-current'] === 'true');
      const index = query.match(/data-request-index="(\d+)"/)?.[1];
      return nodes.find(node => node.dataset.requestIndex === index);
    }
    all() { return [this, ...this.children.flatMap(child => child.all())]; }
  }
  class BaseWidget { constructor() { this.node = new Element('widget'); this.title = {}; } addClass() {} }
  class ChatPanelWidget {}
  const source = await readFile(new URL('../../packages/theia-extension/src/browser/work-inspector-widget.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022, experimentalDecorators: true } }).outputText;
  const output = { exports: {} };
  const modules = {
    '@theia/core/lib/browser': { AbstractViewContribution: class {}, ApplicationShell: class {}, WidgetManager: class {} },
    '@theia/core/lib/browser/widgets/widget': { BaseWidget, codicon: () => '' },
    '@theia/core/shared/inversify': { injectable: () => target => target, inject: () => () => {} },
    './chat-panel-widget': { ChatPanelWidget },
    './chat-panel-presentation': { CHAT_PANEL_ID: 'chat', chatLauncherIds: { left: 'left', right: 'right' },
      workLauncherIds: { left: 'work-left', right: 'work-right' } },
    './work-inspector-binding': { archiveBelongsToSegment, chooseWorkInspectorBinding, projectInspectorArchive },
    './work-inspector-update': { updateInspector: (current, fresh) => current.replaceChildren(...fresh.children) }
  };
  runInNewContext(code, { module: output, exports: output.exports, require: name => modules[name],
    document: { createElement: tag => new Element(tag) }, TextEncoder, setInterval, clearInterval });
  for (const limit of [8192, 32768, 65536]) {
    assert.equal(output.exports.contextCapacity(limit / 16, limit).width, 6.25);
    assert.equal(output.exports.contextCapacity(limit / 2, limit).remaining, limit / 2);
    assert.equal(output.exports.contextCapacity(limit, limit).width, 100);
    assert.equal(output.exports.contextCapacity(limit + 1, limit).exceeded, true);
  }
  assert.equal(output.exports.contextCapacity(10, undefined), undefined);
  assert.equal(output.exports.contextCapacity(0, 8192).width, 0);
  assert.equal(output.exports.commonByteWidth(20, 200), 10);
  assert.equal(output.exports.commonByteWidth(20, 0), 0);
  const compose = output.exports.estimateTokenComposition;
  assert.equal(compose({ systemInstructions: 20, toolDefinitions: 10, unclassified: 10 }, 40).total, 10);
  assert.deepEqual(JSON.parse(JSON.stringify(compose({ a: 1, b: 1, c: 1 }, 3, 2).categories)),
    { a: 1, b: 1, c: 0 });
  assert.equal(Object.values(compose({ a: 1, b: 1, c: 1 }, 3, 2).categories)
    .reduce((sum, value) => sum + value, 0), 2);
  assert.deepEqual(JSON.parse(JSON.stringify(compose({ a: 0, b: 0 }, 0).categories)), {});
  assert.deepEqual(JSON.parse(JSON.stringify(compose({}, 0, 7).categories)), { unclassified: 7 });
  assert.equal(compose({ a: 4 }, 8, 4).categories.unclassified, 2);
  assert.equal(output.exports.contextCapacity(3475, 65536).percent.toFixed(1), '5.3');
  const panel = new ChatPanelWidget();
  panel.panel = { mode: 'work', workspace: 'file:///project', work: { kind: 'run', id: 'run-1' } };
  panel.workController = { handle: 'handle-1', selectedRun: { id: 'run-1', taskId: 'task-1' } };
  const calls = [];
  let run = { id: 'run-1', taskId: 'task-1', projectId: 'project-1', executionStrategy: 'guided', status: 'running' };
  let session = { segments: [{ runId: 'run-1', taskId: 'task-1', guided: { phase: 'implementation', status: 'active',
    contextIndex: 2, planId: 'plan-1' }, stepProgress: { activeIndex: 0,
    steps: [{ id: 'step-1', title: 'Build', text: 'Safe step card' }] } }] };
  let archive = [
    { ...run, runId: 'run-1', phase: 'research', kind: 'finding', recordId: 'finding-1',
      at: '2026-12-03T00:00:00Z', excerpt: 'safe finding', provenance: 'model-visible', freshness: 'unknown' },
    { ...run, runId: 'run-1', phase: 'planning', kind: 'plan', recordId: 'plan-1',
      at: '2026-12-03T00:01:00Z', excerpt: 'sealed plan', provenance: 'model-visible', freshness: 'unknown' },
    { ...run, runId: 'run-1', phase: 'implementation', kind: 'tool-result', recordId: 'recall-1',
      at: '2026-12-03T00:03:00Z', excerpt: JSON.stringify({ category: 'recall', results: [{ recordId: 'finding-1',
        provenance: 'model-visible', freshness: 'stale', path: 'README.md' }] }), provenance: 'work', freshness: 'unknown' },
    { ...run, runId: 'run-1', phase: 'verification', kind: 'validation', recordId: 'validation-1',
      at: '2026-12-03T00:04:00Z', excerpt: 'pending validation', provenance: 'validator', freshness: 'unknown' }
  ];
  let observation = { requestIndex: 1, contextId: 'context-1', requestBytes: 100,
    counts: { instructions: 20, tools: 10, history: 20, knowledge: 0, card: 20, other: 30, recall: 0 },
    cardBytes: 10, cardText: 'Safe card', cardHash: 'a'.repeat(64), contextWindow: 4096,
    contextWindowSource: 'sealed-loaded-model', effectiveInputLimit: 3584, reservedOutputTokens: 512,
    overheadMs: 1 };
  let providerTokens = false;
  let usageReceived = false;
  let secondObserved = false;
  const runtime = {
    async readRun(...args) { calls.push(['readRun', ...args]); return run; },
    async readWorkSessionForRun(...args) { calls.push(['readWorkSessionForRun', ...args]); return session; },
    async readPhaseArchive(...args) { calls.push(['readPhaseArchive', ...args]); return { records: archive,
      nextSequence: archive.length, hasMore: false }; },
    async readTranscript(...args) { calls.push(['readTranscript', ...args]); return { entries: [
      { runId: run.id, kind: 'context', at: '2026-12-03T00:02:00Z', observation },
      ...(usageReceived ? [{ runId: run.id, kind: 'context-usage', requestIndex: 1,
        measurement: providerTokens ? 'provider-reported' : 'unavailable',
        ...(providerTokens ? { inputTokens: 42 } : {}) }] : []),
      ...(secondObserved ? [{ runId: run.id, kind: 'context', at: '2026-12-03T00:05:00Z',
        observation: { ...observation, requestIndex: 2 } }] : []),
      { runId: 'foreign', kind: 'context', at: '2026-12-03T00:02:00Z', observation: { ...observation, requestIndex: 2 } }
    ], nextSequence: 3, hasMore: false, incomplete: false }; },
    async readEvents(...args) { calls.push(['readEvents', ...args]); return { events: [
      { runId: run.id, at: '2026-12-03T00:02:30Z', summary: 'Pi context reset' },
      { runId: 'foreign', at: '2026-12-03T00:02:31Z', summary: 'FOREIGN EVENT' }
    ], nextSequence: 2, hasMore: false }; }
  };
  const widget = new output.exports.WorkInspectorWidget(runtime,
    { getWidgets: () => [panel], tryGetWidget: () => undefined }, { activeWidget: panel });
  await widget.refresh();
  const visible = widget.node.textContent;
  assert.match(visible, /Guided implementation · active/);
  assert.match(visible, /sealed plan/);
  assert.match(visible, /Recalled finding-1.*stale/);
  assert.match(visible, /Current ~25 tokens/);
  assert.match(visible, /rough bytes ÷ 4/);
  assert.match(visible, /Unique retained archive excerpts/);
  assert.doesNotMatch(visible, /FOREIGN EVENT|Request 2/);
  observation = { ...observation, cardBytes: 0, cardText: undefined, cardHash: undefined,
    details: [{ category: 'workCard', text: 'Exact current step.', bytes: 20,
      identity: 'message 2 · user', truncated: false }] };
  widget.dirty = true;
  await widget.refresh();
  assert.match(widget.node.textContent, /Current Work Step in provider request.*Exact current step\./);
  observation = { ...observation, cardBytes: 10, cardText: 'Safe card', cardHash: 'a'.repeat(64),
    details: undefined };
  const activeSession = session;
  const activeArchive = archive;
  session = { segments: [{ runId: 'run-1', taskId: 'task-1', guided: {
    phase: 'research-planning', status: 'settled', contextIndex: 0 } }] };
  archive = [{ ...activeArchive[1], phase: 'research-planning' }];
  widget.dirty = true;
  await widget.refresh();
  assert.match(widget.node.textContent, /Plan sealed · Implementation context not started/);
  assert.match(widget.node.textContent, /sealed plan/);
  session = activeSession;
  archive = activeArchive;
  widget.dirty = true;
  await widget.refresh();
  let request = widget.node.all().find(node => node.dataset.requestIndex === '1');
  let bar = request.children.find(child => child.className === 'dope-work-inspector-bar');
  assert.equal(bar.children.length, 5);
  assert.equal(bar.children[0].style.width, `${100 * 5 / 4096}%`);
  assert.equal(bar.children.reduce((sum, child) => sum + Number.parseFloat(child.style.width), 0), 100 * 25 / 4096);
  providerTokens = true;
  usageReceived = true;
  widget.dirty = true;
  await widget.refresh();
  assert.match(widget.node.textContent, /Current 42 tokens/);
  assert.match(widget.node.textContent, /remaining context 4,054 tokens/);
  request = widget.node.all().find(node => node.dataset.requestIndex === '1');
  bar = request.children.find(child => child.className === 'dope-work-inspector-bar');
  assert.equal(bar.children.reduce((sum, child) => sum + Number.parseFloat(child.style.width), 0), 100 * 42 / 4096);
  assert.match(request.attributes['aria-label'], /of 4,096 configured context tokens/);
  request.onclick();
  assert.equal(widget.node.querySelector('[aria-current="true"]').focused, true);
  secondObserved = true;
  widget.dirty = true;
  await widget.refresh();
  assert.equal(widget.node.all().find(node => node.dataset.requestIndex === '1').attributes['aria-current'], 'true');
  assert.equal(widget.node.all().filter(node => node.dataset.requestIndex === '2').length, 1);
  widget.node.all().find(node => node.tagName === 'button' && node.textContent === 'Bytes').onclick();
  assert.equal(widget.node.all().find(node => node.dataset.requestIndex === '1').attributes['aria-current'], 'true');
  assert.equal(widget.node.all().find(node => node.dataset.requestIndex === '1')
    .children.find(child => child.className === 'dope-work-inspector-bar').children[0].style.width, '20%');
  widget.node.all().find(node => node.tagName === 'button' && node.textContent === 'Tokens').onclick();
  const live = widget.node.all().find(node => node.tagName === 'button' && node.textContent === 'Return to live');
  assert.equal(live.disabled, false);
  live.onclick();
  assert.equal(widget.node.all().find(node => node.textContent === 'Return to live').disabled, true);
  assert.equal(widget.node.all().find(node => node.dataset.requestIndex === '2').attributes['aria-current'], 'true');
  run = { ...run, contextUtilization: [{ contextId: 'context-1', phase: 'implementation', stepIndex: 0,
    contextWindow: 4096, reservedOutputTokens: 512, effectiveInputLimit: 3584,
    observedRequests: 70, reportedRequests: 69, unavailableRequests: 1,
    lastRequestIndex: 70, lastAt: '2026-12-03T00:06:00Z', currentInputTokens: 3000,
    currentMeasurement: 'provider-reported', highestInputTokens: 3200,
    peakUtilization: 100 * 3200 / 3584, peakFullUtilization: 100 * 3200 / 4096,
    peakInputTokens: 3200, peakRequestIndex: 68, peakAt: '2026-12-03T00:05:30Z',
    peakEffectiveInputLimit: 3584, peakContextWindow: 4096, minimumHeadroom: 384,
    observedCompactions: 1, compactions: [{ at: '2026-12-03T00:05:00Z', result: 'succeeded',
      reason: 'threshold', beforeEstimate: 3100, afterEstimate: 900 }] }] };
  widget.dirty = true;
  await widget.refresh();
  assert.match(widget.node.textContent, /#68.*context peak/);
  assert.match(widget.node.textContent, /#70.*latest observed/);
  assert.match(widget.node.textContent, /Minimum effective headroom: 384 tokens/);
  assert.match(widget.node.textContent, /Compactions: 1 observed/);
  assert.equal(widget.node.all().find(node => node.dataset.requestIndex === '2').attributes['aria-current'], 'false');
  widget.node.all().find(node => node.tagName === 'button' && node.textContent === 'Bytes').onclick();
  assert.doesNotMatch(widget.node.textContent, /#70.*latest observed/);
  widget.node.all().find(node => node.tagName === 'button' && node.textContent === 'Tokens').onclick();
  assert.ok(calls.every(call => call[0].startsWith('read')));
  secondObserved = false;
  panel.panel.work.id = 'run-standard';
  panel.workController.selectedRun.id = 'run-standard';
  run = { ...run, id: 'run-standard', executionStrategy: 'standard', status: 'failed', contextUtilization: undefined };
  session = { segments: [{ runId: 'run-standard', taskId: 'task-1' }] };
  archive = [];
  providerTokens = false;
  usageReceived = false;
  observation = { ...observation, cardBytes: 0, cardText: undefined, cardHash: undefined, details: undefined,
    counts: { ...observation.counts, card: 0, other: 50 } };
  await widget.refresh();
  assert.match(widget.node.textContent, /Standard Agent · no injected card or artificial steps/);
  assert.match(widget.node.textContent, /No card in this provider request/);
  assert.match(widget.node.textContent, /Current ~25 tokens/);
  assert.match(widget.node.textContent, /usage unavailable · run failed/);
  assert.match(widget.node.textContent, /Actual outgoing request 100 bytes/);
  usageReceived = true;
  widget.dirty = true;
  await widget.refresh();
  assert.match(widget.node.textContent, /usage unavailable · run failed/);
  assert.doesNotMatch(widget.node.textContent, /Guided implementation|sealed plan|Recalled finding/);
  assert.equal(widget.node.all().filter(node => node.dataset.requestIndex === '1').length, 1);
  assert.ok(calls.some(call => call[0] === 'readRun' && call[2] === 'run-standard'));
  widget.selectedIndex = 99;
  widget.render();
  assert.match(widget.node.textContent, /Request 99 detail is unavailable or evicted/);
  panel.panel.work.id = 'run-foreign';
  panel.workController.selectedRun.id = 'run-foreign';
  run = { ...run, id: 'run-foreign', executionStrategy: 'guided' };
  session = { segments: [{ runId: 'run-foreign', taskId: 'task-1', guided: {
    phase: 'research', status: 'active', contextIndex: 0 } }] };
  archive = [{ ...archive[0], runId: 'other-run', taskId: 'task-1', projectId: 'project-1' }];
  await widget.refresh();
  assert.match(widget.node.textContent, /Archive owner mismatch/);
  assert.doesNotMatch(widget.node.textContent, /safe finding/);
  let releaseLate;
  runtime.readRun = async (_handle, runId) => runId === 'run-late' ?
    new Promise(resolve => { releaseLate = () => resolve({ ...run, id: 'run-late' }); }) : run;
  panel.panel.work.id = 'run-late';
  panel.workController.selectedRun.id = 'run-late';
  session = { segments: [{ runId: 'run-late', taskId: 'task-1' }] };
  const late = widget.refresh();
  panel.panel.work.id = 'run-final';
  panel.workController.selectedRun.id = 'run-final';
  run = { ...run, id: 'run-final', executionStrategy: 'standard' };
  session = { segments: [{ runId: 'run-final', taskId: 'task-1' }] };
  archive = [];
  await widget.refresh();
  releaseLate();
  await late;
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.match(widget.node.textContent, /Run run-final · standard/);
  assert.doesNotMatch(widget.node.textContent, /Run run-late/);
});

test('Standard mock-provider Work request has zero card and continuous context', async () => {
  const payloads = [];
  const server = createServer(async (request, response) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    payloads.push(JSON.parse(raw));
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    const base = { id: 'standard-fixture', object: 'chat.completion.chunk', created: 1,
      model: 'offline-fixture' };
    response.end([
      { choices: [{ index: 0, delta: { role: 'assistant', content: 'Reported done.' }, finish_reason: null }] },
      { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
        usage: { prompt_tokens: 40, completion_tokens: 3, total_tokens: 43 } }
    ].map(item => `data: ${JSON.stringify({ ...base, ...item })}\n\n`).join('') + 'data: [DONE]\n\n');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const cwd = await mkdtemp(join(tmpdir(), 'dope-work-inspector-'));
  const host = new PiRuntimeHost(undefined, undefined, new InferenceAdmission());
  const model = { id: 'offline-fixture', name: 'Offline Fixture', api: 'openai-completions',
    provider: 'dope-local', baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
    reasoning: false, input: ['text'], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 4096, maxTokens: 512 };
  try {
    await host.start();
    await host.openWorkSession(model, cwd, undefined, undefined, [], []);
    host.bindInference({ endpoint: model.baseUrl, connectionId: 'fixture', modelId: model.id,
      ownerId: 'fixture-work', priority: 'background' });
    const events = [];
    await host.runWork('Original accepted task.', async () => { throw new Error('No tool selected'); },
      event => events.push(event));
    await host.runWork('Continue the same task.', async () => { throw new Error('No tool selected'); },
      event => events.push(event));
    const requests = events.filter(event => event.kind === 'context_request').map(event => event.observation);
    assert.equal(requests.length, 2);
    assert.ok(requests.every(item => item.cardBytes === 0 && item.counts.workCard === 0));
    assert.equal(requests[0].contextId, requests[1].contextId);
    assert.match(JSON.stringify(payloads[1]), /Original accepted task/);
    assert.ok(payloads.every(payload => !Object.hasOwn(payload, 'promptParts')));
    assert.ok(requests.every(item => item.overheadMs >= 0 && item.overheadMs <= 10000));
    await host.closeSession();
  } finally {
    host.dispose();
    await new Promise(resolve => server.close(resolve));
    await rm(cwd, { recursive: true, force: true });
  }
});
