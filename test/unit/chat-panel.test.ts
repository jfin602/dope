import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { ChatRepository } from '../../packages/chat/lib/node/index.js';
import { ChatBackend } from '../../packages/theia-extension/lib/node/chat-backend.js';
import { ChatOpenOwners, ChatPanelController, chatTree } from '../../packages/theia-extension/lib/browser/chat-panel-controller.js';
import { CHAT_PANEL_ID, ChatScrollFollow, ChatTranscriptDrag, animateChatToLatest, canDragChatTranscript, chatResponseCopyText, chatTranscriptCopyText, chatDiagnosticCopyText, chatActivityPresentation, chatAreas, chatLauncherIds, chatLauncherOptions, chatPanelOptions, chatPanelWidgetId, openChatPanel, outputLimitDecisionTarget, planningOutcome, resolveChatModel } from '../../packages/theia-extension/lib/browser/chat-panel-presentation.js';
import { ChatActivityRecorder } from '../../packages/chat/lib/index.js';
import type { ChatCollection } from '../../packages/chat/lib/index.js';
import type { ChatClient } from '../../packages/chat/lib/service.js';
import type { ChatConnection } from '../../packages/theia-extension/src/browser/chat-panel-controller.js';

test('Voice P5 sends into the same Chat while preserving the typed draft', async () => {
    const controller = new ChatPanelController(() => { throw new Error('unused'); }, () => {});
    const calls: Array<Record<string, unknown>> = [];
    const cancelled: string[] = [];
    const connection = { runTurn: async (request: Record<string, unknown>) => {
        calls.push(request); return {};
    }, cancelTurn: async (_handle: string, _chatId: string, _token: string, utteranceId: string) => {
        cancelled.push(utteranceId);
    } };
    const owner = { workspace: '/project', chatId: 'chat-a' };
    const model = { connectionId: 'local', modelId: 'chat' };
    Object.assign(controller, { workspace: owner.workspace, chatId: owner.chatId, mode: 'chat',
        snapshot: { chats: [{ id: owner.chatId, messages: [] }] }, draft: 'typed draft',
        lease: { ...owner, handle: 'project-handle', token: 'lease', connection }, refresh: async () => {} });
    assert.equal(await controller.runVoiceTurn({ workspace: '/project', chatId: 'chat-b' }, 'spoken', model), false);
    assert.equal(await controller.runVoiceTurn(owner, 'spoken', model, controller.voiceContextToken(),
        undefined, 'stale-lease'), false);
    assert.equal(await controller.runVoiceTurn(owner, 'spoken', model, controller.voiceContextToken()), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].content, 'spoken');
    assert.deepEqual(calls[0].input, { mode: 'voice', utteranceId: (calls[0].input as { utteranceId: string }).utteranceId });
    assert.equal(controller.draft, 'typed draft');
    let releaseContext!: (value: []) => void;
    Object.assign(controller, { turnContext: () => new Promise<[]>(resolve => { releaseContext = resolve; }) });
    const pending = controller.runVoiceTurn(owner, 'cancel me', model);
    await controller.cancelVoiceTurn(owner);
    releaseContext([]);
    assert.equal(await pending, false);
    assert.equal(calls.length, 1);
    assert.equal(cancelled.length, 1);
    controller.dispose();
});

test('Voice P6 speaks only exact classified answer activity and keeps completed text', async () => {
    let client: ChatClient | undefined;
    const spoken: string[] = [], completed: string[] = [];
    const owner = { workspace: 'project', chatId: 'chat' };
    const connection = { setClient(value: ChatClient | undefined) { client = value; }, dispose() {},
        attach: async () => ({ projectHandle: 'project', snapshot: { schemaVersion: 1, revision: 0, folders: [], chats: [] } }),
        runTurn: async (request: { input: { utteranceId: string } }) => {
            const event = { projectHandle: 'project', chatId: 'chat', messageId: 'answer', executionId: 'execution' };
            client!.notifyChatEvent({ ...event, kind: 'assistant-delta', sequence: 0, revision: 1, delta: 'Provisional' });
            client!.notifyChatEvent({ ...event, kind: 'assistant-activity', sequence: 1,
                activityKind: 'thinking', text: 'private reasoning' });
            client!.notifyChatEvent({ ...event, kind: 'assistant-activity', sequence: 2,
                voiceUtteranceId: request.input.utteranceId,
                activityKind: 'answer', text: 'Hello.' });
            client!.notifyChatEvent({ ...event, kind: 'assistant-activity', sequence: 3,
                voiceUtteranceId: 'stale', activityKind: 'answer', text: ' stale' });
            Object.assign(controller, { snapshot: { chats: [{ id: 'chat', messages: [
                { role: 'user', id: request.input.utteranceId },
                { role: 'assistant', id: 'answer', content: 'Hello.', execution: { status: 'complete' } }
            ] }] } });
            return {};
        }, cancelTurn: async () => {} } as unknown as ChatConnection;
    const controller = new ChatPanelController(() => connection, () => {});
    controller.voiceSpeech = { answer: (_id, _message, _execution, text) => spoken.push(text),
        complete: (_id, text) => completed.push(text), stop: () => {} };
    try {
        await controller.attach('project');
        Object.assign(controller, { mode: 'chat', chatId: 'chat', snapshot: { chats: [{ id: 'chat', messages: [] }] },
            lease: { ...owner, handle: 'project', token: 'lease', connection }, refresh: async () => {} });
        assert.equal(await controller.runVoiceTurn(owner, 'Hi', { connectionId: 'local', modelId: 'chat' }), true);
        assert.deepEqual(spoken, ['Hello.']);
        assert.deepEqual(completed, ['Hello.']);
        assert.equal(controller.chat?.messages[1]?.role, 'assistant');
    } finally { controller.dispose(); }
});

test('Revise Proposal selects one pending card in the composer and preserves an unsent draft', () => {
    let changes = 0;
    const controller = new ChatPanelController(() => { throw new Error('unused'); }, () => { changes++; });
    const proposal = { id: 'proposal', digest: 'digest', chatId: 'chat', root: '/project', messageId: 'answer', proposalRevision: 2 };
    const chat = { id: 'chat', messages: [{ role: 'assistant', id: 'answer', planningActivity: {
        kind: 'documentation-proposal', status: 'pending', proposalId: 'proposal', documentProposal: proposal } }] };
    Object.assign(controller, { workspace: 'file:///project', chatId: 'chat', snapshot: { chats: [chat] },
        draft: 'Unsent notes', lease: { workspace: 'file:///project', chatId: 'chat' } });
    assert.equal(controller.prepareDocumentationRevision('proposal', 'digest'), true);
    assert.deepEqual(controller.documentationRevision,
        { proposalId: 'proposal', revision: 2, digest: 'digest' });
    assert.equal(controller.draft, '/docs-review ');
    assert.equal(controller.previousDocumentationDraft, 'Unsent notes');
    assert.equal(changes, 1, 'selection only refreshes the composer; it never submits a turn');
    controller.setDraft('Revision instructions');
    assert.equal(controller.draft, '/docs-review Revision instructions');
    controller.setDraft('');
    assert.equal(controller.draft, '/docs-review ');
    controller.setDraft('/docs-review Keep the proposed source text.');
    assert.equal(controller.draft, '/docs-review Keep the proposed source text.');
    controller.restoreDocumentationDraft();
    assert.equal(controller.draft, 'Unsent notes');
    assert.equal(controller.documentationRevision, undefined);
    assert.equal(controller.prepareDocumentationRevision('proposal', 'stale'), false);
});

test('direct Prompt Stack file revision selects checked bytes without sending', () => {
    let changes = 0;
    const controller = new ChatPanelController(() => { throw new Error('unused'); }, () => { changes++; });
    const file = { path: 'docs/tasks/direct-task/P1-implement.txt', afterHash: 'a'.repeat(64), after: 'body', before: null };
    const proposal = { id: 'proposal', digest: 'b'.repeat(64), chatId: 'chat', root: '/project',
        messageId: 'answer', revision: 2, domain: 'direct-prompt', folder: 'direct-task', files: [file] };
    const chat = { id: 'chat', messages: [{ role: 'assistant', id: 'answer', planningActivity: {
        kind: 'prompt-stack-proposal', status: 'pending', proposalId: 'proposal', promptStackProposal: proposal } }] };
    Object.assign(controller, { workspace: 'file:///project', chatId: 'chat', snapshot: { chats: [chat] },
        draft: 'My unsent notes', lease: { workspace: 'file:///project', chatId: 'chat' } });
    assert.equal(controller.preparePromptStackRevision('proposal', proposal.digest, file.path), true);
    assert.deepEqual(controller.promptStackRevision, { proposalId: 'proposal', revision: 2,
        digest: proposal.digest, filePath: file.path, fileHash: file.afterHash });
    assert.equal(controller.draft, `/gen-stack direct-task continue Revise ${file.path}: `);
    assert.equal(controller.previousPromptStackDraft, 'My unsent notes');
    assert.equal(changes, 1, 'prefill does not auto-submit');
    controller.setDraft('Keep the same behavior with clearer validation.');
    assert.match(controller.draft, /^\/gen-stack direct-task continue Revise docs\/tasks\/direct-task\/P1-implement\.txt:/);
    assert.equal(controller.preparePromptStackRevision('proposal', 'stale', file.path), false);
    assert.equal(controller.preparePromptStackRevision('proposal', proposal.digest,
        'docs/tasks/direct-task/P2-foreign.txt'), false);
});

test('Revise wireframe prefills a protected same-draft chip without sending', async () => {
    const identity = { schemaVersion: 1, id: 'draft', revision: 1, slug: 'safe-task',
        projectId: 'project', chatId: 'chat', userMessageId: 'owner', leaseDigest: 'lease',
        sourceHead: 'head', sourceVersion: '0.13.11', sourceFingerprint: 'fingerprint' };
    const revision = { draftId: 'draft', ownerUserMessageId: 'owner', baseRevision: 1,
        count: 4, digest: 'a'.repeat(64) };
    const chat = { id: 'chat', messages: [
        { role: 'user', id: 'owner', promptDraft: identity },
        { role: 'assistant', id: 'assessment', content: '# Unpublished prompt assessment\nOriginal',
            execution: { status: 'complete' } },
        { role: 'user', id: 'plan-user', skill: { name: 'prompt-plan' } },
        { role: 'assistant', id: 'plan', content: `Plan record sha256: ${'b'.repeat(64)}; revision: 1.`,
            execution: { status: 'complete' } } ] };
    const calls: unknown[][] = [];
    const connection = { decidePromptAssessmentRevision: async (...args: unknown[]) => { calls.push(args); } };
    const controller = new ChatPanelController(() => { throw new Error('unused'); }, () => {});
    Object.assign(controller, { workspace: 'file:///project', chatId: 'chat', snapshot: { chats: [chat] },
        lease: { workspace: 'file:///project', chatId: 'chat', handle: 'handle', token: 'lease', connection },
        refresh: async () => {} });
    assert.equal(controller.prepareAssessmentRevision(), true);
    assert.equal(controller.draft, '/prompt-ass safe-task ');
    assert.deepEqual(controller.promptDraftChip, { draftId: 'draft', ownerUserMessageId: 'owner',
        stageMessageId: 'assessment', stage: 'assessment', stageRevision: 1, projectId: 'project',
        sourceFingerprint: 'fingerprint', leaseDigest: 'lease', purpose: 'revise-assessment' });
    assert.equal(calls.length, 0);
    chat.messages.push({ role: 'user', id: 'revise-user', skill: { name: 'prompt-ass' } } as never,
        { role: 'assistant', id: 'candidate', content: '# Unpublished prompt assessment\nProposed',
            execution: { status: 'complete' }, planningActivity: { kind: 'prompt-assessment-revision',
                status: 'pending', proposalId: 'candidate', assessmentRevision: revision } } as never);
    assert.equal(controller.prepareAssessmentRevision(), false);
    await controller.decideAssessmentRevision('candidate', revision.digest, 'reject');
    assert.deepEqual(calls[0], ['handle', 'chat', 'lease', 'candidate', revision.digest, 'reject']);
});

test('Docs card decisions share pending state and deny stale, foreign and repeated clicks', async () => {
    const proposal = { id: 'proposal', digest: 'digest', root: '/project', chatId: 'chat', messageId: 'answer' };
    const activity = { kind: 'documentation-proposal', status: 'pending', proposalId: 'proposal', documentProposal: proposal };
    const chat = { id: 'chat', messages: [{ role: 'assistant', id: 'answer', planningActivity: activity }] };
    let release!: (result: { id: string; status: string; paths: string[] }) => void;
    const waiting = new Promise<{ id: string; status: string; paths: string[] }>(resolve => { release = resolve; });
    const calls: unknown[][] = [];
    const connection = { applyDocumentation: (...args: unknown[]) => { calls.push(args); return waiting; },
        inspectDocumentation: async () => ({ status: 'applicable', projectRoot: '/project', proposal }) };
    const controller = new ChatPanelController(() => { throw new Error('unused'); }, () => {});
    Object.assign(controller, { workspace: 'file:///project', chatId: 'chat', snapshot: { chats: [chat] },
        lease: { workspace: 'file:///project', chatId: 'chat', handle: 'handle', token: 'lease', connection },
        refresh: async () => {} });
    assert.equal(controller.canDecideDocumentation('proposal', 'digest'), true);
    assert.equal(controller.canDecideDocumentation('proposal', 'old-digest'), false);
    const action = controller.applyDocumentationProposal('proposal', 'digest');
    assert.equal(controller.canDecideDocumentation('proposal', 'digest'), false);
    await controller.applyDocumentationProposal('proposal', 'digest');
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], ['handle', 'chat', 'lease', 'proposal', 'digest']);
    release({ id: 'proposal', status: 'complete', paths: ['docs/a.md'] });
    await action;
    activity.status = 'applied';
    assert.equal(controller.canDecideDocumentation('proposal', 'digest'), false);
    await controller.applyDocumentationProposal('proposal', 'digest');
    assert.equal(calls.length, 1, 'saved decided candidate cannot be replayed');
    activity.status = 'pending';
    controller.workspace = 'file:///other';
    assert.equal(controller.canDecideDocumentation('proposal', 'digest'), false);
    controller.workspace = 'file:///project';
    controller.chatId = 'other-chat';
    assert.equal(controller.canDecideDocumentation('proposal', 'digest'), false);
});

test('output-limit notice uses current Ask execution and checked action identity', async () => {
    const message = { role: 'assistant', id: 'answer', content: '', execution: {
        id: 'execution', status: 'paused-output-limit', outputLimitPolicy: 'ask' },
    answerPartial: { text: 'Partial', cursor: 7, segments: [{ number: 1 }] } };
    const chat = { id: 'chat', messages: [message] } as unknown as ChatCollection['chats'][number];
    const expected = { messageId: 'answer', executionId: 'execution', segment: 1, cursor: 7 };
    assert.deepEqual(outputLimitDecisionTarget(chat, true), expected);
    assert.equal(outputLimitDecisionTarget(chat, false), undefined);
    message.execution.status = 'complete';
    assert.equal(outputLimitDecisionTarget(chat, true), undefined);
    message.execution.status = 'paused-output-limit';
    message.execution.outputLimitPolicy = 'allow';
    assert.equal(outputLimitDecisionTarget(chat, true), undefined);
    message.execution.outputLimitPolicy = 'ask';
    chat.messages.push({ role: 'user' } as ChatCollection['chats'][number]['messages'][number]);
    assert.equal(outputLimitDecisionTarget(chat, true), undefined);
    chat.messages.pop();

    const calls: unknown[][] = [];
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const connection = { decideOutputLimit: (...args: unknown[]) => { calls.push(args); return waiting; } };
    const controller = new ChatPanelController(() => { throw new Error('unused'); }, () => {});
    Object.assign(controller, { workspace: 'project', chatId: 'chat', snapshot: { chats: [chat] },
        running: true, lease: { workspace: 'project', chatId: 'chat', handle: 'handle', token: 'lease', connection } });
    const decision = controller.decideOutputLimit('continue');
    assert.equal(controller.outputLimitDecisionPending, true);
    assert.equal(await controller.decideOutputLimit('stop'), false);
    assert.deepEqual(calls, [['handle', 'chat', 'lease', 'answer', 'execution', 1, 7, 'continue']]);
    release();
    assert.equal(await decision, true);
    assert.equal(controller.outputLimitDecisionTarget, undefined, 'accepted decision cannot be clicked again');
    assert.equal(await controller.decideOutputLimit('continue'), false);
    assert.equal(calls.length, 1);
});

test('a live paused answer keeps its stream cursor for the same-session continuation', async () => {
    const message = { role: 'assistant', id: 'answer', content: '', execution: {
        id: 'execution', status: 'paused-output-limit', outputLimitPolicy: 'ask' },
    answerPartial: { text: '1\n2\n', cursor: 4, segments: [{ number: 1 }] } };
    const chat = { id: 'chat', messages: [message] } as unknown as ChatCollection['chats'][number];
    const snapshot = { revision: 2, chats: [chat] } as ChatCollection;
    const controller = new ChatPanelController(() => { throw new Error('unused'); }, () => {});
    const stream = { chatId: 'chat', messageId: 'answer', executionId: 'execution',
        content: '1\n2\n', sequence: 9, activitySequence: 3, events: [] };
    Object.assign(controller, { workspace: 'project', chatId: 'chat', handle: 'handle',
        snapshot: { revision: 1, chats: [] }, stream, running: true,
        connection: { read: async () => snapshot },
        lease: { workspace: 'project', chatId: 'chat', handle: 'handle', token: 'lease' } });
    await controller.refresh();
    assert.equal(controller.stream, stream);
    assert.deepEqual(controller.outputLimitDecisionTarget,
        { messageId: 'answer', executionId: 'execution', segment: 1, cursor: 4 });
});

test('Working ends on the first final delta and its timestamp survives activity updates', async () => {
    let client: ChatClient | undefined;
    const connection = { setClient(value: ChatClient | undefined) { client = value; }, dispose() {},
        attach: async () => ({ projectHandle: 'project', snapshot: {
            schemaVersion: 1, revision: 0, folders: [], chats: [] } }) } as unknown as ChatConnection;
    const controller = new ChatPanelController(() => connection, () => {});
    try {
        await controller.attach('project');
        Object.assign(controller, { mode: 'chat', chatId: 'chat', running: true,
            runStartedAt: '2026-11-06T12:00:00.000Z' });
        const event = { projectHandle: 'project', chatId: 'chat', messageId: 'answer',
            executionId: 'execution' };
        client!.notifyChatEvent({ ...event, kind: 'assistant-activity', sequence: 1,
            activityKind: 'thinking', text: 'Checking sources' });
        assert.equal(controller.stream?.answerStartedAt, undefined);
        client!.notifyChatEvent({ ...event, kind: 'assistant-delta', sequence: 0, delta: 'Answer' });
        const started = controller.stream?.answerStartedAt;
        assert.ok(started);
        client!.notifyChatEvent({ ...event, kind: 'assistant-delta', sequence: 1, delta: ' continues' });
        client!.notifyChatEvent({ ...event, kind: 'assistant-activity', sequence: 2,
            activityKind: 'thinking', text: 'More activity' });
        assert.equal(controller.stream?.answerStartedAt, started);
        client!.notifyChatEvent({ ...event, kind: 'assistant-reset', sequence: 2 });
        assert.equal(controller.stream?.answerStartedAt, undefined, 'a tool reset retracts provisional text');
        client!.notifyChatEvent({ ...event, kind: 'assistant-delta', sequence: 3, delta: 'Final answer' });
        assert.ok(controller.stream?.answerStartedAt);
    } finally { controller.dispose(); }
    const widget = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    assert.match(widget, /label\.textContent = 'Answering'/);
    assert.match(widget, /delete clock\.dataset\.running/);
});

test('partial-only diagnostic copy is labeled and never enters clean copy', () => {
    const partial = { role: 'assistant', id: 'answer', content: '', execution: {
        id: 'execution', status: 'stopped-incomplete' }, answerPartial: {
        text: 'Verified first half.', cursor: 20, segments: [{ number: 1 }] } } as
        ChatCollection['chats'][number]['messages'][number];
    const chat = { id: 'chat', messages: [partial] } as unknown as ChatCollection['chats'][number];
    assert.equal(chatResponseCopyText(partial as Extract<typeof partial, { role: 'assistant' }>), '');
    const diagnostic = chatDiagnosticCopyText(chat, { messageId: 'answer' })!;
    assert.match(diagnostic, /Incomplete answer \(not committed\):\nVerified first half\./);
    assert.match(diagnostic, /No final response/);
    assert.equal((diagnostic.match(/Verified first half\./g) ?? []).length, 1);
    const sensitive = { ...partial, answerPartial: { ...partial.answerPartial,
        text: 'api_key=veryprivate', cursor: 19 } };
    const redacted = chatDiagnosticCopyText({ ...chat, messages: [sensitive] }, { messageId: 'answer' })!;
    assert.match(redacted, /Incomplete answer \(not committed\):\n\[redacted\]/);
    assert.doesNotMatch(redacted, /veryprivate/);
    const thinkingOnly = { ...partial, answerPartial: { ...partial.answerPartial, text: '', cursor: 0 } };
    assert.equal(chatDiagnosticCopyText({ ...chat, messages: [thinkingOnly] }, { messageId: 'answer' }), undefined);
});

test('output-limit controls stay above the fixed composer with accessible narrow layout', async () => {
    const widget = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    const css = await readFile(new URL('../../packages/theia-extension/src/browser/dope.css', import.meta.url), 'utf8');
    const notice = widget.indexOf("const outputLimit = state.outputLimitDecisionTarget;");
    const composer = widget.indexOf("const composer = document.createElement('div'); composer.className = 'dope-chat-composer';", notice);
    assert.ok(notice >= 0 && composer > notice);
    assert.match(widget.slice(notice, composer), /role', 'status'/);
    assert.match(widget.slice(notice, composer), /state\.decideOutputLimit\('stop'\)/);
    assert.match(widget.slice(notice, composer), /state\.decideOutputLimit\('continue'\)/);
    assert.match(widget.slice(notice, composer), /state\.outputLimitDecisionPending/g);
    assert.match(widget, /field\(conversation, 'At generation limit', outputLimit\)/);
    assert.match(css, /\.dope-chat-output-limit-notice \{[^}]*flex-wrap: wrap/);
    assert.match(css, /\.dope-chat-output-limit-actions \{[^}]*flex-wrap: wrap/);
    assert.match(css, /\.dope-chat-panel \.dope-chat-output-limit-actions button:focus-visible/);
    assert.doesNotMatch(css.match(/\.dope-chat-output-limit-notice \{[^}]*\}/)?.[0] ?? '', /#[\da-f]{3,8}\b/i);
});

async function until(ready: () => boolean, timeoutMs = 1000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) { if (ready()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
    assert.fail('Timed out waiting for Chat event');
}
async function untilAsync(ready: () => Promise<boolean>): Promise<void> {
    for (let i = 0; i < 100; i++) { if (await ready()) return; await new Promise(resolve => setTimeout(resolve, 10)); }
    assert.fail('Timed out waiting for Chat ownership');
}
function connect(repository: ChatRepository): ChatConnection {
    let client: ChatClient | undefined;
    const backend = new ChatBackend(repository, { notifyChatEvent: event => client?.notifyChatEvent(event) });
    return Object.assign(backend, { setClient(value: ChatClient | undefined) { client = value; } });
}

test('Chat keeps follow-role, exact default and turn authority as shared inventory changes', () => {
    const first = { connectionId: 'first', modelId: 'chat' };
    const second = { connectionId: 'second', modelId: 'chat' };
    const available = [{ selection: first }, { selection: second }];
    assert.equal(resolveChatModel(available), undefined);
    assert.deepEqual(resolveChatModel(available, undefined, second), second);
    assert.deepEqual(resolveChatModel(available, first, second), first);
    assert.equal(resolveChatModel([available[0]], undefined, second), undefined);
    assert.equal(resolveChatModel([available[0]], second, first), undefined);
    assert.deepEqual(resolveChatModel([available[0]], undefined, first), first);
});

test('Chat delegates connection repair to AI Center and listens for live registry changes', async () => {
    const widget = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    const module = await readFile(new URL('../../packages/theia-extension/src/browser/frontend-module.ts', import.meta.url), 'utf8');
    const center = await readFile(new URL('../../packages/theia-extension/src/browser/ai-center-contribution.ts', import.meta.url), 'utf8');
    const centerWidget = await readFile(new URL('../../packages/theia-extension/src/browser/ai-center-widget.ts', import.meta.url), 'utf8');
    assert.match(widget, /Manage AI connections.*openFromChat\(this\.id\)/);
    assert.match(widget, /onModelsChanged\?\.\(\(\) => \{ if \(this\.module === 'chat'\) void this\.loadModels\(\)/);
    assert.match(widget, /void this\.directController\?\.resolveTarget\(\)/);
    assert.match(module, /notifyModelConnectionsChanged\(\) \{ modelInventoryChanged\.fire\(\)/);
    assert.match(module, /modelInventoryChanged\.event/);
    assert.match(center, /setReturnToChat\(chatPanelId \? \(\) =>/);
    assert.match(center, /this\.shell\.revealWidget\(chatPanelId\)/);
    assert.match(centerWidget, /Return to Chat/);
    assert.doesNotMatch(widget, /setSessionCredential|\.upsert\(|\.activate\(|SecretInputDialog|setupModels|private async reconnect/);
});

test('retired strategic generation has only an inert historical card and command prefill', async () => {
    const controller = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-controller.ts', import.meta.url), 'utf8');
    const widget = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    assert.doesNotMatch(controller, /this\.roadmapGenerationStage = event\.stage/);
    assert.doesNotMatch(controller, /async decideRoadmapOffer\(/);
    assert.match(controller, /prefillRoadmapGeneration\(\)/);
    assert.match(controller, /lease\.connection\.cancelTurn\(lease\.handle, lease\.chatId, lease\.token\)/);
    assert.doesNotMatch(widget, /Extracting saved plan/);
    assert.doesNotMatch(widget, /Waiting for the selected model/);
    assert.match(widget, /Write generation command/);
    assert.doesNotMatch(widget, /state\.decideRoadmapOffer/);
    assert.match(widget, /roadmapActionCard\(message\)/);
    assert.doesNotMatch(widget, /roadmapOpenTarget/);
    assert.match(widget, /role', 'status'/);
    assert.match(widget, /Open Roadmap/);
    assert.doesNotMatch(widget, /this\.syncStrategicRoadmap\(\)/);
    assert.doesNotMatch(widget, /Review the proposed phases in the Roadmap editor/);
    assert.doesNotMatch(widget, /this\.button\('Accept into draft'/);
    assert.doesNotMatch(widget, /shell\.addWidget\(.*Roadmap/);
});

test('four area opens create distinct factory descriptions and widget identities', async () => {
    const calls: string[] = [], ids = new Set<string>();
    for (const area of Object.keys(chatAreas) as (keyof typeof chatAreas)[]) {
        const widget = await openChatPanel(area, async options => {
            assert.equal(CHAT_PANEL_ID, 'dope-chat-panel');
            const id = chatPanelWidgetId(options);
            assert.ok(!ids.has(id)); ids.add(id);
            calls.push(`create:${area}`);
            return { id };
        }, {
            async addWidget(widget, options) { calls.push(`add:${options.area}:${widget.id}`); },
            async activateWidget(id) { calls.push(`activate:${id}`); }
        });
        assert.equal(calls.at(-1), `activate:${widget.id}`);
    }
    assert.deepEqual([...ids].length, 4);
    assert.deepEqual(Object.values(chatAreas), ['left', 'right', 'main', 'bottom']);
    assert.throws(() => chatPanelWidgetId({ instanceId: '../bad' }), /Invalid ChatPanel/);
    assert.notEqual(chatPanelWidgetId(chatPanelOptions()), chatPanelWidgetId(chatPanelOptions()));
    const module = await readFile(new URL('../../packages/theia-extension/src/browser/frontend-module.ts', import.meta.url), 'utf8');
    assert.match(module, /Object\.keys\(chatAreas\)/);
    assert.match(module, /id: `dope\.chat\.open\.\$\{name\}`/);
    assert.match(module, /openChatPanel\(name/);
    assert.match(module, /id: CHAT_PANEL_ID, createWidget/);
});

test('nested selector sorts saved Chats by real interaction within each folder', () => {
    const when = (day: number) => `2026-10-${String(day).padStart(2, '0')}T00:00:00.000Z`;
    const chat = (id: string, folderPath: string, day: number) => ({ id, folderPath, title: id,
        createdAt: when(1), updatedAt: when(day), lastInteractedAt: when(day) });
    const tree = chatTree({ folders: [{ path: 'B' }, { path: 'A' }, { path: 'A/Inner' }],
        chats: [chat('old', 'A', 2), chat('inner', 'A/Inner', 3), chat('new', 'A', 4), chat('root', '', 1)] } as ChatCollection);
    assert.deepEqual(tree.folders.map(folder => folder.path), ['A', 'B']);
    assert.deepEqual(tree.folders[0].chats.map(chat => chat.id), ['new', 'old']);
    assert.equal(tree.folders[0].folders[0].chats[0].id, 'inner');
    assert.equal(tree.chats[0].id, 'root');
});

test('deleting a saved Chat refreshes the selector and removes its durable entry', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-chat-delete-selector-'));
    const workspace = pathToFileURL(root).href;
    const repository = new ChatRepository();
    const panel = new ChatPanelController(() => connect(repository), () => {});
    try {
        await panel.attach(workspace);
        assert.equal(await panel.newChat(''), true);
        const chatId = panel.chatId!;
        await panel.select(undefined);
        assert.equal(panel.snapshot?.chats.some(chat => chat.id === chatId), true);
        assert.equal(await panel.deleteChat(chatId), true);
        assert.equal(panel.mode, 'select-chat');
        assert.equal(panel.snapshot?.chats.some(chat => chat.id === chatId), false);
        assert.equal((await repository.read(root)).chats.some(chat => chat.id === chatId), false);
    } finally {
        panel.dispose();
        await rm(root, { recursive: true, force: true });
    }
});

test('two panels share service changes while navigation remains panel-local and project scoped', async () => {
    const first = await mkdtemp(join(tmpdir(), 'dope-chat-panel-'));
    const second = await mkdtemp(join(tmpdir(), 'dope-chat-panel-'));
    const repository = new ChatRepository();
    const owners = new ChatOpenOwners();
    let focused = 0;
    const a = new ChatPanelController(() => connect(repository), () => {}, owners, 'panel-a', () => { focused++; });
    const b = new ChatPanelController(() => connect(repository), () => {}, owners, 'panel-b');
    try {
        await Promise.all([a.attach(pathToFileURL(first).href), b.attach(pathToFileURL(first).href)]);
        assert.equal(a.mode, 'select-chat');
        assert.equal(await a.newFolder('', 'Ideas'), true);
        await until(() => b.snapshot?.folders.some(folder => folder.path === 'Ideas') === true);
        assert.deepEqual(b.snapshot?.folders.map(folder => folder.path), ['Ideas']);
        assert.equal(await a.newChat('Ideas'), true);
        await until(() => b.snapshot?.chats.length === 1);
        assert.equal(a.mode, 'chat');
        assert.equal(b.mode, 'select-chat');
        assert.equal(a.commandMode, 'ask');
        await a.setCommandMode('allow');
        assert.equal(a.commandMode, 'allow');
        assert.equal(b.commandMode, 'ask');
        const chatId = a.chatId!;
        assert.equal(b.snapshot?.chats[0].id, chatId);
        assert.equal(await b.select(chatId), false);
        assert.equal(b.mode, 'select-chat');
        assert.equal(focused, 1);
        assert.match(b.error, /already open/);
        const writer = connect(repository);
        try {
            const attached = await writer.attach(pathToFileURL(first).href);
            const claim = await writer.claim({ projectHandle: attached.projectHandle, chatId, ownerId: 'test-writer' });
            assert.equal(claim.acquired, false);
            await a.select(undefined);
            assert.equal(a.commandMode, 'ask');
            const acquired = await writer.claim({ projectHandle: attached.projectHandle, chatId, ownerId: 'test-writer' });
            assert.equal(acquired.acquired, true);
            if (!acquired.acquired) throw new Error('Expected Chat lease');
            await writer.mutate({ projectHandle: attached.projectHandle, expectedRevision: attached.snapshot.revision,
                leaseToken: acquired.token, operation: { type: 'append-user', chatId, message: {
                    schemaVersion: 1, id: randomUUID(), role: 'user', createdAt: new Date().toISOString(),
                    content: 'Saved transcript', contextRefs: [] } } });
            await until(() => b.snapshot?.chats[0].messages[0]?.content === 'Saved transcript' &&
                a.snapshot?.chats[0].messages[0]?.content === 'Saved transcript');
            assert.equal(a.snapshot?.chats[0].messages[0].content, 'Saved transcript');
            await writer.release(attached.projectHandle, chatId, acquired.token);
        } finally { writer.dispose(); }
        assert.equal(a.mode, 'select-chat');
        assert.equal(b.mode, 'select-chat');
        assert.equal(await a.newChat('Ideas'), true);
        assert.equal(a.commandMode, 'ask', 'a new Chat must not inherit the earlier Allow mode');
        await a.select(undefined);
        await b.attach(pathToFileURL(second).href);
        assert.equal(b.commandMode, 'ask');
        assert.equal(b.mode, 'select-chat');
        assert.deepEqual(b.snapshot?.chats, []);
        assert.equal(await b.select(chatId), false);
        assert.equal(a.snapshot?.chats[0].id, chatId);
        await b.attach(undefined);
        assert.equal(b.snapshot, undefined);
    } finally {
        a.dispose(); b.dispose();
        await rm(first, { recursive: true, force: true });
        await rm(second, { recursive: true, force: true });
    }
});

test('late attach and read responses cannot replace a newer workspace or revision', async () => {
    const empty = (revision: number): ChatCollection => ({ schemaVersion: 1, revision, folders: [], chats: [] });
    let resolveAttach!: (value: { projectHandle: string; snapshot: ChatCollection }) => void;
    const reads: Array<(value: ChatCollection) => void> = [];
    let client: ChatClient | undefined;
    const connection = (delayed = false) => ({
        setClient(value: ChatClient | undefined) { client = value; }, dispose() {},
        attach: () => delayed ? new Promise<{ projectHandle: string; snapshot: ChatCollection }>(resolve => { resolveAttach = resolve; }) :
            Promise.resolve({ projectHandle: 'new', snapshot: empty(2) }),
        read: () => new Promise<ChatCollection>(resolve => { reads.push(resolve); }),
    }) as unknown as ChatConnection;
    const panel = new ChatPanelController(() => connection(true), () => {});
    const old = panel.attach('old');
    await until(() => typeof resolveAttach === 'function');
    await panel.attach(undefined);
    resolveAttach({ projectHandle: 'old', snapshot: empty(9) });
    await old;
    assert.equal(panel.snapshot, undefined);
    panel.dispose();

    const current = new ChatPanelController(() => connection(), () => {});
    await current.attach('new');
    const read = current.refresh();
    client?.notifyChatEvent({ projectHandle: 'new', kind: 'changed', revision: 3 });
    reads.shift()!(empty(1));
    await read;
    assert.equal(current.snapshot?.revision, 2);
    await current.attach(undefined);
    reads.shift()?.(empty(3));
    assert.equal(current.snapshot, undefined);
    current.dispose();
});

test('restoration resolves duplicate panels, permits different Chats, and releases on switch, back and dispose', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-chat-owners-'));
    const workspace = pathToFileURL(root).href;
    const repository = new ChatRepository(), owners = new ChatOpenOwners();
    const first = new ChatPanelController(() => connect(repository), () => {}, owners, 'first');
    const second = new ChatPanelController(() => connect(repository), () => {}, owners, 'second');
    const third = new ChatPanelController(() => connect(repository), () => {}, owners, 'third');
    try {
        await Promise.all([first.attach(workspace), second.attach(workspace), third.attach(workspace)]);
        assert.equal(await first.newChat(''), true);
        const one = first.chatId!;
        await first.select(undefined);
        assert.equal(await first.newChat(''), true);
        const two = first.chatId!;
        await Promise.all([second.refresh(), third.refresh()]);
        assert.equal(second.snapshot?.chats.length, 2);
        assert.equal(third.snapshot?.chats.length, 2);
        second.restore(workspace, 'chat', one);
        await until(() => second.chatId === one);
        third.restore(workspace, 'chat', one);
        await until(() => third.error.includes('already restored'));
        assert.equal(third.mode, 'select-chat');
        assert.equal(await third.select(two), false);
        assert.equal(await first.select(one), false);
        await first.select(undefined);
        assert.equal(await third.select(two), true);
        assert.equal(await second.select(two), false);
        assert.equal(second.mode, 'select-chat');
        assert.equal(await first.select(one), true);
        third.dispose();
        const replacement = new ChatPanelController(() => connect(repository), () => {}, owners, 'replacement');
        try {
            await replacement.attach(workspace);
            await untilAsync(() => replacement.select(two));
        } finally { replacement.dispose(); }
    } finally {
        first.dispose(); second.dispose(); third.dispose();
        await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
});

test('project switch waits for a late claim to release before disposing its connection', async () => {
    const chatId = randomUUID(), events: string[] = [];
    const snapshot = { schemaVersion: 1, revision: 0, folders: [], chats: [{ id: chatId }] } as ChatCollection;
    let resolveClaim!: (value: { acquired: true; token: string }) => void;
    const connection = (name: string) => ({
        setClient() {},
        dispose() { events.push(`${name}:dispose`); },
        attach: async () => ({ projectHandle: name, snapshot }),
        claim: () => new Promise<{ acquired: true; token: string }>(resolve => { resolveClaim = resolve; }),
        release: async () => { events.push(`${name}:release`); },
    }) as unknown as ChatConnection;
    let next = 0;
    const panel = new ChatPanelController(() => connection(++next === 1 ? 'old' : 'new'), () => {});
    try {
        await panel.attach('old');
        const selecting = panel.select(chatId);
        await until(() => typeof resolveClaim === 'function');
        const switching = panel.attach('new');
        resolveClaim({ acquired: true, token: 'old-token' });
        assert.equal(await selecting, false);
        await switching;
        assert.deepEqual(events.slice(0, 2), ['old:release', 'old:dispose']);
        assert.equal(panel.workspace, 'new');
        assert.equal(panel.mode, 'select-chat');
    } finally { panel.dispose(); }
});

test('saved panel selection waits for repository attach and never rewrites conversation state', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-chat-restore-'));
    const other = await mkdtemp(join(tmpdir(), 'dope-chat-other-'));
    const workspace = pathToFileURL(root).href, repository = new ChatRepository();
    const original = new ChatPanelController(() => connect(repository), () => {});
    const restored = new ChatPanelController(() => connect(repository), () => {});
    try {
        await original.attach(workspace);
        assert.equal(await original.newChat(''), true);
        const chatId = original.chatId!, revision = original.snapshot!.revision;
        await original.select(undefined);
        restored.restore(workspace, 'chat', chatId);
        await restored.attach(workspace);
        await until(() => restored.chatId === chatId);
        assert.equal(restored.mode, 'chat');
        assert.equal(restored.snapshot?.revision, revision);
        assert.equal((await repository.read(root)).revision, revision);
        await restored.select(undefined);
        assert.equal(await restored.select(chatId), true);
        assert.equal((await repository.read(root)).revision, revision);
        await restored.attach(pathToFileURL(other).href);
        assert.equal(restored.mode, 'select-chat');
        assert.equal(await original.select(chatId), true);
        await original.select(undefined);
        restored.restore('some-other-project', 'chat', chatId);
        assert.equal(restored.mode, 'select-chat');
    } finally {
        original.dispose(); restored.dispose();
        await rm(root, { recursive: true, force: true });
        await rm(other, { recursive: true, force: true });
    }
});

test('saved Chat restore reclaims an orphaned browser lease only after expiry', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-chat-orphan-'));
    const workspace = pathToFileURL(root).href, repository = new ChatRepository();
    const chatId = randomUUID();
    const original = connect(repository), restored = new ChatPanelController(() => connect(repository), () => {},
        new ChatOpenOwners(), 'restored-window');
    try {
        const state = await repository.mutate(root, 0, { type: 'create-chat', id: chatId, folderPath: '' });
        const attached = await original.attach(workspace);
        const old = await original.claim({ projectHandle: attached.projectHandle, chatId, ownerId: 'orphaned-window' });
        assert.equal(old.acquired, true);
        if (!old.acquired) throw new Error('Expected original lease');
        const leasePath = join(root, '.dope/chats/.leases', `${chatId}.json`);
        restored.restore(workspace, 'chat', chatId);
        await restored.attach(workspace);
        await until(() => restored.error.includes('orphaned-window'), 10_000);
        assert.equal(restored.mode, 'select-chat');
        assert.equal((await repository.claim(root, chatId, 'competitor')).acquired, false);
        const lease = JSON.parse(await readFile(leasePath, 'utf8'));
        await writeFile(leasePath, JSON.stringify({ ...lease, expiresAt: Date.now() + 250 }));
        restored.restore(workspace, 'chat', chatId);
        await until(() => restored.chatId === chatId, 10_000);
        assert.equal(restored.mode, 'chat');
        assert.equal(restored.snapshot?.revision, state.revision);
        await assert.rejects(repository.renew(root, chatId, old.token), /lost/);
        assert.equal((await repository.claim(root, chatId, 'competitor')).acquired, false);
    } finally {
        restored.dispose(); original.dispose();
        await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
});

test('saved Chat restore wakes on old transport close without a 60-second wait', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-chat-reload-'));
    const workspace = pathToFileURL(root).href, repository = new ChatRepository(), chatId = randomUUID();
    const old = connect(repository);
    const restored = new ChatPanelController(() => connect(repository), () => {},
        new ChatOpenOwners(), 'same-panel-id');
    try {
        await repository.mutate(root, 0, { type: 'create-chat', id: chatId, folderPath: '' });
        const { projectHandle } = await old.attach(workspace);
        const lease = await old.claim({ projectHandle, chatId, ownerId: 'same-panel-id' });
        assert.equal(lease.acquired, true);
        if (!lease.acquired) throw new Error('Expected original lease');
        restored.restore(workspace, 'chat', chatId);
        await restored.attach(workspace);
        await until(() => restored.error.includes('currently owned'));
        assert.equal(restored.mode, 'select-chat');
        old.dispose(); // Browser RPC release was lost; server connection close still runs.
        await until(() => restored.chatId === chatId);
        assert.equal(restored.mode, 'chat');
        assert.equal(restored.error, '');
        await assert.rejects(repository.renew(root, chatId, lease.token), /lost/);
    } finally {
        restored.dispose(); old.dispose();
        await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 });
    }
});

test('backend restart reclaims a dead owner while project switch cancels pending restore', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-chat-restart-'));
    const other = await mkdtemp(join(tmpdir(), 'dope-chat-switch-'));
    const workspace = pathToFileURL(root).href, repository = new ChatRepository();
    const chatId = randomUUID();
    const panel = new ChatPanelController(() => connect(new ChatRepository()), () => {},
        new ChatOpenOwners(), 'new-window');
    try {
        await repository.mutate(root, 0, { type: 'create-chat', id: chatId, folderPath: '' });
        const old = await repository.claim(root, chatId, 'old-window');
        assert.equal(old.acquired, true);
        if (!old.acquired) throw new Error('Expected original lease');
        const leasePath = join(root, '.dope/chats/.leases', `${chatId}.json`);
        const lease = JSON.parse(await readFile(leasePath, 'utf8'));
        await writeFile(leasePath, JSON.stringify({ ...lease, pid: 99999999 }));
        panel.restore(workspace, 'chat', chatId);
        await panel.attach(workspace);
        await until(() => panel.chatId === chatId);
        assert.equal(panel.chatId, chatId);
        assert.equal((await repository.claim(root, chatId, 'competitor')).acquired, false);
        await assert.rejects(repository.renew(root, chatId, old.token), /lost/);

        await panel.select(undefined);
        const orphan = await repository.claim(root, chatId, 'orphaned-again');
        assert.equal(orphan.acquired, true);
        const pending = new ChatPanelController(() => connect(repository), () => {},
            new ChatOpenOwners(), 'pending-window');
        try {
            const current = JSON.parse(await readFile(leasePath, 'utf8'));
            await writeFile(leasePath, JSON.stringify({ ...current, expiresAt: Date.now() + 200 }));
            pending.restore(workspace, 'chat', chatId);
            await pending.attach(workspace);
            await until(() => pending.error.includes('orphaned-again'));
            await pending.attach(pathToFileURL(other).href);
            await new Promise(resolve => setTimeout(resolve, 250));
            assert.equal(pending.chatId, undefined);
            assert.equal(pending.workspace, pathToFileURL(other).href);
            const available = await repository.claim(root, chatId, 'new-owner');
            assert.equal(available.acquired, true);
            if (available.acquired) await repository.release(root, chatId, available.token);
        } finally { pending.dispose(); }
    } finally {
        panel.dispose();
        await rm(root, { recursive: true, force: true });
        await rm(other, { recursive: true, force: true });
    }
});

test('dispose during a late claim releases the token and ignores the late selection', async () => {
    const chatId = randomUUID(), events: string[] = [];
    let resolveClaim!: (value: { acquired: true; token: string }) => void;
    const connection = () => ({
        setClient() {}, dispose() { events.push('dispose'); },
        attach: async () => ({ projectHandle: 'project', snapshot: {
            schemaVersion: 1, revision: 0, folders: [], chats: [{ id: chatId }]
        } as ChatCollection }),
        claim: () => new Promise<{ acquired: true; token: string }>(resolve => { resolveClaim = resolve; }),
        release: async () => { events.push('release'); },
    }) as unknown as ChatConnection;
    const panel = new ChatPanelController(connection, () => {});
    await panel.attach('project');
    const selecting = panel.select(chatId);
    await until(() => typeof resolveClaim === 'function');
    panel.dispose();
    resolveClaim({ acquired: true, token: 'late-token' });
    assert.equal(await selecting, false);
    await until(() => events.includes('dispose'));
    assert.deepEqual(events, ['release', 'dispose']);
    assert.equal(panel.chatId, undefined);
});

test('selector and transcript retain keyboard and dark theme surfaces', async () => {
    const css = await readFile(new URL('../../packages/theia-extension/src/browser/dope.css', import.meta.url), 'utf8');
    const source = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    const frontendModule = await readFile(new URL('../../packages/theia-extension/src/browser/frontend-module.ts', import.meta.url), 'utf8');
    assert.match(css, /\.dope-chat-panel button:focus-visible/);
    assert.match(css, /var\(--theia-editor-background\)/);
    assert.match(source, /document\.createElement\('button'\)/);
    assert.match(source, /document\.createElement\('summary'\)/);
    assert.match(frontendModule, /Back to Chats/);
    assert.match(source, /message\.content/);
    assert.match(source, /dope-chat-settings/);
});

test('Chat settings expose one persisted context mode without legacy numeric inputs', async () => {
    const source = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    const settings = source.slice(source.indexOf('private renderSettings('), source.indexOf('private renderSkillsDrawer('));
    assert.match(settings, /field\(advanced, 'Context limits', contextMode\)/);
    assert.match(settings, /new Option\('Managed', 'managed'\), new Option\('Unmanaged', 'unmanaged'\)/);
    assert.match(settings, /contextMode\.value = draft\.contextMode \?\? 'managed'/);
    assert.match(settings, /draft\.contextMode = contextMode\.value/);
    assert.match(settings, /describeContextMode\(\)/);
    assert.doesNotMatch(settings, /Input token budget|Output token reserve|type = 'number'/);
});

test('pending planning disclosure stays separate from review and failure feedback', async () => {
    const source = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    assert.match(source, /private roadmapProposalReviewCard\(proposal: ChatPlanningProposal\)/);
    assert.match(source, /isDraftPlanningAction\(proposal\.action\.type\)/);
    assert.match(source, /'Accept into draft' : 'Apply proposal'/);
    assert.match(source, /this\.button\('Reject proposal'/);
    assert.match(source, /state\.decidePlanningProposal\(true\)/);
    assert.match(source, /state\.decidePlanningProposal\(false\)/);
    assert.match(source, /diffText\.textContent = proposal\.summary/);
    assert.match(source, /diff\.append\(diffLabel, diffText\)/);
    assert.match(source, /if \(state\.planningProposalError\) \{/);
    assert.match(source, /note\.textContent = state\.planningProposalError/);
    assert.match(source, /if \(activity\.alert\) item\.classList\.add\('dope-chat-message-alert'\)/);
    assert.match(source, /copy\.setAttribute\('aria-live', 'polite'\)/);
});

test('planning outcome normalizes whitespace without claiming a truncated objective', () => {
    const message = { content: '{"type":"roadmap-intent","intent":"set-objective","value":"Clearer   objective"}',
        planningActivity: { schemaVersion: 1, kind: 'roadmap-intent', status: 'pending',
            proposalId: 'preview', refs: [] } } as unknown as import('../../packages/chat/lib/index.js').ChatAssistantMessage;
    assert.match(planningOutcome(message)!.summary, /“Clearer objective”/);
    assert.doesNotMatch(planningOutcome(message)!.summary, /objective…/);
    assert.match(planningOutcome(message)!.summary, /awaiting approval; no write yet/);
});

test('scroll follow respects manual upward scrolling and jump to latest', () => {
    const follow = new ChatScrollFollow();
    follow.select('first');
    assert.equal(follow.restore(0, 600, 200), 600);
    follow.scrolled(100, 600, 200);
    assert.equal(follow.following, false);
    assert.equal(follow.restore(100, 900, 200), 100);
    assert.equal(follow.latestBelow, true);
    follow.jump();
    assert.equal(follow.restore(100, 900, 200), 900);
    assert.equal(follow.latestBelow, false);
    follow.scrolled(690, 900, 200);
    assert.equal(follow.following, true);
    follow.select('second');
    assert.equal(follow.following, true);
});

test('side Chat launchers use stable separate identities and normal Select Chat release', async () => {
    assert.equal(chatPanelWidgetId(chatLauncherOptions.left), chatLauncherIds.left);
    assert.equal(chatPanelWidgetId(chatLauncherOptions.right), chatLauncherIds.right);
    assert.notEqual(chatLauncherIds.left, chatLauncherIds.right);
    const source = await readFile(new URL('../../packages/theia-extension/src/browser/frontend-module.ts', import.meta.url), 'utf8');
    const widget = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    assert.match(source, /bindViewContribution\(bind, LeftChatLauncher\)/);
    assert.match(source, /bindViewContribution\(bind, RightChatLauncher\)/);
    assert.match(source, /id: chatLauncherIds\[side\], createWidget: \(\) => createChatWidget\(context, chatLauncherOptions\[side\]\)/);
    assert.match(source, /name === 'left'.*LeftChatLauncher/s);
    assert.match(source, /name === 'right'.*RightChatLauncher/s);
    assert.match(source, /openChatPanel\(name/);
    assert.match(source, /tabBar\.tabActivateRequested\.connect\(activated\)/);
    assert.match(source, /if \(title\.owner === widget && widget\.panel\.mode === 'chat'\) void widget\.selectChatLauncher\(\)/);
    assert.match(source, /await widget\.selectChatLauncher\(\)/);
    assert.match(widget, /codicon\('comment-discussion'\)/);
});

test('transcript drag threshold and fast latest animation respect reduced motion', () => {
    const drag = new ChatTranscriptDrag();
    drag.start(200, 150);
    assert.equal(drag.move(197), undefined);
    assert.equal(drag.dragging, false);
    assert.equal(drag.move(180), 170);
    assert.equal(drag.move(160), 190);
    assert.equal(drag.end(), true);
    assert.equal(drag.dragging, false);
    const scroll = { scrollTop: 100, scrollHeight: 700, clientHeight: 200 } as HTMLElement;
    const frames: FrameRequestCallback[] = [];
    const schedule = (frame: FrameRequestCallback) => { frames.push(frame); return frames.length; };
    animateChatToLatest(scroll, false, schedule);
    frames.shift()!(0);
    assert.equal(scroll.scrollTop, 100);
    scroll.scrollHeight = 900;
    frames.shift()!(100);
    assert.ok(scroll.scrollTop > 100 && scroll.scrollTop < 700);
    frames.shift()!(200);
    assert.equal(scroll.scrollTop, 700);
    scroll.scrollTop = 0;
    animateChatToLatest(scroll, true, schedule);
    assert.equal(scroll.scrollTop, 700);
});

test('transcript drag leaves selectable text alone and Space permits deliberate panning', () => {
    const target = (tag: string) => ({ closest: (selector: string) =>
        selector.split(',').map(part => part.trim()).includes(tag) ? {} : null }) as unknown as Element;
    for (const tag of ['.dope-chat-message-content', 'a', 'pre', 'code', 'summary']) {
        assert.equal(canDragChatTranscript(target(tag)), false, tag);
        assert.equal(canDragChatTranscript(target(tag), true), true, `Space + ${tag}`);
    }
    assert.equal(canDragChatTranscript(target('div')), true);
    for (const tag of ['button', '[role="button"]', 'input', 'textarea', 'select', '[contenteditable]'])
        assert.equal(canDragChatTranscript(target(tag), true), false, tag);
});

test('response and transcript copy use chronological conversational projections without debug payloads', () => {
    const user = { role: 'user', content: 'Show a debug trace in my answer, please.' } as const;
    const regular = { role: 'assistant', content: '# Result\n\n- **First**\n- [Link](https://example.com)\n\n```ts\nconst x = 1;\n```' } as const;
    const planned = { role: 'assistant', content: '{"type":"no-action","message":"No change needed."}',
        execution: { status: 'complete' }, planningActivity: { schemaVersion: 1, kind: 'no-action',
            status: 'no-action', refs: [] } } as unknown as import('../../packages/chat/lib/index.js').ChatAssistantMessage;
    const failed = { role: 'assistant', content: 'INTERNAL_DIAGNOSTIC_PAYLOAD',
        execution: { status: 'failed' }, planningActivity: { schemaVersion: 1, kind: 'error',
            status: 'failed', refs: [] } } as unknown as import('../../packages/chat/lib/index.js').ChatAssistantMessage;
    assert.equal(chatResponseCopyText(regular as import('../../packages/chat/lib/index.js').ChatAssistantMessage), regular.content);
    assert.match(chatResponseCopyText(planned), /No change needed/);
    assert.equal(chatResponseCopyText(failed), '');
    const transcript = chatTranscriptCopyText({ messages: [user, regular, planned, failed] as
        import('../../packages/chat/lib/index.js').ChatMessage[] });
    assert.ok(transcript.indexOf('You:') < transcript.indexOf('Assistant:'));
    assert.match(transcript, /Show a debug trace/);
    assert.match(transcript, /```ts\nconst x = 1;\n```/);
    assert.match(transcript, /No change needed/);
    assert.doesNotMatch(transcript, /failed before an approved change/);
    assert.doesNotMatch(transcript, /INTERNAL_DIAGNOSTIC_PAYLOAD|"type":"no-action"/);
    assert.match(chatTranscriptCopyText({ messages: [user, regular] as
        import('../../packages/chat/lib/index.js').ChatMessage[] },
    { messageId: 'streaming-id', content: 'Streaming **answer**' }, { content: 'Pending user turn' }),
    /You:\nPending user turn$/);
});

test('diagnostic copy is scoped, chronological, persistent and separate from clean copy', () => {
    const chatId = randomUUID();
    const cancelledId = randomUUID(); const cancelledRun = randomUUID();
    const doneId = randomUUID(); const doneRun = randomUUID();
    const cancelledActivity = new ChatActivityRecorder(chatId, cancelledId, cancelledRun);
    for (let index = 0; index < 12; index++) cancelledActivity.add('provisional', `Repeated paragraph ${index}.\n`);
    cancelledActivity.add('tool', 'read: completed');
    const completedActivity = new ChatActivityRecorder(chatId, doneId, doneRun);
    completedActivity.add('thinking', 'Captured reasoning, exactly.');
    completedActivity.add('tool', 'investigate_command: denied');
    const cancelled = { role: 'assistant', id: cancelledId, content: '',
        execution: { id: cancelledRun, status: 'cancelled' }, activity: cancelledActivity.snapshot() } as
        import('../../packages/chat/lib/index.js').ChatAssistantMessage;
    const done = { role: 'assistant', id: doneId, content: 'Committed answer.',
        execution: { id: doneRun, status: 'complete' }, activity: completedActivity.snapshot() } as
        import('../../packages/chat/lib/index.js').ChatAssistantMessage;
    const chat = { id: chatId, messages: [{ role: 'user', content: 'First question.' }, cancelled,
        { role: 'user', content: 'Second question.' }, done] } as import('../../packages/chat/lib/index.js').Chat;
    const clean = chatTranscriptCopyText(chat);
    assert.doesNotMatch(clean, /Repeated paragraph|Captured reasoning|No final response/);
    assert.equal(chatResponseCopyText(cancelled), '');
    assert.equal(chatResponseCopyText(done), 'Committed answer.');
    const diagnostic = chatDiagnosticCopyText(chat, { transcript: true })!;
    assert.ok(diagnostic.indexOf('First question.') < diagnostic.indexOf('Repeated paragraph 0.'));
    assert.ok(diagnostic.indexOf('Repeated paragraph 11.') < diagnostic.indexOf('Second question.'));
    assert.match(diagnostic, /No final response/);
    assert.match(diagnostic, /Captured reasoning, exactly\./);
    assert.match(diagnostic, /read · completed/);
    assert.match(diagnostic, /Final response:\nCommitted answer\./);
    assert.doesNotMatch(chatDiagnosticCopyText(chat, { messageId: doneId })!, /Repeated paragraph/);
    assert.equal(chatDiagnosticCopyText({ ...chat, id: randomUUID() }, { messageId: cancelledId }), undefined);
    assert.equal(chatDiagnosticCopyText({ ...chat, messages: [{ ...done, activity: undefined }] },
        { messageId: doneId }), undefined);
    assert.equal(chatDiagnosticCopyText({ ...chat, messages: [{ ...done, activity: undefined }] },
        { messageId: doneId }, { chatId: randomUUID(), messageId: doneId, executionId: doneRun,
            events: completedActivity.snapshot().events }), undefined);
    const reopened = structuredClone(chat);
    assert.equal(chatDiagnosticCopyText(reopened, { transcript: true }), diagnostic);
});

test('diagnostic copy exports all captured long activity, metadata, and no secrets', () => {
    const chatId = randomUUID(); const messageId = randomUUID(); const executionId = randomUUID();
    const recorder = new ChatActivityRecorder(chatId, messageId, executionId);
    recorder.add('thinking', 'api_key=veryprivate');
    recorder.add('tool', 'investigate_command: completed');
    recorder.add('provisional', 'A'.repeat(140_000));
    const message = { role: 'assistant', id: messageId, content: '',
        execution: { id: executionId, status: 'failed' }, activity: recorder.snapshot() } as
        import('../../packages/chat/lib/index.js').ChatAssistantMessage;
    const exported = chatDiagnosticCopyText({ id: chatId, messages: [message] } as
        import('../../packages/chat/lib/index.js').Chat, { messageId })!;
    assert.match(exported, /\[redacted\]/);
    assert.doesNotMatch(exported, /Activity truncated|storage limit reached/);
    assert.ok(exported.includes('A'.repeat(140_000)));
    assert.match(exported, /investigate_command · completed/);
    assert.match(exported, /No final response/);
    assert.doesNotMatch(exported, /veryprivate|approval token|raw tool output/);
});

test('copy with reasoning places one tool call between the exact reasoning passages', () => {
    const chatId = randomUUID(); const messageId = randomUUID(); const executionId = randomUUID();
    const recorder = new ChatActivityRecorder(chatId, messageId, executionId);
    recorder.add('thinking', 'Before **the call**\n\n');
    recorder.add('tool', 'read: running · src/counter.js');
    recorder.add('tool', 'read: completed · src/counter.js');
    recorder.add('thinking', 'After the call\nNext line');
    const message = { role: 'assistant', id: messageId, content: 'Final answer.',
        execution: { id: executionId, status: 'complete' }, activity: recorder.snapshot() } as
        import('../../packages/chat/lib/index.js').ChatAssistantMessage;
    const chat = { id: chatId, messages: [message] } as import('../../packages/chat/lib/index.js').Chat;
    const copied = chatDiagnosticCopyText(chat, { messageId })!;
    assert.match(copied, /\[Reasoning\]\nBefore \*\*the call\*\*\n\nread · src\/counter\.js · completed\nAfter the call\nNext line/);
    assert.equal(copied.match(/\[Reasoning\]/g)?.length, 1);
    assert.equal(copied.match(/read · src\/counter\.js/g)?.length, 1);
    assert.equal(chatResponseCopyText(message), 'Final answer.');
    const toolOnly = { ...message, activity: { ...message.activity!, events: recorder.snapshot().events.filter(event =>
        event.kind === 'tool') } };
    assert.match(chatDiagnosticCopyText({ id: chatId, messages: [toolOnly] } as
        import('../../packages/chat/lib/index.js').Chat, { messageId })!, /read · src\/counter\.js · completed/);
});

test('diagnostic copy does not repeat committed final answer as provisional activity', () => {
    const chatId = randomUUID(); const messageId = randomUUID(); const executionId = randomUUID();
    const recorder = new ChatActivityRecorder(chatId, messageId, executionId);
    recorder.add('thinking', 'I will calculate this.\n');
    recorder.add('provisional', 'The answer is **15**.');
    const message = { role: 'assistant', id: messageId, content: 'The answer is **15**.',
        execution: { id: executionId, status: 'complete' }, activity: recorder.snapshot() } as
        import('../../packages/chat/lib/index.js').ChatAssistantMessage;
    const chat = { id: chatId, messages: [message] } as import('../../packages/chat/lib/index.js').Chat;
    const copy = chatDiagnosticCopyText(chat, { messageId })!;
    assert.equal(copy.match(/The answer is \*\*15\*\*\./g)?.length, 1);
    assert.match(copy, /\[Reasoning\]\nI will calculate this\./);
    assert.doesNotMatch(copy, /\[Provisional output\]/);
    assert.equal(chatResponseCopyText(message), message.content);
});

test('older saved file calls use their matching safe tool reference for display and copy', () => {
    const chatId = randomUUID(); const messageId = randomUUID(); const executionId = randomUUID();
    const recorder = new ChatActivityRecorder(chatId, messageId, executionId);
    recorder.add('thinking', 'I will inspect the file.\n\n');
    recorder.add('tool', 'read: running');
    recorder.add('tool', 'read: completed');
    recorder.add('thinking', 'The file confirms it.');
    const message = { role: 'assistant', id: messageId, content: 'Done.',
        execution: { id: executionId, status: 'complete', toolEvents: [
            { name: 'read', status: 'completed', truncated: false }], sourceRefs: [
            { kind: 'file', id: 'src/counter.js', origin: 'tool' }] },
        activity: recorder.snapshot() } as import('../../packages/chat/lib/index.js').ChatAssistantMessage;
    assert.deepEqual(chatActivityPresentation(message)?.parts[1],
        { kind: 'tool', name: 'read', status: 'completed', path: 'src/counter.js' });
    assert.match(chatDiagnosticCopyText({ id: chatId, messages: [message] } as
        import('../../packages/chat/lib/index.js').Chat, { messageId })!,
    /read · src\/counter\.js · completed/);
    const unpaired = { ...message, execution: { ...message.execution, sourceRefs: [] } };
    assert.doesNotMatch(chatDiagnosticCopyText({ id: chatId, messages: [unpaired] } as
        import('../../packages/chat/lib/index.js').Chat, { messageId })!, /src\/counter\.js/);
});

test('all Dope Chat copy controls use the shared accessible context menu', async () => {
    const widget = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    const frontend = await readFile(new URL('../../packages/theia-extension/src/browser/frontend-module.ts', import.meta.url), 'utf8');
    const menu = await readFile(new URL('../../packages/theia-extension/src/browser/chat-copy-context-menu.ts', import.meta.url), 'utf8');
    assert.match(widget, /this\.bindDiagnosticCopy\(copy, message\)/);
    assert.match(widget, /this\.copyMenu\.open\(anchor/);
    assert.match(frontend, /dope\.chat\.copyTranscript[\s\S]*openTranscriptCopyMenu\(button\)/);
    for (const key of ['contextmenu', 'ContextMenu', 'F10', 'ArrowDown', 'ArrowUp', 'Escape'])
        assert.ok(menu.includes(key), key);
    assert.match(menu, /No captured reasoning or provisional activity/);
    assert.match(menu, /this\.anchor\.focus\(\)/);
});

test('saved Roadmap tool calls stay in Chat activity and transcript copy', () => {
    const chatId = randomUUID(), messageId = randomUUID(), executionId = randomUUID();
    const recorder = new ChatActivityRecorder(chatId, messageId, executionId);
    recorder.add('tool', 'roadmap_read: running');
    recorder.add('tool', 'roadmap_read: completed');
    recorder.add('tool', 'roadmap_stage: running');
    recorder.add('tool', 'roadmap_stage: failed');
    const message = { role: 'assistant', id: messageId, content: 'The stage was rejected.',
        execution: { id: executionId, status: 'complete', toolEvents: [
            { name: 'roadmap_read', status: 'completed', truncated: false },
            { name: 'roadmap_stage', status: 'failed', truncated: false }] },
        activity: recorder.snapshot() } as import('../../packages/chat/lib/index.js').ChatAssistantMessage;
    assert.deepEqual(chatActivityPresentation(message)?.parts, [
        { kind: 'tool', name: 'roadmap_read', status: 'completed' },
        { kind: 'tool', name: 'roadmap_stage', status: 'failed' }]);
    assert.match(chatTranscriptCopyText({ messages: [message] }),
        /Tool calls:\n1\. roadmap_read · completed\n2\. roadmap_stage · failed/);
});

test('touch drag follows vertical movement and leaves horizontal gestures to the browser', () => {
    const drag = new ChatTranscriptDrag();
    drag.start(200, 150, 100);
    assert.equal(drag.move(197, 103, true), undefined);
    assert.equal(drag.move(194, 120, true), undefined);
    assert.equal(drag.dragging, false);
    assert.equal(drag.move(170, 104, true), 180);
    assert.equal(drag.move(150, 106, true), 200);
    assert.equal(drag.end(), true);
});

test('transcript wiring preserves manual reading and uses one centered latest action', async () => {
    const widget = await readFile(new URL('../../packages/theia-extension/src/browser/chat-panel-widget.ts', import.meta.url), 'utf8');
    const css = await readFile(new URL('../../packages/theia-extension/src/browser/dope.css', import.meta.url), 'utf8');
    assert.match(widget, /scroll\.onpointerdown/);
    assert.match(widget, /document\.addEventListener\('pointermove', this\.moveTranscriptDrag\)/);
    assert.match(widget, /document\.addEventListener\('pointerup', this\.endTranscriptPointer\)/);
    assert.match(widget, /document\.addEventListener\('pointercancel', this\.endTranscriptPointer\)/);
    assert.match(widget, /scroll\.setPointerCapture/);
    assert.match(widget, /this\.transcriptDrag\.dragging/);
    assert.match(widget, /window\.getSelection\(\)\?\.removeAllRanges\(\)/);
    assert.match(widget, /this\.scrollFollow\.scrolled\(scroll\.scrollTop/);
    assert.match(widget, /this\.scrollFollow\.jump\(\)/);
    assert.match(widget, /this\.scrollToLatest\(\)/);
    assert.match(widget, /aria-label', 'Scroll to latest'/);
    assert.match(widget, /codicon\('chevron-down'\)/);
    assert.match(css, /\.dope-chat-panel \.dope-chat-latest \{[^}]*left: 50%;[^}]*border-radius: 50%/);
    assert.match(widget, /event\.pointerType === 'touch' \|\| event\.button !== 0/);
    assert.match(css, /\.dope-chat-scroll \{[^}]*touch-action: pan-y pinch-zoom/);
    assert.match(css, /\.dope-chat-scroll-dragging, \.dope-chat-scroll-dragging \*, \.dope-chat-scroll-panning/);
});

test('each ChatPanel opens its own RPC channel on the backend Chat route', async () => {
    const frontend = await readFile(new URL('../../packages/theia-extension/src/browser/frontend-module.ts', import.meta.url), 'utf8');
    const backend = await readFile(new URL('../../packages/theia-extension/src/node/backend-module.ts', import.meta.url), 'utf8');
    assert.match(frontend, /chatServicePath\}\/\$\{options\.instanceId\}/);
    assert.match(backend, /chatServicePath\}\/\:panelId/);
});

test('Roadmap element chips add one protected prefix and preserve manual commands', () => {
    const selection = (id: string) => ({ kind: 'roadmap' as const, elementKind: 'gate' as const,
        id, projectId: 'project-1', ownerRevision: 4 });
    const panel = new ChatPanelController(() => { throw new Error('unused'); }, () => {});
    panel.setDraft('Change the selected Gate purpose');
    panel.addRoadmapElements([selection('gate-one'), selection('gate-two')]);
    assert.equal(panel.draft, '/roadmap Change the selected Gate purpose');
    assert.equal(panel.context.length, 2);
    panel.removeContext(0);
    assert.match(panel.draft, /^\/roadmap /);
    panel.removeContext(0);
    assert.equal(panel.draft, 'Change the selected Gate purpose');

    panel.setDraft('/roadmap Explain this');
    panel.addRoadmapElements([selection('gate-one')]);
    assert.equal(panel.draft, '/roadmap Explain this');
    panel.removeContext(0);
    assert.equal(panel.draft, '/roadmap Explain this');

    panel.setDraft('/explain Conflicting command');
    assert.throws(() => panel.addRoadmapElements([selection('gate-one')]), /conflicting slash command/);
    assert.equal(panel.context.length, 0);
    panel.dispose();
});

test('new draft selection replaces stale chips from an earlier draft revision', () => {
    const panel = new ChatPanelController(() => { throw new Error('unused'); }, () => {});
    const selection = (id: string, draftRevision: number) => ({ kind: 'roadmap' as const,
        elementKind: 'phase' as const, id, projectId: 'project-1', ownerRevision: 0,
        draftHandle: 'draft-one', draftRevision });
    panel.addRoadmapElements([selection('phase-one', 1)]);
    panel.addRoadmapElements([selection('phase-one', 2)]);
    assert.equal(panel.context.length, 1);
    assert.equal(panel.context[0].draftRevision, 2);
    assert.throws(() => panel.addRoadmapElements([
        selection('phase-one', 2), selection('phase-two', 3)]), /Mixed Roadmap selection sources/);
    assert.equal(panel.context.length, 1);
    panel.dispose();
});
