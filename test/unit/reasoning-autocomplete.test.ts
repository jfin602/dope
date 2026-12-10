import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import test from 'node:test';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection, workToolRegistration, WORK_TOOL_CATALOG_REVISION,
    WORK_PI_VERSION } from '../../packages/agent-core/lib/work-tool-selection.js';
import { ExecutionWorkspace } from '../../packages/agent-core/lib/node/execution-workspace.js';
import { DirectWorkJournal } from '../../packages/agent-core/lib/node/direct-work-journal.js';
import { PiWorkExecutionAdapter } from '../../packages/theia-extension/lib/node/pi-work-execution.js';
import { PiModelBridge } from '../../packages/theia-extension/lib/node/pi-model-bridge.js';

const exec = promisify(execFile);
const reasoning = { connectionId: 'local', modelId: 'reasoning-model' };
const autocomplete = { connectionId: 'local', modelId: 'autocomplete-model' };

async function fixture() {
    const project = await mkdtemp(join(tmpdir(), 'dope-autocomplete-'));
    await writeFile(join(project, 'source.ts'), 'export function answer() {\n  return 0;\n}\n');
    await exec('git', ['init', '-q', project]);
    await exec('git', ['add', 'source.ts'], { cwd: project });
    await exec('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
        'commit', '-qm', 'basis'], { cwd: project });
    const workspace = await ExecutionWorkspace.create(project);
    return { project, workspace, async close() { await workspace.dispose(); await rm(project, { recursive: true, force: true }); } };
}

async function runCall(options: { strategy?: 'standard' | 'reasoning-autocomplete'; selected?: string[];
    call?: { path: string; startLine: number; endLine: number; intent: string };
    complete?: (prompt: string, signal: AbortSignal) => Promise<string>;
    afterSuggestion?: (workspace: ExecutionWorkspace) => Promise<void>; ready?: boolean;
    beforeSuggestion?: 'edit' | 'write'; newFileWrite?: boolean; secondMutation?: boolean;
    afterNewFileSuggestion?: (workspace: ExecutionWorkspace) => Promise<void>;
    mode?: 'direct' | 'isolated' }) {
    const f = await fixture();
    const strategy = options.strategy ?? 'reasoning-autocomplete';
    const mode = options.mode ?? 'isolated';
    const selected = options.selected ?? ['read', 'edit', 'ask_quill_for_code'];
    const grant = createDefaultExecutionGrant({ id: 'grant', revision: 0, taskId: 'task',
        acceptedAt: new Date().toISOString(), toolSelection: makeWorkToolSelection({
            projectUri: `file://${f.project}`, taskId: 'task', grantRevision: 0,
            ...reasoning, grantId: 'grant', executionMode: mode, executionStrategy: strategy,
            ...(strategy === 'reasoning-autocomplete' ? { autocompleteModel: autocomplete } : {})
        }, selected as Parameters<typeof makeWorkToolSelection>[1]) });
    const head = mode === 'direct' ? (await exec('git', ['rev-parse', 'HEAD'], { cwd: f.project })).stdout.trim() : undefined;
    const journal = head ? await DirectWorkJournal.create(f.project, head, 'task', 'run', grant) : undefined;
    if (journal) f.workspace.bindDirectBasis(journal);
    const results: any[] = []; const events: any[] = []; const prompts: string[] = [];
    const host: any = { bindInference() {}, async start() {}, async runWork(_prompt: string, tool: (call: any) => Promise<any>) {
        let id = 0;
        const invoke = (name: 'ask_quill_for_code' | 'edit' | 'write', args: unknown) => tool({
            id: ++id, name, arguments: args, contract: { revision: WORK_TOOL_CATALOG_REVISION,
                piVersion: WORK_PI_VERSION, schemaHash: workToolRegistration(name)!.schemaHash } });
        const edit = () => invoke('edit', { path: 'source.ts',
            edits: [{ oldText: 'return 0;', newText: 'return 42;' }] });
        const write = () => invoke('write', { path: options.newFileWrite ? 'created.ts' : 'source.ts',
            content: 'export const created = 42;\n' });
        if (options.beforeSuggestion) results.push(await (options.beforeSuggestion === 'edit' ? edit() : write()));
        const result = await invoke('ask_quill_for_code', options.call ?? { path: 'source.ts',
            startLine: 1, endLine: 3, intent: 'Complete answer' });
        results.push(result);
        if (options.afterSuggestion && result.status === 'completed') {
            await options.afterSuggestion(f.workspace);
            results.push(await edit());
            if (options.secondMutation) results.push(await edit());
        }
        if (options.newFileWrite && result.status === 'completed') {
            await options.afterNewFileSuggestion?.(f.workspace);
            results.push(await write());
        }
        return { modelId: reasoning.modelId, text: 'Reviewed candidate.', terminal: true };
    }, dispose() {} };
    const bridge: any = {
        async bind(_selection: unknown, _host: unknown, _cwd: string, settings: { workToolNames: string[] }) {
            assert.equal(settings.workToolNames.includes('ask_quill_for_code'), selected.includes('ask_quill_for_code'));
            return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
        },
        async assertWorkSelection() {},
        async assertAutocompleteReady() { if (options.ready === false) throw new Error('model unavailable');
            return { endpoint: 'http://127.0.0.1:9/v1',
            registryRevision: 1, loadedContextTokens: 4096 }; },
        async completeAutocomplete(_model: unknown, prompt: string, signal: AbortSignal) {
            prompts.push(prompt);
            return options.complete ? options.complete(prompt, signal) : 'return 42;';
        }
    };
    const adapter = new PiWorkExecutionAdapter(bridge, { create: () => host, release() {} } as any,
        () => f.workspace, () => [], undefined, journal ? () => ({ journal, unsaved: async () => false,
            refresh: async () => true }) : undefined);
    const request: any = { projectRoot: f.project, executionRoot: f.workspace.root, grant,
        taskId: 'task', connectionId: reasoning.connectionId, registrationId: reasoning.connectionId,
        modelId: reasoning.modelId, executionMode: mode, executionStrategy: strategy, runId: 'run',
        ...(strategy === 'reasoning-autocomplete' ? { autocompleteModel: autocomplete } : {}),
        acceptedTask: { objective: 'Implement answer', instructions: 'Use the current source.' },
        prompt: 'Implement answer', onEvent: (event: unknown) => events.push(event) };
    return { f, adapter, request, results, events, prompts };
}

test('successful suggestion is read-only, source-bound, and attributed to both models', async () => {
    const x = await runCall({});
    try {
        const handle = await x.adapter.start(x.request); await handle.result;
        assert.equal(x.results[0].status, 'completed');
        const suggestion = JSON.parse(x.results[0].output);
        assert.equal(suggestion.status, 'candidate-only');
        assert.deepEqual(suggestion.reasoningModel, reasoning);
        assert.deepEqual(suggestion.autocompleteModel, autocomplete);
        assert.match(suggestion.sourceHash, /^[a-f0-9]{64}$/u);
        assert.match(x.prompts[0], /DOPE ACCEPTED WORK TASK.*CURRENT AUTHORIZED SOURCE/su);
        assert.equal(await readFile(join(x.f.workspace.root, 'source.ts'), 'utf8'),
            'export function answer() {\n  return 0;\n}\n');
        assert.equal(x.events.some(event => event.kind === 'work-observation' &&
            event.toolName === 'ask_quill_for_code' && event.phase === 'completed' &&
            event.effectExecuted === false), true);
    } finally { await x.f.close(); }
});

test('Reasoning + Autocomplete requires a fresh Quill candidate before every edit', async () => {
    const x = await runCall({ beforeSuggestion: 'edit', afterSuggestion: async () => {}, secondMutation: true });
    try {
        const handle = await x.adapter.start(x.request); await handle.result;
        assert.match(x.results[0].output, /^QUILL_REQUIRED:/u);
        assert.equal(x.results[1].status, 'completed');
        assert.equal(x.results[2].status, 'completed');
        assert.match(x.results[3].output, /^QUILL_REQUIRED:/u);
        assert.match(await readFile(join(x.f.workspace.root, 'source.ts'), 'utf8'), /return 42;/u);
    } finally { await x.f.close(); }
});

test('Direct Work cannot change canonical source before Quill', async () => {
    const x = await runCall({ mode: 'direct', beforeSuggestion: 'edit', afterSuggestion: async () => {} });
    try {
        const handle = await x.adapter.start(x.request); await handle.result;
        assert.match(x.results[0].output, /^QUILL_REQUIRED:/u);
        assert.equal(x.results[2].status, 'completed');
        assert.match(await readFile(join(x.f.project, 'source.ts'), 'utf8'), /return 42;/u);
    } finally { await x.f.close(); }
});

test('new-file write requires Quill candidate bound to the absent target', async () => {
    const x = await runCall({ selected: ['read', 'write', 'ask_quill_for_code'],
        beforeSuggestion: 'write', newFileWrite: true,
        call: { path: 'created.ts', startLine: 1, endLine: 1, intent: 'Create exported answer' } });
    try {
        const handle = await x.adapter.start(x.request); await handle.result;
        assert.match(x.results[0].output, /^QUILL_REQUIRED:/u);
        assert.equal(x.results[1].status, 'completed');
        assert.match(x.prompts[0], /created\.ts new file, absent/u);
        assert.equal(x.results[2].status, 'completed');
        assert.equal(await readFile(join(x.f.workspace.root, 'created.ts'), 'utf8'),
            'export const created = 42;\n');
    } finally { await x.f.close(); }
});

test('new-file candidate is stale if the target appears before write', async () => {
    const x = await runCall({ selected: ['read', 'write', 'ask_quill_for_code'], newFileWrite: true,
        call: { path: 'created.ts', startLine: 1, endLine: 1, intent: 'Create exported answer' },
        afterNewFileSuggestion: async workspace => {
            await writeFile(join(workspace.root, 'created.ts'), 'owner created this file\n');
        } });
    try {
        const handle = await x.adapter.start(x.request);
        await assert.rejects(handle.result, /stale|tool denied/iu);
        assert.equal(await readFile(join(x.f.workspace.root, 'created.ts'), 'utf8'),
            'owner created this file\n');
    } finally { await x.f.close(); }
});

test('forged Standard call and missing paired selection fail at trusted dispatch', async () => {
    const x = await runCall({ strategy: 'standard', selected: ['read', 'edit'] });
    try {
        const handle = await x.adapter.start(x.request);
        await assert.rejects(handle.result, /tool denied|not selected|approval changed/iu);
        assert.equal(x.prompts.length, 0);
    } finally { await x.f.close(); }
});

test('changed source and denied path return no suggestion', async () => {
    for (const kind of ['stale', 'denied'] as const) {
        const x = await runCall({
            call: kind === 'denied' ? { path: '.env', startLine: 1, endLine: 1,
                intent: 'Complete secret' } : undefined,
            complete: async (_prompt, signal) => {
                if (kind === 'stale') await writeFile(join(x.f.workspace.root, 'source.ts'), 'changed\n');
                return 'return 42;';
            }
        });
        try {
            const handle = await x.adapter.start(x.request); await handle.result.catch(() => undefined);
            assert.notEqual(x.results[0]?.status, 'completed', kind);
            assert.equal(x.events.some(event => event.kind === 'work-observation' &&
                event.toolName === 'ask_quill_for_code' && event.phase === 'completed'), false);
            if (kind === 'denied') assert.equal(x.prompts.length, 0);
        } finally { await x.f.close(); }
    }
});

test('a suggestion becomes stale before Gemma can edit changed source', async () => {
    const x = await runCall({ afterSuggestion: async workspace => {
        await writeFile(join(workspace.root, 'source.ts'), 'owner changed this file\n');
    } });
    try {
        const handle = await x.adapter.start(x.request);
        await assert.rejects(handle.result, /stale|tool denied/iu);
        assert.equal(x.results[0].status, 'completed');
        assert.equal(await readFile(join(x.f.workspace.root, 'source.ts'), 'utf8'), 'owner changed this file\n');
    } finally { await x.f.close(); }
});

test('unavailable autocomplete model or unselected tool prevents Start Work', async () => {
    const unavailable = await runCall({ ready: false });
    try { await assert.rejects(unavailable.adapter.start(unavailable.request), /model unavailable/u); }
    finally { await unavailable.f.close(); }
    const unselected = await runCall({ selected: ['read', 'edit'] });
    try { await assert.rejects(unselected.adapter.start(unselected.request), /autocomplete tool binding/u); }
    finally { await unselected.f.close(); }
});

test('cancelling Work aborts the autocomplete request', async () => {
    let entered!: () => void;
    const started = new Promise<void>(resolve => { entered = resolve; });
    let aborted = false;
    const x = await runCall({ complete: (_prompt, signal) => new Promise<string>((_resolve, reject) => {
        entered();
        signal.addEventListener('abort', () => { aborted = true; reject(new Error('cancelled')); }, { once: true });
    }) });
    try {
        const handle = await x.adapter.start(x.request);
        await started; await handle.cancel();
        assert.equal(aborted, true);
        assert.notEqual(x.results[0]?.status, 'completed');
    } finally { await x.f.close(); }
});

test('autocomplete HTTP request contains no tools and rejects tool calls or substituted models', async () => {
    const state: any = { registry: { revision: 1, connections: [{ version: 1, id: 'local',
        alias: 'Local', lifecycle: 'enabled', config: { type: 'local', runtime: 'lm-studio',
            endpoint: 'http://127.0.0.1:1234/v1' } }], models: [{ connectionId: 'local',
        providerModelKey: autocomplete.modelId, enabled: true, state: 'ready', locality: 'local',
        capabilities: { conversationalText: { value: true } } }] },
    observations: [{ connectionId: 'local', health: 'ready' }],
    loadedLocalModels: [{ connectionId: 'local', providerModelKey: autocomplete.modelId,
        contextWindowTokens: 4096 }] };
    const bridge = new PiModelBridge({ async inventory() { return state; },
        async refreshModels() { return state; }, async credential() { return undefined; } });
    const bound = await bridge.assertAutocompleteReady(autocomplete);
    const original = globalThis.fetch;
    let body: any;
    try {
        globalThis.fetch = (async (_url, options) => {
            body = JSON.parse(String(options?.body));
            return new Response(JSON.stringify({ model: autocomplete.modelId,
                choices: [{ message: { content: 'return 42;' } }] }),
            { headers: { 'Content-Type': 'application/json' } });
        }) as typeof fetch;
        assert.equal(await bridge.completeAutocomplete(autocomplete, 'Complete answer',
            new AbortController().signal, bound), 'return 42;');
        assert.equal(body.tools, undefined);
        assert.equal(body.tool_choice, undefined);
        assert.deepEqual(body.messages.map((message: { role: string }) => message.role), ['system', 'user']);
        globalThis.fetch = (async () => new Response(JSON.stringify({ model: autocomplete.modelId,
            choices: [{ message: { content: 'return 42;', tool_calls: [{ function: { name: 'write' } }] } }] }))) as typeof fetch;
        await assert.rejects(bridge.completeAutocomplete(autocomplete, 'Complete answer',
            new AbortController().signal, bound), /invalid content/iu);
        globalThis.fetch = (async () => new Response(JSON.stringify({ model: 'other-model',
            choices: [{ message: { content: 'return 42;' } }] }))) as typeof fetch;
        await assert.rejects(bridge.completeAutocomplete(autocomplete, 'Complete answer',
            new AbortController().signal, bound), /changed model/iu);
    } finally { globalThis.fetch = original; }
});
