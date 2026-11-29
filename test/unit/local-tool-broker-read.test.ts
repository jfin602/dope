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
import { parseLocalToolRequests, recoverableLocalWorkError } from '../../packages/agent-core/lib/node/local-tool-contracts.js';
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

        assert.deepEqual(await run('read', 'src/main.ts'), { id: 'call-1', name: 'read',
            status: 'completed', output: 'candidate source', truncated: false });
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
        assert.match(fileAsDirectory.output, /^NOT_A_DIRECTORY:.*read_file/);
        assert.deepEqual(await run('read', 'large.txt', 16), { id: 'call-1', name: 'read',
            status: 'completed', output: 'x'.repeat(16), truncated: true });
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

test('Work parser feedback corrects safe fields but leaves unsafe requests as denials', () => {
    const invalid = (name: string, args: unknown) => {
        try { parseLocalToolRequests(JSON.stringify([{ id: 'call-1', name,
            arguments: args }])); assert.fail('expected invalid arguments'); }
        catch (error) { return recoverableLocalWorkError({ read: 'read_file', list: 'list_files',
            edit: 'edit_file', process: 'run_command', output: 'read_command_output' }[name]!, args, error); }
    };
    assert.match(invalid('list', { path: '', maxEntries: 20 })!, /^INVALID_PATH:.*"\."/);
    assert.match(invalid('list', { path: '.', maxEntries: 101 })!, /^INVALID_ENTRY_LIMIT:.*1 to 100/);
    assert.match(invalid('list', { path: '.', maxEntries: 'many' })!, /^INVALID_ENTRY_LIMIT:/);
    assert.match(invalid('edit', { operation: 'modify', path: 'safe.txt', content: 1 })!, /^INVALID_CONTENT:/);
    assert.match(invalid('process', { kind: 'test' })!, /^INVALID_COMMAND_ID:/);
    assert.match(invalid('output', { handle: 'a'.repeat(32), offset: -1, maxBytes: 64 })!, /^INVALID_OFFSET:/);
    assert.equal(invalid('list', { path: '../outside', maxEntries: 101 }), undefined);
    assert.equal(invalid('list', { path: '.env', maxEntries: 101 }), undefined);
    assert.equal(invalid('edit', { operation: 'delete', path: 'safe.txt', content: '' }), undefined);
});
