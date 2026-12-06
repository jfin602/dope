import { createHash } from 'node:crypto';
import type { PhaseArchiveRecord } from '@dope/agent-core/lib/transcript';

export interface GuidedPlanStep { id: string; position: number; task: string }

const digest = (text: string) => createHash('sha256').update(text).digest('hex');

const codeIdentifiers = (text: string): Set<string> => {
    const names = new Set<string>();
    for (const match of text.matchAll(/\bglobalThis\.([A-Za-z_$][\w$]*)(?![\w$])/gu))
        if (match[1].length >= 8 && /[A-Z_$]/u.test(match[1])) names.add(match[0]);
    for (const span of text.matchAll(/`([^`]+)`/gu)) {
        const value = span[1].replace(/\(\)$/u, '');
        if (/^[A-Za-z_$][\w$]*$/u.test(value) && value.length >= 8 && /[A-Z_$]/u.test(value))
            names.add(value);
    }
    return names;
};

const oneEditAway = (left: string, right: string): boolean => {
    if (Math.abs(left.length - right.length) > 1 || left === right) return false;
    if (left.length === right.length) {
        const differences = [...left].flatMap((letter, index) => letter === right[index] ? [] : [index]);
        return differences.length === 1 || differences.length === 2 &&
            differences[1] === differences[0] + 1 &&
            left[differences[0]] === right[differences[1]] &&
            left[differences[1]] === right[differences[0]];
    }
    const [shorter, longer] = left.length < right.length ? [left, right] : [right, left];
    for (let index = 0; index < longer.length; index++)
        if (shorter === longer.slice(0, index) + longer.slice(index + 1)) return true;
    return false;
};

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
    const taskText = `${input.task.objective}\n${input.task.instructions}`;
    const taskNames = codeIdentifiers(taskText);
    const reads = observations.map(record => ({ path: record.path!,
        names: codeIdentifiers((JSON.parse(record.excerpt!) as { text: string }).text) }));
    for (const [index, step] of submitted.entries()) {
        const stepPaths = new Set([...step.matchAll(/`([^`]+)`/gu)].map(match => match[1]));
        for (const name of codeIdentifiers(step)) {
            if (taskNames.has(name) || reads.some(read => read.names.has(name))) continue;
            const taskMatches = [...taskNames].filter(candidate => oneEditAway(name, candidate));
            const matches = taskMatches.length ? taskMatches.map(candidate => ({ candidate, path: 'accepted task' })) :
                reads.filter(read => stepPaths.has(read.path)).flatMap(read =>
                    [...read.names].filter(candidate => oneEditAway(name, candidate))
                        .map(candidate => ({ candidate, path: read.path })));
            const unique = new Set(matches.map(match => match.candidate));
            if (unique.size === 1) {
                const match = matches[0];
                throw new Error(`Guided step ${index + 1} identifier ${name} differs from ${match.path}'s verified ${match.candidate}; correct the step and resubmit`);
            }
        }
    }
    const steps = submitted.map((task, index) =>
        ({ id: `step-${index + 1}`, position: index + 1, task: task as string }));
    const taskHash = digest(JSON.stringify(input.task));
    const observationRefs = observations.map(record => record.recordId);
    const ruleDigests = input.rules.map(rule => ({ ...rule }));
    const hash = digest(JSON.stringify({ taskHash, observationRefs, ruleDigests, steps }));
    return { steps, taskHash, observationRefs, ruleDigests, hash,
        recordId: `guided-plan-${hash.slice(0, 24)}` };
}
