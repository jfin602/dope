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
import { DirectWorkJournal } from '../../packages/agent-core/lib/node/direct-work-journal.js';
import { findWorkPaths, parseWorkFind } from '../../packages/agent-core/lib/node/work-find.js';

const execute = promisify(execFile);

test('find parser accepts Pi glob fields and rejects traversal, protected paths, and unbounded calls', () => {
    assert.deepEqual(parseWorkFind({ pattern: '**/*.ts', path: 'src', limit: 4 }),
        { pattern: '**/*.ts', path: 'src', limit: 4 });
    assert.deepEqual(parseWorkFind({ pattern: '*.ts', path: 'src/' }),
        { pattern: '*.ts', path: 'src', limit: 1000 });
    assert.deepEqual(parseWorkFind({ pattern: '*.ts', path: './' }),
        { pattern: '*.ts', path: '.', limit: 1000 });
    assert.deepEqual(parseWorkFind({ pattern: '*.ts', path: './src/' }),
        { pattern: '*.ts', path: 'src', limit: 1000 });
    assert.deepEqual(parseWorkFind({ pattern: './**/*.ts' }),
        { pattern: '**/*.ts', path: '.', limit: 1000 });
    for (const value of [{ pattern: '../*' }, { pattern: '**/.git/**' },
        { pattern: '././src/*' }, { pattern: 'src//*.ts' }, { pattern: 'C:/src/*.ts' },
        { pattern: '~/src/*' },
        { pattern: '*.ts', path: '../src' }, { pattern: '*.ts', path: '.env' },
        { pattern: '*.ts', path: '/tmp/outside' }, { pattern: '*.ts', limit: 1001 },
        { pattern: '*.ts', limit: 0 }, { pattern: '*.ts', limit: 1.5 },
        { pattern: '*.ts', path: 'src//' }, { pattern: '*.ts', path: 'src/../' },
        { pattern: '*.ts', path: '././src' },
        { pattern: '*.ts', path: '.git/' }, { pattern: '*.ts', path: `${'a'.repeat(512)}/` },
        { pattern: '*.ts', path: `${'é'.repeat(256)}/` },
        { pattern: '*.ts', command: 'fd' }])
        assert.equal(parseWorkFind(value), undefined, JSON.stringify(value));
});

for (const mode of ['isolated', 'direct'] as const) test(`${mode} find uses only its Work view`, async () => {
    const project = await mkdtemp(join(tmpdir(), `dope-find-${mode}-`));
    let workspace: ExecutionWorkspace | undefined;
    try {
        await mkdir(join(project, 'src'));
        await writeFile(join(project, 'src', 'old.ts'), 'old\n');
        await writeFile(join(project, '.gitignore'), 'ignored.ts\n');
        await writeFile(join(project, 'src', 'ignored.ts'), 'ignored\n');
        await execute('git', ['init', '-q', project]);
        await execute('git', ['add', '.gitignore', 'src/old.ts'], { cwd: project });
        await execute('git', ['add', '-f', 'src/ignored.ts'], { cwd: project });
        await execute('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
            'commit', '-qm', 'basis'], { cwd: project });
        const head = (await execute('git', ['rev-parse', 'HEAD'], { cwd: project })).stdout.trim();
        workspace = await ExecutionWorkspace.create(project);
        assert.equal(await readFile(join(workspace.root, '.gitignore'), 'utf8'), 'ignored.ts\n');
        await writeFile(join(workspace.root, 'src', 'candidate.ts'), 'candidate\n');
        await mkdir(join(workspace.root, 'empty'));
        const grant = createDefaultExecutionGrant({ id: 'find-grant', revision: 1,
            taskId: 'find-task', acceptedAt: new Date().toISOString(),
            toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project,
                taskId: 'find-task', grantRevision: 1, connectionId: 'local', modelId: 'model',
                grantId: 'find-grant', executionMode: mode }, ['find']) });
        if (mode === 'direct') workspace.bindDirectBasis(await DirectWorkJournal.create(project, head,
            'find-task', 'find-run', grant));
        const request: any = { projectRoot: project, executionRoot: workspace.root,
            grant, taskId: 'find-task', executionMode: mode };
        const unselected = createDefaultExecutionGrant({ id: 'other-grant', revision: 1,
            taskId: 'find-task', acceptedAt: new Date().toISOString(),
            toolSelection: makeWorkToolSelection({ projectUri: 'file://' + project,
                taskId: 'find-task', grantRevision: 1, connectionId: 'local', modelId: 'model',
                grantId: 'other-grant', executionMode: mode }, ['read']) });
        assert.equal((await findWorkPaths({ ...request, grant: unselected }, workspace,
            { pattern: '*.ts' })).status, 'denied');
        const forged = { ...grant, toolSelection: { ...grant.toolSelection,
            tools: [{ id: 'find', schemaRevision: 1, schemaHash: '0'.repeat(64) }] } };
        assert.equal((await findWorkPaths({ ...request, grant: forged }, workspace,
            { pattern: '*.ts' })).status, 'denied');
        const result = await findWorkPaths(request, workspace, { pattern: '**/*.ts' });
        assert.equal(result.status, 'completed', result.output);
        assert.deepEqual(JSON.parse(result.output).results, ['src/candidate.ts', 'src/old.ts']);
        assert.deepEqual(JSON.parse((await findWorkPaths(request, workspace,
            { pattern: './**/*.ts' })).output).results, ['src/candidate.ts', 'src/old.ts']);
        assert.equal((await findWorkPaths(request, workspace, { pattern: 'empty' })).status, 'completed');
        assert.deepEqual(JSON.parse((await findWorkPaths(request, workspace,
            { pattern: 'empty' })).output).results, ['empty/']);
        assert.deepEqual(JSON.parse((await findWorkPaths(request, workspace,
            { pattern: '*.ts', path: 'src', limit: 1 })).output).results, ['candidate.ts']);
        assert.deepEqual(JSON.parse((await findWorkPaths(request, workspace,
            { pattern: '*.ts', path: 'src/', limit: 1 })).output).results, ['candidate.ts']);
        assert.deepEqual(JSON.parse((await findWorkPaths(request, workspace,
            { pattern: '*.ts', path: 'missing' })).output), { exists: false, results: [] });
        await symlink(join(project, '.git'), join(workspace.root, 'src', 'link'));
        assert.equal((await findWorkPaths(request, workspace,
            { pattern: '*', path: 'src/link' })).status, 'denied');
        assert.doesNotMatch(result.output, /\.git|\.dope|ignored/);
        const abort = new AbortController(); abort.abort();
        assert.equal((await findWorkPaths(request, workspace,
            { pattern: '**/*' }, abort.signal)).status, 'cancelled');
        await writeFile(join(project, 'src', 'old.ts'), 'owner drift\n');
        assert.equal((await findWorkPaths(request, workspace, { pattern: '*.ts' })).status, 'denied');
        assert.equal(await readFile(join(project, 'src', 'old.ts'), 'utf8'), 'owner drift\n');
    } finally { await workspace?.dispose(); await rm(project, { recursive: true, force: true }); }
});
