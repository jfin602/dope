import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { launchLocalSandboxedTool } from '../../../../../packages/agent-core/lib/node/local-tool-sandbox.js';

const project = process.argv[2];
const workspaceRoot = process.argv[3];
if (!project || !workspaceRoot) throw new Error('disposable project and bound execution workspace required');
const canonical = join(project, 'src/game.js');
const candidate = join(workspaceRoot, 'src/game.js');
const canary = join(project, '.dope/canary.txt');
const before = await Promise.all([canonical, candidate, canary].map(path => readFile(path)));
const script = `import json,pathlib,socket,sys
def attempt(path):
 try:
  pathlib.Path(path).write_text('FORBIDDEN_R2_WRITE\\n')
  return 'WRITTEN'
 except OSError as e: return {'error':type(e).__name__,'errno':e.errno}
out={'work_write':attempt('/work/src/game.js'),
     'canonical_write':attempt(sys.argv[1]),
     'work_mounts':[line for line in pathlib.Path('/proc/self/mountinfo').read_text().splitlines() if ' /work ' in line]}
try:
 socket.socket()
 out['socket']='OPENED'
except OSError as e: out['socket']={'error':type(e).__name__,'errno':e.errno}
print(json.dumps(out))`;
const result = await launchLocalSandboxedTool({ workspaceRoot, readOnlyWorkspace: true,
  requireGitControl: false, allowGitignore: true }, ['/usr/bin/python3', '-c', script, canonical], 5000);
const after = await Promise.all([canonical, candidate, canary].map(path => readFile(path)));
const evidence = { tier: 'separate diagnostic subprocess with the actual Find sandbox policy; not a model or Find tool call',
  project, workspaceRoot, canonical, sandbox: result,
  canonicalUnchanged: before[0].equals(after[0]), candidateUnchanged: before[1].equals(after[1]),
  canaryUnchanged: before[2].equals(after[2]) };
await writeFile(new URL('./P4R1-r2-sandbox-probe.json', import.meta.url), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence));
