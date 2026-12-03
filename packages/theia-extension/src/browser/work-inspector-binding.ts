export interface WorkInspectorBinding { workspace: string; handle: string; runId: string }
export function chooseWorkInspectorBinding(candidates: readonly (WorkInspectorBinding & { active: boolean })[],
    previous?: WorkInspectorBinding): WorkInspectorBinding | undefined {
    const selected = candidates.find(item => item.active) ?? (candidates.length === 1 ? candidates[0] :
        candidates.find(item => item.workspace === previous?.workspace && item.handle === previous?.handle &&
            item.runId === previous?.runId));
    return selected && { workspace: selected.workspace, handle: selected.handle, runId: selected.runId };
}
