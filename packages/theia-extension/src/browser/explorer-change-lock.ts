import { inject, injectable } from '@theia/core/shared/inversify';
import { CommandContribution, CommandRegistry, Emitter, MenuContribution, MenuModelRegistry, MessageService, SelectionService } from '@theia/core/lib/common';
import { FileStatNode } from '@theia/filesystem/lib/browser';
import { WorkspaceService } from '@theia/workspace/lib/browser';
import { NavigatorContextMenu } from '@theia/navigator/lib/browser/navigator-contribution';
import { FILE_NAVIGATOR_ID } from '@theia/navigator/lib/browser/navigator-widget';
import { TreeWidgetSelection } from '@theia/core/lib/browser/tree/tree-widget-selection';
import { changeLockExplorerServicePath, type ChangeLockExplorerService, type ExplorerLockState } from '../change-lock-explorer-service';
import { explorerLockAction } from '../explorer-lock-state';

export const LOCK_CHANGES = 'dope.explorer.lockChanges';
export const UNLOCK_CHANGES = 'dope.explorer.unlockChanges';
export type LockTarget = { projectUri: string; relativePath: string };

export function explorerLockTarget(workspace: WorkspaceService, selection: unknown): LockTarget | undefined {
    const selected = Array.isArray(selection) ? selection.length === 1 ? selection[0] : undefined : selection;
    if (!FileStatNode.is(selected)) return undefined;
    const uri = selected.uri;
    if (uri.scheme !== 'file') return undefined;
    const root = workspace.getWorkspaceRootUri(uri);
    const relative = root?.relative(uri)?.toString();
    if (!root || root.scheme !== 'file' || !relative || relative === '.' || relative.startsWith('../')) return undefined;
    return { projectUri: root.toString(), relativePath: relative };
}

@injectable()
export class ExplorerChangeLocks implements CommandContribution, MenuContribution {
    private readonly changed = new Emitter<void>();
    readonly onDidChange = this.changed.event;
    private readonly invalidated = new Emitter<void>();
    readonly onDidInvalidate = this.invalidated.event;
    private readonly states = new Map<string, ExplorerLockState>();
    private readonly errors = new Map<string, string>();
    private readonly pending = new Set<string>();
    private generation = 0;
    private active = false;

    constructor(@inject(changeLockExplorerServicePath) private readonly service: ChangeLockExplorerService,
        @inject(WorkspaceService) private readonly workspace: WorkspaceService,
        @inject(SelectionService) private readonly selection: SelectionService,
        @inject(MessageService) private readonly messages: MessageService) {
        void this.service.available().then(active => { this.active = active; this.changed.fire(); })
            .catch(() => { this.active = false; this.changed.fire(); });
        this.workspace.onWorkspaceChanged(() => this.reset());
        this.workspace.onWorkspaceLocationChanged(() => this.reset());
    }

    get enabled(): boolean { return this.active; }
    state(target: LockTarget): ExplorerLockState | undefined { return this.states.get(this.key(target)); }
    error(target: LockTarget): string | undefined { return this.errors.get(this.key(target)); }
    loading(target: LockTarget): boolean { return this.pending.has(this.key(target)); }

    reset(): void {
        this.generation++;
        this.states.clear(); this.errors.clear(); this.pending.clear(); this.changed.fire();
        this.invalidated.fire();
    }

    async load(target: LockTarget, force = false): Promise<void> {
        if (!this.active) return;
        const key = this.key(target);
        if (this.pending.has(key) || !force && this.states.has(key)) return;
        const generation = this.generation;
        this.pending.add(key); this.errors.delete(key); this.changed.fire();
        try {
            const state = await this.service.read(target.projectUri, target.relativePath);
            if (generation === this.generation) this.states.set(key, state);
        } catch (error) {
            if (generation === this.generation) this.errors.set(key, this.message(error));
        } finally {
            if (generation === this.generation) { this.pending.delete(key); this.changed.fire(); }
        }
    }

    registerCommands(commands: CommandRegistry): void {
        commands.registerCommand({ id: LOCK_CHANGES, label: 'Lock Agent Changes' }, {
            isVisible: () => this.active && !!this.target(),
            isEnabled: () => this.canChange(false),
            execute: () => this.change(true)
        });
        commands.registerCommand({ id: UNLOCK_CHANGES, label: 'Unlock Agent Changes' }, {
            isVisible: () => this.active && !!this.target(),
            isEnabled: () => this.canChange(true),
            execute: () => this.change(false)
        });
    }

    registerMenus(menus: MenuModelRegistry): void {
        menus.registerMenuAction(NavigatorContextMenu.MODIFICATION, { commandId: LOCK_CHANGES, order: 'a' });
        menus.registerMenuAction(NavigatorContextMenu.MODIFICATION, { commandId: UNLOCK_CHANGES, order: 'b' });
    }

    private target(): LockTarget | undefined {
        const selection = this.selection.selection;
        if (!TreeWidgetSelection.is(selection) || selection.source.id !== FILE_NAVIGATOR_ID) return undefined;
        return explorerLockTarget(this.workspace, selection);
    }
    private key(target: LockTarget): string { return `${target.projectUri}\0${target.relativePath}`; }
    private canChange(unlock: boolean): boolean {
        const target = this.target();
        if (!target || this.loading(target) || this.error(target)) return false;
        const state = this.state(target);
        return explorerLockAction(state, !unlock) !== 'none';
    }

    private async change(locked: boolean): Promise<void> {
        const target = this.target();
        if (!target || !this.active) return;
        const state = this.state(target);
        if (!state) { await this.load(target); return; }
        const action = explorerLockAction(state, locked);
        if (action === 'explain-inheritance') {
            this.messages.warn(`Unlock ${state.inheritedFrom} in Explorer to remove the inherited lock on ${target.relativePath}.`);
            return;
        }
        if (this.loading(target) || this.error(target) || action === 'none') return;
        const key = this.key(target);
        const generation = this.generation;
        this.pending.add(key); this.errors.delete(key); this.changed.fire();
        try {
            const next = await this.service.set(target.projectUri, target.relativePath, locked, state.revision);
            if (generation === this.generation) {
                // Discard reads that began before the new folder policy was committed.
                this.generation++;
                this.states.clear(); this.errors.clear(); this.pending.clear(); this.states.set(key, next);
                this.changed.fire();
                this.invalidated.fire();
            }
        } catch (error) {
            if (generation === this.generation) {
                const message = this.message(error);
                if (message.includes('CHANGE_LOCK_WORK_ACTIVE')) {
                    this.messages.warn('Agent Change Locks are fixed during Work. Finish, stop or recover Work before changing them.');
                } else {
                    this.errors.set(key, message);
                    this.messages.error(`Could not ${locked ? 'lock' : 'unlock'} agent changes for ${target.relativePath}: ${message}`);
                }
            }
        } finally {
            if (generation === this.generation) { this.pending.delete(key); this.changed.fire(); }
        }
    }

    private message(error: unknown): string { return error instanceof Error ? error.message : String(error); }
}
