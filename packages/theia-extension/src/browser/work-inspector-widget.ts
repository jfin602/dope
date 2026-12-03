import { AbstractViewContribution, ApplicationShell, type FrontendApplicationContribution, WidgetManager } from '@theia/core/lib/browser';
import { BaseWidget, codicon } from '@theia/core/lib/browser/widgets/widget';
import { injectable, inject } from '@theia/core/shared/inversify';
import type { AgentRuntimeService } from '@dope/contracts/lib/agent-runtime-service';
import type { AgentRun, AgentRunEvent, AgentTranscriptEntry, WorkSession } from '@dope/agent-core';
import type { WorkContextObservation } from '@dope/agent-core/lib/transcript';
import type { WorkStepDraft, WorkStepDraftStep } from '@dope/agent-core/lib/work-step-draft';
import { ChatPanelWidget } from './chat-panel-widget';
import { CHAT_PANEL_ID, chatLauncherIds, workLauncherIds } from './chat-panel-presentation';
import { chooseWorkInspectorBinding, type WorkInspectorBinding } from './work-inspector-binding';

export const WORK_INSPECTOR_ID = 'dope-work-inspector';
type Binding = ({ kind: 'run' } & WorkInspectorBinding) | { kind: 'draft'; workspace: string;
    handle: string; panelId: string; draftId?: string; revision: number;
    strategy: 'off' | 'standard' | 'sequential' | 'isolated-steps' };
type Request = { at: string; observation: WorkContextObservation;
    measurement: 'pending' | 'provider-reported' | 'unavailable'; inputTokens?: number; outputTokens?: number };

function workPanels(widgets: WidgetManager): ChatPanelWidget[] {
    return [...new Set([...widgets.getWidgets(CHAT_PANEL_ID),
        ...(['left', 'right'] as const).flatMap(side => [widgets.tryGetWidget(chatLauncherIds[side]),
            widgets.tryGetWidget(workLauncherIds[side])])].filter(Boolean))]
        .filter((item): item is ChatPanelWidget => item instanceof ChatPanelWidget);
}

function selectedBinding(widgets: WidgetManager, shell: ApplicationShell, previous?: Binding): Binding | undefined {
    const panels = workPanels(widgets);
    const preparing = panels.filter(panel => panel.isPreparingWork && !!panel.panel.workspace &&
        !!panel.directController?.handle);
    const activePreparation = preparing.find(panel => shell.activeWidget === panel);
    if (activePreparation || preparing.length === 1 && !panels.some(panel => shell.activeWidget === panel &&
        panel.panel.work)) {
        const panel = activePreparation ?? preparing[0], controller = panel.directController!;
        const stepped = ['sequential', 'isolated-steps'].includes(controller.executionStrategy);
        return { kind: 'draft', workspace: panel.panel.workspace!, handle: controller.handle!,
            panelId: panel.id, draftId: stepped ? controller.stepDraft?.id : undefined,
            revision: controller.draftRevision, strategy: controller.executionStrategy };
    }
    const selected = panels.filter(panel => panel.panel.mode === 'work' && !!panel.panel.workspace &&
        !!panel.workController?.handle && !!panel.workController.selectedRun &&
        (panel.panel.work?.kind === 'run' && panel.panel.work.id === panel.workController.selectedRun.id ||
            panel.panel.work?.kind === 'task' && panel.panel.work.id === panel.workController.selectedRun.taskId));
    const run = chooseWorkInspectorBinding(selected.map(panel => ({ workspace: panel.panel.workspace!,
        handle: panel.workController!.handle!, runId: panel.workController!.selectedRun!.id,
        active: shell.activeWidget === panel })), previous?.kind === 'run' ? previous : undefined);
    return run && { kind: 'run', ...run };
}

const el = (tag: string, className: string, text?: string): HTMLElement => {
    const node = document.createElement(tag); node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
};
const text = (value: number | undefined, suffix = ''): string => value === undefined ? 'unavailable' :
    `${value.toLocaleString()}${suffix}`;

export class WorkInspectorWidget extends BaseWidget {
    private readonly content = el('div', 'dope-work-inspector-content');
    private binding?: Binding;
    private run?: AgentRun;
    private session?: WorkSession;
    private draft?: WorkStepDraft;
    private runDraft?: WorkStepDraft;
    private draftSteps: WorkStepDraftStep[] = [];
    private draftStale = false;
    private entries: AgentTranscriptEntry[] = [];
    private events: AgentRunEvent[] = [];
    private transcriptCursor = 0;
    private eventCursor = 0;
    private selectedIndex?: number;
    private timer?: ReturnType<typeof setInterval>;
    private busy = false;
    private dirty = true;
    private error = '';
    private omitted = false;
    private capped = false;
    private generation = 0;

    constructor(private readonly runtime: AgentRuntimeService, private readonly widgets: WidgetManager,
        private readonly shell: ApplicationShell) {
        super();
        this.id = WORK_INSPECTOR_ID;
        this.title.label = this.title.caption = 'Work Inspector';
        this.title.iconClass = codicon('graph');
        this.title.closable = true;
        this.node.tabIndex = 0;
        this.addClass('dope-work-inspector');
        this.node.append(this.content);
        this.render();
    }
    protected override onAfterAttach(msg: unknown): void {
        super.onAfterAttach(msg as never);
        this.timer = setInterval(() => void this.refresh(), 1200);
        void this.refresh();
    }
    protected override onBeforeDetach(msg: unknown): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = undefined;
        super.onBeforeDetach(msg as never);
    }
    protected override onActivateRequest(msg: unknown): void {
        super.onActivateRequest(msg as never);
        this.content.querySelector<HTMLElement>('[aria-current="true"]')?.focus({ preventScroll: true });
        if (!this.content.querySelector('[aria-current="true"]')) this.node.focus({ preventScroll: true });
    }
    scheduleRefresh(): void { this.dirty = true; void this.refresh(); }
    async refresh(): Promise<void> {
        const next = selectedBinding(this.widgets, this.shell, this.binding);
        if (JSON.stringify(next) !== JSON.stringify(this.binding)) {
            this.binding = next;
            this.generation++;
            this.run = undefined; this.session = undefined; this.draft = undefined; this.runDraft = undefined;
            this.draftSteps = []; this.draftStale = false; this.entries = []; this.events = [];
            this.transcriptCursor = 0; this.eventCursor = 0; this.selectedIndex = undefined;
            this.error = ''; this.omitted = false; this.capped = false; this.dirty = true; this.render();
        }
        if (next?.kind === 'draft') this.dirty = true;
        if (!next || this.busy || !this.dirty) return;
        this.busy = true; this.dirty = false;
        const generation = this.generation;
        try {
            if (next.kind === 'draft') {
                const panel = workPanels(this.widgets).find(item => item.id === next.panelId);
                const controller = panel?.directController;
                if (!panel?.isPreparingWork || panel.panel.workspace !== next.workspace ||
                    controller?.handle !== next.handle || controller.draftRevision !== next.revision ||
                    controller.stepDraft?.id !== next.draftId) return;
                const [draft, source] = await Promise.all([next.draftId ?
                    this.runtime.readWorkStepDraft(next.handle, next.draftId) : Promise.resolve(undefined),
                    next.draftId ? this.runtime.previewWorktree(next.handle) : Promise.resolve(undefined)]);
                if (generation !== this.generation || controller.draftRevision !== next.revision ||
                    panel.panel.workspace !== next.workspace || controller.handle !== next.handle) return;
                this.draft = draft; this.draftSteps = controller.draftSteps.map(step => ({ ...step }));
                this.draftStale = !!draft && (source?.fingerprint !== draft.sourceFingerprint ||
                    source?.sourceKind !== draft.sourceKind || !controller.draftCurrent);
                this.error = '';
                return;
            }
            const [run, session] = await Promise.all([this.runtime.readRun(next.handle, next.runId),
                this.runtime.readWorkSessionForRun(next.handle, next.runId)]);
            if (generation !== this.generation || !run || !session ||
                !session.segments.some(segment => segment.runId === run.id)) {
                if (generation === this.generation) this.error = 'Saved Work session evidence is unavailable.';
                return;
            }
            this.run = run; this.session = session;
            const task = await this.runtime.readTask(next.handle, run.taskId);
            if (generation !== this.generation) return;
            this.runDraft = task?.stepDraftId ? await this.runtime.readWorkStepDraft(next.handle, task.stepDraftId) : undefined;
            if (generation !== this.generation) return;
            for (let page = 0; page < 20; page++) {
                const result = await this.runtime.readTranscript(next.handle, next.runId, this.transcriptCursor, 100);
                if (generation !== this.generation) return;
                this.entries.push(...result.entries);
                this.transcriptCursor = result.nextSequence;
                this.omitted ||= result.incomplete;
                if (!result.hasMore) break;
                if (page === 19) this.omitted = true;
            }
            for (let page = 0; page < 100; page++) {
                const result = await this.runtime.readEvents(next.handle, next.runId, this.eventCursor, 100);
                if (generation !== this.generation) return;
                this.events.push(...result.events);
                this.eventCursor = result.nextSequence;
                if (!result.hasMore) break;
                if (page === 99) this.omitted = true;
            }
            this.omitted ||= this.entries.some(entry => entry.kind === 'marker' &&
                entry.code === 'transcript-incomplete');
            this.capped ||= this.entries.some(entry => entry.kind === 'marker' && entry.code === 'context-omitted');
            this.error = '';
        } catch { if (generation === this.generation) this.error = 'Work Inspector evidence is unavailable.'; }
        finally { this.busy = false; if (generation === this.generation) this.render();
            if (this.dirty) void this.refresh(); }
    }
    private requests(): Request[] {
        const requests = new Map<number, Request>();
        for (const entry of this.entries) {
            if (entry.kind === 'context') requests.set(entry.observation.requestIndex,
                { at: entry.at, observation: entry.observation, measurement: 'pending' });
            if (entry.kind === 'context-usage') {
                const prior = requests.get(entry.requestIndex);
                if (prior) requests.set(entry.requestIndex, { ...prior, measurement: entry.measurement,
                    inputTokens: entry.inputTokens, outputTokens: entry.outputTokens });
            }
        }
        return [...requests.values()].sort((a, b) => a.observation.requestIndex - b.observation.requestIndex);
    }
    private render(): void {
        this.content.replaceChildren();
        if (!this.binding) { this.content.append(el('p', 'dope-work-inspector-empty',
            'Select a Work run to inspect its context.')); return; }
        if (this.error) { this.content.append(el('p', 'dope-work-inspector-empty', this.error)); return; }
        if (this.binding.kind === 'draft') {
            const draft = this.draft;
            this.content.append(el('h2', '', 'Work Step preparation'));
            if (this.binding.strategy === 'off' || this.binding.strategy === 'standard') {
                this.content.append(el('p', 'dope-work-inspector-empty',
                    `${this.binding.strategy === 'off' ? 'Off' : 'A'} · no drafted Work Steps required. No Work run has started.`));
                return;
            }
            if (!draft) { this.content.append(el('p', 'dope-work-inspector-empty',
                'Unavailable · Draft Work Steps in Prepare Work. No Work run has started.')); return; }
            const state = this.draftStale ? 'Stale' : draft.status === 'accepted' ? 'Accepted' :
                draft.status === 'draft' ? 'Draft' : draft.status === 'rejected' ? 'Rejected' : 'Unavailable';
            this.content.append(el('p', '', `${state} · revision ${draft.revision} · ${draft.modelId} · ` +
                `preparation ${draft.durationMs} ms · input ${text(draft.usage.inputTokens, ' tokens')} · ` +
                `output ${text(draft.usage.outputTokens, ' tokens')} (${draft.usage.measurement})`));
            if (draft.error) this.content.append(el('p', '', draft.error));
            this.content.append(el('p', '', 'Preparation only · no Work request or execution telemetry. Edit and review in Prepare Work.'));
            const list = el('ol', 'dope-work-inspector-steps');
            for (const [index, step] of this.draftSteps.entries()) {
                const item = el('li', '', `${index + 1}. ${step.title}`);
                item.append(el('pre', 'dope-work-inspector-card', [
                    `Task: ${step.task}`, `Context: ${step.context}`, `Rules: ${step.rules}`,
                    `Completion: ${step.completion}`, `Provenance: ${step.provenance.join(', ')}`].join('\n')));
                list.append(item);
            }
            this.content.append(list);
            return;
        }
        const run = this.run, session = this.session;
        if (!run || !session) { this.content.append(el('p', 'dope-work-inspector-empty', 'Loading Work context…')); return; }
        const requests = this.requests();
        const selected = this.selectedIndex === undefined ? requests.at(-1) :
            requests.find(request => request.observation.requestIndex === this.selectedIndex);
        const head = el('header', 'dope-work-inspector-head');
        head.append(el('h2', '', 'Context composition'), el('p', '',
            `Run ${run.id} · ${run.executionStrategy ?? 'standard'} · ${run.status}`));
        this.content.append(head);
        if (this.runDraft) this.content.append(el('p', '',
            `Work Step preparation · ${this.runDraft.modelId} · ${this.runDraft.durationMs} ms · ` +
            `input ${text(this.runDraft.usage.inputTokens, ' tokens')} · ` +
            `output ${text(this.runDraft.usage.outputTokens, ' tokens')} (${this.runDraft.usage.measurement}); ` +
            'separate from provider requests below.'));
        const layout = el('div', 'dope-work-inspector-layout');
        const sequence = el('section', 'dope-work-inspector-sequence');
        sequence.setAttribute('aria-label', 'Reviewed Work sequence and current card');
        sequence.append(el('h3', '', 'Work sequence'));
        const progress = session.segments.find(segment => segment.runId === run.id)?.stepProgress;
        if (!progress) sequence.append(el('p', '', run.executionStrategy === 'off' ?
            'Off · no injected card or artificial steps.' : 'No reviewed step sequence.'));
        else {
            const list = el('ol', 'dope-work-inspector-steps');
            for (const [index, step] of progress.steps.entries()) {
                const state = step.reportedAt ? 'model reported done' : index === progress.activeIndex ?
                    'active' : 'pending';
                const item = el('li', '', `${index + 1}. ${step.title} · ${state}`);
                item.append(el('pre', 'dope-work-inspector-card', step.text));
                list.append(item);
            }
            sequence.append(list);
        }
        sequence.append(el('h3', '', 'Injected card in selected request'));
        if (selected?.observation.cardText) {
            sequence.append(el('p', '', `SHA-256 ${selected.observation.cardHash} · ${text(selected.observation.cardBytes, ' bytes')} · component tokens unavailable`));
            const card = el('pre', 'dope-work-inspector-card', selected.observation.cardText);
            card.setAttribute('aria-label', 'Redacted card captured from the provider request');
            sequence.append(card);
            if (selected.observation.cardTruncated) sequence.append(el('p', '', 'Card detail truncated at 32 KiB.'));
            if (selected.observation.sources?.length) sequence.append(el('p', '',
                `Applicable sources: ${selected.observation.sources.join(' · ')}`));
        } else sequence.append(el('p', '', selected ? 'No card in this provider request.' :
            'No provider request observed for this run.'));
        sequence.append(el('h3', '', 'Carried knowledge'));
        sequence.append(el('p', '', selected?.observation.knowledgeText ?? 'No carried knowledge observed in this request.'));
        if (selected?.observation.knowledgeText) sequence.append(el('p', '',
            'Workspace fingerprint and delta are verified receipts; prior step completion is model reported.'));
        layout.append(sequence);
        const composition = el('section', 'dope-work-inspector-composition');
        composition.setAttribute('aria-label', 'Provider request composition');
        composition.append(el('h3', '', 'Provider requests'));
        const known = requests.filter(request => request.measurement === 'provider-reported' &&
            request.inputTokens !== undefined);
        const latest = requests.at(-1);
        const peak = known.length ? Math.max(...known.map(request => request.inputTokens!)) : undefined;
        const cumulative = known.length ? known.reduce((sum, request) => sum + request.inputTokens!, 0) : undefined;
        composition.append(el('p', 'dope-work-inspector-totals',
            `Current input ${text(this.capped ? undefined : latest?.inputTokens, ' tokens')} · peak known ${text(peak, ' tokens')} · cumulative known ${text(cumulative, ' tokens')}${known.length < requests.length ? ` · ${requests.length - known.length} pending/unavailable` : ''}`));
        if (latest) composition.append(el('p', '',
            `Configured context window ${text(latest.observation.contextWindow, ' tokens')} · current utilization ${this.capped || latest.inputTokens === undefined ?
                'unavailable' : `${Math.round(100 * latest.inputTokens / latest.observation.contextWindow)}%`} · effective window unavailable`));
        const live = document.createElement('button'); live.type = 'button'; live.textContent = 'Return to live';
        live.disabled = this.selectedIndex === undefined;
        live.onclick = () => { this.selectedIndex = undefined; this.render(); };
        composition.append(live);
        const graph = el('div', 'dope-work-inspector-graph');
        graph.setAttribute('role', 'list');
        const markers = this.events.filter(event => /^(?:Step \d+\/\d+ reported done|Pi context |Context compacted|Context compaction failed)/u.test(event.summary));
        let markerIndex = 0;
        for (const request of requests) {
            while (markerIndex < markers.length && markers[markerIndex].at <= request.at) {
                graph.append(el('div', 'dope-work-inspector-marker', markers[markerIndex].summary));
                markerIndex++;
            }
            const o = request.observation;
            const button = document.createElement('button'); button.type = 'button';
            button.className = 'dope-work-inspector-request';
            button.setAttribute('role', 'listitem');
            button.setAttribute('aria-current', selected === request ? 'true' : 'false');
            button.dataset.requestIndex = String(o.requestIndex);
            button.setAttribute('aria-label', `Request ${o.requestIndex}, input ${text(request.inputTokens, ' tokens')}, ${request.measurement}`);
            button.onclick = () => { this.selectedIndex = o.requestIndex; this.render();
                this.content.querySelector<HTMLElement>(`[data-request-index="${o.requestIndex}"]`)?.focus(); };
            button.append(el('span', '', `#${o.requestIndex} · context ${o.contextId.slice(0, 8)} · ${request.measurement}`));
            const bar = el('span', 'dope-work-inspector-bar');
            for (const [category, value] of Object.entries(o.counts)) if (value) {
                const part = el('span', `dope-work-inspector-${category}`);
                part.style.width = `${100 * value / o.requestBytes}%`;
                part.title = `${category}: ${value.toLocaleString()} bytes`;
                bar.append(part);
            }
            button.append(bar);
            graph.append(button);
        }
        while (markerIndex < markers.length) {
            graph.append(el('div', 'dope-work-inspector-marker', markers[markerIndex].summary));
            markerIndex++;
        }
        if (!requests.length) graph.append(el('p', '', 'Request detail unavailable or not yet captured.'));
        composition.append(graph);
        if (selected) {
            const o = selected.observation;
            composition.append(el('h3', '', `Request ${o.requestIndex}`),
                el('p', '', `Actual outgoing request ${text(o.requestBytes, ' bytes')} · observation overhead ${text(o.overheadMs, ' ms')} · input tokens ${text(selected.inputTokens)} (${selected.measurement})`));
            const detail = el('dl', 'dope-work-inspector-categories');
            const source = { instructions: 'provider system messages and initial Dope prompt',
                tools: 'provider tool definitions', history: 'ordinary messages and tool results',
                knowledge: 'bounded carried context', card: 'request-local injected card',
                other: 'request JSON framing and unattributed fields' };
            for (const [category, value] of Object.entries(o.counts)) {
                detail.append(el('dt', '', `${category} · ${source[category as keyof typeof source]}`),
                    el('dd', '', category === 'card' && value === 0 ? '0 bytes · 0 tokens (absent)' :
                        `${text(value, ' bytes')} · component tokens unavailable`));
            }
            composition.append(detail);
        }
        if (this.omitted || this.capped) composition.append(el('p', '', this.capped ?
            'Provider request detail was omitted or the 64-request observation limit was reached; current totals are unavailable.' :
            'Some request detail was omitted by retention or transcript limits.'));
        layout.append(composition); this.content.append(layout);
        const log = el('details', 'dope-work-inspector-events');
        log.append(el('summary', '', 'Orchestration events'));
        const list = el('ol', '');
        const logRows = [
            ...this.events.map(event => ({ at: event.at, message: event.summary })),
            ...this.entries.filter((entry): entry is Extract<AgentTranscriptEntry, { kind: 'message' }> =>
                entry.kind === 'message' && entry.text.trim() === 'STEP_BLOCKED')
                .map(entry => ({ at: entry.at, message: 'Model reported STEP_BLOCKED' }))
        ].sort((a, b) => a.at.localeCompare(b.at));
        for (const event of logRows.slice(-80)) list.append(el('li', '', `${event.at} · ${event.message}`));
        if (!list.childElementCount) list.append(el('li', '', 'No observed transition, reset or compaction events.'));
        log.append(list); this.content.append(log);
    }
}

@injectable()
export class WorkInspectorContribution extends AbstractViewContribution<WorkInspectorWidget> implements FrontendApplicationContribution {
    constructor() { super({ widgetId: WORK_INSPECTOR_ID, widgetName: 'Work Inspector',
        defaultWidgetOptions: { area: 'bottom', rank: 250 }, toggleCommandId: 'dope.workInspector.open' }); }
    async initializeLayout(): Promise<void> { await this.openView({ activate: false, reveal: true }); }
}
