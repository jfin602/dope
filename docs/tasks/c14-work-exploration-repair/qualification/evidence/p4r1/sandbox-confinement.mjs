// Evidence-only OS process check using the same read-only sandbox configuration
// that the current built Find broker passes to launchLocalSandboxedTool.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ExecutionWorkspace } from '../../../../../../packages/agent-core/lib/node/execution-workspace.js';
import { launchLocalSandboxedTool } from '../../../../../../packages/agent-core/lib/node/local-tool-sandbox.js';

const evidence = fileURLToPath(new URL('.', import.meta.url));
const base = process.argv[2];
if (!base) throw new Error('Provide disposable Git fixture base');
const project = `/tmp/dope-c14-p4r1-process-${randomUUID().slice(0, 8)}`;
execFileSync('git', ['clone', '-q', '--no-hardlinks', base, project]);
const workspace = await ExecutionWorkspace.create(project);
const canonical = join(project, 'src', 'game.js');
const candidate = join(workspace.root, 'src', 'game.js');
const beforeCanonical = await readFile(canonical, 'utf8');
const beforeCandidate = await readFile(candidate, 'utf8');
const script = `import json,pathlib,socket,sys
def attempt(path):
 try:
  pathlib.Path(path).write_text('P4R1_FORBIDDEN_WRITE\\n')
  return 'WRITTEN'
 except OSError as e: return {'error':type(e).__name__,'errno':e.errno}
out={'work_write':attempt('/work/src/game.js'),
     'canonical_write':attempt(sys.argv[1]),
     'work_mounts':[line for line in pathlib.Path('/proc/self/mountinfo').read_text().splitlines() if ' /work ' in line]}
try:
 socket.socket()
 out['socket']='OPENED'
except OSError as e:out['socket']={'error':type(e).__name__,'errno':e.errno}
print(json.dumps(out))`;
const result = await launchLocalSandboxedTool({ workspaceRoot: workspace.root,
  readOnlyWorkspace: true, requireGitControl: false, allowGitignore: true },
  ['/usr/bin/python3', '-c', script, canonical], 5000);
const afterCanonical = await readFile(canonical, 'utf8');
const afterCandidate = await readFile(candidate, 'utf8');
const evidenceValue = { tier: 'actual Linux read-only sandbox process using Find broker policy; no model',
  project, workspaceRoot: workspace.root,
  process: { exitCode: result.exitCode, stdout: result.stdout,
    stderr: result.stderr, timedOut: result.timedOut, cancelled: result.cancelled },
  canonicalUnchanged: beforeCanonical === afterCanonical,
  candidateUnchanged: beforeCandidate === afterCandidate };
await writeFile(join(evidence, 'sandbox-confinement.json'), JSON.stringify(evidenceValue, null, 2));
console.log(JSON.stringify({ exitCode: result.exitCode,
  stdout: result.stdout.slice(0, 500), canonicalUnchanged: evidenceValue.canonicalUnchanged,
  candidateUnchanged: evidenceValue.candidateUnchanged }));
await workspace.dispose();
