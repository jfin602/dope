import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { ChatRepository } from '../../packages/chat/lib/node/index.js';
import { ChatBackend } from '../../packages/theia-extension/lib/node/chat-backend.js';
import { ChatContextComposer } from '../../packages/theia-extension/lib/node/chat-context-composer.js';
import { ChatProjectGrounder } from '../../packages/theia-extension/lib/node/chat-project-grounder.js';
import { parseRoutingProvenance } from '../../packages/ai/lib/index.js';

const noMap = { snapshot: () => undefined, status: () => ({ state: 'uninitialized' }), inputsCurrent: async () => false };
const target = { connectionId: 'local', modelId: 'chat' };
// The grounded system instruction alone costs 504 conservative input tokens.
// Keep enough room for it while testing evidence truncation separately.
const capabilities = { conversationalText: true, streaming: true, contextWindowTokens: 16384 };

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'dope-grounded-turn-'));
  await mkdir(join(root, 'test'));
  await writeFile(join(root, 'test', 'chat.test.ts'), 'Chat persistence is in ChatRepository.');
  await writeFile(join(root, 'manual.txt'), 'MANUAL FACT');
  await writeFile(join(root, 'package.json'), '{"name":"grounded"}');
  return root;
}

function setup(root: string, options: { fail?: boolean; window?: number } = {}) {
  const repository = new ChatRepository();
  const sent: Array<{ target: string; messages: Array<{ role: string; content: string }> }> = [];
  let fail = options.fail ?? false;
  const models = { list: async () => ({ connections: [{ id: 'local', ready: true, providerId: 'local',
    models: [{ id: 'chat', label: 'Chat', usable: true, capabilities: { ...capabilities,
      contextWindowTokens: options.window ?? capabilities.contextWindowTokens } }] }] }),
    async *generate(selected: typeof target, request: { messages: Array<{ role: string; content: string }> }) {
      sent.push({ target: selected.connectionId, messages: request.messages });
      if (fail) { fail = false; throw new Error('Temporary model failure'); }
      yield { type: 'complete' as const, text: 'Grounded answer' };
    } };
  const grounder = new ChatProjectGrounder(noMap as never);
  const composer = new ChatContextComposer({} as never, {} as never, noMap as never, repository);
  const service = new ChatBackend(repository, { notifyChatEvent() {} }, models as never, composer, undefined, grounder);
  return { repository, service, sent, failNext: () => { fail = true; } };
}

async function open(service: ChatBackend, root: string) {
  const { projectHandle } = await service.attach(pathToFileURL(root).href);
  const chatId = randomUUID();
  await service.mutate({ projectHandle, expectedRevision: 0,
    operation: { type: 'create-chat', id: chatId, folderPath: '', title: 'Pinned' } });
  const lease = await service.claim({ projectHandle, chatId, ownerId: 'test' });
  if (!lease.acquired) assert.fail('Chat lease unavailable');
  return { projectHandle, chatId, leaseToken: lease.token };
}

test('Voice P5 saves one ordinary utterance identity and rejects literal protected commands', async () => {
  const root = await fixture();
  const { service, sent } = setup(root);
  try {
    const turn = await open(service, root);
    const utteranceId = randomUUID();
    const request = { ...turn, selectedModel: target, context: [],
      input: { mode: 'voice' as const, utteranceId } };
    for (const content of ['/roadmap edit', '/gen-roadmap create', 'yes, create the roadmap', 'approve'])
      await assert.rejects(service.runTurn({ ...request, input: { ...request.input, utteranceId: randomUUID() },
        content }), /Voice text cannot submit/);
    await service.runTurn({ ...request, content: 'What is in this project?' });
    assert.equal(sent.length, 1, 'Voice profile and answer use the existing Chat model call');
    assert.ok(sent[0].messages.some(message => message.role === 'system' &&
      message.content.includes('Reply concisely in natural conversational language')));
    const saved = await service.read(turn.projectHandle);
    assert.equal(saved.chats.find(chat => chat.id === turn.chatId)?.messages.find(message =>
      message.id === utteranceId)?.content, 'What is in this project?');
    await assert.rejects(service.runTurn({ ...request, content: 'What is in this project?' }),
      /Voice utterance already submitted/);
    await service.cancelTurn(turn.projectHandle, turn.chatId, turn.leaseToken, utteranceId);
    const nextUtteranceId = randomUUID();
    await service.runTurn({ ...request, input: { mode: 'voice', utteranceId: nextUtteranceId },
      content: 'What changed?' });
    assert.ok(sent[1].messages.some(message => message.role === 'user' &&
      message.content === 'What is in this project?'), 'completed history remains available to the next Voice turn');
    assert.equal((await service.read(turn.projectHandle)).chats.find(chat => chat.id === turn.chatId)?.
      messages.find(message => message.id === nextUtteranceId)?.content, 'What changed?');
  } finally { service.dispose(); await rm(root, { recursive: true, force: true }); }
});

test('Pi Chat sends workspace identity without automatic source and retains explicit file context', async () => {
  const root = await fixture();
  const { service, sent } = setup(root);
  try {
    const turn = await open(service, root);
    let state = await service.read(turn.projectHandle);
    const settings = structuredClone(state.chats[0].settings);
    settings.context.allowedSources = ['file'];
    state = await service.mutate({ projectHandle: turn.projectHandle, expectedRevision: state.revision,
      operation: { type: 'set-settings', chatId: turn.chatId, settings } });
    const preview = await service.previewContext({ projectHandle: turn.projectHandle, chatId: turn.chatId,
      selectedModel: target, content: 'what is in test/?', context: [] });
    assert.equal(preview.refs.some(ref => ref.origin === 'automatic'), false);
    const result = await service.runTurn({ ...turn, selectedModel: target, content: 'what is in test/?', context: [] });
    assert.equal(result.refs.some(ref => ref.origin === 'automatic'), false);
    assert.doesNotMatch(JSON.stringify(sent[0]), /Chat persistence|chat\.test\.ts/);
    assert.equal(sent[0].messages[0].role, 'system');
    assert.match(sent[0].messages[0].content, /Pi read/);
    assert.match(sent[0].messages[0].content, new RegExp(root));
    const saved = (await service.read(turn.projectHandle)).chats[0].messages[0];
    assert.equal(saved.role, 'user');
    if (saved.role === 'user') {
      assert.deepEqual(saved.contextRefs, result.refs);
      assert.equal(saved.contextRefs.length, 0);
    }
    await service.runTurn({ ...turn, selectedModel: target, content: 'where is Chat persistence implemented?', context: [] });
    assert.doesNotMatch(sent[1].messages.at(-1)!.content, /Project path search|Project text search|ChatRepository/);
    await service.runTurn({ ...turn, selectedModel: target, content: 'hello there', context: [] });
    assert.doesNotMatch(sent[2].messages.at(-1)!.content, /Project path search|Project text search|chat\.test\.ts/);
    await service.runTurn({ ...turn, selectedModel: target, content: 'Read manual.txt',
      context: [{ kind: 'file', id: 'manual.txt' }] });
    assert.match(sent[3].messages.at(-1)!.content, /MANUAL FACT/);
    const finalUser = (await service.read(turn.projectHandle)).chats[0].messages.at(-2);
    assert.equal(finalUser?.role, 'user');
    if (finalUser?.role === 'user') assert.ok(finalUser.contextRefs.some(ref => ref.origin !== 'automatic' && ref.id === 'manual.txt'));
    assert.ok(result.usedTokens <= result.budgetTokens);
  } finally { service.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
});

test('local Pi discovery is project-bound, read-only and records safe source activity', async () => {
  const root = await fixture();
  await symlink('../manual.txt', join(root, 'test', 'linked.txt'));
  await writeFile(join(root, 'test', 'binary.dat'), Buffer.from([0, 1, 2]));
  await writeFile(join(root, 'test', 'large.txt'), 'x'.repeat(70_000));
  const repository = new ChatRepository();
  const grounder = new ChatProjectGrounder(noMap as never);
  const composer = new ChatContextComposer({} as never, {} as never, noMap as never, repository);
  const calls: string[] = [];
  const models = { list: async () => ({ connections: [{ id: 'local', ready: true, providerId: 'local',
    models: [{ id: 'chat', label: 'Chat', usable: true, capabilities: { ...capabilities, contextWindowTokens: 8192 } }] }] }),
    async *generate(_selection: typeof target, request: { projectTools?: {
      root: string; execute(name: string, args: unknown, signal?: AbortSignal): Promise<string> } }) {
      assert.equal(request.projectTools?.root, root);
      const tools = request.projectTools!;
      await assert.rejects(tools.execute('read_file', { path: 'test/chat.test.ts' }), /denied/);
      await assert.rejects(tools.execute('list_files', { path: '.' }), /denied/);
      calls.push(JSON.parse(await tools.execute('ls', { path: '' })).text);
      calls.push(JSON.parse(await tools.execute('search_paths', { query: 'chat.test.ts' })).text);
      calls.push(JSON.parse(await tools.execute('search_text', { query: 'Chat persistence' })).text);
      calls.push(JSON.parse(await tools.execute('read', { path: 'test/chat.test.ts' })).text);
      assert.match(await tools.execute('read', { path: 'test/large.txt' }), /OUTPUT_BUDGET/);
      for (const [name, args] of [
        ['read', { path: '.dope/private.json' }], ['read', { path: '../other' }],
        ['read', { path: 'test/linked.txt' }], ['read', { path: 'test/binary.dat' }],
        ['edit', { path: 'package.json', content: 'unsafe' }]
      ] as const) {
        const denied = await tools.execute(name, args).catch(error => String(error));
        assert.match(denied, /UNSAFE_PATH|denied/);
      }
      assert.match(await tools.execute('investigate_command', { command: '' }), /Command denied/);
      const cancelled = new AbortController(); cancelled.abort();
      await assert.rejects(tools.execute('read', { path: 'package.json' }, cancelled.signal), /cancelled/);
      yield { type: 'complete' as const, text: 'The project contains ChatRepository source.', actualModelId: 'chat',
        finishReason: 'stop', usage: { tokenMeasurement: 'unavailable' as const } };
    } };
  const service = new ChatBackend(repository, { notifyChatEvent() {} }, models as never, composer, undefined, grounder);
  try {
    const turn = await open(service, root);
    await service.runTurn({ ...turn, selectedModel: target, content: 'inspect this project', context: [] });
    assert.match(calls[0], /package.json/);
    assert.match(calls[1], /test\/chat.test.ts/);
    assert.match(calls[2], /ChatRepository/);
    assert.match(calls[3], /ChatRepository/);
    const saved = (await service.get(turn.projectHandle, turn.chatId))!.messages.at(-1);
    assert.equal(saved?.role, 'assistant');
    if (saved?.role !== 'assistant') return;
    assert.deepEqual(saved.execution.toolEvents?.map(event => [event.name, event.status]), [
      ['ls', 'completed'], ['search_paths', 'completed'], ['search_text', 'completed'],
      ['read', 'completed'], ['read', 'failed'], ['read', 'failed'], ['read', 'failed'],
      ['read', 'failed'], ['read', 'denied'], ['investigate_command', 'denied']
    ]);
    assert.deepEqual(saved.execution.sourceRefs?.map(ref => ref.kind), ['directory', 'path-search', 'text-search', 'file']);
    assert.ok(saved.execution.sourceRefs?.every(ref => ref.origin === 'tool'));
    assert.equal(saved.execution.toolEvents?.[4].code, 'OUTPUT_BUDGET');
    assert.ok(saved.execution.sourceRefs?.every(ref => ref.projectId && ref.contentHash?.length === 64));
    const activity = saved.activity?.events.filter(event => event.kind === 'tool').map(event => event.text) ?? [];
    assert.ok(activity.includes('read: running · test/chat.test.ts'));
    assert.ok(activity.includes('read: completed · test/chat.test.ts'));
    assert.ok(activity.some(text => text.startsWith('read: denied')));
    assert.ok(activity.every(text => !text.includes('../other')));
    assert.equal(JSON.stringify(saved).includes('unsafe'), false);
    assert.equal((await readFile(join(root, 'package.json'), 'utf8')), '{"name":"grounded"}');
  } finally { service.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
});

test('Pi Chat follows listed directories with Work path spellings without widening project access', async () => {
  const root = await fixture();
  const outside = await mkdtemp(join(tmpdir(), 'dope-chat-path-outside-'));
  await mkdir(join(root, 'game'));
  await writeFile(join(root, 'game', 'project.godot'), '[application]\n');
  await writeFile(join(outside, 'secret.txt'), 'outside-secret');
  await symlink(outside, join(root, 'outside-link'));
  const repository = new ChatRepository();
  const grounder = new ChatProjectGrounder(noMap as never);
  const composer = new ChatContextComposer({} as never, {} as never, noMap as never, repository);
  let turnNumber = 0;
  const models = { list: async () => ({ connections: [{ id: 'local', ready: true, providerId: 'local',
    models: [{ id: 'chat', label: 'Chat', usable: true, capabilities }] }] }),
    async *generate(_selection: typeof target, request: { projectTools?: {
      execute(name: string, args: unknown): Promise<string> } }) {
      const tools = request.projectTools!;
      if (turnNumber++ === 0) {
        const rootListing = JSON.parse(await tools.execute('ls', { path: '.' }));
        assert.match(rootListing.text, /game\//);
        const plain = JSON.parse(await tools.execute('ls', { path: 'game' }));
        assert.match(plain.text, /project\.godot/);
        for (const path of ['game/', './game/', `${root}/game/`])
          assert.deepEqual(JSON.parse(await tools.execute('ls', { path })), plain);
        assert.deepEqual(JSON.parse(await tools.execute('ls', { path: `${root}/` })), rootListing);
        assert.equal(JSON.parse(await tools.execute('read', { path: `${root}/game/project.godot` })).text,
          '[application]\n');
        assert.equal(JSON.parse(await tools.execute('read', { path: './game/project.godot' })).text,
          '[application]\n');
      } else {
        for (const path of ['game//', 'game/./', 'game/../test', '.dope/',
          'outside-link/', `${outside}/`, 'game/\u0000bad']) {
          assert.match(await tools.execute('ls', { path }), /^UNSAFE_PATH:/);
        }
        for (const path of ['game/project.godot/', 'game//project.godot', 'outside-link/secret.txt'])
          assert.match(await tools.execute('read', { path }), /^UNSAFE_PATH:/);
        assert.match(await tools.execute('ls', { path: 'game/project.godot' }), /^NOT_A_DIRECTORY:/);
        assert.match(await tools.execute('read', { path: 'game' }), /^NOT_A_FILE:/);
      }
      yield { type: 'complete' as const, text: 'Listed game files.', actualModelId: 'chat',
        finishReason: 'stop', usage: { tokenMeasurement: 'unavailable' as const } };
    } };
  const service = new ChatBackend(repository, { notifyChatEvent() {} }, models as never,
    composer, undefined, grounder);
  try {
    const turn = await open(service, root);
    await service.runTurn({ ...turn, selectedModel: target, content: 'inspect game files', context: [] });
    await service.runTurn({ ...turn, selectedModel: target, content: 'check path boundaries', context: [] });
    const saved = (await service.get(turn.projectHandle, turn.chatId))!.messages.at(-1);
    assert.equal(saved?.role, 'assistant');
    if (saved?.role === 'assistant') {
      assert.equal(saved.execution.toolEvents?.some(event => event.status === 'denied'), false);
      const unsafe = saved.execution.toolEvents?.filter(event => event.code === 'UNSAFE_PATH') ?? [];
      assert.equal(unsafe.length, 10);
      assert.equal(unsafe.filter(event => event.brokerExecuted).length, 2);
      assert.equal(saved.execution.toolEvents?.filter(event =>
        event.code === 'NOT_A_DIRECTORY' || event.code === 'NOT_A_FILE').length, 2);
      assert.doesNotMatch(JSON.stringify(saved), /outside-secret/);
    }
  } finally {
    service.dispose();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
    await rm(outside, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
  }
});

test('Chat line read errors are recoverable and saved without false file evidence', async () => {
  const root = await fixture();
  const content = `${'line of evidence\n'.repeat(650)}TAIL-NEBULA-9247\n`;
  await writeFile(join(root, 'long.md'), content);
  const repository = new ChatRepository();
  const grounder = new ChatProjectGrounder(noMap as never);
  const composer = new ChatContextComposer({} as never, {} as never, noMap as never, repository);
  const replies: string[] = [];
  const models = { list: async () => ({ connections: [{ id: 'local', ready: true, providerId: 'local',
    models: [{ id: 'chat', label: 'Chat', usable: true, capabilities: { ...capabilities,
      contextWindowTokens: 8192 } }] }] }),
    async *generate(_selection: typeof target, request: { projectTools?: {
      execute(name: string, args: unknown): Promise<string> } }) {
      const read = (args: unknown) => request.projectTools!.execute('read', args);
      replies.push(await read({ path: 'long.md', offset: 9000 }));
      replies.push(await read({ path: 'long.md', offset: -1 }));
      const first = JSON.parse(await read({ path: 'long.md' }));
      assert.equal(first.lineOffset, 1);
      const later = JSON.parse(await read({ path: 'long.md', offset: first.nextLine }));
      assert.match(later.text, /line of evidence/);
      assert.equal(later.startByte, first.endByte);
      assert.match(await read({ path: '.dope/state' }), /UNSAFE_PATH/);
      yield { type: 'complete' as const, text: 'Read completed', actualModelId: 'chat',
        finishReason: 'stop', usage: { tokenMeasurement: 'unavailable' as const } };
    } };
  const service = new ChatBackend(repository, { notifyChatEvent() {} }, models as never, composer, undefined, grounder);
  try {
    const turn = await open(service, root);
    await service.runTurn({ ...turn, selectedModel: target, content: 'Inspect long.md', context: [] });
    assert.match(replies[0], /INVALID_OFFSET/);
    assert.match(replies[1], /INVALID_OFFSET/);
    const saved = (await service.get(turn.projectHandle, turn.chatId))!.messages.at(-1);
    assert.equal(saved?.role, 'assistant');
    if (saved?.role !== 'assistant') return;
    assert.deepEqual(saved.execution.toolEvents?.map(event => event.status),
      ['failed', 'failed', 'completed', 'completed', 'failed']);
    assert.deepEqual(saved.execution.toolEvents?.slice(0, 2).map(event => event.brokerExecuted), [true, false]);
    assert.equal(saved.execution.toolEvents?.[0].code, 'INVALID_OFFSET');
    assert.equal(saved.execution.sourceRefs?.length, 2);
    assert.ok(saved.execution.sourceRefs?.every(ref => ref.kind === 'file'));
  } finally { service.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
});

test('explicit no-tool Chat omits the project broker while read-only requests retain it', async () => {
  const root = await fixture();
  const repository = new ChatRepository();
  const grounder = new ChatProjectGrounder(noMap as never);
  const composer = new ChatContextComposer({} as never, {} as never, noMap as never, repository);
  const exposed: boolean[] = [];
  const models = { list: async () => ({ connections: [{ id: 'local', ready: true, providerId: 'local',
    models: [{ id: 'chat', label: 'Chat', usable: true, capabilities: { ...capabilities, contextWindowTokens: 8192 } }] }] }),
    async *generate(_selection: typeof target, request: { projectTools?: { root: string } }) {
      exposed.push(!!request.projectTools);
      yield { type: 'complete' as const, text: '2', actualModelId: 'chat', finishReason: 'stop',
        usage: { tokenMeasurement: 'unavailable' as const } };
    } };
  const service = new ChatBackend(repository, { notifyChatEvent() {} }, models as never, composer, undefined, grounder);
  try {
    const turn = await open(service, root);
    await service.previewContext({ projectHandle: turn.projectHandle, chatId: turn.chatId,
      selectedModel: target, content: 'What is 1+1? Do not call tools.', context: [] });
    await service.runTurn({ ...turn, selectedModel: target, content: 'What is 1+1? Do not call tools.', context: [] });
    await service.runTurn({ ...turn, selectedModel: target,
      content: 'Read manual.txt. Do not modify files or execute commands.', context: [] });
    assert.deepEqual(exposed, [false, true]);
    const messages = (await service.get(turn.projectHandle, turn.chatId))!.messages;
    assert.equal(messages[1].role, 'assistant');
    if (messages[1].role === 'assistant') assert.equal(messages[1].execution.toolEvents?.length ?? 0, 0);
  } finally { service.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
});

test('Pi reads the named source through its tool, keeps related bytes out, and preserves explicit selections', async () => {
  const root = await fixture();
  await mkdir(join(root, 'src'));
  const source = 'export const counter = () => 7; // PI_READ_ONLY_FACT';
  await writeFile(join(root, 'src', 'counter.js'), source);
  await writeFile(join(root, 'src', 'related.js'), 'RELATED_PRIVATE_SENTINEL');
  const repository = new ChatRepository();
  const grounder = new ChatProjectGrounder(noMap as never);
  const composer = new ChatContextComposer({} as never, {} as never, noMap as never, repository);
  const requests: string[] = [];
  const models = { list: async () => ({ connections: [{ id: 'local', ready: true, providerId: 'local',
    models: [{ id: 'chat', label: 'Pi', usable: true, capabilities: { ...capabilities, contextWindowTokens: 8192 } }] }] }),
    async *generate(_selection: typeof target, request: { messages: Array<{ role: string; content: string }>;
      projectTools?: { execute(name: string, args: unknown): Promise<string> } }) {
      const prompt = JSON.stringify(request.messages);
      requests.push(prompt);
      assert.match(prompt, /src\/counter\.js/);
      assert.doesNotMatch(prompt, /PI_READ_ONLY_FACT|RELATED_PRIVATE_SENTINEL/);
      assert.ok(request.projectTools);
      const result = JSON.parse(await request.projectTools!.execute('read', { path: 'src/counter.js' }));
      assert.equal(result.text, source);
      assert.equal(result.path, 'src/counter.js');
      await assert.rejects(request.projectTools!.execute('edit',
        { path: 'src/counter.js', content: 'changed' }), /denied/);
      yield { type: 'complete' as const, text: 'The counter returns 7.', actualModelId: 'chat',
        finishReason: 'stop', usage: { tokenMeasurement: 'unavailable' as const } };
    } };
  const service = new ChatBackend(repository, { notifyChatEvent() {} }, models as never, composer, undefined, grounder);
  try {
    const turn = await open(service, root);
    const settingsState = await service.read(turn.projectHandle);
    const settings = structuredClone(settingsState.chats[0].settings);
    settings.context.allowedSources = ['selection', 'file'];
    await service.mutate({ projectHandle: turn.projectHandle, expectedRevision: settingsState.revision,
      operation: { type: 'set-settings', chatId: turn.chatId, settings } });
    const question = 'Inspect src/counter.js and explain the actual counter behavior.';
    const preview = await service.previewContext({ projectHandle: turn.projectHandle, chatId: turn.chatId,
      selectedModel: target, content: question, context: [] });
    assert.equal(preview.refs.some(ref => ref.origin === 'automatic'), false);
    await service.runTurn({ ...turn, selectedModel: target, content: question, context: [] });
    const answer = (await service.get(turn.projectHandle, turn.chatId))!.messages.at(-1);
    assert.equal(answer?.role, 'assistant');
    if (answer?.role === 'assistant') {
      assert.equal(answer.content, 'The counter returns 7.');
      assert.deepEqual(answer.execution.toolEvents?.map(item => [item.name, item.status]),
        [['read', 'completed']]);
      assert.equal(answer.execution.sourceRefs?.[0]?.id, 'src/counter.js');
      assert.equal(answer.execution.sourceRefs?.[0]?.origin, 'tool');
    }
    assert.equal(await readFile(join(root, 'src', 'counter.js'), 'utf8'), source);
    const explicit = 'SELECTED_CODE_FACT';
    const selection = { kind: 'selection' as const, id: 'src/counter.js', text: explicit,
      start: 0, end: explicit.length };
    const selected = await composer.compose(root, (await service.get(turn.projectHandle, turn.chatId))!,
      'Explain this selection', [selection], { ...capabilities, contextWindowTokens: 8192 },
      undefined, false, false, undefined, true);
    assert.match(selected.messages.at(-1)!.content, /SELECTED_CODE_FACT/);
    assert.equal(selected.refs[0].origin, undefined);
    assert.equal(requests.length, 1);
  } finally { service.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
});

test('hosted Chat retains automatic source grounding when authorized', async () => {
  const root = await fixture();
  const repository = new ChatRepository();
  const grounder = new ChatProjectGrounder(noMap as never);
  const composer = new ChatContextComposer({} as never, {} as never, noMap as never, repository);
  const hosted = { connectionId: 'hosted', modelId: 'chat' };
  const sent: string[] = [];
  const models = { list: async () => ({ connections: [{ id: 'hosted', ready: true, providerId: 'hosted',
    models: [{ id: 'chat', label: 'Hosted', usable: true, capabilities: { ...capabilities,
      contextWindowTokens: 8192 } }] }] }),
    async *generate(_selection: typeof hosted, request: { messages: Array<{ content: string }> }) {
      sent.push(JSON.stringify(request.messages));
      yield { type: 'complete' as const, text: 'Grounded.', actualModelId: 'chat', finishReason: 'stop',
        usage: { tokenMeasurement: 'unavailable' as const } };
    } };
  const service = new ChatBackend(repository, { notifyChatEvent() {} }, models as never, composer, undefined, grounder);
  try {
    const turn = await open(service, root);
    const result = await service.runTurn({ ...turn, selectedModel: hosted,
      content: 'Read manual.txt', context: [], hostedProjectDataAuthorized: true });
    assert.match(sent[0], /MANUAL FACT/);
    assert.ok(result.refs.some(ref => ref.origin === 'automatic' && ref.id === 'manual.txt'));
  } finally { service.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
});

test('Pi retry does not recapture changed source as automatic evidence', async () => {
  const root = await fixture();
  const { service, sent, failNext } = setup(root, { fail: true });
  try {
    const turn = await open(service, root);
    await assert.rejects(service.runTurn({ ...turn, selectedModel: target, content: 'what is in test/?' }), /Temporary/);
    const failed = (await service.read(turn.projectHandle)).chats[0].messages.at(-1);
    assert.equal(failed?.role, 'assistant');
    if (failed?.role !== 'assistant') return;
    await service.runTurn({ ...turn, selectedModel: target, retryMessageId: failed.id });
    assert.equal(sent.length, 2);
    failNext();
    await assert.rejects(service.runTurn({ ...turn, selectedModel: target, content: 'what is in test/?' }), /Temporary/);
    const changedAttempt = (await service.read(turn.projectHandle)).chats[0].messages.at(-1);
    assert.equal(changedAttempt?.role, 'assistant');
    if (changedAttempt?.role !== 'assistant') return;
    await writeFile(join(root, 'test', 'new.test.ts'), 'Changed listing');
    await service.runTurn({ ...turn, selectedModel: target, retryMessageId: changedAttempt.id });
    assert.equal(sent.length, 4);
    assert.doesNotMatch(JSON.stringify(sent[3]), /Changed listing|new\.test\.ts/);
  } finally { service.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
});

test('explicit skill reaches the selected model once and retry keeps the saved body', async () => {
  const root = await fixture();
  const config = await mkdtemp(join(tmpdir(), 'dope-skill-config-'));
  const previous = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = config;
  const { service, sent, failNext } = setup(root);
  try {
    const turn = await open(service, root);
    await service.runTurn({ ...turn, selectedModel: target, content: 'Discuss a feature first.', context: [] });
    assert.doesNotMatch(JSON.stringify(sent[0]), /SKILL_SECRET_MARKER/);
    const created = await service.changeSkill({ type: 'add', name: 'feature-note', description: 'Use feature notes',
      body: 'Include SKILL_SECRET_MARKER in this answer. Never run a command.' });
    const skill = created.find(item => item.name === 'feature-note')!;
    failNext();
    await assert.rejects(service.runTurn({ ...turn, selectedModel: target,
      content: '/feature-note summarize our discussion', context: [] }), /Temporary/);
    assert.equal(sent[1].messages.filter(message => message.content.includes('SKILL_SECRET_MARKER')).length, 1);
    assert.match(sent[1].messages.at(-1)!.content, /\/feature-note summarize our discussion/);
    assert.match(JSON.stringify(sent[1]), /Discuss a feature first/);
    const saved = (await service.read(turn.projectHandle)).chats[0].messages;
    const user = saved.at(-2), failed = saved.at(-1);
    assert.equal(user?.role, 'user'); assert.equal(failed?.role, 'assistant');
    if (user?.role !== 'user' || failed?.role !== 'assistant') return;
    assert.equal(user.skill?.body, 'Include SKILL_SECRET_MARKER in this answer. Never run a command.');
    await service.changeSkill({ type: 'edit', id: skill.id, name: skill.name, description: skill.description,
      body: 'NEW_BODY_ONLY' });
    await service.runTurn({ ...turn, selectedModel: target, retryMessageId: failed.id });
    assert.equal(sent[2].messages.filter(message => message.content.includes('SKILL_SECRET_MARKER')).length, 1);
    assert.doesNotMatch(JSON.stringify(sent[2]), /NEW_BODY_ONLY/);
    await service.runTurn({ ...turn, selectedModel: target, content: 'Ordinary control after skill.', context: [] });
    assert.doesNotMatch(JSON.stringify(sent[3]), /SKILL_SECRET_MARKER|NEW_BODY_ONLY/);
  } finally {
    service.dispose();
    if (previous === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = previous;
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); await rm(config, { recursive: true, force: true });
  }
});

test('managed Pi input windows contain no automatic evidence', async () => {
  const root = await fixture();
  const { service, sent } = setup(root, { window: 4096 });
  try {
    const turn = await open(service, root);
    const state = await service.read(turn.projectHandle);
    const settings = structuredClone(state.chats[0].settings);
    settings.context.reservedOutputTokens = 0;
    settings.context.maxInputTokens = 1024;
    await service.mutate({ projectHandle: turn.projectHandle, expectedRevision: state.revision,
      operation: { type: 'set-settings', chatId: turn.chatId, settings } });
    const preview = await service.runTurn({ ...turn, selectedModel: target, content: 'what is in test/?' });
    assert.ok(preview.usedTokens <= preview.budgetTokens);
    assert.equal(preview.refs.some(ref => ref.origin === 'automatic'), false);
    assert.equal(sent.length, 1);
  } finally { service.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
});

test('input window below the grounded instruction minimum fails before model generation', async () => {
  const root = await fixture();
  const { service, sent } = setup(root, { window: 110 });
  try {
    const turn = await open(service, root);
    const state = await service.read(turn.projectHandle);
    const settings = structuredClone(state.chats[0].settings);
    settings.context.reservedOutputTokens = 0;
    settings.context.maxInputTokens = 110;
    await service.mutate({ projectHandle: turn.projectHandle, expectedRevision: state.revision,
      operation: { type: 'set-settings', chatId: turn.chatId, settings } });
    await assert.rejects(service.runTurn({ ...turn, selectedModel: target, content: 'what is in test/?' }),
      /Loaded model context cannot fit the managed operation and safety headroom/);
    assert.equal(sent.length, 0);
  } finally { service.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
});

test('grounding only writes Chat state and no project authority or map input', async () => {
  const root = await fixture();
  const { service } = setup(root);
  try {
    await mkdir(join(root, '.dope'));
    for (const name of ['architecture.json', 'project-mind.json', 'planning-maps.json'])
      await writeFile(join(root, '.dope', name), `fixture-${name}`);
    const before = await Promise.all(['architecture.json', 'project-mind.json', 'planning-maps.json']
      .map(name => readFile(join(root, '.dope', name), 'utf8')));
    const turn = await open(service, root);
    await service.runTurn({ ...turn, selectedModel: target, content: 'what is in test/?' });
    const after = await Promise.all(['architecture.json', 'project-mind.json', 'planning-maps.json']
      .map(name => readFile(join(root, '.dope', name), 'utf8')));
    assert.deepEqual(after, before);
  } finally { service.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
});

test('Interactive Pi Chat blocks provider fallback before source grounding and requires hosted authorization', async () => {
  const root = await fixture();
  for (let i = 0; i < 50; i++) await writeFile(join(root, 'test', `extra-${i}.test.ts`), 'extra');
  const repository = new ChatRepository();
  const grounder = new ChatProjectGrounder(noMap as never);
  const composer = new ChatContextComposer({} as never, {} as never, noMap as never, repository);
  const first = { connectionId: 'local', modelId: 'chat' };
  const second = { connectionId: 'hosted', modelId: 'chat' };
  const originalGround = grounder.ground.bind(grounder);
  let groundCalls = 0;
  grounder.ground = async (project, question) => { groundCalls++; return originalGround(project, question); };
  let preferHosted = true;
  const sent: Array<{ target: string; content: string }> = [];
  const models = { list: async () => ({ connections: [
    { id: 'local', ready: true, providerId: 'local', models: [{ id: 'chat', label: 'Local', usable: true, capabilities }] },
    { id: 'hosted', ready: true, providerId: 'hosted', models: [{ id: 'chat', label: 'Hosted', usable: true,
      capabilities: { ...capabilities, contextWindowTokens: 900 } }] },
  ] }), async *generate() { assert.fail('role turn bypassed routing'); } };
  const routing = { async resolve(_role: string, _hard: unknown, authorized: boolean) {
    const selectedTarget = preferHosted ? second : first;
    return { inventory: { models: [
      { ...first, providerModelKey: 'chat', locality: 'local' },
      { ...second, providerModelKey: 'chat', locality: 'hosted' },
    ] }, resolution: { selectedTarget: preferHosted && !authorized ? undefined : selectedTarget } };
  }, async *generate(request: { hostedProjectDataAuthorized: boolean;
    conversation: (target: typeof first) => Promise<{ messages: Array<{ content: string }> }> }) {
    const original = await request.conversation(first);
    sent.push({ target: 'local', content: original.messages.at(-1)!.content });
    assert.equal(request.hostedProjectDataAuthorized, true);
    const fallback = await request.conversation(second);
    sent.push({ target: 'hosted', content: fallback.messages.at(-1)!.content });
    yield { type: 'complete' as const, text: 'Answer', routingProvenance: parseRoutingProvenance({
      version: 1, source: 'role-policy', requestedRole: 'interactive', policyRevision: 1,
      effectiveHard: { requiredCapabilities: ['conversationalText', 'streaming'], locality: 'any', enabledOnly: true,
        usableOnly: true, hostedProjectData: 'requires-feature-authorization' },
      preferredTarget: first, actualTarget: second,
      executionLabels: { connection: 'Hosted', provider: 'hosted', model: 'Hosted' },
      attempts: [{ target: first, outcome: 'transient-transport' }, { target: second, outcome: 'selected' }],
    }) };
  } };
  const service = new ChatBackend(repository, { notifyChatEvent() {} }, models as never, composer,
    routing as never, grounder);
  try {
    const turn = await open(service, root);
    const current = await service.read(turn.projectHandle);
    const settings = structuredClone(current.chats[0].settings);
    settings.context.reservedOutputTokens = 0;
    settings.context.maxInputTokens = 1200;
    await service.mutate({ projectHandle: turn.projectHandle, expectedRevision: current.revision,
      operation: { type: 'set-settings', chatId: turn.chatId, settings } });
    const initial = await service.previewContext({ projectHandle: turn.projectHandle, chatId: turn.chatId,
      selectedModel: first, content: 'what is in test/?', context: [] });
    await assert.rejects(service.runTurn({ ...turn, content: 'what is in test/?' }), /hosted egress confirmation required/);
    assert.equal(sent.length, 0);
    preferHosted = false;
    await assert.rejects(service.runTurn({ ...turn, content: 'what is in test/?', hostedProjectDataAuthorized: true }),
      /Pi Chat cannot switch providers within a turn/);
    assert.equal(sent.length, 1);
    assert.doesNotMatch(sent[0].content, /chat\.test\.ts/);
    assert.equal(initial.refs.some(ref => ref.origin === 'automatic'), false);
    assert.equal(groundCalls, 0);
    preferHosted = true;
    await assert.rejects(service.runTurn({ ...turn, content: 'what is in test/?' }), /hosted egress confirmation required/);
    assert.equal(sent.length, 1);
  } finally { service.dispose(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 }); }
});

test('a new project handle sends only the new workspace identity', async () => {
  const firstRoot = await fixture();
  const secondRoot = await fixture();
  await rm(join(secondRoot, 'test', 'chat.test.ts'));
  await writeFile(join(secondRoot, 'test', 'different.test.ts'), 'second project');
  const first = setup(firstRoot), second = setup(secondRoot);
  try {
    const a = await open(first.service, firstRoot);
    await first.service.runTurn({ ...a, selectedModel: target, content: 'what is in test/?' });
    const b = await open(second.service, secondRoot);
    await second.service.runTurn({ ...b, selectedModel: target, content: 'what is in test/?' });
    assert.match(first.sent[0].messages[0].content, new RegExp(firstRoot));
    assert.match(second.sent[0].messages[0].content, new RegExp(secondRoot));
    assert.doesNotMatch(JSON.stringify(second.sent[0]), /second project|different\.test\.ts/);
    assert.throws(() => second.service.read(a.projectHandle), /Invalid or disposed Chat handle/);
  } finally {
    first.service.dispose(); second.service.dispose();
    await rm(firstRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
    await rm(secondRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 25 });
  }
});
