import type { ExplorerLockState } from './change-lock-explorer-service';

export type ExplorerLockAction = 'lock' | 'unlock' | 'explain-inheritance' | 'none';

export function explorerLockAction(state: ExplorerLockState | undefined, locked: boolean): ExplorerLockAction {
    if (!state) return 'none';
    if (locked) return state.explicit || state.inheritedFrom ? 'none' : 'lock';
    if (state.explicit) return 'unlock';
    return state.inheritedFrom ? 'explain-inheritance' : 'none';
}

export function explorerLockLabel(state: ExplorerLockState | undefined, loading: boolean, error?: string): string {
    if (error) return `Change lock unavailable: ${error}`;
    if (loading) return 'Loading change lock';
    if (state?.explicit && state.inheritedFrom) return `Explicit lock; also inherited from ${state.inheritedFrom}`;
    if (state?.explicit) return 'Explicit change lock';
    if (state?.inheritedFrom) return `Inherited change lock from ${state.inheritedFrom}`;
    return '';
}
