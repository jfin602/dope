/** Adapter-internal Local tool protocol. Provider-native envelopes must be translated before
 * this parser; these requests are untrusted data and confer no ExecutionGrant authority. */
import { READ_POLICY } from '../read-policy';

export type LocalToolRequest =
    | { id: string; name: 'read'; arguments: { path: string; maxBytes: number;
        offset?: number; expectedSourceHash?: string; lineOffset?: number; lineLimit?: number } }
    | { id: string; name: 'list'; arguments: { path: string; maxEntries: number } }

export interface LocalToolResult {
    id: string;
    name: LocalToolRequest['name'] | 'edit';
    status: 'completed' | 'denied' | 'failed' | 'cancelled';
    output: string;
    truncated: boolean;
}

export const LOCAL_TOOL_LIMITS = Object.freeze({
    jsonBytes: 131_072, calls: 8, pathBytes: 512, readBytes: 32_768,
    listEntries: 100, fileWriteBytes: 65_536, resultBytes: 32_768
});

function object(value: unknown, fields: readonly string[], required = fields): Record<string, unknown> {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        throw new Error('Invalid Local tool object');
    const keys = Object.keys(value);
    if (keys.some(key => !fields.includes(key)) || required.some(key => !keys.includes(key)))
        throw new Error('Invalid Local tool fields');
    return value as Record<string, unknown>;
}

function boundedText(value: unknown, maxBytes: number): string {
    if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > maxBytes ||
        value.includes('\0')) throw new Error('Invalid Local tool text');
    return value;
}

function identifier(value: unknown): string {
    const text = boundedText(value, 64);
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/u.test(text))
        throw new Error('Invalid Local tool ID');
    return text;
}

function relativePath(value: unknown, allowRoot = false): string {
    const rawPath = boundedText(value, LOCAL_TOOL_LIMITS.pathBytes);
    const withoutSlash = allowRoot && rawPath.endsWith('/') && !rawPath.endsWith('//') ?
        rawPath.slice(0, -1) : rawPath;
    const path = withoutSlash.startsWith('./') ? withoutSlash.slice(2) : withoutSlash;
    if (allowRoot && path === '.') return path;
    const segments = path.split('/');
    if (!path || path.startsWith('/') || path.startsWith('~') || path.includes('\\') ||
        path.includes(':') || /[\u0000-\u001f\u007f]/u.test(path) ||
        segments.some(part => !part || part === '.' || part === '..' ||
            privateLocalPathPart(part)))
        throw new Error('Invalid Local tool path');
    return path;
}

export function privateLocalPathPart(part: string): boolean {
    const p = part.toLowerCase();
    return ['.git', '.dope', '.codex', '.agents', '.ssh', '.aws', '.config', '.gnupg', '.kube',
        '.docker', '.azure', '.npmrc', '.yarnrc', '.yarnrc.yml', '.netrc', '.pypirc', '.gitconfig',
        '.git-credentials', 'id_rsa', 'id_ed25519', 'credentials.json', 'secrets', 'secret',
        'credentials', 'private', 'node_modules'].includes(p) || p === '.env' ||
        p.startsWith('.env.') || ['.pem', '.key', '.p12', '.pfx'].some(s => p.endsWith(s)) ||
        ['secret.', 'token.', 'credential.'].some(s => p.startsWith(s));
}

function boundedInteger(value: unknown, max: number): number {
    if (!Number.isSafeInteger(value) || (value as number) < 1 || (value as number) > max)
        throw new Error('Invalid Local tool limit');
    return value as number;
}

function parseRequest(value: unknown): LocalToolRequest {
    const call = object(value, ['id', 'name', 'arguments']);
    const id = identifier(call.id);
    if (call.name === 'read') {
        const args = object(call.arguments, ['path', 'maxBytes', 'offset', 'expectedSourceHash',
            'lineOffset', 'lineLimit'], ['path']);
        if (args.lineOffset !== undefined && (!Number.isSafeInteger(args.lineOffset) ||
            (args.lineOffset as number) < 1) ||
            args.lineLimit !== undefined && (!Number.isSafeInteger(args.lineLimit) ||
                (args.lineLimit as number) < 1) ||
            args.lineLimit !== undefined && args.lineOffset === undefined ||
            args.lineOffset !== undefined && args.offset !== undefined)
            throw new Error('Invalid Local read line range');
        const range = args.lineOffset === undefined &&
            (args.offset !== undefined || args.expectedSourceHash !== undefined);
        if (args.offset !== undefined && (!Number.isSafeInteger(args.offset) || (args.offset as number) < 0))
            throw new Error('Invalid Local read offset');
        if (args.expectedSourceHash !== undefined &&
            (typeof args.expectedSourceHash !== 'string' || !/^[a-f0-9]{64}$/u.test(args.expectedSourceHash)))
            throw new Error('Invalid Local source identity');
        if ((args.offset as number | undefined ?? 0) > 0 && args.expectedSourceHash === undefined)
            throw new Error('Local read continuation requires source identity');
        return { id, name: 'read', arguments: { path: relativePath(args.path),
            maxBytes: boundedInteger(args.maxBytes ?? (range ? 4096 : READ_POLICY.textBytes),
                range ? 4096 : LOCAL_TOOL_LIMITS.readBytes),
            ...(range ? { offset: (args.offset as number | undefined) ?? 0 } : {}),
            ...(args.lineOffset === undefined ? {} : { lineOffset: args.lineOffset as number }),
            ...(args.lineLimit === undefined ? {} : { lineLimit: args.lineLimit as number }),
            ...(args.expectedSourceHash === undefined ? {} : { expectedSourceHash: args.expectedSourceHash as string }) } };
    }
    if (call.name === 'list') {
        const args = object(call.arguments, ['path', 'maxEntries']);
        return { id, name: 'list', arguments: { path: relativePath(args.path, true),
            maxEntries: boundedInteger(args.maxEntries, LOCAL_TOOL_LIMITS.listEntries) } };
    }
    throw new Error('Unsupported Local tool name');
}

/** Parse one complete normalized JSON batch. The caller retains IDs across turns and the broker
 * independently maps command IDs and checks grant, workspace, paths, and OS containment. */
export function parseLocalToolRequests(json: string, usedIds: ReadonlySet<string> = new Set()): readonly LocalToolRequest[] {
    if (typeof json !== 'string' || Buffer.byteLength(json, 'utf8') > LOCAL_TOOL_LIMITS.jsonBytes)
        throw new Error('Invalid Local tool JSON size');
    let value: unknown;
    try { value = JSON.parse(json); }
    catch { throw new Error('Invalid Local tool JSON'); }
    if (!Array.isArray(value) || value.length < 1 || value.length > LOCAL_TOOL_LIMITS.calls)
        throw new Error('Invalid Local tool batch');
    const calls = value.map(parseRequest);
    const ids = calls.map(call => call.id);
    if (new Set(ids).size !== ids.length || ids.some(id => usedIds.has(id)))
        throw new Error('Duplicate Local tool ID');
    for (const call of calls) {
        Object.freeze(call.arguments);
        Object.freeze(call);
    }
    return Object.freeze(calls);
}

/** Broker output boundary; never persist provider-native tool results as canonical AgentRun data. */
export function parseLocalToolResult(value: unknown): LocalToolResult {
    const result = object(value, ['id', 'name', 'status', 'output', 'truncated']);
    if (!['read', 'list', 'edit'].includes(result.name as string) ||
        !['completed', 'denied', 'failed', 'cancelled'].includes(result.status as string) ||
        typeof result.truncated !== 'boolean') throw new Error('Invalid Local tool result');
    return Object.freeze({ id: identifier(result.id), name: result.name as LocalToolResult['name'],
        status: result.status as LocalToolResult['status'],
        output: boundedText(result.output, LOCAL_TOOL_LIMITS.resultBytes), truncated: result.truncated });
}
