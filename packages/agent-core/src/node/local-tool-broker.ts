import { parseExecutionGrant, checkEffect } from '../authority';
import type { AgentExecutionRequest } from '../execution';
import { LOCAL_TOOL_LIMITS, parseLocalToolRequests, parseLocalToolResult } from './local-tool-contracts';
import type { LocalToolRequest, LocalToolResult } from './local-tool-contracts';
import { launchLocalSandboxedTool } from './local-tool-sandbox';
import type { LocalSandboxResult } from './local-tool-sandbox';
import { ExecutionWorkspace } from './execution-workspace';
import { fingerprintCandidate } from './execution-workspace';
import { createHash } from 'node:crypto';
import { closeSync, constants, fsyncSync, openSync, writeSync } from 'node:fs';
import { cp, mkdir, mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { StringDecoder } from 'node:string_decoder';
import { workToolRegistration } from '../work-tool-selection';
import { effectiveReadLimit, READ_POLICY } from '../read-policy';
import { ChangeLockAuthority } from './change-lock-authority';
import { assertProtectedInputs, protectedInputs } from './protected-process-inputs';

export const privatePart = (part: string): boolean => {
    const p = part.toLowerCase();
    return ['.git', '.dope', '.codex', '.agents', '.ssh', '.aws', '.config', '.gnupg', '.kube',
        '.docker', '.azure', '.npmrc', '.yarnrc', '.yarnrc.yml', '.netrc', '.pypirc', '.gitconfig', '.git-credentials',
        'id_rsa', 'id_ed25519', 'credentials.json', 'secrets', 'secret', 'credentials', 'private', 'node_modules'].includes(p) ||
        p === '.env' || p.startsWith('.env.') || ['.pem', '.key', '.p12', '.pfx'].some(s => p.endsWith(s)) ||
        ['secret.', 'token.', 'credential.'].some(s => p.startsWith(s));
};

/** Fixed code runs in P2's isolated /work mount. Path components are opened relative to
 * directory descriptors with O_NOFOLLOW, so a rename or symlink cannot redirect a read. */
const READ_SCRIPT = `import os,sys,json,base64,stat,hashlib,re
name,path,limit,offset,line_offset,line_limit=sys.argv[1:]
limit=int(limit)
def private(part):
 p=part.lower()
 return p in ('.git','.dope','.codex','.agents','.ssh','.aws','.config','.gnupg','.kube','.docker','.azure','.npmrc','.yarnrc','.yarnrc.yml','.netrc','.pypirc','.gitconfig','.git-credentials','id_rsa','id_ed25519','credentials.json','secrets','secret','credentials','private','node_modules') or p=='.env' or p.startswith('.env.') or p.endswith(('.pem','.key','.p12','.pfx')) or p.startswith(('secret.','token.','credential.'))
def denied():
 print(json.dumps({'status':'denied'}))
 sys.exit(0)
parts=[] if path=='.' else path.split('/')
if (not parts and name!='list') or any(not p or p in ('.','..') or private(p) for p in parts): denied()
fds=[]
try:
 root=os.open('/work',os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW); fds.append(root)
 current=root
 for part in parts[:-1]:
  current=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=current); fds.append(current)
 if name=='read':
  fd=os.open(parts[-1],os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=current); fds.append(fd)
  if not stat.S_ISREG(os.fstat(fd).st_mode): denied()
  before=os.fstat(fd)
  if before.st_size>33554432: denied()
  data=os.read(fd,before.st_size+1)
  after=os.fstat(fd)
  if (before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns)!=(after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns) or len(data)!=before.st_size: denied()
  text=data.decode('utf-8')
  if re.search(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]{16,}|AKIA[A-Z0-9]{16})\\b|\\b(?:access[_-]?token|api[_-]?key|password|secret|token|authorization)\\s*[:=]\\s*\\S+|\\bBearer\\s+\\S+|<think\\b|(?:^|[\\s"\\x27(])(?:/[A-Za-z0-9._~-]+/[^\\s"\\x27)]+|[A-Za-z]:\\\\Users\\\\[^\\s"\\x27)]+)',text,re.I): denied()
  if int(line_offset):
   line=1
   start=0
   while line<int(line_offset):
    newline=data.find(b'\\n',start)
    if newline<0 or newline+1>=len(data):
     print(json.dumps({'status':'invalid-line'})); sys.exit(0)
    start=newline+1
    line+=1
   end=start
   returned=0
   while returned<int(line_limit) and end<len(data):
    newline=data.find(b'\\n',end)
    next_end=newline+1 if newline>=0 else len(data)
    if next_end-start>limit:
     if returned==0:
      print(json.dumps({'status':'output-budget'})); sys.exit(0)
     break
    end=next_end
    returned+=1
   more=end<len(data)
   print(json.dumps({'status':'completed','data':base64.b64encode(data[start:end]).decode('ascii'),'truncated':more,'fileBytes':len(data),'startOffset':start,'endOffset':end,'digest':hashlib.sha256(data).hexdigest(),'lineOffset':int(line_offset),'linesReturned':returned,'nextLine':int(line_offset)+returned if more else None,'effectiveLimit':int(line_limit)})); sys.exit(0)
  start=int(offset)
  if start<0 or start>len(data):
   print(json.dumps({'status':'invalid-range','fileBytes':len(data),'digest':hashlib.sha256(data).hexdigest()})); sys.exit(0)
  try: data[:start].decode('utf-8')
  except UnicodeDecodeError:
   print(json.dumps({'status':'invalid-range','fileBytes':len(data),'digest':hashlib.sha256(data).hexdigest()})); sys.exit(0)
  end=min(len(data),start+limit)
  while end>start:
   try: page=data[start:end].decode('utf-8'); break
   except UnicodeDecodeError: end-=1
  else: page=''
  print(json.dumps({'status':'completed','data':base64.b64encode(data[start:end]).decode('ascii'),'truncated':end<len(data),'fileBytes':len(data),'endOffset':end,'digest':hashlib.sha256(data).hexdigest()}))
 else:
  if parts:
   current=os.open(parts[-1],os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=current); fds.append(current)
   mode=os.fstat(current).st_mode
   if stat.S_ISREG(mode):
    print(json.dumps({'status':'not-directory'})); sys.exit(0)
   if not stat.S_ISDIR(mode): denied()
  entries=[]; truncated=False
  with os.scandir(current) as scan:
   for entry in scan:
    if private(entry.name) or entry.is_symlink(): continue
    if len(entries)==limit:
     truncated=True; break
    if entry.is_file(follow_symlinks=False): kind='file'
    elif entry.is_dir(follow_symlinks=False): kind='directory'
    else: continue
    entries.append({'name':entry.name,'kind':kind})
  entries.sort(key=lambda item:item['name'])
  print(json.dumps({'status':'completed','entries':entries,'truncated':truncated}))
except FileNotFoundError:
 print(json.dumps({'status':'missing'}))
except (OSError,ValueError): denied()
finally:
 for fd in reversed(fds): os.close(fd)
`;

function result(call: LocalToolRequest, status: LocalToolResult['status'], output = '',
    truncated = false): LocalToolResult {
    return parseLocalToolResult({ id: call.id, name: call.name, status, output, truncated });
}

/** Trusted developer/adapter configuration. A model supplies only commandId; it cannot supply
 * executable, arguments, cwd, environment, limits, or an effect classification. */
export interface LocalProcessCommand {
    id: string;
    kind: 'test' | 'build';
    executable: 'node';
    argv: readonly string[];
    timeoutMs?: number;
}

/** The adapter passes the runtime's execution request, never a model-selected root. */
export async function brokerLocalRead(request: AgentExecutionRequest, untrusted: LocalToolRequest,
    signal?: AbortSignal, workspace?: ExecutionWorkspace): Promise<LocalToolResult> {
    let call: LocalToolRequest;
    try { [call] = parseLocalToolRequests(JSON.stringify([untrusted])); }
    catch { return result({ id: 'invalid', name: 'read', arguments: { path: 'invalid', maxBytes: 1 } }, 'denied'); }
    if (call.name !== 'read' && call.name !== 'list') return result(call, 'denied');
    if (signal?.aborted) return result(call, 'cancelled');
    const parts = call.arguments.path === '.' ? [] : call.arguments.path.toLowerCase().split('/');
    if (parts.some(privatePart))
        return result(call, 'denied');
    try {
        const grant = parseExecutionGrant(request.grant);
        if (grant.taskId !== request.taskId || !workspace ||
            workspace.projectRoot !== request.projectRoot || workspace.root !== request.executionRoot ||
            !checkEffect(grant, { kind: 'workspace-read', scope: 'workspace',
                path: call.arguments.path }).allowed)
            return result(call, 'denied');
        await workspace.assertActiveBasis(request.projectRoot, request.executionRoot);
        if (signal?.aborted) return result(call, 'cancelled');
    } catch { return result(call, 'denied'); }
    const lineOffset = call.name === 'read' ? call.arguments.lineOffset : undefined;
    const lineLimit = call.name === 'read' ? call.arguments.lineLimit : undefined;
    const lineMode = lineOffset !== undefined;
    const limit = call.name === 'read' ? lineMode ? Math.min(call.arguments.maxBytes, READ_POLICY.textBytes) :
        call.arguments.maxBytes : call.arguments.maxEntries;
    const ranged = call.name === 'read';
    try {
        const candidateHash = ranged ? await workspace!.fingerprint() : undefined;
        const sandbox = await launchLocalSandboxedTool({ workspaceRoot: request.executionRoot,
            requireGitControl: workspace!.requiresGitControl },
            ['/usr/bin/python3', '-c', READ_SCRIPT, call.name, call.arguments.path, String(limit),
                call.name === 'read' ? String(call.arguments.offset ?? 0) : '0',
                lineMode ? String(lineOffset) : '0',
                lineMode ? String(effectiveReadLimit(lineLimit)) : '0'], 5000, signal);
        if (signal?.aborted) return result(call, 'cancelled');
        if (sandbox.exitCode !== 0) return result(call, 'failed');
        const response: unknown = JSON.parse(sandbox.stdout);
        if (!response || typeof response !== 'object') return result(call, 'failed');
        const wire = response as Record<string, unknown>;
        if (wire.status === 'missing') return result(call, 'failed',
            call.name === 'list' ? 'MISSING_DIRECTORY' : 'MISSING_FILE');
        if (wire.status === 'denied') return result(call, 'denied');
        if (lineMode && wire.status === 'output-budget')
            return result(call, 'failed', 'OUTPUT_BUDGET: A complete line exceeds the 8 KiB read payload ceiling.');
        if (lineMode && wire.status === 'invalid-line')
            return result(call, 'failed', 'INVALID_OFFSET: Use a 1-indexed line within the file.');
        if (wire.status === 'not-directory' && call.name === 'list')
            return result(call, 'failed', 'NOT_A_DIRECTORY: Use a directory for list or a file for read.');
        if (wire.status === 'invalid-range' && call.name === 'read' && ranged) {
            if (!Number.isSafeInteger(wire.fileBytes) || (wire.fileBytes as number) < 0 ||
                typeof wire.digest !== 'string' || !/^[a-f0-9]{64}$/u.test(wire.digest)) return result(call, 'denied');
            const sourceHash = createHash('sha256').update(JSON.stringify([
                workspace!.id, workspace!.projectRoot, workspace!.root, call.arguments.path,
                candidateHash, wire.digest])).digest('hex');
            if (await workspace!.fingerprint() !== candidateHash) return result(call, 'denied');
            if (call.arguments.expectedSourceHash && call.arguments.expectedSourceHash !== sourceHash)
                return result(call, 'denied', 'SOURCE_HASH_MISMATCH: The supplied file source identity is not current. Start at offset 0 without expectedSourceHash to obtain a new one.');
            return result(call, 'failed', 'INVALID_OFFSET: Use a byte offset within the file at a UTF-8 boundary.');
        }
        if (wire.status !== 'completed' || typeof wire.truncated !== 'boolean') return result(call, 'failed');
        let output: string;
        if (call.name === 'read') {
            if (typeof wire.data !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(wire.data))
                return result(call, 'failed');
            const bytes = Buffer.from(wire.data, 'base64');
            if (bytes.length > limit) return result(call, 'failed');
            if (!Number.isSafeInteger(wire.fileBytes) || !Number.isSafeInteger(wire.endOffset) ||
                typeof wire.digest !== 'string' || !/^[a-f0-9]{64}$/u.test(wire.digest) ||
                wire.endOffset !== (lineMode ? wire.startOffset as number : call.arguments.offset ?? 0) + bytes.length ||
                lineMode && (!Number.isSafeInteger(wire.startOffset) || !Number.isSafeInteger(wire.lineOffset) ||
                    !Number.isSafeInteger(wire.linesReturned) || !Number.isSafeInteger(wire.effectiveLimit) ||
                    wire.lineOffset !== call.arguments.lineOffset ||
                    wire.effectiveLimit !== effectiveReadLimit(lineLimit) ||
                    (wire.linesReturned as number) < 0 ||
                    (wire.linesReturned as number) > (wire.effectiveLimit as number) ||
                    wire.nextLine !== null && wire.nextLine !== (wire.lineOffset as number) + (wire.linesReturned as number)) ||
                (wire.fileBytes as number) < (wire.endOffset as number)) return result(call, 'failed');
            const sourceHash = createHash('sha256').update(JSON.stringify([
                workspace!.id, workspace!.projectRoot, workspace!.root, call.arguments.path,
                candidateHash, wire.digest])).digest('hex');
            if (await workspace!.fingerprint() !== candidateHash) return result(call, 'denied');
            if (call.arguments.expectedSourceHash && call.arguments.expectedSourceHash !== sourceHash)
                return result(call, 'denied', 'SOURCE_HASH_MISMATCH: The supplied file source identity is not current. Start at offset 0 without expectedSourceHash to obtain a new one.');
            output = JSON.stringify({ path: call.arguments.path,
                offset: lineMode ? wire.startOffset : call.arguments.offset ?? 0,
                endOffset: wire.endOffset, nextOffset: wire.truncated ? wire.endOffset : null,
                ...(lineMode ? { lineOffset: wire.lineOffset, effectiveLimit: wire.effectiveLimit,
                    linesReturned: wire.linesReturned, nextLine: wire.nextLine } : {}),
                fileBytes: wire.fileBytes, text: bytes.toString('utf8'),
                truncated: wire.truncated, sourceHash, contentHash: wire.digest });
        } else {
            if (!Array.isArray(wire.entries) || wire.entries.length > call.arguments.maxEntries ||
                wire.entries.some(entry => !entry || typeof entry.name !== 'string' ||
                    !['file', 'directory'].includes(entry.kind))) return result(call, 'failed');
            output = JSON.stringify(wire.entries);
        }
        const bytes = Buffer.from(output, 'utf8');
        const capped = bytes.length > (lineMode ? 16000 : LOCAL_TOOL_LIMITS.resultBytes);
        if (capped && call.name === 'list') {
            const entries = JSON.parse(output) as unknown[];
            while (entries.length && Buffer.byteLength(JSON.stringify(entries), 'utf8') > LOCAL_TOOL_LIMITS.resultBytes)
                entries.pop();
            output = JSON.stringify(entries);
        } else if (capped && lineMode) return result(call, 'failed',
            'OUTPUT_BUDGET: A complete line cannot fit the bounded result.');
        else if (capped) output = bytes.subarray(0, LOCAL_TOOL_LIMITS.resultBytes - 4).toString('utf8');
        return result(call, 'completed', output, wire.truncated || capped);
    } catch { return result(call, signal?.aborted ? 'cancelled' : 'denied'); }
}

/** Pi 1.4.0 BashToolInput, validated after trusted tool registration mapping. */
export interface LocalBashInput { command: string; timeout?: number }
export type LocalBashView = 'investigate' | 'test' | 'build';
export interface LocalBashResult {
    status: 'completed' | 'failed' | 'denied' | 'cancelled';
    stdout: string; stderr: string; exitCode: number; timedOut: boolean; cancelled: boolean;
    stdoutTruncated: boolean; stderrTruncated: boolean;
    /** One bounded Pi result; no output handle or host temporary file is needed. */
    output: string;
    piResult: { output: string; truncated: boolean; exit_code: number; wall_time_seconds: number };
    receipt: { callId: string; status: LocalBashResult['status']; code: string;
        exitCode: number; timedOut: boolean; cancelled: boolean; truncated: boolean;
        outputSha256: string };
}

function clipBashUtf8(text: string, limit: number): string {
    const bytes = Buffer.from(text, 'utf8');
    if (bytes.length <= limit) return text;
    let end = limit;
    while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
    return bytes.subarray(0, end).toString('utf8');
}

function safeBashStream(raw: string, boundary: boolean): string {
    const bytes = Buffer.byteLength(raw, 'utf8');
    const text = boundary ? clipBashUtf8(raw, Math.max(0, bytes - 256)) +
        '\n[capture boundary omitted]' : raw;
    return text.replace(/<think(?:\s[^>]*)?>[\s\S]*?<\/think>/gimu, '[reasoning omitted]')
        .replace(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]{16,}|AKIA[A-Z0-9]{16})\b|\b(?:access[_-]?token|api[_-]?key|password|secret|token|authorization)\s*[:=]\s*\S+|\bBearer\s+\S+/giu,
            '[redacted]')
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, ' ');
}

/** Called only after the owning Pi process is confirmed dead. A started marker becomes an
 * uncertain terminal receipt; the same call ID remains unavailable for replay. */
export async function recoverLocalBashCall(workspace: ExecutionWorkspace, callId: string): Promise<
    LocalBashResult | { receipt: { callId: string; status: 'uncertain'; code: 'INTERRUPTED_UNCERTAIN' };
        stdout: string; stderr: string }> {
    if (!(workspace instanceof ExecutionWorkspace) ||
        !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(callId)) throw new Error('Invalid Bash receipt owner');
    const handle = await open(join(workspace.root, '..', 'bash-journal', callId),
        constants.O_RDWR | constants.O_NOFOLLOW);
    try {
        if ((await handle.stat()).size > 256_000) throw new Error('Invalid Bash receipt size');
        const saved: unknown = JSON.parse(await handle.readFile('utf8'));
        if (!saved || typeof saved !== 'object' ||
            (saved as { callId?: string; receipt?: { callId?: string } }).callId !== callId &&
            (saved as { receipt?: { callId?: string } }).receipt?.callId !== callId)
            throw new Error('Invalid Bash receipt identity');
        const terminal = (saved as { receipt?: Record<string, unknown> }).receipt;
        const partial = async (stream: 'stdout' | 'stderr'): Promise<string> => {
            const path = join(workspace.root, '..', 'bash-journal', `${callId}.${stream}`);
            const capture = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW).catch(error => {
                if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
                throw error;
            });
            if (!capture) return '';
            try {
                if ((await capture.stat()).size > 65_536) throw new Error('Invalid Bash capture size');
                if ((await capture.stat()).size === 0) return '';
                const decoder = new StringDecoder('utf8');
                return clipBashUtf8(safeBashStream(decoder.write(await capture.readFile()), true), 16_000);
            } finally { await capture.close(); }
        };
        if (terminal?.status === 'uncertain' && terminal.code === 'INTERRUPTED_UNCERTAIN')
            return { receipt: { callId, status: 'uncertain', code: 'INTERRUPTED_UNCERTAIN' },
                stdout: await partial('stdout'), stderr: await partial('stderr') };
        if (terminal && terminal.callId === callId &&
            typeof terminal.status === 'string' &&
            ['completed', 'failed', 'denied', 'cancelled'].includes(terminal.status) &&
            typeof terminal.code === 'string' && Number.isSafeInteger(terminal.exitCode) &&
            typeof terminal.timedOut === 'boolean' && typeof terminal.cancelled === 'boolean' &&
            typeof terminal.truncated === 'boolean' &&
            typeof (saved as { output?: unknown }).output === 'string' &&
            createHash('sha256').update((saved as { output: string }).output).digest('hex') === terminal.outputSha256)
            return saved as LocalBashResult;
        if ((saved as { status?: string }).status !== 'started')
            throw new Error('Invalid Bash receipt state');
        const receipt = { callId, status: 'uncertain' as const, code: 'INTERRUPTED_UNCERTAIN' as const };
        const bytes = Buffer.from(JSON.stringify({ callId, receipt }));
        await handle.write(bytes, 0, bytes.length, 0);
        await handle.truncate(bytes.length);
        await handle.sync();
        return { receipt, stdout: await partial('stdout'), stderr: await partial('stderr') };
    } finally { await handle.close(); }
}

/** Invoked only by the trusted Pi Bash adapter. `view` is Dope's process class,
 * never a model field. */
export async function brokerLocalBash(request: AgentExecutionRequest, workspace: ExecutionWorkspace,
    callId: string, untrusted: unknown, view: LocalBashView,
    signal?: AbortSignal): Promise<LocalBashResult> {
    const startedAt = Date.now();
    const finish = (status: LocalBashResult['status'], code: string, values: Partial<Omit<LocalBashResult,
        'status' | 'output' | 'receipt'>> = {}): LocalBashResult => {
        const exitCode = values.exitCode ?? 1, timedOut = values.timedOut ?? false;
        const cancelled = values.cancelled ?? false;
        const stdoutTruncated = values.stdoutTruncated ?? false;
        const stderrTruncated = values.stderrTruncated ?? false;
        const stdout = safeBashStream(values.stdout ?? '', stdoutTruncated);
        const stderr = safeBashStream(values.stderr ?? '', stderrTruncated);
        // Pi's output accumulator receives this one bounded frame; it cannot spill a
        // second model-facing output file because the complete frame is below its limit.
        const prefix = `status: ${status}\ncode: ${code}\nexit_code: ${exitCode}\n` +
            `timed_out: ${timedOut}\ncancelled: ${cancelled}\n`;
        const budget = LOCAL_TOOL_LIMITS.resultBytes - Buffer.byteLength(prefix, 'utf8') - 100;
        const linePage = (text: string, maxLines: number) => text.split('\n').slice(0, maxLines).join('\n');
        const stdoutPage = linePage(clipBashUtf8(stdout, budget), 950);
        const stderrPage = linePage(clipBashUtf8(stderr, budget - Buffer.byteLength(stdoutPage, 'utf8')), 950);
        const truncated = stdoutTruncated || stderrTruncated || stdoutPage !== stdout || stderrPage !== stderr;
        const output = `${prefix}truncated: ${truncated}\nstdout:\n${stdoutPage}\nstderr:\n${stderrPage}`;
        return { status, stdout: stdoutPage, stderr: stderrPage, exitCode, timedOut, cancelled,
            stdoutTruncated: stdoutTruncated || stdoutPage !== stdout,
            stderrTruncated: stderrTruncated || stderrPage !== stderr, output,
            piResult: { output, truncated, exit_code: exitCode,
                wall_time_seconds: Math.round((Date.now() - startedAt) / 100) / 10 },
            receipt: { callId, status, code, exitCode, timedOut, cancelled, truncated,
                outputSha256: createHash('sha256').update(output).digest('hex') } };
    };
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(callId) ||
        !untrusted || typeof untrusted !== 'object' || Array.isArray(untrusted) ||
        Object.keys(untrusted).some(key => !['command', 'timeout'].includes(key)) ||
        typeof (untrusted as LocalBashInput).command !== 'string' ||
        !Buffer.byteLength((untrusted as LocalBashInput).command, 'utf8') ||
        Buffer.byteLength((untrusted as LocalBashInput).command, 'utf8') > 8192 ||
        (untrusted as LocalBashInput).command.includes('\0') ||
        (untrusted as LocalBashInput).timeout !== undefined &&
            (typeof (untrusted as LocalBashInput).timeout !== 'number' ||
                !Number.isFinite((untrusted as LocalBashInput).timeout) ||
                (untrusted as LocalBashInput).timeout! <= 0) ||
        !['investigate', 'test', 'build'].includes(view)) return finish('denied', 'INVALID_BASH_CALL');
    if (signal?.aborted) return finish('cancelled', 'CANCELLED', { cancelled: true });
    const input = untrusted as LocalBashInput;
    let scratch: string | undefined;
    let journal: Awaited<ReturnType<typeof open>> | undefined;
    let observed: LocalSandboxResult | undefined;
    let lockCancelled = false;
    let stdoutFd: number | undefined, stderrFd: number | undefined;
    const settle = async (outcome: LocalBashResult): Promise<LocalBashResult> => {
        if (!journal) return outcome;
        const bytes = Buffer.from(JSON.stringify(outcome));
        let written = 0;
        while (written < bytes.length)
            written += (await journal.write(bytes, written, bytes.length - written, written)).bytesWritten;
        await journal.truncate(bytes.length);
        await journal.sync();
        return outcome;
    };
    try {
        if (!(workspace instanceof ExecutionWorkspace) || request.projectRoot !== workspace.projectRoot ||
            request.executionRoot !== workspace.root || request.connectionId !== request.registrationId)
            return finish('denied', 'WORKSPACE_IDENTITY');
        const grant = parseExecutionGrant(request.grant);
        const selection = grant.toolSelection;
        const bash = workToolRegistration('bash');
        if (!selection || !bash || grant.taskId !== request.taskId ||
            selection.projectUri !== pathToFileURL(request.projectRoot).toString() ||
            selection.connectionId !== request.connectionId || selection.modelId !== request.modelId ||
            selection.executionMode !== (request.executionMode ?? 'isolated') ||
            !selection.tools.some(tool => tool.id === 'bash' && tool.schemaHash === bash.schemaHash) ||
            !checkEffect(grant, { kind: 'workspace-process', scope: 'workspace', path: '.' }).allowed ||
            !checkEffect(grant, { kind: view === 'investigate' ? 'workspace-read' :
                view === 'test' ? 'workspace-test' : 'workspace-build', scope: 'workspace', path: '.' }).allowed)
            return finish('denied', 'BASH_AUTHORITY');
        return await new ChangeLockAuthority().withProcessView(request.projectRoot, async (explicit, lockSignal) => {
        if (request.lockPolicy) await new ChangeLockAuthority().assertPolicy(request.projectRoot, request.lockPolicy);
        lockSignal.addEventListener('abort', () => { lockCancelled = true; }, { once: true });
        const processSignal = signal ? AbortSignal.any([signal, lockSignal]) : lockSignal;
        if (processSignal.aborted) return finish('cancelled', lockCancelled ? 'CHANGE_LOCKED' : 'CANCELLED',
            { cancelled: true });
        const canonicalInputs = await protectedInputs(request.projectRoot, explicit);
        await workspace.assertActiveBasis(request.projectRoot, request.executionRoot);
        const before = await workspace.fingerprint();
        // This file is outside the sandbox mount. Its exclusive name makes a repeated Pi call
        // ID fail closed after a crash, including a crash between dispatch and terminal receipt.
        const journalRoot = join(workspace.root, '..', 'bash-journal');
        await mkdir(journalRoot, { recursive: true, mode: 0o700 });
        try { journal = await open(join(journalRoot, callId), 'wx', 0o600); }
        catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'EEXIST') return finish('denied', 'CALL_REPLAY');
            throw error;
        }
        await journal.writeFile(JSON.stringify({ callId, status: 'started', view,
            commandSha256: createHash('sha256').update(input.command).digest('hex') }));
        await journal.sync();
        let root = workspace.root;
        if (view !== 'investigate') {
            scratch = await mkdtemp(join(tmpdir(), 'dope-bash-'));
            root = join(scratch, 'work');
            await cp(workspace.root, root, { recursive: true, verbatimSymlinks: true });
            assertProtectedInputs(canonicalInputs, await protectedInputs(root, explicit), false);
            if (await workspace.fingerprint() !== before || await fingerprintCandidate(root) !== before)
                return await settle(finish('denied', 'SOURCE_DRIFT'));
            await workspace.assertActiveBasis(request.projectRoot, request.executionRoot);
        }
        if (processSignal.aborted) return await settle(finish('cancelled', lockCancelled ? 'CHANGE_LOCKED' :
            'CANCELLED', { cancelled: true }));
        const timeoutMs = Math.max(1, Math.min(60_000,
            Math.ceil((input.timeout ?? 30) * 1000)));
        const capturePath = join(workspace.root, '..', 'bash-journal', callId);
        const captureFlags = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW;
        stdoutFd = openSync(`${capturePath}.stdout`, captureFlags, 0o600);
        stderrFd = openSync(`${capturePath}.stderr`, captureFlags, 0o600);
        const sandbox = await launchLocalSandboxedTool({ workspaceRoot: root,
            readOnlyWorkspace: view === 'investigate', requireGitControl: workspace.requiresGitControl,
            protectedPaths: view === 'investigate' ? [] : explicit },
        ['/bin/sh', '-c', input.command], timeoutMs, processSignal, (stream, bytes) => {
            const fd = stream === 'stdout' ? stdoutFd! : stderrFd!;
            let offset = 0;
            while (offset < bytes.length) offset += writeSync(fd, bytes, offset, bytes.length - offset);
            fsyncSync(fd);
        });
        observed = sandbox;
        if (view !== 'investigate')
            assertProtectedInputs(canonicalInputs, await protectedInputs(root, explicit), false);
        assertProtectedInputs(canonicalInputs, await protectedInputs(request.projectRoot, explicit), true);
        if (request.lockPolicy) await new ChangeLockAuthority().assertPolicy(request.projectRoot, request.lockPolicy);
        // A concurrent source change cannot turn output from a stale view into current evidence.
        if (await workspace.fingerprint() !== before)
            return await settle(finish('failed', 'SOURCE_DRIFT', sandbox));
        try { await workspace.assertActiveBasis(request.projectRoot, request.executionRoot); }
        catch { return await settle(finish('failed', 'SOURCE_DRIFT', sandbox)); }
        const status = sandbox.cancelled || processSignal.aborted ? 'cancelled' :
            sandbox.timedOut || sandbox.exitCode !== 0 ? 'failed' : 'completed';
        return await settle(finish(status, lockCancelled ? 'CHANGE_LOCKED' :
            sandbox.cancelled || processSignal.aborted ? 'CANCELLED' :
            sandbox.timedOut ? 'TIMEOUT' : sandbox.exitCode === 0 ? 'OK' : 'EXIT_NONZERO', sandbox));
        });
    } catch (error) {
        const drift = error instanceof Error && error.message.startsWith('SOURCE_DRIFT:');
        const outcome = finish(signal?.aborted || lockCancelled ? 'cancelled' : observed ? 'failed' : 'denied',
            lockCancelled ? 'CHANGE_LOCKED' : signal?.aborted ? 'CANCELLED' : observed ? 'POST_EXECUTION_CHECK_FAILED' :
                drift ? 'SOURCE_DRIFT' : 'BASH_UNAVAILABLE', { ...observed, cancelled: !!(signal?.aborted || lockCancelled) });
        try { return await settle(outcome); } catch { return outcome; }
    } finally {
        if (stdoutFd !== undefined) closeSync(stdoutFd);
        if (stderrFd !== undefined) closeSync(stderrFd);
        if (journal) await journal.close();
        if (scratch) await rm(scratch, { recursive: true, force: true });
    }
}
