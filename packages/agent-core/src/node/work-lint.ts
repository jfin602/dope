import { cp, lstat, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseWorkLintCommand, projectPath } from '../contracts';
import { ChangeLockAuthority } from './change-lock-authority';
import { fingerprintCandidate } from './execution-workspace';
import { launchLocalSandboxedTool } from './local-tool-sandbox';
import { assertProtectedInputs, protectedInputs } from './protected-process-inputs';
import { sanitized } from './candidate-validation';
import type { WorkLockPolicy } from '../work-session';

export interface WorkLintResult {
    status: 'passed' | 'failed' | 'cancelled' | 'unavailable';
    exitCode?: number; durationMs: number; stdout: string; stderr: string;
    stdoutTruncated?: boolean; stderrTruncated?: boolean; reason?: string;
}

/** A checked disposable view; the edited Work file remains authoritative even when lint fails. */
export async function runWorkLint(input: { projectRoot: string; executionRoot: string;
    fingerprint: string; path: string; command: string; signal: AbortSignal;
    lockPolicy?: WorkLockPolicy; timeoutMs?: number }): Promise<WorkLintResult> {
    const words = parseWorkLintCommand(input.command);
    const path = projectPath(input.path);
    const executable = words[0].startsWith('./') ? `/work/${words[0].slice(2)}` :
        words[0].startsWith('/usr/bin/') ? words[0] : `/usr/bin/${words[0]}`;
    const args = words.slice(1).map(word => word === '{file}' ? `./${path}` : word);
    const started = Date.now();
    let parent: string | undefined;
    try {
        return await new ChangeLockAuthority().withProcessView(input.projectRoot, async (locks, lockSignal) => {
            if (input.lockPolicy) await new ChangeLockAuthority().assertPolicy(input.projectRoot, input.lockPolicy);
            const signal = AbortSignal.any([input.signal, lockSignal]);
            const original = await protectedInputs(input.projectRoot, locks);
            if (await fingerprintCandidate(input.executionRoot) !== input.fingerprint)
                throw new Error('Lint source fingerprint changed');
            const file = join(input.executionRoot, path);
            if (!(await lstat(file)).isFile() || await realpath(file) !== file)
                throw new Error('Lint target is unsafe or unavailable');
            const originalFile = await readFile(file);
            parent = await mkdtemp(join(tmpdir(), 'dope-lint-'));
            const work = join(parent, 'work');
            await cp(input.executionRoot, work, { recursive: true, verbatimSymlinks: true });
            if (await fingerprintCandidate(work) !== input.fingerprint)
                throw new Error('Lint copy differs from edited Work view');
            assertProtectedInputs(original, await protectedInputs(work, locks), false);
            if (signal.aborted) throw new Error('Lint cancelled');
            const result = await launchLocalSandboxedTool({ workspaceRoot: work, requireGitControl: false,
                requireWorkState: false,
                protectedPaths: locks, withoutNode: true }, [executable, ...args],
            Math.min(60_000, Math.max(1000, input.timeoutMs ?? 30_000)), signal);
            const checkedFile = join(work, path);
            const rewritten = !(await lstat(checkedFile)).isFile() ||
                await realpath(checkedFile) !== checkedFile ||
                !(await readFile(checkedFile)).equals(originalFile);
            if (await fingerprintCandidate(input.executionRoot) !== input.fingerprint)
                throw new Error('Lint source fingerprint changed');
            assertProtectedInputs(original, await protectedInputs(input.projectRoot, locks), true);
            if (input.lockPolicy) await new ChangeLockAuthority().assertPolicy(input.projectRoot, input.lockPolicy);
            return { status: result.cancelled || signal.aborted ? 'cancelled' as const :
                result.exitCode === 0 && !result.timedOut && !rewritten ? 'passed' as const : 'failed' as const,
                exitCode: result.exitCode, durationMs: Date.now() - started,
                stdout: sanitized(result.stdout), stderr: sanitized(result.stderr),
                stdoutTruncated: result.stdoutTruncated, stderrTruncated: result.stderrTruncated,
                ...(rewritten ? { reason: 'Lint tool changed the checked file in its disposable view' } :
                    result.timedOut ? { reason: 'Lint timed out' } : result.exitCode === 127 ?
                    { reason: 'Selected lint tool is unavailable in the protected environment' } : {}) };
        });
    } catch (error) {
        return { status: input.signal.aborted ? 'cancelled' : 'unavailable',
            durationMs: Date.now() - started, stdout: '', stderr: '',
            reason: error instanceof Error ? error.message : 'Protected lint environment unavailable' };
    } finally { if (parent) await rm(parent, { recursive: true, force: true }); }
}
