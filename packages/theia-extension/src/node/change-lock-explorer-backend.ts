import { FileUri } from '@theia/core/lib/common/file-uri';
import URI from '@theia/core/lib/common/uri';
import { ChangeLockAuthority } from '@dope/agent-core/lib/node/change-lock-authority';
import type { ChangeLockExplorerService } from '../change-lock-explorer-service';

// P6 enables this only after native save protection is complete.
export const CHANGE_LOCK_EXPLORER_ACTIVE = false;

export class ChangeLockExplorerBackend implements ChangeLockExplorerService {
    constructor(private readonly authority: ChangeLockAuthority) {}

    available(): Promise<boolean> { return Promise.resolve(CHANGE_LOCK_EXPLORER_ACTIVE); }

    read(projectUri: string, relativePath: string) {
        return this.authority.read(this.root(projectUri), relativePath);
    }

    set(projectUri: string, relativePath: string, locked: boolean, expectedRevision: number) {
        if (!CHANGE_LOCK_EXPLORER_ACTIVE) throw new Error('Change locks await native editor protection');
        return this.authority.setExplicit(this.root(projectUri), relativePath, locked, expectedRevision);
    }

    private root(value: string): string {
        const uri = new URI(value);
        if (uri.scheme !== 'file' || uri.query || uri.fragment) throw new Error('Invalid change-lock project');
        return FileUri.fsPath(uri);
    }
}
