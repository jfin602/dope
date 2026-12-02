import { FileUri } from '@theia/core/lib/common/file-uri';
import URI from '@theia/core/lib/common/uri';
import { ChangeLockAuthority } from '@dope/agent-core/lib/node/change-lock-authority';
import type { ChangeLockExplorerService } from '../change-lock-explorer-service';

export class ChangeLockExplorerBackend implements ChangeLockExplorerService {
    constructor(private readonly authority: ChangeLockAuthority) {}

    available(): Promise<boolean> { return Promise.resolve(true); }

    read(projectUri: string, relativePath: string) {
        return this.authority.read(this.root(projectUri), relativePath);
    }

    set(projectUri: string, relativePath: string, locked: boolean, expectedRevision: number) {
        return this.authority.setExplicit(this.root(projectUri), relativePath, locked, expectedRevision);
    }

    private root(value: string): string {
        const uri = new URI(value);
        if (uri.scheme !== 'file' || uri.query || uri.fragment) throw new Error('Invalid change-lock project');
        return FileUri.fsPath(uri);
    }
}
