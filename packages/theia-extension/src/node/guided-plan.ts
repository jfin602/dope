import { createHash } from 'node:crypto';
import type { PhaseArchiveRecord } from '@dope/agent-core/lib/transcript';

export interface GuidedPlanStep { id: string; position: number; task: string }

const digest = (text: string) => createHash('sha256').update(text).digest('hex');

export async function checkedGuidedPlan(value: unknown, input: {
    task: { objective: string; instructions: string }; records: PhaseArchiveRecord[];
    rules: readonly { path: string; digest: string }[];
    runId: string; taskId: string; contextId: string; projectId?: string; rootHash: string;
}): Promise<{ steps: GuidedPlanStep[]; taskHash: string;
    observationRefs: string[]; ruleDigests: { path: string; digest: string }[];
    hash: string; recordId: string }> {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).join(',') !== 'steps') throw new Error('Invalid typed Guided plan');
    const submitted = (value as { steps?: unknown }).steps;
    if (!Array.isArray(submitted) || submitted.length > 12 ||
        Buffer.byteLength(JSON.stringify(value), 'utf8') > 7600 ||
        submitted.some(step => typeof step !== 'string' || !step.trim() ||
            Buffer.byteLength(step, 'utf8') > 500))
        throw new Error('Guided plan needs 2–12 nonempty steps of at most 500 bytes each');
    if (submitted.length < 2)
        throw new Error('Guided plan needs 2–12 distinct code-change steps; split the task into concrete changes, or report planning incomplete if it cannot be divided');
    if (new Set(submitted.map(step => step.trim().toLowerCase())).size !== submitted.length)
        throw new Error('Guided plan has duplicate steps; submit distinct concrete code changes');
    const readOnlyIndex = submitted.findIndex(step =>
        /^(?:read|inspect|review|examine|check|verify|validate|test|run (?:validation|tests)|list|search|report|confirm|summarize|investigate|explore)\b/iu.test(step.trim()) &&
        !/\b(?:edit|modify|implement|update|create|add|remove|replace|fix|refactor|write|delete|rename)\b/iu.test(step));
    if (readOnlyIndex >= 0)
        throw new Error(`Guided step ${readOnlyIndex + 1} is read-only; make a concrete workspace change in each step, put necessary reads and checks inside the edit step, and leave final Verification to Dope`);
    const observations = input.records.filter(record => {
        if (record.phase !== 'research-planning' || record.kind !== 'tool-result' ||
            record.provenance !== 'broker' || !record.path || !record.sourceHash ||
            !record.excerpt || record.omitted || record.runId !== input.runId ||
            record.taskId !== input.taskId || record.projectId !== input.projectId ||
            record.rootHash !== input.rootHash || record.contextId !== input.contextId) return false;
        try {
            const page = JSON.parse(record.excerpt) as { text?: unknown; sourceHash?: unknown };
            return typeof page.text === 'string' && !!page.text.trim() &&
                page.sourceHash === record.sourceHash;
        } catch { return false; }
    });
    if (!observations.length) throw new Error('Guided plan requires retained authorized research evidence');
    const steps = submitted.map((task, index) =>
        ({ id: `step-${index + 1}`, position: index + 1, task: task as string }));
    const taskHash = digest(JSON.stringify(input.task));
    const observationRefs = observations.map(record => record.recordId);
    const ruleDigests = input.rules.map(rule => ({ ...rule }));
    const hash = digest(JSON.stringify({ taskHash, observationRefs, ruleDigests, steps }));
    return { steps, taskHash, observationRefs, ruleDigests, hash,
        recordId: `guided-plan-${hash.slice(0, 24)}` };
}
