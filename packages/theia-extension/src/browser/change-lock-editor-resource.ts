import { inject, injectable } from '@theia/core/shared/inversify';
import { Emitter, type Event } from '@theia/core/lib/common';
import URI from '@theia/core/lib/common/uri';
import type { MarkdownString } from '@theia/core/lib/common/markdown-rendering';
import { FileResourceResolver, type FileResource } from '@theia/filesystem/lib/browser/file-resource';
import { WorkspaceService } from '@theia/workspace/lib/browser/workspace-service';
import { changeLockExplorerServicePath, type ChangeLockExplorerService } from '../change-lock-explorer-service';
import { editorLockMessage, guardedEditorSave } from '../change-lock-editor-policy';
import { ExplorerChangeLocks } from './explorer-change-lock';

/** Keep Theia's native file resource, save flow, dirty buffer and tab lock behavior. */
@injectable()
export class ChangeLockEditorResourceResolver extends FileResourceResolver {
    private readonly refreshes = new Set<() => void>();

    constructor(@inject(changeLockExplorerServicePath) private readonly locks: ChangeLockExplorerService,
        @inject(WorkspaceService) private readonly workspace: WorkspaceService,
        @inject(ExplorerChangeLocks) explorer: ExplorerChangeLocks) {
        super();
        explorer.onDidInvalidate(() => this.refreshAll());
        this.workspace.onWorkspaceChanged(() => this.refreshAll());
        this.workspace.onWorkspaceLocationChanged(() => this.refreshAll());
        window.addEventListener('focus', () => this.refreshAll());
    }

    override async resolve(uri: URI): Promise<FileResource> {
        const resource = await super.resolve(uri);
        if (uri.scheme !== 'file') return resource;
        await this.workspace.roots;
        const root = this.workspace.getWorkspaceRootUri(uri);
        const path = root?.relative(uri)?.toString();
        if (!root || root.scheme !== 'file' || !path || path === '.' || path.startsWith('../')) return resource;

        let protection: MarkdownString | undefined = editorLockMessage(path);
        const changed = new Emitter<boolean | MarkdownString>();
        let generation = 0;
        const current = (): boolean | MarkdownString => protection || resource.readOnly;
        const refresh = async (): Promise<void> => {
            const request = ++generation;
            try {
                const state = await this.locks.read(root.toString(), path);
                if (request !== generation) return;
                protection = editorLockMessage(path, state);
            } catch {
                if (request !== generation) return;
                protection = editorLockMessage(path);
            }
            changed.fire(current());
        };
        const originalChanged = resource.onDidChangeReadOnly(() => changed.fire(current()));
        const originalDispose = resource.dispose.bind(resource);
        const refreshes = this.refreshes;
        const protectSave = <T extends (...args: never[]) => Promise<void>>(method: T | undefined): T | undefined =>
            method && (async (...args: Parameters<T>) => guardedEditorSave(
                () => this.locks.read(root.toString(), path), path, () => method.apply(resource, args))) as T;
        const proxy = new Proxy(resource, {
            get(target, key, receiver) {
                if (key === 'readOnly') return current();
                if (key === 'autosaveable') return !protection && Reflect.get(target, key, receiver);
                if (key === 'onDidChangeReadOnly') return changed.event as Event<boolean | MarkdownString>;
                if (key === 'saveContents' || key === 'saveStream' || key === 'saveContentChanges')
                    return protectSave(Reflect.get(target, key, target));
                if (key === 'dispose') return () => {
                    generation++;
                    refreshes.delete(schedule);
                    originalChanged.dispose(); changed.dispose(); originalDispose();
                };
                return Reflect.get(target, key, receiver);
            }
        });
        const schedule = (): void => { void refresh(); };
        this.refreshes.add(schedule);
        await refresh();
        return proxy;
    }

    private refreshAll(): void { for (const refresh of this.refreshes) refresh(); }
}
