import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { build } from 'esbuild';
import puppeteer from 'puppeteer';
import { WorkTranscriptReveal } from '../../packages/theia-extension/lib/browser/work-conversation-presentation.js';
import { readFile } from 'node:fs/promises';

test('Work reveal modes retain exact text, buffer only live additions, and drain once', () => {
    for (const mode of ['paragraphs', 'short-chunks', 'live-tokens'] as const) {
        const state = new WorkTranscriptReveal();
        const initial = state.show('saved', 'Saved text', mode, false);
        assert.equal(initial.text, 'Saved text');
        assert.equal(initial.changed, false);
        state.finishSnapshot();
        state.beginSnapshot();
        const first = state.show('live', 'First sentence. Second', mode, false);
        assert.equal(first.text, mode === 'short-chunks' ? 'First sentence. ' :
            mode === 'live-tokens' ? 'First sentence. Second' : '');
        assert.equal(first.pending, mode !== 'live-tokens');
        state.beginSnapshot();
        const repeated = state.show('live', 'First sentence. Second', mode, false);
        assert.equal(repeated.text, first.text);
        assert.equal(repeated.changed, false);
        state.beginSnapshot();
        const final = state.show('live', 'First sentence. Second', mode, true);
        assert.equal(final.text, 'First sentence. Second');
        assert.equal(final.pending, false);
        assert.equal(state.show('live', 'First sentence. Second', mode, true).changed, false);
    }
});

test('focused Work display settings keep streamed text, status, and Stop Work current', async t => {
    const browserPath = process.env.CHROME_BIN ?? '/usr/bin/google-chrome';
    if (!existsSync(browserPath)) { t.skip('Chrome unavailable'); return; }
    const widgetBundle = await build({ entryPoints: ['packages/theia-extension/src/browser/chat-panel-widget.ts'],
        bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'DopeWidget',
        loader: { '.css': 'empty' } });
    const presentation = await build({ entryPoints: ['packages/theia-extension/src/browser/work-conversation-presentation.ts'],
        bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'DopeWork',
        plugins: [{ name: 'presentation-link-policy', setup(plugin) {
            plugin.onResolve({ filter: /chat-panel-presentation$/ }, () => ({ path: 'link-policy', namespace: 'test' }));
            plugin.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const safeChatLink = () => false;' }));
        } }]
    });
    const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], executablePath: browserPath });
    try {
        const page = await browser.newPage();
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await page.setRequestInterception(true);
        page.on('request', request => request.respond({ status: 200, contentType: 'text/html', body: '<div class="dope-chat-panel" id="panel" tabindex="-1">' +
            '<div class="dope-chat-content-work" id="content" style="height:240px;display:flex;flex-direction:column">' +
            '<section class="dope-chat-transcript-region" style="height:160px;flex:none">' +
            '<div class="dope-chat-scroll dope-work-scroll" style="height:160px;overflow:auto"></div></section>' +
            '<div class="dope-work-conversation-composer" style="height:40px">' +
            '<button aria-label="Stop Work">Stop Work</button></div></div></div>' }));
        await page.goto('http://dope.local/');
        await page.addStyleTag({ content: await readFile('packages/theia-extension/src/browser/dope.css', 'utf8') });
        await page.addScriptTag({ content: widgetBundle.outputFiles[0].text });
        await page.addScriptTag({ content: presentation.outputFiles[0].text });
        const result = await page.evaluate(async () => {
            const widget = Object.create((window as any).DopeWidget.ChatPanelWidget.prototype);
            Object.defineProperty(widget, 'node', { value: document.getElementById('panel') });
            Object.defineProperty(widget, 'isDisposed', { value: false });
            widget.content = document.getElementById('content');
            widget.panel = { mode: 'work', work: { kind: 'run', id: 'run-1' } };
            const at = (n: number) => `2026-12-05T00:00:0${n}.000Z`;
            const run = { id: 'run-1', taskId: 'task-1', status: 'running', executionStrategy: 'guided',
                startedAt: at(0), createdAt: at(0) };
            const entries: any[] = [{ runId: run.id, kind: 'reasoning', sequence: 1, at: at(1),
                text: 'First sentence.\n\n', truncated: false }];
            widget.workController = { selectedRun: run, transcript: entries, session: undefined,
                selectedTask: { id: 'task-1', instructions: 'Do the task' }, tasks: [], runs: [run], events: [] };
            widget.workReveal = new (window as any).DopeWork.WorkTranscriptReveal();
            widget.workDisplayMode = 'paragraphs'; widget.workFadeIn = true;
            widget.workFollow = { restore: (top: number) => top, latestBelow: false };
            const region = widget.content.querySelector('.dope-chat-transcript-region')!;
            const scroll = widget.content.querySelector('.dope-work-scroll')!;
            const draw = () => {
                const old = scroll.querySelector('.dope-work-transcript');
                const fresh = widget.renderSelectedWorkConversation(run);
                if (old) old.replaceWith(fresh); else scroll.append(fresh);
                region.querySelectorAll('.dope-chat-settings-backdrop, .dope-chat-settings-overlay')
                    .forEach((node: Element) => node.remove());
                if (widget.workSettingsOpen) {
                    const backdrop = document.createElement('div');
                    backdrop.className = 'dope-chat-settings-backdrop';
                    backdrop.onclick = () => widget.closeWorkSettings();
                    const overlay = widget.renderWorkSettings();
                    if (widget.workSettingsEntering) {
                        backdrop.classList.add('dope-chat-settings-entering');
                        overlay.classList.add('dope-chat-settings-entering');
                        widget.workSettingsEntering = false;
                    }
                    region.append(backdrop, overlay);
                }
            };
            widget.render = () => { if (!widget.deferInteractiveRender()) draw(); };
            widget.content.addEventListener('change', (event: Event) => {
                if (event.target instanceof HTMLSelectElement) {
                    widget.selectChangeInProgress = true;
                    queueMicrotask(() => { widget.selectChangeInProgress = false; });
                }
            }, true);
            draw();
            const composer = widget.content.querySelector<HTMLElement>('.dope-work-conversation-composer')!;
            const beforeBounds = { scroll: scroll.getBoundingClientRect().toJSON(),
                composer: composer.getBoundingClientRect().toJSON() };
            widget.toggleWorkSettings();
            const afterBounds = { scroll: scroll.getBoundingClientRect().toJSON(),
                composer: composer.getBoundingClientRect().toJSON() };
            const stopButton = widget.content.querySelector<HTMLButtonElement>('[aria-label="Stop Work"]')!;
            const stopBox = stopButton.getBoundingClientRect();
            const stopReachable = stopButton.contains(document.elementFromPoint(
                stopBox.left + stopBox.width / 2, stopBox.top + stopBox.height / 2));
            const mode = widget.content.querySelector<HTMLSelectElement>('[aria-label="Work display mode"]')!;
            mode.focus();
            scroll.scrollTop = 12;
            const top = scroll.scrollTop;
            entries.push({ runId: run.id, kind: 'reasoning', sequence: 2, at: at(2),
                text: 'Second sentence.\n\n', truncated: false });
            widget.render();
            const first = scroll.textContent ?? '';
            const focusedAfterStream = document.activeElement === mode && mode.isConnected;
            mode.value = 'short-chunks'; mode.dispatchEvent(new Event('change', { bubbles: true }));
            const changedMode = widget.workDisplayMode === 'short-chunks';
            const transcript = scroll.querySelector('.dope-work-transcript')!;
            const replacement = widget.content.querySelector<HTMLSelectElement>('[aria-label="Work display mode"]')!;
            replacement.focus();
            entries.push({ runId: run.id, kind: 'reasoning', sequence: 3, at: at(3),
                text: 'Third sentence. ', truncated: false });
            widget.render();
            const second = scroll.textContent ?? '';
            const stopWhileRunning = !widget.content.querySelector<HTMLButtonElement>('[aria-label="Stop Work"]')!.disabled;
            run.status = 'cancelled'; run.endedAt = at(4);
            widget.render();
            const settled = scroll.textContent ?? '';
            const stopAfterSettlement = widget.content.querySelector<HTMLButtonElement>('[aria-label="Stop Work"]')!.disabled;
            const saved = (window as any).DopeWork.renderWorkConversation(undefined, entries, undefined,
                'Do the task', undefined, [run], run, []).textContent ?? '';
            const scrollKept = scroll.scrollTop === top;
            const settingsAnimation = getComputedStyle(widget.content.querySelector('.dope-work-display-settings')!).animationName;
            const transcriptMounted = transcript === scroll.querySelector('.dope-work-transcript');
            replacement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            await new Promise(resolve => setTimeout(resolve, 10));
            const escapeClosed = !widget.workSettingsOpen;
            widget.toggleWorkSettings(); widget.content.querySelector<HTMLButtonElement>('[aria-label="Close Work settings"]')!.click();
            const pullClosed = !widget.workSettingsOpen;
            widget.toggleWorkSettings(); widget.content.querySelector<HTMLElement>('.dope-chat-settings-backdrop')!.click();
            const backdropClosed = !widget.workSettingsOpen;
            widget.toggleWorkSettings(); widget.toggleWorkSettings();
            const toolbarClosed = !widget.workSettingsOpen;
            (window as any).testWorkWidget = widget;
            return { first, second, settled, saved, focusedAfterStream, changedMode, stopWhileRunning,
                stopAfterSettlement, scrollKept, settingsAnimation, escapeClosed, pullClosed, backdropClosed,
                toolbarClosed, transcriptMounted, boundsUnchanged: JSON.stringify(beforeBounds) === JSON.stringify(afterBounds),
                stopReachable };
        });
        assert.match(result.first, /First sentence\.[\s\S]*Second sentence\./);
        assert.match(result.second, /First sentence\.[\s\S]*Second sentence\.[\s\S]*Third sentence\./);
        assert.match(result.settled, /Work canceled\./);
        for (const text of ['First sentence.', 'Second sentence.', 'Third sentence.']) {
            assert.equal(result.settled.split(text).length - 1, 1);
            assert.equal(result.saved.split(text).length - 1, 1);
        }
        assert.equal(result.focusedAfterStream, true);
        assert.equal(result.changedMode, true);
        assert.equal(result.stopWhileRunning, true);
        assert.equal(result.stopAfterSettlement, true);
        assert.equal(result.scrollKept, true);
        assert.equal(result.boundsUnchanged, true);
        assert.equal(result.stopReachable, true);
        assert.equal(result.settingsAnimation, 'none');
        assert.equal(result.escapeClosed && result.pullClosed && result.backdropClosed && result.toolbarClosed, true,
            JSON.stringify(result));
        assert.equal(result.transcriptMounted, true);
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
        const motion = await page.evaluate(async () => {
            const widget = (window as any).testWorkWidget;
            widget.toggleWorkSettings();
            const entering = getComputedStyle(widget.content.querySelector('.dope-work-display-settings')).animationName;
            widget.toggleWorkSettings();
            await new Promise(resolve => setTimeout(resolve, 180));
            return { entering, closed: !widget.workSettingsOpen &&
                !widget.content.querySelector('.dope-work-display-settings') };
        });
        assert.deepEqual(motion, { entering: 'dope-chat-settings-in', closed: true });
    } finally { await browser.close(); }
});

test('live Work blocks preserve Markdown, ordering, disclosure, and reduced motion', async t => {
    const browserPath = process.env.CHROME_BIN ?? '/usr/bin/google-chrome';
    if (!existsSync(browserPath)) { t.skip('Chrome unavailable'); return; }
    const presentation = await build({
        entryPoints: ['packages/theia-extension/src/browser/work-conversation-presentation.ts'],
        bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'DopeWork',
        plugins: [{ name: 'presentation-link-policy', setup(plugin) {
            plugin.onResolve({ filter: /chat-panel-presentation$/ }, () => ({ path: 'link-policy', namespace: 'test' }));
            plugin.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const safeChatLink = () => false;' }));
        } }]
    });
    const patch = await build({ entryPoints: ['packages/theia-extension/src/browser/work-panel-update.ts'],
        bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'DopePatch' });
    const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], executablePath: browserPath });
    try {
        const page = await browser.newPage();
        await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
        await page.setContent('<main id="current"></main><main id="fresh"></main>');
        await page.addScriptTag({ content: presentation.outputFiles[0].text });
        await page.addScriptTag({ content: patch.outputFiles[0].text });
        await page.addStyleTag({ content: '.dope-chat-answer-fade { animation: fade 180ms; }' +
            '@keyframes fade { from { opacity: 0 } to { opacity: 1 } }' +
            '@media (prefers-reduced-motion: reduce) { .dope-chat-answer-fade { animation: none } }' });
        const result = await page.evaluate(() => {
            const api = (window as any).DopeWork;
            const patch = (window as any).DopePatch;
            const state = new api.WorkTranscriptReveal();
            const at = (n: number) => `2026-12-05T00:00:0${n}.000Z`;
            const run = { id: 'guided', status: 'running', executionStrategy: 'guided',
                startedAt: at(0), createdAt: at(0) };
            const session = { status: 'running', messages: [], segments: [{ runId: 'guided',
                startedAt: at(0), prompt: 'Build it', executionStrategy: 'guided' }] };
            const entries: any[] = [
                { runId: 'guided', kind: 'context', sequence: 1, at: at(0),
                    observation: { contextId: 'research', stepIndex: 0, requestIndex: 1 } },
                { runId: 'guided', kind: 'reasoning', sequence: 2, at: at(1), text: '- First', truncated: false }
            ];
            const current = document.querySelector<HTMLElement>('#current')!;
            const fresh = document.querySelector<HTMLElement>('#fresh')!;
            const render = (target: HTMLElement) => target.replaceChildren(api.renderWorkConversation(undefined,
                entries, session, 'Build it', undefined, [run], run, [],
                { mode: 'short-chunks', fadeIn: true, reveal: state }));
            render(current);
            const mounted = current.querySelector('.dope-work-transcript');
            const disclosure = current.querySelector<HTMLDetailsElement>('details.dope-work-run-activity')!;
            disclosure.open = false;
            entries.push({ runId: 'guided', kind: 'reasoning', sequence: 3, at: at(2),
                text: ' item.\n- Second', truncated: false });
            render(fresh); const reused = patch.reuseWorkTranscript(current, fresh);
            const buffered = { text: current.querySelector('.dope-work-reasoning-body')?.textContent?.replace(/\s+/gu, ' ').trim(),
                dot: !!current.querySelector('.dope-work-reasoning-body .dope-chat-reasoning-generating'),
                listItems: current.querySelectorAll('.dope-work-reasoning-body li').length,
                faded: current.querySelectorAll('.dope-work-reasoning-body .dope-chat-answer-fade').length,
                animation: getComputedStyle(current.querySelector<HTMLElement>(
                    '.dope-work-reasoning-body .dope-chat-answer-fade')!).animationName };
            entries.push({ runId: 'guided', kind: 'reasoning', sequence: 4, at: at(3),
                text: ' item.\n', truncated: false },
                { runId: 'guided', kind: 'message', sequence: 5, at: at(4),
                    text: 'Step one done.\n\nAnswer continues.', truncated: false });
            render(fresh); patch.reuseWorkTranscript(current, fresh);
            const liveAnswer = { text: current.querySelector('.dope-work-final-answer .dope-chat-final-answer')
                ?.textContent?.replace(/\s+/gu, ' ').trim(),
                dot: !!current.querySelector('.dope-work-final-answer .dope-chat-reasoning-generating'),
                faded: current.querySelectorAll('.dope-work-final-answer .dope-chat-answer-fade').length };
            entries.push(
                { runId: 'guided', kind: 'context', sequence: 6, at: at(5),
                    observation: { contextId: 'implementation', stepIndex: 1, requestIndex: 2 } },
                { runId: 'guided', kind: 'reasoning', sequence: 7, at: at(6), text: 'Next step', truncated: false },
                { runId: 'guided', kind: 'marker', sequence: 8, at: at(7), code: 'transcript-incomplete' });
            render(fresh); patch.reuseWorkTranscript(current, fresh);
            const full = current.querySelector('.dope-work-transcript')!;
            const order = [...full.querySelectorAll('.dope-work-system, .dope-work-reasoning, .dope-work-final-answer')]
                .map(node => node.textContent?.trim());
            render(fresh); patch.reuseWorkTranscript(current, fresh);
            const saved = api.renderWorkConversation(undefined, entries, session, 'Build it',
                undefined, [run], run, []);
            return { reused, mounted: mounted === full, disclosureOpen: disclosure.open, buffered, liveAnswer,
                listItems: full.querySelectorAll('.dope-work-reasoning-body li').length,
                firstReasoning: full.querySelector('.dope-work-reasoning-body')?.textContent,
                reasoningBlocks: full.querySelectorAll('.dope-work-reasoning').length,
                dots: full.querySelectorAll('.dope-chat-reasoning-generating').length,
                order, savedDots: saved.querySelectorAll('.dope-chat-reasoning-generating').length,
                savedText: saved.querySelector('.dope-work-reasoning-body')?.textContent,
                reducedMotion: [...full.querySelectorAll('.dope-chat-answer-fade')]
                    .every(node => getComputedStyle(node).animationName === 'none') };
        });
        assert.equal(result.reused, true);
        assert.equal(result.mounted, true);
        assert.equal(result.disclosureOpen, false);
        assert.equal(result.buffered.text, 'First item.');
        assert.equal(result.buffered.dot, true);
        assert.equal(result.buffered.listItems, 1);
        assert.ok(result.buffered.faded > 0);
        assert.equal(result.buffered.animation, 'none');
        assert.match(result.liveAnswer.text ?? '', /Step one done/);
        assert.equal(result.liveAnswer.dot, true);
        assert.ok(result.liveAnswer.faded > 0);
        assert.equal(result.listItems, 2);
        assert.match(result.firstReasoning ?? '', /First item\.[\s\S]*Second item\./);
        assert.equal(result.reasoningBlocks, 2);
        assert.equal(result.dots, 0);
        assert.match(result.order.join(' | '), /Step 1 · Context 1.*First item.*Step one done.*Step 2 · Context 2.*Next step.*Transcript incomplete/s);
        assert.equal(result.savedDots, 0);
        assert.match(result.savedText ?? '', /First item\.[\s\S]*Second item\./);
        assert.equal(result.reducedMotion, true);
    } finally { await browser.close(); }
});
