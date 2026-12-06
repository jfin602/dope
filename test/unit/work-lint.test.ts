import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseWorkLintCommand } from '../../packages/agent-core/lib/index.js';
import { fingerprintCandidate } from '../../packages/agent-core/lib/node/execution-workspace.js';
import { runWorkLint } from '../../packages/agent-core/lib/node/work-lint.js';

test('lint parses a literal file argument without shell syntax', () => {
    assert.deepEqual(parseWorkLintCommand('python3 -m py_compile {file}'),
        ['python3', '-m', 'py_compile', '{file}']);
    for (const command of ['python3 -m py_compile', 'python3 -m py_compile {file} {file}',
        'sh -c python3 {file}', 'python3 -m py_compile {file}; touch bad'])
        assert.throws(() => parseWorkLintCommand(command));
});

test('non-JavaScript lint checks a safe argument, reports failure and passes after repair', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-work-lint-test-'));
    const path = 'a;touch injected.py';
    try {
        await writeFile(join(root, path), 'def broken(:\n');
        const run = async () => runWorkLint({ projectRoot: root, executionRoot: root,
            fingerprint: await fingerprintCandidate(root), path,
            command: 'python3 -m py_compile {file}', signal: new AbortController().signal });
        const failed = await run();
        assert.equal(failed.status, 'failed', failed.reason ?? failed.stderr);
        assert.notEqual(failed.exitCode, 0);
        assert.match(failed.stderr, /SyntaxError/);
        assert.equal(await stat(join(root, 'injected.py')).then(() => true, () => false), false);
        assert.equal(await readFile(join(root, path), 'utf8'), 'def broken(:\n');
        await writeFile(join(root, path), 'def fixed():\n    return 1\n');
        const passed = await run();
        assert.equal(passed.status, 'passed', passed.reason ?? passed.stderr);
        assert.equal(passed.exitCode, 0);
        assert.ok(passed.durationMs >= 0);
        await writeFile(join(root, '-option.py'), 'pass\n');
        const leadingDash = await runWorkLint({ projectRoot: root, executionRoot: root,
            fingerprint: await fingerprintCandidate(root), path: '-option.py',
            command: 'python3 -m py_compile {file}', signal: new AbortController().signal });
        assert.equal(leadingDash.status, 'passed', leadingDash.reason ?? leadingDash.stderr);
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('unavailable lint tool and timeout stay in the protected runner', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-work-lint-test-'));
    try {
        await writeFile(join(root, 'source.py'), 'pass\n');
        const common = { projectRoot: root, executionRoot: root,
            fingerprint: await fingerprintCandidate(root), path: 'source.py',
            signal: new AbortController().signal };
        const missing = await runWorkLint({ ...common, command: 'missing-dope-tool {file}' });
        assert.notEqual(missing.status, 'passed');
        assert.match(missing.reason ?? missing.stderr, /unavailable|missing|No such file/i);
        await writeFile(join(root, 'sleep-lint'), '#!/usr/bin/python3\nimport time\ntime.sleep(2)\n', { mode: 0o755 });
        const timed = await runWorkLint({ ...common, fingerprint: await fingerprintCandidate(root),
            command: './sleep-lint {file}', timeoutMs: 1000 });
        assert.equal(timed.status, 'failed');
        assert.equal(timed.reason, 'Lint timed out');
    } finally { await rm(root, { recursive: true, force: true }); }
});

test('a lint tool cannot silently rewrite the checked file', async () => {
    const root = await mkdtemp(join(tmpdir(), 'dope-work-lint-test-'));
    try {
        await writeFile(join(root, 'source.py'), 'original\n');
        await writeFile(join(root, 'rewrite-lint'),
            '#!/usr/bin/python3\nimport sys\nopen(sys.argv[1], "w").write("rewritten\\n")\n', { mode: 0o755 });
        const result = await runWorkLint({ projectRoot: root, executionRoot: root,
            fingerprint: await fingerprintCandidate(root), path: 'source.py',
            command: './rewrite-lint {file}', signal: new AbortController().signal });
        assert.equal(result.status, 'failed');
        assert.equal(result.exitCode, 0);
        assert.match(result.reason ?? '', /changed the checked file/);
        assert.equal(await readFile(join(root, 'source.py'), 'utf8'), 'original\n');
    } finally { await rm(root, { recursive: true, force: true }); }
});
