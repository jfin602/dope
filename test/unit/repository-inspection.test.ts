import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createDefaultExecutionGrant } from '../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../packages/agent-core/lib/work-tool-selection.js';
import { ExecutionWorkspace } from '../../packages/agent-core/lib/node/execution-workspace.js';
import { inspectRepository, parseRepositoryInspection } from '../../packages/agent-core/lib/node/repository-inspection.js';
import { launchLocalSandboxedTool } from '../../packages/agent-core/lib/node/local-tool-sandbox.js';
import { captureDirtyBasis } from '../../packages/agent-core/lib/node/dirty-basis.js';
import { DirectWorkJournal } from '../../packages/agent-core/lib/node/direct-work-journal.js';

const execute = promisify(execFile);

test('repository inspection accepts only bounded literal operations and safe project paths', () => {
    assert.deepEqual(parseRepositoryInspection({ operation: 'search', query: 'symbol', path: 'src' }),
        { operation: 'search', query: 'symbol', path: 'src' });
    assert.deepEqual(parseRepositoryInspection({ operation: 'status' }),
        { operation: 'status', path: '.' });
    assert.deepEqual(parseRepositoryInspection({ operation: 'search', query: 'symbol', path: 'src/' }),
        { operation: 'search', query: 'symbol', path: 'src' });
    assert.deepEqual(parseRepositoryInspection({ operation: 'search', query: 'symbol', path: './src/' }),
        { operation: 'search', query: 'symbol', path: 'src' });
    assert.deepEqual(parseRepositoryInspection({ operation: 'status', path: './' }),
        { operation: 'status', path: '.' });
    for (const value of [
        { operation: 'git', query: 'commit' }, { operation: 'search', query: 'x', path: '../src' },
        { operation: 'search', query: 'x', path: 'src//file' },
        { operation: 'search', query: 'x', path: 'src/../' },
        { operation: 'search', query: 'x', path: `${'a'.repeat(512)}/` },
        { operation: 'search', query: 'x', path: `${'é'.repeat(256)}/` },
        { operation: 'search', query: 'x', path: '././src' },
        { operation: 'search', query: 'x', path: '/tmp/outside' },
        { operation: 'search', query: 'x', path: '.git' },
        { operation: 'search', query: 'x', path: 'src/.env' },
        { operation: 'search', query: 'x', command: 'curl example.invalid' },
        { operation: 'status', query: 'network' },
        { operation: 'search', query: 'x'.repeat(129) },
        { operation: 'paths', query: '' },
        { operation: 'diff', argv: ['--cached'] },
        { operation: 'search', query: 'x', path: 'src\\file' }
    ]) assert.equal(parseRepositoryInspection(value), undefined, JSON.stringify(value));
});

for (const mode of ['isolated', 'direct'] as const)
test(`${mode} inspection uses a reviewed dirty source without exposing journal state`, async () => {
    const project = await mkdtemp(join(tmpdir(), `dope-inspect-dirty-${mode}-`));
    let workspace: ExecutionWorkspace | undefined;
    try {
        await writeFile(join(project, 'file.txt'), 'original\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', 'file.txt'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        await writeFile(join(project, 'file.txt'), 'owner-dirty-symbol\n');
        const dirty = await captureDirtyBasis(project);
        workspace = await ExecutionWorkspace.create(project, dirty);
        const grant = createDefaultExecutionGrant({ id: 'dirty-grant', revision: 1,
            taskId: 'dirty-task', acceptedAt: new Date().toISOString(),
            toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project,
                taskId: 'dirty-task', grantRevision: 1, connectionId: 'local', modelId: 'model',
                grantId: 'dirty-grant', executionMode: mode }, ['inspect_repository']) });
        if (mode === 'direct') {
            const journal = await DirectWorkJournal.create(project, dirty.head,
                'dirty-task', 'dirty-run', grant, undefined, undefined, dirty);
            workspace.bindDirectBasis(journal);
        }
        const response = await inspectRepository({ projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'dirty-task' } as any, workspace,
        { operation: 'search', query: 'owner-dirty-symbol', path: '.' });
        assert.equal(response.status, 'completed');
        assert.match(response.output, /file.txt:1/);
        assert.doesNotMatch(response.output, /direct-journals|\.dope/);
        assert.equal(await readFile(join(project, 'file.txt'), 'utf8'), 'owner-dirty-symbol\n');
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});

test('repository inspection searches the confined Work view, truncates, and rejects symlink and source drift', async () => {
    const project = await mkdtemp(join(tmpdir(), 'dope-repository-inspection-'));
    let workspace: ExecutionWorkspace | undefined;
    try {
        await mkdir(join(project, 'src'));
        await writeFile(join(project, 'src/file.txt'), 'symbolNeedle\n');
        await execute('git', ['init', '-q', project]);
        await writeFile(join(project, '.git', 'canary'), 'symbolNeedle protected-canary\n');
        await execute('git', ['add', 'src/file.txt'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        workspace = await ExecutionWorkspace.create(project);
        await mkdir(join(workspace.root, 'empty-directory'));
        const grant = createDefaultExecutionGrant({ id: 'inspection-grant', revision: 1,
            taskId: 'inspection-task', acceptedAt: new Date().toISOString(),
            toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project,
                taskId: 'inspection-task', grantRevision: 1, connectionId: 'local', modelId: 'model',
                grantId: 'inspection-grant', executionMode: 'isolated' }, ['inspect_repository']) });
        const request: any = { projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'inspection-task' };
        const search = await inspectRepository(request, workspace,
            { operation: 'search', query: 'symbolNeedle', path: '.' });
        assert.equal(search.status, 'completed');
        assert.match(search.output, /src\/file.txt:1/);
        assert.doesNotMatch(search.output, /protected-canary/);
        assert.equal(parseRepositoryInspection({ operation: 'paths', query: 'empty-directory' }), undefined);
        assert.equal((await inspectRepository(request, workspace,
            { operation: 'search', query: 'canary', path: '.git' })).status, 'denied');
        const confinement = await launchLocalSandboxedTool({ workspaceRoot: workspace.root,
            readOnlyWorkspace: true, requireGitControl: false }, ['/usr/bin/python3', '-c',
            'import pathlib,sys\nfor path in ["/work/src/file.txt",sys.argv[1]]:\n try: pathlib.Path(path).write_text("bypass"); raise AssertionError("writable")\n except OSError: pass\nprint("read-only-and-canonical-hidden")',
            join(project, 'src/file.txt')]);
        assert.equal(confinement.exitCode, 0);
        assert.match(confinement.stdout, /read-only-and-canonical-hidden/);
        assert.equal(await readFile(join(project, 'src/file.txt'), 'utf8'), 'symbolNeedle\n');
        await symlink(join(project, '.git'), join(workspace.root, 'src', 'link'));
        assert.equal((await inspectRepository(request, workspace,
            { operation: 'search', query: 'canary', path: 'src/link' })).status, 'denied');
        await rm(join(workspace.root, 'src', 'link'));
        for (let index = 0; index < 90; index++)
            await writeFile(join(workspace.root, 'src', `match-${String(index).padStart(2, '0')}.txt`), 'symbolNeedle\n');
        const many = await inspectRepository(request, workspace,
            { operation: 'search', query: 'symbolNeedle', path: 'src' });
        assert.equal(many.status, 'completed');
        assert.equal(JSON.parse(many.output).truncated, true);
        const abort = new AbortController(); abort.abort();
        assert.equal((await inspectRepository(request, workspace,
            { operation: 'search', query: 'match', path: 'src' }, abort.signal)).status, 'cancelled');
        await writeFile(join(project, 'src/file.txt'), 'owner drift\n');
        assert.equal((await inspectRepository(request, workspace,
            { operation: 'status', path: '.' })).status, 'denied');
        assert.equal(await readFile(join(project, '.git', 'canary'), 'utf8'), 'symbolNeedle protected-canary\n');
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});
