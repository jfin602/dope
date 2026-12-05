import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import puppeteer from 'puppeteer';
import ts from 'typescript';

test('connected Inspector keeps reading state through live mock telemetry and errors', async t => {
  const chrome = process.env.CHROME_BIN ?? '/usr/bin/google-chrome';
  if (!existsSync(chrome)) { t.skip('Chrome unavailable'); return; }
  const compile = async path => ts.transpileModule(await readFile(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true }
  }).outputText;
  const widgetCode = await compile('packages/theia-extension/src/browser/work-inspector-widget.ts');
  const updateCode = await compile('packages/theia-extension/src/browser/work-inspector-update.ts');
  const bindingCode = await compile('packages/theia-extension/src/browser/work-inspector-binding.ts');
  const browser = await puppeteer.launch({ headless: true, executablePath: chrome, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1000, height: 600 });
    await page.setContent('<main id="host"></main>');
    await page.addStyleTag({ content: await readFile('packages/theia-extension/src/browser/work-inspector.css', 'utf8') +
      '#host { width: 800px; height: 500px; overflow: auto } .dope-work-inspector { height: 500px }' +
      '.dope-work-inspector-archive pre { white-space: pre; overflow-wrap: normal }' });
    const result = await page.evaluate(async ({ widgetCode, updateCode, bindingCode }) => {
      const load = (code, imports = {}) => {
        const module = { exports: {} };
        new Function('module', 'exports', 'require', code)(module, module.exports, name => imports[name]);
        return module.exports;
      };
      const binding = load(bindingCode);
      const update = load(updateCode);
      class BaseWidget {
        constructor() { this.node = document.createElement('div'); this.title = {}; }
        addClass(name) { this.node.classList.add(name); }
      }
      class ChatPanelWidget {}
      const widgetModule = load(widgetCode, {
        '@theia/core/lib/browser': { AbstractViewContribution: class {} },
        '@theia/core/lib/browser/widgets/widget': { BaseWidget, codicon: () => '' },
        '@theia/core/shared/inversify': { injectable: () => value => value, inject: () => () => {} },
        './chat-panel-widget': { ChatPanelWidget },
        './chat-panel-presentation': { CHAT_PANEL_ID: 'chat', chatLauncherIds: { left: 'left', right: 'right' },
          workLauncherIds: { left: 'work-left', right: 'work-right' } },
        './work-inspector-binding': binding,
        './work-inspector-update': update
      });
      const panel = new ChatPanelWidget();
      panel.panel = { mode: 'work', workspace: 'file:///project', work: { kind: 'run', id: 'run-1' } };
      panel.workController = { handle: 'handle', selectedRun: { id: 'run-1', taskId: 'task' } };
      let fail = false;
      const entries = [];
      const archives = [{ runId: 'run-1', taskId: 'task', projectId: 'project', phase: 'research-planning',
        kind: 'source', recordId: 'source-1', at: '2026-12-04T00:00:00.000Z', provenance: 'work',
        freshness: 'current', excerpt: `${'Long source line '.repeat(80)}\n${'Read this retained source evidence.\n'.repeat(100)}` },
        { runId: 'run-1', taskId: 'task', projectId: 'project', phase: 'research-planning',
          kind: 'plan', recordId: 'plan-1', at: '2026-12-04T00:00:00.100Z', provenance: 'work',
          freshness: 'current', excerpt: 'Sealed plan evidence.' }];
      const events = [];
      const runtime = {
        readRun: async (_handle, id) => {
          if (fail) { fail = false; throw Error('temporary'); }
          return { id, taskId: 'task', projectId: 'project', executionStrategy: 'guided', status: 'running' };
        },
        readWorkSessionForRun: async (_handle, id) => ({ segments: [{ runId: id, taskId: 'task',
          guided: { phase: 'research-planning', status: 'active', contextIndex: 0, planId: 'plan-1' },
          stepProgress: { activeIndex: 0, steps: [{ id: 'step-1', title: 'Build', text: 'Step text' }] } }] }),
        readPhaseArchive: async (_handle, _id, cursor) => ({ records: archives.slice(cursor),
          nextSequence: archives.length, hasMore: false }),
        readTranscript: async (_handle, _id, cursor) => ({ entries: entries.slice(cursor),
          nextSequence: entries.length, hasMore: false, incomplete: false }),
        readEvents: async (_handle, _id, cursor) => ({ events: events.slice(cursor),
          nextSequence: events.length, hasMore: false })
      };
      const widget = new widgetModule.WorkInspectorWidget(runtime,
        { getWidgets: () => [panel], tryGetWidget: () => undefined }, { activeWidget: panel });
      document.querySelector('#host').append(widget.node);
      widget.node.style.height = '500px';
      const tick = async index => {
        if (index === 28) archives.push({ runId: 'run-1', taskId: 'task', projectId: 'project',
          phase: 'research-planning', kind: 'source', recordId: 'source-2',
          at: '2026-12-04T00:00:28.000Z', provenance: 'work', freshness: 'current', excerpt: 'New source' });
        entries.push({ runId: panel.panel.work.id, kind: 'context', at: new Date(Date.UTC(2026, 11, 4, 0, 0, index)).toISOString(),
          observation: { requestIndex: index, contextId: 'context-1', requestBytes: 400,
            counts: { systemInstructions: 200, toolResults: 200 }, contextWindow: 4096,
            details: [{ category: 'systemInstructions', identity: 'system', bytes: 200,
              text: 'Select and copy this context detail.' }] } });
        events.push({ runId: panel.panel.work.id, at: new Date(Date.UTC(2026, 11, 4, 0, 0, index)).toISOString(),
          summary: `Guided request ${index} observed` });
        widget.dirty = true; await widget.refresh();
      };
      for (let index = 1; index <= 22; index++) await tick(index);
      const phase = widget.node.querySelector('[data-inspector-key="phase:research-planning"]');
      const source = widget.node.querySelector('[data-inspector-key="record-detail:research-planning:source-1"]');
      phase.open = true; source.open = true;
      const plan = widget.node.querySelector('[data-inspector-key="plan:plan-1"]');
      const step = widget.node.querySelector('[data-inspector-key="step-detail:step-1"]');
      const promptCard = widget.node.querySelector('[data-inspector-key="request-card:22"]');
      const knowledge = widget.node.querySelector('[data-inspector-key="knowledge:22"]');
      const closed = widget.node.querySelector('[data-inspector-key="phase:implementation"]');
      const prompts = widget.node.querySelector('.dope-work-inspector-prompts');
      const sequence = widget.node.querySelector('.dope-work-inspector-sequence');
      const initialLayout = { stepCollapsed: !step.open, planCollapsed: !plan.open,
        cardCollapsed: !promptCard.open, knowledgeCollapsed: !knowledge.open,
        promptAtBottom: Math.abs(prompts.getBoundingClientRect().bottom - sequence.getBoundingClientRect().bottom) < 16,
        graphHeight: widget.node.querySelector('.dope-work-inspector-graph').clientHeight,
        graphFill: Math.abs(widget.node.querySelector('.dope-work-inspector-composition').getBoundingClientRect().bottom -
          widget.node.querySelector('.dope-work-inspector-graph').getBoundingClientRect().bottom) < 20 };
      plan.open = false; step.open = false; closed.open = false;
      promptCard.open = true;
      const archiveScroll = source.querySelector('pre');
      archiveScroll.scrollTop = 90;
      archiveScroll.scrollLeft = 30;
      const graph = widget.node.querySelector('.dope-work-inspector-graph');
      graph.scrollTop = 60;
      graph.scrollLeft = 8;
      const request = widget.node.querySelector('[data-request-index="2"]');
      request.click();
      const category = widget.node.querySelector('[data-inspector-key="category:2:systemInstructions"]');
      category.open = true;
      const pre = category.querySelector('pre').firstChild;
      const range = document.createRange(); range.setStart(pre, 0); range.setEnd(pre, 6);
      const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
      request.focus();
      const before = { graphTop: graph.scrollTop, graphLeft: graph.scrollLeft,
        archiveTop: archiveScroll.scrollTop, archiveLeft: archiveScroll.scrollLeft, selected: selection.toString(),
        request, category, source, phase, graph };
      for (let index = 23; index <= 32; index++) await tick(index);
      const after = {
        liveCount: widget.node.querySelectorAll('.dope-work-inspector-request').length,
        phaseSame: phase === widget.node.querySelector('[data-inspector-key="phase:research-planning"]'),
        sourceSame: source === widget.node.querySelector('[data-inspector-key="record-detail:research-planning:source-1"]'),
        categorySame: category === widget.node.querySelector('[data-inspector-key="category:2:systemInstructions"]'),
        requestSame: request === widget.node.querySelector('[data-request-index="2"]'),
        graphSame: graph === widget.node.querySelector('.dope-work-inspector-graph'),
        phaseOpen: phase.open, sourceOpen: source.open, categoryOpen: category.open,
        newSourceVisible: !!phase.querySelector('[data-inspector-key="record-detail:research-planning:source-2"]'),
        planClosed: !plan.open, stepClosed: !step.open, otherPhaseClosed: !closed.open,
        cardOpen: promptCard.open, knowledgeClosed: !knowledge.open,
        graphTop: graph.scrollTop, graphLeft: graph.scrollLeft,
        archiveTop: archiveScroll.scrollTop, archiveLeft: archiveScroll.scrollLeft,
        selected: selection.toString(), focused: document.activeElement === request,
        historical: request.getAttribute('aria-current') === 'true'
      };
      widget.node.querySelector('.dope-work-inspector-units button:nth-child(2)').click();
      after.unitPreserved = category.open && request.getAttribute('aria-current') === 'true';
      fail = true; widget.dirty = true; await widget.refresh();
      after.errorPreserved = !!widget.node.querySelector('.dope-work-inspector-error') &&
        widget.node.querySelector('[data-request-index="2"]') === request;
      widget.dirty = true; await widget.refresh();
      after.recovered = !widget.node.querySelector('.dope-work-inspector-error');
      const anchor = [...graph.querySelectorAll('[data-inspector-key]')]
        .find(item => item.getBoundingClientRect().top >= graph.getBoundingClientRect().top &&
          item.getBoundingClientRect().bottom <= graph.getBoundingClientRect().bottom);
      const anchorOffset = anchor.getBoundingClientRect().top - graph.getBoundingClientRect().top;
      events.push({ runId: 'run-1', at: '2026-12-04T00:00:00.500Z', summary: 'Guided earlier event' });
      widget.dirty = true; await widget.refresh();
      await new Promise(resolve => requestAnimationFrame(resolve));
      after.anchorHeld = Math.abs(anchor.getBoundingClientRect().top - graph.getBoundingClientRect().top - anchorOffset) <= 1;
      graph.scrollTop = graph.scrollHeight;
      await tick(33);
      after.bottomFollowed = graph.scrollHeight - graph.clientHeight - graph.scrollTop <= 2;
      panel.panel.work.id = 'run-2'; panel.workController.selectedRun.id = 'run-2';
      entries.length = 0; archives.length = 0; events.length = 0;
      await widget.refresh();
      after.runReset = !widget.node.querySelector('[data-request-index="2"]') &&
        !widget.node.querySelector('[data-inspector-key="phase:research-planning"]').open;
      document.querySelector('#host').style.width = '480px';
      await new Promise(resolve => requestAnimationFrame(resolve));
      after.sideGraphFill = Math.abs(widget.node.querySelector('.dope-work-inspector-composition').getBoundingClientRect().bottom -
        widget.node.querySelector('.dope-work-inspector-graph').getBoundingClientRect().bottom) < 20;
      return { initialLayout, before: { graphTop: before.graphTop, graphLeft: before.graphLeft,
        archiveTop: before.archiveTop, archiveLeft: before.archiveLeft, selected: before.selected }, after };
    }, { widgetCode, updateCode, bindingCode });
    assert.equal(result.after.liveCount, 32);
    assert.equal(result.initialLayout.stepCollapsed, true);
    assert.equal(result.initialLayout.planCollapsed, true);
    assert.equal(result.initialLayout.cardCollapsed, true);
    assert.equal(result.initialLayout.knowledgeCollapsed, true);
    assert.equal(result.initialLayout.promptAtBottom, true);
    assert.equal(result.initialLayout.graphFill, true);
    assert.ok(result.initialLayout.graphHeight > 280);
    assert.equal(result.after.sideGraphFill, true);
    for (const field of ['phaseSame', 'sourceSame', 'categorySame', 'requestSame', 'graphSame',
      'phaseOpen', 'sourceOpen', 'categoryOpen', 'newSourceVisible', 'planClosed', 'stepClosed', 'otherPhaseClosed',
      'cardOpen', 'knowledgeClosed',
      'focused', 'historical', 'unitPreserved', 'errorPreserved', 'recovered', 'runReset',
      'anchorHeld', 'bottomFollowed']) assert.equal(result.after[field], true, field);
    assert.equal(result.after.graphTop, result.before.graphTop);
    assert.equal(result.after.graphLeft, result.before.graphLeft);
    assert.equal(result.after.archiveTop, result.before.archiveTop);
    assert.equal(result.after.archiveLeft, result.before.archiveLeft);
    assert.ok(result.before.archiveLeft > 0);
    assert.equal(result.after.selected, result.before.selected);
  } finally { await browser.close(); }
});
