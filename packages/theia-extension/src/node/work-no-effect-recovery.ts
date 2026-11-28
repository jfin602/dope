import type { AgentRun, WorkSession } from '@dope/agent-core';
import type { AgentStore } from '@dope/agent-core/lib/node/agent-store';
import { privatePart } from '@dope/agent-core/lib/node/local-tool-broker';
import { constants } from 'node:fs';
import { lstat, open, realpath } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { canonicalPiListPath } from './pi-work-execution';

/** Evidence for the historical Pi `ls directory/` parse failure only. A fresh
 * Start still checks the current owner basis, model, grant and selected tools. */
export async function verifiedBenignDirectListDenial(store: AgentStore, root: string,
    run: AgentRun, session: WorkSession): Promise<boolean> {
    if (run.status !== 'failed' || run.outcome?.code !== 'authority-denied' ||
        run.executionMode !== 'direct' || !run.directJournal || !run.endedAt ||
        session.status !== 'recovery-required' || session.segments.at(-1)?.runId !== run.id ||
        session.candidateSnapshot?.runId === run.id ||
        session.messages.some(message => message.status === 'delivering' ||
            message.status === 'abandoned' && !!message.deliveryStartedAt) ||
        !run.basis?.head || run.basis.head !== run.acceptedDirty?.head ||
        !run.finalGit || run.finalGit.head !== run.basis.head || run.finalGit.headChanged ||
        run.finalGit.truncated || !run.candidateDelta || run.candidateDelta.effects.length ||
        run.directApplied?.length || run.appliedFiles?.length || run.commandEvidence?.length ||
        run.candidateReview || run.validationResults.some(item => item.status !== 'not-started')) return false;
    const expected = run.acceptedDirty.paths.map(item => `${item.code} ${item.path}`).sort();
    if (JSON.stringify(run.finalGit.statuses.map(item => `${item.code} ${item.path}`).sort()) !== JSON.stringify(expected) ||
        JSON.stringify(run.changedFiles.slice().sort()) !==
            JSON.stringify(run.acceptedDirty.paths.map(item => item.path).sort())) return false;
    if (run.directJournal.path !== `.dope/agent/direct-journals/${run.directJournal.id}.json` ||
        !/^[a-f0-9-]{36}$/u.test(run.directJournal.id) || await realpath(root) !== root) return false;
    const journalPath = join(root, run.directJournal.path);
    if (await realpath(dirname(journalPath)) !== dirname(journalPath)) return false;
    const info = await lstat(journalPath);
    if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1 || info.size > 2 * 1024 * 1024) return false;
    const file = await open(journalPath, constants.O_RDONLY | constants.O_NOFOLLOW);
    let ledger: Record<string, unknown>;
    try {
        const opened = await file.stat();
        if (!opened.isFile() || opened.nlink !== 1 || opened.dev !== info.dev ||
            opened.ino !== info.ino || opened.size !== info.size) return false;
        ledger = JSON.parse(await file.readFile({ encoding: 'utf8' }));
    }
    finally { await file.close(); }
    if (ledger.version !== 1 || ledger.id !== run.directJournal.id || ledger.root !== root ||
        ledger.head !== run.basis.head || ledger.runId !== run.id || ledger.taskId !== run.taskId ||
        ledger.grantId !== run.grantId || ledger.grantRevision !== run.grantRevision ||
        !Array.isArray(ledger.changes) || ledger.changes.length ||
        ledger.inherited !== undefined && (!Array.isArray(ledger.inherited) || ledger.inherited.length > 0) ||
        ledger.reverts !== undefined && (!Array.isArray(ledger.reverts) || ledger.reverts.length > 0)) return false;
    const terminal = new Map<string, { name: string; phase: string; stage?: string; code?: string;
        brokerInvoked?: boolean; effectExecuted?: boolean; detail?: string }>();
    const requested = new Map<string, string | undefined>();
    let ended = false, cursor = 0;
    for (let page = 0; page < 20; page++) {
        const batch = await store.readTranscript(root, run.id, cursor, 100);
        if (batch.state !== 'recorded' || batch.incomplete) return false;
        for (const entry of batch.entries) {
            if (entry.kind === 'command' || entry.kind === 'marker' &&
                ['transcript-incomplete', 'observation-omitted'].includes(entry.code)) return false;
            if (entry.kind === 'marker' && entry.code === 'run-ended') ended = true;
            if (entry.kind !== 'work') continue;
            if (entry.phase === 'requested') {
                if (requested.has(entry.toolId)) return false;
                let path: string | undefined;
                try {
                    const raw = JSON.parse(entry.detail ?? '{}').rawArguments?.path;
                    if (typeof raw === 'string') path = raw;
                } catch { return false; }
                requested.set(entry.toolId, path);
            }
            if (['completed', 'failed', 'recoverable', 'denied', 'cancelled', 'interrupted'].includes(entry.phase)) {
                if (terminal.has(entry.toolId)) return false;
                terminal.set(entry.toolId, { name: entry.toolName, phase: entry.phase,
                    stage: entry.stage, code: entry.code, brokerInvoked: entry.brokerInvoked,
                    effectExecuted: entry.effectExecuted, detail: entry.detail });
            }
        }
        if (!batch.hasMore) break;
        if (page === 19) return false;
        cursor = batch.nextSequence;
    }
    if (!ended || requested.size !== terminal.size || !terminal.size ||
        [...terminal.keys()].some(id => !requested.has(id))) return false;
    let benign = 0;
    for (const [id, item] of terminal) {
        if (item.phase === 'completed' && ['ls', 'read'].includes(item.name) &&
            item.brokerInvoked === true && item.effectExecuted === false) continue;
        if (item.name !== 'ls' || item.phase !== 'denied' || item.stage !== 'request-parse' ||
            item.code !== 'INVALID_OR_UNAUTHORIZED_ARGUMENTS' || item.brokerInvoked !== false ||
            item.effectExecuted !== false || ++benign > 1) return false;
        let path: unknown;
        try { path = JSON.parse(item.detail ?? '{}').path; } catch { return false; }
        if (typeof path !== 'string' || requested.get(id) !== path ||
            !path.endsWith('/') || path.endsWith('//')) return false;
        try {
            const canonical = canonicalPiListPath(path, { root });
            if (canonical.split('/').some(privatePart) || `${canonical}/` !== path) return false;
        } catch { return false; }
    }
    return benign === 1;
}
