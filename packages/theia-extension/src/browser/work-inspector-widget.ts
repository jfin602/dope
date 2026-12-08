import { AbstractViewContribution, ApplicationShell, type FrontendApplicationContribution, WidgetManager } from '@theia/core/lib/browser';
import { BaseWidget, codicon } from '@theia/core/lib/browser/widgets/widget';
import { injectable, inject } from '@theia/core/shared/inversify';
import type { AgentRuntimeService } from '@dope/contracts/lib/agent-runtime-service';
import type { AgentRun, AgentRunEvent, AgentTranscriptEntry, WorkSession } from '@dope/agent-core';
import type { WorkContextObservation } from '@dope/agent-core/lib/transcript';
import type { PhaseArchiveRecord } from '@dope/agent-core/lib/transcript';
import { ChatPanelWidget } from './chat-panel-widget';
import { CHAT_PANEL_ID, chatLauncherIds, workLauncherIds } from './chat-panel-presentation';
import { archiveBelongsToSegment, chooseWorkInspectorBinding, projectInspectorArchive, type WorkInspectorBinding } from './work-inspector-binding';
import { updateInspector } from './work-inspector-update';

export const WORK_INSPECTOR_ID = 'dope-work-inspector';
type Binding = ({ kind: 'run' } & WorkInspectorBinding) | { kind: 'draft'; workspace: string;
    handle: string; panelId: string; strategy: 'standard' | 'guided' | 'reasoning-autocomplete' };
type Request = { at: string; observation: WorkContextObservation;
    measurement: 'pending' | 'provider-reported' | 'unavailable'; inputTokens?: number; outputTokens?: number };
type Archive = PhaseArchiveRecord & { freshness: 'current' | 'stale' | 'unknown' };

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
        return { kind: 'draft', workspace: panel.panel.workspace!, handle: controller.handle!,
            panelId: panel.id, strategy: controller.executionStrategy };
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
const keyed = (node: HTMLElement, id: string): HTMLElement => { node.dataset.inspectorKey = id; return node; };
const text = (value: number | undefined, suffix = ''): string => value === undefined ? 'unavailable' :
    `${value.toLocaleString()}${suffix}`;
const categoryLabels: Record<string, string> = {
    systemInstructions: 'System Instructions', projectInstructions: 'Project Instructions',
    originalTask: 'Original Task', userMessages: 'User Messages', toolDefinitions: 'Tool Definitions',
    assistantResponses: 'Assistant Responses', reasoning: 'Reasoning', toolCalls: 'Tool Calls',
    toolResults: 'Tool Results', workCard: 'Work Step / Card', carriedKnowledge: 'Carried Knowledge',
    oldContext: 'OLD CONTEXT — previous attempt for this step',
    recalledContext: 'Recalled Context', compactionSummary: 'Compaction Summary',
    requestMetadata: 'Request Metadata', unclassified: 'Unclassified'
};
export function contextCapacity(inputTokens: number | undefined, limit: number | undefined):
    { percent: number; remaining: number; width: number; exceeded: boolean } | undefined {
    if (inputTokens === undefined || limit === undefined || limit <= 0) return undefined;
    const percent = 100 * inputTokens / limit;
    return { percent, remaining: Math.max(0, limit - inputTokens), width: Math.min(100, percent),
        exceeded: inputTokens > limit };
}
export function estimateTokenComposition(counts: Record<string, number>, requestBytes: number,
    providerInputTokens?: number): { total: number; categories: Record<string, number>; method: 'provider-calibrated' | 'rough' } {
    const categories = { ...counts };
    const attributedBytes = Object.values(categories).reduce((sum, value) => sum + value, 0);
    if (requestBytes > attributedBytes) categories.unclassified = (categories.unclassified ?? 0) + requestBytes - attributedBytes;
    const totalBytes = Object.values(categories).reduce((sum, value) => sum + value, 0);
    const total = providerInputTokens ?? Math.round(totalBytes / 4);
    if (!totalBytes) return { total, categories: total ? { unclassified: total } : {},
        method: providerInputTokens === undefined ? 'rough' : 'provider-calibrated' };
    const shares = Object.entries(categories).map(([category, value]) => {
        const exact = value / totalBytes * total;
        return { category, tokens: Math.floor(exact), fraction: exact % 1 };
    });
    let remaining = total - shares.reduce((sum, share) => sum + share.tokens, 0);
    for (const share of [...shares].sort((a, b) => b.fraction - a.fraction).slice(0, remaining)) share.tokens++;
    return { total, categories: Object.fromEntries(shares.map(share => [share.category, share.tokens])),
        method: providerInputTokens === undefined ? 'rough' : 'provider-calibrated' };
}
export const commonByteWidth = (value: number, largestRequestBytes: number): number =>
    largestRequestBytes > 0 ? 100 * value / largestRequestBytes : 0;

export class WorkInspectorWidget extends BaseWidget {
    private readonly content = el('div', 'dope-work-inspector-content');
    private binding?: Binding;
    private run?: AgentRun;
    private session?: WorkSession;
    private entries: AgentTranscriptEntry[] = [];
    private events: AgentRunEvent[] = [];
    private archives: Archive[] = [];
    private readonly archiveCursors = new Map<string, number>();
    private transcriptCursor = 0;
    private eventCursor = 0;
    private selectedIndex?: number;
    private unit: 'tokens' | 'bytes' = 'tokens';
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
        this.timer = setInterval(() => this.scheduleRefresh(), 1200);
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
            this.content.replaceChildren();
            this.node.scrollTop = this.node.scrollLeft = 0;
            this.run = undefined; this.session = undefined; this.entries = []; this.events = []; this.archives = [];
            this.archiveCursors.clear();
            this.transcriptCursor = 0; this.eventCursor = 0; this.selectedIndex = undefined;
            this.error = ''; this.omitted = false; this.capped = false; this.dirty = true; this.render();
        }
        if (next?.kind === 'draft') this.dirty = true;
        if (!next || this.busy || !this.dirty) {
            if (next?.kind === 'run' && this.run?.status === 'running') this.render();
            return;
        }
        this.busy = true; this.dirty = false;
        const generation = this.generation;
        try {
            if (next.kind === 'draft') return;
            const [run, session] = await Promise.all([this.runtime.readRun(next.handle, next.runId),
                this.runtime.readWorkSessionForRun(next.handle, next.runId)]);
            if (generation !== this.generation || !run || !session ||
                !session.segments.some(segment => segment.runId === run.id)) {
                if (generation === this.generation) this.error = 'Saved Work session evidence is unavailable.';
                return;
            }
            this.run = run; this.session = session;
            const selectedSegment = session.segments.findIndex(segment => segment.runId === run.id);
            for (const segment of session.segments.slice(0, selectedSegment + 1)) {
                let cursor = this.archiveCursors.get(segment.runId) ?? 0;
                for (let page = 0; page < 11; page++) {
                    const result = await this.runtime.readPhaseArchive(next.handle, segment.runId, cursor);
                    if (generation !== this.generation) return;
                    const records = result.records.filter(record => archiveBelongsToSegment(record,
                        segment, run.projectId));
                    if (records.length !== result.records.length) { this.error = 'Archive owner mismatch.'; return; }
                    this.archives.push(...records);
                    cursor = result.nextSequence;
                    this.archiveCursors.set(segment.runId, cursor);
                    if (!result.hasMore) break;
                    if (page === 10) this.omitted = true;
                }
            }
            for (let page = 0; page < 20; page++) {
                const result = await this.runtime.readTranscript(next.handle, next.runId, this.transcriptCursor, 100);
                if (generation !== this.generation) return;
                this.entries.push(...result.entries.filter(entry => entry.runId === run.id));
                this.transcriptCursor = result.nextSequence;
                this.omitted ||= result.incomplete;
                if (!result.hasMore) break;
                if (page === 19) this.omitted = true;
            }
            for (let page = 0; page < 100; page++) {
                const result = await this.runtime.readEvents(next.handle, next.runId, this.eventCursor, 100);
                if (generation !== this.generation) return;
                this.events.push(...result.events.filter(event => event.runId === run.id));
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
            if (entry.runId !== this.run?.id) continue;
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
        const fresh = el('div', 'dope-work-inspector-content');
        const finish = () => updateInspector(this.content, fresh, this.node);
        if (!this.binding) { fresh.append(el('p', 'dope-work-inspector-empty',
            'Select a Work run to inspect its context.')); finish(); return; }
        if (this.error) fresh.append(el('p', 'dope-work-inspector-error', this.error));
        if (this.binding.kind === 'draft') {
            fresh.append(el('p', 'dope-work-inspector-empty',
                this.binding.strategy === 'guided' ? 'Guided Agent · ready for Research and Planning.' :
                    'Standard Agent · continuous context; no Work Card or steps.'));
            finish(); return;
        }
        const run = this.run, session = this.session;
        if (!run || !session) {
            if (!this.error) fresh.append(el('p', 'dope-work-inspector-empty', 'Loading Work context…'));
            finish(); return;
        }
        const requests = this.requests();
        const latestObservedIndex = Math.max(requests.at(-1)?.observation.requestIndex ?? 0,
            ...(run.contextUtilization ?? []).map(item => item.lastRequestIndex));
        const selected = this.selectedIndex === undefined ? requests.at(-1)?.observation.requestIndex === latestObservedIndex ?
            requests.at(-1) : undefined :
            requests.find(request => request.observation.requestIndex === this.selectedIndex);
        if (this.selectedIndex !== undefined && !selected) fresh.append(el('p', '',
            `Request ${this.selectedIndex} detail is unavailable or evicted; return to live for retained requests.`));
        const head = keyed(el('header', 'dope-work-inspector-head'), 'head');
        head.append(el('h2', '', 'Context composition'), el('p', '',
            `Run ${run.id} · ${run.executionStrategy ?? 'standard'} · ${run.status}`));
        fresh.append(head);
        const layout = keyed(el('div', 'dope-work-inspector-layout'), 'layout');
        const sequence = keyed(el('section', 'dope-work-inspector-sequence'), 'sequence');
        sequence.setAttribute('aria-label', 'Work sequence and current card');
        const information = keyed(el('div', 'dope-work-inspector-information'), 'information');
        const prompts = keyed(el('section', 'dope-work-inspector-prompts'), 'prompts');
        prompts.setAttribute('aria-label', 'Work prompts and instructions');
        prompts.append(el('h3', '', 'Work prompts and instructions'));
        information.append(el('h3', '', 'Work status'));
        const elapsed = run.startedAt ? Math.max(0, Date.parse(run.endedAt ?? new Date().toISOString()) -
            Date.parse(run.startedAt)) : undefined;
        information.append(el('p', '', `Run ${run.status} · elapsed ${elapsed === undefined ? 'unavailable' :
            `${Math.floor(elapsed / 60_000)}m ${Math.floor(elapsed / 1000) % 60}s`} · validation ${run.validationResults?.length ?
                `${run.validationResults.length} results recorded` : 'pending or unavailable'}`));
        if (run.executionStrategy === 'reasoning-autocomplete') {
            const model = run.toolSelection?.autocompleteModel;
            information.append(el('p', '', `Reasoning model: ${run.provenance?.connectionId ?? 'unavailable'}/${
                run.provenance?.modelId ?? 'unavailable'} · Autocomplete model: ${model ?
                `${model.connectionId}/${model.modelId}` : 'unavailable'} · suggestions are unverified candidates`));
            const calls = this.entries.filter((entry): entry is Extract<AgentTranscriptEntry, { kind: 'work' }> =>
                entry.kind === 'work' && entry.toolName === 'ask_quill_for_code');
            if (calls.length) {
                const list = el('ol', '');
                for (const call of calls.slice(-24)) {
                    const item = el('li', '', `${call.at} · ${call.phase}${call.code ? ` · ${call.code}` : ''}`);
                    if (call.detail) {
                        const detail = el('details', 'dope-work-inspector-archive');
                        detail.append(el('summary', '', 'Request or result detail'),
                            el('pre', 'dope-work-inspector-card', call.detail));
                        item.append(detail);
                    }
                    list.append(item);
                }
                information.append(el('h3', '', 'Ask Quill for code · unverified'), list);
            }
        }
        const summary = keyed(el('section', 'dope-work-inspector-summary'), 'summary');
        const progress = session.segments.find(segment => segment.runId === run.id)?.stepProgress;
        const guided = session.segments.find(segment => segment.runId === run.id)?.guided;
        if (guided) information.append(el('p', '', `Guided ${guided.phase === 'research-planning' ?
            'Research & Planning' : guided.phase} · ${guided.status} · context ${guided.contextIndex + 1}`));
        if (guided?.phase === 'research-planning' && guided.status === 'settled' &&
            this.archives.some(record => record.phase === 'research-planning' && record.kind === 'plan'))
            information.append(el('p', '', 'Plan sealed · Implementation context not started.'));
        if (guided) {
            const limit = session.segments.find(segment => segment.runId === run.id)?.researchPlanLimitMinutes ??
                run.researchPlanLimitMinutes ?? null;
            const entered = this.events.find(event => event.summary === 'Guided Research & Planning entered');
            const incomplete = this.archives.find(record => record.recordId === 'research-planning-incomplete');
            const elapsedMs = incomplete?.excerpt ? (() => {
                try { return (JSON.parse(incomplete.excerpt!) as { elapsedMs?: number }).elapsedMs; }
                catch { return undefined; }
            })() : entered ? Math.max(0, Date.parse(run.endedAt ?? new Date().toISOString()) - Date.parse(entered.at)) : undefined;
            const elapsedSeconds = elapsedMs === undefined ? undefined : Math.floor(elapsedMs / 1000);
            const format = (seconds: number) => `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
            information.append(el('p', '', `Research & Planning elapsed: ${elapsedSeconds === undefined ? 'unavailable' : format(elapsedSeconds)} · Time limit: ${limit === null ? 'No limit' : `${limit}m`}${limit !== null && elapsedSeconds !== undefined && guided.phase === 'research-planning' ?
                ` · Remaining: ${format(Math.max(0, limit * 60 - elapsedSeconds))}` : ''}`));
        }
        if (!progress) information.append(el('p', '', guided ?
            'Guided steps unavailable until the plan is sealed.' :
            'Standard Agent · no injected card or artificial steps.'));
        else {
            information.append(el('p', '', `Step ${Math.min(progress.activeIndex + 1, progress.steps.length)} of ${progress.steps.length} · validation ${run.validationResults?.length ? 'recorded' : 'pending or unavailable'}`));
            const list = keyed(el('ol', 'dope-work-inspector-steps'), 'steps');
            for (const [index, step] of progress.steps.entries()) {
                const state = step.reportedAt ? 'model reported done' : index === progress.activeIndex ?
                    'active' : 'pending';
                const item = keyed(el('li', ''), `step:${step.id}`);
                const detail = keyed(el('details', 'dope-work-inspector-archive'), `step-detail:${step.id}`);
                detail.append(el('summary', '', `${index + 1}. ${step.title} · ${state}`),
                    el('pre', 'dope-work-inspector-card', step.text));
                item.append(detail);
                list.append(item);
            }
            prompts.append(el('h3', '', 'Work steps'), list);
        }
        information.append(summary);
        const promptCard = keyed(el('details', 'dope-work-inspector-archive'),
            `request-card:${selected?.observation.requestIndex ?? 'none'}`);
        promptCard.append(el('summary', '', 'Injected Work Step or card in selected request'));
        if (selected?.observation.cardText) {
            const estimate = estimateTokenComposition(selected.observation.counts,
                selected.observation.requestBytes, selected.inputTokens);
            promptCard.append(el('p', '', `SHA-256 ${selected.observation.cardHash} · ${text(selected.observation.cardBytes, ' bytes')} · ~${text(estimate.categories.workCard, ' category tokens')} (${estimate.method === 'rough' ? 'rough' : 'provider-calibrated'})`));
            const card = el('pre', 'dope-work-inspector-card', selected.observation.cardText);
            card.setAttribute('aria-label', 'Redacted card captured from the provider request');
            promptCard.append(card);
            if (selected.observation.cardTruncated) promptCard.append(el('p', '', 'Card detail truncated at 32 KiB.'));
            if (selected.observation.sources?.length) promptCard.append(el('p', '',
                `Applicable sources: ${selected.observation.sources.join(' · ')}`));
        } else {
            const step = selected?.observation.details?.find(detail =>
                detail.category === 'workCard' && detail.text);
            if (step?.text) {
                promptCard.append(el('p', '', 'Current Work Step in provider request.'));
                const current = el('pre', 'dope-work-inspector-card', step.text);
                current.setAttribute('aria-label', 'Redacted Work Step captured from the provider request');
                promptCard.append(current);
            } else promptCard.append(el('p', '', selected ? 'No card in this provider request.' :
                latestObservedIndex > 64 ? 'Latest request detail is not retained after request 64.' :
                    'No provider request observed for this run.'));
        }
        prompts.append(promptCard);
        const knowledge = keyed(el('details', 'dope-work-inspector-archive'),
            `knowledge:${selected?.observation.requestIndex ?? 'none'}`);
        knowledge.append(el('summary', '', 'Carried knowledge'));
        knowledge.append(el('p', '', selected?.observation.knowledgeText ?? 'No carried knowledge observed in this request.'));
        if (selected?.observation.knowledgeText) knowledge.append(el('p', '',
            'Workspace fingerprint and delta are verified receipts; prior step completion is model reported.'));
        prompts.append(knowledge);
        prompts.append(el('h3', '', 'Applicable instructions'));
        const instructions = selected?.observation.details?.filter(detail =>
            ['systemInstructions', 'projectInstructions'].includes(detail.category));
        if (instructions?.length) for (const [index, instruction] of instructions.entries()) {
            const detail = keyed(el('details', 'dope-work-inspector-archive'), `instruction:${selected!.observation.requestIndex}:${index}`);
            detail.append(el('summary', '', `${categoryLabels[instruction.category]} · ${instruction.identity}`),
                el('pre', 'dope-work-inspector-card', instruction.text ?? 'Content protected or unavailable.'));
            prompts.append(detail);
        }
        if (guided) {
            const planId = guided.planId ?? this.archives.find(record =>
                record.phase === 'research-planning' && record.kind === 'plan')?.recordId;
            const projection = projectInspectorArchive(this.archives, planId, guided.phase);
            const plan = projection.plan;
            prompts.append(el('h3', '', 'Sealed plan'));
            prompts.append(el('p', '', plan ?
                `${plan.recordId} · ${plan.provenance} · source ${plan.sourceHash ?? plan.sourceRevision ?? 'unknown'} · freshness ${plan.freshness}` :
                guided.planId ? `Plan ${guided.planId} · record unavailable` : 'Plan not sealed.'));
            if (plan?.excerpt) {
                const detail = keyed(el('details', 'dope-work-inspector-archive'), `plan:${plan.recordId}`);
                detail.append(el('summary', '', 'Plan detail'), el('pre', 'dope-work-inspector-card', plan.excerpt));
                prompts.append(detail);
            }
            information.append(el('h3', '', 'Phase archives and recall'));
            information.append(el('p', '', `Unique retained archive excerpts ${projection.uniqueExcerptBytes.toLocaleString()} bytes (measured); separate from provider input totals.`));
            for (const { phase, records } of projection.groups) {
                const section = keyed(el('details', 'dope-work-inspector-archive'), `phase:${phase}`);
                section.append(el('summary', '', `${phase === 'research-planning' ? 'Research & Planning' : phase} · ${records.length} records`));
                const list = keyed(el('ol', ''), `phase-list:${phase}`);
                for (const record of records) {
                    const item = keyed(el('li', ''), `record:${phase}:${record.recordId}`);
                    const detail = keyed(el('details', 'dope-work-inspector-archive'), `record-detail:${phase}:${record.recordId}`);
                    detail.append(el('summary', '', `${record.at} · ${record.kind} · ${record.provenance} · ${record.stepId ?? 'phase'} · ${record.recordId} · source ${record.sourceHash ?? record.sourceRevision ?? 'unknown'} · freshness ${record.freshness}`));
                    if (record.excerpt && record.recordId !== plan?.recordId)
                        detail.append(el('pre', 'dope-work-inspector-card', record.excerpt));
                    if (record.recordId.startsWith('recall-') && record.excerpt) {
                        try {
                            const receipt = JSON.parse(record.excerpt) as { category?: string; results?: {
                                recordId: string; path?: string; freshness: string; provenance: string }[] };
                            if (receipt.category === 'recall' && Array.isArray(receipt.results))
                                for (const result of receipt.results.slice(0, 3)) detail.append(el('p', '',
                                    `Recalled ${result.recordId} · ${result.provenance} · ${result.path ?? 'no path'} · ${result.freshness}`));
                        } catch { /* The retained excerpt remains available as evidence. */ }
                    }
                    if (record.omitted) detail.append(el('p', '', `Excerpt ${record.omitted}.`));
                    item.append(detail);
                    list.append(item);
                }
                if (!list.childElementCount) list.append(el('li', '', 'No retained records.'));
                section.append(list); information.append(section);
            }
        }
        sequence.append(information, prompts);
        layout.append(sequence);
        const composition = keyed(el('section', 'dope-work-inspector-composition'), 'composition');
        composition.setAttribute('aria-label', 'Provider request composition');
        const compositionHeader = el('div', 'dope-work-inspector-composition-header');
        compositionHeader.append(el('h3', '', 'Provider requests'));
        const units = el('div', 'dope-work-inspector-units');
        units.setAttribute('role', 'group'); units.setAttribute('aria-label', 'Context composition unit');
        for (const unit of ['tokens', 'bytes'] as const) {
            const toggle = document.createElement('button'); toggle.type = 'button';
            toggle.textContent = unit === 'tokens' ? 'Tokens' : 'Bytes';
            toggle.setAttribute('aria-pressed', String(this.unit === unit));
            toggle.onclick = () => { this.unit = unit; this.render(); };
            units.append(toggle);
        }
        compositionHeader.append(units); composition.append(compositionHeader);
        const known = requests.filter(request => request.measurement === 'provider-reported' &&
            request.inputTokens !== undefined);
        const latest = requests.at(-1);
        const peak = known.length ? Math.max(...known.map(request => request.inputTokens!)) : undefined;
        const cumulative = known.length ? known.reduce((sum, request) => sum + request.inputTokens!, 0) : undefined;
        const peakBytes = requests.length ? Math.max(...requests.map(request => request.observation.requestBytes)) : undefined;
        const cumulativeBytes = requests.reduce((sum, request) => sum + request.observation.requestBytes, 0);
        const latestEstimate = latest && estimateTokenComposition(latest.observation.counts,
            latest.observation.requestBytes, latest.inputTokens);
        summary.append(el('h3', '', 'Context summary'));
        if (!run.contextUtilization?.length) summary.append(el('p', '',
            'Persistent per-context measurements unavailable for this historical run. Retained requests may be incomplete.'));
        else for (const [contextIndex, context] of run.contextUtilization.entries()) {
            const label = context.phase === 'research-planning' ? 'Research & Planning' :
                context.phase === 'implementation' ? `Implementation${context.stepIndex === undefined ? '' : ` step ${context.stepIndex + 1}`}` :
                    context.phase === 'verification' ? 'Verification' : 'Standard Agent';
            const block = keyed(el('div', 'dope-work-inspector-context-summary'), `context:${context.contextId}`);
            block.append(el('strong', '', `${label} — Context ${context.contextId.slice(0, 8)}`),
                el('p', '', `Current: ${context.currentMeasurement === 'provider-reported' ? text(context.currentInputTokens, ' tokens') :
                    context.currentMeasurement === 'pending' && run.status === 'running' ? 'provider usage pending' : 'provider usage unavailable'} · ` +
                    `Peak: ${text(context.peakInputTokens, ' tokens')} at request ${text(context.peakRequestIndex)}${context.peakAt ? ` · ${context.peakAt}` : ''}`),
                el('p', '', `Highest reported input: ${text(context.highestInputTokens, ' tokens')} · ` +
                    `Peak effective input: ${context.peakUtilization === undefined ? 'unavailable' : `${context.peakUtilization.toFixed(1)}%`} ` +
                    `of ${text(context.peakEffectiveInputLimit, ' tokens')} · full window: ${context.peakFullUtilization === undefined ? 'unavailable' : `${context.peakFullUtilization.toFixed(1)}%`} ` +
                    `of ${text(context.peakContextWindow, ' tokens')}`),
                el('p', '', `Minimum effective headroom: ${text(context.minimumHeadroom, ' tokens')} · ` +
                    `configured window ${text(context.contextWindow, ' tokens')} · reserved output ${text(context.reservedOutputTokens, ' tokens')} · ` +
                    `effective input limit ${text(context.effectiveInputLimit, ' tokens')}`),
                el('p', '', `Requests: ${context.observedRequests} observed, ${context.reportedRequests} provider reported, ` +
                    `${context.unavailableRequests} unavailable · Compactions: ${context.observedCompactions} observed${context.observedCompactions > context.compactions.length ? ` (latest ${context.compactions.length} shown)` : ''} · ` +
                    `new context boundaries before this: ${contextIndex} observed`));
            if (context.compactions.length) block.append(el('p', '', context.compactions.map(item =>
                `${item.at} ${item.result} (${item.reason}; before ~${text(item.beforeEstimate)} → after ~${text(item.afterEstimate)} tokens)`).join(' · ')));
            summary.append(block);
        }
        summary.append(el('p', 'dope-work-inspector-totals', this.unit === 'tokens' ?
            `Current ${this.capped || !latestEstimate ? 'unavailable' : `${latestEstimate.method === 'rough' ? '~' : ''}${text(latestEstimate.total, ' tokens')}`} · peak ${text(peak, ' tokens')} · cumulative ${text(cumulative, ' tokens')} (provider reported)${known.length < requests.length ? ` · ${requests.length - known.length} pending/unavailable` : ''}` :
            `Current ${text(this.capped ? undefined : latest?.observation.requestBytes, ' bytes')} · peak ${text(peakBytes, ' bytes')} · cumulative ${text(cumulativeBytes, ' bytes')} (serialized request)`));
        if (latest) summary.append(el('p', '',
            `Configured context window ${text(latest.observation.contextWindow, ' tokens')} (${latest.observation.contextWindowSource ?? 'historical source unavailable'}) · input consumed ${latestEstimate ? `${latestEstimate.method === 'rough' ? '~' : ''}${text(latestEstimate.total, ' tokens')}` : 'unavailable'} · remaining context ${latestEstimate ? `${latestEstimate.method === 'rough' ? '~' : ''}${text(contextCapacity(latestEstimate.total, latest.observation.contextWindow)?.remaining, ' tokens')}` : 'unavailable'} · reserved generation ${text(latest.observation.reservedOutputTokens, ' tokens')} · applicable input limit ${text(latest.observation.effectiveInputLimit, ' tokens')} (${latest.observation.effectiveInputLimitSource ?? 'source unavailable'})`));
        if (this.unit === 'tokens') summary.append(el('p', '',
            'Colored categories are estimates: provider input tokens apportioned by serialized bytes when reported; otherwise rough bytes ÷ 4. ~ marks rough totals. No compatible component tokenizer is available.'));
        else summary.append(el('p', '', `Common byte scale: 0–${text(peakBytes, ' bytes')} (largest displayed request); no byte context capacity.`));
        const live = document.createElement('button'); live.type = 'button'; live.textContent = 'Return to live';
        live.disabled = this.selectedIndex === undefined;
        live.onclick = () => { this.selectedIndex = undefined; this.render(); };
        compositionHeader.append(live);
        const graph = keyed(el('div', 'dope-work-inspector-graph'), 'graph');
        graph.setAttribute('role', 'list');
        const markers = this.events.filter(event => /^(?:Step \d+\/\d+ reported done|Pi context |Context compacted|Context compaction failed|Guided )/u.test(event.summary))
            .map(event => ({ at: event.at, summary: event.summary }));
        if (guided) markers.push(...projectInspectorArchive(this.archives, guided.planId).markers);
        markers.sort((a, b) => a.at.localeCompare(b.at));
        let markerIndex = 0;
        let lastContextId: string | undefined;
        for (const request of requests) {
            while (markerIndex < markers.length && markers[markerIndex].at <= request.at) {
                graph.append(keyed(el('div', 'dope-work-inspector-marker', markers[markerIndex].summary),
                    `marker:${markers[markerIndex].at}:${markers[markerIndex].summary}`));
                markerIndex++;
            }
            const o = request.observation;
            if (o.contextId !== lastContextId) {
                const context = run.contextUtilization?.find(item => item.contextId === o.contextId);
                graph.append(keyed(el('div', 'dope-work-inspector-context-divider',
                    `Context ${o.contextId.slice(0, 8)}${context?.phase ? ` · ${context.phase}` : ''}${context?.stepIndex === undefined ? '' : ` · step ${context.stepIndex + 1}`}`),
                    `context-divider:${o.requestIndex}`));
                lastContextId = o.contextId;
            }
            const button = document.createElement('button'); button.type = 'button';
            button.className = 'dope-work-inspector-request';
            button.dataset.inspectorKey = `request:${o.requestIndex}`;
            button.setAttribute('role', 'listitem');
            button.setAttribute('aria-current', (this.selectedIndex === undefined ?
                o.requestIndex === latestObservedIndex : selected === request) ? 'true' : 'false');
            button.dataset.requestIndex = String(o.requestIndex);
            const estimate = estimateTokenComposition(o.counts, o.requestBytes, request.inputTokens);
            const limit = o.contextWindow;
            const capacity = this.unit === 'tokens' ? contextCapacity(estimate.total, limit) : undefined;
            const utilized = capacity?.percent;
            const effective = this.unit === 'tokens' ? contextCapacity(estimate.total, o.effectiveInputLimit) : undefined;
            const isPeak = run.contextUtilization?.some(item => item.contextId === o.contextId &&
                item.peakRequestIndex === o.requestIndex);
            const usageStatus = request.measurement === 'pending' && run.status !== 'running' ?
                `usage unavailable · run ${run.status}` : request.measurement === 'unavailable' ?
                    `usage unavailable · run ${run.status}` : request.measurement;
            button.setAttribute('aria-label', this.unit === 'tokens' ?
                `Request ${o.requestIndex}, ${estimate.method === 'rough' ? 'approximately ' : ''}${text(estimate.total, ' input tokens')} of ${text(limit, ' configured context tokens')}, ${utilized === undefined ? 'utilization unavailable' : `${utilized.toFixed(1)}% utilized`}, effective input ${effective === undefined ? 'unavailable' : `${effective.percent.toFixed(1)}%`}, ${usageStatus}${isPeak ? ', context peak' : ''}` :
                `Request ${o.requestIndex}, ${text(o.requestBytes, ' bytes')} on ${text(peakBytes, ' byte')} common scale`);
            button.onclick = () => { this.selectedIndex = o.requestIndex; this.render();
                this.content.querySelector<HTMLElement>(`[data-request-index="${o.requestIndex}"]`)?.focus(); };
            button.append(el('span', '', this.unit === 'tokens' ?
                `#${o.requestIndex} — ${estimate.method === 'rough' ? '~' : ''}${text(estimate.total)} / ${text(limit)} tokens · ${utilized === undefined ?
                    'utilization unavailable' : `${utilized.toFixed(1)}% utilized`} · effective ${effective === undefined ? 'unavailable' : `${effective.percent.toFixed(1)}%`} · remaining ${estimate.method === 'rough' ? '~' : ''}${text(capacity?.remaining)}${capacity?.exceeded ? ' · context exceeded' : ''} · ${usageStatus}${isPeak ? ' · peak' : ''}` :
                `#${o.requestIndex} — ${text(o.requestBytes, ' bytes')} · context ${o.contextId.slice(0, 8)} · measured`));
            const bar = el('span', 'dope-work-inspector-bar');
            if (this.unit === 'tokens') {
                for (const [category, value] of Object.entries(estimate.categories)) if (value && capacity) {
                    const part = el('span', `dope-work-inspector-${category}`);
                    part.style.width = `${Math.min(capacity.width, 100 * value / limit)}%`;
                    part.title = `${categoryLabels[category] ?? category}: ~${text(value, ' tokens')} (${estimate.method === 'rough' ? 'rough bytes ÷ 4' : 'provider-calibrated byte share'})`;
                    bar.append(part);
                }
            } else for (const [category, value] of Object.entries(o.counts)) if (value) {
                const part = el('span', `dope-work-inspector-${category}`);
                part.style.width = `${commonByteWidth(value, peakBytes ?? 0)}%`;
                part.title = `${categoryLabels[category] ?? 'Legacy category'}: ${value.toLocaleString()} bytes`;
                bar.append(part);
            }
            button.append(bar);
            graph.append(button);
        }
        const compactRows = (this.unit === 'tokens' ? run.contextUtilization ?? [] : []).flatMap(context => {
            const rows = [];
            if (context.peakRequestIndex && context.peakRequestIndex > 64 && context.peakAt)
                rows.push({ at: context.peakAt, index: context.peakRequestIndex,
                    label: `#${context.peakRequestIndex} · ${text(context.peakInputTokens, ' provider input tokens')} · context peak ${context.peakUtilization?.toFixed(1) ?? 'unavailable'}% effective input`,
                    tokens: context.peakInputTokens, window: context.peakContextWindow });
            if (context.lastRequestIndex > 64 && context.lastAt &&
                context.lastRequestIndex !== context.peakRequestIndex)
                rows.push({ at: context.lastAt, index: context.lastRequestIndex,
                    label: `#${context.lastRequestIndex} · ${context.currentMeasurement === 'provider-reported' ?
                        text(context.currentInputTokens, ' provider input tokens') : `provider usage ${context.currentMeasurement}`} · latest observed`,
                    tokens: context.currentInputTokens, window: context.contextWindow });
            return rows;
        }).sort((a, b) => a.at.localeCompare(b.at) || a.index - b.index);
        for (const row of compactRows) {
            while (markerIndex < markers.length && markers[markerIndex].at <= row.at) {
                graph.append(keyed(el('div', 'dope-work-inspector-marker', markers[markerIndex].summary),
                    `marker:${markers[markerIndex].at}:${markers[markerIndex].summary}`));
                markerIndex++;
            }
            const item = keyed(el('div', 'dope-work-inspector-request dope-work-inspector-compact',
                `${row.label} · category detail not retained after request 64`), `compact:${row.index}`);
            item.setAttribute('role', 'listitem');
            item.setAttribute('aria-current', String(this.selectedIndex === undefined &&
                row.index === latestObservedIndex));
            const bar = el('span', 'dope-work-inspector-bar');
            if (row.tokens !== undefined && row.window) {
                const filled = el('span', 'dope-work-inspector-unclassified');
                filled.style.width = `${contextCapacity(row.tokens, row.window)?.width ?? 0}%`;
                filled.title = 'Provider input total; category composition unavailable';
                bar.append(filled);
            }
            item.append(bar); graph.append(item);
        }
        while (markerIndex < markers.length) {
            graph.append(keyed(el('div', 'dope-work-inspector-marker', markers[markerIndex].summary),
                `marker:${markers[markerIndex].at}:${markers[markerIndex].summary}`));
            markerIndex++;
        }
        if (!requests.length) graph.append(el('p', '', 'Request detail unavailable or not yet captured.'));
        composition.append(graph);
        if (selected) {
            const o = selected.observation;
            const estimate = estimateTokenComposition(o.counts, o.requestBytes, selected.inputTokens);
            information.append(el('h3', '', `Selected request ${o.requestIndex}`),
                el('p', '', `Actual outgoing request ${text(o.requestBytes, ' bytes')} · observation overhead ${text(o.overheadMs, ' ms')} · input ${estimate.method === 'rough' ? '~' : ''}${text(estimate.total, ' tokens')} (${selected.inputTokens === undefined ? 'rough estimate, provider usage pending or unavailable' : 'provider reported'})`));
            if (!o.details) information.append(el('p', '', 'Historical request: detailed classification was not captured.'));
            else if (o.detailsTruncated) information.append(el('p', '', 'Category details capped at 48 entries; byte totals remain complete.'));
            const detail = keyed(el('div', 'dope-work-inspector-categories'), `categories:${o.requestIndex}`);
            for (const category of new Set([...Object.keys(o.counts), ...Object.keys(estimate.categories)])) {
                const value = o.counts[category] ?? 0;
                const item = keyed(el('details', 'dope-work-inspector-category'),
                    `category:${o.requestIndex}:${category}`);
                item.append(el('summary', '', `${categoryLabels[category] ?? category} · ${this.unit === 'bytes' ?
                    `${text(value, ' bytes')} · ${o.requestBytes ? (100 * value / o.requestBytes).toFixed(1) : '0.0'}%` :
                    `~${text(estimate.categories[category] ?? 0, ' tokens')} (${estimate.method === 'rough' ? 'rough' : 'provider-calibrated'})`} · ${text(value, ' exact bytes')}`));
                const entries = o.details?.filter(entry => entry.category === category) ?? [];
                if (!entries.length) item.append(el('p', '', value ? 'Detail omitted or unavailable.' : 'Absent.'));
                for (const entry of entries) {
                    item.append(el('p', '', `${entry.identity} · ${text(entry.bytes, ' bytes')}${entry.truncated ? ' · truncated' : ''}${entry.omitted ? ` · ${entry.omitted}` : ''}`));
                    if (entry.text) item.append(el('pre', 'dope-work-inspector-card', entry.text));
                }
                detail.append(item);
            }
            information.append(detail);
        }
        if (this.omitted || this.capped) information.append(el('p', '', this.capped ?
            'Provider request detail was omitted or the 64-request detail limit was reached; graph totals may be incomplete.' :
            'Some request detail was omitted by retention or transcript limits.'));
        layout.append(composition); fresh.append(layout);
        const log = keyed(el('details', 'dope-work-inspector-events'), 'events');
        log.append(el('summary', '', 'Orchestration events'));
        const list = keyed(el('ol', ''), 'event-list');
        const logRows = [
            ...this.events.map(event => ({ at: event.at, message: event.summary })),
            ...this.entries.filter((entry): entry is Extract<AgentTranscriptEntry, { kind: 'message' }> =>
                entry.kind === 'message' && entry.text.trim() === 'STEP_BLOCKED')
                .map(entry => ({ at: entry.at, message: 'Model reported STEP_BLOCKED' }))
        ].sort((a, b) => a.at.localeCompare(b.at));
        for (const event of logRows.slice(-80)) list.append(el('li', '', `${event.at} · ${event.message}`));
        if (!list.childElementCount) list.append(el('li', '', 'No observed transition, reset or compaction events.'));
        log.append(list); information.append(log);
        finish();
    }
}

@injectable()
export class WorkInspectorContribution extends AbstractViewContribution<WorkInspectorWidget> implements FrontendApplicationContribution {
    constructor() { super({ widgetId: WORK_INSPECTOR_ID, widgetName: 'Work Inspector',
        defaultWidgetOptions: { area: 'bottom', rank: 250 }, toggleCommandId: 'dope.workInspector.open' }); }
    async initializeLayout(): Promise<void> { await this.openView({ activate: false, reveal: true }); }
}
