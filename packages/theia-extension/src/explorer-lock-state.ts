import type { ExplorerLockState } from './change-lock-explorer-service';

export type ExplorerLockAction = 'lock' | 'unlock' | 'explain-inheritance' | 'none';

export function explorerLockAction(state: ExplorerLockState | undefined, locked: boolean): ExplorerLockAction {
    if (!state) return 'none';
    if (locked) return state.explicit || state.inheritedFrom ? 'none' : 'lock';
    if (state.explicit) return 'unlock';
    return state.inheritedFrom ? 'explain-inheritance' : 'none';
}

export function explorerLockLabel(state: ExplorerLockState | undefined, loading: boolean, error?: string): string {
    if (error) return `Agent Change Lock unavailable: ${error}`;
    if (loading) return 'Loading Agent Change Lock';
    if (state?.explicit && state.inheritedFrom) return `AI changes blocked here and by ${state.inheritedFrom}; you can still edit`;
    if (state?.explicit) return 'AI changes blocked; you can still edit';
    if (state?.inheritedFrom) return `AI changes blocked by ${state.inheritedFrom}; you can still edit`;
    return '';
}
