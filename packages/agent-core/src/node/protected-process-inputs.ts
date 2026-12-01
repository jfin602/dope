import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

type Entry = { kind: 'file' | 'directory'; mode: number; size: number; hash?: string;
    dev: number; ino: number; mtimeMs: number; ctimeMs: number };

/** Capture original protected inputs independently of the candidate fingerprint. */
export async function protectedInputs(root: string, locks: readonly string[]): Promise<Map<string, Entry>> {
    const found = new Map<string, Entry>();
    const visit = async (path: string): Promise<void> => {
        if (found.has(path)) return;
        const info = await lstat(join(root, path));
        if (!info.isFile() && !info.isDirectory() || info.isSymbolicLink() || info.nlink > 1 && info.isFile())
            throw new Error(`Protected process input is unsafe: ${path}`);
        const kind = info.isDirectory() ? 'directory' : 'file';
        const hash = kind === 'file' ? createHash('sha256').update(await readFile(join(root, path))).digest('hex') : undefined;
        found.set(path, { kind, mode: info.mode, size: info.size, hash,
            dev: info.dev, ino: info.ino, mtimeMs: info.mtimeMs, ctimeMs: info.ctimeMs });
        if (found.size > 100_000) throw new Error('Protected process input scan limit exceeded');
        if (kind === 'directory') for (const name of await readdir(join(root, path))) await visit(`${path}/${name}`);
    };
    for (const path of locks) {
        let cursor = '';
        for (const part of path.split('/')) {
            if (!part || part === '.' || part === '..') throw new Error('Unsafe protected process path');
            cursor = cursor ? `${cursor}/${part}` : part;
            if ((await lstat(join(root, cursor))).isSymbolicLink())
                throw new Error(`Protected process alias is unsafe: ${cursor}`);
        }
        await visit(path);
    }
    return found;
}

export function assertProtectedInputs(original: Map<string, Entry>, observed: Map<string, Entry>,
    sameFilesystem: boolean): void {
    if (original.size !== observed.size) throw new Error('Protected process inputs changed');
    for (const [path, entry] of original) {
        const next = observed.get(path);
        if (!next || next.kind !== entry.kind || next.mode !== entry.mode ||
            next.hash !== entry.hash || next.size !== entry.size && entry.kind === 'file' ||
            sameFilesystem && (next.dev !== entry.dev || next.ino !== entry.ino ||
                next.mtimeMs !== entry.mtimeMs || next.ctimeMs !== entry.ctimeMs))
            throw new Error(`Protected process input changed: ${path}`);
    }
}
