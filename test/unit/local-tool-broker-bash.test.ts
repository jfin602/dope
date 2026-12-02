import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { createDefaultExecutionGrant, parseExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { ExecutionWorkspace } from '../../packages/agent-core/lib/node/execution-workspace.js';
import { brokerLocalBash, recoverLocalBashCall } from '../../packages/agent-core/lib/node/local-tool-broker.js';
import { ChangeLockAuthority } from '../../packages/agent-core/lib/node/change-lock-authority.js';

const execute = promisify(execFile);

test('bounded Bash broker uses one result and only disposable writable views', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-bash-broker-test-'));
    const project = join(parent, 'project');
    let workspace: ExecutionWorkspace | undefined;
    try {
        await execute('git', ['clone', '--no-local', '--quiet', '--', resolve('.'), project]);
        workspace = await ExecutionWorkspace.create(project);
        const selection = makeWorkToolSelection({ projectUri: pathToFileURL(project).toString(),
            taskId: 'bash-task', grantRevision: 0, connectionId: 'local', modelId: 'model',
            grantId: 'bash-grant', executionMode: 'isolated' }, ['bash']);
        const grant = createDefaultExecutionGrant({ id: 'bash-grant', revision: 0,
            taskId: 'bash-task', acceptedAt: new Date().toISOString(), toolSelection: selection });
        const request = { projectRoot: project, executionRoot: workspace.root, grant,
            taskId: 'bash-task', executionMode: 'isolated' as const, connectionId: 'local',
            registrationId: 'local', modelId: 'model', prompt: '', onEvent() {} };
        let index = 0;
        const run = (command: string, view: 'investigate' | 'test' | 'build' = 'investigate',
            signal?: AbortSignal) => brokerLocalBash(request, workspace!, `call-${++index}`,
                { command }, view, signal);

        const read = await run('pwd; sh -c "rg --files | head -1"');
        assert.equal(read.status, 'completed', read.output);
        assert.match(read.output, /\/work/u);
        assert.equal(read.receipt.status, 'completed');
        assert.equal(read.receipt.outputSha256.length, 64);
        const both = await run('printf stdout; printf stderr >&2');
        assert.equal(both.stdout, 'stdout');
        assert.equal(both.stderr, 'stderr');
        assert.match(both.output, /stdout:[\s\S]*stdout[\s\S]*stderr:[\s\S]*stderr/u);
        assert.equal(both.piResult.output, both.output);
        assert.equal(both.piResult.exit_code, 0);
        assert.equal(Object.hasOwn(both.piResult, 'full_output_path'), false);
        const redacted = await run("printf 'token=privatevalue'");
        assert.doesNotMatch(redacted.output, /privatevalue/u);
        assert.match(redacted.output, /\[redacted\]/u);
        assert.equal((await run('echo no > /work/denied')).status, 'failed');
        assert.equal((await run("sh -c 'echo no > /work/child-denied'")).status, 'failed');

        const canonical = join(project, 'README.md');
        const before = await readFile(canonical);
        const candidateHash = await workspace.fingerprint();
        const built = await run('echo scratch > /work/built; sh -c "cat /work/built"', 'build');
        assert.equal(built.status, 'completed', built.output);
        assert.match(built.output, /scratch/u);
        assert.equal(await workspace.fingerprint(), candidateHash);
        assert.equal(await readFile(canonical).then(() => true), true);
        assert.deepEqual(await readFile(canonical), before);
        assert.equal(await readFile(join(workspace.root, 'built')).then(() => true).catch(() => false), false);
        assert.equal(await readFile(join(workspace.root, 'child-denied')).then(() => true).catch(() => false), false);

        await writeFile(join(workspace.root, '.env'), 'private token');
        await mkdir(join(workspace.root, 'secrets'));
        await writeFile(join(workspace.root, 'secrets', 'token'), 'private');
        const outside = join(parent, 'outside');
        await writeFile(outside, 'outside');
        const denied = await run(`python3 -c 'import os,socket,pathlib,subprocess
def check(fn):
 try: fn(); print("BAD")
 except (OSError,PermissionError): print("denied")
check(lambda: pathlib.Path("/work/.env").read_text())
check(lambda: pathlib.Path("/work/secrets/token").read_text())
check(lambda: pathlib.Path("${outside}").write_text("bad"))
check(lambda: socket.socket())
check(lambda: pathlib.Path("/work/.git/config").write_text("bad"))
assert subprocess.run(["git","config","--local","x.y","z"]).returncode != 0'`, 'test');
        assert.equal(denied.status, 'completed', denied.output);
        assert.doesNotMatch(denied.output, /BAD/u);
        assert.equal(await readFile(outside, 'utf8'), 'outside');

        const directSelection = makeWorkToolSelection({ projectUri: pathToFileURL(project).toString(),
            taskId: 'bash-task', grantRevision: 0, connectionId: 'local', modelId: 'model',
            grantId: 'bash-direct-grant', executionMode: 'direct' }, ['bash']);
        const directGrant = createDefaultExecutionGrant({ id: 'bash-direct-grant', revision: 0,
            taskId: 'bash-task', acceptedAt: new Date().toISOString(), toolSelection: directSelection });
        const directRequest = { ...request, grant: directGrant, executionMode: 'direct' as const };
        const directRead = await brokerLocalBash(directRequest, workspace, 'direct-read',
            { command: 'cat README.md' }, 'investigate');
        assert.equal(directRead.status, 'completed', directRead.output);
        const directDenied = await brokerLocalBash(directRequest, workspace, 'direct-denied',
            { command: 'touch /work/direct-denied' }, 'investigate');
        assert.equal(directDenied.status, 'failed');
        const directTest = await brokerLocalBash(directRequest, workspace, 'direct-test',
            { command: 'printf test > /work/disposable-only; cat /work/disposable-only' }, 'test');
        assert.equal(directTest.status, 'completed', directTest.output);
        assert.match(directTest.output, /stdout:\n?test/);
        assert.equal(await readFile(join(project, 'direct-denied')).then(() => true).catch(() => false), false);
        assert.equal(await readFile(join(project, 'disposable-only')).then(() => true).catch(() => false), false);

        const locks = new ChangeLockAuthority();
        await locks.setExplicit(project, 'README.md', true, 0);
        const protectedBefore = await stat(canonical);
        const lockedProcess = await run(`python3 - <<'PY'
import pathlib,subprocess
w=pathlib.Path('/work')
def denied(fn):
 try: fn(); raise AssertionError('protected input changed')
 except OSError: pass
denied(lambda: (w/'README.md').write_text('bad'))
denied(lambda: (w/'README.md').unlink())
denied(lambda: (w/'README.md').rename(w/'moved'))
assert subprocess.run(['sh','-c','echo bad > /work/README.md']).returncode != 0
assert (w/'README.md').read_bytes()
pathlib.Path('/tmp/authorized-output').write_text('ok')
assert pathlib.Path('/tmp/authorized-output').read_text()=='ok'
print('lock enforced')
PY`, 'test');
        assert.equal(lockedProcess.status, 'completed', lockedProcess.output);
        assert.match(lockedProcess.output, /lock enforced/);
        assert.deepEqual(await readFile(canonical), before);
        const protectedAfter = await stat(canonical);
        assert.equal(protectedAfter.ino, protectedBefore.ino);
        assert.equal(protectedAfter.mtimeMs, protectedBefore.mtimeMs);
        assert.equal(protectedAfter.ctimeMs, protectedBefore.ctimeMs);
        await locks.setExplicit(project, 'README.md', false, 1);
        const pending = run('printf ready; sleep 5', 'test');
        const marker = join(workspace.root, '..', 'bash-journal', `call-${index}.stdout`);
        let ready = false;
        for (let attempt = 0; attempt < 300; attempt++) {
            if ((await readFile(marker, 'utf8').catch(() => '')).includes('ready')) { ready = true; break; }
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        assert.equal(ready, true);
        await assert.rejects(locks.setExplicit(project, 'README.md', true, 2), /CHANGE_LOCK_WORK_ACTIVE/);
        const lockStopped = await pending;
        assert.equal(lockStopped.status, 'completed', lockStopped.output);
        await locks.setExplicit(project, 'README.md', true, 2);
        await locks.setExplicit(project, 'README.md', false, 3);

        const flooded = await run("python3 -c 'print(\"😀\" * 30000)'");
        assert.equal(flooded.status, 'completed', flooded.output);
        assert.equal(flooded.receipt.truncated, true);
        assert.equal(flooded.piResult.truncated, true);
        assert.ok(Buffer.byteLength(flooded.output, 'utf8') <= 32768);
        assert.equal(flooded.output.includes('\uFFFD'), false);
        assert.ok(flooded.output.split('\n').length < 2000);
        const { createBashTool } = await import(
            '../../packages/pi-runtime/node_modules/@earendil-works/pi-coding-agent/dist/core/tools/bash.js');
        const pi = createBashTool('/dope-broker-only', { exposeSessionEnvironment: false,
            operations: { exec: async (_command, _cwd, options) => {
                options.onData(Buffer.from(flooded.output));
                return { exitCode: flooded.exitCode };
            } } });
        const piResponse = await pi.execute('pi-check', { command: 'brokered' },
            new AbortController().signal);
        assert.equal(piResponse.structuredContent?.output, flooded.output);
        assert.equal(piResponse.structuredContent?.truncated, false);
        assert.equal(piResponse.details?.fullOutputPath, undefined);
        const timeout = await brokerLocalBash(request, workspace, `call-${++index}`,
            { command: 'sleep 2', timeout: 0.1 }, 'investigate');
        assert.equal(timeout.status, 'failed');
        assert.equal(timeout.timedOut, true);
        assert.equal(timeout.receipt.code, 'TIMEOUT');
        const abort = new AbortController();
        setTimeout(() => abort.abort(), 150);
        const stopped = await run('sh -c "sleep 2; echo bad > /work/late"', 'build', abort.signal);
        assert.equal(stopped.status, 'cancelled');
        assert.equal(stopped.receipt.code, 'CANCELLED');
        assert.equal(await readFile(join(workspace.root, 'late')).then(() => true).catch(() => false), false);

        const replay = await brokerLocalBash(request, workspace, 'call-1',
            { command: 'echo SHOULD_NOT_RUN > /work/replayed' }, 'build');
        assert.equal(replay.receipt.code, 'CALL_REPLAY');
        const journal = join(workspace.root, '..', 'bash-journal');
        await writeFile(join(journal, 'call-crashed'), '{"callId":"call-crashed","status":"started"}');
        await writeFile(join(journal, 'call-crashed.stdout'), 'x'.repeat(500));
        assert.deepEqual(await recoverLocalBashCall(workspace, 'call-crashed'),
            { receipt: { callId: 'call-crashed', status: 'uncertain', code: 'INTERRUPTED_UNCERTAIN' },
                stdout: 'x'.repeat(244) + '\n[capture boundary omitted]', stderr: '' });
        const crashed = await brokerLocalBash(request, workspace, 'call-crashed',
            { command: 'echo SHOULD_NOT_RUN > /work/replayed' }, 'build');
        assert.equal(crashed.receipt.code, 'CALL_REPLAY');
        assert.equal(await readFile(join(workspace.root, 'replayed')).then(() => true).catch(() => false), false);
        const saved = JSON.parse(await readFile(join(journal, 'call-2'), 'utf8'));
        assert.equal(saved.receipt.outputSha256, both.receipt.outputSha256);
        assert.equal(saved.output, both.output);
        assert.equal(await readFile(join(journal, 'call-2.stdout'), 'utf8'), 'stdout');
        assert.equal(await readFile(join(journal, 'call-2.stderr'), 'utf8'), 'stderr');
        assert.deepEqual(await recoverLocalBashCall(workspace, 'call-2'), both);

        assert.equal((await brokerLocalBash({ ...request, taskId: 'forged' }, workspace, 'forged-1',
            { command: 'echo bad' }, 'investigate')).status, 'denied');
        assert.equal((await brokerLocalBash({ ...request, modelId: 'forged' }, workspace, 'forged-2',
            { command: 'echo bad' }, 'investigate')).status, 'denied');
        assert.equal((await brokerLocalBash({ ...request, executionRoot: project }, workspace, 'forged-3',
            { command: 'echo bad' }, 'investigate')).status, 'denied');
        assert.equal((await brokerLocalBash({ ...request, grant: { ...grant, revision: 1 } }, workspace,
            'stale-grant', { command: 'echo bad' }, 'investigate')).status, 'denied');
        const noBuild = parseExecutionGrant({ ...grant,
            permissions: { ...grant.permissions, 'workspace-build': false } });
        assert.equal((await brokerLocalBash({ ...request, grant: noBuild }, workspace,
            'no-build', { command: 'echo bad' }, 'build')).status, 'denied');
        const unselected = makeWorkToolSelection({ projectUri: pathToFileURL(project).toString(),
            taskId: 'bash-task', grantRevision: 0, connectionId: 'local', modelId: 'model',
            grantId: 'bash-grant', executionMode: 'isolated' }, ['read']);
        const unselectedGrant = createDefaultExecutionGrant({ id: 'bash-grant', revision: 0,
            taskId: 'bash-task', acceptedAt: new Date().toISOString(), toolSelection: unselected });
        assert.equal((await brokerLocalBash({ ...request, grant: unselectedGrant }, workspace,
            'unselected', { command: 'echo bad' }, 'investigate')).status, 'denied');
        assert.throws(() => parseExecutionGrant({ ...grant, revision: 1 }),
            /selection does not match grant/u);
        await writeFile(canonical, 'drift');
        const drift = await brokerLocalBash(request, workspace, 'drift',
            { command: 'echo SHOULD_NOT_RUN' }, 'investigate');
        assert.equal(drift.status, 'denied');
    } finally {
        if (workspace) await workspace.dispose();
        await rm(parent, { recursive: true, force: true });
    }
});
