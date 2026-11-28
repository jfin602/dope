import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { projectPath } from '../contracts';
import type { FolderBasis } from '../contracts';

// The complete evidence is persisted with an AgentRun (128 KiB record limit).
const MAX_FILES = 250;
const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 1024 * 1024 * 1024;
const excluded = (path: string): boolean => path.split('/').some(part =>
    part === '.git' || part === '.dope' || part === 'node_modules');

export type FolderEvidence = FolderBasis;
export type FolderFileEvidence = FolderBasis['files'][string];

/** Bounded canonical source evidence. No source bytes enter the returned record. */
export async function captureFolderEvidence(root: string): Promise<FolderEvidence> {
    if (!isAbsolute(root) || await realpath(root) !== root) throw new Error('Folder source requires canonical root');
    const identity = await lstat(root);
    if (!identity.isDirectory() || identity.isSymbolicLink()) throw new Error('Folder source root is unsafe');
    const files: Record<string, FolderFileEvidence> = Object.create(null);
    const directories: FolderBasis['directories'] = Object.create(null);
    const gitControl = await lstat(join(root, '.git')).then(info => {
        if (info.isSymbolicLink()) throw new Error('Unsafe Git control entry in folder source');
        return true;
    }, error => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
        throw error;
    });
    let count = 0, total = 0;
    const visit = async (directory: string, prefix: string): Promise<void> => {
        for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
            const path = prefix ? `${prefix}/${entry.name}` : entry.name;
            if (excluded(path)) continue;
            projectPath(path);
            const absolute = join(directory, entry.name);
            const before = await lstat(absolute);
            if (before.isSymbolicLink() || before.nlink !== 1 && before.isFile() ||
                !before.isDirectory() && !before.isFile())
                throw new Error(`Unsafe folder source entry: ${path}`);
            if (before.isDirectory()) {
                if (++count > MAX_FILES) throw new Error('Folder source exceeds evidence limits');
                directories[path] = { device: before.dev, inode: before.ino, mode: before.mode & 0o777 };
                await visit(absolute, path); continue;
            }
            if (++count > MAX_FILES || before.size > MAX_FILE_BYTES || (total += before.size) > MAX_TOTAL_BYTES)
                throw new Error('Folder source exceeds evidence limits');
            const handle = await open(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
            try {
                const opened = await handle.stat();
                if (!opened.isFile() || opened.dev !== before.dev || opened.ino !== before.ino ||
                    opened.size !== before.size || opened.mtimeMs !== before.mtimeMs)
                    throw new Error('Folder source changed during evidence capture');
                const hash = createHash('sha256');
                for await (const chunk of handle.createReadStream({ autoClose: false })) hash.update(chunk as Buffer);
                const after = await handle.stat();
                const pathAfter = await lstat(absolute);
                if (!after.isFile() || after.nlink !== 1 || after.dev !== opened.dev ||
                    after.ino !== opened.ino || after.size !== opened.size ||
                    after.mtimeMs !== opened.mtimeMs || after.ctimeMs !== opened.ctimeMs ||
                    pathAfter.dev !== opened.dev || pathAfter.ino !== opened.ino)
                    throw new Error('Folder source changed during evidence capture');
                files[path] = { hash: hash.digest('hex'), size: opened.size, mode: opened.mode & 0o777,
                    device: opened.dev, inode: opened.ino, mtimeMs: opened.mtimeMs, ctimeMs: opened.ctimeMs };
            } finally { await handle.close(); }
        }
    };
    await visit(root, '');
    const after = await lstat(root);
    if (after.dev !== identity.dev || after.ino !== identity.ino || await realpath(root) !== root)
        throw new Error('Folder source root changed during evidence capture');
    const digest = createHash('sha256');
    digest.update(String(identity.dev)).update('\0').update(String(identity.ino)).update('\0');
    for (const path of Object.keys(files).sort()) {
        const file = files[path];
        digest.update(path).update('\0').update(file.hash).update('\0')
            .update(String(file.size)).update('\0').update(String(file.mode)).update('\0')
            .update(String(file.device)).update('\0').update(String(file.inode)).update('\0')
            .update(String(file.mtimeMs)).update('\0').update(String(file.ctimeMs)).update('\0');
    }
    for (const path of Object.keys(directories).sort()) {
        const directory = directories[path];
        digest.update('directory\0').update(path).update('\0')
            .update(String(directory.device)).update('\0')
            .update(String(directory.inode)).update('\0')
            .update(String(directory.mode)).update('\0');
    }
    digest.update(gitControl ? 'git-control-present' : 'git-control-absent');
    return { kind: 'folder', fingerprint: digest.digest('hex'), rootDevice: identity.dev,
        rootInode: identity.ino, gitControl, directories, files };
}

export async function assertFolderEvidence(root: string, expected: FolderEvidence): Promise<void> {
    const current = await captureFolderEvidence(root);
    if (current.fingerprint !== expected.fingerprint || current.rootDevice !== expected.rootDevice ||
        current.rootInode !== expected.rootInode || current.gitControl !== expected.gitControl ||
        JSON.stringify(current.files) !== JSON.stringify(expected.files) ||
        JSON.stringify(current.directories) !== JSON.stringify(expected.directories))
        throw new Error('Folder source changed since review');
}
