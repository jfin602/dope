import type { AgentRun, AgentRunEvent, AgentSteeringState, AgentTask, AgentTranscriptEntry, WorkSession } from '@dope/agent-core';
import type { MarkdownRenderer } from '@theia/core/lib/browser/markdown-rendering/markdown-renderer';
import { renderUntrustedMessageMarkdown } from './untrusted-message-markdown';
import { workCommandLabel, workCommandOutput, workToolCall, workToolOutput, workToolFeedback, workToolLabel,
    type WorkToolEntry } from './work-transcript-presentation';
import { formatRunElapsedCompact } from './run-elapsed';
import { copyChatText } from './chat-copy-text';
import { ReasoningRevealBuffer, type ReasoningDisplayMode } from './reasoning-reveal';
import { fadeInNewAnswerText } from './live-answer-fade';

export class WorkTranscriptReveal {
    private readonly blocks = new Map<string, { source: string; visible: string; queued: string[];
        buffer: ReasoningRevealBuffer }>();
    private initialized = false;
    hasQueued = false;

    show(key: string, source: string, mode: ReasoningDisplayMode, flush: boolean, drain = flush):
        { text: string; previous: string; changed: boolean; pending: boolean } {
        let block = this.blocks.get(key);
        if (!block || block.buffer.mode !== mode || !source.startsWith(block.source)) {
            block = { source: '', visible: '', queued: [], buffer: new ReasoningRevealBuffer(mode) };
            this.blocks.set(key, block);
        }
        const previous = block.visible;
        if (!this.initialized) {
            block.buffer.update(source);
            block.buffer.flush();
            block.visible = source;
        } else {
            block.queued.push(...block.buffer.update(source));
            if (flush) block.queued.push(...block.buffer.flush());
            if (drain) block.visible += block.queued.splice(0).join('');
            else block.visible += block.queued.shift() ?? '';
        }
        block.source = source;
        this.hasQueued ||= block.queued.length > 0;
        return { text: block.visible, previous, changed: this.initialized && block.visible !== previous,
            pending: block.queued.length > 0 || block.buffer.bufferedLength > 0 };
    }

    finishSnapshot(): void { this.initialized = true; }
    reset(): void { this.blocks.clear(); this.initialized = false; this.hasQueued = false; }
    beginSnapshot(): void { this.hasQueued = false; }
}

export function workSegmentReviewEnabled(text: string, busy: boolean, reviewOpen: boolean,
    targetsBusy: boolean, targetSelected: boolean): boolean {
    return !!text.trim() && !busy && (!reviewOpen || !targetsBusy && targetSelected);
}

/** Legacy segments may display their linked run mode; they never acquire a synthetic saved mode. */
export function lockedWorkMode(run: AgentRun, segment: WorkSession['segments'][number] | undefined,
    task?: AgentTask): { mode?: 'direct' | 'isolated'; description: string } {
    if (!segment || segment.runId !== run.id || segment.taskId !== run.taskId ||
        !run.executionMode || segment.executionMode && segment.executionMode !== run.executionMode ||
        task && (task.id !== run.taskId || task.executionMode && task.executionMode !== run.executionMode))
        return { description: 'Execution mode unavailable: saved run, task, and segment evidence is missing or inconsistent.' };
    return run.executionMode === 'direct' ?
        { mode: 'direct', description: 'Direct Work · brokered edits apply to the open project immediately; review and safe revert are available.' } :
        { mode: 'isolated', description: 'Isolated Work · edits remain in a separate candidate until reviewed and accepted.' };
}

export function workConversationTimeline(entries: readonly AgentTranscriptEntry[],
    session?: WorkSession, events: readonly AgentRunEvent[] = [], steering?: AgentSteeringState): Array<
        { at: string; entry: AgentTranscriptEntry } | { at: string; message: WorkSession['messages'][number] } |
        { at: string; event: AgentRunEvent } | { at: string; steering: AgentSteeringState['entries'][number] }> {
    return [
        ...entries.map(entry => ({ at: entry.at, entry })),
        ...(session?.messages ?? []).map(message => ({ at: message.queuedAt, message })),
        ...events.map(event => ({ at: event.at, event })),
        ...(steering?.entries ?? []).map(entry => ({ at: entry.requestedAt, steering: entry }))
    ].sort((a, b) => a.at.localeCompare(b.at));
}

/** Standard Work may be idle after an answer; Guided step answers do not settle the run. */
export function workTurnDisplay(run: AgentRun, entries: readonly AgentTranscriptEntry[],
    session?: WorkSession): { startedAt: string; answeredAt?: string } {
    const segment = session?.segments.find(item => item.runId === run.id);
    const segmentStart = segment?.startedAt ?? run.startedAt ?? run.createdAt;
    const messages = session?.segments.at(-1)?.runId === run.id ?
        session.messages.filter(message => message.queuedAt >= segmentStart && message.status !== 'abandoned') : [];
    const latest = messages.at(-1);
    const startedAt = latest?.status === 'delivering' || latest?.status === 'delivered' ?
        latest.deliveryStartedAt ?? latest.deliveredAt ?? latest.queuedAt :
        latest?.status === 'queued' ? latest.queuedAt : segmentStart;
    const answer = [...entries].reverse().find(entry => entry.runId === run.id && entry.kind === 'message' &&
        entry.at >= startedAt);
    const pending = messages.some(message => message.status === 'queued' || message.status === 'delivering');
    const guidedRunning = run.status === 'running' &&
        (segment?.executionStrategy ?? run.executionStrategy) === 'guided';
    return { startedAt, ...(answer && !pending && !guidedRunning ? { answeredAt: answer.at } : {}) };
}

export function workComposerMode(run: AgentRun, session: WorkSession,
    turn: ReturnType<typeof workTurnDisplay>): 'running' | 'continuation' | 'terminal' | undefined {
    const segment = session.segments.at(-1);
    if (segment?.runId !== run.id) return undefined;
    if (run.status === 'running') {
        if (turn.answeredAt) return 'continuation';
        if ((segment.executionStrategy ?? run.executionStrategy) === 'guided' ||
            ['running', 'awaiting-input'].includes(session.status)) return 'running';
    }
    if (['completed', 'stopped', 'recovery-required'].includes(session.status)) return 'terminal';
    return undefined;
}

/** Render Work conversation evidence, including a just-submitted prompt awaiting its run. */
export function renderWorkConversation(markdown: MarkdownRenderer, entries: readonly AgentTranscriptEntry[],
    session?: WorkSession, initialPrompt?: string, steering?: AgentSteeringState,
    runs: readonly AgentRun[] = [], selectedRun?: AgentRun, events: readonly AgentRunEvent[] = [],
    presentation?: { mode: ReasoningDisplayMode; fadeIn: boolean; reveal: WorkTranscriptReveal }): HTMLElement {
    if (entries.some(entry => entry.kind === 'marker' && entry.code === 'transcript-incomplete'))
        presentation = undefined;
    const root = document.createElement('section');
    root.className = 'dope-work-transcript dope-chat-transcript';
    root.setAttribute('aria-label', 'Saved Work conversation');
    const note = (text: string, parent: HTMLElement = root) => {
        const element = document.createElement('p');
        element.className = 'dope-work-system';
        element.textContent = text;
        parent.append(element);
    };
    const time = (at?: string): HTMLTimeElement | undefined => {
        if (!at || !Number.isFinite(Date.parse(at))) return undefined;
        const value = document.createElement('time');
        value.dateTime = at;
        value.textContent = new Date(at).toLocaleString();
        return value;
    };
    const userMessage = (text: string, label: string, at?: string, delivery?: string): void => {
        const article = document.createElement('article');
        article.className = 'dope-chat-message dope-chat-message-user dope-work-message-user';
        article.setAttribute('aria-label', label);
        const body = document.createElement('div'); body.className = 'dope-chat-message-content';
        body.textContent = text;
        article.append(body);
        const timestamp = time(at);
        if (timestamp || delivery) {
            const meta = document.createElement('small'); meta.className = 'dope-chat-message-meta';
            if (delivery) { const status = document.createElement('span'); status.textContent = delivery; meta.append(status); }
            if (timestamp) meta.append(timestamp);
            article.append(meta);
        }
        root.append(article);
    };
    const answerMessage = (text: string, at?: string, run?: AgentRun, truncated = false,
        systemGenerated = false, sequence?: number): void => {
        const article = document.createElement('article');
        article.className = 'dope-chat-message dope-chat-message-assistant dope-work-message dope-work-final-answer';
        if (systemGenerated) article.classList.add('dope-chat-message-alert', 'dope-work-system-answer');
        article.setAttribute('aria-label', 'Coding Agent');
        const body = document.createElement('div');
        body.className = 'dope-chat-message-content dope-chat-final-answer';
        const shown = presentation && !systemGenerated && run?.status === 'running' && sequence !== undefined ?
            presentation.reveal.show(`${run.id}:answer:${sequence}`, text, presentation.mode, true, false) : undefined;
        const rendered = renderUntrustedMessageMarkdown(markdown, shown?.text ?? text);
        if (shown?.changed) fadeInNewAnswerText(rendered,
            (renderUntrustedMessageMarkdown(markdown, shown.previous).textContent ?? '').trimEnd(),
            presentation!.fadeIn);
        body.append(rendered);
        if (shown?.pending) {
            const dot = document.createElement('span'); dot.className = 'dope-chat-reasoning-generating';
            dot.setAttribute('role', 'status'); dot.setAttribute('aria-label', 'Answer text buffered'); body.append(dot);
        }
        article.append(body);
        if (truncated) note('Saved text was truncated.', article);
        const info = document.createElement('div'); info.className = 'dope-chat-response-info'; info.hidden = true;
        info.id = `dope-work-response-info-${root.querySelectorAll('.dope-chat-response-info').length}`;
        const status = document.createElement('div');
        status.textContent = `Status: ${run?.status ?? 'saved'}${run?.outcome ? ` · ${run.outcome.summary}` : ''}`;
        info.append(status);
        const footer = document.createElement('div'); footer.className = 'dope-chat-response-footer';
        const actions = document.createElement('div'); actions.className = 'dope-chat-response-actions';
        const copy = document.createElement('button'); copy.type = 'button';
        copy.className = 'dope-chat-copy-response'; copy.setAttribute('aria-label', 'Copy Response');
        copy.title = 'Copy Response';
        const copyIcon = document.createElement('span'); copyIcon.className = 'codicon codicon-copy';
        copyIcon.setAttribute('aria-hidden', 'true'); copy.append(copyIcon);
        copy.onclick = () => void copyChatText(text).then(() => {
            copyIcon.className = 'codicon codicon-check'; copy.title = 'Copied';
            setTimeout(() => { copyIcon.className = 'codicon codicon-copy'; copy.title = 'Copy Response'; }, 2000);
        }, () => { copy.title = 'Copy failed'; });
        const infoButton = document.createElement('button'); infoButton.type = 'button';
        infoButton.className = 'dope-chat-response-info-button';
        infoButton.setAttribute('aria-label', 'Show response info'); infoButton.setAttribute('aria-expanded', 'false');
        infoButton.setAttribute('aria-controls', info.id);
        infoButton.title = 'Show response info';
        const infoIcon = document.createElement('span'); infoIcon.className = 'codicon codicon-info';
        infoIcon.setAttribute('aria-hidden', 'true'); infoButton.append(infoIcon);
        infoButton.onclick = () => {
            info.hidden = !info.hidden;
            infoButton.setAttribute('aria-expanded', String(!info.hidden));
            infoButton.setAttribute('aria-label', info.hidden ? 'Show response info' : 'Hide response info');
            infoButton.title = info.hidden ? 'Show response info' : 'Hide response info';
        };
        actions.append(copy, infoButton); footer.append(actions);
        const timestamp = time(at);
        if (timestamp) footer.append(timestamp);
        article.append(info, footer); root.append(article);
    };
    const segments = session?.segments ?? [];
    const initialSegment = segments[0];
    const initialRun = selectedRun ?? runs.find(run => run.id === (initialSegment?.runId ?? entries[0]?.runId)) ??
        (runs.length === 1 ? runs[0] : undefined);
    const firstPrompt = initialPrompt ?? initialSegment?.prompt;
    if (firstPrompt?.trim()) userMessage(firstPrompt, 'Work request',
        initialSegment?.startedAt ?? initialRun?.createdAt);
    const tools = new Map<string, { history: WorkToolEntry[]; node: HTMLDetailsElement; summary: HTMLElement;
        call: HTMLElement; feedback: HTMLElement; output: HTMLElement }>();
    let reasoningGroup: { runId: string; body: HTMLElement; text: string; sequence: number;
        truncated: boolean } | undefined;
    const finishReasoning = (flush: boolean): void => {
        if (!reasoningGroup) return;
        const group = reasoningGroup;
        const shown = presentation ? presentation.reveal.show(`${group.runId}:reasoning:${group.sequence}`,
            group.text, presentation.mode, flush || group.truncated) : undefined;
        const rendered = renderUntrustedMessageMarkdown(markdown, shown?.text ?? group.text);
        if (shown?.changed) fadeInNewAnswerText(rendered,
            (renderUntrustedMessageMarkdown(markdown, shown.previous).textContent ?? '').trimEnd(), presentation!.fadeIn);
        group.body.append(rendered);
        if (shown?.pending) {
            const dot = document.createElement('span'); dot.className = 'dope-chat-reasoning-generating';
            dot.setAttribute('role', 'status'); dot.setAttribute('aria-label', 'Reasoning text buffered');
            group.body.append(dot);
        }
        if (group.truncated) note('Saved text was truncated.', group.body);
        reasoningGroup = undefined;
    };
    let previousRunId = initialSegment?.runId ?? entries[0]?.runId ?? initialRun?.id;
    const activities = new Map<string, HTMLElement>();
    const contexts = new Map<string, { id: string; stepIndex?: number; number: number }>();
    const answeredRuns = new Set<string>();
    const finishedRuns = new Set<string>();
    const activityFor = (runId: string): HTMLElement => {
        const existing = activities.get(runId);
        if (existing) return existing;
        const run = runs.find(value => value.id === runId);
        const turn = run ? workTurnDisplay(run, entries, session) : undefined;
        const endedAt = turn?.answeredAt ?? run?.endedAt;
        const disclosure = document.createElement('details');
        disclosure.className = 'dope-chat-stream-activity dope-work-run-activity';
        disclosure.open = true;
        const summary = document.createElement('summary');
        const label = document.createElement('span');
        label.textContent = `${run?.status === 'failed' ? 'Error' :
            run?.status === 'completed' ? 'Finished' : run?.status === 'interrupted' ? 'Error' :
                run?.status === 'cancelled' ? 'Canceled' : turn?.answeredAt ? 'Finished' :
                    run?.status === 'running' ? 'Working...' :
                    run?.status ?? 'Saved activity'} `;
        summary.append(label);
        if (turn?.startedAt) {
            const clock = document.createElement('span');
            clock.className = 'dope-elapsed-time';
            clock.dataset.startedAt = turn.startedAt;
            clock.dataset.compact = 'true';
            if (run?.status === 'running' && !endedAt) clock.dataset.running = 'true';
            clock.textContent = formatRunElapsedCompact(turn.startedAt,
                endedAt ? Date.parse(endedAt) : Date.now()) ?? '0s';
            summary.append(clock);
        }
        const body = document.createElement('div'); body.className = 'dope-work-run-activity-body';
        disclosure.append(summary, body); root.append(disclosure);
        activities.set(runId, body);
        return body;
    };
    const finishRun = (runId?: string): void => {
        if (!runId || finishedRuns.has(runId)) return;
        finishedRuns.add(runId);
        const run = runs.find(value => value.id === runId);
        if (!answeredRuns.has(runId)) activityFor(runId);
        if (run && run.status !== 'running' && (!answeredRuns.has(runId) ||
            ['cancelled', 'interrupted'].includes(run.status))) {
            const fallback = run.status === 'failed' ? `Agent run failed${run.outcome?.summary ? `: ${run.outcome.summary}` : '.'}` :
                run.status === 'completed' ? run.outcome?.summary ?? 'Work finished.' :
                    run.status === 'cancelled' ? 'Work canceled.' : run.status === 'interrupted' ?
                        'Work interrupted.' : run.status === 'blocked' ? 'Work blocked.' : `Work ended: ${run.status}.`;
            answerMessage(fallback, run.endedAt, run, false, true);
        }
    };
    const timeline = workConversationTimeline(entries, session, events.filter(event =>
        event.summary === 'Pi plan_submit failed' ||
        /^Guided Research & Planning final answer lacked plan_submit; retry [1-3]\/3$/u.test(event.summary)), steering);
    presentation?.reveal.beginSnapshot();
    for (const item of timeline) {
        if ('event' in item) {
            finishReasoning(true);
            note(item.event.summary, activityFor(item.event.runId));
            continue;
        }
        if ('steering' in item) {
            finishReasoning(true);
            userMessage(item.steering.request.text, 'Your steering request', item.steering.requestedAt,
                `Steering · ${item.steering.acknowledgement.status}`);
            continue;
        }
        if ('message' in item) {
            finishReasoning(true);
            const delivery = item.message.status === 'delivered' ? 'Delivered' :
                item.message.status === 'abandoned' ? 'Not delivered · recovery required' :
                item.message.status === 'delivering' ? session?.status === 'recovery-required' ?
                    'Delivery unconfirmed · recovery required' : 'Delivering · acknowledgment pending' : 'Queued';
            userMessage(item.message.text, 'Your Work message', item.message.queuedAt, delivery);
            continue;
        }
        const entry = item.entry;
        if (session && entry.runId !== previousRunId) {
            finishReasoning(true);
            const previousIndex = segments.findIndex(value => value.runId === previousRunId);
            const nextIndex = segments.findIndex(value => value.runId === entry.runId);
            if (nextIndex > previousIndex) {
                for (const segment of segments.slice(previousIndex + 1, nextIndex + 1)) {
                    finishRun(previousRunId);
                    if (segment.prompt) userMessage(segment.prompt, 'New Work request', segment.startedAt);
                    previousRunId = segment.runId;
                }
            } else {
                finishRun(previousRunId);
                previousRunId = entry.runId;
            }
        }
        if (entry.kind === 'reasoning') {
            if (!reasoningGroup || reasoningGroup.runId !== entry.runId) {
                const article = document.createElement('div');
                article.className = 'dope-work-reasoning';
                const body = document.createElement('div'); body.className = 'dope-chat-message-content dope-work-reasoning-body';
                article.append(body); activityFor(entry.runId).append(article);
                reasoningGroup = { runId: entry.runId, body, text: '', sequence: entry.sequence,
                    truncated: false };
            }
            reasoningGroup.text += entry.text;
            reasoningGroup.truncated ||= entry.truncated;
        } else if (entry.kind === 'message') {
            finishReasoning(true);
            activityFor(entry.runId);
            answeredRuns.add(entry.runId);
            answerMessage(entry.text, entry.at, runs.find(run => run.id === entry.runId), entry.truncated,
                false, entry.sequence);
            activities.delete(entry.runId);
        } else if (entry.kind === 'work') {
            finishReasoning(true);
            const toolKey = `${entry.runId}\u0000${entry.toolId}`;
            let tool = tools.get(toolKey);
            if (!tool) {
                const node = document.createElement('details');
                node.className = 'dope-work-tool dope-work-command';
                const summary = document.createElement('summary');
                const call = document.createElement('code'); call.className = 'dope-work-tool-call';
                const feedback = document.createElement('p'); feedback.className = 'dope-work-tool-feedback';
                const output = document.createElement('pre'); output.className = 'dope-work-tool-output';
                node.append(summary, call, feedback, output); activityFor(entry.runId).append(node);
                tool = { history: [], node, summary, call, feedback, output };
                tools.set(toolKey, tool);
            }
            tool.history.push(entry);
            tool.node.dataset.status = entry.phase;
            const label = workToolLabel(entry, tool.history);
            tool.summary.textContent = `⚙ ${label}`;
            tool.summary.setAttribute('aria-label', `Tool ${label}`);
            tool.call.textContent = workToolCall(tool.history);
            tool.feedback.textContent = workToolFeedback(entry) ?? '';
            tool.feedback.hidden = !tool.feedback.textContent;
            tool.output.textContent = workToolOutput(tool.history) ?? '';
            tool.output.hidden = !tool.output.textContent;
        } else if (entry.kind === 'command') {
            finishReasoning(true);
            const command = document.createElement('div');
            command.className = `dope-work-command dope-work-command-${entry.status}`;
            const label = document.createElement('div'); label.className = 'dope-work-command-label';
            label.textContent = workCommandLabel(entry);
            command.append(label);
            const pre = document.createElement('pre');
            pre.textContent = entry.command;
            command.append(pre);
            for (const output of workCommandOutput(entry)) {
                const block = document.createElement('pre'); block.textContent = output; command.append(block);
            }
            activityFor(entry.runId).append(command);
        } else if (entry.kind === 'context') {
            const prior = contexts.get(entry.runId);
            if (prior?.id !== entry.observation.contextId || prior.stepIndex !== entry.observation.stepIndex) {
                finishReasoning(true);
                const number = (prior?.number ?? 0) + 1;
                contexts.set(entry.runId, { id: entry.observation.contextId,
                    stepIndex: entry.observation.stepIndex, number });
                note(`${entry.observation.stepIndex === undefined ? '' : `Step ${entry.observation.stepIndex + 1} · `}Context ${number}`,
                    activityFor(entry.runId));
            }
        } else if (entry.kind === 'marker' && (entry.code === 'transcript-incomplete' ||
            entry.code === 'observation-omitted' || entry.code === 'context-omitted')) {
            finishReasoning(true);
            note(entry.code === 'transcript-incomplete' ? 'Transcript incomplete: recording limit or interrupted write.' :
                entry.code === 'context-omitted' ? 'Some context evidence was omitted from the saved transcript.' :
                    'Some activity was omitted from the saved transcript.', activityFor(entry.runId));
        } else if (entry.kind === 'marker' && entry.code === 'run-ended') {
            finishReasoning(true);
        }
    }
    finishReasoning(selectedRun?.status !== 'running');
    presentation?.reveal.finishSnapshot();
    finishRun(previousRunId);
    const activeResearch = session?.segments?.find(segment => segment.runId === selectedRun?.id)?.guided;
    if (selectedRun?.status === 'running' && activeResearch?.phase === 'research-planning' &&
        activeResearch.status === 'active') note('Generating plan…', activityFor(selectedRun.id));
    if (session) {
        const lastIndex = segments.findIndex(value => value.runId === previousRunId);
        for (const segment of segments.slice(lastIndex + 1)) {
            if (segment.prompt) userMessage(segment.prompt, 'New Work request', segment.startedAt);
            finishRun(segment.runId);
        }
    }
    if (!timeline.length && (session || runs.length || selectedRun))
        note(session ? 'No transcript entries have been recorded yet.' :
            'Transcript not recorded for this historical run.');
    return root;
}
