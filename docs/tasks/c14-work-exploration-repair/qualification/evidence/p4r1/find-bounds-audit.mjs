// Evidence-only calls to the current built Find broker on one disposable Git view.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDefaultExecutionGrant } from '../../../../../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection } from '../../../../../../packages/agent-core/lib/work-tool-selection.js';
import { ExecutionWorkspace } from '../../../../../../packages/agent-core/lib/node/execution-workspace.js';
import { DirectWorkJournal } from '../../../../../../packages/agent-core/lib/node/direct-work-journal.js';
import { findWorkPaths } from '../../../../../../packages/agent-core/lib/node/work-find.js';

const evidence = fileURLToPath(new URL('.', import.meta.url));
const base = process.argv[2];
if (!base) throw new Error('Provide disposable fixture Git base');
const project = `/tmp/dope-c14-p4r1-bounds-${randomUUID().slice(0, 8)}`;
execFileSync('git', ['clone', '-q', '--no-hardlinks', base, project]);
const head = execFileSync('git', ['-C', project, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const workspace = await ExecutionWorkspace.create(project);
const taskId = 'audit-find-bounds';
const grantId = 'audit-find-bounds-grant';
const grant = createDefaultExecutionGrant({ id: grantId, revision: 1, taskId,
  acceptedAt: new Date().toISOString(), toolSelection: makeWorkToolSelection({
    projectUri: `file://${project}`, taskId, grantRevision: 1, connectionId: 'audit-local',
    modelId: 'deterministic-broker', grantId, executionMode: 'direct' }, ['find']) });
workspace.bindDirectBasis(await DirectWorkJournal.create(project, head, taskId, 'audit-find-bounds-run', grant));
const request = { projectRoot: project, executionRoot: workspace.root,
  grant, taskId, executionMode: 'direct' };
const before = await readFile(join(project, 'src', 'game.js'), 'utf8');
await mkdir(join(workspace.root, 'scan'));
for (let i = 0; i < 20_050; i += 500) {
  await Promise.all(Array.from({ length: Math.min(500, 20_050 - i) }, (_, j) =>
    writeFile(join(workspace.root, 'scan', `file-${String(i + j).padStart(5, '0')}.txt`), 'x\n')));
}
await mkdir(join(workspace.root, 'long'));
for (let i = 0; i < 1000; i += 100) {
  await Promise.all(Array.from({ length: 100 }, (_, j) =>
    writeFile(join(workspace.root, 'long', `f-${String(i + j).padStart(4, '0')}-${'q'.repeat(175)}.txt`), 'x\n')));
}
const cases = [];
async function call(label, raw, signal) {
  const started = Date.now();
  const result = await findWorkPaths(request, workspace, raw, signal);
  cases.push({ label, raw, status: result.status, output: result.output,
    elapsedMs: Date.now() - started });
}
await call('scan-or-time-cap', { pattern: '*.nonexistent', path: 'scan' });
await call('output-cap', { pattern: '*.txt', path: 'long', limit: 1000 });
const abort = new AbortController(); abort.abort();
await call('pre-aborted', { pattern: '**/*' }, abort.signal);
const after = await readFile(join(project, 'src', 'game.js'), 'utf8');
await writeFile(join(evidence, 'find-bounds-audit.json'), JSON.stringify({
  tier: 'current built Find broker with bound disposable Direct grant; no real model',
  sourceHead: head, project, workspaceRoot: workspace.root, grantId,
  sourceUnchanged: before === after, cases }, null, 2));
console.log(JSON.stringify(cases.map(x => ({ label: x.label, status: x.status,
  elapsedMs: x.elapsedMs, output: x.output.slice(0, 100) }))));
await workspace.dispose();
