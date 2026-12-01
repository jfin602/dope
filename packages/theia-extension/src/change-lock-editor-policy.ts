import type { ExplorerLockState } from './change-lock-explorer-service';

export function editorLockMessage(path: string, state?: ExplorerLockState): { value: string } | undefined {
    if (!state) return { value: `Change lock status unavailable. Refresh Explorer before editing ${path}.` };
    if (!state.explicit && !state.inheritedFrom) return undefined;
    return { value: state.inheritedFrom ?
        `Changes locked by ${state.inheritedFrom}. Unlock that folder in Explorer to edit ${path}.` :
        `Changes locked. Unlock ${path} in Explorer to edit or save.` };
}

/** Check at save time as well as in the backend effect owner; a stale editor cannot mark a dirty save successful. */
export async function guardedEditorSave<T>(read: () => Promise<ExplorerLockState>, path: string,
    save: () => Promise<T>): Promise<T> {
    const state = await read();
    if (state.explicit || state.inheritedFrom)
        throw new Error(`CHANGE_LOCKED: ${path}. Unlock in Explorer, then save the retained edits.`);
    return save();
}
