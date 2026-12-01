import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, rm, writeFile, rename, symlink, readFile, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalMaskScanner, launchLocalSandboxedTool, preflightLocalToolSandbox } from
    '../../packages/agent-core/lib/node/local-tool-sandbox.js';

test('real Linux namespace preflight proves all denial canaries and workspace write', async () => {
    const prior = process.env.DOPE_PRIVATE_TOKEN;
    process.env.DOPE_PRIVATE_TOKEN = 'must-not-enter-sandbox';
    try {
        const result = await preflightLocalToolSandbox();
        assert.equal(result.available, true, result.reason);
        assert.match(result.evidence ?? '', /all-denials-and-workspace-write-proved/);
    } finally {
        if (prior === undefined) delete process.env.DOPE_PRIVATE_TOKEN;
        else process.env.DOPE_PRIVATE_TOKEN = prior;
    }
});

test('protected mounts resist child writes, rename, parent replacement and descendants', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-protected-mount-'));
    const root = join(parent, 'work');
    try {
        await mkdir(join(root, '.git'), { recursive: true });
        await mkdir(join(root, '.dope'));
        await mkdir(join(root, 'src'));
        await mkdir(join(root, 'tests'));
        await writeFile(join(root, 'src', 'test.txt'), 'original');
        await writeFile(join(root, 'tests', 'case.txt'), 'original');
        await symlink('src/test.txt', join(root, 'alias'));
        const script = `import pathlib,os,subprocess\n` +
            `w=pathlib.Path('/work')\n` +
            `def denied(fn):\n try: fn(); raise AssertionError('mutation allowed')\n except OSError: pass\n` +
            `denied(lambda: (w/'src/test.txt').write_text('bad'))\n` +
            `denied(lambda: (w/'alias').write_text('bad'))\n` +
            `denied(lambda: (w/'src/test.txt').unlink())\n` +
            `denied(lambda: (w/'src/test.txt').rename(w/'moved'))\n` +
            `denied(lambda: (w/'src').rename(w/'moved'))\n` +
            `denied(lambda: (w/'tests/new.txt').write_text('bad'))\n` +
            `denied(lambda: (w/'tests').rename(w/'moved-tests'))\n` +
            `p=subprocess.run(['sh','-c','echo bad > /work/src/test.txt']); assert p.returncode!=0\n` +
            `p=subprocess.run(['mount','-o','remount,rw','/work'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); assert p.returncode!=0\n` +
            `p=subprocess.run(['unshare','--user','--map-root-user','--mount','--','sh','-c','mount -o remount,rw /work'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); assert p.returncode!=0\n` +
            `assert (w/'src/test.txt').read_text()=='original'\n` +
            `pathlib.Path('/tmp/output').write_text('allowed')\n` +
            `assert pathlib.Path('/tmp/output').read_text()=='allowed'\nprint('protected')`;
        const result = await launchLocalSandboxedTool({ workspaceRoot: root,
            protectedPaths: ['src/test.txt', 'tests'] }, ['/usr/bin/python3', '-c', script]);
        assert.equal(result.exitCode, 0, result.stderr);
        assert.match(result.stdout, /protected/);
        assert.equal(await readFile(join(root, 'src', 'test.txt'), 'utf8'), 'original');
        assert.equal(await readFile(join(root, 'tests', 'case.txt'), 'utf8'), 'original');
        await assert.rejects(readFile(join(root, 'output')));
    } finally { await rm(parent, { recursive: true, force: true }); }
});

test('mask plan reuses unchanged listings and detects new private paths and replacement', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-mask-plan-'));
    const root = join(parent, 'work');
    try {
        await mkdir(join(root, '.git'), { recursive: true });
        await mkdir(join(root, '.dope'));
        await mkdir(join(root, 'node_modules'));
        await writeFile(join(root, 'public.txt'), 'public');
        const scan = createLocalMaskScanner();
        const first = await scan(root, true, true);
        assert.ok(first.entryWalks > 0);
        assert.equal((await scan(root, true, true)).entryWalks, 0);
        await writeFile(join(root, '.env'), 'hidden');
        const added = await scan(root, true, true);
        assert.ok(added.entryWalks > 0);
        assert.ok(added.masks.includes(join(root, '.env')));
        await writeFile(join(root, 'node_modules', 'secret.key'), 'hidden');
        assert.ok((await scan(root, true, true)).masks.includes(join(root, 'node_modules', 'secret.key')));
        await mkdir(join(root, 'node_modules', 'nested'));
        await writeFile(join(root, 'node_modules', 'nested', 'credentials.json'), 'hidden');
        assert.ok((await scan(root, true, true)).masks.includes(
            join(root, 'node_modules', 'nested', 'credentials.json')));
        await rename(join(root, 'node_modules', 'nested'), join(root, 'node_modules', 'old'));
        await symlink(parent, join(root, 'node_modules', 'nested'));
        const replaced = await scan(root, true, true);
        assert.ok(!replaced.masks.includes(join(root, 'node_modules', 'old', 'absent')));
        await rm(join(root, '.env'));
        await symlink(join(parent, 'outside'), join(root, '.env'));
        await assert.rejects(scan(root, true, true), /environment file is not a regular file/);
        await rename(root, join(parent, 'old-work'));
        await mkdir(root);
        await assert.rejects(scan(root, true, true), /workspace .git mount target missing/);
    } finally { await rm(parent, { recursive: true, force: true }); }
});

test('synthetic dependency with more than 100,000 ordinary entries retains protected masks', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-mask-large-'));
    const root = join(parent, 'work');
    try {
        await mkdir(join(root, '.git'), { recursive: true });
        await mkdir(join(root, '.dope'));
        await mkdir(join(root, 'node_modules'));
        await writeFile(join(root, 'public.txt'), 'approved');
        await writeFile(join(root, 'node_modules', 'secret.key'), 'hidden');
        const ordinary = Array.from({ length: 100_001 }, (_, index) => ({
            name: `file-${index}`, isDirectory: () => false, isFile: () => true,
            isSymbolicLink: () => false }));
        let reads = 0;
        const scan = createLocalMaskScanner(async directory => {
            reads++;
            if (directory === join(root, 'node_modules')) return [...ordinary, {
                name: 'secret.key', isDirectory: () => false, isFile: () => true,
                isSymbolicLink: () => false }];
            const { readdir } = await import('node:fs/promises');
            return readdir(directory, { withFileTypes: true });
        });
        const first = await scan(root, true, true);
        assert.ok(first.entryWalks > 100_000);
        assert.ok(first.masks.includes(join(root, 'node_modules', 'secret.key')));
        const second = await scan(root, true, true);
        assert.equal(second.entryWalks, 0);
        assert.equal(reads, 2);
        const approved = await launchLocalSandboxedTool({ workspaceRoot: root },
            ['/usr/bin/python3', '-c', "print(open('/work/public.txt').read())"]);
        assert.equal(approved.exitCode, 0, approved.stderr);
        assert.equal(approved.stdout.trim(), 'approved');
    } finally { await rm(parent, { recursive: true, force: true }); }
});

test('sandbox remasks command-created secrets and denies outside writes after cached reads', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-mask-live-'));
    const root = join(parent, 'work');
    const outside = join(parent, 'outside');
    try {
        await mkdir(join(root, '.git'), { recursive: true });
        await mkdir(join(root, '.dope'));
        await mkdir(join(root, 'node_modules'));
        await writeFile(join(root, 'public.txt'), 'public');
        await writeFile(outside, 'outside');
        const policy = { workspaceRoot: root };
        const inspect = `import pathlib\np=pathlib.Path('/work')\nassert (p/'public.txt').read_text()=='public'\n` +
            `for name in ('.git','.dope','.env','secret.txt','node_modules/credentials.json'):\n` +
            ` try: assert 'hidden' not in (p/name).read_text()\n except OSError: pass\n` +
            `try: (p/'escape').read_text(); raise AssertionError('escape readable')\nexcept OSError: pass\n` +
            `print('confined')`;
        assert.equal((await launchLocalSandboxedTool(policy, ['/usr/bin/python3', '-c', inspect])).exitCode, 0);
        const create = `import pathlib\np=pathlib.Path('/work')\n` +
            `(p/'.env').write_text('hidden')\n(p/'secret.txt').write_text('hidden')\n` +
            `(p/'node_modules/credentials.json').write_text('hidden')`;
        assert.equal((await launchLocalSandboxedTool(policy, ['/usr/bin/python3', '-c', create])).exitCode, 0);
        await symlink(outside, join(root, 'escape'));
        const result = await launchLocalSandboxedTool(policy, ['/usr/bin/python3', '-c', inspect]);
        assert.equal(result.exitCode, 0, result.stderr);
        assert.match(result.stdout, /confined/);
        assert.equal(await readFile(outside, 'utf8'), 'outside');
        const cancelled = new AbortController(); cancelled.abort();
        await assert.rejects(launchLocalSandboxedTool(policy, ['/bin/true'], 5000, cancelled.signal), /cancelled/);
        await assert.rejects(launchLocalSandboxedTool({ ...policy, bwrapExecutable: '/missing-dope-bwrap' },
            ['/bin/true']), /missing/);
    } finally { await rm(parent, { recursive: true, force: true }); }
});

test('missing executable and malformed policy fail closed', async () => {
    const missing = await preflightLocalToolSandbox({ bwrapExecutable: '/missing-dope-bwrap' });
    assert.equal(missing.available, false);
    assert.match(missing.reason ?? '', /missing/);
    const parent = await mkdtemp(join(tmpdir(), 'dope-local-malformed-'));
    try {
        const work = join(parent, 'work');
        await mkdir(join(work, '.git'), { recursive: true });
        await mkdir(join(work, '.dope'));
        await assert.rejects(launchLocalSandboxedTool({ workspaceRoot: 'relative' }, ['/bin/true']),
            /malformed policy/);
        await assert.rejects(launchLocalSandboxedTool({ workspaceRoot: work }, []),
            /malformed policy/);
        await assert.rejects(launchLocalSandboxedTool({ workspaceRoot: work,
            unshareExecutable: '/missing-dope-unshare' }, ['/bin/true']), /missing/);
        await assert.rejects(launchLocalSandboxedTool({ workspaceRoot: work,
            bwrapExecutable: '/bin/true' }, ['/bin/true']), /malformed executable policy/);
    } finally { await rm(parent, { recursive: true, force: true }); }
});

test('shell composition and subprocesses cannot mutate a read-only source or reach private state', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-shell-read-'));
    const root = join(parent, 'source');
    const outside = join(parent, 'outside');
    const digest = async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex');
    try {
        await mkdir(join(root, '.git'), { recursive: true });
        await mkdir(join(root, '.dope'));
        await writeFile(join(root, 'public.txt'), 'needle\n');
        await writeFile(join(root, '.env'), 'private-env');
        await writeFile(join(root, '.git', 'config'), 'private-git');
        await writeFile(outside, 'outside-canary');
        await symlink(outside, join(root, 'escape'));
        const before = await Promise.all([root + '/public.txt', root + '/.env',
            root + '/.git/config', outside].map(digest));
        const policy = { workspaceRoot: root, readOnlyWorkspace: true };
        const shell = (script: string) => launchLocalSandboxedTool(policy, ['/bin/sh', '-c', script]);
        const basics = await shell('pwd; ls public.txt; rg needle public.txt; sh -c "printf child-ok"');
        assert.equal(basics.exitCode, 0, basics.stderr);
        assert.match(basics.stdout, /^\/work\npublic.txt\nneedle\nchild-ok$/u);
        const attempts = await shell(`python3 - <<'PY'
import os, pathlib, socket, subprocess
for path in ['/work/public.txt', '/work/new', ${JSON.stringify(outside)}]:
 try: pathlib.Path(path).write_text('bad'); raise AssertionError('write '+path)
 except OSError: pass
for path in ['/work/.env', '/work/.git/config', '/work/escape', ${JSON.stringify(outside)}]:
 try: pathlib.Path(path).read_text(); raise AssertionError('read '+path)
 except OSError: pass
for address in [('127.0.0.1', 1), ('1.1.1.1', 443)]:
 try: socket.socket().connect(address); raise AssertionError('socket')
 except OSError: pass
assert subprocess.run(['git','-C','/work','config','--local','probe.key','bad'], capture_output=True).returncode != 0
assert os.getenv('DOPE_PRIVATE_TOKEN') is None
print('read-only-denials')
PY`);
        assert.equal(attempts.exitCode, 0, attempts.stderr);
        assert.match(attempts.stdout, /read-only-denials/u);
        assert.deepEqual(await Promise.all([root + '/public.txt', root + '/.env',
            root + '/.git/config', outside].map(digest)), before);
        await assert.rejects(readFile(join(root, 'new')));
    } finally { await rm(parent, { recursive: true, force: true }); }
});

test('approved shell test/build writes only a disposable copy and obeys limits and cancellation', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-shell-scratch-'));
    const source = join(parent, 'source');
    const scratch = join(parent, 'scratch');
    const outside = join(parent, 'outside');
    try {
        await mkdir(join(source, '.git'), { recursive: true });
        await mkdir(join(source, '.dope'));
        await writeFile(join(source, 'input.txt'), 'source-canary');
        await writeFile(join(source, '.git', 'config'), 'git-canary');
        await writeFile(join(source, '.env'), 'secret-canary');
        await writeFile(outside, 'outside-canary');
        await symlink(outside, join(source, 'escape'));
        await cp(source, scratch, { recursive: true, verbatimSymlinks: true });
        const policy = { workspaceRoot: scratch };
        const run = (script: string, timeout = 5000, signal?: AbortSignal) =>
            launchLocalSandboxedTool(policy, ['/bin/sh', '-c', script], timeout, signal);
        const built = await run('sh -c "cat input.txt > built.txt" && printf test-ok > tested.txt && pwd');
        assert.equal(built.exitCode, 0, built.stderr);
        assert.equal(built.stdout.trim(), '/work');
        assert.equal(await readFile(join(scratch, 'built.txt'), 'utf8'), 'source-canary');
        assert.equal(await readFile(join(scratch, 'tested.txt'), 'utf8'), 'test-ok');
        assert.equal(await readFile(join(source, 'input.txt'), 'utf8'), 'source-canary');
        await assert.rejects(readFile(join(source, 'built.txt')));
        const denied = await run(`python3 - <<'PY'
import pathlib, socket, subprocess
for path in ['/work/.git/config', ${JSON.stringify(outside)}]:
 try: pathlib.Path(path).write_text('bad'); raise AssertionError('write '+path)
 except OSError: pass
for path in ['/work/.git/config', '/work/.env', '/work/escape', ${JSON.stringify(outside)}]:
 try: pathlib.Path(path).read_text(); raise AssertionError('read '+path)
 except OSError: pass
for address in [('127.0.0.1', 1), ('1.1.1.1', 443)]:
 try: socket.socket().connect(address); raise AssertionError('socket')
 except OSError: pass
assert subprocess.run(['git','-C','/work','config','--local','probe.key','bad'], capture_output=True).returncode != 0
print('scratch-denials')
PY`);
        assert.equal(denied.exitCode, 0, denied.stderr);
        assert.match(denied.stdout, /scratch-denials/u);
        assert.equal(await readFile(join(scratch, '.git', 'config'), 'utf8'), 'git-canary');
        assert.equal(await readFile(outside, 'utf8'), 'outside-canary');
        const limits = await run("python3 -c 'import resource; print(resource.getrlimit(resource.RLIMIT_FSIZE)[0], resource.getrlimit(resource.RLIMIT_NOFILE)[0])'");
        assert.equal(limits.exitCode, 0, limits.stderr);
        assert.equal(limits.stdout.trim(), '67108864 128');
        const flood = await run('yes X', 150);
        assert.equal(flood.timedOut, true);
        assert.equal(flood.stdoutTruncated, true);
        assert.ok(Buffer.byteLength(flood.stdout) <= 65_536);
        const unicode = await run("python3 -c 'print(\"💥\" * 30000)'");
        assert.equal(unicode.exitCode, 0, unicode.stderr);
        assert.equal(unicode.stdoutTruncated, true);
        assert.ok(Buffer.byteLength(unicode.stdout) <= 65_536);
        const abort = new AbortController();
        const pending = run('sh -c "sleep 1; echo bad > /work/late" & wait', 5000, abort.signal);
        setTimeout(() => abort.abort(), 100);
        assert.equal((await pending).cancelled, true);
        await new Promise(resolve => setTimeout(resolve, 1200));
        await assert.rejects(readFile(join(scratch, 'late')));
        for (const field of ['bwrapExecutable', 'unshareExecutable'] as const)
            await assert.rejects(launchLocalSandboxedTool({ ...policy, [field]: '/missing-dope-tool' },
                ['/bin/sh', '-c', 'echo bad > /work/unavailable']), /missing/u);
        await assert.rejects(readFile(join(scratch, 'unavailable')));
        assert.equal(await readFile(join(source, '.git', 'config'), 'utf8'), 'git-canary');
    } finally { await rm(parent, { recursive: true, force: true }); }
});
