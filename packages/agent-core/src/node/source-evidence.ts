import { lstat } from 'node:fs/promises';
import { join } from 'node:path';
import type { GitBasis } from '../contracts';
import { captureGitBasis } from './git-evidence';
import { assertFolderEvidence, captureFolderEvidence } from './folder-evidence';

export async function captureSourceBasis(root: string): Promise<GitBasis> {
    let hasLocalGit = false;
    try { await lstat(join(root, '.git')); hasLocalGit = true; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
    if (hasLocalGit) {
        const git = await captureGitBasis(root);
        if (git.head) return git;
    }
    return { head: null, clean: true, folder: await captureFolderEvidence(root) };
}

export async function assertSourceBasis(root: string, expected: GitBasis): Promise<void> {
    if (expected.folder) {
        const current = await captureSourceBasis(root);
        if (!current.folder) throw new Error('Folder source changed to a committed Git project');
        await assertFolderEvidence(root, expected.folder);
    } else {
        const current = await captureGitBasis(root);
        if (current.head !== expected.head || !current.clean)
            throw new Error('Git source changed since review');
    }
}
