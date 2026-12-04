export interface WorkInspectorBinding { workspace: string; handle: string; runId: string }
export function archiveBelongsToSegment(record: { runId: string; taskId: string; projectId?: string },
    segment: { runId: string; taskId: string }, projectId?: string): boolean {
    return record.runId === segment.runId && record.taskId === segment.taskId &&
        record.projectId === projectId;
}
export function projectInspectorArchive<T extends { phase: string; kind: string; recordId: string;
    excerpt?: string; at: string }>(records: readonly T[], planId?: string, activePhase?: string) {
    const phases = activePhase === 'research-planning' || records.some(record => record.phase === 'research-planning') ?
        ['research-planning', 'implementation', 'verification'] :
        ['research', 'planning', 'implementation', 'verification'];
    const groups = phases.map(phase => ({ phase, records: records.filter(record => record.phase === phase) }));
    const uniqueExcerptBytes = records.reduce((sum, record) =>
        sum + new TextEncoder().encode(record.excerpt ?? '').length, 0);
    const markers = groups.flatMap(group => group.records.slice(0, 1).map(record => ({
        at: record.at, summary: `${group.phase} · started · ${record.recordId}` })));
    markers.push(...records.filter(record => record.kind === 'plan' || record.kind === 'status' ||
        record.kind === 'validation' || record.recordId.startsWith('recall-')).map(record => ({
        at: record.at, summary: `${record.phase} · ${record.kind} · ${record.recordId}` })));
    return { groups, uniqueExcerptBytes, markers: markers.sort((a, b) => a.at.localeCompare(b.at)),
        plan: records.find(record => record.recordId === planId && record.kind === 'plan') };
}
export function chooseWorkInspectorBinding(candidates: readonly (WorkInspectorBinding & { active: boolean })[],
    previous?: WorkInspectorBinding): WorkInspectorBinding | undefined {
    const selected = candidates.find(item => item.active) ?? (candidates.length === 1 ? candidates[0] :
        candidates.find(item => item.workspace === previous?.workspace && item.handle === previous?.handle &&
            item.runId === previous?.runId));
    return selected && { workspace: selected.workspace, handle: selected.handle, runId: selected.runId };
}
