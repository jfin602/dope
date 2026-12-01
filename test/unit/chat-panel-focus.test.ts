import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';
import puppeteer from 'puppeteer';

test('Chat and Work activation focus visible controls without interrupting direct clicks or open menus', async t => {
    const browserPath = process.env.CHROME_BIN ?? '/usr/bin/google-chrome';
    if (!existsSync(browserPath)) { t.skip('Chrome unavailable'); return; }
    const bundle = await build({ entryPoints: ['packages/theia-extension/src/browser/chat-panel-widget.ts'],
        bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'DopeChatWidget',
        loader: { '.css': 'empty' } });
    const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], executablePath: browserPath });
    try {
        const page = await browser.newPage();
        await page.setRequestInterception(true);
        page.on('request', request => request.respond({ status: 200, contentType: 'text/html', body: `
            <div id="editor" tabindex="0" style="width:100px;height:30px">Editor</div>
            <div id="work" tabindex="-1"><div id="work-content">
                <div class="dope-work-prepare-composer"><textarea aria-label="Work instructions"></textarea>
                    <select aria-label="Coding Agent model"><option>Follow</option><option>Exact</option></select></div>
                <div id="work-menu" popover><button>Tools</button></div></div></div>
            <div id="chat" tabindex="-1"><div id="chat-content">
                <div class="dope-chat-composer"><textarea aria-label="Message"></textarea></div></div></div>` }));
        await page.goto('http://dope.local/');
        await page.addScriptTag({ content: bundle.outputFiles[0].text });
        const result = await page.evaluate(async () => {
            const make = (id: string) => {
                const widget = Object.create((window as any).DopeChatWidget.ChatPanelWidget.prototype);
                Object.defineProperty(widget, 'node', { value: document.getElementById(id) });
                Object.defineProperty(widget, 'isDisposed', { value: false });
                widget.content = document.getElementById(`${id}-content`);
                widget.renderCount = 0;
                widget.render = () => { widget.renderCount++; };
                return widget;
            };
            const work = make('work'), chat = make('chat');
            const editor = document.getElementById('editor')!;
            const workInput = document.querySelector<HTMLTextAreaElement>('#work textarea')!;
            const model = document.querySelector<HTMLSelectElement>('#work select')!;
            const chatInput = document.querySelector<HTMLTextAreaElement>('#chat textarea')!;
            editor.focus(); work.onActivateRequest({});
            const workActivated = document.activeElement === workInput;
            work.node.focus(); work.onActivateRequest({});
            const rootPromotedToControl = document.activeElement === workInput;
            model.focus(); work.onActivateRequest({});
            const directSelectRetained = document.activeElement === model;
            work.selectChangeInProgress = true;
            const committedChangeRenders = !work.deferInteractiveRender();
            work.selectChangeInProgress = false;
            const selectDeferred = work.deferInteractiveRender();
            const selectStillMounted = model.isConnected && work.renderCount === 0;
            editor.focus();
            await new Promise(resolve => setTimeout(resolve, 10));
            const selectFlushed = work.renderCount === 1;
            model.focus(); work.deferInteractiveRender();
            model.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            await new Promise(resolve => setTimeout(resolve, 10));
            const escapeFlushed = work.renderCount === 2;
            const menu = document.getElementById('work-menu')!;
            (menu as HTMLElement).showPopover();
            const menuDeferred = work.deferInteractiveRender() && work.renderCount === 2;
            (menu as HTMLElement).hidePopover();
            await new Promise(resolve => setTimeout(resolve, 10));
            const menuFlushed = work.renderCount === 3;
            editor.focus(); chat.onActivateRequest({});
            const chatActivated = document.activeElement === chatInput;
            return { workActivated, rootPromotedToControl, directSelectRetained, committedChangeRenders,
                selectDeferred, selectStillMounted,
                selectFlushed, escapeFlushed, menuDeferred, menuFlushed, chatActivated };
        });
        assert.deepEqual(result, { workActivated: true, rootPromotedToControl: true,
            directSelectRetained: true, committedChangeRenders: true,
            selectDeferred: true,
            selectStillMounted: true, selectFlushed: true, escapeFlushed: true,
            menuDeferred: true, menuFlushed: true,
            chatActivated: true });
        await page.click('#editor');
        await page.click('#chat textarea');
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Message');
    } finally { await browser.close(); }
});
