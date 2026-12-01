import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { brokerLocalRead } from '../../packages/agent-core/lib/node/local-tool-broker.js';
import { parseLocalToolRequests } from '../../packages/agent-core/lib/node/local-tool-contracts.js';
import { ExecutionWorkspace } from '../../packages/agent-core/lib/node/execution-workspace.js';

const execute = promisify(execFile);

test('broker reads only candidate files under the fixed grant and isolated Linux workspace', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'dope-broker-read-'));
    const project = join(parent, 'project');
    const privateFile = join(parent, 'private');
    let workspace: ExecutionWorkspace | undefined;
    try {
        await execute('git', ['clone', '--no-local', '--quiet', '--', resolve('.'), project]);
        workspace = await ExecutionWorkspace.create(project);
        const work = workspace.root;
        await mkdir(join(work, 'src'), { recursive: true });
        await writeFile(join(work, 'src', 'main.ts'), 'candidate source');
        await writeFile(join(work, '.git', 'config'), 'git private');
        await writeFile(join(work, '.dope', 'state'), 'dope private');
        await writeFile(join(work, '.env'), 'secret environment');
        await writeFile(join(work, 'token.key'), 'secret key');
        await writeFile(privateFile, 'outside private');
        await writeFile(join(work, 'large.txt'), 'x'.repeat(400));
        const grant = createDefaultExecutionGrant({ id: 'grant-1', revision: 0, taskId: 'task-1',
            acceptedAt: new Date().toISOString() });
        const request = { projectRoot: project, executionRoot: work, grant, taskId: 'task-1',
            connectionId: 'local', registrationId: 'local', modelId: 'model', prompt: '',
            onEvent() {} };
        const call = (name: 'read' | 'list', path: string, limit = 100) =>
            parseLocalToolRequests(JSON.stringify([{ id: 'call-1', name,
                arguments: name === 'read' ? { path, maxBytes: limit } : { path, maxEntries: limit } }]))[0];
        const run = (name: 'read' | 'list', path: string, limit?: number) =>
            brokerLocalRead(request, call(name, path, limit), undefined, workspace);

        const firstRead = await run('read', 'src/main.ts');
        assert.equal(firstRead.status, 'completed');
        assert.equal(JSON.parse(firstRead.output).text, 'candidate source');
        assert.equal(JSON.parse(firstRead.output).offset, 0);
        // A second broker call must observe newly created private paths after a cached read.
        await writeFile(join(work, '.env.new'), 'hidden after read');
        await mkdir(join(work, 'node_modules', 'fixture'), { recursive: true });
        await writeFile(join(work, 'node_modules', 'fixture', 'secret.key'), 'hidden dependency');
        assert.equal((await brokerLocalRead(request, { id: 'new-env', name: 'read',
            arguments: { path: '.env.new', maxBytes: 100 } }, undefined, workspace)).status, 'denied');
        assert.equal((await brokerLocalRead(request, { id: 'new-secret', name: 'read',
            arguments: { path: 'node_modules/fixture/secret.key', maxBytes: 100 } }, undefined, workspace)).status, 'denied');
        assert.doesNotMatch((await run('list', '.')).output, /\.env\.new/);
        const root = await run('list', '.', 1);
        assert.equal(root.status, 'completed');
        assert.equal(root.truncated, true);
        assert.doesNotMatch(root.output, /"name":"(?:\.git|\.dope|\.env|escape|proc-fd|token\.key)"/);
        assert.deepEqual(JSON.parse((await run('list', 'src')).output),
            [{ name: 'main.ts', kind: 'file' }]);
        const fileAsDirectory = await run('list', 'src/main.ts');
        assert.equal(fileAsDirectory.status, 'failed');
        assert.match(fileAsDirectory.output, /^NOT_A_DIRECTORY:.*read/);
        const shortRead = await run('read', 'large.txt', 16);
        assert.equal(shortRead.status, 'completed');
        assert.equal(JSON.parse(shortRead.output).text, 'x'.repeat(16));
        assert.equal(shortRead.truncated, true);
        const source = ('  const café = "😀";\n\treturn café;\n').repeat(650);
        await writeFile(join(work, 'paged.ts'), source);
        let offset = 0;
        let sourceHash: string | undefined;
        let reconstructed = '';
        do {
            const page = await brokerLocalRead(request, { id: 'page-1', name: 'read',
                arguments: { path: 'paged.ts', maxBytes: 1024, offset,
                    ...(sourceHash ? { expectedSourceHash: sourceHash } : {}) } }, undefined, workspace);
            assert.equal(page.status, 'completed');
            const data = JSON.parse(page.output);
            assert.equal(data.offset, offset);
            assert.equal(data.fileBytes, Buffer.byteLength(source));
            sourceHash = data.sourceHash;
            reconstructed += data.text;
            if (data.nextOffset === null) {
                assert.equal(data.truncated, false);
                break;
            }
            assert.ok(data.nextOffset > offset);
            offset = data.nextOffset;
        } while (true);
        assert.equal(reconstructed, source);
        assert.ok(offset > 16_384);
        const inventedFirst = await brokerLocalRead(request, { id: 'page-invented-first', name: 'read',
            arguments: { path: 'paged.ts', maxBytes: 1024, offset: 0,
                expectedSourceHash: '0'.repeat(64) } }, undefined, workspace);
        assert.equal(inventedFirst.status, 'denied');
        assert.match(inventedFirst.output, /^SOURCE_HASH_MISMATCH:/);
        assert.doesNotMatch(inventedFirst.output, /candidate source|café|sourceHash/);
        assert.throws(() => parseLocalToolRequests(JSON.stringify([{ id: 'malformed-hash', name: 'read',
            arguments: { path: 'paged.ts', maxBytes: 1024, offset: 0,
                expectedSourceHash: 'not-a-hash' } }])), /Invalid Local source identity/);
        const wrongContinuation = await brokerLocalRead(request, { id: 'page-wrong-later', name: 'read',
            arguments: { path: 'paged.ts', maxBytes: 1024, offset: 1024,
                expectedSourceHash: '0'.repeat(64) } }, undefined, workspace);
        assert.equal(wrongContinuation.status, 'denied');
        assert.match(wrongContinuation.output, /^SOURCE_HASH_MISMATCH:/);
        const eof = await brokerLocalRead(request, { id: 'page-eof', name: 'read',
            arguments: { path: 'paged.ts', maxBytes: 1024, offset: Buffer.byteLength(source),
                expectedSourceHash: sourceHash } }, undefined, workspace);
        assert.equal(JSON.parse(eof.output).text, '');
        const invalid = await brokerLocalRead(request, { id: 'page-invalid', name: 'read',
            arguments: { path: 'paged.ts', maxBytes: 1024, offset: Buffer.byteLength(source) + 1,
                expectedSourceHash: sourceHash } }, undefined, workspace);
        assert.equal(invalid.status, 'failed');
        assert.match(invalid.output, /^INVALID_OFFSET:/);
        const staleInvalid = await brokerLocalRead(request, { id: 'page-stale-invalid', name: 'read',
            arguments: { path: 'paged.ts', maxBytes: 1024, offset: Buffer.byteLength(source) + 1,
                expectedSourceHash: '0'.repeat(64) } }, undefined, workspace);
        assert.equal(staleInvalid.status, 'denied');
        assert.match(staleInvalid.output, /^SOURCE_HASH_MISMATCH:/);
        const foreign = await ExecutionWorkspace.create(project);
        try {
            await writeFile(join(foreign.root, 'paged.ts'), source);
            assert.equal((await brokerLocalRead({ ...request, executionRoot: foreign.root }, {
                id: 'page-foreign', name: 'read', arguments: { path: 'paged.ts',
                    maxBytes: 1024, offset: 1024, expectedSourceHash: sourceHash }
            }, undefined, foreign)).status, 'denied');
        } finally { await foreign.dispose(); }
        assert.equal((await brokerLocalRead({ ...request, projectRoot: parent }, {
            id: 'page-wrong-project', name: 'read', arguments: { path: 'paged.ts',
                maxBytes: 1024, offset: 0 } }, undefined, workspace)).status, 'denied');
        assert.equal((await brokerLocalRead({ ...request, executionRoot: parent }, {
            id: 'page-wrong-root', name: 'read', arguments: { path: 'paged.ts',
                maxBytes: 1024, offset: 0 } }, undefined, workspace)).status, 'denied');
        assert.equal((await brokerLocalRead({ ...request, grant: { ...grant, permissions:
            { ...grant.permissions, 'workspace-read': false } } }, {
            id: 'page-revoked', name: 'read', arguments: { path: 'paged.ts',
                maxBytes: 1024, offset: 1024, expectedSourceHash: sourceHash }
        }, undefined, workspace)).status, 'denied');
        await writeFile(join(work, 'paged.ts'), source + 'changed');
        const stale = await brokerLocalRead(request, { id: 'page-stale', name: 'read',
            arguments: { path: 'paged.ts', maxBytes: 1024, offset: 1024,
                expectedSourceHash: sourceHash } }, undefined, workspace);
        assert.equal(stale.status, 'denied');
        assert.match(stale.output, /^SOURCE_HASH_MISMATCH:/);
        await writeFile(join(work, 'sensitive.ts'), 'export const password = "hidden";\n');
        assert.equal((await brokerLocalRead(request, { id: 'page-sensitive', name: 'read',
            arguments: { path: 'sensitive.ts', maxBytes: 1024, offset: 0 } }, undefined, workspace)).status, 'denied');
        await symlink(privateFile, join(work, 'escape'));
        await symlink('/proc/self/fd/0', join(work, 'proc-fd'));

        for (const path of ['escape', 'proc-fd', 'src/../main.ts', '../private',
            '/etc/passwd', '.git/config', '.dope/state', '.env', 'token.key']) {
            const response = await brokerLocalRead(request, { id: 'call-1', name: 'read',
                arguments: { path, maxBytes: 100 } }, undefined, workspace);
            assert.equal(response.status, 'denied', path);
            assert.equal(response.output, '');
        }
        assert.equal((await brokerLocalRead({ ...request, taskId: 'wrong-task' },
            call('read', 'src/main.ts'), undefined, workspace)).status, 'denied');
        assert.equal((await brokerLocalRead({ ...request, grant: { ...grant, permissions:
            { ...grant.permissions, 'workspace-read': false } } }, call('read', 'src/main.ts'), undefined, workspace)).status, 'denied');
        assert.equal((await brokerLocalRead(request, { id: 'edit-1', name: 'edit',
            arguments: { operation: 'modify', path: 'src/main.ts', content: 'bad' } }, undefined, workspace)).status, 'denied');
        assert.equal(await readFile(join(work, 'src', 'main.ts'), 'utf8'), 'candidate source');
        const abort = new AbortController(); abort.abort();
        assert.equal((await brokerLocalRead(request, call('read', 'src/main.ts'), abort.signal, workspace)).status, 'cancelled');
        await rm(work, { recursive: true, force: true });
        assert.equal((await run('read', 'src/main.ts')).status, 'denied');
    } finally { await workspace?.dispose(); await rm(parent, { recursive: true, force: true }); }
});

test('broker enforces complete 50-line pages, a 200-line cap, and an 8 KiB text ceiling', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-line-pages-'));
    let workspace: ExecutionWorkspace | undefined;
    try {
        await writeFile(join(project, 'basis.txt'), 'basis\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['-C', project, 'add', 'basis.txt']);
        await execute('git', ['-C', project, '-c', 'user.name=Fixture',
            '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'basis']);
        workspace = await ExecutionWorkspace.create(project);
        const lines = Array.from({ length: 2000 }, (_, index) => `line-${index + 1}\n`);
        await writeFile(join(workspace.root, 'reference.md'), lines.join(''));
        await writeFile(join(workspace.root, 'wide.md'), `${'é'.repeat(100)}\n`.repeat(60));
        await writeFile(join(workspace.root, 'oversized.md'), 'é'.repeat(4097));
        const grant = createDefaultExecutionGrant({ id: 'line-grant', revision: 0,
            taskId: 'line-task', acceptedAt: new Date().toISOString() });
        const request = { projectRoot: project, executionRoot: workspace.root, grant,
            taskId: 'line-task', connectionId: 'local', registrationId: 'local',
            modelId: 'model', prompt: '', onEvent() {} };
        const read = (path: string, lineOffset = 1, lineLimit?: number) =>
            brokerLocalRead(request, { id: 'line-read', name: 'read', arguments: {
                path, maxBytes: 8192, lineOffset,
                ...(lineLimit === undefined ? {} : { lineLimit }) } }, undefined, workspace);
        const first = JSON.parse((await read('reference.md')).output);
        assert.deepEqual([first.lineOffset, first.effectiveLimit, first.linesReturned,
            first.nextLine, first.text], [1, 50, 50, 51, lines.slice(0, 50).join('')]);
        const offsetOnly = JSON.parse((await read('reference.md', 1000)).output);
        assert.deepEqual([offsetOnly.lineOffset, offsetOnly.effectiveLimit,
            offsetOnly.linesReturned, offsetOnly.nextLine], [1000, 50, 50, 1050]);
        assert.equal(offsetOnly.text, lines.slice(999, 1049).join(''));
        const smaller = JSON.parse((await read('reference.md', 1, 3)).output);
        assert.deepEqual([smaller.linesReturned, smaller.nextLine], [3, 4]);
        const capped = JSON.parse((await read('reference.md', 1, 999)).output);
        assert.deepEqual([capped.effectiveLimit, capped.linesReturned, capped.nextLine], [200, 200, 201]);
        let next = 1;
        let reconstructed = '';
        while (next) {
            const page = JSON.parse((await read('reference.md', next)).output);
            reconstructed += page.text;
            next = page.nextLine ?? 0;
            if (!next) assert.equal(page.truncated, false);
        }
        assert.equal(reconstructed, lines.join(''));
        const wide = JSON.parse((await read('wide.md')).output);
        assert.ok(Buffer.byteLength(wide.text, 'utf8') <= 8192);
        assert.ok(wide.linesReturned < 50);
        assert.equal(wide.nextLine, wide.linesReturned + 1);
        const tooWide = await read('oversized.md');
        assert.equal(tooWide.status, 'failed');
        assert.match(tooWide.output, /^OUTPUT_BUDGET:/);
        for (const invalid of [0, -1, 1.5, NaN, Infinity, '5']) {
            const reply = await read('reference.md', 1, invalid as number);
            assert.equal(reply.status, 'denied', String(invalid));
        }
        const stale = await brokerLocalRead(request, { id: 'stale-line', name: 'read',
            arguments: { path: 'reference.md', maxBytes: 8192, lineOffset: 51,
                expectedSourceHash: first.sourceHash } }, undefined, workspace);
        assert.equal(stale.status, 'completed');
        await writeFile(join(workspace.root, 'reference.md'), lines.join('') + 'changed\n');
        const changed = await brokerLocalRead(request, { id: 'changed-line', name: 'read',
            arguments: { path: 'reference.md', maxBytes: 8192, lineOffset: 101,
                expectedSourceHash: first.sourceHash } }, undefined, workspace);
        assert.equal(changed.status, 'denied');
        assert.match(changed.output, /^SOURCE_HASH_MISMATCH:/);
        assert.equal((await read('.git/config')).status, 'denied');
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});
