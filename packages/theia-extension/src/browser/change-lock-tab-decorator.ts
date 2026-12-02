import { inject, injectable } from '@theia/core/shared/inversify';
import { Emitter } from '@theia/core/lib/common';
import { TabBarDecorator } from '@theia/core/lib/browser/shell/tab-bar-decorator';
import { EditorWidget } from '@theia/editor/lib/browser/editor-widget';
import { WorkspaceService } from '@theia/workspace/lib/browser/workspace-service';
import { changeLockExplorerServicePath, type ChangeLockExplorerService, type ExplorerLockState } from '../change-lock-explorer-service';
import { ExplorerChangeLocks } from './explorer-change-lock';

/** A tab indicator only; native editor resources and save behavior remain Theia-owned. */
@injectable()
export class AgentChangeLockTabDecorator implements TabBarDecorator {
    readonly id = 'dope-agent-change-lock-tab';
    private readonly changed = new Emitter<void>();
    readonly onDidChangeDecorations = this.changed.event;
    private readonly states = new Map<string, ExplorerLockState | null>();
    private readonly pending = new Set<string>();
    private generation = 0;

    constructor(@inject(changeLockExplorerServicePath) private readonly locks: ChangeLockExplorerService,
        @inject(WorkspaceService) private readonly workspace: WorkspaceService,
        @inject(ExplorerChangeLocks) explorer: ExplorerChangeLocks) {
        explorer.onDidInvalidate(() => this.refresh());
        this.workspace.onWorkspaceChanged(() => this.refresh());
        this.workspace.onWorkspaceLocationChanged(() => this.refresh());
        window.addEventListener('focus', () => this.refresh());
    }

    decorate(title: Parameters<TabBarDecorator['decorate']>[0]): ReturnType<TabBarDecorator['decorate']> {
        if (!(title.owner instanceof EditorWidget)) return [];
        const uri = title.owner.getResourceUri();
        if (!uri || uri.scheme !== 'file') return [];
        const root = this.workspace.getWorkspaceRootUri(uri);
        const path = root?.relative(uri)?.toString();
        if (!root || root.scheme !== 'file' || !path || path === '.' || path.startsWith('../')) return [];
        const key = `${root.toString()}\0${path}`;
        if (!this.states.has(key) && !this.pending.has(key)) void this.load(key, root.toString(), path);
        const state = this.states.get(key);
        if (!state?.explicit && !state?.inheritedFrom) return [];
        return [{ tailDecorations: [{ data: '\uEBE7',
            tooltip: state.inheritedFrom ?
                `AI changes blocked by ${state.inheritedFrom}; you can still edit and save` :
                'AI changes blocked; you can still edit and save' }] }];
    }

    private async load(key: string, root: string, path: string): Promise<void> {
        const generation = this.generation;
        this.pending.add(key);
        try {
            const state = await this.locks.read(root, path);
            if (generation === this.generation) this.states.set(key, state);
        } catch {
            if (generation === this.generation) this.states.set(key, null);
        } finally {
            if (generation === this.generation) {
                this.pending.delete(key);
                this.changed.fire();
            }
        }
    }

    private refresh(): void {
        this.generation++;
        this.states.clear();
        this.pending.clear();
        this.changed.fire();
    }
}
