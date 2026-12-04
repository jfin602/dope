import { ModelRuntimeFailure } from '@dope/contracts/lib/model-runtime';
import type { AgentExecutionRequest } from '@dope/agent-core/lib/execution';
import { parseExecutionGrant } from '@dope/agent-core/lib/authority';
import { parseWorkToolSelection, WORK_TOOL_CATALOG_REVISION,
    WORK_PI_VERSION } from '@dope/agent-core/lib/work-tool-selection';
import type { LocalToolRequest, LocalToolResult } from '@dope/agent-core/lib/node/local-tool-contracts';
import { parseLocalToolResult } from '@dope/agent-core/lib/node/local-tool-contracts';
import { brokerLocalRead } from '@dope/agent-core/lib/node/local-tool-broker';
import { READ_POLICY } from '@dope/agent-core/lib/read-policy';
import { ExecutionWorkspace } from '@dope/agent-core/lib/node/execution-workspace';
import { DirectWorkJournal } from '@dope/agent-core/lib/node/direct-work-journal';
import { brokerIsolatedFileOperation } from '@dope/agent-core/lib/node/isolated-file-operations';
import { ChangeLockAuthority } from '@dope/agent-core/lib/node/change-lock-authority';
import { lstat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const fail = (message: string, kind: ModelRuntimeFailure['failureClass'] = 'nonretryable-provider') =>
    new ModelRuntimeFailure(message, kind);
export interface LocalTurnLoopBroker {
    execute(call: LocalToolRequest, signal: AbortSignal): Promise<LocalToolResult>;
    assertActive(): Promise<void>;
    executePiFileOperation(operation: PiFileOperation, signal: AbortSignal): Promise<LocalToolResult>;
}

/** Internal P3 whole-operation seam. P4 binds selected Pi file contracts to this broker. */
export type DirectFileOperation = { id: string; kind: 'write'; path: string; content: string } |
    { id: string; kind: 'edit'; path: string; edits: readonly { oldText: string; newText: string }[] };
export type PiFileOperation =
    { id: string; kind: 'read'; path: string; offset?: number; limit?: number } |
    { id: string; kind: 'ls'; path?: string; limit?: number } |
    DirectFileOperation;

const readSources = new WeakMap<ExecutionWorkspace, Map<string, string>>();

const fileFeedback: Record<string, string> = {
    MISSING_FILE: 'MISSING_FILE: Check the path with ls, then use an existing file or write to create one.',
    MISSING_DIRECTORY: 'MISSING_DIRECTORY: List an existing parent or create the directory through an authorized write.',
    EXISTING_TARGET: 'EXISTING_TARGET: Read the current file before replacing it.',
    EDIT_MATCH_CONFLICT: 'EDIT_MATCH_CONFLICT: Read the file again and supply one unique exact match.',
    STALE_SOURCE: 'STALE_SOURCE: Read the current file and retry against its latest contents.',
    SOURCE_HASH_MISMATCH: 'STALE_SOURCE: Read the current file and retry against its latest contents.',
    DIRECT_EDIT_SOURCE_CONFLICT: 'SOURCE_CONFLICT: The file or editor buffer changed. Save or review it before retrying.',
    DIRECT_EDIT_APPLIED_MODEL_VIEW_UNAVAILABLE: 'APPLIED_REVIEW_REQUIRED: A project edit was applied, but the model view did not update. Stop and review changes.',
    DIRECT_EDIT_RECONCILE_REQUIRED: 'EFFECT_UNCERTAIN: The file effect needs journal review before further Work.',
    RECONCILE_CANDIDATE: 'EFFECT_UNCERTAIN: The candidate effect needs review before further Work.',
    FILE_AUTHORITY_CHANGED: 'FILE_AUTHORITY_CHANGED: Stop and ask the developer to refresh Work authority.',
    FILE_PATH_DENIED: 'FILE_PATH_DENIED: Stop and review the allowed project paths with the developer.',
    DIRECT_OWNER_UNAVAILABLE: 'DIRECT_OWNER_UNAVAILABLE: Stop and ask the developer to review this Work run.',
    DIRECT_BINDING_CHANGED: 'DIRECT_BINDING_CHANGED: Stop and ask the developer to refresh Work authority.',
    UNSAFE_CANDIDATE_PATH: 'UNSAFE_CANDIDATE_PATH: Stop and review the candidate path with the developer.',
    CANDIDATE_PATH_UNAVAILABLE: 'CANDIDATE_PATH_UNAVAILABLE: Stop and ask the developer to review the candidate workspace.',
    EDITOR_GUARD_UNAVAILABLE: 'EDITOR_GUARD_UNAVAILABLE: Save or review the editor, then ask the developer to check its connection.',
    SOURCE_AUTHORITY_CHANGED: 'SOURCE_AUTHORITY_CHANGED: Stop and ask the developer to refresh the source and Work authority.',
    JOURNAL_RECONCILE_REQUIRED: 'JOURNAL_RECONCILE_REQUIRED: Stop and ask the developer to review the Direct Work journal.',
    DIRECT_OPERATION_REVIEW_REQUIRED: 'DIRECT_OPERATION_REVIEW_REQUIRED: Stop and ask the developer to review the failed file operation.',
    FILE_OPERATION_INVALID: 'FILE_OPERATION_INVALID: Correct the file operation arguments before retrying.',
    WORK_STOPPED: 'WORK_STOPPED: Stop this operation; Work was cancelled.'
};
export function piFileFeedback(output: string): string {
    if (output.startsWith('CHANGE_LOCKED:')) return output;
    if (output.startsWith('SOURCE_HASH_MISMATCH:')) return fileFeedback.SOURCE_HASH_MISMATCH;
    if (output.startsWith('NOT_A_DIRECTORY:'))
        return 'NOT_A_DIRECTORY: Read this file, or list one of its parent directories.';
    return fileFeedback[output] ?? output;
}

export async function brokerPiFileOperation(request: AgentExecutionRequest, workspace: ExecutionWorkspace,
    direct: { journal: DirectWorkJournal; unsaved(path: string): Promise<boolean>;
        refresh(path: string): Promise<boolean> } | undefined,
    input: PiFileOperation, signal: AbortSignal, locks = new ChangeLockAuthority()): Promise<LocalToolResult> {
    const denied = (status: LocalToolResult['status'] = 'denied', output = fileFeedback.FILE_AUTHORITY_CHANGED) => parseLocalToolResult({
        id: /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(input?.id ?? '') ? input.id : 'invalid',
        name: input?.kind === 'ls' ? 'list' : input?.kind === 'read' ? 'read' : 'edit',
        status, output, truncated: false });
    let approved = false;
    try {
        const grant = parseExecutionGrant(request.grant);
        const selection = parseWorkToolSelection(grant.toolSelection);
        approved = selection.catalogRevision === WORK_TOOL_CATALOG_REVISION &&
            selection.piVersion === WORK_PI_VERSION && selection.grantId === grant.id &&
            selection.executionMode === (request.executionMode ?? 'isolated') &&
            selection.tools.some(tool => tool.id === input.kind);
    } catch { /* A changed or historical approval cannot authorize a new Pi operation. */ }
    if (signal.aborted) return denied('cancelled', fileFeedback.WORK_STOPPED);
    const path = input?.kind === 'ls' ? input.path ?? '.' : input?.path;
    if (!path || !['read', 'ls', 'write', 'edit'].includes(input.kind) ||
        input.kind === 'edit' && !Array.isArray(input.edits) ||
        input.kind === 'write' && typeof input.content !== 'string')
        return denied('denied', fileFeedback.FILE_OPERATION_INVALID);
    if (!approved || typeof request.projectRoot !== 'string' ||
        request.grant?.toolSelection?.projectUri !== pathToFileURL(request.projectRoot).href ||
        request.grant.toolSelection?.taskId !== request.taskId ||
        request.grant.toolSelection?.grantRevision !== request.grant.revision ||
        request.grant.toolSelection?.connectionId !== request.connectionId ||
        request.grant.toolSelection?.modelId !== request.modelId) return denied();
    if (request.authorizedPaths && !request.authorizedPaths.some(allowed =>
            path === allowed || path.startsWith(`${allowed}/`)) ||
        request.reservedPaths?.some(reserved => path === reserved || path.startsWith(`${reserved}/`) ||
            reserved.startsWith(`${path}/`))) return denied('denied', fileFeedback.FILE_PATH_DENIED);
    if (input.kind === 'write' || input.kind === 'edit') {
        const success = input.kind === 'write' ? `Successfully wrote to ${path}` :
            `Successfully edited ${path}\n` + input.edits.map(edit =>
                `- ${edit.oldText}\n+ ${edit.newText}`).join('\n').slice(0, 8192);
        if (request.executionMode === 'direct') {
            if (!direct) return denied('denied', fileFeedback.DIRECT_OWNER_UNAVAILABLE);
            const result = await brokerDirectFileOperation(request, workspace, direct, input, signal);
            return result.status === 'completed' ? denied('completed', success) :
                denied(result.status, piFileFeedback(result.output || fileFeedback.DIRECT_OPERATION_REVIEW_REQUIRED));
        }
        const result = await brokerIsolatedFileOperation(request, workspace, input, signal, false, locks);
        return denied(result.status === 'recovery-required' ? 'failed' : result.status,
            result.status === 'completed' ? success : piFileFeedback(result.output));
    }
    if (input.kind === 'ls') {
        if (input.limit !== undefined && (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100))
            return denied('denied', fileFeedback.FILE_OPERATION_INVALID);
        const call = { id: input.id, name: 'list' as const, arguments: { path, maxEntries: input.limit ?? 100 } };
        const result = await brokerLocalRead(request, call, signal, workspace);
        if (result.status !== 'completed') return denied(result.status, piFileFeedback(result.output));
        const entries = JSON.parse(result.output) as { name: string; kind: string }[];
        return denied('completed', entries.map(entry => `${entry.name}${entry.kind === 'directory' ? '/' : ''}`)
            .sort().join('\n') + (result.truncated ? '\n[Listing truncated at 100 entries]' : ''));
    }
    if (input.offset !== undefined && (!Number.isSafeInteger(input.offset) || input.offset < 1) ||
        input.limit !== undefined && (!Number.isSafeInteger(input.limit) || input.limit < 1))
        return denied('denied', fileFeedback.FILE_OPERATION_INVALID);
    const result = await brokerLocalRead(request, { id: input.id, name: 'read', arguments: {
        path, maxBytes: READ_POLICY.textBytes, lineOffset: input.offset ?? 1,
        ...(input.limit === undefined ? {} : { lineLimit: input.limit })
    } }, signal, workspace);
    if (result.status !== 'completed') return denied(result.status, piFileFeedback(result.output));
    const page = JSON.parse(result.output) as { sourceHash: string };
    let sources = readSources.get(workspace);
    if (!sources) { sources = new Map(); readSources.set(workspace, sources); }
    if ((input.offset ?? 1) > 1 && sources.has(path) && sources.get(path) !== page.sourceHash)
        return denied('failed', piFileFeedback('SOURCE_HASH_MISMATCH'));
    sources.set(path, page.sourceHash);
    return denied('completed', result.output);
}

export async function brokerDirectFileOperation(request: AgentExecutionRequest, workspace: ExecutionWorkspace,
    direct: { journal: DirectWorkJournal; unsaved(path: string): Promise<boolean>;
        refresh(path: string): Promise<boolean> }, input: DirectFileOperation,
    signal: AbortSignal): Promise<LocalToolResult> {
    const outcome = (status: LocalToolResult['status'], output = fileFeedback.DIRECT_OPERATION_REVIEW_REQUIRED) => parseLocalToolResult({
        id: typeof input?.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(input.id) ?
            input.id : 'invalid', name: 'edit', status, output, truncated: false });
    if (signal.aborted) return outcome('denied', fileFeedback.WORK_STOPPED);
    if (request.executionMode !== 'direct' || !request.runId ||
        typeof input?.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(input.id) ||
        !input || !['write', 'edit'].includes(input.kind) || typeof input.path !== 'string')
        return outcome('denied', fileFeedback.FILE_OPERATION_INVALID);
    if (!(workspace instanceof ExecutionWorkspace) || request.executionRoot !== workspace.root ||
        request.projectRoot !== workspace.projectRoot) return outcome('denied', fileFeedback.DIRECT_BINDING_CHANGED);
    try {
        if (!direct.journal.matches(request.taskId, request.runId, request.projectRoot, request.grant) ||
        !request.grant.toolSelection?.tools.some(tool => tool.id === input.kind) ||
        request.grant.toolSelection?.projectUri !== pathToFileURL(request.projectRoot).href ||
        request.grant.toolSelection?.taskId !== request.taskId ||
        request.grant.toolSelection?.grantRevision !== request.grant.revision ||
        request.grant.toolSelection?.connectionId !== request.connectionId ||
        request.grant.toolSelection?.modelId !== request.modelId)
            return outcome('denied', fileFeedback.FILE_AUTHORITY_CHANGED);
    } catch { return outcome('denied', fileFeedback.FILE_AUTHORITY_CHANGED); }
    if (request.authorizedPaths && !request.authorizedPaths.some(path =>
            input.path === path || input.path.startsWith(`${path}/`)) ||
        request.reservedPaths?.some(path => input.path === path || input.path.startsWith(`${path}/`) ||
            path.startsWith(`${input.path}/`)))
        return outcome('denied', fileFeedback.FILE_PATH_DENIED);
    const prior = direct.journal.changes.length;
    try {
        await workspace.assertActiveBasis(request.projectRoot, request.executionRoot);
        // The model sees the candidate workspace. Reject an unsafe candidate path before
        // journaled canonical effects; a later mirror rejection must not surprise Direct Work.
        if (isAbsolute(input.path) || input.path.split('/').some(part => !part || part === '.' || part === '..'))
            return outcome('denied', fileFeedback.UNSAFE_CANDIDATE_PATH);
        let parent = workspace.root;
        for (const part of input.path.split('/').slice(0, -1)) {
            parent = join(parent, part);
            try {
                const info = await lstat(parent);
                if (info.isSymbolicLink() || !info.isDirectory())
                    return outcome('denied', fileFeedback.UNSAFE_CANDIDATE_PATH);
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code === 'ENOENT') break;
                return outcome('denied', fileFeedback.CANDIDATE_PATH_UNAVAILABLE);
            }
        }
        try {
            if ((await lstat(join(workspace.root, input.path))).isSymbolicLink())
                return outcome('denied', fileFeedback.UNSAFE_CANDIDATE_PATH);
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
                return outcome('denied', fileFeedback.CANDIDATE_PATH_UNAVAILABLE);
        }
        const unsaved = async (path: string) => {
            try { return await direct.unsaved(path); }
            catch { throw new Error('EDITOR_GUARD_UNAVAILABLE'); }
        };
        const change = input.kind === 'write' ?
            await direct.journal.write(input.path, input.content, unsaved, signal) :
            await direct.journal.exactEdit(input.path, input.edits, unsaved, signal);
        // This second effect is confined to the disposable candidate. The canonical write
        // has already been journaled; P2's whole operation also handles missing parents.
        const mirror = await brokerIsolatedFileOperation({ ...request, executionMode: 'isolated' }, workspace,
            { kind: 'write', path: change.path,
                content: Buffer.from(change.afterBytes, 'base64').toString('utf8'),
                expectedSourceHash: change.before }, undefined, true);
        if (mirror.status !== 'completed') return outcome('failed', 'DIRECT_EDIT_APPLIED_MODEL_VIEW_UNAVAILABLE');
        try { await direct.refresh(change.path); } catch { /* Saved editor refresh is best effort. */ }
        return outcome('completed', input.kind === 'write' ? `Successfully wrote to ${input.path}` :
            `Successfully edited ${input.path}`);
    } catch (error) {
        const effects = direct.journal.changes.slice(prior);
        if (effects.some(change => change.result === 'completed'))
            return outcome('failed', 'DIRECT_EDIT_APPLIED_MODEL_VIEW_UNAVAILABLE');
        if (effects.some(change => change.result === 'prepared' || change.result === 'uncertain'))
            return outcome('failed', 'DIRECT_EDIT_RECONCILE_REQUIRED');
        if (error instanceof Error) {
            if (error.message === 'EDITOR_GUARD_UNAVAILABLE')
                return outcome('denied', fileFeedback.EDITOR_GUARD_UNAVAILABLE);
            if (error.message.startsWith('CHANGE_LOCKED:'))
                return outcome('denied', 'CHANGE_LOCKED: Stop and ask the developer to review the file lock.');
            if (error.message === 'Direct Work journal changed' ||
                error.message === 'Direct Work journal requires reconciliation')
                return outcome('denied', fileFeedback.JOURNAL_RECONCILE_REQUIRED);
            if (error.message === 'Invalid Direct Work exact edit' ||
                error.message === 'Invalid Direct Work content')
                return outcome('denied', fileFeedback.FILE_OPERATION_INVALID);
            if (/^Direct Work (?:tool or delegated scope|effect|parent effect) denied$/u.test(error.message))
                return outcome('denied', fileFeedback.FILE_AUTHORITY_CHANGED);
            if (error.message === 'Ignored project path cannot be edited by Direct Work')
                return outcome('denied', fileFeedback.FILE_PATH_DENIED);
            if (/Execution workspace identity changed|Direct Work (?:source|folder) identity changed|Authoritative (?:Git basis|project) changed/u.test(error.message))
                return outcome('denied', fileFeedback.SOURCE_AUTHORITY_CHANGED);
            if (error.message.includes('exact edit target conflict')) return outcome('failed', piFileFeedback('MISSING_FILE'));
            if (error.message.includes('exact edit match conflict') || error.message.includes('exact edit overlap conflict'))
                return outcome('failed', piFileFeedback('EDIT_MATCH_CONFLICT'));
            if (error.message.includes('create/modify conflict')) return outcome('failed', piFileFeedback('EXISTING_TARGET'));
            if (/source changed|source identity|owner edit|unsaved editor|dirty|source conflict/iu.test(error.message))
                return outcome('failed', piFileFeedback('DIRECT_EDIT_SOURCE_CONFLICT'));
        }
        return signal.aborted ? outcome('cancelled', fileFeedback.WORK_STOPPED) :
            outcome('denied', fileFeedback.DIRECT_OPERATION_REVIEW_REQUIRED);
    }
}

/** Binds P3–P5's guarded broker to the same candidate workspace for the whole run. */
export function localWorkspaceBroker(request: AgentExecutionRequest, workspace: ExecutionWorkspace,
    direct?: {
        journal: DirectWorkJournal; unsaved(path: string): Promise<boolean>;
        refresh(path: string): Promise<boolean> }): LocalTurnLoopBroker {
    if (!(workspace instanceof ExecutionWorkspace)) throw fail('Local execution workspace unavailable');
    return {
        assertActive: async () => {
            if (request.lockPolicy) await new ChangeLockAuthority().assertPolicy(request.projectRoot, request.lockPolicy);
            await workspace.assertActiveBasis(request.projectRoot, request.executionRoot);
        },
        executePiFileOperation: (operation, signal) =>
            brokerPiFileOperation(request, workspace, direct, operation, signal),
        execute: (call, signal) => brokerLocalRead(request, call, signal, workspace)
    };

}
