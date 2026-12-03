import assert from 'node:assert/strict';
import test from 'node:test';
import { dispatch } from '../../packages/pi-runtime/worker.mjs';

const model = { id: 'offline-work', name: 'Offline Work', provider: 'dope-local',
    api: 'openai-completions', baseUrl: 'http://127.0.0.1:9/v1', reasoning: false,
    input: ['text'], cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 8192, maxTokens: 512 };
const descriptor = { name: 'mcp_godot_server_info', description: 'One approved external observation.',
    parameters: { type: 'object', properties: {}, additionalProperties: false } };

test('one existing Pi Work worker session offers the exact optional MCP observation', async () => {
    const originalFetch = globalThis.fetch;
    const originalWrite = process.stdout.write;
    let turns = 0, calls = 0;
    try {
        globalThis.fetch = async (_url, options) => {
            const body = JSON.parse(String(options?.body));
            const names = body.tools.map((item: any) => item.function.name).sort();
            assert.deepEqual(names, ['edit', 'ls', 'mcp_godot_server_info', 'read']);
            if (++turns === 2) assert.match(JSON.stringify(body.messages), /fixture observation/);
            const choices = turns === 1 ? [
                { index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'work-mcp-1',
                    type: 'function', function: { name: descriptor.name, arguments: '{}' } }] }, finish_reason: null },
                { index: 0, delta: {}, finish_reason: 'tool_calls' }
            ] : [
                { index: 0, delta: { role: 'assistant', content: 'Observed fixture.' }, finish_reason: null },
                { index: 0, delta: {}, finish_reason: 'stop' }
            ];
            return new Response(choices.map((choice, index) => `data: ${JSON.stringify({
                id: `work-${turns}-${index}`, object: 'chat.completion.chunk', created: 1,
                model: model.id, choices: [choice] })}\n\n`).join('') + 'data: [DONE]\n\n',
            { status: 200, headers: { 'content-type': 'text/event-stream' } });
        };
        process.stdout.write = function (chunk: any, ...args: any[]) {
            try {
                const frame = JSON.parse(String(chunk));
                if (frame.tool) {
                    assert.equal(frame.tool.name, descriptor.name);
                    assert.deepEqual(frame.tool.arguments, {});
                    calls++;
                    queueMicrotask(() => void dispatch({ type: 'tool-result', requestId: frame.id,
                        toolId: frame.tool.id, result: { status: 'completed', output: 'fixture observation' } }));
                    return true;
                }
            } catch { /* ordinary test output */ }
            return originalWrite.call(this, chunk, ...args);
        } as typeof process.stdout.write;
        const opened = await dispatch({ type: 'open', mode: 'work', cwd: process.cwd(), model,
            workToolNames: ['read', 'ls', 'edit'],
            mcpTools: [descriptor] });
        assert.ok(opened.tools.includes(descriptor.name));
        const answer = await dispatch({ type: 'work', id: 71, prompt: 'Observe server info.' });
        assert.match(answer.text, /Observed fixture/);
        assert.equal(turns, 2);
        assert.equal(calls, 1);
    } finally {
        globalThis.fetch = originalFetch; process.stdout.write = originalWrite;
        await dispatch({ type: 'close' }).catch(() => {});
    }
});

test('Pi Work worker rejects malformed and multiple MCP manifests', async () => {
    for (const mcpTools of [[descriptor, { ...descriptor, name: 'mcp_godot_scene_write' }],
        [{ ...descriptor, parameters: { type: 'object', properties: { path: { type: 'string' } },
            additionalProperties: false } }], [{ ...descriptor, name: 'investigate_command' }]]) {
        await assert.rejects(dispatch({ type: 'open', mode: 'work', cwd: process.cwd(), model,
            mcpTools }));
    }
    await dispatch({ type: 'close' }).catch(() => {});
});

test('one Pi context switches provider-visible tools from Research to Planning', async () => {
    const originalFetch = globalThis.fetch;
    const originalWrite = process.stdout.write;
    const seen: string[] = [];
    let turn = 0;
    try {
        globalThis.fetch = async (_url, options) => {
            const body = JSON.parse(String(options?.body));
            assert.deepEqual(body.tools.map((item: any) => item.function.name).sort(),
                turn < 3 ? ['read', 'research_submit'] : ['plan_submit', 'read']);
            turn++;
            if (turn > 1) assert.match(JSON.stringify(body.messages), /stable source|Research findings/);
            const name = turn === 1 ? 'read' : 'research_submit';
            const args = turn === 1 ? { path: 'README.md' } : { findings: [
                { observationId: 'research-tool-1', quote: 'stable source',
                    summary: 'README.md contains stable source.' }] };
            const choices = turn <= 2 ? [
                { index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0,
                    id: `research-${turn}`, type: 'function',
                    function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: null },
                { index: 0, delta: {}, finish_reason: 'tool_calls' }
            ] : [
                { index: 0, delta: { role: 'assistant', content:
                    turn === 3 ? 'Research settled.' : 'Planning settled.' }, finish_reason: null },
                { index: 0, delta: {}, finish_reason: 'stop' }
            ];
            return new Response(choices.map((choice, index) => `data: ${JSON.stringify({
                id: `research-${turn}-${index}`, object: 'chat.completion.chunk', created: 1,
                model: model.id, choices: [choice] })}\n\n`).join('') + 'data: [DONE]\n\n',
            { status: 200, headers: { 'content-type': 'text/event-stream' } });
        };
        process.stdout.write = function (chunk: any, ...args: any[]) {
            try {
                const frame = JSON.parse(String(chunk));
                if (frame.tool) {
                    seen.push(frame.tool.name);
                    queueMicrotask(() => void dispatch({ type: 'tool-result', requestId: frame.id,
                        toolId: frame.tool.id, result: { status: 'completed',
                            output: frame.tool.name === 'read' ? 'stable source' : 'findings recorded' } }));
                    return true;
                }
            } catch { /* ordinary test output */ }
            return originalWrite.call(this, chunk, ...args);
        } as typeof process.stdout.write;
        const opened = await dispatch({ type: 'open', mode: 'work', cwd: process.cwd(), model,
            workToolNames: ['read', 'research_submit', 'plan_submit'] });
        assert.deepEqual(opened.tools.sort(), ['plan_submit', 'read', 'research_submit']);
        await assert.rejects(dispatch({ type: 'set-work-tools',
            expectedContextId: opened.contextId, toolNames: ['write'] }));
        assert.deepEqual((await dispatch({ type: 'set-work-tools',
            expectedContextId: opened.contextId,
            toolNames: ['read', 'research_submit'] })).tools.sort(), ['read', 'research_submit']);
        const answer = await dispatch({ type: 'work', id: 72, prompt: 'Inspect README.md.' });
        assert.equal(answer.text, 'Research settled.');
        const planning = await dispatch({ type: 'set-work-tools',
            expectedContextId: opened.contextId, toolNames: ['read', 'plan_submit'] });
        assert.equal(planning.contextId, opened.contextId);
        assert.deepEqual(planning.tools.sort(), ['plan_submit', 'read']);
        assert.equal((await dispatch({ type: 'work', id: 73, prompt: 'Plan now.' })).text,
            'Planning settled.');
        assert.deepEqual(seen, ['read', 'research_submit']);
    } finally {
        globalThis.fetch = originalFetch; process.stdout.write = originalWrite;
        await dispatch({ type: 'close' }).catch(() => {});
    }
});
