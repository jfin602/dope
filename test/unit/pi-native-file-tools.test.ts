import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { ExecutionWorkspace } from '../../packages/agent-core/lib/node/execution-workspace.js';
import { DirectWorkJournal } from '../../packages/agent-core/lib/node/direct-work-journal.js';
import { brokerIsolatedFileOperation } from '../../packages/agent-core/lib/node/isolated-file-operations.js';
import { brokerPiFileOperation } from '../../packages/theia-extension/lib/node/local-agent-turn-loop.js';

const exec = promisify(execFile);
for (const mode of ['isolated', 'direct'] as const) test(`selected Pi file adapter uses whole ${mode} operations`,
    { timeout: 60_000 }, async () => {
    const root = await mkdtemp(join(tmpdir(), `dope-pi-native-${mode}-`));
    let workspace: ExecutionWorkspace | undefined;
    try {
        await mkdir(join(root, 'src'));
        await writeFile(join(root, 'src', 'base.txt'), '\ufeffone\r\ntwo\r\n');
        await writeFile(join(root, 'src', 'sensitive.txt'), 'api_key=fixture-only-value\n');
        await exec('git', ['init', '-q', root]);
        await exec('git', ['add', 'src/base.txt', 'src/sensitive.txt'], { cwd: root });
        await exec('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'fixture'], { cwd: root });
        const head = (await exec('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout.trim();
        workspace = await ExecutionWorkspace.create(root);
        const taskId = 'pi-native-task', runId = 'pi-native-run';
        const grant = createDefaultExecutionGrant({ id: 'pi-native-grant', revision: 0, taskId,
            acceptedAt: new Date().toISOString(), toolSelection: makeWorkToolSelection({
                projectUri: pathToFileURL(root).href, taskId, grantRevision: 0,
                connectionId: 'local', modelId: 'model', grantId: 'pi-native-grant',
                executionMode: mode }, ['read', 'ls', 'write', 'edit']) });
        const journal = mode === 'direct' ? await DirectWorkJournal.create(root, head, taskId, runId, grant) : undefined;
        if (journal) workspace.bindDirectBasis(journal);
        const request: any = { projectRoot: root, executionRoot: workspace.root, executionMode: mode,
            grant, taskId, runId, connectionId: 'local', registrationId: 'local', modelId: 'model',
            prompt: 'Edit source', onEvent() {} };
        const direct = journal ? { journal, unsaved: async () => false, refresh: async () => true } : undefined;
        const call = (operation: any, req = request, signal = new AbortController().signal) =>
            brokerPiFileOperation(req, workspace!, direct, operation, signal);
        if (direct) {
            const unsaved = await brokerPiFileOperation(request, workspace, { ...direct,
                unsaved: async () => true }, { id: 'buffer', kind: 'write', path: 'src/base.txt',
                content: 'replacement\n' }, new AbortController().signal);
            assert.equal(unsaved.status, 'failed');
            assert.match(unsaved.output, /^SOURCE_CONFLICT:/);
            assert.equal(await readFile(join(root, 'src/base.txt'), 'utf8'), '\ufeffone\r\ntwo\r\n');
        }
        assert.match((await call({ id: 'r1', kind: 'read', path: 'src/base.txt' })).output, /one\r\ntwo/);
        assert.equal((await call({ id: 'r2', kind: 'read', path: 'src/sensitive.txt' })).status, 'denied');
        assert.match((await call({ id: 'missing', kind: 'read', path: 'src/missing.txt' })).output,
            /^MISSING_FILE:/);
        assert.match((await call({ id: 'missing-dir', kind: 'ls', path: 'absent' })).output,
            /^MISSING_DIRECTORY:/);
        assert.match((await call({ id: 'l1', kind: 'ls', path: 'src' })).output, /base\.txt/);
        assert.equal((await call({ id: 'w1', kind: 'write', path: 'new/deep.txt', content: 'first\n' })).status,
            'completed');
        assert.equal((await call({ id: 'w2', kind: 'write', path: 'new/deep.txt', content: 'second\n' })).status,
            'completed');
        assert.equal((await call({ id: 'e1', kind: 'edit', path: 'new/deep.txt', edits: [
            { oldText: 'second', newText: 'third' }] })).status, 'completed');
        assert.equal(await readFile(join(workspace.root, 'new/deep.txt'), 'utf8'), 'third\n');
        assert.equal((await call({ id: 'e2', kind: 'edit', path: 'src/base.txt', edits: [
            { oldText: 'one\ntwo', newText: 'red\nblue' }] })).status, 'completed');
        assert.equal(await readFile(join(workspace.root, 'src/base.txt'), 'utf8'), '\ufeffred\r\nblue\r\n');
        assert.equal((await call({ id: 'bad1', kind: 'edit', path: 'src/base.txt', edits: [
            { oldText: 'absent', newText: 'x' }] })).status, 'failed');
        assert.match((await call({ id: 'bad1-feedback', kind: 'edit', path: 'src/base.txt', edits: [
            { oldText: 'absent', newText: 'x' }] })).output, /^EDIT_MATCH_CONFLICT:/);
        if (mode === 'isolated') {
            assert.equal((await brokerIsolatedFileOperation(request, workspace, { kind: 'write',
                path: 'src/base.txt', content: 'x', expectedSourceHash: null })).output, 'EXISTING_TARGET');
            assert.equal((await brokerIsolatedFileOperation(request, workspace, { kind: 'write',
                path: 'src/base.txt', content: 'x', expectedSourceHash: '0'.repeat(64) })).output, 'STALE_SOURCE');
        }
        assert.equal((await call({ id: 'bad2', kind: 'write', path: '.git/config', content: 'x' })).status,
            'denied');
        await symlink('/tmp', join(workspace.root, 'src', 'escape'));
        assert.notEqual((await call({ id: 'symlink', kind: 'write', path: 'src/escape/foreign.txt',
            content: 'x' })).status, 'completed');
        await rm(join(workspace.root, 'src', 'escape'));
        assert.equal((await call({ id: 'stale', kind: 'write', path: 'new/stale.txt', content: 'x' },
            { ...request, executionRoot: `${workspace.root}-stale` })).status, 'denied');
        assert.equal((await call({ id: 'bad3', kind: 'write', path: '../escape', content: 'x' })).status,
            'denied');
        assert.equal((await call({ id: 'bad4', kind: 'write', path: 'huge/file', content: 'x'.repeat(65537) })).status,
            'denied');
        assert.equal((await call({ id: 'unselected', kind: 'write', path: 'new/other.txt', content: 'x' },
            { ...request, grant: { ...grant, toolSelection: { ...grant.toolSelection,
                tools: grant.toolSelection!.tools.filter(tool => tool.id !== 'write') } } })).status, 'denied');
        const forged = { id: 'forged', kind: 'write', path: 'new/forged.txt', content: 'x' };
        for (const selection of [
            { ...grant.toolSelection, grantId: 'other-grant' },
            { ...grant.toolSelection, executionMode: mode === 'direct' ? 'isolated' : 'direct' },
            { ...grant.toolSelection, tools: grant.toolSelection!.tools.map(tool =>
                tool.id === 'write' ? { ...tool, schemaHash: '0'.repeat(64) } : tool) }
        ]) assert.equal((await call(forged, { ...request, grant: { ...grant,
            toolSelection: selection } })).status, 'denied');
        assert.equal(await readFile(join(workspace.root, 'new/forged.txt'), 'utf8').catch(() => ''), '');
        const aborted = new AbortController(); aborted.abort();
        assert.equal((await call({ id: 'stopped', kind: 'write', path: 'stopped/file', content: 'x' },
            request, aborted.signal)).status, 'cancelled');
        assert.equal(await readFile(join(root, 'new/deep.txt'), 'utf8').catch(() => ''),
            mode === 'direct' ? 'third\n' : '');
        if (journal) assert.equal(journal.changes.filter(change => change.result === 'completed').length, 4);
        const competing = mode === 'direct' ? join(root, 'src/base.txt') :
            join(workspace.root, 'src/base.txt');
        await writeFile(competing, 'owner replacement\n');
        assert.notEqual((await call({ id: 'race', kind: 'edit', path: 'src/base.txt', edits: [
            { oldText: 'red', newText: 'green' }] })).status, 'completed');
        assert.equal(await readFile(competing, 'utf8'), 'owner replacement\n');
    } finally { await workspace?.dispose(); await rm(root, { recursive: true, force: true }); }
});

test('attempt 23 exact engineInit edit reaches the Direct Work broker', { timeout: 60_000 }, async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-attempt-23-edit-'));
    let workspace: ExecutionWorkspace | undefined;
    const original = 'engineInit(gameInit, gameUpdate, gameUpdatePost, gameRender, gameRenderPost);';
    const replacement = "engineInit(gameInit, gameUpdate, gameUpdatePost, gameRender, gameRenderPost, ['assets/sprites/background.png']);";
    try {
        await mkdir(join(root, 'game'));
        await writeFile(join(root, 'game/game.js'), `${original}\n`);
        await exec('git', ['init', '-q', root]);
        await exec('git', ['add', 'game/game.js'], { cwd: root });
        await exec('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'fixture'], { cwd: root });
        const head = (await exec('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout.trim();
        workspace = await ExecutionWorkspace.create(root);
        const taskId = 'attempt-23-task', runId = 'attempt-23-run';
        const grant = createDefaultExecutionGrant({ id: 'attempt-23-grant', revision: 1, taskId,
            acceptedAt: new Date().toISOString(), toolSelection: makeWorkToolSelection({
                projectUri: pathToFileURL(root).href, taskId, grantRevision: 1,
                connectionId: 'local', modelId: 'model', grantId: 'attempt-23-grant',
                executionMode: 'direct' }, ['read', 'ls', 'write', 'edit']) });
        const journal = await DirectWorkJournal.create(root, head, taskId, runId, grant);
        workspace.bindDirectBasis(journal);
        const request: any = { projectRoot: root, executionRoot: workspace.root, executionMode: 'direct',
            grant, taskId, runId, connectionId: 'local', registrationId: 'local', modelId: 'model',
            prompt: 'Edit game source', onEvent() {} };
        const direct = { journal, unsaved: async () => false, refresh: async () => true };
        const call = (id: string, oldText: string, req = request) => brokerPiFileOperation(req, workspace!, direct,
            { id, kind: 'edit', path: 'game/game.js', edits: [{ oldText, newText: replacement }] },
            new AbortController().signal);
        const malformed = await call('pi-14', 'gameRender and gameRenderPost');
        assert.equal(malformed.status, 'failed');
        assert.match(malformed.output, /^EDIT_MATCH_CONFLICT:/);
        assert.equal(journal.changes.length, 0);
        const unchanged = async () => {
            assert.equal(journal.changes.length, 0);
            assert.equal(await readFile(join(root, 'game/game.js'), 'utf8'), `${original}\n`);
            assert.equal(await readFile(join(workspace!.root, 'game/game.js'), 'utf8'), `${original}\n`);
        };
        await unchanged();
        const denied = await call('stale', original, { ...request, executionRoot: `${workspace.root}-stale` });
        assert.equal(denied.status, 'denied');
        assert.match(denied.output, /^DIRECT_BINDING_CHANGED:/);
        await unchanged();
        const noOwner = await brokerPiFileOperation(request, workspace, undefined,
            { id: 'no-owner', kind: 'edit', path: 'game/game.js', edits: [
                { oldText: original, newText: replacement }] }, new AbortController().signal);
        assert.equal(noOwner.status, 'denied');
        assert.match(noOwner.output, /^DIRECT_OWNER_UNAVAILABLE:/);
        await unchanged();
        const badGrant = await call('bad-grant', original, { ...request, grant: { ...grant,
            toolSelection: { ...grant.toolSelection, grantId: 'other' } } });
        assert.equal(badGrant.status, 'denied');
        assert.match(badGrant.output, /^FILE_AUTHORITY_CHANGED:/);
        await unchanged();
        const staleRun = await call('stale-run', original, { ...request, runId: 'other-run' });
        assert.equal(staleRun.status, 'denied');
        assert.match(staleRun.output, /^FILE_AUTHORITY_CHANGED:/);
        await unchanged();
        const scoped = await call('scoped', original, { ...request, reservedPaths: ['game/game.js'] });
        assert.equal(scoped.status, 'denied');
        assert.match(scoped.output, /^FILE_PATH_DENIED:/);
        await unchanged();
        const malformedInput = await brokerPiFileOperation(request, workspace, direct,
            { id: 'malformed', kind: 'edit', path: 'game/game.js' } as any,
            new AbortController().signal);
        assert.equal(malformedInput.status, 'denied');
        assert.match(malformedInput.output, /^FILE_OPERATION_INVALID:/);
        await unchanged();
        const emptyEdits = await brokerPiFileOperation(request, workspace, direct,
            { id: 'empty-edits', kind: 'edit', path: 'game/game.js', edits: [] },
            new AbortController().signal);
        assert.equal(emptyEdits.status, 'denied');
        assert.match(emptyEdits.output, /^FILE_OPERATION_INVALID:/);
        await unchanged();
        const badPath = await brokerPiFileOperation(request, workspace, direct,
            { id: 'bad-path', kind: 'edit', path: '../escape', edits: [
                { oldText: original, newText: replacement }] }, new AbortController().signal);
        assert.equal(badPath.status, 'denied');
        assert.match(badPath.output, /^UNSAFE_CANDIDATE_PATH:/);
        await unchanged();
        await symlink('/tmp', join(workspace.root, 'game/escape'));
        const symlinkPath = await brokerPiFileOperation(request, workspace, direct,
            { id: 'symlink-path', kind: 'edit', path: 'game/escape/file.js', edits: [
                { oldText: original, newText: replacement }] }, new AbortController().signal);
        assert.equal(symlinkPath.status, 'denied');
        assert.match(symlinkPath.output, /^UNSAFE_CANDIDATE_PATH:/);
        await rm(join(workspace.root, 'game/escape'));
        await unchanged();
        const stopped = new AbortController(); stopped.abort();
        const cancelled = await brokerPiFileOperation(request, workspace, direct,
            { id: 'cancelled', kind: 'edit', path: 'game/game.js', edits: [
                { oldText: original, newText: replacement }] }, stopped.signal);
        assert.equal(cancelled.status, 'cancelled');
        assert.match(cancelled.output, /^WORK_STOPPED:/);
        await unchanged();
        const guardFailure = await brokerPiFileOperation(request, workspace, { ...direct,
            unsaved: async () => { throw new Error('secret editor path /private/file'); } },
        { id: 'guard', kind: 'edit', path: 'game/game.js', edits: [
            { oldText: original, newText: replacement }] }, new AbortController().signal);
        assert.equal(guardFailure.status, 'denied');
        assert.match(guardFailure.output, /^EDITOR_GUARD_UNAVAILABLE:/);
        assert.doesNotMatch(guardFailure.output, /secret|\/private/);
        await unchanged();
        const active = journal.assertActive.bind(journal);
        (journal as any).assertActive = async () => { throw new Error('Direct Work source identity changed'); };
        const staleSource = await call('stale-source', original);
        (journal as any).assertActive = active;
        assert.equal(staleSource.status, 'denied');
        assert.match(staleSource.output, /^SOURCE_AUTHORITY_CHANGED:/);
        await unchanged();
        (journal as any).assertActive = async () => { throw new Error('Direct Work journal requires reconciliation'); };
        const pendingJournal = await call('pending-journal', original);
        (journal as any).assertActive = active;
        assert.equal(pendingJournal.status, 'denied');
        assert.match(pendingJournal.output, /^JOURNAL_RECONCILE_REQUIRED:/);
        await unchanged();
        const locked = await brokerPiFileOperation(request, workspace, { ...direct,
            journal: { ...journal, changes: journal.changes, matches: journal.matches.bind(journal),
                exactEdit: async () => { throw new Error('CHANGE_LOCKED: /private/secret'); } } as any },
        { id: 'locked', kind: 'edit', path: 'game/game.js', edits: [
            { oldText: original, newText: replacement }] }, new AbortController().signal);
        assert.equal(locked.status, 'denied');
        assert.match(locked.output, /^CHANGE_LOCKED:/);
        assert.doesNotMatch(locked.output, /\/private|secret/);
        await unchanged();
        const unknown = await brokerPiFileOperation(request, workspace, { ...direct,
            journal: { ...journal, changes: journal.changes, matches: journal.matches.bind(journal),
                exactEdit: async () => { throw new Error('secret unknown failure /private/file'); } } as any },
        { id: 'unknown', kind: 'edit', path: 'game/game.js', edits: [
            { oldText: original, newText: replacement }] }, new AbortController().signal);
        assert.equal(unknown.status, 'denied');
        assert.match(unknown.output, /^DIRECT_OPERATION_REVIEW_REQUIRED:/);
        assert.doesNotMatch(unknown.output, /secret|\/private/);
        await unchanged();
        const result = await call('pi-12', original);
        assert.equal(result.status, 'completed', JSON.stringify(result));
        assert.match(result.output, /^Successfully edited game\/game\.js/);
        assert.equal(journal.changes.filter(change => change.result === 'completed').length, 1);
        assert.equal(await readFile(join(root, 'game/game.js'), 'utf8'), `${replacement}\n`);
        assert.equal(await readFile(join(workspace.root, 'game/game.js'), 'utf8'), `${replacement}\n`);
        const appliedWithoutMirror = await brokerPiFileOperation(request, workspace, { ...direct,
            journal: { ...journal, changes: journal.changes, matches: journal.matches.bind(journal),
                exactEdit: async (...args: any[]) => {
                    const change = await (journal.exactEdit as any)(...args);
                    await rm(join(workspace!.root, 'game/game.js'));
                    await symlink('/tmp', join(workspace!.root, 'game/game.js'));
                    return change;
                } } as any },
        { id: 'mirror', kind: 'edit', path: 'game/game.js', edits: [
            { oldText: replacement, newText: original }] }, new AbortController().signal);
        assert.equal(appliedWithoutMirror.status, 'failed');
        assert.match(appliedWithoutMirror.output, /^APPLIED_REVIEW_REQUIRED:/);
        assert.equal(journal.changes.filter(change => change.result === 'completed').length, 2);
        assert.equal(await readFile(join(root, 'game/game.js'), 'utf8'), `${original}\n`);
    } finally { await workspace?.dispose(); await rm(root, { recursive: true, force: true }); }
});
