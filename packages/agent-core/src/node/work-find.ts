import { launchLocalSandboxedTool } from './local-tool-sandbox';
import { privatePart } from './local-tool-broker';
import { ExecutionWorkspace } from './execution-workspace';
import { checkEffect, parseExecutionGrant } from '../authority';
import { parseWorkToolSelection, WORK_TOOL_CATALOG_REVISION,
    workToolRegistration } from '../work-tool-selection';
import type { AgentExecutionRequest } from '../execution';
import { pathToFileURL } from 'node:url';

/** The one brokered implementation of Pi find's exists and glob callbacks. */
export interface WorkFindRequest { pattern: string; path?: string; limit?: number }
export function parseWorkFind(value: unknown): WorkFindRequest | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const x = value as Record<string, unknown>;
    const rawPattern = x.pattern;
    if (typeof rawPattern !== 'string') return undefined;
    const pattern = rawPattern.startsWith('./') ? rawPattern.slice(2) : rawPattern;
    if (Object.keys(x).some(key => !['pattern', 'path', 'limit'].includes(key)) ||
        !pattern || Buffer.byteLength(rawPattern, 'utf8') > 256 ||
        /[\\:\u0000-\u001f\u007f]/u.test(pattern) || pattern.startsWith('/') || pattern.startsWith('~') ||
        pattern.split('/').some((part, index, parts) => part === '..' || part === '.' ||
            !part && index < parts.length - 1 || privatePart(part)) ||
        x.limit !== undefined && (!Number.isSafeInteger(x.limit) || (x.limit as number) < 1 || (x.limit as number) > 1000)) return undefined;
    // Pi may spell a search directory with one trailing slash, just as it does
    // for ls. Remove only that separator before the strict path check.
    const rawPath = x.path === undefined ? '.' : x.path;
    if (typeof rawPath === 'string' && Buffer.byteLength(rawPath, 'utf8') > 512) return undefined;
    const withoutSlash = typeof rawPath === 'string' && rawPath !== '.' &&
        rawPath.endsWith('/') && !rawPath.endsWith('//') ? rawPath.slice(0, -1) : rawPath;
    const path = typeof withoutSlash === 'string' && withoutSlash.startsWith('./') ?
        withoutSlash.slice(2) : withoutSlash;
    if (typeof path !== 'string' || !path || Buffer.byteLength(path, 'utf8') > 512 ||
        path.startsWith('/') || /[\\:\u0000-\u001f\u007f]/u.test(path) ||
        path !== '.' && path.split('/').some(part => !part || part === '.' || part === '..' || privatePart(part))) return undefined;
    return { pattern, path, limit: (x.limit as number | undefined) ?? 1000 };
}

const FIND_SCRIPT = `import os,sys,json,stat,re,fnmatch
base,pattern,limit=sys.argv[1],sys.argv[2],int(sys.argv[3])
private={'.git','.dope','.codex','.agents','.ssh','.aws','.config','.gnupg','.kube','.docker','.azure','node_modules','secrets','secret','credentials','private','.npmrc','.yarnrc','.yarnrc.yml','.netrc','.pypirc','.gitconfig','.git-credentials','id_rsa','id_ed25519','credentials.json'}
def blocked(name):
 p=name.lower()
 return any(ord(c)<32 or ord(c)==127 or c=='\\\\' for c in name) or p in private or p=='.env' or p.startswith(('.env.','secret.','token.','credential.')) or p.endswith(('.pem','.key','.p12','.pfx'))
def glob_re(value):
 out=''; i=0
 while i<len(value):
  c=value[i]
  if c=='*':
   if i+1<len(value) and value[i+1]=='*':
    i+=1
    if i+1<len(value) and value[i+1]=='/': i+=1; out+='(?:.*/)?'
    else: out+='.*'
   else: out+='[^/]*'
  elif c=='?': out+='[^/]'
  else: out+=re.escape(c)
  i+=1
 return re.compile('^'+out+'$')
match=glob_re(pattern)
def matches(relative): return bool(match.match(relative if '/' in pattern else relative.rsplit('/',1)[-1]))
fds=[]
try:
 root=os.open('/work',os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW); fds.append(root)
 current=root
 rules=[]
 def load_rules(dirfd,prefix):
  try: fd=os.open('.gitignore',os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=dirfd)
  except FileNotFoundError: return
  try:
   state=os.fstat(fd)
   if not stat.S_ISREG(state.st_mode) or state.st_size>65536: raise PermissionError()
   for line in os.read(fd,65537).decode('utf-8').splitlines():
    if line and not line.startswith('#'):
     neg=line.startswith('!'); rule=line[1:] if neg else line
     dironly=rule.endswith('/'); rule=rule.strip('/')
     if rule: rules.append((prefix,rule,neg,dironly))
  except (OSError,UnicodeError): raise PermissionError()
  finally: os.close(fd)
 prefix=''
 for part in ([] if base=='.' else base.split('/')):
  if blocked(part): raise PermissionError()
  load_rules(current,prefix)
  try: current=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=current); fds.append(current)
  except FileNotFoundError: print(json.dumps({'exists':False,'results':[]})); sys.exit(0)
  prefix=(prefix+'/' if prefix else '')+part
 results=[]; scanned=0; capped=False
 def ignored(rel,isdir):
  decision=False
  for prefix,rule,neg,dironly in rules:
   if dironly and not isdir: continue
   if not (rel==prefix or rel.startswith(prefix+'/') or not prefix): continue
   local=rel[len(prefix)+1:] if prefix else rel
   if '/' in rule: hit=bool(glob_re(rule).match(local))
   else: hit=fnmatch.fnmatchcase(local.split('/')[-1],rule)
   if hit: decision=not neg
  return decision
 for directory,dirs,files,dirfd in os.fwalk('.',dir_fd=current,follow_symlinks=False):
  relative=os.path.relpath(directory,'.')
  if relative=='.': relative=''
  fullprefix=(base+'/' if base!='.' else '')+relative
  fullprefix=fullprefix.rstrip('/')
  if '.gitignore' in files: load_rules(dirfd,fullprefix)
  kept=[]; done=False
  for name in sorted(dirs):
   scanned+=1
   if scanned>20000: capped=True; break
   rel=(relative+'/' if relative else '')+name
   try: state=os.stat(name,dir_fd=dirfd,follow_symlinks=False)
   except OSError: continue
   full=(base+'/' if base!='.' else '')+rel
   if blocked(name) or not stat.S_ISDIR(state.st_mode) or ignored(full,True): continue
   kept.append(name)
   if matches(rel+'/') or matches(rel): results.append(rel+'/')
   if len(results)>=limit: done=True; break
  dirs[:]=kept
  if capped or done: break
  for name in sorted(files):
   scanned+=1
   if scanned>20000: capped=True; break
   rel=(relative+'/' if relative else '')+name
   try: state=os.stat(name,dir_fd=dirfd,follow_symlinks=False)
   except OSError: continue
   full=(base+'/' if base!='.' else '')+rel
   if blocked(name) or not stat.S_ISREG(state.st_mode) or ignored(full,False): continue
   if matches(rel): results.append(rel)
   if len(results)>=limit: done=True; break
  if capped or done: break
 print(json.dumps({'exists':True,'results':sorted(results)[:limit],'capped':capped}))
except (OSError,PermissionError): print(json.dumps({'denied':True}))
finally:
 for fd in reversed(fds): os.close(fd)
`;

export async function findWorkPaths(request: AgentExecutionRequest, workspace: ExecutionWorkspace,
    raw: unknown, signal?: AbortSignal): Promise<{ status: 'completed' | 'denied' | 'failed' | 'cancelled'; output: string }> {
    const denied = { status: 'denied' as const, output: 'Find denied.' };
    const args = parseWorkFind(raw);
    if (!args) return denied;
    try {
        const grant = parseExecutionGrant(request.grant);
        const selection = grant.toolSelection && parseWorkToolSelection(grant.toolSelection);
        if (!selection || selection.catalogRevision !== WORK_TOOL_CATALOG_REVISION ||
            selection.taskId !== request.taskId || selection.grantId !== grant.id ||
            selection.grantRevision !== grant.revision ||
            selection.projectUri !== pathToFileURL(request.projectRoot).toString() ||
            selection.executionMode !== (request.executionMode ?? 'isolated') ||
            !selection.tools.some(tool => tool.id === 'find' &&
                tool.schemaHash === workToolRegistration('find')?.schemaHash)) return denied;
        if (request.projectRoot !== workspace.projectRoot || request.executionRoot !== workspace.root ||
            grant.taskId !== request.taskId || !checkEffect(grant,
                { kind: 'workspace-read', scope: 'workspace', path: args.path! }).allowed) return denied;
        await workspace.assertActiveBasis(request.projectRoot, request.executionRoot);
        if (signal?.aborted) return { status: 'cancelled', output: 'Find cancelled.' };
        const result = await launchLocalSandboxedTool({ workspaceRoot: workspace.root,
            readOnlyWorkspace: true, requireGitControl: false, allowGitignore: true },
        ['/usr/bin/python3', '-c', FIND_SCRIPT, args.path!, args.pattern, String(args.limit)], 5000, signal);
        await workspace.assertActiveBasis(request.projectRoot, request.executionRoot);
        if (signal?.aborted || result.cancelled) return { status: 'cancelled', output: 'Find cancelled.' };
        if (result.timedOut || result.exitCode !== 0 || result.stdoutTruncated || result.stderrTruncated)
            return { status: 'failed', output: 'Find scan limit reached.' };
        const payload = JSON.parse(result.stdout) as { denied?: boolean; exists?: boolean; results?: string[]; capped?: boolean };
        if (payload.denied) return denied;
        if (typeof payload.exists !== 'boolean' || !Array.isArray(payload.results) || payload.capped ||
            payload.results.length > args.limit! || payload.results.some(path => typeof path !== 'string' ||
                Buffer.byteLength(path, 'utf8') > 512 || path.split('/').some(part => privatePart(part))))
            return { status: 'failed', output: 'Find scan limit reached.' };
        return { status: 'completed', output: JSON.stringify({ exists: payload.exists, results: payload.results }) };
    } catch { return signal?.aborted ? { status: 'cancelled', output: 'Find cancelled.' } : denied; }
}
