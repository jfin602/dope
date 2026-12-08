import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, open, readFile, readdir, realpath, rename, rm, stat } from 'node:fs/promises';
import { hostname } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AgentRun, AgentRunEvent, AgentTask, CandidateDelta, id, integer, parseAgentRun, parseAgentRunEvent, parseAgentTask, parseCandidateDelta, projectPath, sourceBasisId } from '../contracts';
import { canTransitionAgentRun } from '../state';
import { AgentTaskSequence, assertUnstartedStackSupersession, canTransitionSequence, parseAgentTaskSequence } from '../sequence';
import { ProposedAction, parseProposedAction } from '../proposed-action';
import { AgentSteeringRequest, AgentSteeringState, parseAgentSteeringRequest, parseAgentSteeringState } from '../steering';
import { AgentMapImpact, parseAgentMapImpact } from '../map-impact';
import { WorkCandidateSnapshot, WorkSession, WorkSessionSegment, canTransitionGuidedPhase, canTransitionWorkSession, parseWorkSession,
    verifiedNoEffectWorkSegment } from '../work-session';
import { AGENT_TRANSCRIPT_BYTES_LIMIT, AGENT_TRANSCRIPT_ENTRY_LIMIT, AGENT_TRANSCRIPT_PAGE_LIMIT,
    AGENT_TRANSCRIPT_RECORD_BYTES_LIMIT, AgentTranscriptEntry, AgentTranscriptInput, AgentTranscriptRecord, AgentTranscriptStorage,
    parseAgentTranscriptRecord, prepareAgentTranscriptRecord } from '../transcript';
import { PHASE_ARCHIVE_BYTES_LIMIT, PHASE_ARCHIVE_QUERY_LIMIT, PHASE_ARCHIVE_RECORD_BYTES_LIMIT,
    PHASE_ARCHIVE_RECORD_LIMIT, PhaseArchiveInput, PhaseArchiveRecord, PhaseArchivePhase, PhaseArchiveKind,
    parsePhaseArchiveRecord, preparePhaseArchiveRecord } from '../transcript';
import { ChangeLockAuthority } from './change-lock-authority';

export const AGENT_EVENT_LIMIT = 10_000;
export const AGENT_EVENT_PAGE_LIMIT = 100;
export const AGENT_EVENT_BYTES_LIMIT = 2048;
const JSON_BYTES_LIMIT = 128 * 1024;
const SEQUENCE_BYTES_LIMIT = 4 * 1024 * 1024;
const EVENTS_BYTES_LIMIT = AGENT_EVENT_LIMIT * AGENT_EVENT_BYTES_LIMIT;
const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'ENOENT';
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function initialStepsMatchTask(segment: WorkSessionSegment, task: AgentTask,
    continuation = false): boolean {
    const strategy = task.executionStrategy ?? 'standard';
    if ((segment.executionStrategy ?? 'standard') !== strategy) return false;
    if (strategy === 'standard' || strategy === 'reasoning-autocomplete')
        return !segment.stepProgress && !segment.guided;
    if (strategy !== 'guided') return false;
    return !segment.stepProgress && segment.guided?.phase === 'research-planning' &&
        segment.guided.phaseIndex === 0 && segment.guided.planRevision === 0 &&
        segment.guided.contextIndex === 0 && segment.guided.status === 'active' ||
        continuation && !!segment.stepProgress && segment.guided?.phase === 'implementation' &&
        segment.guided.status === 'active' &&
        segment.guided.stepIndex === segment.stepProgress.activeIndex &&
        segment.guided.stepId === segment.stepProgress.steps[segment.stepProgress.activeIndex]?.id &&
        segment.stepProgress.steps.every(step => step.sourceHash === createHash('sha256').update(
            `${task.id}\0${task.instructions}\0${step.text}`).digest('hex'));
}

function guidedPhaseTransition(old: WorkSessionSegment, next: WorkSessionSegment): boolean {
    return old.executionStrategy === 'guided' && next.executionStrategy === 'guided' &&
        !!old.guided && !!next.guided && same(old.stepProgress, next.stepProgress) &&
        (next.guided.phase !== 'verification' ||
            !!old.stepProgress && old.stepProgress.activeIndex === old.stepProgress.steps.length) &&
        same({ ...old, guided: undefined }, { ...next, guided: undefined }) &&
        canTransitionGuidedPhase(old.guided, next.guided);
}

const workScriptsPath = /\/tmp\/dope-execution-[A-Za-z0-9]+\/work\/scripts\/(?=$|[\s`"'(),;])/gu;

/** Free text is user/provider content. Reject credential and private-path shapes before writing it. */
function safeText(value: unknown, allowedWorkPath?: string): void {
    if (typeof value === 'string') {
        const text = allowedWorkPath ? value.replace(workScriptsPath, match => match === allowedWorkPath ? '' : match) : value;
        if (allowedWorkPath && text.includes(allowedWorkPath) ||
            /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]{16,}|AKIA[A-Z0-9]{16})\b|\b(?:access[_-]?token|refresh[_-]?token|id[_-]?token|api[_-]?key|authorization|password|secret|hidden[_ -]?reasoning|chain[_ -]?of[_ -]?thought)\s*[:=]\s*\S+|\b[A-Z][A-Z0-9_]*(?:API_KEY|TOKEN|PASSWORD|SECRET)\s*=\s*\S+|\bBearer\s+[A-Za-z0-9._~-]{8,}|(?:^|[\s\x60"'(])\/[A-Za-z0-9._~-]+\/[^\s"')]*/iu.test(text))
            throw new Error('Agent state contains credential or private-path shaped text');
    } else if (Array.isArray(value)) value.forEach(item => safeText(item));
    else if (value && typeof value === 'object') Object.values(value).forEach(item => safeText(item));
}

function savedWorkPath(text: string): string | undefined {
    const paths = [...text.matchAll(workScriptsPath)].map(match => match[0]);
    return paths.length && paths.every(path => path === paths[0]) ? paths[0] : undefined;
}

function safeWorkSessionText(session: WorkSession, existing = session.messages.length, allowedNewPath?: string): void {
    safeText({ ...session, messages: [] });
    session.messages.forEach((message, index) => {
        safeText({ ...message, text: '' });
        safeText(message.text, index < existing ? savedWorkPath(message.text) : allowedNewPath);
    });
}

function checked<T>(value: unknown, parse: (value: unknown) => T): T {
    const result = parse(value);
    safeText(result);
    return result;
}

export class AgentStore implements AgentTranscriptStorage {
    constructor(private readonly changeLocks = new ChangeLockAuthority()) {}

    private readonly transcriptCache = new Map<string, { identity: string; records: AgentTranscriptRecord[];
        entries: AgentTranscriptEntry[]; bytes: number; recorded: boolean }>();
    private readonly listeners = new Set<(root: string, change: { kind: 'task' | 'run' | 'event' | 'sequence' | 'transcript' | 'action' | 'steering' | 'map-impact' | 'work-session'; id: string }) => void>();

    onChange(listener: (root: string, change: { kind: 'task' | 'run' | 'event' | 'sequence' | 'transcript' | 'action' | 'steering' | 'map-impact' | 'work-session'; id: string }) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private notify(root: string, kind: 'task' | 'run' | 'event' | 'sequence' | 'transcript' | 'action' | 'steering' | 'map-impact' | 'work-session', id: string): void {
        for (const listener of this.listeners) try { listener(root, { kind, id }); } catch { /* Committed writes stay committed. */ }
    }

    async root(uri: string): Promise<string> {
        let url: URL;
        try {
            if (typeof uri !== 'string' || !uri.startsWith('file://') || uri.includes('\\') ||
                uri.slice('file://'.length).split('/').some(segment => decodeURIComponent(segment) === '..'))
                throw new Error('Invalid root URI');
            url = new URL(uri);
        } catch { throw new Error('Agent store requires a local file folder without traversal'); }
        if (url.protocol !== 'file:' || url.host || url.search || url.hash) throw new Error('Agent store requires a local file folder');
        const root = await realpath(fileURLToPath(url));
        if (!(await stat(root)).isDirectory()) throw new Error('Agent store requires a folder');
        return root;
    }

    private async canonical(root: string): Promise<void> {
        if (!isAbsolute(root) || resolve(root) !== root || await realpath(root) !== root || !(await stat(root)).isDirectory())
            throw new Error('Agent store requires an attached canonical root');
    }

    private async projectPath(root: string, path: string): Promise<void> {
        let current = root;
        for (const segment of path.split('/')) {
            current = join(current, segment);
            try {
                if ((await lstat(current)).isSymbolicLink()) throw new Error('Agent project path traverses a symlink');
            } catch (error) { if (!missing(error)) throw error; }
        }
    }

    private async directory(path: string, create: boolean): Promise<boolean> {
        try {
            const info = await lstat(path);
            if (!info.isDirectory() || info.isSymbolicLink() || await realpath(path) !== path) throw new Error('Unsafe agent directory');
            return true;
        } catch (error) {
            if (!missing(error)) throw error;
            if (!create) return false;
            try { await mkdir(path, { mode: 0o700 }); }
            catch (createError) { if ((createError as NodeJS.ErrnoException).code !== 'EEXIST') throw createError; }
            return this.directory(path, false);
        }
    }

    private async base(root: string, create: boolean): Promise<string | undefined> {
        await this.canonical(root);
        let path = root;
        for (const part of ['.dope', 'agent']) {
            path = join(path, part);
            if (!await this.directory(path, create)) return undefined;
        }
        return path;
    }

    private async collection(root: string, name: 'tasks' | 'runs' | 'sequences' | 'actions' | 'work-sessions', create: boolean): Promise<string | undefined> {
        const base = await this.base(root, create);
        if (!base) return undefined;
        const path = join(base, name);
        return await this.directory(path, create) ? path : undefined;
    }

    private async runDir(root: string, runId: string, create: boolean): Promise<string | undefined> {
        const collection = await this.collection(root, 'runs', create);
        if (!collection) return undefined;
        const path = join(collection, id(runId));
        return await this.directory(path, create) ? path : undefined;
    }

    private async workSessionDir(root: string, sessionId: string, create: boolean): Promise<string | undefined> {
        const collection = await this.collection(root, 'work-sessions', create);
        if (!collection) return undefined;
        const path = join(collection, id(sessionId));
        return await this.directory(path, create) ? path : undefined;
    }

    async createWorkSession(root: string, value: WorkSession): Promise<WorkSession> {
        return this.changeLocks.withStartingPolicy(root, policy =>
            this.createWorkSessionGuarded(root, { ...value, lockPolicy: policy }));
    }

    private async createWorkSessionGuarded(root: string, value: WorkSession): Promise<WorkSession> {
        const session = checked(value, parseWorkSession);
        const run = await this.readRun(root, session.runId);
        const task = run && await this.readTask(root, run.taskId);
        const segment = session.segments[0];
        if (!run || run.taskId !== session.taskId || run.grantId !== session.grantId ||
            run.grantRevision !== session.grantRevision || run.provenance?.connectionId !== session.connectionId ||
            run.provenance.modelId !== session.modelId || session.revision !== 0 ||
            session.status !== 'running' || session.messages.length ||
            session.segments.length !== 1 || !run.basis || segment.basisHead !== sourceBasisId(run.basis) ||
            !task || !run.executionMode ||
            segment.executionMode !== run.executionMode ||
            segment.executionMode !== (task.executionMode ?? 'isolated') ||
            !initialStepsMatchTask(segment, task) ||
            (run.executionStrategy ?? 'standard') !== (task.executionStrategy ?? 'standard') ||
            run.createdAt !== segment.startedAt)
            throw new Error('Work session does not match active run');
        const parent = await this.collection(root, 'work-sessions', true);
        await this.locked(parent!, async () => {
            const dir = join(parent!, session.id);
            if (await this.directory(dir, false)) throw new Error('Work session already exists');
            await this.directory(dir, true);
            await this.atomic(join(dir, 'session.json'), session);
        });
        this.notify(root, 'work-session', session.id);
        return session;
    }

    async readWorkSession(root: string, sessionId: string): Promise<WorkSession | undefined> {
        const dir = await this.workSessionDir(root, sessionId, false);
        return dir ? this.json(join(dir, 'session.json'), parseWorkSession, JSON_BYTES_LIMIT, safeWorkSessionText) : undefined;
    }

    async listWorkSessions(root: string): Promise<WorkSession[]> {
        const dir = await this.collection(root, 'work-sessions', false);
        if (!dir) return [];
        const names = (await readdir(dir)).filter(name => !name.startsWith('.')).sort();
        if (names.length > 1000) throw new Error('Too many Work sessions');
        return Promise.all(names.map(async name => {
            const session = await this.readWorkSession(root, id(name));
            if (!session) throw new Error('Corrupt Work session directory');
            return session;
        }));
    }

    async updateWorkSession(root: string, expected: WorkSession, value: WorkSession,
        allowedNewPath?: string): Promise<WorkSession> {
        if (value.status === 'running' && value.segments.length > expected.segments.length) {
            if (!expected.lockPolicy) throw new Error('Work continuation has no frozen lock policy');
            return this.changeLocks.withStartingPolicy(root, async policy => {
                if (JSON.stringify(policy) !== JSON.stringify(expected.lockPolicy))
                    throw new Error('SOURCE_DRIFT: Work lock policy changed before continuation');
                return this.updateWorkSessionGuarded(root, expected, value, allowedNewPath);
            });
        }
        return this.updateWorkSessionGuarded(root, expected, value, allowedNewPath);
    }

    private async guidedStepTransition(root: string, old: WorkSessionSegment,
        next: WorkSessionSegment): Promise<boolean> {
        if (old.executionStrategy !== 'guided' || next.executionStrategy !== 'guided' ||
            !old.guided || !next.guided || old.guided.phase !== 'implementation' ||
            !same(old.guided, next.guided) ||
            !same({ ...old, stepProgress: undefined }, { ...next, stepProgress: undefined }) ||
            !next.stepProgress) return false;
        const previous = old.stepProgress;
        if (!previous) {
            if (next.stepProgress.activeIndex !== 0 || !next.guided.planId ||
                next.stepProgress.steps.some(step => step.cardHash || step.reportedAt)) return false;
            const plans = (await this.readPhaseArchive(root, old.runId,
                { phase: 'research-planning', kind: 'plan', limit: 50 })).records;
            const plan = plans.find(record => record.recordId === next.guided!.planId);
            if (!plan?.essential || plan.omitted || !plan.excerpt) return false;
            let sealed: { steps?: { id: string; task: string }[] };
            try { sealed = JSON.parse(plan.excerpt); } catch { return false; }
            return Array.isArray(sealed.steps) && sealed.steps.length === next.stepProgress.steps.length &&
                sealed.steps.every((step, index) => {
                    const stored = next.stepProgress!.steps[index];
                    return stored.id === step.id && stored.text === step.task &&
                        stored.title === step.task.slice(0, 160) &&
                        stored.sourceHash === createHash('sha256').update(
                            `${old.taskId}\0${next.prompt}\0${step.task}`).digest('hex');
                });
        }
        const current = previous.activeIndex;
        if (next.stepProgress.steps.length !== previous.steps.length || current >= previous.steps.length ||
            previous.steps.some((step, index) => index !== current && !same(step, next.stepProgress!.steps[index])))
            return false;
        const before = previous.steps[current], after = next.stepProgress.steps[current];
        if (next.stepProgress.activeIndex === current) return !before.cardHash && !before.reportedAt &&
            !!after.cardHash && !!after.cardSources &&
            after.cardSources[0]?.startsWith(`plan:${next.guided.planId?.slice('guided-plan-'.length)}`) &&
            same({ ...before, cardHash: undefined, cardSources: undefined },
                { ...after, cardHash: undefined, cardSources: undefined });
        if (next.stepProgress.activeIndex !== current + 1 || !before.cardHash ||
            !after.reportedAt || !same({ ...before, reportedAt: undefined },
                { ...after, reportedAt: undefined })) return false;
        const settled = (await this.readPhaseArchive(root, old.runId,
            { phase: 'implementation', stepId: before.id, kind: 'status', limit: 50 })).records;
        return settled.some(record => record.recordId === `implementation-step-${current + 1}` &&
            record.essential && !record.omitted);
    }

    private async guidedContinuationTransition(root: string, session: WorkSession,
        next: WorkSessionSegment, task: AgentTask): Promise<boolean> {
        const prior = session.segments.at(-1);
        const old = prior?.stepProgress;
        const fresh = next.stepProgress;
        const source = prior && await this.readRun(root, prior.runId);
        const snapshot = session.candidateSnapshot;
        if (!prior || prior.executionStrategy !== 'guided' || !old || !fresh ||
            !prior.guided?.planId || next.guided?.planId !== prior.guided.planId ||
            next.guided.planRevision !== prior.guided.planRevision ||
            next.guided.contextIndex <= prior.guided.contextIndex ||
            old.steps.length !== fresh.steps.length || !initialStepsMatchTask(next, task, true) ||
            !source?.candidateDelta || !source.candidateFingerprint || !snapshot ||
            snapshot.runId !== source.id || snapshot.fingerprint !== source.candidateFingerprint ||
            snapshot.deltaHash !== createHash('sha256').update(JSON.stringify(source.candidateDelta)).digest('hex') ||
            !await this.readWorkCandidateSnapshot(root, source.id, snapshot.id)) return false;
        const pages = await Promise.all(session.segments.map(segment =>
            this.readPhaseArchive(root, segment.runId,
                { phase: 'implementation', kind: 'status', limit: 50 })));
        if (pages.some(page => page.hasMore)) return false;
        const archive = pages.flatMap(page => page.records);
        const settled = new Map(archive.map(record => [record.stepId, record]));
        const count = settled.size;
        if (count < old.activeIndex || count > old.activeIndex + 1 ||
            (fresh.activeIndex !== count && !(count === old.steps.length &&
                source.outcome?.code === 'validation-failed' && fresh.activeIndex === count - 1)) ||
            old.steps.some((step, index) => {
                const updated = fresh.steps[index];
                return step.id !== updated.id || step.text !== updated.text ||
                    index < fresh.activeIndex && (!updated.cardHash || !updated.reportedAt) ||
                    index >= fresh.activeIndex && (updated.cardHash || updated.reportedAt);
            })) return false;
        return old.steps.slice(0, count).every(step => {
            const record = settled.get(step.id);
            return record?.essential && !record.omitted;
        }) && (count === 0 || settled.get(old.steps[count - 1].id)?.sourceHash === snapshot.fingerprint);
    }

    private async updateWorkSessionGuarded(root: string, expected: WorkSession, value: WorkSession,
        allowedNewPath?: string): Promise<WorkSession> {
        const old = parseWorkSession(expected);
        const next = parseWorkSession(value);
        safeWorkSessionText(old);
        safeWorkSessionText(next, old.messages.length, allowedNewPath);
        const dir = await this.workSessionDir(root, old.id, false);
        if (!dir || old.id !== next.id) throw new Error('Work session missing or identity changed');
        await this.locked(dir, async () => {
            const current = await this.readWorkSession(root, old.id);
            if (!current || !same(current, old) || next.revision !== current.revision + 1)
                throw new Error('Stale Work session revision');
            for (const key of ['version', 'id', 'taskId', 'runId', 'createdAt', 'grantId',
                'grantRevision', 'connectionId', 'modelId', 'toolSelectionHash', 'sandboxHash',
                'permissionCeiling', 'lockPolicy'] as const)
                if (!same(current[key], next[key])) throw new Error('Sealed Work configuration changed');
            if (next.segments.length < current.segments.length ||
                (await Promise.all(current.segments.map(async (segment, index) =>
                    same(segment, next.segments[index]) ||
                    next.segments.length === current.segments.length && index === current.segments.length - 1 &&
                    (guidedPhaseTransition(segment, next.segments[index]) ||
                        await this.guidedStepTransition(root, segment, next.segments[index]))))).some(allowed => !allowed) ||
                next.segments.length > current.segments.length + 1)
                throw new Error('Invalid Work segment transition');
            if (next.candidateSnapshot && !same(current.candidateSnapshot, next.candidateSnapshot)) {
                if (next.candidateSnapshot.runId !== next.segments.at(-1)?.runId ||
                    next.candidateSnapshot.sequence !== (current.candidateSnapshot?.runId ===
                        next.candidateSnapshot.runId ? current.candidateSnapshot.sequence + 1 : 1))
                    throw new Error('Invalid Work candidate snapshot order');
                const snapshot = await this.readWorkCandidateSnapshot(root, next.candidateSnapshot.runId,
                    next.candidateSnapshot.id);
                if (!snapshot || !same(snapshot, next.candidateSnapshot))
                    throw new Error('Work candidate snapshot evidence missing');
            }
            if (current.candidateSnapshot && !next.candidateSnapshot)
                throw new Error('Work candidate snapshot cannot be removed');
            if (next.segments.length > current.segments.length) {
                if (!['completed', 'stopped', 'recovery-required'].includes(current.status) || next.status !== 'running')
                    throw new Error('Work segment requires a closed or reconciled predecessor');
                const prior = current.segments.at(-1)!;
                const source = await this.readRun(root, prior.runId);
                const newSegment = next.segments.at(-1)!;
                const run = await this.readRun(root, newSegment.runId);
                const task = run && await this.readTask(root, run.taskId);
                if (!source?.endedAt || !run || !['pending', 'running'].includes(run.status) ||
                    run.taskId !== newSegment.taskId || run.grantId !== newSegment.grantId ||
                    run.grantRevision !== newSegment.grantRevision || !run.basis ||
                    sourceBasisId(run.basis) !== newSegment.basisHead ||
                    run.createdAt !== newSegment.startedAt ||
                    !run.executionMode || !task ||
                    newSegment.executionMode !== run.executionMode ||
                    newSegment.executionMode !== (task.executionMode ?? 'isolated') ||
                    !initialStepsMatchTask(newSegment, task, true) ||
                    (newSegment.executionStrategy === 'guided' && !!newSegment.stepProgress &&
                        !await this.guidedContinuationTransition(root, current, newSegment, task)) ||
                    (run.executionStrategy ?? 'standard') !== (task.executionStrategy ?? 'standard') ||
                    run.provenance?.connectionId !== newSegment.connectionId ||
                    run.provenance?.modelId !== newSegment.modelId ||
                    !run.toolSelection || !newSegment.toolSelectionHash || !newSegment.sandboxHash ||
                    !newSegment.permissions || !task || newSegment.prompt !== task.instructions ||
                    newSegment.toolSelectionHash !== createHash('sha256').update(JSON.stringify(run.toolSelection)).digest('hex') ||
                    newSegment.sandboxHash !== createHash('sha256').update(JSON.stringify({ adapter: 'pi-local-work',
                        sandbox: 'local-tool-sandbox',
                        ...(run.executionMode ? { executionMode: run.executionMode } : {}) })).digest('hex') ||
                    run.taskContract?.grant.permissionsHash &&
                        run.taskContract.grant.permissionsHash !== createHash('sha256').update(JSON.stringify({
                            permissions: newSegment.permissions, toolSelection: run.toolSelection })).digest('hex') ||
                    (current.status === 'completed' && source.candidateReview && !source.reviewDecision) ||
                    (current.status === 'recovery-required' && !['interrupted', 'failed'].includes(source.status)) ||
                    (current.status === 'stopped' && source.status !== 'cancelled' &&
                        !(source.status === 'failed' && verifiedNoEffectWorkSegment(source, current))) ||
                    newSegment.startedAt < source.endedAt)
                    throw new Error('Work segment run evidence mismatch');
            }
            if (!canTransitionWorkSession(current.status, next.status) ||
                next.messages.length < current.messages.length ||
                next.messages.slice(current.messages.length).some(message =>
                    message.status !== 'queued' || message.deliveryStartedAt || message.deliveredAt) ||
                current.messages.some((message, index) => {
                    const updated = next.messages[index];
                    return !updated || message.id !== updated.id || message.text !== updated.text ||
                        message.queuedAt !== updated.queuedAt ||
                        !(['queued>queued', 'queued>delivering', 'queued>abandoned',
                            'delivering>delivering', 'delivering>delivered', 'delivering>abandoned',
                            'delivered>delivered', 'abandoned>abandoned'].includes(`${message.status}>${updated.status}`)) ||
                        message.deliveryStartedAt && message.deliveryStartedAt !== updated.deliveryStartedAt ||
                        message.deliveredAt && message.deliveredAt !== updated.deliveredAt ||
                        message.abandonedAt && message.abandonedAt !== updated.abandonedAt ||
                        message.status !== 'abandoned' && updated.status === 'abandoned' &&
                            (current.status !== 'recovery-required' ||
                            next.segments.length === current.segments.length);
                })) throw new Error('Invalid Work session transition');
            await this.atomic(join(dir, 'session.json'), next);
        });
        this.notify(root, 'work-session', next.id);
        return next;
    }

    /** Keep the frozen changed bytes beneath the run; a later review decision can verify them. */
    async saveReviewCandidate(root: string, runId: string, candidateRoot: string, delta: CandidateDelta): Promise<void> {
        return this.saveCandidateBytes(root, runId, candidateRoot, delta, 'review-candidate');
    }

    /** Evidence only: never eligible for review or promotion without a new run. */
    async savePartialCandidate(root: string, runId: string, candidateRoot: string, delta: CandidateDelta): Promise<void> {
        return this.saveCandidateBytes(root, runId, candidateRoot, delta, 'partial-candidate');
    }

    async saveWorkCandidateSnapshot(root: string, runId: string, candidateRoot: string,
        value: CandidateDelta, fingerprint: string, sequence: number): Promise<WorkCandidateSnapshot> {
        return this.saveWorkCandidateSnapshotGuarded(root, runId, candidateRoot, value, fingerprint, sequence);
    }

    private async saveWorkCandidateSnapshotGuarded(root: string, runId: string, candidateRoot: string,
        value: CandidateDelta, fingerprint: string, sequence: number): Promise<WorkCandidateSnapshot> {
        const delta = checked(value, parseCandidateDelta);
        if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > 128 ||
            !/^[a-f0-9]{64}$/u.test(fingerprint)) throw new Error('Invalid Work candidate snapshot');
        const dir = await this.runDir(root, runId, false);
        if (!dir) throw new Error('Work run missing');
        const parent = join(dir, 'work-snapshots');
        await this.directory(parent, true);
        const snapshot: WorkCandidateSnapshot = { id: randomUUID(), runId, sequence,
            at: new Date().toISOString(), fingerprint,
            deltaHash: createHash('sha256').update(JSON.stringify(delta)).digest('hex') };
        await this.saveCandidateBytes(root, runId, candidateRoot, delta, `work-snapshots/${snapshot.id}`);
        await this.atomic(join(parent, snapshot.id, 'snapshot.json'), { ...snapshot, delta });
        return snapshot;
    }

    async readWorkCandidateSnapshot(root: string, runId: string, snapshotId: string): Promise<WorkCandidateSnapshot | undefined> {
        const dir = await this.runDir(root, runId, false);
        if (!dir) return undefined;
        const parent = join(dir, 'work-snapshots');
        if (!await this.directory(parent, false)) return undefined;
        const path = join(parent, id(snapshotId));
        if (!await this.directory(path, false)) return undefined;
        const raw = await this.json(join(path, 'snapshot.json'), (value: unknown) => value as Record<string, unknown>);
        if (!raw || raw.id !== snapshotId || raw.runId !== runId || !Number.isSafeInteger(raw.sequence) ||
            typeof raw.at !== 'string' || typeof raw.fingerprint !== 'string' ||
            !/^[a-f0-9]{64}$/u.test(raw.fingerprint) || typeof raw.deltaHash !== 'string' ||
            !/^[a-f0-9]{64}$/u.test(raw.deltaHash)) return undefined;
        const delta = checked(raw.delta, parseCandidateDelta);
        if (createHash('sha256').update(JSON.stringify(delta)).digest('hex') !== raw.deltaHash)
            throw new Error('Work candidate snapshot delta changed');
        for (const effect of delta.effects) {
            if (!['create', 'modify'].includes(effect.kind)) continue;
            const file = await open(join(path, effect.path), constants.O_RDONLY | constants.O_NOFOLLOW);
            try {
                const info = await file.stat();
                if (!info.isFile() || info.size > 32 * 1024 * 1024 ||
                    createHash('sha256').update(await file.readFile()).digest('hex') !== effect.after)
                    throw new Error('Work candidate snapshot bytes changed');
            } finally { await file.close(); }
        }
        return { id: snapshotId, runId, sequence: raw.sequence as number, at: raw.at,
            fingerprint: raw.fingerprint, deltaHash: raw.deltaHash };
    }

    async workCandidateSnapshotRoot(root: string, runId: string, snapshotId: string): Promise<string | undefined> {
        if (!await this.readWorkCandidateSnapshot(root, runId, snapshotId)) return undefined;
        const dir = await this.runDir(root, runId, false);
        return dir ? join(dir, 'work-snapshots', id(snapshotId)) : undefined;
    }

    private async saveCandidateBytes(root: string, runId: string, candidateRoot: string,
        delta: CandidateDelta, name: string): Promise<void> {
        const dir = await this.runDir(root, runId, false);
        if (!dir) throw new Error('Agent run missing');
        const target = join(dir, name);
        if (await this.directory(target, false)) throw new Error('Review candidate already exists');
        await this.directory(target, true);
        let total = 0;
        try {
            for (const effect of delta.effects) {
                if (effect.kind !== 'create' && effect.kind !== 'modify') continue;
                const path = projectPath(effect.path);
                await this.projectPath(candidateRoot, path);
                const source = await open(join(candidateRoot, path), constants.O_RDONLY | constants.O_NOFOLLOW);
                let bytes: Buffer;
                try {
                    const info = await source.stat();
                    if (!info.isFile() || info.size > 32 * 1024 * 1024 || (total += info.size) > 64 * 1024 * 1024)
                        throw new Error('Review candidate exceeds size limit');
                    bytes = await source.readFile();
                } finally { await source.close(); }
                if (createHash('sha256').update(bytes).digest('hex') !== effect.after)
                    throw new Error('Frozen review candidate changed');
                const parts = path.split('/');
                const leaf = parts.pop()!;
                let parent = target;
                for (const part of parts) {
                    parent = join(parent, part);
                    await this.directory(parent, true);
                }
                const file = await open(join(parent, leaf), constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
                try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
            }
        } catch (error) { await rm(target, { recursive: true, force: true }); throw error; }
    }

    async reviewCandidateRoot(root: string, runId: string): Promise<string | undefined> {
        const dir = await this.runDir(root, runId, false);
        if (!dir) return undefined;
        const path = join(dir, 'review-candidate');
        return await this.directory(path, false) ? path : undefined;
    }

    async partialCandidateRoot(root: string, runId: string): Promise<string | undefined> {
        const dir = await this.runDir(root, runId, false);
        if (!dir) return undefined;
        const path = join(dir, 'partial-candidate');
        return await this.directory(path, false) ? path : undefined;
    }

    private async file(file: string): Promise<boolean> {
        try {
            const info = await lstat(file);
            if (!info.isFile() || info.isSymbolicLink()) throw new Error('Unsafe agent file');
            return true;
        } catch (error) { if (missing(error)) return false; throw error; }
    }

    private async bytes(file: string, max: number, allowTornTail = false): Promise<string | undefined> {
        if (!await this.file(file)) return undefined;
        const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
            const info = await handle.stat();
            if (!info.isFile() || info.size > max) throw new Error('Oversized agent file');
            const data = await handle.readFile();
            try { return new TextDecoder('utf-8', { fatal: true }).decode(data); }
            catch {
                if (allowTornTail && data.at(-1) !== 10) {
                    const end = data.lastIndexOf(10);
                    try { return new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, end + 1)) + '�'; }
                    catch { /* A complete record is corrupt. */ }
                }
                throw new Error('Corrupt or unsupported agent bytes');
            }
        } finally { await handle.close(); }
    }

    private async json<T>(file: string, parse: (value: unknown) => T | Promise<T>, limit = JSON_BYTES_LIMIT,
        validate: (value: T) => void = safeText): Promise<T | undefined> {
        const bytes = await this.bytes(file, limit);
        if (bytes === undefined) return undefined;
        try { const result = await parse(JSON.parse(bytes)); validate(result); return result; }
        catch { throw new Error('Corrupt or unsupported agent state'); }
    }

    private async atomic(file: string, value: unknown, limit = JSON_BYTES_LIMIT): Promise<void> {
        const bytes = `${JSON.stringify(value, null, 2)}\n`;
        if (Buffer.byteLength(bytes) > limit) throw new Error('Agent record exceeds size limit');
        const temp = `${file}.${randomUUID()}.tmp`;
        let replaced = false;
        try {
            const handle = await open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
            try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
            await this.file(file);
            await rename(temp, file);
            replaced = true;
            const parent = await open(resolve(file, '..'), constants.O_RDONLY);
            try { await parent.sync(); } finally { await parent.close(); }
        } catch (error) {
            if (replaced) throw new Error('Agent write outcome uncertain; re-read before retrying');
            throw error;
        } finally { await rm(temp, { force: true }); }
    }

    private async appendTranscriptLine(file: string, line: string): Promise<void> {
        let created = false;
        let writing = false;
        try {
            const exists = await this.file(file);
            const handle = await open(file, constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW |
                (exists ? 0 : constants.O_CREAT | constants.O_EXCL), 0o600);
            created = !exists;
            try {
                const info = await handle.stat();
                if (!info.isFile() || info.nlink !== 1) throw new Error('Unsafe agent file');
                writing = true;
                await handle.writeFile(line);
                await handle.sync();
            } finally { await handle.close(); }
            if (created) {
                const parent = await open(resolve(file, '..'), constants.O_RDONLY);
                try { await parent.sync(); } finally { await parent.close(); }
            }
        } catch (error) {
            if (writing) throw new Error('Agent transcript write outcome uncertain; re-read before retrying');
            throw error;
        }
    }

    private async phaseArchive(root: string, runId: string): Promise<{ dir: string; records: PhaseArchiveRecord[] }> {
        const dir = await this.runDir(root, runId, false);
        const run = dir && await this.readRun(root, runId);
        if (!dir || !run) throw new Error('Agent run missing');
        const file = join(dir, 'phase-archive.jsonl');
        const raw = await this.bytes(file, PHASE_ARCHIVE_BYTES_LIMIT, true);
        if (raw === undefined) return { dir, records: [] };
        try {
            if (raw && !raw.endsWith('\n')) throw new Error('Torn phase archive');
            const lines = raw ? raw.slice(0, -1).split('\n') : [];
            if (lines.length > PHASE_ARCHIVE_RECORD_LIMIT) throw new Error('Phase archive record limit');
            const rootHash = createHash('sha256').update(root).digest('hex');
            const seen = new Set<string>();
            const records = lines.map((line, index) => {
                if (Buffer.byteLength(`${line}\n`) > PHASE_ARCHIVE_RECORD_BYTES_LIMIT) throw new Error('Oversized phase archive record');
                const entry = parsePhaseArchiveRecord(JSON.parse(line));
                if (entry.runId !== runId || entry.taskId !== run.taskId || entry.projectId !== run.projectId ||
                    entry.rootHash !== rootHash || entry.sequence !== index + 1 || seen.has(entry.recordId))
                    throw new Error('Phase archive owner or order mismatch');
                seen.add(entry.recordId);
                return entry;
            });
            return { dir, records };
        } catch { throw new Error('Corrupt or unsupported phase archive'); }
    }

    async readPhaseArchive(root: string, runId: string, query: { afterSequence?: number; limit?: number;
        phase?: PhaseArchivePhase; stepId?: string; contextId?: string; kind?: PhaseArchiveKind; path?: string;
        currentSourceRevision?: string } = {}):
        Promise<{ records: (PhaseArchiveRecord & { freshness: 'current' | 'stale' | 'unknown' })[];
            nextSequence: number; hasMore: boolean }> {
        const after = integer(query.afterSequence ?? 0, PHASE_ARCHIVE_RECORD_LIMIT);
        const limit = integer(query.limit ?? PHASE_ARCHIVE_QUERY_LIMIT, PHASE_ARCHIVE_QUERY_LIMIT);
        if (!limit) throw new Error('Invalid phase archive query limit');
        if (query.stepId) id(query.stepId);
        if (query.contextId) id(query.contextId);
        if (query.path) projectPath(query.path);
        if (query.currentSourceRevision) id(query.currentSourceRevision);
        const { records } = await this.phaseArchive(root, runId);
        if (after > records.length) throw new Error('Phase archive cursor exceeds log');
        const matching = records.filter(entry => entry.sequence > after &&
            (!query.phase || entry.phase === query.phase || query.phase === 'planning' && entry.sharedWithPlanning) &&
            (!query.stepId || entry.stepId === query.stepId) &&
            (!query.contextId || entry.contextId === query.contextId) &&
            (!query.kind || entry.kind === query.kind) && (!query.path || entry.path === query.path));
        const page = matching.slice(0, limit);
        return { records: page.map(entry => ({ ...entry, freshness: !query.currentSourceRevision || !entry.sourceRevision ?
            'unknown' as const : entry.sourceRevision === query.currentSourceRevision ? 'current' as const : 'stale' as const })),
            nextSequence: page.at(-1)?.sequence ?? after, hasMore: matching.length > page.length };
    }

    /** Deterministic, bounded lookup within one backend-selected Work run. */
    async searchPhaseArchive(root: string, runId: string, query: { phase?: PhaseArchivePhase;
        stepId?: string; path?: string; symbol?: string; kind?: PhaseArchiveKind; text?: string;
        offset?: number; limit?: number }): Promise<{ records: PhaseArchiveRecord[]; nextOffset: number; hasMore: boolean; total: number }> {
        const keys = ['phase', 'stepId', 'path', 'symbol', 'kind', 'text', 'offset', 'limit'];
        if (!query || Object.keys(query).some(key => !keys.includes(key))) throw new Error('Invalid archive recall query');
        if (![query.phase, query.stepId, query.path, query.symbol, query.kind, query.text]
            .some(value => value !== undefined)) throw new Error('Archive recall needs a selective filter');
        const offset = integer(query.offset ?? 0, PHASE_ARCHIVE_RECORD_LIMIT);
        const limit = integer(query.limit ?? 2, 3);
        if (!limit) throw new Error('Invalid archive recall limit');
        if (query.phase !== undefined && !['research-planning', 'research', 'planning', 'implementation', 'verification'].includes(query.phase))
            throw new Error('Invalid archive recall phase');
        if (query.kind !== undefined && !['instruction', 'tool-result', 'finding', 'decision', 'plan', 'failure', 'validation', 'status'].includes(query.kind))
            throw new Error('Invalid archive recall kind');
        if (query.stepId !== undefined) id(query.stepId);
        if (query.path !== undefined) projectPath(query.path);
        for (const value of [query.symbol, query.text])
            if (value !== undefined && (typeof value !== 'string' || !value.trim() ||
                Buffer.byteLength(value, 'utf8') > 120)) throw new Error('Invalid archive recall text');
        const { records } = await this.phaseArchive(root, runId);
        const matches = records.filter(entry => !entry.recordId.startsWith('recall-') &&
            (!query.phase || entry.phase === query.phase || query.phase === 'planning' && entry.sharedWithPlanning) &&
            (!query.stepId || entry.stepId === query.stepId) && (!query.path || entry.path === query.path) &&
            (!query.kind || entry.kind === query.kind) &&
            (!query.symbol || entry.excerpt?.includes(query.symbol)) &&
            (!query.text || entry.excerpt?.toLowerCase().includes(query.text.toLowerCase())));
        matches.sort((a, b) => Number(Boolean(b.path && query.path)) - Number(Boolean(a.path && query.path)) ||
            Number(b.kind === 'finding' || b.kind === 'validation') - Number(a.kind === 'finding' || a.kind === 'validation') ||
            a.sequence - b.sequence);
        return { records: matches.slice(offset, offset + limit), nextOffset: Math.min(matches.length, offset + limit),
            hasMore: matches.length > offset + limit, total: matches.length };
    }

    async readPhaseArchiveRecord(root: string, runId: string, recordId: string): Promise<PhaseArchiveRecord | undefined> {
        id(recordId);
        return (await this.phaseArchive(root, runId)).records.find(entry => entry.recordId === recordId);
    }

    /** A resolved append is durable; callers must await it before retiring a Pi context. */
    async appendPhaseArchive(root: string, runId: string, input: PhaseArchiveInput):
        Promise<{ record: PhaseArchiveRecord; committed: true; duplicate: boolean }> {
        const dir = await this.runDir(root, runId, false);
        if (!dir) throw new Error('Agent run missing');
        const write = async () => this.locked(dir, async () => {
            const run = await this.readRun(root, runId);
            if (!run) throw new Error('Agent run missing');
            const { records } = await this.phaseArchive(root, runId);
            const owner = { runId, taskId: run.taskId, projectId: run.projectId,
                rootHash: createHash('sha256').update(root).digest('hex') };
            const previous = records.find(entry => entry.recordId === input.recordId);
            const record = preparePhaseArchiveRecord(owner, previous?.sequence ?? records.length + 1, input);
            if (previous) {
                if (!same(previous, record)) throw new Error('Conflicting phase archive record identity');
                return { record: previous, committed: true as const, duplicate: true };
            }
            if (records.length >= PHASE_ARCHIVE_RECORD_LIMIT) throw new Error('Essential phase archive capacity exhausted');
            const line = `${JSON.stringify(record)}\n`;
            const file = join(dir, 'phase-archive.jsonl');
            if (Buffer.byteLength(line) > PHASE_ARCHIVE_RECORD_BYTES_LIMIT) throw new Error('Phase archive record exceeds size limit');
            const size = (await this.file(file)) ? (await stat(file)).size : 0;
            if (size + Buffer.byteLength(line) > PHASE_ARCHIVE_BYTES_LIMIT)
                throw new Error('Essential phase archive bytes exhausted');
            await this.appendTranscriptLine(file, line);
            return { record, committed: true as const, duplicate: false };
        });
        for (let attempt = 0; ; attempt++) {
            try { return await write(); }
            catch (error) {
                if (attempt >= 20 || !(error instanceof Error) || !error.message.includes('locked by another writer')) throw error;
                await new Promise(resolve => setTimeout(resolve, 10));
            }
        }
    }

    private async transcript(root: string, runId: string): Promise<{ records: AgentTranscriptRecord[];
        entries: AgentTranscriptEntry[]; bytes: number; recorded: boolean }> {
        const dir = await this.runDir(root, runId, false);
        if (!dir || !await this.readRun(root, runId)) throw new Error('Agent run missing');
        const file = join(dir, 'transcript.jsonl');
        const exists = await this.file(file);
        const info = exists ? await stat(file) : undefined;
        if (info && info.size > AGENT_TRANSCRIPT_BYTES_LIMIT) throw new Error('Oversized agent file');
        const identity = info && `${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`;
        const cached = this.transcriptCache.get(file);
        if (cached && identity && cached.identity === identity) return cached;
        this.transcriptCache.delete(file);
        const text = exists ? await this.bytes(file, AGENT_TRANSCRIPT_BYTES_LIMIT, true) : undefined;
        if (text === undefined) return { records: [], entries: [], bytes: 0, recorded: false };
        try {
            const torn = !!text && !text.endsWith('\n');
            const end = torn ? text.lastIndexOf('\n') : text.length - 1;
            const lines = end < 0 ? [] : text.slice(0, end).split('\n');
            if (lines.length + Number(torn) > AGENT_TRANSCRIPT_ENTRY_LIMIT) throw new Error('Too many transcript records');
            const records: AgentTranscriptRecord[] = [];
            const entries: AgentTranscriptEntry[] = [];
            const commands = new Map<string, number>();
            for (const [index, line] of lines.entries()) {
                if (Buffer.byteLength(`${line}\n`) > AGENT_TRANSCRIPT_RECORD_BYTES_LIMIT) throw new Error('Oversized transcript record');
                const item = parseAgentTranscriptRecord(JSON.parse(line));
                const previous = records[index - 1];
                if (item.runId !== runId || item.sequence !== index + 1 ||
                    (previous && item.at < previous.at) ||
                    (previous?.kind === 'marker' && previous.code === 'transcript-incomplete'))
                    throw new Error('Invalid transcript order');
                if (item.kind === 'work-model-result' && (!records.some(previous =>
                    previous.kind === 'work' && previous.toolId === item.toolId && previous.toolName === 'find' &&
                    ['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(previous.phase)) ||
                    records.some(previous => previous.kind === 'work-model-result' && previous.toolId === item.toolId)))
                    throw new Error('Invalid Pi Find model result order');
                records.push(item);
                if (item.kind === 'command') {
                    if (commands.has(item.commandId)) throw new Error('Duplicate transcript command');
                    commands.set(item.commandId, entries.length);
                    entries.push(item);
                } else if (item.kind === 'command-finish') {
                    const position = commands.get(item.commandId);
                    if (position === undefined) throw new Error('Orphan transcript command finish');
                    const start = entries[position];
                    if (start.kind !== 'command' || start.status !== 'running') throw new Error('Duplicate transcript command finish');
                    entries[position] = Object.freeze({ ...start, status: item.status, completedSequence: item.sequence,
                        ...(item.exitCode === undefined ? {} : { exitCode: item.exitCode }),
                        ...(item.durationMs === undefined ? {} : { durationMs: item.durationMs }),
                        ...(item.stdout === undefined ? {} : { stdout: item.stdout, stdoutTruncated: item.stdoutTruncated }),
                        ...(item.stderr === undefined ? {} : { stderr: item.stderr, stderrTruncated: item.stderrTruncated }),
                        ...(item.output === undefined ? {} : { output: item.output, outputTruncated: item.outputTruncated }) });
                } else entries.push(item);
            }
            if (torn) {
                const marker: AgentTranscriptRecord = { version: 1, runId, sequence: records.length + 1,
                    at: records.at(-1)?.at ?? new Date(0).toISOString(), kind: 'marker', code: 'transcript-incomplete' };
                records.push(marker);
                entries.push(marker);
            }
            const snapshot = { records, entries, bytes: info!.size, recorded: true, identity: identity! };
            this.transcriptCache.set(file, snapshot);
            if (this.transcriptCache.size > 4) this.transcriptCache.delete(this.transcriptCache.keys().next().value!);
            return snapshot;
        } catch { throw new Error('Corrupt or unsupported agent transcript'); }
    }

    async readTranscript(root: string, runId: string, afterSequence: number, limit: number): Promise<{
        state: 'recorded' | 'not-recorded'; entries: AgentTranscriptEntry[]; nextSequence: number;
        hasMore: boolean; incomplete: boolean }> {
        integer(afterSequence, AGENT_TRANSCRIPT_ENTRY_LIMIT);
        integer(limit, AGENT_TRANSCRIPT_PAGE_LIMIT);
        if (!limit) throw new Error('Invalid agent transcript page size');
        const { records, entries, recorded } = await this.transcript(root, runId);
        if (afterSequence > records.length) throw new Error('Agent transcript cursor exceeds log');
        const available = entries.filter(entry => entry.sequence > afterSequence);
        const page = available.slice(0, limit);
        return { state: recorded ? 'recorded' : 'not-recorded', entries: page,
            nextSequence: page.length ? page[page.length - 1].sequence : afterSequence,
            hasMore: available.length > page.length,
            incomplete: records.some(item => item.kind === 'marker' && item.code === 'transcript-incomplete') };
    }

    async appendTranscript(root: string, runId: string, input: AgentTranscriptInput): Promise<{
        recorded: boolean; incomplete: boolean; sequence: number }> {
        return this.appendTranscriptGuarded(root, runId, input);
    }

    private async appendTranscriptGuarded(root: string, runId: string, input: AgentTranscriptInput): Promise<{
        recorded: boolean; incomplete: boolean; sequence: number }> {
        const dir = await this.runDir(root, runId, false);
        if (!dir) throw new Error('Agent run missing');
        return this.locked(dir, async () => {
            const { records, entries, bytes } = await this.transcript(root, runId);
            if (records.some(item => item.kind === 'marker' && item.code === 'transcript-incomplete'))
                return { recorded: false, incomplete: true, sequence: records.length };
            const item = prepareAgentTranscriptRecord(runId, records.length + 1, input);
            if (records.length && item.at < records[records.length - 1].at) throw new Error('Agent transcript timestamp order mismatch');
            if (item.kind === 'work-model-result' && (!records.some(previous =>
                previous.kind === 'work' && previous.toolId === item.toolId && previous.toolName === 'find' &&
                ['completed', 'failed', 'recoverable', 'denied', 'cancelled'].includes(previous.phase)) ||
                records.some(previous => previous.kind === 'work-model-result' && previous.toolId === item.toolId)))
                throw new Error('Invalid Pi Find model result order');
            if (item.kind === 'command' && records.some(previous =>
                (previous.kind === 'command' || previous.kind === 'command-finish') && previous.commandId === item.commandId))
                throw new Error('Duplicate transcript command');
            if (item.kind === 'command-finish') {
                if (!records.some(previous => previous.kind === 'command' && previous.commandId === item.commandId) ||
                    records.some(previous => previous.kind === 'command-finish' && previous.commandId === item.commandId))
                    throw new Error('Invalid transcript command finish');
            }
            const line = `${JSON.stringify(item)}\n`;
            const marker = `${JSON.stringify({ version: 1, runId, sequence: records.length + 1,
                at: item.at, kind: 'marker', code: 'transcript-incomplete' })}\n`;
            const limited = records.length + 2 > AGENT_TRANSCRIPT_ENTRY_LIMIT ||
                Buffer.byteLength(line) > AGENT_TRANSCRIPT_RECORD_BYTES_LIMIT ||
                bytes + Buffer.byteLength(line) + Buffer.byteLength(marker) > AGENT_TRANSCRIPT_BYTES_LIMIT;
            const file = join(dir, 'transcript.jsonl');
            this.transcriptCache.delete(file);
            await this.appendTranscriptLine(file, limited ? marker : line);
            const storedRecord: AgentTranscriptRecord = limited ? { version: 1, runId,
                sequence: records.length + 1, at: item.at, kind: 'marker', code: 'transcript-incomplete' } : item;
            const nextEntries = [...entries];
            if (storedRecord.kind === 'command-finish') {
                const index = nextEntries.findIndex(entry => entry.kind === 'command' && entry.commandId === storedRecord.commandId);
                const start = nextEntries[index];
                if (start?.kind === 'command') nextEntries[index] = Object.freeze({ ...start, status: storedRecord.status,
                    completedSequence: storedRecord.sequence,
                    ...(storedRecord.exitCode === undefined ? {} : { exitCode: storedRecord.exitCode }),
                    ...(storedRecord.durationMs === undefined ? {} : { durationMs: storedRecord.durationMs }),
                    ...(storedRecord.stdout === undefined ? {} : { stdout: storedRecord.stdout,
                        stdoutTruncated: storedRecord.stdoutTruncated }),
                    ...(storedRecord.stderr === undefined ? {} : { stderr: storedRecord.stderr,
                        stderrTruncated: storedRecord.stderrTruncated }),
                    ...(storedRecord.output === undefined ? {} : { output: storedRecord.output,
                        outputTruncated: storedRecord.outputTruncated }) });
            } else nextEntries.push(storedRecord);
            const info = await stat(file);
            this.transcriptCache.set(file, { identity: `${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`,
                records: [...records, storedRecord], entries: nextEntries, bytes: info.size, recorded: true });
            if (this.transcriptCache.size > 4) this.transcriptCache.delete(this.transcriptCache.keys().next().value!);
            this.notify(root, 'transcript', runId);
            return { recorded: !limited, incomplete: limited, sequence: records.length + 1 };
        });
    }

    /** Publish a complete owner before making the hard link visible to another process. */
    private async publishLock(path: string): Promise<number> {
        const temporary = `${path}.${randomUUID()}.tmp`;
        const handle = await open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
        try {
            await handle.writeFile(JSON.stringify({ version: 1, pid: process.pid, host: hostname() }));
            await handle.sync();
            await link(temporary, path);
            return (await handle.stat()).ino;
        } finally {
            await handle.close();
            await rm(temporary, { force: true });
        }
    }

    private async releaseLock(path: string, inode: number): Promise<void> {
        if ((await lstat(path)).ino !== inode) throw new Error('Agent lock changed; inspect state');
        await rm(path);
    }

    private async recoverLock(path: string, depth = 0): Promise<void> {
        if (depth >= 8) throw new Error('Agent state locked by another writer');
        const guard = `${path}.recovery`;
        let guardInode: number;
        try { guardInode = await this.publishLock(guard); }
        catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
            await this.recoverLock(guard, depth + 1);
            try { guardInode = await this.publishLock(guard); }
            catch (retryError) {
                if ((retryError as NodeJS.ErrnoException).code === 'EEXIST')
                    throw new Error('Agent state locked by another writer');
                throw retryError;
            }
        }
        try {
            const info = await lstat(path).catch(error => { if (missing(error)) return undefined; throw error; });
            if (!info) return;
            if (!info.isFile() || info.nlink !== 1 || info.size > 256) throw new Error('Agent state locked by another writer');
            let owner: { version?: number; pid?: number; host?: string };
            try { owner = JSON.parse(await readFile(path, 'utf8')); }
            catch { throw new Error('Agent state locked by another writer'); }
            if (owner.version !== 1 || !Number.isSafeInteger(owner.pid) || owner.pid! <= 0 || owner.host !== hostname())
                throw new Error('Agent state locked by another writer');
            try { process.kill(owner.pid!, 0); }
            catch (error) {
                if ((error as NodeJS.ErrnoException).code !== 'ESRCH')
                    throw new Error('Agent state locked by another writer');
                if ((await lstat(path)).ino !== info.ino) throw new Error('Agent lock changed; inspect state');
                await rm(path);
                return;
            }
            throw new Error('Agent state locked by another writer');
        } finally { await this.releaseLock(guard, guardInode); }
    }

    private async locked<T>(directory: string, work: () => Promise<T>): Promise<T> {
        const lock = join(directory, '.write.lock');
        let inode: number | undefined;
        for (let attempt = 0; inode === undefined; attempt++) {
            try { inode = await this.publishLock(lock); }
            catch (error) {
                if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
                try {
                    await this.recoverLock(lock);
                    inode = await this.publishLock(lock);
                } catch (retryError) {
                    if ((retryError as NodeJS.ErrnoException).code !== 'EEXIST' &&
                        !(retryError instanceof Error && retryError.message === 'Agent state locked by another writer'))
                        throw retryError;
                    if (attempt >= 20) throw new Error('Agent state locked by another writer');
                    await new Promise(resolve => setTimeout(resolve, 10));
                }
            }
        }
        try { return await work(); }
        finally { await this.releaseLock(lock, inode); }
    }

    async readSequence(root: string, sequenceId: string): Promise<AgentTaskSequence | undefined> {
        const dir = await this.collection(root, 'sequences', false);
        const sequence = dir ? await this.json(join(dir, `${id(sequenceId)}.json`), parseAgentTaskSequence,
            SEQUENCE_BYTES_LIMIT) : undefined;
        if (sequence && sequence.id !== sequenceId) throw new Error('Corrupt agent sequence identity');
        return sequence;
    }

    async listSequences(root: string): Promise<AgentTaskSequence[]> {
        const dir = await this.collection(root, 'sequences', false);
        if (!dir) return [];
        const names = (await readdir(dir)).filter(name => name.endsWith('.json')).sort();
        if (names.length > 1000) throw new Error('Too many agent sequences');
        const sequences: AgentTaskSequence[] = [];
        for (const name of names) {
            const sequence = await this.readSequence(root, name.slice(0, -5));
            if (!sequence || `${sequence.id}.json` !== name) throw new Error('Corrupt agent sequence identity');
            sequences.push(sequence);
        }
        return sequences;
    }

    async createSequence(root: string, value: AgentTaskSequence): Promise<AgentTaskSequence> {
        return this.createSequenceGuarded(root, value);
    }

    private async createSequenceGuarded(root: string, value: AgentTaskSequence): Promise<AgentTaskSequence> {
        const sequence = await parseAgentTaskSequence(value);
        safeText(sequence);
        const dir = (await this.collection(root, 'sequences', true))!;
        await this.locked(dir, async () => {
            if (await this.readSequence(root, sequence.id)) throw new Error('Agent sequence already exists');
            const existing = await this.listSequences(root);
            const sourcePath = (item: AgentTaskSequence) => item.stack.sourcePath ?? `docs/tasks/${item.stack.folderName}`;
            if (existing.some(item => sourcePath(item) === sourcePath(sequence)))
                throw new Error('Authored stack source already has a durable sequence; reorder in place is denied');
            if (sequence.supersession) {
                const prior = existing.find(item => item.id === sequence.supersession!.sequenceId);
                if (!prior) throw new Error('Superseded sequence missing');
                assertUnstartedStackSupersession(prior, sequence.stack, {
                    priorFingerprint: sequence.supersession.priorFingerprint,
                    replacementFingerprint: sequence.stack.fingerprint,
                    reviewId: sequence.supersession.reviewId });
                if (sequence.currentEntryNumber !== 1 || sequence.checkpoints.length || sequence.taskId || sequence.runIds?.length)
                    throw new Error('Replacement stack must be unstarted');
            }
            await this.atomic(join(dir, `${sequence.id}.json`), sequence, SEQUENCE_BYTES_LIMIT);
        });
        this.notify(root, 'sequence', sequence.id);
        return sequence;
    }

    async updateSequence(root: string, expected: AgentTaskSequence, value: AgentTaskSequence): Promise<AgentTaskSequence> {
        return this.updateSequenceGuarded(root, expected, value);
    }

    private async updateSequenceGuarded(root: string, expected: AgentTaskSequence, value: AgentTaskSequence): Promise<AgentTaskSequence> {
        const old = await parseAgentTaskSequence(expected), next = await parseAgentTaskSequence(value);
        safeText(next);
        if (old.id !== next.id) throw new Error('Agent sequence identity changed');
        const dir = await this.collection(root, 'sequences', false);
        if (!dir) throw new Error('Agent sequence missing');
        await this.locked(dir, async () => {
            const current = await this.readSequence(root, old.id);
            if (!current || !same(current, old)) throw new Error('Stale agent sequence; re-read before updating');
            const advanced = next.currentEntryNumber === current.currentEntryNumber + 1 &&
                next.checkpoints.length === current.checkpoints.length + 1 &&
                next.checkpoints.at(-1)?.entryNumber === current.currentEntryNumber &&
                (current.stack.entries[current.currentEntryNumber - 1]?.execution === 'manual-gate' ?
                    !current.taskId && !current.runIds?.length && !next.checkpoints.at(-1)?.taskId &&
                        !next.checkpoints.at(-1)?.runId :
                    next.checkpoints.at(-1)?.taskId === current.taskId &&
                        next.checkpoints.at(-1)?.runId === current.runIds?.at(-1));
            const nextBasis = advanced && next.basis.head === next.checkpoints.at(-1)?.sha &&
                next.basis.packageVersion === current.stack.entries[current.currentEntryNumber - 1]?.versionPolicy.version &&
                (next.basis.clean ?? true) === true;
            if (!same(current.stack, next.stack) || !same(current.supersession, next.supersession) ||
                !(advanced ? nextBasis : same(current.basis, next.basis)) ||
                current.createdAt !== next.createdAt || next.updatedAt < current.updatedAt ||
                !advanced && current.taskId && current.taskId !== next.taskId ||
                !advanced && (current.runIds ?? []).some((runId, index) => next.runIds?.[index] !== runId) ||
                next.checkpoints.length < current.checkpoints.length ||
                current.checkpoints.some((checkpoint, index) => !same(checkpoint, next.checkpoints[index])) ||
                next.currentEntryNumber > current.currentEntryNumber && !advanced ||
                next.currentEntryNumber < current.currentEntryNumber &&
                    !(current.status === 'completed' && next.status === 'blocked' && next.blockedReason &&
                        next.currentEntryNumber === current.currentEntryNumber - 1) ||
                current.status !== next.status && !canTransitionSequence(current.status, next.status) &&
                    !(current.status === 'completed' && next.status === 'blocked' && next.blockedReason))
                throw new Error('Illegal AgentTaskSequence update');
            await this.atomic(join(dir, `${next.id}.json`), next, SEQUENCE_BYTES_LIMIT);
        });
        this.notify(root, 'sequence', next.id);
        return next;
    }

    async readTask(root: string, taskId: string): Promise<AgentTask | undefined> {
        const dir = await this.collection(root, 'tasks', false);
        return dir ? this.json(join(dir, `${id(taskId)}.json`), parseAgentTask) : undefined;
    }

    /** Read-only discriminator for saved, retired strategies; never parses them as executable state. */
    async isUnsupportedHistoricalStrategy(root: string, kind: 'tasks' | 'runs', recordId: string,
        projectId?: string, terminalOnly = false): Promise<boolean> {
        try {
            const dir = kind === 'tasks' ? await this.collection(root, 'tasks', false) :
                await this.runDir(root, recordId, false);
            if (!dir) return false;
            const file = kind === 'tasks' ? join(dir, `${id(recordId)}.json`) : join(dir, 'run.json');
            const bytes = await this.bytes(file, JSON_BYTES_LIMIT);
            if (!bytes) return false;
            const value: unknown = JSON.parse(bytes);
            if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
            const record = value as Record<string, unknown>;
            return record.id === recordId && (projectId === undefined ||
                record.projectId === undefined || record.projectId === projectId) &&
                ['off', 'sequential', 'isolated-steps'].includes(String(record.executionStrategy)) &&
                (!terminalOnly || ['completed', 'cancelled', 'failed', 'interrupted'].includes(String(record.status)));
        } catch { return false; }
    }

    async listTasks(root: string): Promise<AgentTask[]> {
        const dir = await this.collection(root, 'tasks', false);
        if (!dir) return [];
        const names = (await readdir(dir)).filter(name => name.endsWith('.json')).sort();
        if (names.length > 1000) throw new Error('Too many agent tasks');
        const tasks: AgentTask[] = [];
        for (const name of names) {
            let item: AgentTask | undefined;
            try { item = await this.json(join(dir, name), parseAgentTask); }
            catch (error) {
                if (await this.isUnsupportedHistoricalStrategy(root, 'tasks', name.slice(0, -5))) continue;
                throw error;
            }
            if (!item || `${item.id}.json` !== name) throw new Error('Corrupt agent task identity');
            tasks.push(item);
        }
        return tasks;
    }

    async createTask(root: string, value: AgentTask): Promise<AgentTask> {
        return this.createTaskGuarded(root, value);
    }

    private async createTaskGuarded(root: string, value: AgentTask): Promise<AgentTask> {
        const task = checked(value, parseAgentTask);
        if (task.forkedFromRunId) {
            const source = await this.readRun(root, task.forkedFromRunId);
            if (!source || !['completed', 'cancelled', 'failed', 'interrupted'].includes(source.status) ||
                source.taskId === task.id || source.createdAt > task.createdAt)
                throw new Error('Fork requires a saved terminal Work run in this project');
        }
        const dir = (await this.collection(root, 'tasks', true))!;
        await this.locked(dir, async () => {
            if (await this.readTask(root, task.id)) throw new Error('Agent task already exists');
            await this.atomic(join(dir, `${task.id}.json`), task);
        });
        this.notify(root, 'task', task.id);
        return task;
    }

    async readAction(root: string, actionId: string): Promise<ProposedAction | undefined> {
        const dir = await this.collection(root, 'actions', false);
        const action = dir ? await this.json(join(dir, `${id(actionId)}.json`), parseProposedAction) : undefined;
        if (action && action.id !== actionId) throw new Error('Corrupt ProposedAction identity');
        return action;
    }

    async listActions(root: string, taskId?: string): Promise<ProposedAction[]> {
        if (taskId !== undefined) id(taskId);
        const dir = await this.collection(root, 'actions', false);
        if (!dir) return [];
        const names = (await readdir(dir)).filter(name => name.endsWith('.json')).sort();
        if (names.length > 1000) throw new Error('Too many ProposedActions');
        const actions: ProposedAction[] = [];
        for (const name of names) {
            const action = await this.readAction(root, name.slice(0, -5));
            if (!action || `${action.id}.json` !== name) throw new Error('Corrupt ProposedAction identity');
            if (taskId === undefined || action.taskId === taskId) actions.push(action);
        }
        return actions;
    }

    async createAction(root: string, value: ProposedAction): Promise<ProposedAction> {
        return this.createActionGuarded(root, value);
    }

    private async createActionGuarded(root: string, value: ProposedAction): Promise<ProposedAction> {
        const action = checked(value, parseProposedAction);
        if (action.revision !== 0) throw new Error('ProposedAction must begin blocked');
        const dir = (await this.collection(root, 'actions', true))!;
        await this.locked(dir, async () => {
            const task = await this.readTask(root, action.taskId);
            const run = await this.readRun(root, action.runId);
            if (!task || !run || run.taskId !== task.id) throw new Error('ProposedAction source task/run missing');
            if (await this.readAction(root, action.id)) throw new Error('ProposedAction already exists');
            await this.atomic(join(dir, `${action.id}.json`), action);
        });
        this.notify(root, 'action', action.id);
        return action;
    }

    async decideAction(root: string, expected: ProposedAction, value: ProposedAction): Promise<ProposedAction> {
        return this.decideActionGuarded(root, expected, value);
    }

    private async decideActionGuarded(root: string, expected: ProposedAction, value: ProposedAction): Promise<ProposedAction> {
        const old = checked(expected, parseProposedAction), next = checked(value, parseProposedAction);
        if (old.id !== next.id || old.taskId !== next.taskId || old.runId !== next.runId ||
            !same(old.effect, next.effect) || old.requiredAuthority !== next.requiredAuthority ||
            old.rationale !== next.rationale || old.createdAt !== next.createdAt ||
            old.decision || !next.decision || next.revision !== old.revision + 1)
            throw new Error('Invalid ProposedAction decision');
        const dir = await this.collection(root, 'actions', false);
        if (!dir) throw new Error('ProposedAction missing');
        await this.locked(dir, async () => {
            const current = await this.readAction(root, old.id);
            if (!current || !same(current, old)) throw new Error('Stale ProposedAction revision');
            await this.atomic(join(dir, `${old.id}.json`), next);
        });
        this.notify(root, 'action', old.id);
        return next;
    }

    async readRun(root: string, runId: string): Promise<AgentRun | undefined> {
        const dir = await this.runDir(root, runId, false);
        const run = dir ? await this.json(join(dir, 'run.json'), parseAgentRun) : undefined;
        if (run && run.id !== runId) throw new Error('Corrupt agent run identity');
        if (run) {
            const task = await this.readTask(root, run.taskId);
            if (!task || task.projectId !== run.projectId || !same(task.modelPolicy, run.requestedPolicy))
                throw new Error('Corrupt agent run/task relationship');
        }
        return run;
    }

    async readMapImpact(root: string, runId: string): Promise<AgentMapImpact | undefined> {
        const dir = await this.runDir(root, runId, false);
        const impact = dir ? await this.json(join(dir, 'map-impact.json'), parseAgentMapImpact) : undefined;
        if (impact) {
            const run = await this.readRun(root, runId);
            if (!run || impact.runId !== run.id || impact.taskId !== run.taskId ||
                impact.projectId !== run.projectId || impact.decisionFingerprint !== run.candidateFingerprint ||
                !same(impact.reviewDecision, run.reviewDecision && { kind: run.reviewDecision.kind, revision: run.reviewDecision.revision }) ||
                !run.authorityDecision?.allowed || !run.appliedFiles ||
                !same(impact.paths.map(item => item.path), run.appliedFiles) ||
                impact.paths.some(item => run.candidateDelta?.effects.find(effect => effect.path === item.path)?.after !== item.sourceFingerprint))
                throw new Error('Corrupt map impact source identity');
        }
        return impact;
    }

    async writeMapImpact(root: string, value: AgentMapImpact): Promise<AgentMapImpact> {
        return this.writeMapImpactGuarded(root, value);
    }

    private async writeMapImpactGuarded(root: string, value: AgentMapImpact): Promise<AgentMapImpact> {
        const impact = checked(value, parseAgentMapImpact);
        const dir = await this.runDir(root, impact.runId, false);
        if (!dir) throw new Error('Map impact run missing');
        await this.locked(dir, async () => {
            const existing = await this.readMapImpact(root, impact.runId);
            if (existing) {
                if (!same(existing, impact)) throw new Error('Map impact already recorded');
                return;
            }
            const run = await this.readRun(root, impact.runId);
            if (!run || run.taskId !== impact.taskId || run.projectId !== impact.projectId ||
                run.candidateFingerprint !== impact.decisionFingerprint || !run.authorityDecision?.allowed ||
                !same(impact.reviewDecision, run.reviewDecision && { kind: run.reviewDecision.kind, revision: run.reviewDecision.revision }) ||
                !run.appliedFiles || !same(run.appliedFiles, impact.paths.map(item => item.path)) ||
                impact.paths.some(item => run.candidateDelta?.effects.find(effect => effect.path === item.path)?.after !== item.sourceFingerprint))
                throw new Error('Map impact requires authoritative promotion');
            await this.atomic(join(dir, 'map-impact.json'), impact);
        });
        this.notify(root, 'map-impact', impact.runId);
        return impact;
    }

    async readSteering(root: string, runId: string): Promise<AgentSteeringState | undefined> {
        const dir = await this.runDir(root, runId, false);
        const state = dir ? await this.json(join(dir, 'steering.json'), parseAgentSteeringState) : undefined;
        if (state) {
            const run = await this.readRun(root, runId);
            if (!run || state.runId !== runId || state.taskId !== run.taskId ||
                state.projectId !== run.projectId) throw new Error('Corrupt steering source identity');
        }
        return state;
    }

    /** Persist the request and truthful unsupported acknowledgement as one revisioned write. */
    async requestSteering(root: string, taskId: string, runId: string, expectedRevision: number,
        input: AgentSteeringRequest): Promise<AgentSteeringState> {
        return this.requestSteeringGuarded(root, taskId, runId, expectedRevision, input);
    }

    private async requestSteeringGuarded(root: string, taskId: string, runId: string, expectedRevision: number,
        input: AgentSteeringRequest): Promise<AgentSteeringState> {
        const request = checked(input, parseAgentSteeringRequest);
        if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
            throw new Error('Invalid steering revision');
        const dir = await this.runDir(root, runId, false);
        if (!dir) throw new Error('Agent run missing');
        let next!: AgentSteeringState;
        await this.locked(dir, async () => {
            const run = await this.readRun(root, runId);
            const task = await this.readTask(root, taskId);
            if (!run || !task || run.taskId !== task.id || run.projectId !== task.projectId)
                throw new Error('Steering project/task/run mismatch');
            if (run.status !== 'running' || run.candidateReview || run.candidateDelta)
                throw new Error('Agent run has no steerable active turn');
            const current = await this.readSteering(root, runId);
            if ((current?.revision ?? 0) !== expectedRevision) throw new Error('Stale steering revision');
            if (current && (current.taskId !== task.id || current.projectId !== task.projectId))
                throw new Error('Steering project/task/run mismatch');
            const at = new Date().toISOString();
            next = checked({ version: 1, projectId: task.projectId, taskId: task.id, runId,
                revision: expectedRevision + 1, entries: [...(current?.entries ?? []), {
                    revision: expectedRevision + 1, requestedAt: at, request,
                    acknowledgement: { status: 'unsupported', at,
                        reason: 'active-turn-steering-unavailable', nextStep: 'explicit-stop-and-new-task' }
                }] }, parseAgentSteeringState);
            await this.atomic(join(dir, 'steering.json'), next);
        });
        this.notify(root, 'steering', runId);
        return next;
    }

    async listRuns(root: string): Promise<AgentRun[]> {
        const dir = await this.collection(root, 'runs', false);
        if (!dir) return [];
        const names = (await readdir(dir)).filter(name => !name.startsWith('.')).sort();
        if (names.length > 1000) throw new Error('Too many agent runs');
        const runs: AgentRun[] = [];
        for (const name of names) {
            id(name);
            let run: AgentRun | undefined;
            try { run = await this.readRun(root, name); }
            catch (error) {
                if (await this.isUnsupportedHistoricalStrategy(root, 'runs', name, undefined, true)) continue;
                throw error;
            }
            if (!run) throw new Error('Corrupt agent run directory');
            runs.push(run);
        }
        return runs;
    }

    async createRun(root: string, value: AgentRun): Promise<AgentRun> {
        return this.createRunGuarded(root, value);
    }

    private async createRunGuarded(root: string, value: AgentRun): Promise<AgentRun> {
        const run = checked(value, parseAgentRun);
        if (run.status !== 'pending' || run.changedFiles.length || run.validationResults.length || run.changeSummary || run.outcome || run.finalGit || run.commandEvidence?.length ||
            run.candidateDelta || run.candidateFingerprint || run.authorityDecision || run.appliedFiles?.length || run.capacityRetries ||
            run.contextCompactions?.length || run.contextUtilization?.length || run.documentReads?.length && !run.resumedFrom)
            throw new Error('New agent run must be empty and pending');
        const task = await this.readTask(root, run.taskId);
        if (!task || task.projectId !== run.projectId || !same(task.modelPolicy, run.requestedPolicy) ||
            (task.executionMode ?? 'isolated') !== (run.executionMode ?? 'isolated') ||
            (run.executionMode === 'direct') !== Boolean(run.directJournal))
            throw new Error('Agent run does not match task');
        const parent = (await this.collection(root, 'runs', true))!;
        await this.locked(parent, async () => {
            const dir = join(parent, run.id);
            if (await this.directory(dir, false)) throw new Error('Agent run already exists');
            await this.directory(dir, true);
            await this.atomic(join(dir, 'run.json'), run);
        });
        this.notify(root, 'run', run.id);
        return run;
    }

    async updateRun(root: string, expected: AgentRun, value: AgentRun): Promise<AgentRun> {
        return this.updateRunGuarded(root, expected, value);
    }

    private async updateRunGuarded(root: string, expected: AgentRun, value: AgentRun): Promise<AgentRun> {
        const old = checked(expected, parseAgentRun);
        const next = checked(value, parseAgentRun);
        for (const file of next.changedFiles) await this.projectPath(root, file);
        if (old.id !== next.id) throw new Error('Agent run identity changed');
        const dir = await this.runDir(root, old.id, false);
        if (!dir) throw new Error('Agent run missing');
        await this.locked(dir, async () => {
            const current = await this.readRun(root, old.id);
            if (!current || !same(current, old)) throw new Error('Stale agent run; re-read before updating');
            const terminalReview = current.executionMode === 'direct' && current.status === next.status &&
                ['completed', 'cancelled', 'failed', 'interrupted'].includes(current.status) &&
                (next.directReverts?.length ?? 0) > (current.directReverts?.length ?? 0) &&
                same({ ...current, directReverts: undefined }, { ...next, directReverts: undefined }) &&
                current.directReverts?.every((item, index) => same(item, next.directReverts?.[index])) !== false;
            if (!terminalReview && !canTransitionAgentRun(current.status, next.status) && (current.status !== next.status ||
                ['completed', 'cancelled', 'failed', 'interrupted'].includes(current.status))) throw new Error('Illegal AgentRun transition');
            if (current.status === 'blocked' && ['completed', 'cancelled'].includes(next.status) &&
                (!current.candidateReview || next.reviewDecision?.kind !==
                    (next.status === 'completed' ? 'accept' : 'reject')))
                throw new Error('Blocked run requires an explicit candidate review decision');
            for (const key of ['version', 'id', 'taskId', 'grantId', 'grantRevision', 'requestedPolicy', 'projectRoot', 'projectId', 'toolSelection', 'createdAt', 'executionWorkspace', 'executionMode', 'directJournal', 'resumedFrom', 'taskContract'] as const)
                if (!same(current[key], next[key])) throw new Error('Immutable AgentRun field changed');
            if (current.startedAt && current.startedAt !== next.startedAt || current.endedAt && current.endedAt !== next.endedAt ||
                current.provenance && !same(current.provenance, next.provenance) || current.basis && !same(current.basis, next.basis) ||
                current.recovery && !same(current.recovery, next.recovery) || current.outcome && !same(current.outcome, next.outcome) ||
                current.finalGit && !same(current.finalGit, next.finalGit) ||
                current.candidateDelta && !same(current.candidateDelta, next.candidateDelta) ||
                current.candidateFingerprint && current.candidateFingerprint !== next.candidateFingerprint ||
                current.candidateReview && !same(current.candidateReview, next.candidateReview) ||
                current.reviewDecision && !same(current.reviewDecision, next.reviewDecision) ||
                current.authorityDecision && !same(current.authorityDecision, next.authorityDecision) ||
                current.appliedFiles && !same(current.appliedFiles, next.appliedFiles) ||
                current.validationBasis && current.validationBasis !== next.validationBasis ||
                (current.capacityRetries ?? 0) > (next.capacityRetries ?? 0) ||
                (!next.finalGit && current.changedFiles.some((file, index) => next.changedFiles[index] !== file)) ||
                current.validationResults.some((item, index) => !same(item, next.validationResults[index])) ||
                current.commandEvidence?.some((item, index) => !same(item, next.commandEvidence?.[index])) ||
                current.documentReads?.some((item, index) => !same(item, next.documentReads?.[index])) ||
                current.contextCompactions?.some((item, index) => !same(item, next.contextCompactions?.[index])) ||
                current.contextUtilization?.some((item, index) => {
                    const newer = next.contextUtilization?.[index];
                    return !newer || item.contextId !== newer.contextId ||
                        item.observedRequests > newer.observedRequests ||
                        item.reportedRequests > newer.reportedRequests ||
                        item.unavailableRequests > newer.unavailableRequests ||
                        (item.highestInputTokens ?? 0) > (newer.highestInputTokens ?? 0) ||
                        (item.peakUtilization ?? 0) > (newer.peakUtilization ?? 0) ||
                        item.observedCompactions > newer.observedCompactions ||
                        (item.compactions?.length ?? 0) > (newer.compactions?.length ?? 0);
                }))
                throw new Error('Immutable AgentRun evidence changed');
            await this.atomic(join(dir, 'run.json'), next);
        });
        this.notify(root, 'run', next.id);
        return next;
    }

    private async events(root: string, runId: string): Promise<AgentRunEvent[]> {
        const dir = await this.runDir(root, runId, false);
        if (!dir) return [];
        const bytes = await this.bytes(join(dir, 'events.jsonl'), EVENTS_BYTES_LIMIT);
        if (bytes === undefined) return [];
        try {
            if (!bytes.endsWith('\n')) throw new Error('Partial event');
            const lines = bytes.slice(0, -1).split('\n');
            if (lines.length > AGENT_EVENT_LIMIT) throw new Error('Too many events');
            return lines.map((line, index) => {
                if (Buffer.byteLength(`${line}\n`) > AGENT_EVENT_BYTES_LIMIT) throw new Error('Oversized event');
                const event = checked(JSON.parse(line), parseAgentRunEvent);
                if (event.runId !== runId || event.sequence !== index + 1) throw new Error('Invalid event order');
                return event;
            });
        } catch { throw new Error('Corrupt or unsupported agent events'); }
    }

    async readEvents(root: string, runId: string, afterSequence: number, limit: number): Promise<{ events: AgentRunEvent[]; nextSequence: number; hasMore: boolean }> {
        integer(afterSequence, AGENT_EVENT_LIMIT);
        integer(limit, AGENT_EVENT_PAGE_LIMIT);
        if (!limit) throw new Error('Invalid agent event page size');
        if (!await this.readRun(root, runId)) throw new Error('Agent run missing');
        const all = await this.events(root, runId);
        if (afterSequence > all.length) throw new Error('Agent event cursor exceeds log');
        const page = all.slice(afterSequence, afterSequence + limit);
        return { events: page, nextSequence: afterSequence + page.length, hasMore: afterSequence + page.length < all.length };
    }

    async appendEvent(root: string, value: AgentRunEvent): Promise<AgentRunEvent> {
        return this.appendEventGuarded(root, value);
    }

    private async appendEventGuarded(root: string, value: AgentRunEvent): Promise<AgentRunEvent> {
        const event = checked(value, parseAgentRunEvent);
        if (event.path) await this.projectPath(root, event.path);
        const dir = await this.runDir(root, event.runId, false);
        if (!dir) throw new Error('Agent run missing');
        await this.locked(dir, async () => {
            if (!await this.readRun(root, event.runId)) throw new Error('Agent run missing');
            const prior = await this.events(root, event.runId);
            if (prior.length >= AGENT_EVENT_LIMIT || event.sequence !== prior.length + 1) throw new Error('Agent event limit or sequence mismatch');
            if (prior.length && event.at < prior[prior.length - 1].at) throw new Error('Agent event timestamp order mismatch');
            const line = `${JSON.stringify(event)}\n`;
            if (Buffer.byteLength(line) > AGENT_EVENT_BYTES_LIMIT) throw new Error('Agent event exceeds size limit');
            const file = join(dir, 'events.jsonl');
            await this.file(file);
            const handle = await open(file, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW, 0o600);
            try {
                const info = await handle.stat();
                if (!info.isFile() || info.size + Buffer.byteLength(line) > EVENTS_BYTES_LIMIT) throw new Error('Agent event log exceeds size limit');
                await handle.writeFile(line);
                await handle.sync();
            } finally { await handle.close(); }
        });
        this.notify(root, 'event', event.runId);
        return event;
    }
}
