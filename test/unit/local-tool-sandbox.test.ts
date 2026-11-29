import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, rm, writeFile, rename, symlink, readFile } from 'node:fs/promises';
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
