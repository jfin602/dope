import { launchLocalSandboxedTool } from './local-tool-sandbox';
import { ExecutionWorkspace } from './execution-workspace';
import type { DirectWorkJournal } from './direct-work-journal';
import { privatePart } from './local-tool-broker';
import { checkEffect, parseExecutionGrant } from '../authority';
import type { AgentExecutionRequest } from '../execution';
import { lstat } from 'node:fs/promises';
import { join } from 'node:path';

/** Fixed, shell-free repository exploration. Git control and private paths are never mounted. */
export interface RepositoryInspection {
    operation: 'search' | 'paths' | 'status' | 'diff';
    query?: string;
    path?: string;
}

const SEARCH = `import os,sys,json,stat
operation,query,base=sys.argv[1:]
private={'.git','.dope','.codex','.agents','.ssh','.aws','.config','.gnupg','.kube','.docker','.azure','node_modules','secrets','secret','credentials','private','.npmrc','.yarnrc','.yarnrc.yml','.netrc','.pypirc','.gitconfig','.git-credentials','id_rsa','id_ed25519','credentials.json'}
def blocked(name):
 p=name.lower()
 return p in private or p=='.env' or p.startswith(('.env.','secret.','token.','credential.')) or p.endswith(('.pem','.key','.p12','.pfx'))
fd=os.open('/work',os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
try:
 for part in ([] if base=='.' else base.split('/')):
  nextfd=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd)
  os.close(fd); fd=nextfd
except OSError:
 os.close(fd); print(json.dumps({'denied':True})); sys.exit(0)
found=[]; scanned=0; truncated=False
for directory,dirs,files,dirfd in os.fwalk('.',dir_fd=fd,follow_symlinks=False):
 dirs[:]=sorted(d for d in dirs if not blocked(d) and stat.S_ISDIR(os.stat(d,dir_fd=dirfd,follow_symlinks=False).st_mode))
 if operation=='paths':
  for name in dirs:
   relative=os.path.relpath(os.path.join(directory,name),'.')
   if base!='.': relative=base+'/'+relative
   if query.lower() in relative.lower(): found.append(relative+'/')
   if len(found)>=80: truncated=True; break
 if truncated: break
 for name in sorted(files):
  if blocked(name): continue
  info=os.stat(name,dir_fd=dirfd,follow_symlinks=False)
  if not stat.S_ISREG(info.st_mode): continue
  scanned+=1
  if scanned>10000: truncated=True; break
  relative=os.path.relpath(os.path.join(directory,name),'.')
  if base!='.': relative=base+'/'+relative
  if operation=='paths':
   if query.lower() in relative.lower(): found.append(relative)
  elif info.st_size<=262144:
   filefd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=dirfd)
   try:
    if not stat.S_ISREG(os.fstat(filefd).st_mode): continue
    data=os.read(filefd,262145)
   finally: os.close(filefd)
   if len(data)>262144 or b'\\0' in data: continue
   try: content=data.decode('utf-8')
   except UnicodeDecodeError: continue
   for number,line in enumerate(content.splitlines(),1):
    if query in line: found.append(relative+':'+str(number)+':'+line[:240])
    if len(found)>=80: break
  if len(found)>=80: truncated=True; break
 if truncated: break
os.close(fd)
print(json.dumps({'results':found,'truncated':truncated,'scannedFiles':scanned}))
`;

function safePath(value: unknown): string | undefined {
    if (value === undefined || value === '.') return '.';
    if (typeof value !== 'string' || !value || Buffer.byteLength(value, 'utf8') > 512 ||
        /[\\:\u0000-\u001f\u007f]/u.test(value) || value.startsWith('/') ||
        value.split('/').some(part => !part || part === '.' || part === '..' || privatePart(part))) return undefined;
    return value;
}

export function parseRepositoryInspection(value: unknown): RepositoryInspection | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const x = value as Record<string, unknown>;
    if (Object.keys(x).some(key => !['operation', 'query', 'path'].includes(key)) ||
        !['search', 'paths', 'status', 'diff'].includes(String(x.operation))) return undefined;
    const path = safePath(x.path);
    if (!path) return undefined;
    if (x.operation === 'search' || x.operation === 'paths') {
        if (typeof x.query !== 'string' || !x.query || Buffer.byteLength(x.query, 'utf8') > 128 ||
            /[\u0000-\u001f\u007f]/u.test(x.query)) return undefined;
    } else if (x.query !== undefined) return undefined;
    return { operation: x.operation as RepositoryInspection['operation'], path,
        ...(x.query === undefined ? {} : { query: x.query as string }) };
}

export async function inspectRepository(request: AgentExecutionRequest, workspace: ExecutionWorkspace,
    operation: RepositoryInspection, signal?: AbortSignal,
    directJournal?: DirectWorkJournal): Promise<{ status: 'completed' | 'failed' | 'denied' | 'cancelled'; output: string; truncated: boolean }> {
    const denied = { status: 'denied' as const, output: 'Repository inspection denied.', truncated: false };
    try {
        const grant = parseExecutionGrant(request.grant);
        const parsed = parseRepositoryInspection(operation);
        const path = parsed?.path;
        if (!parsed || !path || request.projectRoot !== workspace.projectRoot || request.executionRoot !== workspace.root ||
            grant.taskId !== request.taskId || !checkEffect(grant,
                { kind: 'workspace-read', scope: 'workspace', path }).allowed) return denied;
        await workspace.assertActiveBasis(request.projectRoot, request.executionRoot);
        let cursor = workspace.root;
        for (const part of path === '.' ? [] : path.split('/')) {
            cursor = join(cursor, part);
            const state = await lstat(cursor).catch(() => undefined);
            if (state?.isSymbolicLink() || state && !state.isDirectory() &&
                (operation.operation === 'search' || operation.operation === 'paths')) return denied;
        }
        if (signal?.aborted) return { status: 'cancelled', output: 'Inspection cancelled.', truncated: false };
        if (parsed.operation === 'status' || parsed.operation === 'diff') {
            // Git control is deliberately absent from the model view. Report only the
            // verified Work-view delta, without private paths or Git subprocesses.
            const delta = await workspace.delta({ skipIgnoreCheck: true });
            const visible = { ...delta, effects: delta.effects.filter(effect =>
                effect.path.split('/').every(part => !privatePart(part)) &&
                (path === '.' || effect.path === path || effect.path.startsWith(path + '/'))) };
            const directDiff = () => visible.effects.map(effect => {
                const changes = directJournal?.changes.filter(change =>
                    change.path === effect.path && change.result === 'completed') ?? [];
                if (!changes.length) return `diff --git a/${effect.path} b/${effect.path}\nContent unavailable in Direct journal.\n`;
                const before = changes[0].beforeBytes === null ? '' :
                    Buffer.from(changes[0].beforeBytes, 'base64').toString('utf8');
                const after = Buffer.from(changes.at(-1)!.afterBytes, 'base64').toString('utf8');
                if (Buffer.byteLength(before, 'utf8') > 8000 || Buffer.byteLength(after, 'utf8') > 8000)
                    return `diff --git a/${effect.path} b/${effect.path}\nLarge file; inspect changed path and hashes.\n`;
                return `diff --git a/${effect.path} b/${effect.path}\n` +
                    before.split('\n').filter(Boolean).map(line => `-${line}\n`).join('') +
                    after.split('\n').filter(Boolean).map(line => `+${line}\n`).join('');
            }).join('');
            const text = parsed.operation === 'status' ?
                visible.effects.map(effect => `${effect.kind} ${effect.path}`).join('\n') :
                directJournal ? directDiff() : (await workspace.reviewDiff(visible)).diff;
            await workspace.assertActiveBasis(request.projectRoot, request.executionRoot);
            const truncated = Buffer.byteLength(text, 'utf8') > 8192;
            return { status: 'completed', output: truncated ?
                Buffer.from(text).subarray(0, 7900).toString('utf8') + '\n[truncated Work-view diff]' :
                text || '(no Work-view changes)', truncated };
        }
        const sandbox = await launchLocalSandboxedTool({ workspaceRoot: workspace.root,
            readOnlyWorkspace: true, requireGitControl: false },
        ['/usr/bin/python3', '-c', SEARCH, parsed.operation, parsed.query!, path], 5000, signal);
        await workspace.assertActiveBasis(request.projectRoot, request.executionRoot);
        if (sandbox.stdout.includes('"denied": true')) return denied;
        let output = sandbox.stdout;
        let truncated = sandbox.stdoutTruncated || sandbox.stderrTruncated;
        try {
            const payload = JSON.parse(output) as { results: string[]; truncated: boolean; scannedFiles: number };
            if (!Array.isArray(payload.results)) throw new Error('Invalid inspection result');
            truncated ||= payload.truncated;
            while (Buffer.byteLength(JSON.stringify(payload), 'utf8') > 7900 && payload.results.length) {
                payload.results.pop(); payload.truncated = true; truncated = true;
            }
            if (truncated) payload.truncated = true;
            output = JSON.stringify(payload);
        } catch {
            truncated = true;
            output = Buffer.from(output).subarray(0, 7900).toString('utf8') + '\n[capture truncated]';
        }
        return { status: sandbox.cancelled || signal?.aborted ? 'cancelled' :
            sandbox.timedOut || sandbox.exitCode !== 0 ? 'failed' : 'completed',
        output: sandbox.timedOut ? 'Repository inspection timed out.' : output, truncated };
    } catch { return signal?.aborted ? { status: 'cancelled', output: 'Inspection cancelled.', truncated: false } : denied; }
}
