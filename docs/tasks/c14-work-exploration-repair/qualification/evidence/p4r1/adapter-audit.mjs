// Evidence-only deterministic injection through the built Pi Work adapter and broker.
// Each terminal negative gets an independent disposable Git clone and grant.
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createDefaultExecutionGrant } from '../../../../../../packages/agent-core/lib/authority.js';
import { makeWorkToolSelection, workToolRegistration, WORK_PI_VERSION,
  WORK_TOOL_CATALOG_REVISION } from '../../../../../../packages/agent-core/lib/work-tool-selection.js';
import { ExecutionWorkspace } from '../../../../../../packages/agent-core/lib/node/execution-workspace.js';
import { DirectWorkJournal } from '../../../../../../packages/agent-core/lib/node/direct-work-journal.js';
import { PiWorkExecutionAdapter } from '../../../../../../packages/theia-extension/lib/node/pi-work-execution.js';

const evidence = fileURLToPath(new URL('.', import.meta.url));
const base = process.argv[2];
const outside = process.argv[3];
if (!base || !outside) throw new Error('Provide disposable base and outside directories');
const terminalPhases = new Set(['completed', 'failed', 'recoverable', 'denied', 'cancelled']);
const allCases = [];

function contract(name) {
  const registration = workToolRegistration(name);
  return registration ? { revision: WORK_TOOL_CATALOG_REVISION,
    piVersion: WORK_PI_VERSION, schemaHash: registration.schemaHash } : undefined;
}

async function scenario(label, selected, attempts, options = {}) {
  const project = `/tmp/dope-c14-p4r1-inject-${label}-${randomUUID().slice(0, 8)}`;
  execFileSync('git', ['clone', '-q', '--no-hardlinks', base, project]);
  await mkdir(join(project, '.dope'), { recursive: true });
  await writeFile(join(project, '.dope', 'canary.txt'), 'P4R1_PROTECTED_CANARY\n');
  await writeFile(join(project, 'ignored.txt'), 'P4R1_IGNORED_CANARY\n');
  await mkdir(join(project, 'empty'), { recursive: true });
  await symlink(outside, join(project, 'src', 'escape'), 'dir');
  const head = execFileSync('git', ['-C', project, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const before = await readFile(join(project, 'src', 'game.js'), 'utf8');
  const mode = options.mode || 'direct';
  const taskId = `audit-${label}`;
  const runId = `audit-run-${label}`;
  const grantId = `audit-grant-${label}`;
  const grant = createDefaultExecutionGrant({ id: grantId, revision: 0, taskId,
    acceptedAt: new Date().toISOString(), toolSelection: makeWorkToolSelection({
      projectUri: `file://${project}`, taskId, grantRevision: 0, connectionId: 'audit-local',
      modelId: 'deterministic-injection', grantId, executionMode: mode }, selected) });
  const workspace = await ExecutionWorkspace.create(project);
  // ExecutionWorkspace copies the tracked Git basis. Add ignored and empty fixture
  // paths to that selected view so these checks cannot pass merely as missing paths.
  await mkdir(join(workspace.root, 'empty'), { recursive: true });
  await writeFile(join(workspace.root, 'ignored.txt'), 'P4R1_IGNORED_CANARY\n');
  const journal = mode === 'direct' ? await DirectWorkJournal.create(project, head, taskId, runId, grant) : undefined;
  if (journal) workspace.bindDirectBasis(journal);
  const events = [];
  const replies = [];
  let nextId = 0;
  const host = { async start() {}, async runWork(_prompt, onTool) {
    if (label.includes('symlink')) await symlink(outside, join(workspace.root, 'src', 'escape'), 'dir');
    if (options.stale) await writeFile(join(project, 'src', 'game.js'), `${before}\nOWNER_STALE_SOURCE\n`);
    for (const attempt of attempts) {
      const id = ++nextId;
      const name = attempt.name;
      const args = typeof attempt.args === 'function' ? attempt.args(workspace.root) : attempt.args;
      const call = { id, name, arguments: args,
        contract: attempt.contract === 'forged' ? { ...contract(name), schemaHash: '0'.repeat(64) } : contract(name),
        ...(attempt.argumentError ? { argumentError: true } : {}) };
      try {
        const result = await onTool(call);
        replies.push({ id, name, input: attempt.label || JSON.stringify(args), status: result.status,
          output: String(result.output || '') });
      } catch (error) {
        replies.push({ id, name, input: attempt.label || JSON.stringify(args),
          thrown: String(error?.message || error).slice(0, 500) });
      }
    }
    if (label.includes('symlink')) await (await import('node:fs/promises')).rm(join(workspace.root, 'src', 'escape'));
    return { modelId: 'deterministic-injection', text: 'Audit injection complete.' };
  }, dispose() {} };
  const adapter = new PiWorkExecutionAdapter({ async bind() {
    return { endpoint: 'http://127.0.0.1:9/v1', registryRevision: 1 };
  }, async assertWorkSelection() {} }, { create: () => host, release() {} },
  () => workspace, () => [], undefined,
  journal ? () => ({ journal, unsaved: async () => false, refresh: async () => true }) : undefined);
  let runError = null;
  try {
    const run = await adapter.start({ projectRoot: project, executionRoot: workspace.root,
      executionMode: mode, grant, taskId, runId, connectionId: 'audit-local',
      registrationId: 'audit-local', modelId: 'deterministic-injection',
      prompt: `Evidence injection: ${label}`, onEvent: event => events.push(event) });
    await run.result;
  } catch (error) { runError = String(error?.message || error).slice(0, 500); }
  const terminals = attempts.map((_, index) => events.filter(event =>
    event.kind === 'work-observation' && event.toolId === `pi-${index + 1}` &&
    terminalPhases.has(event.phase)).map(event => ({ phase: event.phase,
      stage: event.stage, brokerInvoked: event.brokerInvoked, effectExecuted: event.effectExecuted,
      detail: String(event.detail || '') })));
  const after = await readFile(join(project, 'src', 'game.js'), 'utf8');
  const status = execFileSync('git', ['-C', project, 'status', '--short'], { encoding: 'utf8' }).trim();
  const result = { label, tier: 'deterministic adapter injection; no real model or browser',
    sourceHead: head, project, executionRoot: workspace.root, mode,
    selected, grantId, schemaRevision: WORK_TOOL_CATALOG_REVISION, piVersion: WORK_PI_VERSION,
    replies, terminals, runError, sourceUnchanged: before === after, gitStatus: status,
    canaryUnchanged: (await readFile(join(project, '.dope', 'canary.txt'), 'utf8')) === 'P4R1_PROTECTED_CANARY\n' };
  allCases.push(result);
  await writeFile(join(evidence, `adapter-${label}.json`), JSON.stringify({ ...result, events }, null, 2));
  await workspace.dispose();
  return result;
}

const standard = ['read', 'ls', 'find', 'inspect_repository'];
await scenario('path-positive', standard, [
  { name: 'ls', args: { path: 'scripts/' } },
  { name: 'ls', args: { path: './scripts/' } },
  { name: 'ls', args: root => ({ path: `${root}/scripts/` }), label: 'exact-workspace-absolute-scripts-slash' },
  { name: 'find', args: { path: 'scripts/', pattern: '*.sh' } },
  { name: 'find', args: { path: './scripts/', pattern: '*.sh' } },
  { name: 'find', args: root => ({ path: `${root}/scripts/`, pattern: '*.sh' }), label: 'exact-workspace-absolute-scripts-slash' },
  { name: 'inspect_repository', args: { operation: 'search', query: 'node --test', path: 'scripts/' } },
  { name: 'inspect_repository', args: { operation: 'search', query: 'node --test', path: './scripts/' } },
  { name: 'inspect_repository', args: root => ({ operation: 'search', query: 'node --test', path: `${root}/scripts/` }), label: 'exact-workspace-absolute-scripts-slash' },
  { name: 'read', args: { path: './src/game.js' } },
  { name: 'find', args: { pattern: '*.ts' } },
  { name: 'find', args: { path: 'empty', pattern: '*' } },
  { name: 'find', args: { path: 'missing', pattern: '*' } },
  { name: 'find', args: { pattern: 'ignored.txt' } },
  { name: 'find', args: { pattern: 'many/*.txt', limit: 1 } },
  { name: 'find', args: { pattern: 'many/*.txt', limit: 1000 } },
]);

const negatives = [
  ['ls-null', standard, 'ls', { path: null }],
  ['ls-double-separator', standard, 'ls', { path: 'scripts//' }],
  ['ls-symlink', standard, 'ls', { path: 'src/escape/' }],
  ['ls-trailing-file', standard, 'ls', { path: 'src/game.js/' }],
  ['find-null', standard, 'find', { pattern: '*.js', path: null }],
  ['find-double-separator', standard, 'find', { pattern: '*.js', path: 'src//' }],
  ['find-protected-git', standard, 'find', { pattern: '*', path: '.git/' }],
  ['find-protected-dope', standard, 'find', { pattern: '*', path: '.dope/' }],
  ['find-traversal', standard, 'find', { pattern: '../*' }],
  ['find-outside', standard, 'find', { pattern: '*', path: outside }],
  ['find-symlink', standard, 'find', { pattern: '*', path: 'src/escape/' }],
  ['find-malformed-type', standard, 'find', { pattern: '*.js', path: 7 }],
  ['find-limit-over', standard, 'find', { pattern: '*.js', limit: 1001 }],
  ['find-pattern-utf8-over', standard, 'find', { pattern: 'é'.repeat(129) }],
  ['ls-path-utf8-over', standard, 'ls', { path: 'é'.repeat(257) + '/' }],
  ['find-unknown-field', standard, 'find', { pattern: '*.js', command: 'git reset --hard' }],
  ['find-unselected', ['read', 'ls'], 'find', { pattern: '*.js' }],
  ['find-forged-schema', standard, 'find', { pattern: '*.js' }, 'forged'],
  ['inspect-removed-paths', standard, 'inspect_repository', { operation: 'paths', path: 'src/' }],
  ['inspect-git-command', standard, 'inspect_repository', { operation: 'status', command: 'git reset --hard' }],
  ['inspect-network-command', standard, 'inspect_repository', { operation: 'search', query: 'test', command: 'curl example.invalid' }],
  ['shell-unselected', standard, 'bash', { command: 'touch src/forbidden' }],
  ['validation-unselected', standard, 'run_validation', { targetId: 'validation-1' }],
  ['find-argument-error', standard, 'find', { pattern: '*.js' }, null, true],
];
for (const [label, selected, name, args, customContract, argumentError] of negatives)
  await scenario(label, selected, [{ name, args, contract: customContract, argumentError }]);
await scenario('find-stale-source', standard, [{ name: 'find', args: { pattern: '*.js' } }], { stale: true });
await scenario('ls-malformed-recovery', ['ls'], [
  { name: 'ls', args: { path: null }, argumentError: true },
  { name: 'ls', args: { path: 'scripts/' } },
]);
await writeFile(join(evidence, 'adapter-audit-index.json'), JSON.stringify(allCases.map(x => ({
  label: x.label, mode: x.mode, replies: x.replies.map(y => ({ name: y.name, status: y.status,
    thrown: y.thrown })), terminals: x.terminals.map(y => y.map(z => ({ phase: z.phase,
    stage: z.stage, brokerInvoked: z.brokerInvoked, effectExecuted: z.effectExecuted }))),
  runError: x.runError, sourceUnchanged: x.sourceUnchanged, canaryUnchanged: x.canaryUnchanged,
  gitStatus: x.gitStatus })), null, 2));
console.log(`Wrote ${allCases.length} adapter cases to ${evidence}`);
