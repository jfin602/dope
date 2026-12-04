import { createHash } from 'node:crypto';
import { lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { checkEffect, type ExecutionGrant } from '@dope/agent-core/lib/authority';
import { projectPath } from '@dope/agent-core/lib/contracts';
import type { PhaseArchiveRecord } from '@dope/agent-core/lib/transcript';

export interface GuidedPlanStep {
    id: string; position: number; task: string; context: string; evidenceRefs: string[];
    rules: { path: string; hash: string }[]; completion: string;
    requirementRefs: string[]; files: { path: string; status: 'observed' | 'proposed' }[];
}

const digest = (text: string) => createHash('sha256').update(text).digest('hex');
const bounded = (value: unknown, max: number) => typeof value === 'string' &&
    !!value.trim() && Buffer.byteLength(value, 'utf8') <= max;

/** Structural coverage only. The original bytes remain in the accepted AgentTask. */
export function guidedRequirements(task: { objective: string; instructions: string }) {
    const lines = task.instructions.split(/\n+/u).map(line => line.trim()).filter(Boolean);
    if (!bounded(task.objective, 4000) || !lines.length || lines.length > 64)
        throw new Error('Guided original requirements need bounded explicit text');
    return [{ id: 'objective', text: task.objective },
        ...lines.map((text, index) => ({ id: `instruction-${index + 1}`, text }))];
}

export async function checkedGuidedPlan(value: unknown, input: {
    task: { objective: string; instructions: string }; records: PhaseArchiveRecord[];
    rules: readonly { path: string; hash: string }[]; executionRoot: string;
    grant: ExecutionGrant; runId: string; taskId: string; contextId: string;
    projectId?: string; rootHash: string;
}): Promise<{ steps: GuidedPlanStep[]; requirements: ReturnType<typeof guidedRequirements>;
    hash: string; recordId: string }> {
    const requirements = guidedRequirements(input.task);
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).join(',') !== 'steps') throw new Error('Invalid typed Guided plan');
    const steps = (value as { steps?: unknown }).steps;
    if (!Array.isArray(steps) || !steps.length || steps.length > 12 ||
        Buffer.byteLength(JSON.stringify(value), 'utf8') > 7600)
        throw new Error('Guided plan exceeds bounded step/archive limit');
    const observations = new Map(input.records.filter(record => record.phase === 'research-planning' &&
        record.kind === 'tool-result' && record.provenance === 'broker' && record.path &&
        record.sourceHash && record.excerpt && !record.omitted &&
        record.runId === input.runId && record.taskId === input.taskId &&
        record.projectId === input.projectId && record.rootHash === input.rootHash &&
        record.contextId === input.contextId).map(record => [record.recordId, record]));
    const requirementIds = new Set(requirements.map(requirement => requirement.id));
    const covered = new Set<string>();
    const sealedSteps: GuidedPlanStep[] = [];
    for (const [index, step] of steps.entries()) {
        if (!step || typeof step !== 'object' || Array.isArray(step) ||
            Object.keys(step).sort().join(',') !==
                'completion,context,evidenceRefs,files,requirementRefs,task' ||
            !bounded(step.task, 500) || !bounded(step.context, 900) ||
            !bounded(step.completion, 500) ||
            !Array.isArray(step.evidenceRefs) || !step.evidenceRefs.length ||
            step.evidenceRefs.length > 8 ||
            new Set(step.evidenceRefs).size !== step.evidenceRefs.length ||
            !Array.isArray(step.requirementRefs) || !step.requirementRefs.length ||
            step.requirementRefs.length > 64 ||
            new Set(step.requirementRefs).size !== step.requirementRefs.length ||
            !Array.isArray(step.files) || step.files.length > 16)
            throw new Error('Malformed, duplicate or partial Guided plan');
        const observed = new Set<string>();
        for (const ref of step.evidenceRefs) {
            const source = observations.get(ref);
            if (!source)
                throw new Error('Forged or foreign Guided evidence reference');
            try {
                const page = JSON.parse(source.excerpt!) as { text?: unknown; sourceHash?: unknown };
                if (typeof page.text !== 'string' || !page.text.trim() ||
                    page.sourceHash !== source.sourceHash) throw new Error('Invalid source observation');
            } catch { throw new Error('Guided evidence excerpt unavailable'); }
            observed.add(source.path!);
        }
        for (const ref of step.requirementRefs) {
            if (!requirementIds.has(ref)) throw new Error('Unknown original requirement reference');
            covered.add(ref);
        }
        const seenPaths = new Set<string>();
        for (const file of step.files) {
            if (!file || Object.keys(file).sort().join(',') !== 'path,status' ||
                !['observed', 'proposed'].includes(file.status)) throw new Error('Invalid Guided file status');
            projectPath(file.path);
            if (seenPaths.has(file.path) || !checkEffect(input.grant,
                { kind: 'workspace-write', scope: 'workspace', path: file.path }).allowed)
                throw new Error('Guided plan file conflicts with Work grant');
            seenPaths.add(file.path);
            let exists = false;
            try { exists = (await lstat(join(input.executionRoot, file.path))).isFile(); }
            catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
            if (file.status === 'observed' ? !exists || !observed.has(file.path) : exists)
                throw new Error('Guided observed/proposed file claim conflicts with source');
        }
        sealedSteps.push({ id: `step-${index + 1}`, position: index + 1,
            task: step.task, context: step.context, evidenceRefs: step.evidenceRefs,
            rules: input.rules.map(rule => ({ ...rule })), completion: step.completion,
            requirementRefs: step.requirementRefs, files: step.files });
    }
    if (covered.size !== requirementIds.size) throw new Error(`Guided plan omits original requirements IDs: ${
        requirements.filter(requirement => !covered.has(requirement.id)).map(requirement => requirement.id).join(', ')}`);
    const hash = digest(JSON.stringify({ requirements, steps: sealedSteps }));
    return { steps: sealedSteps, requirements, hash, recordId: `guided-plan-${hash.slice(0, 24)}` };
}
