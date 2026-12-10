import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import puppeteer from 'puppeteer';
import { ChatRepository } from '../../packages/chat/lib/node/index.js';
import { ChatBackend } from '../../packages/theia-extension/lib/node/chat-backend.js';
import { ChatContextComposer } from '../../packages/theia-extension/lib/node/chat-context-composer.js';
import { ChatPanelController } from '../../packages/theia-extension/lib/browser/chat-panel-controller.js';
import { hasSendableChatDraft, resizeChatInput, shouldSendChatInput } from '../../packages/theia-extension/lib/browser/chat-panel-presentation.js';
import { ModelConnectionsRegistry } from '../../packages/theia-extension/lib/node/model-connections.js';
import type { ChatClient } from '../../packages/chat/lib/service.js';
import type { ChatConnection } from '../../packages/theia-extension/src/browser/chat-panel-controller.js';

async function until(predicate: () => boolean) {
    for (let i = 0; i < 100; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
    assert.fail('Timed out');
}

function fixture(repository: ChatRepository, registry: ModelConnectionsRegistry) {
    let client: ChatClient | undefined;
    const composer = new ChatContextComposer({} as never, {} as never, {} as never, repository);
    const service = new ChatBackend(repository, { notifyChatEvent(event) { client?.notifyChatEvent(event); } }, registry, composer);
    return Object.assign(service, { setClient(value: ChatClient | undefined) { client = value; },
        emit(event: Parameters<ChatClient['notifyChatEvent']>[0]) { client?.notifyChatEvent(event); } }) as ChatConnection & { emit: ChatClient['notifyChatEvent'] };
}

test('composer lifecycle saves pending before runtime, streams, keeps provenance, overrides and retries explicitly', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dope-composer-'));
    const workspace = pathToFileURL(dir).href;
    const repository = new ChatRepository();
    const registry = new ModelConnectionsRegistry({ async read() { return []; }, async write() {} });
    const calls: string[] = [];
    let fail = false;
    let pendingObserved = false;
    for (const id of ['one', 'two']) {
        await registry.upsert({ id, providerId: 'local', label: id });
        await registry.connect(id, {
            async discoverModels() { return [{ id: 'chat', label: 'Chat', capabilities: { conversationalText: true,
                streaming: true, contextWindowTokens: 8192, reasoningControls: [{ id: 'effort', values: ['low'] }] } }]; },
            async *generateConversation(input) {
                calls.push(id);
                assert.deepEqual(input.controls, { effort: 'low' });
                const saved = (await repository.read(dir)).chats[0].messages;
                pendingObserved = saved.at(-1)?.role === 'assistant' && saved.at(-1).execution.status === 'streaming' &&
                    saved.at(-2)?.role === 'user';
                if (fail) { fail = false; throw new Error('provider secret detail'); }
                yield { type: 'delta' as const, text: 'Hello' };
                yield { type: 'complete' as const, text: 'Hello', usage: { tokenMeasurement: 'estimated' as const },
                    actualModelId: 'chat-snapshot' };
            }
        });
    }
    const services: ReturnType<typeof fixture>[] = [];
    const panel = new ChatPanelController(() => { const service = fixture(repository, registry); services.push(service); return service; }, () => {});
    try {
        await panel.attach(workspace);
        assert.equal(await panel.newChat(''), true);
        const id = panel.chatId!;
        const settings = structuredClone(panel.chat!.settings);
        settings.modelPolicy = { type: 'exact', model: { connectionId: 'one', modelId: 'chat' } };
        settings.reasoningControls = { effort: 'low' };
        settings.context.history = 'none';
        settings.context.maxInputTokens = 1024;
        settings.context.allowedSources = ['editor', 'saved-chat'];
        settings.context.savedChatSearch = true;
        assert.equal(await panel.mutate({ type: 'set-settings', chatId: id, settings }), true);
        panel.turnModel = { connectionId: 'one', modelId: 'chat' };
        panel.draft = 'First question';
        assert.equal(await panel.runTurn(panel.turnModel), true, panel.error);
        assert.equal(pendingObserved, true);
        assert.deepEqual(panel.turnModel, { connectionId: 'one', modelId: 'chat' });
        assert.equal(panel.draft, '');
        assert.equal(panel.chat!.messages[1].role, 'assistant');
        const first = panel.chat!.messages[1];
        if (first.role !== 'assistant') assert.fail();
        assert.equal(first.execution.status, 'complete');
        assert.equal(first.execution.actualModel?.modelId, 'chat-snapshot');
        assert.equal(first.execution.selectedModel.connectionId, 'one');
        assert.equal(first.content, 'Hello');
        await until(() => panel.chat?.titleSource === 'automatic');
        const unsupported = structuredClone(panel.chat!.settings);
        unsupported.reasoningControls = { effort: 'high' };
        assert.equal(await panel.mutate({ type: 'set-settings', chatId: id, settings: unsupported }), true);
        panel.draft = 'Unsupported control';
        assert.equal(await panel.runTurn(settings.modelPolicy.model), false);
        assert.match(panel.error, /does not support/);
        assert.equal(panel.chat!.messages.length, 2);
        assert.equal(await panel.mutate({ type: 'set-settings', chatId: id, settings }), true);
        panel.turnModel = { connectionId: 'two', modelId: 'chat' };
        panel.draft = 'Second question';
        fail = true;
        assert.equal(await panel.runTurn(panel.turnModel), false);
        const failed = panel.chat!.messages.at(-1)!;
        if (failed.role !== 'assistant') assert.fail();
        assert.equal(failed.execution.status, 'failed');
        assert.equal(failed.execution.selectedModel.connectionId, 'two');
        assert.equal(failed.execution.failure, 'Conversation failed');
        assert.deepEqual(panel.turnModel, { connectionId: 'two', modelId: 'chat' });
        assert.equal(panel.chat!.settings.modelPolicy.type === 'exact' ? panel.chat!.settings.modelPolicy.model.connectionId : undefined, 'one');
        assert.deepEqual(calls, ['one', 'two']);
        assert.equal(await panel.runTurn(settings.defaultModel, failed.id), true);
        assert.deepEqual(panel.turnModel, { connectionId: 'two', modelId: 'chat' });
        assert.deepEqual(calls, ['one', 'two', 'one']);
        assert.equal(panel.chat!.messages.at(-2)?.id, failed.id);
        assert.equal(panel.chat!.messages.at(-1)?.role, 'assistant');
        assert.equal(panel.chat!.messages.length, 5);
        const persistedSettings = structuredClone(panel.chat!.settings);
        await panel.select(undefined);
        const relocated = new ChatPanelController(() => fixture(repository, registry), () => {});
        try {
            await relocated.attach(workspace);
            assert.equal(await relocated.select(id), true);
            assert.deepEqual(relocated.chat!.settings, persistedSettings);
            assert.equal(relocated.chat!.messages[1].role, 'assistant');
        } finally { relocated.dispose(); }
    } finally { panel.dispose(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('Send presents one transient user turn immediately and reconciles the durable turn', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dope-chat-optimistic-'));
    const repository = new ChatRepository();
    const registry = new ModelConnectionsRegistry({ async read() { return []; }, async write() {} });
    await registry.upsert({ id: 'one', providerId: 'local', label: 'one' });
    let release!: () => void;
    let started = false;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await registry.connect('one', { async discoverModels() { return [{ id: 'chat', label: 'chat',
        capabilities: { conversationalText: true, streaming: true } }]; },
        async *generateConversation() {
            started = true;
            await gate;
            yield { type: 'complete' as const, text: 'Done' };
        } });
    const panel = new ChatPanelController(() => fixture(repository, registry), () => {});
    try {
        await panel.attach(pathToFileURL(dir).href);
        await panel.newChat('');
        panel.draft = '  Hello  ';
        const failed = panel.runTurn({ connectionId: 'missing', modelId: 'chat' });
        assert.equal(panel.transientUser?.content, '  Hello  ');
        assert.equal(panel.running, true);
        assert.equal(await failed, false);
        assert.equal(panel.transientUser, undefined);
        assert.equal(panel.draft, '  Hello  ');
        assert.equal(panel.chat?.messages.length, 0);
        const run = panel.runTurn({ connectionId: 'one', modelId: 'chat' });
        assert.equal(panel.transientUser?.content, '  Hello  ');
        assert.equal(panel.draft, '');
        await until(() => started);
        await panel.refresh();
        assert.equal(panel.transientUser, undefined);
        assert.equal(panel.chat?.messages.filter(message => message.role === 'user' && message.content === 'Hello').length, 1);
        release();
        assert.equal(await run, true);
        assert.equal(panel.chat?.messages.filter(message => message.role === 'user' && message.content === 'Hello').length, 1);
    } finally { release(); panel.dispose(); await rm(dir, { recursive: true, force: true }); }
});

test('cancel and stale deltas cannot create a completed answer in another Chat or project', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dope-composer-cancel-'));
    const repository = new ChatRepository();
    const registry = new ModelConnectionsRegistry({ async read() { return []; }, async write() {} });
    await registry.upsert({ id: 'one', providerId: 'local', label: 'one' });
    await registry.connect('one', { async discoverModels() { return [{ id: 'chat', label: 'chat',
        capabilities: { conversationalText: true, streaming: true } }]; },
        async *generateConversation(request) {
            yield { type: 'delta' as const, text: 'Partial' };
            await new Promise<void>(resolve => request.signal?.addEventListener('abort', () => resolve(), { once: true }));
            throw new Error('cancelled');
        } });
    let service!: ReturnType<typeof fixture>;
    const panel = new ChatPanelController(() => service = fixture(repository, registry), () => {});
    try {
        await panel.attach(pathToFileURL(dir).href);
        await panel.newChat('');
        const id = panel.chatId!;
        panel.draft = 'Stop me';
        const run = panel.runTurn({ connectionId: 'one', modelId: 'chat' });
        await until(() => panel.stream?.content === 'Partial' || !!panel.error);
        assert.equal(panel.error, '');
        service.emit({ kind: 'assistant-delta', projectHandle: 'other', revision: 99, chatId: id,
            messageId: randomUUID(), executionId: randomUUID(), sequence: 0, delta: 'bad' });
        assert.equal(panel.stream?.content, 'Partial');
        await panel.cancel();
        assert.equal(await run, false);
        assert.equal(panel.chat!.messages.at(-1)?.role, 'assistant');
        const last = panel.chat!.messages.at(-1)!;
        if (last.role !== 'assistant') assert.fail();
        assert.equal(last.execution.status, 'cancelled');
        assert.equal(last.content, '');
        assert.ok(last.activity?.events.some(event => event.text === 'Partial'));
        assert.equal(panel.stream, undefined);
        await panel.attach(undefined);
        service.emit({ kind: 'assistant-delta', projectHandle: 'old', revision: 99, chatId: id,
            messageId: last.id, executionId: last.execution.id, sequence: 1, delta: 'stale' });
        assert.equal(panel.snapshot, undefined);
    } finally { panel.dispose(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});

test('composer renders the toolbar as a sibling of the text area', async () => {
    const source = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    assert.match(source, /inputWrap\.append\(mirror, input, skillTooltip\)/);
    assert.match(source, /toolbar\.append\(more, modelPicker, commandLabel, submitButton\)/);
    assert.match(source, /composer\.append\(skillPopup, inputWrap, toolbar\)/);
});

test('composer Enter sends, Shift+Enter and IME Enter stay in the textarea', () => {
    const event = (key: string, shiftKey = false, isComposing = false, keyCode = 13) =>
        ({ key, shiftKey, isComposing, keyCode });
    assert.equal(shouldSendChatInput(event('Enter')), true);
    assert.equal(shouldSendChatInput(event('Enter', true)), false);
    assert.equal(shouldSendChatInput(event('Enter', false, true)), false);
    assert.equal(shouldSendChatInput(event('Enter', false, false, 229)), false);
    assert.equal(shouldSendChatInput(event('a')), false);
});

test('a retained Roadmap skill token is not a sendable message until the user adds an instruction', () => {
    assert.equal(hasSendableChatDraft('/roadmap '), false);
    assert.equal(hasSendableChatDraft('/roadmap\n'), false);
    assert.equal(hasSendableChatDraft('/roadmap Change the Gate title'), true);
    assert.equal(hasSendableChatDraft('Ordinary question'), true);
});

test('composer textarea follows its content height as drafts grow and shrink', () => {
    let contentHeight = 28;
    const input = { style: { height: '' }, get scrollHeight() { return contentHeight; } } as HTMLTextAreaElement;
    resizeChatInput(input);
    assert.equal(input.style.height, 'max(7em, 28px)');
    contentHeight = 120;
    resizeChatInput(input);
    assert.equal(input.style.height, 'max(7em, 120px)');
    contentHeight = 28;
    resizeChatInput(input);
    assert.equal(input.style.height, 'max(7em, 28px)');
});

test('composer keeps a separate footer while growing, scrolling and resizing', async t => {
    const css = await readFile(new URL('../../packages/theia-extension/src/browser/dope.css', import.meta.url), 'utf8');
    const systemChrome = process.env.CHROME_BIN ?? '/usr/bin/google-chrome';
    const browserPath = existsSync(systemChrome) ? systemChrome : await puppeteer.executablePath();
    if (!existsSync(browserPath)) { t.skip('Chrome is unavailable'); return; }
    const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'], executablePath: browserPath });
    try {
        const page = await browser.newPage();
        await page.setContent(`<style>${css}</style><div class="dope-chat-panel" style="width: 600px; height: 720px">
            <div class="dope-chat-content dope-chat-content-conversation"><div class="dope-chat-shell">
                <div class="dope-chat-transcript-region"></div>
                <div class="dope-chat-composer"><div class="dope-chat-input-wrap">
                    <div class="dope-chat-input-mirror" hidden></div><textarea rows="1"></textarea></div>
                    <div class="dope-chat-composer-toolbar"><button class="dope-chat-composer-more">+</button>
                    <label class="dope-chat-model-picker"><select><option>Model</option></select></label>
                    <label class="dope-chat-command-mode"><select><option>Ask</option></select></label>
                    <button class="dope-chat-composer-submit">Send</button></div></div>
            </div></div></div>`);
        await page.evaluate(() => {
            const input = document.querySelector('textarea')!;
            const shell = document.querySelector('.dope-chat-shell')!;
            const resize = () => { input.style.height = 'auto'; input.style.height = `max(7em, ${input.scrollHeight}px)`; };
            input.addEventListener('input', resize);
            new ResizeObserver(resize).observe(shell);
            resize();
        });
        const measure = async () => page.evaluate(() => {
            const panel = document.querySelector('.dope-chat-panel')!.getBoundingClientRect();
            const composer = document.querySelector('.dope-chat-composer')!.getBoundingClientRect();
            const input = document.querySelector('textarea')!;
            const toolbar = document.querySelector('.dope-chat-composer-toolbar')!.getBoundingClientRect();
            return { panelHeight: panel.height, composerHeight: composer.height, inputHeight: input.clientHeight,
                scrollHeight: input.scrollHeight, inputBottom: input.getBoundingClientRect().bottom, toolbarTop: toolbar.top,
                toolbarBottom: toolbar.bottom, composerBottom: composer.bottom };
        });
        const setDraft = async (value: string) => page.$eval('textarea', (element, text) => {
            const input = element as HTMLTextAreaElement;
            input.value = text; input.dispatchEvent(new Event('input', { bubbles: true }));
        }, value);
        const short = await measure();
        await setDraft('First line\nSecond line\nThird line\nFourth line\nFifth line\nSixth line\nSeventh line\nEighth line');
        const multiline = await measure();
        await setDraft(Array.from({ length: 100 }, (_, i) => `Pasted prompt line ${i}`).join('\n'));
        const long = await measure();
        assert.ok(multiline.composerHeight > short.composerHeight, 'multiline draft grows the composer');
        assert.ok(multiline.scrollHeight <= multiline.inputHeight, 'text does not scroll before the height limit');
        assert.ok(long.composerHeight <= long.panelHeight * .33 + 1, 'composer stays within one-third of panel height');
        assert.ok(long.scrollHeight > long.inputHeight, 'long draft scrolls inside the textarea');
        assert.equal(long.composerBottom, short.composerBottom, 'composer grows upward');
        assert.equal(long.toolbarBottom, short.toolbarBottom, 'control row remains anchored at the bottom');
        for (const size of [long, multiline, short]) {
            assert.ok(size.inputBottom <= size.toolbarTop, 'text entry ends above the control row');
            assert.ok(size.toolbarBottom <= size.composerBottom, 'control row stays inside the composer');
        }
        await page.$eval('.dope-chat-panel', element => { (element as HTMLElement).style.height = '540px';
            (element as HTMLElement).style.width = '320px'; });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const narrow = await measure();
        assert.ok(narrow.composerHeight <= narrow.panelHeight * .33 + 1);
        assert.ok(narrow.inputBottom <= narrow.toolbarTop);
        assert.ok(narrow.scrollHeight > narrow.inputHeight);
        await setDraft('Short again');
        const deleted = await measure();
        assert.ok(deleted.composerHeight < narrow.composerHeight, 'deleting text shrinks the composer');
        assert.ok(deleted.scrollHeight <= deleted.inputHeight);
        await page.$eval('.dope-chat-panel', element => { (element as HTMLElement).style.height = '360px'; });
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const compactPanel = await measure();
        assert.ok(compactPanel.composerHeight <= compactPanel.panelHeight * .33 + 1);
        assert.ok(compactPanel.inputBottom <= compactPanel.toolbarTop);
        assert.ok(compactPanel.toolbarBottom <= compactPanel.composerBottom);
    } finally { await browser.close(); }
});

test('composer keeps actions in the popover and only controls on the footer', async () => {
    const source = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    const css = await readFile(new URL('../../packages/theia-extension/src/browser/dope.css', import.meta.url), 'utf8');
    for (const action of ['File', 'Selected code', 'Current planning selection', 'Saved Chat excerpt'])
        assert.match(source, new RegExp(`action\\('${action}'`));
    assert.doesNotMatch(source, /menuButton\('Add context'|menuButton\('Refresh models'/);
    assert.match(source, /terminalIcon\.className = codicon\('terminal'\)/);
    assert.match(source, /modelIcon\.className = codicon\('sparkle'\)/);
    assert.match(source, /addIcon\.className = codicon\('add'\)/);
    assert.match(source, /toolbar\.append\(more, modelPicker, commandLabel, submitButton\)/);
    assert.match(css, /button\.dope-chat-composer-more[^\n]+background: transparent/);
    assert.match(source, /scroll\.append\(responseNotices\)/);
    assert.doesNotMatch(source, /composer\.append\((?:progress|planning|notice|selectedContext|review|note|preview|details)\)/);
    assert.match(source, /this\.composerActionButton\(submit,/);
    assert.match(source, /composer\.append\(tabs\)/);
    assert.match(source, /tab\.setAttribute\('aria-pressed', String\(this\.voiceMode === voice\)\)/);
    assert.match(source, /inputWrap\.hidden = this\.voiceMode/);
    assert.match(source, /if \(this\.voiceMode \|\| !canSend \|\| state\.pending/);
    assert.match(source, /toolbar\.append\(more, modelPicker, commandLabel, submitButton\)/);
    assert.doesNotMatch(source, /toolbar\.append\(mic\)/);
    assert.match(source, /if \(!shouldSendChatInput\(event\)\) return;[\s\S]*?submit\(\)/);
    assert.match(source, /modelSelector\.onchange = \(\) => \{[\s\S]*?state\.turnModel = [^;]+;/);
    assert.match(css, /\.dope-chat-composer \{[^}]*max-width: 940px/);
    assert.match(css, /\.dope-chat-composer textarea \{[^}]*resize: none;/);
    assert.match(css, /\.dope-chat-composer-toolbar \{[^}]*display: flex;[^}]*flex: none;/);
    assert.match(css, /\.dope-chat-composer \.dope-chat-input-wrap textarea \{[^}]*min-height: 0;[^}]*padding: 2px;/);
});

test('unavailable selection never routes to another connected model', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dope-composer-no-model-'));
    const repository = new ChatRepository();
    const registry = new ModelConnectionsRegistry({ async read() { return []; }, async write() {} });
    await registry.upsert({ id: 'ready', providerId: 'local', label: 'Ready' });
    let generated = 0;
    await registry.connect('ready', { async discoverModels() { return [{ id: 'chat', label: 'chat',
        capabilities: { conversationalText: true, streaming: true } }]; },
        async *generateConversation() { generated++; } });
    const panel = new ChatPanelController(() => fixture(repository, registry), () => {});
    try {
        await panel.attach(pathToFileURL(dir).href);
        await panel.newChat('');
        panel.draft = 'Keep private';
        assert.equal(await panel.runTurn({ connectionId: 'missing', modelId: 'chat' }), false);
        assert.match(panel.error, /Selected model is unavailable/);
        assert.equal(panel.chat!.messages.length, 0);
        assert.equal(panel.draft, 'Keep private');
        assert.equal(generated, 0);
    } finally { panel.dispose(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});
