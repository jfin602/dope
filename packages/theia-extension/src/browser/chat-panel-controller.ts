import { compareChatsByInteraction, joinChatFolderPath } from '@dope/chat';
import type { Chat, ChatCollection, ChatFolderPath, ChatColor, ChatActivityEvent } from '@dope/chat';
import type { ChatClient, ChatEvent, ChatOperation, ChatService, ChatContextSelection, ChatContextPreview, ChatSearchHit,
    ChatPlanningProposal, ChatTurnResult,
    ChatCommandMode, ChatCommandPreview } from '@dope/chat/lib/service';
import type { ChatSkill, ChatSkillChange } from '@dope/chat/lib/service';
import type { ChatModelSelection, ChatDocumentationProposal, ChatPromptStackProposal } from '@dope/chat';
import type { ChatPlanningSelection, PlanningSelection } from './chat-planning-selection';
import { currentPromptDraft, hasSendableChatDraft, isDraftPlanningAction, outputLimitDecisionTarget } from './chat-panel-presentation';

export type ChatConnection = ChatService & { setClient(client: ChatClient | undefined): void; dispose(): void };
export type ChatMode = 'select-chat' | 'chat';
export type ReadOnlyBehavior = 'Ask' | 'Explain' | 'Trace' | 'Find Related';
export function readOnlyPrompt(kind: ReadOnlyBehavior, draft = ''): string {
    const prompts = {
        Ask: 'Answer this question using the attached project context. Distinguish verified project facts from interpretation:',
        Explain: 'Explain the selected project context. Cite the supplied evidence and label unknowns:',
        Trace: 'Trace possible execution using only evidenced Flow hops. State truncation and unknown hops:',
        'Find Related': 'Find related project identities using the supplied context. Separate direct evidence from suggestions:',
    };
    return `${prompts[kind]}${draft.trim() ? `\n\n${draft.trim()}` : ''}`;
}
export interface ChatTree { path: ChatFolderPath; color?: ChatColor; position?: number; folders: ChatTree[]; chats: Chat[] }

/** A renderer-local reservation, keyed by project URI and durable Chat identity. */
export class ChatOpenOwners {
    private readonly owners = new Map<string, { panelId: string; focus: () => void }>();
    private key(workspace: string, chatId: string): string { return JSON.stringify([workspace, chatId]); }
    reserve(workspace: string, chatId: string, panelId: string, focus: () => void): boolean {
        const key = this.key(workspace, chatId);
        const owner = this.owners.get(key);
        if (owner && owner.panelId !== panelId) { owner.focus(); return false; }
        this.owners.set(key, { panelId, focus });
        return true;
    }
    release(workspace: string, chatId: string, panelId: string): void {
        const key = this.key(workspace, chatId);
        if (this.owners.get(key)?.panelId === panelId) this.owners.delete(key);
    }
    focus(workspace: string, chatId: string): boolean {
        const owner = this.owners.get(this.key(workspace, chatId));
        if (!owner) return false;
        owner.focus();
        return true;
    }
}

export function chatTree(collection: ChatCollection): ChatTree {
    const root: ChatTree = { path: '', folders: [], chats: [] };
    const nodes = new Map<string, ChatTree>([['', root]]);
    for (const folder of [...collection.folders].sort((a, b) => a.path.localeCompare(b.path)))
        nodes.set(folder.path, { path: folder.path, color: folder.color, position: folder.position, folders: [], chats: [] });
    for (const folder of collection.folders) {
        const parent = folder.path.includes('/') ? folder.path.slice(0, folder.path.lastIndexOf('/')) : '';
        nodes.get(parent)?.folders.push(nodes.get(folder.path)!);
    }
    for (const node of nodes.values()) node.folders.sort((a, b) =>
        a.position === undefined && b.position === undefined ? a.path.localeCompare(b.path) :
            (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) || a.path.localeCompare(b.path));
    for (const chat of collection.chats) nodes.get(chat.folderPath)?.chats.push(chat);
    for (const node of nodes.values()) node.chats.sort((a, b) =>
        a.position === undefined && b.position === undefined ? compareChatsByInteraction(a, b) :
            (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER) || compareChatsByInteraction(a, b));
    return root;
}

/** Panel-local navigation over the shared project service. */
export class ChatPanelController {
    listSkills(): Promise<ChatSkill[]> { return this.connection?.listSkills() ?? Promise.resolve([]); }
    changeSkill(change: ChatSkillChange): Promise<ChatSkill[]> {
        if (!this.connection) return Promise.reject(new Error('Chat is disconnected'));
        return this.connection.changeSkill(change);
    }
    workspace: string | undefined;
    snapshot: ChatCollection | undefined;
    mode: ChatMode = 'select-chat';
    chatId: string | undefined;
    loading = false;
    pending = false;
    error = '';
    draft = '';
    promptDraftChip?: NonNullable<import('@dope/chat/lib/service').ChatTurnRequest['promptDraftTarget']>;
    documentationRevision?: { proposalId: string; revision: number; digest: string };
    previousDocumentationDraft?: string;
    promptStackRevision?: { proposalId: string; revision: number; digest: string; filePath?: string;
        fileHash?: string };
    previousPromptStackDraft?: string;
    private autoRoadmapPrefix = false;
    context: ChatContextSelection[] = [];
    lastContext?: ChatContextPreview;
    planningProposal?: ChatPlanningProposal;
    nativeRoadmapReview?: { proposalId: string; ids: string[]; decision: 'apply' | 'reject'; token: string;
        summary: string; preview?: ChatPlanningProposal['preview'] };
    planningDecision?: { id: string; status: 'accepted' | 'rejected' | 'failed'; changedIds: string[] };
    planningProposalError?: string;
    planningProposalErrorMessageId?: string;
    planningMode: 'follow' | 'pin' = 'follow';
    pinnedPlanning?: PlanningSelection;
    turnModel: ChatModelSelection | undefined;
    commandMode: ChatCommandMode = 'ask';
    pendingCommand?: ChatCommandPreview;
    toolProgress?: { messageId: string; events: { name: NonNullable<import('@dope/chat').ChatExecution['toolEvents']>[number]['name'];
        status: 'running' | 'completed' | 'failed' | 'denied'; truncated?: boolean; detail?: string; target?: string }[] };
    running = false;
    get voiceTurnActive(): boolean { return !!this.voiceRun && this.running; }
    voiceContextToken(): string {
        return JSON.stringify({ context: this.context, planning: this.activePlanning,
            planningMode: this.planningMode, generation: this.planningGeneration });
    }
    voiceOwnerToken(): string | undefined {
        const lease = this.lease;
        return lease && JSON.stringify({ workspace: this.workspace, chatId: this.chatId,
            lease: lease.token, generation: this.generation, selection: this.selection });
    }
    private voiceRun?: { owner: { workspace: string; chatId: string }; voice: { utteranceId: string;
        content: string; contextToken: string; cancelled?: boolean };
        lease: NonNullable<ChatPanelController['lease']>; promise: Promise<boolean> };
    voiceSpeech?: { answer: (utteranceId: string, messageId: string, executionId: string, text: string) => void;
        complete: (utteranceId: string, content: string) => void; stop: (utteranceId: string) => void };
    outputLimitDecisionPending = false;
    private outputLimitDecisionOwner?: object;
    private outputLimitDecided?: string;
    get outputLimitDecisionTarget(): ReturnType<typeof outputLimitDecisionTarget> {
        const target = outputLimitDecisionTarget(this.chat, this.running), lease = this.lease;
        return target && lease && lease.chatId === this.chatId && lease.workspace === this.workspace &&
            this.outputLimitDecided !== JSON.stringify(target) ? target : undefined;
    }
    runStartedAt?: string;
    stream: { chatId: string; messageId: string; executionId: string; content: string; sequence: number;
        answerStartedAt?: string; activitySequence: number; events: ChatActivityEvent[] } | undefined;
    planningProgress?: { messageId: string; stage: 'waiting' | 'validating' };
    roadmapStage?: Extract<ChatEvent, { kind: 'roadmap-stage' }>['snapshot'];
    roadmapStageError?: string;
    private endedRoadmapTurnId?: string;
    transientUser: { chatId: string; content: string; previousIds: Set<string> } | undefined;
    private connection?: ChatConnection;
    private handle?: string;
    private generation = 0;
    private request = 0;
    private eventRevision = 0;
    private disposed = false;
    private selection = 0;
    private lease?: { workspace: string; chatId: string; connection: ChatConnection; handle: string; token: string };
    private renewal?: ReturnType<typeof setInterval>;
    private restoreRetry?: ReturnType<typeof setTimeout>;
    private retryChatId?: string;
    private restoreAttempts = 0;
    private restored?: { workspace: string; chatId: string };
    private restoredPlanning?: { workspace: string; selection: PlanningSelection };
    private departing?: Promise<void>;
    private readonly selections = new Set<Promise<boolean>>();
    private readonly planningListener?: { dispose(): void };
    private planningGeneration = 0;

    constructor(private readonly connect: () => ChatConnection, private readonly changed: (kind?: 'activity' | 'answer') => void,
        private readonly owners = new ChatOpenOwners(), private readonly panelId: string = crypto.randomUUID(),
        private readonly focus = () => {}, private readonly planning?: ChatPlanningSelection,
        private readonly onRoadmapStage?: (event: Extract<ChatEvent, { kind: 'roadmap-stage' }>, workspace: string) => void) {
        this.planningListener = planning?.onChange(() => {
            ++this.planningGeneration; this.lastContext = undefined; this.changed();
        });
    }
    get chat(): Chat | undefined { return this.snapshot?.chats.find(chat => chat.id === this.chatId); }
    get attached(): boolean { return !!this.handle; }

    /** Fetch the authoritative latest stage at click time; cached events are only a View affordance. */
    async readCurrentRoadmapStage(): Promise<NonNullable<typeof this.roadmapStage>> {
        const lease = this.lease, shown = this.roadmapStage;
        if (!this.running || !shown || !lease || !this.workspace ||
            lease.workspace !== this.workspace || lease.chatId !== this.chatId ||
            shown.chatId !== this.chatId || shown.expiresAt <= Date.now())
            throw new Error('This Roadmap stage is no longer active. Start or select the current Chat turn.');
        const latest = await lease.connection.readNativeRoadmapStage(lease.handle, lease.chatId,
            shown.turnId, lease.token);
        const current = this.roadmapStage;
        if (!latest || !this.running || this.lease !== lease || !current ||
            this.workspace !== lease.workspace || this.chatId !== lease.chatId ||
            latest.chatId !== shown.chatId || latest.turnId !== shown.turnId ||
            latest.proposalId !== shown.proposalId || latest.projectId !== shown.projectId ||
            latest.ownerId !== shown.ownerId || latest.revision !== shown.revision ||
            latest.sourceHash !== shown.sourceHash || current.proposalId !== latest.proposalId ||
            current.turnId !== latest.turnId || latest.sequence < current.sequence ||
            latest.expiresAt <= Date.now())
            throw new Error('This Roadmap stage became stale, cancelled, or changed project. Refresh the Chat turn.');
        this.roadmapStage = latest;
        return latest;
    }

    /** An active canvas can recover a dropped projection from the leased backend owner. */
    async rehydrateRoadmapStage(): Promise<NonNullable<typeof this.roadmapStage> | undefined> {
        const lease = this.lease;
        const turnId = this.roadmapStage?.turnId ?? this.stream?.messageId ?? this.toolProgress?.messageId;
        if (!this.running || !lease || !turnId || lease.workspace !== this.workspace ||
            lease.chatId !== this.chatId) return undefined;
        const latest = await lease.connection.readNativeRoadmapStage(lease.handle, lease.chatId,
            turnId, lease.token);
        if (!latest || !this.running || this.lease !== lease || this.workspace !== lease.workspace ||
            this.chatId !== lease.chatId || latest.chatId !== lease.chatId ||
            latest.turnId !== turnId || latest.expiresAt <= Date.now() ||
            this.endedRoadmapTurnId === turnId || this.roadmapStage &&
            (this.roadmapStage.proposalId !== latest.proposalId ||
                this.roadmapStage.sequence > latest.sequence)) return undefined;
        this.roadmapStage = latest;
        return latest;
    }

    async attach(workspace: string | undefined): Promise<void> {
        if (this.disposed || workspace && workspace === this.workspace && this.handle) return;
        this.clearRestoreRetry();
        const generation = ++this.generation;
        ++this.request;
        ++this.selection;
        this.workspace = undefined;
        this.snapshot = undefined;
        this.mode = 'select-chat';
        this.chatId = undefined;
        this.handle = undefined;
        this.loading = !!workspace;
        this.pending = false;
        this.outputLimitDecisionPending = false; this.outputLimitDecisionOwner = undefined;
        this.outputLimitDecided = undefined;
        this.error = '';
        this.draft = ''; this.context = []; this.autoRoadmapPrefix = false;
        this.documentationRevision = undefined; this.previousDocumentationDraft = undefined;
        this.promptStackRevision = undefined; this.previousPromptStackDraft = undefined;
        this.lastContext = undefined; this.planningProposal = undefined;
        this.roadmapStage = undefined; this.roadmapStageError = undefined;
        this.endedRoadmapTurnId = undefined;
        this.planningProposalError = undefined; this.planningProposalErrorMessageId = undefined;

        this.turnModel = undefined; this.stream = undefined; this.transientUser = undefined;
        this.commandMode = 'ask'; this.pendingCommand = undefined; this.toolProgress = undefined;
        this.planningProgress = undefined;
        this.planningMode = 'follow'; this.pinnedPlanning = undefined;
        if (workspace && this.restoredPlanning?.workspace === workspace) {
            this.planningMode = 'pin'; this.pinnedPlanning = this.restoredPlanning.selection;
        }
        if (workspace) this.restoredPlanning = undefined;
        this.changed();
        await this.leave();
        this.running = false;
        await Promise.allSettled([...this.selections]);
        if (this.disposed || generation !== this.generation) return;
        this.connection?.setClient(undefined);
        if (this.connection) void Promise.resolve(this.connection.dispose()).catch(() => {});
        this.connection = undefined;
        this.workspace = workspace;
        this.eventRevision = 0;
        this.changed();
        if (!workspace) return;
        try {
            const connection = this.connect();
            this.connection = connection;
            connection.setClient({ notifyChatEvent: event => {
                if (this.disposed || generation !== this.generation || this.handle && event.projectHandle !== this.handle) return;
                if (event.kind === 'command-pending') {
                    if (event.chatId === this.chatId && this.running && this.lease) {
                        this.pendingCommand = event.preview; this.changed();
                    }
                    return;
                }
                if (event.kind === 'command-settled') {
                    if (event.chatId === this.chatId && this.pendingCommand?.id === event.id) {
                        this.pendingCommand = undefined; this.changed();
                    }
                    return;
                }
                if (event.kind === 'tool-progress') {
                    if (event.chatId !== this.chatId || !this.running) return;
                    const current = this.toolProgress?.messageId === event.messageId ? this.toolProgress.events : [];
                    const next = event.status === 'running' ?
                        [...current, { name: event.name, status: event.status, detail: event.detail, target: event.target }] :
                        [...current.slice(0, -1), { name: event.name, status: event.status,
                            truncated: event.truncated, detail: event.detail, target: event.target }];
                    this.toolProgress = { messageId: event.messageId, events: next.slice(-16) };
                    this.changed(); return;
                }
                if (event.kind === 'planning-progress') {
                    if (!this.running || event.chatId !== this.chatId ||
                        event.stage !== 'waiting' && event.stage !== 'validating' ||
                        this.planningProgress?.messageId === event.messageId && this.planningProgress.stage === event.stage) return;
                    this.planningProgress = { messageId: event.messageId, stage: event.stage };
                    this.changed();
                    return;
                }
                if (event.kind === 'assistant-delta') {
                    if (!this.running || event.chatId !== this.chatId) return;
                    const current = this.stream;
                    if (current && (current.messageId !== event.messageId || current.executionId !== event.executionId ||
                        event.sequence !== current.sequence + 1)) return;
                    if (!current && event.sequence !== 0) return;
                    this.stream = { chatId: event.chatId, messageId: event.messageId, executionId: event.executionId,
                        content: (current?.content ?? '') + event.delta, sequence: event.sequence,
                        answerStartedAt: current?.answerStartedAt ??
                            (event.delta ? new Date().toISOString() : undefined),
                        activitySequence: current?.activitySequence ?? 0, events: current?.events ?? [] };
                    this.changed('answer');
                    return;
                }
                if (event.kind === 'assistant-reset') {
                    if (!this.running || event.chatId !== this.chatId) return;
                    const current = this.stream;
                    if (!current || current.messageId !== event.messageId ||
                        current.executionId !== event.executionId || event.sequence !== current.sequence + 1) return;
                    this.stream = { ...current, content: '', answerStartedAt: undefined, sequence: event.sequence };
                    this.changed('answer');
                    return;
                }
                if (event.kind === 'assistant-activity') {
                    if (!this.running || event.chatId !== this.chatId) return;
                    const current = this.stream;
                    if (current && (current.messageId !== event.messageId || current.executionId !== event.executionId ||
                        event.sequence !== current.activitySequence + 1)) return;
                    if (!current && event.sequence !== 1) return;
                    const events = current?.events ?? [];
                    events.push({ sequence: event.sequence, kind: event.activityKind, text: event.text });
                    this.stream = { chatId: event.chatId, messageId: event.messageId, executionId: event.executionId,
                        content: current?.content ?? '', sequence: current?.sequence ?? -1,
                        answerStartedAt: current?.answerStartedAt,
                        activitySequence: event.sequence, events };
                    const voiceRun = this.voiceRun;
                    if (event.activityKind === 'answer' && voiceRun && !voiceRun.voice.cancelled &&
                        event.voiceUtteranceId === voiceRun.voice.utteranceId &&
                        voiceRun.owner.workspace === this.workspace && voiceRun.owner.chatId === event.chatId &&
                        voiceRun.lease === this.lease)
                        this.voiceSpeech?.answer(voiceRun.voice.utteranceId, event.messageId,
                            event.executionId, event.text);
                    this.changed('activity'); return;
                }
                if (event.kind === 'lease-changed' && event.chatId === this.retryChatId) {
                    const chatId = this.retryChatId!;
                    // The old connection may have closed before its browser could
                    // finish a release RPC. Recheck through the normal atomic claim.
                    void this.select(chatId, true);
                }
                if (event.kind === 'roadmap-stage') {
                    if (this.workspace && event.chatId === this.chatId &&
                        (this.running || event.snapshot === null)) {
                        if (!event.snapshot && this.roadmapStage &&
                            this.roadmapStage.turnId !== event.messageId) return;
                        if (event.snapshot && this.endedRoadmapTurnId === event.messageId) return;
                        if (!event.snapshot) this.endedRoadmapTurnId = event.messageId;
                        if (!event.snapshot || !this.roadmapStage ||
                            this.roadmapStage.turnId === event.messageId &&
                            this.roadmapStage.proposalId === event.snapshot.proposalId &&
                            event.snapshot.sequence > this.roadmapStage.sequence) {
                            this.roadmapStage = event.snapshot;
                            this.roadmapStageError = undefined;
                        }
                        this.onRoadmapStage?.(event, this.workspace);
                    }
                    return;
                }
                this.eventRevision = Math.max(this.eventRevision, event.revision);
                // A running turn can persist a generation-limit pause while its runTurn RPC
                // remains open. The panel must observe that revision to offer Stop/Continue.
                if (!this.pending && this.handle && event.revision > (this.snapshot?.revision ?? -1)) void this.refresh();
            } });
            const attached = await connection.attach(workspace);
            if (this.disposed || generation !== this.generation) return;
            this.handle = attached.projectHandle;
            this.snapshot = attached.snapshot;
            this.loading = false;
            this.changed();
            if (this.eventRevision > attached.snapshot.revision) void this.refresh();
            if (this.restored) {
                const restored = this.restored;
                this.restored = undefined;
                if (restored.workspace === workspace) void this.select(restored.chatId, true);
            }
        } catch (error) {
            if (generation === this.generation && !this.disposed) {
                this.connection?.setClient(undefined);
                if (this.connection) void Promise.resolve(this.connection.dispose()).catch(() => {});
                this.connection = undefined;
                this.loading = false; this.error = String(error); this.changed();
            }
        }
    }

    restore(workspace: string, mode: ChatMode, chatId?: string): void {
        if (this.disposed) return;
        this.clearRestoreRetry();
        this.restoreAttempts = 0;
        this.restored = mode === 'chat' && chatId ? { workspace, chatId } : undefined;
        if (this.restored && this.workspace === workspace && this.handle) {
            const restored = this.restored;
            this.restored = undefined;
            void this.select(restored.chatId, true);
        }
    }

    private async leave(): Promise<void> {
        this.clearRestoreRetry();
        if (this.running) await this.cancel();
        if (this.renewal) clearInterval(this.renewal);
        this.renewal = undefined;
        const lease = this.lease;
        this.lease = undefined;
        if (lease) {
            const previous = this.departing;
            const departing = (async () => {
                await previous;
                try { await lease.connection.release(lease.handle, lease.chatId, lease.token); }
                catch { /* An expired or replaced token must never release its successor. */ }
                finally { this.owners.release(lease.workspace, lease.chatId, this.panelId); }
            })();
            this.departing = departing;
        }
        await this.departing;
    }

    select(chatId: string | undefined, restoring = false): Promise<boolean> {
        const selection = this.doSelect(chatId, restoring);
        this.selections.add(selection);
        void selection.finally(() => this.selections.delete(selection));
        return selection;
    }

    private async doSelect(chatId: string | undefined, restoring: boolean): Promise<boolean> {
        this.clearRestoreRetry();
        if (!restoring) this.restoreAttempts = 0;
        const selection = ++this.selection;
        const previous = [...this.selections];
        if (chatId && !this.snapshot?.chats.some(chat => chat.id === chatId)) {
            this.error = restoring ? 'Restored Chat is unavailable; select a Chat.' : 'Chat is unavailable.';
            this.changed();
            return false;
        }
        if (chatId === this.chatId && this.mode === 'chat' && this.lease) return true;
        this.chatId = undefined; this.mode = 'select-chat'; this.error = '';
        this.outputLimitDecisionPending = false; this.outputLimitDecisionOwner = undefined;
        this.outputLimitDecided = undefined;
        this.draft = ''; this.context = []; this.autoRoadmapPrefix = false;
        this.documentationRevision = undefined; this.previousDocumentationDraft = undefined;
        this.promptStackRevision = undefined; this.previousPromptStackDraft = undefined;
        this.lastContext = undefined; this.planningProposal = undefined;
        this.roadmapStage = undefined; this.roadmapStageError = undefined;
        this.endedRoadmapTurnId = undefined;
        this.planningProposalError = undefined; this.planningProposalErrorMessageId = undefined;

        this.turnModel = undefined; this.stream = undefined; this.transientUser = undefined;
        this.commandMode = 'ask'; this.pendingCommand = undefined;
        this.planningProgress = undefined;
        this.changed();
        await this.leave();
        await Promise.allSettled(previous);
        if (selection !== this.selection || this.disposed || !chatId) return !chatId;
        const workspace = this.workspace, connection = this.connection, handle = this.handle;
        if (!workspace || !connection || !handle) return false;
        if (!this.owners.reserve(workspace, chatId, this.panelId, this.focus)) {
            this.error = restoring ? 'Chat already restored in another panel; select a Chat.' :
                'Chat is already open in another panel.';
            this.changed();
            return false;
        }
        try {
            const claim = await connection.claim({ projectHandle: handle, chatId, ownerId: this.panelId });
            if (selection !== this.selection || this.disposed || workspace !== this.workspace) {
                if (claim.acquired) await connection.release(handle, chatId, claim.token).catch(() => {});
                this.owners.release(workspace, chatId, this.panelId);
                return false;
            }
            if (!claim.acquired) {
                this.error = restoring ? this.restoreAttempts >= 2 ?
                    `Chat is still owned by ${claim.ownerId}; select it to retry.` :
                    `Chat is currently owned by ${claim.ownerId}; restore will retry after release or lease expiry.` :
                    `Chat is currently owned by ${claim.ownerId}.`;
                this.owners.release(workspace, chatId, this.panelId);
                if (restoring) {
                    this.retryChatId = chatId;
                    // A close event can overtake the denied claim response. One
                    // quick recheck closes that gap. One TTL retry covers a lost
                    // close signal; then wait for a release event or user selection.
                    const attempt = ++this.restoreAttempts;
                    if (attempt <= 2) {
                        const retryAfterMs = attempt === 1 ? Math.min(100, claim.retryAfterMs) : claim.retryAfterMs;
                        this.restoreRetry = setTimeout(() => {
                            this.restoreRetry = undefined;
                            this.retryChatId = undefined;
                            if (!this.disposed && selection === this.selection && this.workspace === workspace &&
                                this.handle === handle) void this.select(chatId, true);
                        }, Math.max(1, Math.min(60_000, retryAfterMs)));
                    }
                }
                this.changed();
                return false;
            }
            this.lease = { workspace, chatId, connection, handle, token: claim.token };
            this.restoreAttempts = 0;
            this.chatId = chatId; this.mode = 'chat'; this.stream = undefined;
            const pendingProposal = [...(this.chat?.messages ?? [])].reverse().find(message =>
                message.role === 'assistant' && message.planningActivity?.status === 'pending' &&
                message.planningActivity.proposal?.chatId === chatId);
            if (pendingProposal?.role === 'assistant')
                this.planningProposal = pendingProposal.planningActivity?.proposal;
            this.changed();
            this.renewal = setInterval(() => {
                if (this.lease?.token !== claim.token) return;
                void connection.renew(handle, chatId, claim.token).catch(() => {
                    if (this.lease?.token === claim.token) {
                        void this.select(undefined).then(() => {
                            if (!this.disposed && this.workspace === workspace) {
                                this.error = 'Chat ownership lease was lost; select the Chat again.';
                                this.changed();
                            }
                        });
                    }
                });
            }, 20_000);
            return true;
        } catch (error) {
            this.owners.release(workspace, chatId, this.panelId);
            if (selection === this.selection && !this.disposed) { this.error = String(error); this.changed(); }
            return false;
        }
    }

    private clearRestoreRetry(): void {
        if (this.restoreRetry) clearTimeout(this.restoreRetry);
        this.restoreRetry = undefined;
        this.retryChatId = undefined;
    }

    async refresh(retainError = false): Promise<void> {
        if (!this.connection || !this.handle || this.disposed) return;
        const generation = this.generation, request = ++this.request;
        const connection = this.connection, handle = this.handle;
        try {
            const snapshot = await connection.read(handle);
            if (this.disposed || generation !== this.generation || request !== this.request ||
                snapshot.revision < (this.snapshot?.revision ?? -1)) return;
            this.snapshot = snapshot;
            if (this.transientUser && snapshot.chats.find(chat => chat.id === this.transientUser?.chatId)?.messages.some(message =>
                message.role === 'user' && message.content === this.transientUser?.content.trim() &&
                !this.transientUser?.previousIds.has(message.id))) this.transientUser = undefined;
            if (this.stream && !snapshot.chats.find(chat => chat.id === this.chatId)?.messages.some(message =>
                message.id === this.stream?.messageId && message.role === 'assistant' &&
                message.execution.id === this.stream.executionId &&
                ['pending', 'streaming', 'paused-output-limit'].includes(message.execution.status)))
                this.stream = undefined;
            if (this.chatId && !snapshot.chats.some(chat => chat.id === this.chatId)) void this.select(undefined);
            if (!retainError) this.error = '';
            this.changed();
            if (this.eventRevision > snapshot.revision) void this.refresh(retainError);
        } catch (error) {
            if (!this.disposed && generation === this.generation && request === this.request) {
                this.error = String(error); this.changed();
            }
        }
    }

    async mutate(operation: ChatOperation): Promise<boolean> {
        if (!this.connection || !this.handle || !this.snapshot || this.pending ||
            this.running && operation.type !== 'set-settings' || this.disposed) return false;
        const generation = this.generation, connection = this.connection, handle = this.handle;
        const request = ++this.request;
        this.pending = true;
        this.error = '';
        this.changed();
        try {
            const snapshot = await connection.mutate({ projectHandle: handle,
                expectedRevision: this.snapshot.revision, operation,
                ...('chatId' in operation && this.lease?.chatId === operation.chatId ?
                    { leaseToken: this.lease.token } : {}) });
            if (this.disposed || generation !== this.generation || request !== this.request) return false;
            this.snapshot = snapshot;
            this.pending = false;
            if (operation.type === 'create-chat') {
                const selected = await this.select(operation.id);
                if (this.eventRevision > snapshot.revision) void this.refresh();
                return selected;
            }
            this.changed();
            if (this.eventRevision > snapshot.revision) void this.refresh();
            return true;
        } catch (error) {
            if (!this.disposed && generation === this.generation && request === this.request) {
                this.pending = false; this.error = String(error); this.changed();
                void this.refresh(true);
            }
            return false;
        }
    }

    async newChat(folderPath: ChatFolderPath): Promise<boolean> {
        return this.mutate({ type: 'create-chat', id: crypto.randomUUID(), folderPath });
    }
    async deleteChat(chatId: string): Promise<boolean> {
        if (this.mode !== 'select-chat') return false;
        await this.refresh();
        if (!this.snapshot?.chats.some(chat => chat.id === chatId)) return false;
        const deleted = await this.mutate({ type: 'delete-chat', chatId });
        if (deleted) await this.refresh();
        return deleted;
    }
    async setCommandMode(mode: ChatCommandMode): Promise<void> {
        const lease = this.lease;
        if (!lease || mode !== 'ask' && mode !== 'allow') return;
        try {
            await lease.connection.setCommandMode(lease.handle, lease.chatId, lease.token, mode);
            if (lease !== this.lease) return;
            this.commandMode = mode;
            if (mode === 'ask') this.pendingCommand = undefined;
            this.error = '';
        } catch (error) { if (lease === this.lease) this.error = String(error); }
        this.changed();
    }
    async decideCommand(allowOnce: boolean): Promise<void> {
        const lease = this.lease, pending = this.pendingCommand;
        if (!lease || !pending) return;
        try {
            await lease.connection.decideCommand(lease.handle, lease.chatId, lease.token, pending.id, allowOnce);
            if (lease === this.lease && this.pendingCommand?.id === pending.id) this.pendingCommand = undefined;
        } catch (error) { if (lease === this.lease) this.error = String(error); }
        this.changed();
    }
    get activePlanning(): PlanningSelection | undefined {
        return this.planningMode === 'pin' ? this.pinnedPlanning : this.workspace ? this.planning?.current(this.workspace) : undefined;
    }
    pinPlanning(): boolean {
        const selection = this.workspace && this.planning?.current(this.workspace);
        if (!selection) { this.error = 'Select Roadmap or a Planning Map first.'; this.changed(); return false; }
        this.pinnedPlanning = selection; this.planningMode = 'pin'; this.lastContext = undefined; this.error = ''; this.changed();
        return true;
    }
    followPlanning(): void { this.planningMode = 'follow'; this.pinnedPlanning = undefined; this.lastContext = undefined; this.error = ''; this.changed(); }
    restorePlanning(mode: 'follow' | 'pin', selection?: PlanningSelection, workspace?: string): void {
        if (mode === 'pin' && selection && selection.projectId && selection.id &&
            (selection.kind === 'roadmap-checkpoint' || selection.kind === 'roadmap' || selection.kind === 'planning-map')) {
            this.planningMode = 'pin'; this.pinnedPlanning = selection;
            if (workspace && this.workspace !== workspace) this.restoredPlanning = { workspace, selection };
        } else { this.restoredPlanning = undefined; this.followPlanning(); }
        this.changed();
    }
    private async turnContext(): Promise<ChatContextSelection[]> {
        // An explicit element selection defines the Roadmap scope for this turn.
        // The ambient Phase focus would otherwise add sibling Gates behind the chip.
        if (this.context.some(item => item.kind === 'roadmap' && item.elementKind)) return this.context;
        const selection = this.activePlanning;
        if (!selection || !this.planning || !this.workspace) return this.context;
        const current = await this.planning.resolve(this.workspace, selection, this.planningMode === 'pin');
        if (this.context.length >= 20) throw new Error('Too many context selections; remove one before adding the planning selection');
        // Keep the active planning identity ahead of optional attachments so a large file
        // cannot consume the budget needed for the selected, authority-bound checkpoint.
        return [current, ...this.context];
    }
    async runTurn(model?: ChatModelSelection, retryMessageId?: string,
        confirmHosted?: () => boolean, bridgeBranchIds?: string[],
        voice?: { utteranceId: string; content: string; contextToken: string; cancelled?: boolean }): Promise<boolean> {
        const lease = this.lease;
        if (!lease || this.running || this.pending || !this.chat ||
            !retryMessageId && !hasSendableChatDraft(voice?.content ?? this.draft)) return false;
        if (voice && (this.documentationRevision || this.promptStackRevision || this.promptDraftChip ||
            this.context.some(item => item.kind === 'roadmap' && item.elementKind))) {
            this.error = 'Finish or clear the protected review before sending Voice.';
            this.changed(); return false;
        }
        if (voice && voice.contextToken !== this.voiceContextToken()) return false;
        if (!retryMessageId && this.context.some(item => item.kind === 'roadmap' && item.elementKind) &&
            !/^\/roadmap(?=\s|$)/.test(this.draft)) {
            this.error = 'Selected Roadmap elements require /roadmap at the start of the message.';
            this.changed(); return false;
        }
        if (!retryMessageId && this.documentationRevision && !/^\/docs-review(?=\s|$)/u.test(this.draft)) {
            this.error = 'Selected documentation proposals require /docs-review at the start of the message.';
            this.changed(); return false;
        }
        if (!retryMessageId && this.promptStackRevision &&
            !(this.promptStackRevision.filePath ? this.draft.startsWith(
                `/gen-stack ${this.currentPromptStackProposal(this.promptStackRevision.proposalId,
                    this.promptStackRevision.digest)?.folder} continue Revise ${this.promptStackRevision.filePath}: `) :
                /^\/prompt-write(?=\s|$)/u.test(this.draft))) {
            this.error = 'Selected prompt proposal command changed. Select the current card again.';
            this.changed(); return false;
        }
        if (!retryMessageId && this.promptDraftChip) {
            const chip = this.promptDraftChip;
            const current = this.chat && currentPromptDraft(this.chat);
            const expected = chip.stage === 'assessment' ? 'plan' : 'write';
            const revising = chip.purpose === 'revise-assessment';
            if (!current || (revising ? current.state === 'review' || current.state === 'assessment' :
                current.state !== expected &&
                !(current.state === 'error' && current.recoveryStage === chip.stage)) ||
                current.identity.id !== chip.draftId ||
                (revising ? current.assessmentMessageId ?? current.stageMessageId : current.stageMessageId) !== chip.stageMessageId ||
                (revising ? current.assessmentRevision ?? current.stageRevision : current.stageRevision) !== chip.stageRevision ||
                current.identity.projectId !== chip.projectId ||
                current.identity.sourceFingerprint !== chip.sourceFingerprint ||
                current.identity.leaseDigest !== chip.leaseDigest ||
                !this.draft.startsWith(revising ? `/prompt-ass ${current.identity.slug} ` :
                    chip.stage === 'assessment' ? '/prompt-plan' : '/prompt-write')) {
                this.error = 'Prompt draft chip is stale. Remove it and select the current card.';
                this.changed(); return false;
            }
        }
        const content = voice?.content ?? this.draft;
        const generation = this.generation, chatId = this.chatId;
        let completed = false;
        this.running = true; this.runStartedAt = new Date().toISOString();
        this.outputLimitDecided = undefined;
        this.error = ''; this.stream = undefined; this.planningProgress = undefined;
        this.toolProgress = undefined;
        this.roadmapStage = undefined; this.roadmapStageError = undefined;
        this.endedRoadmapTurnId = undefined;
        this.planningProposal = undefined; this.planningProposalError = undefined;
        this.planningProposalErrorMessageId = undefined;
        if (!retryMessageId && chatId) this.transientUser = { chatId, content,
            previousIds: new Set(this.chat?.messages.filter(message => message.role === 'user').map(message => message.id)) };
        if (!retryMessageId && !voice) {
            const roadmapSkill = /^\/roadmap(?=\s|$)/u.test(content);
            this.draft = roadmapSkill ? '/roadmap ' : this.documentationRevision ? '/docs-review ' : '';
            if (roadmapSkill) this.autoRoadmapPrefix = false;
        }
        this.changed();
        try {
            const context = await this.turnContext();
            if (voice?.cancelled) throw new Error('Voice turn cancelled before submission');
            if (voice && voice.contextToken !== this.voiceContextToken())
                throw new Error('Chat context changed before Voice submission');
            const bridgeProposal = bridgeBranchIds ?
                this.planning?.bridge(this.workspace!, bridgeBranchIds) : undefined;
            if (generation !== this.generation || chatId !== this.chatId || lease !== this.lease)
                throw new Error('Chat changed while resolving planning selection');
            const request = { projectHandle: lease.handle, chatId: lease.chatId, leaseToken: lease.token,
                ...(model ? { selectedModel: model } : {}), context,
                ...(voice ? { input: { mode: 'voice' as const, utteranceId: voice.utteranceId } } : {}),
                ...(this.documentationRevision && !retryMessageId ?
                    { documentationRevision: this.documentationRevision } : {}),
                ...(this.promptStackRevision && !retryMessageId ?
                    { promptStackRevision: this.promptStackRevision } : {}),
                ...(this.promptDraftChip && !retryMessageId ?
                    { promptDraftTarget: this.promptDraftChip } : {}),
                ...(bridgeProposal ? { bridgeProposal } : {}),
                ...(retryMessageId ? { retryMessageId } : { content }) };
            let result;
            try { result = await lease.connection.runTurn(request); }
            catch (error) {
                if (!model && String(error).includes('Chat hosted egress confirmation required') && confirmHosted?.())
                    result = await lease.connection.runTurn({ ...request, hostedProjectDataAuthorized: true });
                else throw error;
            }
            if (generation !== this.generation || chatId !== this.chatId || lease !== this.lease)
                throw new Error('Chat changed during the turn');
            this.lastContext = result;
            this.planningProposal = result.proposal;
            if (result.roadmapFocus && this.workspace && this.planning) {
                const focused = await this.planning.focusRoadmap(this.workspace, result.roadmapFocus);
                if (this.planningMode === 'pin') this.pinnedPlanning = focused;
            }
            this.planningProposalError = result.proposalError;
            this.planningProposalErrorMessageId = result.proposalError ? result.proposal?.messageId : undefined;
            completed = true;
            if (!voice) this.context = [];
            if (!retryMessageId && this.documentationRevision) {
                this.documentationRevision = undefined;
                if (this.draft === '/docs-review ') this.draft = '';
            }
            if (!retryMessageId && this.promptStackRevision) this.promptStackRevision = undefined;
            if (!retryMessageId) this.promptDraftChip = undefined;
            if (!voice) this.autoRoadmapPrefix = false;
            return true;
        } catch (error) {
            if (!this.disposed && generation === this.generation && chatId === this.chatId) {
                this.error = String(error);
                this.changed();
            }
            return false;
        } finally {
            if (!this.disposed && generation === this.generation && chatId === this.chatId) {
                this.running = false; this.runStartedAt = undefined;
                this.roadmapStage = undefined; this.roadmapStageError = undefined;
                this.stream = undefined; this.planningProgress = undefined;
                this.pendingCommand = undefined;
                this.changed();
                await this.refresh(true);
                if (!completed && this.transientUser?.chatId === chatId) {
                    if (this.error && !retryMessageId && !voice) this.draft = content;
                    this.transientUser = undefined;
                    this.changed();
                }
            }
        }
    }
    async runVoiceTurn(owner: { workspace: string; chatId: string }, content: string,
        model: ChatModelSelection, contextToken = this.voiceContextToken(),
        confirmHosted?: () => boolean, ownerToken = this.voiceOwnerToken()): Promise<boolean> {
        const generation = this.generation, selection = this.selection, lease = this.lease;
        if (this.voiceRun) await this.voiceRun.promise;
        if (this.disposed || owner.workspace !== this.workspace || owner.chatId !== this.chatId ||
            this.mode !== 'chat' || this.running || this.pending || generation !== this.generation ||
            selection !== this.selection || lease !== this.lease || !lease ||
            ownerToken !== this.voiceOwnerToken() ||
            contextToken !== this.voiceContextToken()) return false;
        const voice = { utteranceId: crypto.randomUUID(), content, contextToken,
            cancelled: false };
        const promise = this.runTurn(model, undefined, confirmHosted, undefined, voice);
        const active = { owner, voice, lease, promise };
        this.voiceRun = active;
        try {
            const succeeded = await promise;
            if (succeeded && !voice.cancelled && this.lease === lease &&
                this.workspace === owner.workspace && this.chatId === owner.chatId) {
                const messages = this.chat?.messages ?? [];
                const index = messages.findIndex(message => message.role === 'user' && message.id === voice.utteranceId);
                const answer = index >= 0 ? messages[index + 1] : undefined;
                if (answer?.role === 'assistant' && answer.execution.status === 'complete')
                    this.voiceSpeech?.complete(voice.utteranceId, answer.content);
            }
            return succeeded;
        }
        finally { if (this.voiceRun === active) this.voiceRun = undefined; }
    }
    async cancelVoiceTurn(owner: { workspace: string; chatId: string }): Promise<void> {
        const active = this.voiceRun;
        if (active?.owner.workspace === owner.workspace && active.owner.chatId === owner.chatId &&
            active.lease === this.lease && this.running) {
            active.voice.cancelled = true;
            this.voiceSpeech?.stop(active.voice.utteranceId);
            await active.lease.connection.cancelTurn(active.lease.handle, active.lease.chatId,
                active.lease.token, active.voice.utteranceId).catch(() => {});
        }
    }
    async decidePlanningProposal(approve: boolean): Promise<void> {
        const lease = this.lease, proposal = this.planningProposal;
        if (!lease || !proposal || this.pending || this.running || proposal.chatId !== lease.chatId) return;
        this.pending = true; this.changed();
        this.planningProposalErrorMessageId = proposal.messageId;
        try {
            const result = await lease.connection.decidePlanningProposal(lease.handle, lease.chatId,
                lease.token, proposal.id, approve);
            this.planningDecision = { id: proposal.id, status: approve && result ? 'accepted' : 'rejected',
                changedIds: result?.changedIds ?? [] };
            this.planningProposal = undefined;
            this.planningProposalError = proposal.preview || proposal.publication ? undefined : approve && result ?
                `${isDraftPlanningAction(proposal.action.type) ? 'Accepted Roadmap draft' : 'Roadmap'} ` +
                `updated at revision ${result.revision}: ${result.changedIds.join(', ')}` : 'Planning proposal rejected';
        } catch (error) {
            this.planningDecision = { id: proposal.id, status: 'failed', changedIds: [] };
            this.planningProposal = undefined;
            this.planningProposalError = `Planning proposal was not applied: ${String(error)}. Refresh the selection for the next turn.`;
        } finally { this.pending = false; this.changed(); await this.refresh(true); }
    }
    async dismissDocumentationProposal(proposalId: string, decision: 'deny' | 'cancel'): Promise<void> {
        const lease = this.lease;
        if (!lease || !this.currentDocumentationProposal(proposalId) || this.pending || this.running) return;
        this.pending = true; this.changed();
        try {
            await lease.connection.dismissDocumentation(lease.handle, lease.chatId, lease.token, proposalId, decision);
        } catch (error) {
            this.planningProposalError = `Documentation decision failed: ${String(error)}`;
        } finally { this.pending = false; this.changed(); await this.refresh(true); }
    }
    async applyDocumentationProposal(proposalId: string, digest: string): Promise<void> {
        const lease = this.lease;
        if (!lease || !this.currentDocumentationProposal(proposalId, digest) || this.pending || this.running) return;
        this.pending = true; this.changed();
        try {
            const result = await lease.connection.applyDocumentation(lease.handle, lease.chatId, lease.token,
                proposalId, digest);
            this.planningProposalError = result.status === 'complete' ? undefined :
                `Documentation ${result.status}: ${result.paths.length} verified file(s).${result.diagnostic ? ` ${result.diagnostic}` : ''}`;
        } catch (error) {
            this.planningProposalError = `Documentation application needs review or recovery: ${String(error)}`;
        } finally { this.pending = false; this.changed(); await this.refresh(true); }
    }
    async recoverDocumentationProposal(proposalId: string): Promise<void> {
        const lease = this.lease;
        if (!lease || this.pending || this.running) return;
        this.pending = true; this.changed();
        try {
            const result = await lease.connection.recoverDocumentation(lease.handle, lease.chatId, lease.token, proposalId);
            this.planningProposalError = result.status === 'complete' ? undefined :
                `Documentation ${result.status}: ${result.paths.length} verified file(s).${result.diagnostic ? ` ${result.diagnostic}` : ''}`;
        } catch (error) { this.planningProposalError = `Documentation recovery unresolved: ${String(error)}`;
        } finally { this.pending = false; this.changed(); await this.refresh(true); }
    }
    /** Saved Chat is only a selector; the backend checks lease and source again. */
    currentDocumentationProposal(proposalId: string, digest?: string): ChatDocumentationProposal | undefined {
        const lease = this.lease;
        if (!lease || !this.workspace || lease.workspace !== this.workspace ||
            lease.chatId !== this.chatId || this.disposed) return undefined;
        const message = this.chat?.messages.find(item => item.role === 'assistant' &&
            item.planningActivity?.kind === 'documentation-proposal' &&
            item.planningActivity.status === 'pending' && item.planningActivity.proposalId === proposalId &&
            (!digest || item.planningActivity.documentProposal?.digest === digest));
        const proposal = message?.role === 'assistant' ? message.planningActivity?.documentProposal : undefined;
        return proposal?.id === proposalId && proposal.chatId === this.chatId &&
            proposal.messageId === message?.id && proposal.root === decodeURIComponent(new URL(this.workspace).pathname) ?
            proposal : undefined;
    }
    canDecideDocumentation(proposalId: string, digest: string): boolean {
        return !this.pending && !this.running && !!this.currentDocumentationProposal(proposalId, digest);
    }
    currentPromptStackProposal(proposalId: string, digest?: string): ChatPromptStackProposal | undefined {
        const lease = this.lease;
        if (!lease || !this.workspace || lease.workspace !== this.workspace ||
            lease.chatId !== this.chatId || this.disposed) return undefined;
        const message = this.chat?.messages.find(item => item.role === 'assistant' &&
            item.planningActivity?.kind === 'prompt-stack-proposal' &&
            item.planningActivity.status === 'pending' && item.planningActivity.proposalId === proposalId &&
            (!digest || item.planningActivity.promptStackProposal?.digest === digest));
        const proposal = message?.role === 'assistant' ? message.planningActivity?.promptStackProposal : undefined;
        return proposal?.id === proposalId && proposal.chatId === this.chatId &&
            proposal.messageId === message?.id && proposal.root === decodeURIComponent(new URL(this.workspace).pathname) ?
            proposal : undefined;
    }
    canDecidePromptStack(proposalId: string, digest: string): boolean {
        return !this.pending && !this.running && !!this.currentPromptStackProposal(proposalId, digest);
    }
    async inspectPromptStackProposal(proposalId: string, digest: string): Promise<{
        status: 'applicable' | 'stale'; projectRoot: string; proposal: ChatPromptStackProposal }> {
        const lease = this.lease, proposal = this.currentPromptStackProposal(proposalId, digest);
        if (!lease || !proposal || this.pending || this.running)
            throw new Error('Current prompt proposal is unavailable');
        const result = await lease.connection.inspectPromptStack(lease.handle, lease.chatId, lease.token,
            proposalId, digest);
        if (lease !== this.lease || this.currentPromptStackProposal(proposalId, digest) !== proposal ||
            result.projectRoot !== proposal.root || result.proposal.digest !== digest)
            throw new Error('Prompt proposal changed before opening review');
        return result;
    }
    async dismissPromptStackProposal(proposalId: string, digest: string): Promise<void> {
        const lease = this.lease;
        if (!lease || !this.canDecidePromptStack(proposalId, digest)) return;
        this.pending = true; this.changed();
        try { await lease.connection.dismissPromptStack(lease.handle, lease.chatId, lease.token, proposalId, digest); }
        catch (error) { this.planningProposalError = `Prompt rejection failed: ${String(error)}`; }
        finally { this.pending = false; this.changed(); await this.refresh(true); }
    }
    async publishPromptStackProposal(proposalId: string, digest: string): Promise<void> {
        const lease = this.lease;
        if (!lease || !this.canDecidePromptStack(proposalId, digest)) return;
        this.pending = true; this.changed();
        try { await lease.connection.publishPromptStack(lease.handle, lease.chatId, lease.token, proposalId, digest); }
        catch (error) { this.planningProposalError = `Prompt publication needs review: ${String(error)}`; }
        finally { this.pending = false; this.changed(); await this.refresh(true); }
    }
    async recoverPromptStackProposal(proposalId: string, digest: string): Promise<void> {
        const lease = this.lease;
        if (!lease || this.pending || this.running) return;
        this.pending = true; this.changed();
        try { await lease.connection.recoverPromptStack(lease.handle, lease.chatId, lease.token, proposalId, digest); }
        catch (error) { this.planningProposalError = `Prompt recovery unresolved: ${String(error)}`; }
        finally { this.pending = false; this.changed(); await this.refresh(true); }
    }
    async inspectDocumentationProposal(proposalId: string, digest: string): Promise<{
        status: 'applicable' | 'stale'; projectRoot: string; proposal: ChatDocumentationProposal }> {
        const lease = this.lease, proposal = this.currentDocumentationProposal(proposalId, digest);
        if (!lease || !proposal || this.pending || this.running)
            throw new Error('Current pending documentation proposal is unavailable');
        const candidate = await lease.connection.inspectDocumentation(lease.handle, lease.chatId, lease.token,
            proposalId, digest);
        if (lease !== this.lease || this.pending || this.running ||
            this.currentDocumentationProposal(proposalId, digest) !== proposal ||
            candidate.proposal.id !== proposalId || candidate.proposal.digest !== digest ||
            candidate.projectRoot !== proposal.root || candidate.proposal.chatId !== lease.chatId ||
            candidate.proposal.messageId !== proposal.messageId)
            throw new Error('Documentation proposal changed before opening review');
        return candidate;
    }
    async reviewNativeRoadmap(ids: string[], decision: 'apply' | 'reject'): Promise<void> {
        const lease = this.lease, proposal = this.planningProposal;
        if (!lease || !proposal?.operations || this.pending || this.running ||
            proposal.chatId !== lease.chatId) return;
        this.nativeRoadmapReview = undefined;
        this.pending = true; this.changed();
        try {
            const review = await lease.connection.reviewNativeRoadmap(lease.handle, lease.chatId,
                lease.token, proposal.id, ids, decision);
            if (lease !== this.lease || proposal !== this.planningProposal) return;
            this.nativeRoadmapReview = { proposalId: proposal.id, ids, decision, ...review };
        } catch (error) { this.planningProposalError = `Roadmap subset is unavailable: ${String(error)}`;
            this.planningProposalErrorMessageId = proposal.messageId;
        } finally { this.pending = false; this.changed(); }
    }
    async reviseNativeRoadmap(operationId: string, entityId: string,
        field: 'title' | 'objective' | 'purpose' | 'expectedResult', value: string): Promise<ChatPlanningProposal> {
        const lease = this.lease, proposal = this.planningProposal;
        if (!lease || !proposal?.operations || proposal.generation === undefined || this.pending || this.running ||
            proposal.chatId !== lease.chatId) throw new Error('Current Roadmap proposal is unavailable');
        this.pending = true; this.changed();
        try {
            const updated = await lease.connection.reviseNativeRoadmap(lease.handle, lease.chatId,
                lease.token, proposal.id, proposal.generation, operationId, entityId, field, value);
            if (lease !== this.lease || proposal !== this.planningProposal)
                throw new Error('Roadmap proposal changed while saving');
            this.planningProposal = updated;
            this.nativeRoadmapReview = undefined;
            this.planningProposalError = undefined;
            return updated;
        } finally { this.pending = false; this.changed(); }
    }
    async decideNativeRoadmap(): Promise<void> {
        const lease = this.lease, review = this.nativeRoadmapReview;
        if (!lease || !review || this.pending || this.running) return;
        this.pending = true; this.changed();
        try {
            const result = await lease.connection.decideNativeRoadmap(lease.handle, lease.chatId,
                lease.token, review.proposalId, review.ids, review.decision, review.token);
            if (lease !== this.lease) return;
            this.planningProposal = result.proposal;
            this.planningProposalError = undefined;
            this.planningProposalErrorMessageId = undefined;
        } catch (error) { this.planningProposalError = `Roadmap decision was not applied: ${String(error)}`;
            this.planningProposalErrorMessageId = this.planningProposal?.messageId;
        } finally { this.nativeRoadmapReview = undefined; this.pending = false; this.changed();
            await this.refresh(true); }
    }
    canViewPlanningProposal(id: string): boolean {
        return !!this.lease && this.lease.workspace === this.workspace && this.lease.chatId === this.chatId &&
            this.planningProposal?.id === id && this.planningProposal.chatId === this.chatId &&
            !!this.planningProposal.preview && this.planningProposal.revision >= 0 &&
            !this.pending && !this.running && !this.disposed;
    }
    setDraft(value: string): void {
        if (this.autoRoadmapPrefix && !/^\/roadmap(?=\s|$)/.test(value)) this.autoRoadmapPrefix = false;
        const fileRevisionPrefix = this.promptStackRevision?.filePath ?
            `/gen-stack ${this.currentPromptStackProposal(this.promptStackRevision.proposalId,
                this.promptStackRevision.digest)?.folder} continue Revise ${this.promptStackRevision.filePath}: ` : undefined;
        this.draft = this.documentationRevision && !/^\/docs-review(?=\s|$)/u.test(value) ?
            `/docs-review ${value.trimStart()}` :
            this.promptStackRevision && !(fileRevisionPrefix ? value.startsWith(fileRevisionPrefix) :
                /^\/prompt-write(?=\s|$)/u.test(value)) ?
                `${fileRevisionPrefix ?? '/prompt-write '}${value.trimStart()}` :
                value;
    }
    preparePromptDraft(stage: 'assessment' | 'plan'): boolean {
        const current = this.chat && currentPromptDraft(this.chat);
        if (!this.lease || !current || current.state !== (stage === 'assessment' ? 'plan' : 'write') &&
            !(current.state === 'error' && current.recoveryStage === stage) ||
            !current.stageMessageId || !current.stageRevision || this.running || this.pending) return false;
        const identity = current.identity;
        this.promptDraftChip = { draftId: identity.id, ownerUserMessageId: identity.userMessageId,
            stageMessageId: current.stageMessageId, stage, stageRevision: current.stageRevision,
            projectId: identity.projectId, sourceFingerprint: identity.sourceFingerprint,
            leaseDigest: identity.leaseDigest };
        this.draft = stage === 'assessment' ? '/prompt-plan ' : '/prompt-write ';
        this.error = ''; this.changed();
        return true;
    }
    prepareAssessmentRevision(): boolean {
        const current = this.chat && currentPromptDraft(this.chat);
        if (!this.lease || !current || this.running || this.pending ||
            ['assessment', 'review'].includes(current.state)) return false;
        const messageId = current.assessmentMessageId ??
            (current.state === 'plan' ? current.stageMessageId : undefined);
        const revision = current.assessmentRevision ??
            (current.state === 'plan' ? current.stageRevision : undefined);
        if (!messageId || !revision) return false;
        const identity = current.identity;
        this.promptDraftChip = { draftId: identity.id, ownerUserMessageId: identity.userMessageId,
            stageMessageId: messageId, stage: 'assessment', stageRevision: revision,
            projectId: identity.projectId, sourceFingerprint: identity.sourceFingerprint,
            leaseDigest: identity.leaseDigest, purpose: 'revise-assessment' };
        this.draft = `/prompt-ass ${identity.slug} `;
        this.error = ''; this.changed();
        return true;
    }
    async decideAssessmentRevision(messageId: string, digest: string,
        decision: 'accept' | 'reject'): Promise<void> {
        const lease = this.lease;
        if (!lease || this.running || this.pending) return;
        this.pending = true; this.changed();
        try {
            await lease.connection.decidePromptAssessmentRevision(lease.handle, lease.chatId,
                lease.token, messageId, digest, decision);
            await this.refresh(true);
        } catch (error) { this.error = String(error); }
        finally { this.pending = false; this.changed(); }
    }
    removePromptDraftChip(): void { this.promptDraftChip = undefined; this.changed(); }
    prepareDocumentationRevision(proposalId: string, digest: string): boolean {
        if (!this.lease || this.running || this.pending || !this.currentDocumentationProposal(proposalId, digest)) return false;
        const message = this.chat?.messages.find(item => item.role === 'assistant' &&
            item.planningActivity?.kind === 'documentation-proposal' &&
            item.planningActivity.proposalId === proposalId &&
            item.planningActivity.documentProposal?.digest === digest &&
            item.planningActivity.status === 'pending');
        const proposal = message?.role === 'assistant' ? message.planningActivity?.documentProposal : undefined;
        if (!proposal || proposal.chatId !== this.chatId) return false;
        if (this.draft.trim() && !this.documentationRevision && this.previousDocumentationDraft === undefined)
            this.previousDocumentationDraft = this.draft;
        this.documentationRevision = { proposalId, revision: proposal.proposalRevision ?? 1, digest };
        this.draft = '/docs-review ';
        this.changed();
        return true;
    }
    preparePromptStackRevision(proposalId: string, digest: string, filePath?: string): boolean {
        const proposal = this.currentPromptStackProposal(proposalId, digest);
        if (!proposal || !this.canDecidePromptStack(proposalId, digest)) return false;
        const selectedFile = filePath && proposal.files.find(file => file.path === filePath);
        if (filePath && (proposal.domain !== 'direct-prompt' || !selectedFile ||
            !/\/P[1-9]\d*-[a-z0-9-]+\.txt$/u.test(filePath))) return false;
        if (this.draft.trim() && !this.promptStackRevision && this.previousPromptStackDraft === undefined)
            this.previousPromptStackDraft = this.draft;
        this.promptStackRevision = { proposalId, revision: proposal.revision, digest,
            ...(selectedFile ? { filePath: selectedFile.path, fileHash: selectedFile.afterHash } : {}) };
        this.draft = selectedFile ? `/gen-stack ${proposal.folder} continue Revise ${selectedFile.path}: ` : '/prompt-write ';
        this.changed();
        return true;
    }
    restoreDocumentationDraft(): void {
        this.documentationRevision = undefined;
        if (this.previousDocumentationDraft !== undefined) this.draft = this.previousDocumentationDraft;
        this.previousDocumentationDraft = undefined;
        this.changed();
    }
    prefillRoadmapGeneration(): void {
        this.setDraft('/gen-roadmap ');
        this.changed();
    }
    addRoadmapElements(selections: ChatContextSelection[]): void {
        if (!selections.length || selections.some(item => item.kind !== 'roadmap' || !item.elementKind ||
            !item.projectId || !Number.isSafeInteger(item.ownerRevision)))
            throw new Error('Invalid Roadmap element selection');
        const source = selections[0];
        if (selections.some(item => item.projectId !== source.projectId ||
            item.ownerRevision !== source.ownerRevision || item.sourceHash !== source.sourceHash ||
            item.draftHandle !== source.draftHandle || item.draftRevision !== source.draftRevision))
            throw new Error('Mixed Roadmap selection sources');
        if (this.context.some(item => item.kind === 'roadmap' && item.elementKind &&
            (item.projectId !== source.projectId || item.ownerRevision !== source.ownerRevision ||
                item.sourceHash !== source.sourceHash || item.draftHandle !== source.draftHandle ||
                item.draftRevision !== source.draftRevision)))
            this.context = this.context.filter(item => item.kind !== 'roadmap' || !item.elementKind);
        const existing = new Set(this.context.filter(item => item.kind === 'roadmap' && item.elementKind)
            .map(item => `${item.elementKind}:${item.id}`));
        const fresh = selections.filter(item => !existing.has(`${item.elementKind}:${item.id}`));
        if (new Set(fresh.map(item => `${item.elementKind}:${item.id}`)).size !== fresh.length ||
            this.context.length + fresh.length > 20) throw new Error('Too many or duplicate context selections');
        if (fresh.length && !existing.size && /^\/[a-z0-9-]+(?=\s|$)/i.test(this.draft) &&
            !/^\/roadmap(?=\s|$)/.test(this.draft))
            throw new Error('Remove the conflicting slash command before attaching Roadmap elements');
        for (const item of fresh) this.addContext(item);
    }
    addContext(selection: ChatContextSelection): void {
        if (this.context.length >= 20) throw new Error('Too many context selections');
        if (this.context.some(item => item.kind === selection.kind && item.id === selection.id &&
            item.elementKind === selection.elementKind &&
            item.messageId === selection.messageId && item.start === selection.start && item.end === selection.end &&
            item.text === selection.text &&
            item.ownerRevision === selection.ownerRevision && item.sourceHash === selection.sourceHash &&
            item.draftHandle === selection.draftHandle && item.draftRevision === selection.draftRevision)) return;
        if (selection.kind === 'roadmap' && selection.elementKind &&
            !this.context.some(item => item.kind === 'roadmap' && item.elementKind)) {
            if (/^\/[a-z0-9-]+(?=\s|$)/i.test(this.draft) && !/^\/roadmap(?=\s|$)/.test(this.draft))
                throw new Error('Remove the conflicting slash command before attaching Roadmap elements');
            if (!/^\/roadmap(?=\s|$)/.test(this.draft)) {
                this.draft = `/roadmap ${this.draft}`;
                this.autoRoadmapPrefix = true;
            }
        }
        this.context.push(selection); this.lastContext = undefined; this.changed();
    }
    removeContext(index: number): void {
        this.context.splice(index, 1);
        if (!this.context.some(item => item.kind === 'roadmap' && item.elementKind) && this.autoRoadmapPrefix) {
            if (/^\/roadmap(?=\s|$)/.test(this.draft)) this.draft = this.draft.replace(/^\/roadmap(?:\s|$)/, '');
            this.autoRoadmapPrefix = false;
        }
        this.lastContext = undefined; this.changed();
    }
    clearContext(): void {
        while (this.context.length) this.removeContext(this.context.length - 1);
    }
    async previewContext(model: ChatModelSelection): Promise<void> {
        const lease = this.lease;
        if (!lease) throw new Error('Chat unavailable');
        const generation = this.generation, chatId = this.chatId, planningGeneration = this.planningGeneration;
        const context = await this.turnContext();
        if (generation !== this.generation || chatId !== this.chatId || lease !== this.lease)
            throw new Error('Chat changed while resolving planning selection');
        const preview = await lease.connection.previewContext({ projectHandle: lease.handle, chatId: lease.chatId,
            selectedModel: model, content: this.draft, context });
        if (generation === this.generation && chatId === this.chatId && lease === this.lease &&
            planningGeneration === this.planningGeneration) {
            this.lastContext = preview; this.changed();
        }
    }
    async searchSaved(query: string): Promise<ChatSearchHit[]> {
        const lease = this.lease;
        if (!lease || !this.chat?.settings.context.savedChatSearch) throw new Error('Saved Chat search disabled');
        return lease.connection.search({ projectHandle: lease.handle, query, limit: 10, excludeChatId: lease.chatId });
    }
    async cancel(): Promise<void> {
        const lease = this.lease;
        if (lease && this.running) {
            const target = this.outputLimitDecisionTarget;
            if (target) { this.outputLimitDecided = JSON.stringify(target); this.changed(); }
            await lease.connection.cancelTurn(lease.handle, lease.chatId, lease.token).catch(() => {});
        }
    }
    async decideOutputLimit(decision: 'stop' | 'continue'): Promise<boolean> {
        const lease = this.lease;
        const target = this.outputLimitDecisionTarget;
        if (!lease || !target || this.outputLimitDecisionPending || this.disposed ||
            lease.chatId !== this.chatId || lease.workspace !== this.workspace) return false;
        const owner = {};
        this.outputLimitDecisionOwner = owner;
        this.outputLimitDecisionPending = true;
        this.changed();
        try {
            await lease.connection.decideOutputLimit(lease.handle, lease.chatId, lease.token,
                target.messageId, target.executionId, target.segment, target.cursor, decision);
            if (this.lease === lease) this.outputLimitDecided = JSON.stringify(target);
            return true;
        } catch (error) {
            if (this.lease === lease && !this.disposed) {
                this.error = `Generation-limit decision unavailable: ${String(error)}`;
                await this.refresh(true);
            }
            return false;
        } finally {
            if (this.outputLimitDecisionOwner === owner) {
                this.outputLimitDecisionOwner = undefined;
                this.outputLimitDecisionPending = false;
                if (!this.disposed) this.changed();
            }
        }
    }
    async newFolder(parent: ChatFolderPath, name: string): Promise<boolean> {
        try { return this.mutate({ type: 'create-folder', path: joinChatFolderPath(parent, name) }); }
        catch (error) { this.error = String(error); this.changed(); return false; }
    }
    dispose(): void {
        this.clearRestoreRetry();
        if (this.disposed) return;
        this.disposed = true;
        this.planningListener?.dispose();
        ++this.generation; ++this.request;
        ++this.selection;
        const connection = this.connection;
        void (async () => { await this.leave(); await Promise.allSettled([...this.selections]); })().finally(() => {
            connection?.setClient(undefined);
            if (connection) void Promise.resolve(connection.dispose()).catch(() => {});
        });
        this.connection = undefined;
    }
}
