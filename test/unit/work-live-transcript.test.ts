import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { build } from 'esbuild';
import puppeteer from 'puppeteer';
import { WorkTranscriptReveal } from '../../packages/theia-extension/lib/browser/work-conversation-presentation.js';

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
