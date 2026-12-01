import { AsyncLocalStorage } from 'node:async_hooks';
import { injectable } from '@theia/core/shared/inversify';
import URI from '@theia/core/lib/common/uri';
import { DiskFileSystemProvider } from '@theia/filesystem/lib/node/disk-file-system-provider';
import type { FileDeleteOptions, FileOverwriteOptions, FileUpdateOptions, FileUpdateResult,
    FileWriteOptions, FileOpenOptions } from '@theia/filesystem/lib/common/files';
import type { TextDocumentContentChangeEvent } from '@theia/core/shared/vscode-languageserver-protocol';
import { ChangeLockAuthority } from '@dope/agent-core/lib/node/change-lock-authority';

/** Theia's backend file provider is the effect owner for Explorer and search/replace. */
@injectable()
export class ChangeLockFileSystemProvider extends DiskFileSystemProvider {
    private readonly authority = new ChangeLockAuthority();
    private readonly guarded = new AsyncLocalStorage<boolean>();
    private readonly writable = new Map<number, { path: string; release?: () => void; lifetime?: Promise<void> }>();

    private async effect<T>(resources: URI[], write: () => Promise<T>): Promise<T> {
        if (this.guarded.getStore()) return write();
        return this.authority.withAbsoluteMutation(resources.map(uri => this.toFilePath(uri)),
            () => this.guarded.run(true, write));
    }

    override writeFile(resource: URI, content: Uint8Array, opts: FileWriteOptions): Promise<void> {
        return this.effect([resource], () => super.writeFile(resource, content, opts));
    }
    override async open(resource: URI, opts: FileOpenOptions): Promise<number> {
        if (!opts.create) return super.open(resource, opts);
        const path = this.toFilePath(resource);
        if (this.guarded.getStore()) {
            const fd = await super.open(resource, opts);
            this.writable.set(fd, { path });
            return fd;
        }
        let resolveReady!: (fd: number) => void;
        let rejectReady!: (error: unknown) => void;
        const ready = new Promise<number>((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
        let release!: () => void;
        const closed = new Promise<void>(resolve => { release = resolve; });
        const lifetime = this.authority.withAbsoluteMutation([path], async () => {
            const fd = await super.open(resource, opts);
            this.writable.set(fd, { path, release, lifetime });
            resolveReady(fd);
            await closed;
        });
        void lifetime.catch(rejectReady);
        return ready;
    }
    override write(fd: number, pos: number, data: Uint8Array, offset: number, length: number): Promise<number> {
        const held = this.writable.get(fd);
        if (!held) throw new Error('Untracked native write handle');
        return held.lifetime || this.guarded.getStore() ? super.write(fd, pos, data, offset, length) :
            this.authority.withAbsoluteMutation([held.path], () => super.write(fd, pos, data, offset, length));
    }
    override async close(fd: number): Promise<void> {
        const held = this.writable.get(fd);
        try { await super.close(fd); }
        finally {
            this.writable.delete(fd);
            held?.release?.();
        }
        await held?.lifetime;
    }
    override mkdir(resource: URI): Promise<void> {
        return this.effect([resource], () => super.mkdir(resource));
    }
    override delete(resource: URI, opts: FileDeleteOptions): Promise<void> {
        return this.effect([resource], () => super.delete(resource, opts));
    }
    override rename(from: URI, to: URI, opts: FileOverwriteOptions): Promise<void> {
        return this.effect([from, to], () => super.rename(from, to, opts));
    }
    override copy(from: URI, to: URI, opts: FileOverwriteOptions): Promise<void> {
        return this.effect([to], () => super.copy(from, to, opts));
    }
    override updateFile(resource: URI, changes: TextDocumentContentChangeEvent[], opts: FileUpdateOptions): Promise<FileUpdateResult> {
        return this.effect([resource], () => super.updateFile(resource, changes, opts));
    }
}
