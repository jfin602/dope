import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { link, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CandidateValidationRunner } from '../../packages/agent-core/lib/node/candidate-validation.js';
import { fingerprintCandidate } from '../../packages/agent-core/lib/node/execution-workspace.js';
import { parseValidationResult } from '../../packages/agent-core/lib/index.js';
import { ChangeLockAuthority } from '../../packages/agent-core/lib/node/change-lock-authority.js';

const execute = promisify(execFile);

async function fixture(work: (root: string) => Promise<void>): Promise<void> {
    const root = await mkdtemp(join(tmpdir(), 'dope-validation-test-'));
    try { await work(root); }
    finally { await rm(root, { recursive: true, force: true }); }
}

async function run(root: string, command: string, controller = new AbortController(),
    runner = new CandidateValidationRunner(), timeoutMs?: number) {
    const candidateFingerprint = await fingerprintCandidate(root);
    let persisted: any;
    const result = await runner.run({ projectRoot: root, candidateRoot: root, candidateFingerprint,
        target: { kind: 'test', label: 'focused', command }, signal: controller.signal, timeoutMs },
    async evidence => { persisted = parseValidationResult(evidence); });
    assert.deepEqual(result, persisted);
    assert.equal(await fingerprintCandidate(root), candidateFingerprint);
    return result;
}

test('private temp, hard-coded /tmp, loopback and candidate copy are isolated', async () => fixture(async root => {
    const hostSentinel = join(tmpdir(), `dope-host-temp-${process.pid}`);
    const secretPath = join(process.env.HOME!, `dope-private-${process.pid}`);
    const authoritative = join(root, 'authoritative.txt');
    const hostServer = spawn('python3', ['-u', '-c',
        "import socket,time; s=socket.socket(); s.bind(('127.0.0.1',0)); s.listen(1); print(s.getsockname()[1],flush=True); time.sleep(30)"],
    { stdio: ['ignore', 'pipe', 'ignore'] });
    const hostPort = await new Promise<number | undefined>((resolve, reject) => {
        hostServer.stdout!.once('data', chunk => resolve(Number(String(chunk).trim())));
        hostServer.once('error', reject);
        hostServer.once('close', () => resolve(undefined));
    });
    assert.ok(hostPort && Number.isSafeInteger(hostPort), 'host loopback listener must be available for this negative');
    await writeFile(hostSentinel, 'private');
    await writeFile(authoritative, 'original');
    try {
        const script = `import os,pathlib,socket\n` +
            `assert not pathlib.Path(${JSON.stringify(hostSentinel)}).exists()\n` +
            `assert not pathlib.Path(${JSON.stringify(secretPath)}).exists()\n` +
            `assert not pathlib.Path(${JSON.stringify(authoritative)}).exists()\n` +
            `assert os.getenv('HOME')=='/home/validation' and os.getenv('TMPDIR')=='/tmp'\n` +
            `pathlib.Path('/tmp/private-file').write_text('ok')\n` +
            `pathlib.Path('/tmp/via-env').write_text('ok')\n` +
            `pathlib.Path('build-output.txt').write_text('disposable')\n` +
            `try: server=socket.socket(); server.bind(('127.0.0.1',0)); server.listen(1)\n` +
            `except OSError: server=None\n` +
            `if server:\n` +
            ` try:\n` +
            `  client=socket.create_connection(('127.0.0.1',server.getsockname()[1]),1)\n` +
            ` except OSError: pass  # An isolated namespace may have no configured loopback.\n` +
            ` else: client.close(); server.accept()[0].close()\n` +
            ` server.close()\n` +
            `for address in [${hostPort === undefined ? '' : `('127.0.0.1',${hostPort}),`}('1.1.1.1',443),('192.168.1.1',80)]:\n` +
            ` try: socket.create_connection(address,1); raise AssertionError('outside connection allowed')\n` +
            ` except OSError: pass\n`;
        await writeFile(join(root, 'probe.py'), script);
        const result = await run(root, 'python3 probe.py');
        assert.equal(result.status, 'passed', result.stderr);
        assert.equal(result.exitCode, 0);
        assert.equal(await readFile(authoritative, 'utf8'), 'original');
        await assert.rejects(readFile(join(root, 'build-output.txt')), { code: 'ENOENT' });
        assert.equal(await readFile(hostSentinel, 'utf8'), 'private');
    } finally {
        if (hostServer.exitCode === null) {
            hostServer.kill('SIGKILL');
            await new Promise<void>(resolve => hostServer.once('close', () => resolve()));
        }
        await rm(hostSentinel, { force: true });
    }
}));

test('validation records pass/fail, bounded output, cancellation and infrastructure failure', async () => fixture(async root => {
    await writeFile(join(root, 'pass.cjs'), `process.stdout.write('x'.repeat(12000));process.stderr.write('y'.repeat(12000));`);
    const passed = await run(root, 'node pass.cjs');
    assert.equal(passed.status, 'passed');
    assert.ok((passed.stdout?.length ?? 0) <= 8192);
    assert.ok((passed.stderr?.length ?? 0) <= 8192);
    assert.match(passed.stdout ?? '', /truncated/);
    assert.match(passed.stderr ?? '', /truncated/);
    assert.equal(passed.stdoutTruncated, true);
    assert.equal(passed.stderrTruncated, true);
    await writeFile(join(root, 'fail.cjs'), 'process.exit(7)');
    const failed = await run(root, 'node fail.cjs');
    assert.equal(failed.status, 'failed');
    assert.equal(failed.exitCode, 7);
    await writeFile(join(root, 'wait.cjs'), `setInterval(()=>{},1000)`);
    const controller = new AbortController();
    const waiting = run(root, 'node wait.cjs', controller);
    setTimeout(() => controller.abort(), 500);
    const cancelled = await waiting;
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.reason, 'Validation cancelled');
    const timedOut = await run(root, 'node wait.cjs', new AbortController(),
        new CandidateValidationRunner(), 1000);
    assert.equal(timedOut.status, 'failed');
    assert.equal(timedOut.reason, 'Validation timed out');
    const unavailable = await run(root, 'node pass.cjs', new AbortController(),
        new CandidateValidationRunner('/missing-bwrap'));
    assert.equal(unavailable.status, 'not-started');
    assert.match(unavailable.reason ?? '', /infrastructure|namespace/);
}));

test('validation refuses a stale candidate fingerprint before running the target', async () => fixture(async root => {
    await writeFile(join(root, 'source.txt'), 'before');
    const stale = await fingerprintCandidate(root);
    await writeFile(join(root, 'source.txt'), 'after');
    const result = await new CandidateValidationRunner().run({ projectRoot: root, candidateRoot: root,
        candidateFingerprint: stale, target: { kind: 'test', label: 'stale',
            command: 'touch ran.txt' }, signal: new AbortController().signal }, async () => {});
    assert.equal(result.status, 'not-started');
    assert.equal(await readFile(join(root, 'source.txt'), 'utf8'), 'after');
    await assert.rejects(readFile(join(root, 'ran.txt')), { code: 'ENOENT' });
}));

test('validation reads original protected input and writes only separate output', async () => fixture(async root => {
    await writeFile(join(root, 'protected.txt'), 'original');
    const locks = new ChangeLockAuthority();
    await locks.setExplicit(root, 'protected.txt', true, 0);
    const result = await run(root, `set -e
test "$(cat protected.txt)" = original
if echo bad > protected.txt 2>/dev/null; then exit 21; fi
if rm protected.txt 2>/dev/null; then exit 22; fi
if mv protected.txt moved 2>/dev/null; then exit 23; fi
if sh -c 'echo bad > protected.txt' 2>/dev/null; then exit 24; fi
echo ok > /tmp/authorized-output
test "$(cat /tmp/authorized-output)" = ok
echo protected`);
    assert.equal(result.status, 'passed', result.stderr);
    assert.match(result.stdout ?? '', /protected/);
    await writeFile(join(root, 'check.test.cjs'), `const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');test('protected input',()=>{assert.equal(fs.readFileSync('protected.txt','utf8'),'original');
fs.writeFileSync('/tmp/test-output','ok');assert.equal(fs.readFileSync('/tmp/test-output','utf8'),'ok')});`);
    const nodeTest = await run(root, 'node --test check.test.cjs');
    assert.equal(nodeTest.status, 'passed', nodeTest.stderr);
    assert.match(nodeTest.stdout ?? '', /pass 1/);
    assert.equal(await readFile(join(root, 'protected.txt'), 'utf8'), 'original');
}));

test('validation denies locked folder replacement and future descendants', async () => fixture(async root => {
    await mkdir(join(root, 'tests'));
    await writeFile(join(root, 'tests', 'case.txt'), 'original');
    await new ChangeLockAuthority().setExplicit(root, 'tests', true, 0);
    const result = await run(root, `set -e
if echo bad > tests/case.txt 2>/dev/null; then exit 21; fi
if mkdir tests/new 2>/dev/null; then exit 23; fi
if mv tests moved 2>/dev/null; then exit 24; fi
if rm -rf tests 2>/dev/null; then exit 25; fi
test "$(cat tests/case.txt)" = original
echo protected`);
    assert.equal(result.status, 'passed', result.stderr);
    assert.equal(await readFile(join(root, 'tests', 'case.txt'), 'utf8'), 'original');
}));

test('validation fails closed on a hard-linked protected alias', async () => fixture(async root => {
    await writeFile(join(root, 'protected.txt'), 'original');
    await link(join(root, 'protected.txt'), join(root, 'alias.txt'));
    await new ChangeLockAuthority().setExplicit(root, 'protected.txt', true, 0);
    const result = await run(root, 'echo should-not-run');
    assert.equal(result.status, 'not-started');
    assert.equal(await readFile(join(root, 'alias.txt'), 'utf8'), 'original');
}));

test('lock changes are rejected while a validation process is active', async () => fixture(async root => {
    await writeFile(join(root, 'protected.txt'), 'original');
    const locks = new ChangeLockAuthority();
    const pending = run(root, 'sleep 1');
    await new Promise(resolve => setTimeout(resolve, 200));
    await assert.rejects(locks.setExplicit(root, 'protected.txt', true, 0), /CHANGE_LOCK_WORK_ACTIVE/);
    const result = await pending;
    assert.equal(result.status, 'passed');
    assert.equal((await locks.setExplicit(root, 'protected.txt', true, 0)).revision, 1);
    assert.equal(await readFile(join(root, 'protected.txt'), 'utf8'), 'original');
}));

test('cancelling validation reaps a long-lived child process', async () => fixture(async root => {
    const marker = `dope-val-${process.pid}`.slice(0, 15);
    await writeFile(join(root, 'child.cjs'), `const{spawn}=require('node:child_process');spawn('node',['-e',${JSON.stringify(
        `process.title=${JSON.stringify(marker)};setInterval(()=>{},1000)`)}],{stdio:'ignore'});setInterval(()=>{},1000)`);
    const controller = new AbortController();
    const pending = run(root, 'node child.cjs', controller);
    let observed = false;
    for (let attempt = 0; attempt < 50; attempt++) {
        const { stdout } = await execute('ps', ['-eo', 'comm=']);
        if (stdout.split('\n').includes(marker)) { observed = true; break; }
        await new Promise(resolve => setTimeout(resolve, 50));
    }
    controller.abort();
    const result = await pending;
    assert.equal(observed, true);
    assert.equal(result.status, 'cancelled');
    const { stdout } = await execute('ps', ['-eo', 'comm=']);
    assert.equal(stdout.split('\n').includes(marker), false);
}));
