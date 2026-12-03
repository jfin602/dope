import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentStore } from '../../packages/agent-core/lib/node/agent-store.js';
import { PHASE_ARCHIVE_QUERY_LIMIT } from '../../packages/agent-core/lib/transcript.js';

const at = '2026-12-03T12:00:00Z';
const task = { version: 1, id: 'task-1', createdAt: at, objective: 'Inspect source', instructions: 'Read files',
    projectRoot: '.', projectId: 'project-1', modelPolicy: { kind: 'follow-coding-agent' }, controls: {},
    authority: { profile: 'phase-8b-project' }, completion: { validation: [], requireValidationPass: false },
    origin: { kind: 'direct' } } as const;
const run = { version: 1, id: 'run-1', taskId: 'task-1', status: 'pending', grantId: 'grant-1',
    grantRevision: 0, requestedPolicy: { kind: 'follow-coding-agent' }, projectRoot: '.', projectId: 'project-1', createdAt: at,
    changedFiles: [], validationResults: [] } as const;
const evidence = { recordId: 'record-1', eventId: 'event-1', phase: 'research', contextId: 'context-1',
    sharedWithPlanning: true, kind: 'finding', provenance: 'model-visible', essential: true, at,
    excerpt: 'Function returns a bounded result.' } as const;

async function fixture(work: (root: string, store: AgentStore) => Promise<void>) {
    const base = await mkdtemp(join(tmpdir(), 'dope-phase-archive-'));
    const root = join(base, 'project');
    try {
        await mkdir(root);
        const store = new AgentStore();
        await store.createTask(root, task);
        await store.createRun(root, run);
        await work(root, store);
    } finally { await rm(base, { recursive: true, force: true }); }
}

test('phase archive is durable, deduplicated and shares Research with Planning without transcript loss', async () => fixture(async (root, store) => {
    const saved = await store.appendPhaseArchive(root, run.id, evidence);
    assert.equal(saved.committed, true);
    assert.equal(saved.duplicate, false);
    assert.equal((await store.appendPhaseArchive(root, run.id, evidence)).duplicate, true);
    await store.appendTranscript(root, run.id, { kind: 'message', at, text: 'Developer visible answer' });
    const reopened = new AgentStore();
    const planning = await reopened.readPhaseArchive(root, run.id, { phase: 'planning' });
    assert.equal(planning.records.length, 1);
    assert.equal(planning.records[0].recordId, evidence.recordId);
    assert.equal(planning.records[0].taskId, task.id);
    assert.equal(planning.records[0].projectId, 'project-1');
    assert.equal((await reopened.readPhaseArchive(root, run.id, { phase: 'research' })).records.length, 1);
    assert.equal((await reopened.readTranscript(root, run.id, 0, 10)).entries.length, 1);
    const file = join(root, '.dope/agent/runs/run-1/phase-archive.jsonl');
    assert.equal((await readFile(file, 'utf8')).trim().split('\n').length, 1);
    await assert.rejects(store.appendPhaseArchive(root, run.id, { ...evidence, excerpt: 'changed' }), /Conflicting/);
    await assert.rejects(store.readPhaseArchive(root, run.id, { limit: PHASE_ARCHIVE_QUERY_LIMIT + 1 }), /integer/);
}));

test('archive rejects unretained essential evidence and redacts optional evidence before saving', async () => fixture(async (root, store) => {
    await assert.rejects(store.appendPhaseArchive(root, run.id, { ...evidence, excerpt: 'password=abc123' }), /Essential/);
    await assert.rejects(store.appendPhaseArchive(root, run.id, { ...evidence, excerpt: 'x'.repeat(9000) }), /Essential/);
    const saved = await store.appendPhaseArchive(root, run.id, { ...evidence, essential: false, excerpt: 'password=abc123' });
    assert.equal(saved.record.excerpt, '[redacted]');
    assert.equal(saved.record.omitted, 'protected');
    assert.doesNotMatch(await readFile(join(root, '.dope/agent/runs/run-1/phase-archive.jsonl'), 'utf8'), /abc123/);
    assert.equal((await store.searchPhaseArchive(root, run.id, { text: 'abc123' })).total, 0);
    assert.equal((await store.searchPhaseArchive(root, run.id, { text: '[redacted]' })).records[0].omitted,
        'protected');
}));

test('archive checks owner and corrupt or torn saved records without rewriting owner files', async () => fixture(async (root, store) => {
    const original = await readFile(join(root, '.dope/agent/tasks/task-1.json'));
    await store.appendPhaseArchive(root, run.id, evidence);
    await assert.rejects(store.readPhaseArchive(root, 'other'), /missing/);
    const file = join(root, '.dope/agent/runs/run-1/phase-archive.jsonl');
    const saved = await readFile(file, 'utf8');
    await writeFile(file, saved.slice(0, -1));
    await assert.rejects(new AgentStore().readPhaseArchive(root, run.id), /Corrupt/);
    await assert.rejects(store.appendPhaseArchive(root, run.id, { ...evidence, recordId: 'record-2' }), /Corrupt/);
    await writeFile(file, saved.replace('task-1', 'task-2'));
    await assert.rejects(new AgentStore().readPhaseArchive(root, run.id), /Corrupt/);
    assert.deepEqual(await readFile(join(root, '.dope/agent/tasks/task-1.json')), original);
}));

test('concurrent archive writes settle in order and uncertain commit is re-read before retry', async () => fixture(async (root, store) => {
    const [first, second] = await Promise.all([
        store.appendPhaseArchive(root, run.id, evidence),
        store.appendPhaseArchive(root, run.id, { ...evidence, recordId: 'record-2', eventId: 'event-2' })
    ]);
    assert.deepEqual([first.record.sequence, second.record.sequence].sort(), [1, 2]);
    assert.equal((await new AgentStore().readPhaseArchive(root, run.id)).records.length, 2);
    const original = (store as any).appendTranscriptLine.bind(store);
    (store as any).appendTranscriptLine = async () => { throw new Error('injected durable commit failure'); };
    const third = { ...evidence, recordId: 'record-3', eventId: 'event-3' };
    await assert.rejects(store.appendPhaseArchive(root, run.id, third), /durable commit failure/);
    assert.equal((await new AgentStore().readPhaseArchive(root, run.id)).records.length, 2);
    (store as any).appendTranscriptLine = original;
    assert.equal((await store.appendPhaseArchive(root, run.id, third)).record.sequence, 3);
}));

test('archive reports source freshness and refuses oversized saved records', async () => fixture(async (root, store) => {
    const sourced = { ...evidence, path: 'src/a.ts', sourceRevision: 'revision-1',
        sourceHash: 'a'.repeat(64) };
    await store.appendPhaseArchive(root, run.id, sourced);
    assert.equal((await store.readPhaseArchive(root, run.id)).records[0].freshness, 'unknown');
    assert.equal((await store.readPhaseArchive(root, run.id, { currentSourceRevision: 'revision-1' })).records[0].freshness, 'current');
    assert.equal((await store.readPhaseArchive(root, run.id, { currentSourceRevision: 'revision-2' })).records[0].freshness, 'stale');
    const file = join(root, '.dope/agent/runs/run-1/phase-archive.jsonl');
    await writeFile(file, `${'x'.repeat(17_000)}\n`);
    await assert.rejects(new AgentStore().readPhaseArchive(root, run.id), /Corrupt/);
}));

test('selective archive lookup filters all phases, ranks evidence and bounds pages and owner', async () => fixture(async (root, store) => {
    for (const [index, phase] of ['research', 'planning', 'implementation', 'verification'].entries())
        await store.appendPhaseArchive(root, run.id, { ...evidence,
            recordId: `record-${index + 1}`, eventId: `event-${index + 1}`,
            phase: phase as any, sharedWithPlanning: phase === 'research',
            ...(phase === 'implementation' ? { stepId: 'step-1' } : {}),
            ...(phase === 'verification' ? { contextId: undefined } : {}),
            kind: phase === 'verification' ? 'validation' : phase === 'research' ? 'finding' : 'status',
            path: 'src/a.ts', sourceHash: 'a'.repeat(64),
            excerpt: `Lookup SymbolA in ${phase}.` });
    const page = await store.searchPhaseArchive(root, run.id, { symbol: 'SymbolA', path: 'src/a.ts', limit: 2 });
    assert.deepEqual(page.records.map(item => item.phase), ['research', 'verification']);
    assert.equal(page.total, 4);
    assert.equal(page.hasMore, true);
    assert.deepEqual((await store.searchPhaseArchive(root, run.id, { symbol: 'SymbolA',
        path: 'src/a.ts', offset: page.nextOffset, limit: 2 })).records.map(item => item.phase),
    ['planning', 'implementation']);
    assert.equal((await store.searchPhaseArchive(root, run.id, { phase: 'planning' })).total, 2);
    assert.equal((await store.searchPhaseArchive(root, run.id, { stepId: 'step-1' })).total, 1);
    await assert.rejects(store.searchPhaseArchive(root, run.id, { text: 'x'.repeat(121) }), /Invalid/);
    await assert.rejects(store.searchPhaseArchive(root, run.id, { phase: 'research', limit: 4 }), /integer/);
    await assert.rejects(store.searchPhaseArchive(root, run.id,
        { runId: 'foreign-run' } as any), /Invalid/);
    await assert.rejects(store.searchPhaseArchive(root, run.id, { stepId: '' }), /Invalid/);
    await assert.rejects(store.searchPhaseArchive(root, run.id, {}), /selective filter/);
    await assert.rejects(store.searchPhaseArchive(root, 'foreign-run', { phase: 'research' }), /missing/);
}));

test('a torn durable append cannot be mistaken for a committed archive record', async () => fixture(async (root, store) => {
    const file = join(root, '.dope/agent/runs/run-1/phase-archive.jsonl');
    const original = (store as any).appendTranscriptLine.bind(store);
    (store as any).appendTranscriptLine = async (_file: string, line: string) => {
        await writeFile(file, line.slice(0, 32));
        throw new Error('injected partial durable write');
    };
    await assert.rejects(store.appendPhaseArchive(root, run.id, evidence), /partial durable write/);
    (store as any).appendTranscriptLine = original;
    await assert.rejects(new AgentStore().readPhaseArchive(root, run.id), /Corrupt/);
    await assert.rejects(store.appendPhaseArchive(root, run.id, evidence), /Corrupt/);
}));
