import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { captureDirtyBasis, assertDirtyBasis } from '../../packages/agent-core/lib/node/dirty-basis.js';
import { DirectWorkJournal } from '../../packages/agent-core/lib/node/direct-work-journal.js';
import { verifiedBenignDirectListDenial } from '../../packages/theia-extension/lib/node/work-no-effect-recovery.js';

const exec = promisify(execFile);

test('saved benign Pi list denial permits only a fresh evidence-checked Direct continuation', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-benign-recovery-'));
    try {
        await mkdir(join(root, 'scripts'));
        await writeFile(join(root, 'scripts', 'check.sh'), 'baseline\n');
        await exec('git', ['init', '-q', root]);
        await exec('git', ['-C', root, 'add', 'scripts/check.sh']);
        await exec('git', ['-C', root, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis']);
        const head = (await exec('git', ['-C', root, 'rev-parse', 'HEAD'])).stdout.trim();
        await writeFile(join(root, 'scripts', 'check.sh'), 'owner dirty\n');
        const acceptedDirty = await captureDirtyBasis(root);
        const grant = createDefaultExecutionGrant({ id: 'grant-one', revision: 0,
            taskId: 'task-one', acceptedAt: new Date().toISOString(),
            toolSelection: makeWorkToolSelection({ projectUri: `file://${root}`, taskId: 'task-one',
                grantRevision: 0, grantId: 'grant-one', connectionId: 'local', modelId: 'model',
                executionMode: 'direct' }, ['ls', 'read', 'write']) });
        const journal = await DirectWorkJournal.create(root, head, 'task-one', 'run-one', grant,
            undefined, undefined, acceptedDirty);
        const now = new Date().toISOString();
        const run: any = { id: 'run-one', taskId: 'task-one', grantId: 'grant-one', grantRevision: 0,
            status: 'failed', outcome: { code: 'authority-denied' },
            executionMode: 'direct', endedAt: now, basis: { head, clean: false, metadataChanged: true },
            acceptedDirty, finalGit: { head, clean: false, headChanged: false, metadataChanged: true,
                truncated: false, statuses: acceptedDirty.paths.map(({ code, path }) => ({ code, path })) },
            changedFiles: acceptedDirty.paths.map(item => item.path), validationResults: [{ status: 'not-started' }],
            directJournal: { id: journal.id, path: relative(root, journal.path) },
            directApplied: [], appliedFiles: [], candidateDelta: { effects: [] } };
        const session: any = { status: 'recovery-required', segments: [{ runId: run.id }], messages: [] };
        const entries: any[] = [
            { kind: 'work', toolId: 'pi-1', toolName: 'ls', phase: 'requested' },
            { kind: 'work', toolId: 'pi-1', toolName: 'ls', phase: 'completed', brokerInvoked: true, effectExecuted: false },
            { kind: 'work', toolId: 'pi-2', toolName: 'ls', phase: 'requested',
                detail: JSON.stringify({ rawArguments: { path: 'scripts/' } }) },
            { kind: 'work', toolId: 'pi-2', toolName: 'ls', phase: 'denied', stage: 'request-parse',
                code: 'INVALID_OR_UNAUTHORIZED_ARGUMENTS', brokerInvoked: false, effectExecuted: false,
                detail: JSON.stringify({ path: 'scripts/' }) },
            { kind: 'marker', code: 'run-ended' }
        ];
        const store: any = { async readTranscript() { return { state: 'recorded', incomplete: false,
            entries, hasMore: false, nextSequence: entries.length }; } };
        assert.equal(await verifiedBenignDirectListDenial(store, root, run, session), true);
        assert.equal(await verifiedBenignDirectListDenial(store, root, { ...run,
            directApplied: [{ path: 'scripts/check.sh' }] }, session), false);
        entries[3].detail = JSON.stringify({ path: '.dope/' });
        assert.equal(await verifiedBenignDirectListDenial(store, root, run, session), false);
        entries[3].detail = JSON.stringify({ path: 'scripts/' });
        entries[3].brokerInvoked = true;
        assert.equal(await verifiedBenignDirectListDenial(store, root, run, session), false);
        entries[3].brokerInvoked = false;
        entries.splice(3, 0, { kind: 'command', status: 'completed' });
        assert.equal(await verifiedBenignDirectListDenial(store, root, run, session), false);
        entries.splice(3, 1);
        await journal.edit('modify', 'scripts/check.sh', 'agent changed\n', async () => false);
        assert.equal(await verifiedBenignDirectListDenial(store, root, run, session), false);
        const ledger = JSON.parse(await readFile(journal.path, 'utf8'));
        ledger.changes[0].result = 'prepared';
        await writeFile(journal.path, JSON.stringify(ledger));
        assert.equal(await verifiedBenignDirectListDenial(store, root, run, session), false);
        await assert.rejects(assertDirtyBasis(root, acceptedDirty), /changed|basis|Dirty/i);
    } finally { await rm(root, { recursive: true, force: true }); }
});
