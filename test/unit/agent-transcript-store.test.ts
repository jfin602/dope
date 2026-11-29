import assert from 'node:assert/strict';
import test from 'node:test';
import { appendFile, mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { AGENT_TRANSCRIPT_ENTRY_LIMIT, AGENT_TRANSCRIPT_PAGE_LIMIT } from '../../packages/agent-core/lib/transcript.js';

const at = '2026-10-08T12:00:00Z';
const task = { version: 1, id: 'task-1', createdAt: at, objective: 'Work', instructions: 'Edit one file',
    projectRoot: '.', modelPolicy: { kind: 'follow-coding-agent' }, controls: {},
    authority: { profile: 'phase-8b-project' }, completion: { validation: [], requireValidationPass: false },
    origin: { kind: 'direct' } };
const run = { version: 1, id: 'run-1', taskId: 'task-1', status: 'pending', grantId: 'grant-1',
    grantRevision: 0, requestedPolicy: { kind: 'follow-coding-agent' }, projectRoot: '.',
    createdAt: at, changedFiles: [], validationResults: [] };

async function fixture(work: (root: string, store: AgentStore, file: string) => Promise<void>) {
    const root = await mkdtemp(join(tmpdir(), 'dope-transcript-'));
    const store = new AgentStore();
    try {
        await store.createTask(root, task);
        await store.createRun(root, run);
        await work(root, store, join(root, '.dope/agent/runs/run-1/transcript.jsonl'));
    } finally { await rm(root, { recursive: true, force: true }); }
}

test('ordered append, command reconstruction, pagination and reopen without activity fabrication', async () => fixture(async (root, store) => {
    assert.deepEqual(await store.readTranscript(root, 'run-1', 0, 2), {
        state: 'not-recorded', entries: [], nextSequence: 0, hasMore: false, incomplete: false });
    await store.appendEvent(root, { version: 1, runId: 'run-1', sequence: 1, at, kind: 'message', summary: 'Agent message received' });
    assert.equal((await new AgentStore().readTranscript(root, 'run-1', 0, 1)).state, 'not-recorded');
    await store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'Visible first paragraph.\n\nSecond paragraph.' });
    await store.appendTranscript(root, 'run-1', { kind: 'command-start', at, commandId: 'cmd-1', command: 'npm test', cwd: 'src' });
    await store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'Tests are running.' });
    await store.appendTranscript(root, 'run-1', { kind: 'command-finish', at, commandId: 'cmd-1',
        status: 'completed', exitCode: 0, durationMs: 25, stdout: 'passed', stdoutTruncated: true,
        stderr: '', output: 'combined output', outputTruncated: false });
    await store.appendTranscript(root, 'run-1', { kind: 'marker', at, code: 'run-ended' });
    const reopened = new AgentStore();
    const first = await reopened.readTranscript(root, 'run-1', 0, 2);
    assert.equal(first.state, 'recorded');
    assert.deepEqual(first.entries.map(item => item.sequence), [1, 2]);
    assert.equal(first.entries[0].kind, 'message');
    assert.equal(first.entries[0].text, 'Visible first paragraph.\n\nSecond paragraph.');
    assert.deepEqual(first.entries[1], { version: 1, runId: 'run-1', sequence: 2, at, kind: 'command',
        commandId: 'cmd-1', command: 'npm test', commandTruncated: false, cwd: 'src', status: 'completed',
        completedSequence: 4, exitCode: 0, durationMs: 25, stdout: 'passed', stdoutTruncated: true,
        stderr: '', stderrTruncated: false, output: 'combined output', outputTruncated: false });
    assert.equal(first.hasMore, true);
    const second = await reopened.readTranscript(root, 'run-1', first.nextSequence, 2);
    assert.deepEqual(second.entries.map(item => item.sequence), [3, 5]);
    assert.equal(second.hasMore, false);
    assert.equal((await reopened.readEvents(root, 'run-1', 0, 10)).events.length, 1);
    await assert.rejects(reopened.readTranscript(root, 'run-1', 6, 1), /cursor/);
    await assert.rejects(reopened.readTranscript(root, 'run-1', 0, AGENT_TRANSCRIPT_PAGE_LIMIT + 1), /integer/);
}));

test('Work reasoning, correlated tool outcomes and partial failure survive reload without fabrication', async () => fixture(async (root, store, file) => {
    await store.appendTranscript(root, 'run-1', { kind: 'marker', at, code: 'run-started' });
    await store.appendTranscript(root, 'run-1', { kind: 'reasoning', at, text: 'First thought.' });
    await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'pi-1', toolName: 'read_file',
        phase: 'requested', detail: '{"fields":["path","offset"]}', brokerInvoked: false });
    await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'pi-1', toolName: 'read_file',
        phase: 'recoverable', stage: 'request-parse', code: 'SOURCE_IDENTITY_REQUIRED',
        brokerInvoked: false, effectExecuted: false });
    await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'pi-2', toolName: 'read_file',
        phase: 'completed', detail: '{"offset":0,"endOffset":8,"truncated":true}', brokerInvoked: true });
    await store.appendTranscript(root, 'run-1', { kind: 'marker', at, code: 'observation-omitted' });
    await store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'Partial final answer.', truncated: true });
    await store.appendTranscript(root, 'run-1', { kind: 'marker', at, code: 'run-ended' });
    const reopened = new AgentStore();
    const page = await reopened.readTranscript(root, 'run-1', 0, 20);
    assert.deepEqual(page.entries.map(entry => entry.kind),
        ['marker', 'reasoning', 'work', 'work', 'work', 'marker', 'message', 'marker']);
    assert.deepEqual(page.entries.filter(entry => entry.kind === 'work').map(entry => [entry.toolId, entry.phase]),
        [['pi-1', 'requested'], ['pi-1', 'recoverable'], ['pi-2', 'completed']]);
    assert.equal(page.entries.find(entry => entry.kind === 'message')?.truncated, true);
    assert.deepEqual((await reopened.readTranscript(root, 'run-1', 0, 20)).entries, page.entries);
    assert.doesNotMatch(await readFile(file, 'utf8'), /raw provider|source body/);
}));

test('Work without emitted reasoning retains tools and final only', async () => fixture(async (root, store) => {
    await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'pi-1', toolName: 'list_files',
        phase: 'completed', detail: '{"resultCount":2}', brokerInvoked: true });
    await store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'Listed two files.' });
    const entries = (await new AgentStore().readTranscript(root, 'run-1', 0, 10)).entries;
    assert.deepEqual(entries.map(entry => entry.kind), ['work', 'message']);
}));

test('Pi Work tool arguments and results survive saved transcript reload exactly', async () => fixture(async (root, store) => {
    const argumentsJson = JSON.stringify({ rawArguments: { path: '/workspace/src/main.ts',
        content: 'password=abc123\nsource body' } });
    const resultJson = JSON.stringify({ rawOutput: 'Bearer abcdefghijklmnopqrstuvwxyz\nfull result' });
    await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'pi-1', toolName: 'write',
        phase: 'requested', detail: argumentsJson });
    await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'pi-1', toolName: 'write',
        phase: 'completed', detail: resultJson });
    const entries = (await new AgentStore().readTranscript(root, 'run-1', 0, 10)).entries;
    assert.equal(entries[0].detail, argumentsJson);
    assert.equal(entries[1].detail, resultJson);
}));

test('Pi Find broker JSON and exact model bytes retain one correlated result after restart', async () => fixture(async (root, store) => {
    const rawOutput = '{"exists":true,"results":[]}';
    const modelText = 'No matching files found.\n';
    await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'pi-7', toolName: 'find',
        phase: 'requested', detail: '{"rawArguments":{"pattern":"*.ts"}}' });
    await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'pi-7', toolName: 'find',
        phase: 'completed', detail: JSON.stringify({ rawOutput }), brokerInvoked: true, effectExecuted: false });
    await store.appendTranscript(root, 'run-1', { kind: 'work-model-result', at, toolId: 'pi-7', text: modelText });
    await assert.rejects(store.appendTranscript(root, 'run-1', { kind: 'work-model-result', at,
        toolId: 'pi-7', text: modelText }), /Invalid Pi Find model result order/);
    const entries = (await new AgentStore().readTranscript(root, 'run-1', 0, 10)).entries;
    assert.deepEqual(entries.map(entry => entry.kind), ['work', 'work', 'work-model-result']);
    assert.equal(JSON.parse(entries[1].detail!).rawOutput, rawOutput);
    assert.equal(entries[2].text, modelText);
}));

test('local Pi Work text can be retained verbatim without changing legacy transcript filtering', async () => fixture(async (root, store) => {
    await store.appendTranscript(root, 'run-1', { kind: 'reasoning', at,
        text: 'password=abc123 /home/owner/project', verbatim: true });
    await store.appendTranscript(root, 'run-1', { kind: 'message', at,
        text: '<think>visible local model text</think>', verbatim: true });
    const entries = (await new AgentStore().readTranscript(root, 'run-1', 0, 10)).entries;
    assert.equal(entries[0].text, 'password=abc123 /home/owner/project');
    assert.equal(entries[1].text, '<think>visible local model text</think>');
    assert.equal(entries[0].verbatim, true);
}));

test('cancelled Work retains its partial request without inventing a result or final answer', async () => fixture(async (root, store) => {
    await store.appendTranscript(root, 'run-1', { kind: 'marker', at, code: 'run-started' });
    await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'pi-1',
        toolName: 'read_file', phase: 'requested', brokerInvoked: false });
    await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'pi-1',
        toolName: 'read_file', phase: 'cancelled', stage: 'request-check', brokerInvoked: false,
        effectExecuted: false });
    await store.appendTranscript(root, 'run-1', { kind: 'marker', at, code: 'run-ended' });
    const entries = (await new AgentStore().readTranscript(root, 'run-1', 0, 20)).entries;
    assert.deepEqual(entries.map(entry => entry.kind), ['marker', 'work', 'work', 'marker']);
    assert.equal(entries.some(entry => entry.kind === 'message'), false);
}));

test('one thousand mixed records retain order, exact local bodies, command joins and page boundaries after restart', async () => fixture(async (root, store, file) => {
    const body = 'password=abc123 /home/owner/source';
    for (let index = 0; index < 250; index++) {
        const toolId = `tool-${index}`;
        await store.appendTranscript(root, 'run-1', { kind: 'reasoning', at, text: body, verbatim: true });
        await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId, toolName: 'write',
            phase: 'requested', detail: JSON.stringify({ content: body }) });
        await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId, toolName: 'write',
            phase: 'completed', detail: JSON.stringify({ modelResult: body }), effectExecuted: true });
        await store.appendTranscript(root, 'run-1', { kind: 'message', at, text: body, verbatim: true });
    }
    assert.equal((await readFile(file, 'utf8')).split('\n').length - 1, 1000);
    const reopened = new AgentStore();
    let cursor = 0;
    const seen: number[] = [];
    do {
        const page = await reopened.readTranscript(root, 'run-1', cursor, 100);
        seen.push(...page.entries.map(entry => entry.sequence));
        cursor = page.nextSequence;
        if (!page.hasMore) break;
    } while (true);
    assert.deepEqual(seen, Array.from({ length: 1000 }, (_, index) => index + 1));
    assert.equal((await reopened.readTranscript(root, 'run-1', 998, 2)).entries[0].kind, 'work');
    assert.equal((await reopened.readTranscript(root, 'run-1', 997, 3)).entries[0].detail,
        JSON.stringify({ content: body }));
    await reopened.appendTranscript(root, 'run-1', { kind: 'command-start', at, commandId: 'cmd-long', command: 'pwd' });
    await reopened.appendTranscript(root, 'run-1', { kind: 'command-finish', at, commandId: 'cmd-long', status: 'completed' });
    const joined = (await new AgentStore().readTranscript(root, 'run-1', 1000, 2)).entries[0];
    assert.equal(joined.kind, 'command');
    assert.equal(joined.completedSequence, 1002);
}));

test('torn final receipt yields an incomplete marker and cannot be retried as a completed effect', async () => fixture(async (root, store, file) => {
    await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'tool-1', toolName: 'write',
        phase: 'requested', detail: '{"content":"exact"}' });
    await appendFile(file, '{"version":1,"runId":"run-1","sequence":2,"kind":"work","phase":"completed"');
    const page = await new AgentStore().readTranscript(root, 'run-1', 0, 10);
    assert.deepEqual(page.entries.map(entry => entry.kind), ['work', 'marker']);
    assert.equal(page.entries[1].code, 'transcript-incomplete');
    assert.equal(page.incomplete, true);
    assert.equal(page.entries.some(entry => entry.kind === 'work' && entry.phase === 'completed'), false);
    assert.deepEqual(await store.appendTranscript(root, 'run-1', { kind: 'marker', at, code: 'run-ended' }),
        { recorded: false, incomplete: true, sequence: 2 });
}));

test('torn UTF-8 tail preserves the complete prefix and reports incompleteness', async () => fixture(async (root, store, file) => {
    await store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'complete' });
    await appendFile(file, Buffer.from([0xc3]));
    const page = await new AgentStore().readTranscript(root, 'run-1', 0, 10);
    assert.equal(page.entries[0].text, 'complete');
    assert.equal(page.entries[1].code, 'transcript-incomplete');
    assert.equal(page.incomplete, true);
}));

test('uncertain append before and after a partial write re-reads the durable prefix', async () => fixture(async (root, store, file) => {
    const original = (store as any).appendTranscriptLine.bind(store);
    (store as any).appendTranscriptLine = async () => { throw new Error('injected pre-write failure'); };
    await assert.rejects(store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'first' }), /pre-write/);
    assert.equal((await new AgentStore().readTranscript(root, 'run-1', 0, 1)).state, 'not-recorded');
    (store as any).appendTranscriptLine = original;
    await store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'first' });
    (store as any).appendTranscriptLine = async (_file: string, line: string) => {
        await appendFile(file, line.slice(0, 20));
        throw new Error('injected partial write');
    };
    await assert.rejects(store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'second' }), /partial write/);
    const page = await new AgentStore().readTranscript(root, 'run-1', 0, 10);
    assert.deepEqual(page.entries.map(entry => entry.sequence), [1, 2]);
    assert.equal(page.incomplete, true);
    assert.equal(page.entries[1].kind, 'marker');
}));

test('64 MiB ceiling writes one explicit incomplete marker without discarding the old JSONL prefix', async () => fixture(async (root, store, file) => {
    const detail = 'x'.repeat(199_900);
    const prefix = Array.from({ length: 335 }, (_, index) => JSON.stringify({ version: 1, runId: 'run-1',
        sequence: index + 1, at, kind: 'work', toolId: `tool-${index}`, toolName: 'write',
        phase: 'requested', detail }) + '\n').join('');
    assert.ok(Buffer.byteLength(prefix) < 64 * 1024 * 1024);
    await writeFile(file, prefix);
    const result = await store.appendTranscript(root, 'run-1', { kind: 'work', at, toolId: 'last',
        toolName: 'write', phase: 'requested', detail });
    assert.deepEqual(result, { recorded: false, incomplete: true, sequence: 336 });
    const saved = await readFile(file, 'utf8');
    assert.ok(saved.startsWith(prefix));
    const page = await new AgentStore().readTranscript(root, 'run-1', 335, 1);
    assert.equal(page.incomplete, true);
    assert.equal(page.entries[0].kind, 'marker');
    assert.equal(page.entries[0].code, 'transcript-incomplete');
}));

test('bounded content redacts secrets and private paths, rejects non-visible content and marks ceiling', async () => fixture(async (root, store, file) => {
    await store.appendTranscript(root, 'run-1', { kind: 'message', at,
        text: `A normal explanation with password=abc123 and /home/alice/private/file, then ${'x'.repeat(13_000)}` });
    const first = (await store.readTranscript(root, 'run-1', 0, 1)).entries[0];
    assert.equal(first.kind, 'message');
    assert.equal(first.truncated, true);
    assert.match(first.text, /A normal explanation/);
    assert.match(first.text, /\[redacted\]/);
    assert.doesNotMatch(await readFile(file, 'utf8'), /abc123|alice/);
    await assert.rejects(store.appendTranscript(root, 'run-1', { kind: 'message', at, text: '<think>secret</think>' }), /Unsafe/);
    await assert.rejects(store.appendTranscript(root, 'run-1', { kind: 'message', at, text: '{"method":"turn/start","params":{}}' }), /Unsafe/);
    await assert.rejects(store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'A=1\nB=2\nC=3' }), /Unsafe/);
    await assert.rejects(store.appendTranscript(root, 'run-1', { kind: 'command-start', at, commandId: 'cmd-2', command: 'pwd', cwd: '../escape' }), /path/);
    await store.appendTranscript(root, 'run-1', { kind: 'command-start', at, commandId: 'cmd-2', command: 'echo password=abc123' });
    await store.appendTranscript(root, 'run-1', { kind: 'command-finish', at, commandId: 'cmd-2', status: 'failed',
        exitCode: 1, stderr: 'problem: Bearer abcdefghijklmnopqrstuvwxyz then ' + 'z'.repeat(5000),
        output: 'Bearer abcdefghijklmnopqrstuvwxyz' });
    const command = (await store.readTranscript(root, 'run-1', 1, 2)).entries[0];
    assert.equal(command.kind, 'command');
    assert.equal(command.stderrTruncated, true);
    assert.equal(command.output, '[redacted]');
    assert.doesNotMatch(JSON.stringify(command), /abc123|abcdefghijklmnopqrstuvwxyz/);
    const seed = await readFile(file, 'utf8');
    const padding = Array.from({ length: AGENT_TRANSCRIPT_ENTRY_LIMIT - 5 }, (_, index) =>
        JSON.stringify({ version: 1, runId: 'run-1', sequence: index + 4, at, kind: 'marker', code: 'run-started' }) + '\n').join('');
    await writeFile(file, seed + padding);
    assert.equal((await store.appendTranscript(root, 'run-1', { kind: 'marker', at, code: 'run-ended' })).recorded, true);
    assert.deepEqual(await store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'over ceiling' }),
        { recorded: false, incomplete: true, sequence: AGENT_TRANSCRIPT_ENTRY_LIMIT });
    assert.deepEqual(await store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'still over' }),
        { recorded: false, incomplete: true, sequence: AGENT_TRANSCRIPT_ENTRY_LIMIT });
    const final = await new AgentStore().readTranscript(root, 'run-1', AGENT_TRANSCRIPT_ENTRY_LIMIT - 1, 1);
    assert.equal(final.incomplete, true);
    assert.equal(final.entries[0].kind, 'marker');
    assert.equal(final.entries[0].code, 'transcript-incomplete');
}));

test('malformed, future, path escape and symlink transcript fail closed', async () => fixture(async (root, store, file) => {
    await assert.rejects(store.readTranscript(root, '../run-1', 0, 1), /identity/);
    await assert.rejects(store.appendTranscript(root, '../run-1', { kind: 'message', at, text: 'hello' }), /identity/);
    for (const contents of ['{"version":2,"runId":"run-1","sequence":1,"at":"2026-10-08T12:00:00Z","kind":"message","text":"hi","truncated":false}\n',
        '{broken}\n', '{"version":1}\n',
        JSON.stringify({ version: 1, runId: 'run-1', sequence: 1, at, kind: 'command-finish', commandId: 'orphan', status: 'completed' }) + '\n',
        JSON.stringify({ version: 1, runId: 'run-1', sequence: 1, at, kind: 'message', text: 'password=private', truncated: false }) + '\n']) {
        await writeFile(file, contents);
        await assert.rejects(store.readTranscript(root, 'run-1', 0, 1), /Corrupt/);
        await assert.rejects(store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'hello' }), /Corrupt/);
    }
    await rm(file);
    const outside = join(root, 'outside');
    await writeFile(outside, '');
    await symlink(outside, file);
    await assert.rejects(store.readTranscript(root, 'run-1', 0, 1), /Unsafe/);
    await assert.rejects(store.appendTranscript(root, 'run-1', { kind: 'message', at, text: 'hello' }), /Unsafe/);
    await rm(file);
    await mkdir(join(root, '.dope/agent/runs/other'));
    await rm(join(root, '.dope/agent/runs/other'), { recursive: true });
    await symlink(root, join(root, '.dope/agent/runs/other'));
    await assert.rejects(store.readTranscript(root, 'other', 0, 1), /Unsafe/);
}));
