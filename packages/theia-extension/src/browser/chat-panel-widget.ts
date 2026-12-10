import { BaseWidget, codicon } from '@theia/core/lib/browser/widgets/widget';
import { ApplicationShell, type StatefulWidget } from '@theia/core/lib/browser';
import type { Message } from '@lumino/messaging';
import { SingleTextInputDialog } from '@theia/core/lib/browser/dialogs';
import { Emitter, type Event } from '@theia/core/lib/common';
import { WorkspaceService } from '@theia/workspace/lib/browser/workspace-service';
import { ConnectionStatus, type ConnectionStatusService } from '@theia/core/lib/browser/connection-status-service';
import { EditorManager } from '@theia/editor/lib/browser/editor-manager';
import URI from '@theia/core/lib/common/uri';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { FileDialogService } from '@theia/filesystem/lib/browser/file-dialog/file-dialog-service';
import type { MarkdownRenderer } from '@theia/core/lib/browser/markdown-rendering/markdown-renderer';
import type { ChatOperation } from '@dope/chat/lib/service';
import type { ChatSkill, ChatSkillChange } from '@dope/chat/lib/service';
import { CHAT_COLORS, type ChatSettings, type ChatModelSelection, type ChatAssistantMessage,
    type ChatDocumentationProposal, type ChatPromptStackProposal, type ChatProposalProgress } from '@dope/chat';
import type { ChatContextSelection, ChatEvent, ChatPlanningProposal } from '@dope/chat/lib/service';
import { SoftwareMapController } from './software-map-controller';
import type { ModelConnectionsService, ModelConnectionsSnapshot } from '@dope/contracts/lib/model-connections-service';
import type { VoiceService } from '@dope/contracts/lib/voice-service';
import { dictationDraftForChat, normalizeVoiceHotkey, updateVoiceKeys, voiceComposerStatus, VoiceHoldController, VoiceRecording } from './voice-recording';
import { VoicePlayback } from './voice-playback';
import { AICenterContribution } from './ai-center-contribution';
import { ChatOpenOwners, ChatPanelController, chatTree } from './chat-panel-controller';
import type { ChatConnection, ChatTree } from './chat-panel-controller';
import { ChatScrollFollow, ChatTranscriptDrag, LiveAnswerRevealBuffer, LiveAnswerUpdateBatcher, animateChatToLatest, canDragChatTranscript, chatResponseCopyText, chatTranscriptCopyText, chatDiagnosticCopyText, chatActivityPresentation, chatStreamingActivityPresentation, chatToolCallLabel, chatLauncherIds, workLauncherIds, chatPanelWidgetId, panelModule, planningActivityPresentation, planningOutcome, documentationReviewDisplayText, documentationDiscoveryFileUri, proposalCardPlacement, implementationPlanAnswer, isDraftPlanningAction, isInlineRoadmapProposal, liveAnswerSource, nativeRoadmapCardStatus, resizeChatInput, resolveChatModel, shouldSendChatInput, hasSendableChatDraft, currentPromptDraft, type ChatActivityDisplay, type ChatPanelOptions } from './chat-panel-presentation';
import { ChatCopyContextMenu } from './chat-copy-context-menu';
import { renderUntrustedMessageMarkdown } from './untrusted-message-markdown';
import { fadeInNewAnswerText } from './live-answer-fade';
import { readSharedPanelLayout, SharedPanelState, WorkOpenOwners } from './shared-panel-state';
import type { WorkSelection } from './shared-panel-state';
import { WorkSelectionController, compactWorkTitle, directBatchRevertPaths, workManualGateReady, workReviewCanAccept, workReviewState, workRows, workRunOverview, workTitle } from './work-selection-controller';
import { WorkSelectionNavigator } from './work-selection-navigator';
import { WorkListOrganization, workRowKey, type WorkTree } from './work-list-organization';
import type { WorkRow } from './work-selection-controller';
import { restoreWorkScroll, workDisclosureKeydown } from './work-transcript-presentation';
import { patchWorkTranscript, reuseWorkTranscript } from './work-panel-update';
import { WorkTranscriptReveal, lockedWorkMode, renderWorkConversation, workComposerMode, workSegmentReviewEnabled,
    workTurnDisplay } from './work-conversation-presentation';
import { formatRunElapsed, formatRunElapsedCompact } from './run-elapsed';
import type { AgentRuntimeService } from '@dope/contracts/lib/agent-runtime-service';
import type { AgentRun, AgentTask, WorkSession } from '@dope/agent-core';
import type { AIRegistryService } from '@dope/contracts/lib/ai-registry-service';
import type { AIRolePolicyService } from '@dope/contracts/lib/ai-role-policy-service';
import { EFFECT_KINDS, resolveWorkTools, workToolCatalogFor, verifiedNoEffectWorkSegment } from '@dope/agent-core';
import type { WorkToolId } from '@dope/agent-core/lib/work-tool-selection';
import { WorkToolPreferences, WORK_TOOL_PREFERENCES_KEY, hasApprovedWorkCommand, workToolFilters } from './work-tool-preferences';
import { AgentRunController } from './agent-run-controller';
import type { HistoryFocusTarget } from '@dope/contracts/lib/history';
import { panelFocusTarget } from './history-focus-target';
import type { ChatPlanningSelection, PlanningSelection } from './chat-planning-selection';
import { ReasoningRevealBuffer } from './reasoning-reveal';
import type { ReasoningDisplayMode } from './reasoning-reveal';
import { copyChatText } from './chat-copy-text';

function appendSkillText(target: HTMLElement, content: string,
    skill: { name: string; title?: string; description?: string }): void {
    const command = `/${skill.name}`;
    if (!content.startsWith(command) || content.length > command.length && !/\s/.test(content[command.length])) {
        target.textContent = content; return;
    }
    const token = document.createElement('span'); token.className = 'dope-chat-skill-token';
    token.textContent = command;
    const detail = `${skill.title || skill.name} — ${skill.description || 'Skill used for this turn'}`;
    token.dataset.skillDetail = detail;
    target.append(token, document.createTextNode(content.slice(command.length)));
}

export class ChatPanelWidget extends BaseWidget implements StatefulWidget {
    private readonly copyMenu = new ChatCopyContextMenu();
    private readonly copyFeedbackTimers = new WeakMap<HTMLElement, {
        timer: ReturnType<typeof setTimeout>; label: string | null; title: string | null }>();
    private static readonly toolbarChanged = new Emitter<void>();
    static readonly onDidChangeToolbar = ChatPanelWidget.toolbarChanged.event;
    readonly controller: ChatPanelController;
    readonly panel: SharedPanelState;
    readonly workController?: WorkSelectionController;
    readonly directController?: AgentRunController;
    private readonly workTools = new WorkToolPreferences(window.localStorage);
    private readonly workToolFilter = new Map<string, string>();
    private readonly workToolsStorageChanged = (event: StorageEvent) => {
        if (event.key === WORK_TOOL_PREFERENCES_KEY && this.panel.mode === 'work') this.render();
    };
    private composingWork = false;
    get isPreparingWork(): boolean { return this.panel.mode === 'work' && this.composingWork && !this.panel.work; }
    private workStartingPrompt?: string;
    private workStartAttempt = 0;
    private workMessageDraft = '';
    private workSteerOpen = false;
    private workChangesOpen = false;
    private workChangesError = '';
    private workRefreshTimer?: ReturnType<typeof setTimeout>;
    private readonly workList = new WorkListOrganization(window.localStorage);
    private workListProject = '';
    private readonly openWorkFolders = new Set<string>();
    private workListDrag?: { kind: 'item' | 'folder'; id: string };
    private workFolderCreateOpen = false;
    private workFolderCreateDraft = '';
    private workFolderCreateError = '';
    private workNewParent = '';
    private composerResizeObserver?: ResizeObserver;
    private voiceRecording?: VoiceRecording;
    private voicePlayback?: VoicePlayback;
    private voicePlaybackStatus = '';
    private voiceHold?: VoiceHoldController;
    private voiceMode = false;
    private voiceHotkeyCapture?: AbortController;
    private voiceHotkey = normalizeVoiceHotkey(window.localStorage.getItem('dope.voiceHotkey'));
    private voiceOwner?: { workspace: string; chatId: string };
    private voiceReleaseOwner?: { workspace: string; chatId: string };
    private voiceReleaseContext?: string;
    private voiceReleaseToken?: string;
    private voiceReleaseModel?: ChatModelSelection;
    private interactiveRenderPending = false;
    private selectChangeInProgress = false;
    private toolbarState = '';
    get canCreateWorkFromToolbar(): boolean {
        return this.panel.mode === 'work' && !this.panel.work && !this.composingWork &&
            !!this.workController?.handle && !this.backendOffline && !this.workAttachmentError;
    }
    get canShowWorkListActions(): boolean {
        return this.panel.mode === 'work' && !this.panel.work && !this.composingWork && !!this.workController?.handle;
    }
    get canBackToWorkList(): boolean { return this.panel.mode === 'work' && (this.composingWork || !!this.panel.work); }
    get canRefreshSelectedWork(): boolean {
        return this.panel.mode === 'work' && !!this.panel.work && !!this.workController?.handle;
    }
    refreshSelectedWork(): void {
        if (!this.canRefreshSelectedWork) return;
        const work = this.panel.work!, controller = this.workController!;
        if (work.kind === 'sequence') {
            void controller.phase.refresh(); void controller.refresh();
        } else if (work.kind === 'task') {
            void controller.phase.refresh().then(() => controller.select(work));
        } else void controller.select(work);
    }
    get canOpenWorkDetails(): boolean {
        return this.panel.mode === 'work' && this.panel.work?.kind === 'run' &&
            this.panel.work.id === this.workController?.selectedRun?.id;
    }
    get canOpenWorkSettings(): boolean { return this.canOpenWorkDetails; }
    get isWorkSettingsOpen(): boolean { return this.canOpenWorkSettings && this.workSettingsOpen; }
    toggleWorkSettings(): void {
        if (!this.canOpenWorkSettings) return;
        if (this.workSettingsOpen) { this.closeWorkSettings(); return; }
        this.workDetailsOpen = false;
        this.workSettingsOpen = true;
        this.workSettingsEntering = true;
        this.render();
    }
    private closeWorkSettings(): void {
        if (this.workSettingsClosing) return;
        this.workSettingsClosing = true;
        const finish = () => {
            if (!this.workSettingsClosing) return;
            this.workSettingsClosing = false;
            this.workSettingsOpen = false;
            this.workSettingsEntering = false;
            if (this.content.contains(document.activeElement)) this.node.focus({ preventScroll: true });
            this.render();
        };
        const overlay = this.content.querySelector<HTMLElement>('.dope-work-display-settings');
        if (!overlay || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
        this.content.querySelector<HTMLElement>('.dope-chat-settings-backdrop')?.animate(
            [{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: 'ease-in', fill: 'forwards' });
        void overlay.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }],
            { duration: 140, easing: 'ease-in', fill: 'forwards' }).finished.then(finish, finish);
    }
    toggleWorkDetails(): void {
        if (!this.canOpenWorkDetails) return;
        if (!this.workDetailsOpen) this.workSettingsOpen = false;
        this.workDetailsOpen = !this.workDetailsOpen;
        this.render();
    }
    newWorkFromToolbar(): void {
        if (!this.canCreateWorkFromToolbar) return;
        this.prepareNewWork('');
    }
    private prepareNewWork(parent: string): void {
        this.directController?.prepareNewWork();
        this.workNewParent = parent; this.composingWork = true; this.render();
    }
    newWorkFolderFromToolbar(): void {
        if (!this.canShowWorkListActions) return;
        this.workFolderCreateOpen = !this.workFolderCreateOpen;
        this.workFolderCreateDraft = '';
        this.workFolderCreateError = '';
        this.render();
        this.content.querySelector<HTMLInputElement>('.dope-chat-new-folder-input')?.focus();
    }
    openWorkAICenterFromToolbar(): void {
        if (this.canShowWorkListActions) void this.aiCenter?.openFromWork(this.id);
    }
    backToWorkList(): void {
        if (!this.canBackToWorkList) return;
        ++this.workStartAttempt;
        this.workStartingPrompt = undefined;
        if (this.panel.work) void this.selectWork();
        else { this.composingWork = false;
            if (this.directController) this.directController.forkedFromRunId = undefined;
            this.render(); }
    }
    get canBackToChats(): boolean { return this.panel.mode === 'chat' && this.controller.mode === 'chat'; }
    get canShowChatSelectorActions(): boolean { return this.panel.mode === 'chat' && this.controller.mode === 'select-chat'; }
    get canUseChatSelectorActions(): boolean {
        return this.canShowChatSelectorActions && !!this.controller.snapshot && !this.controller.pending;
    }
    newChatFromToolbar(): void {
        if (this.canUseChatSelectorActions) void this.controller.newChat('');
    }
    newFolderFromToolbar(): void {
        if (!this.canUseChatSelectorActions) return;
        this.folderCreateOpen = !this.folderCreateOpen;
        this.folderCreateDraft = '';
        this.folderCreateError = '';
        this.render();
        this.content.querySelector<HTMLInputElement>('.dope-chat-new-folder-input')?.focus();
    }
    private async createFolderInline(): Promise<void> {
        const name = this.folderCreateDraft.trim();
        if (!name || !this.canUseChatSelectorActions) return;
        if (await this.controller.newFolder('', name)) {
            this.folderCreateOpen = false;
            this.folderCreateDraft = '';
            this.folderCreateError = '';
        } else {
            this.folderCreateError = this.controller.error ?? 'Could not create folder.';
        }
        this.render();
        if (this.folderCreateOpen) this.content.querySelector<HTMLInputElement>('.dope-chat-new-folder-input')?.focus();
    }
    toggleSkillsFromToolbar(): void {
        if (!this.canShowChatSelectorActions) return;
        if (this.skillsOpen) this.closeSkills();
        else this.openSkills();
    }
    openAICenterFromToolbar(): void {
        if (this.canShowChatSelectorActions) void this.aiCenter?.openFromChat(this.id);
    }
    backToChats(): void { if (this.canBackToChats) this.controller.select(undefined); }
    get canCopyTranscript(): boolean { return this.canBackToChats && !!this.controller.chat?.messages.length; }
    get canOpenChatSettings(): boolean { return this.canBackToChats && !!this.controller.chat; }
    get isChatSettingsOpen(): boolean { return this.canOpenChatSettings && this.settingsOpen; }
    async copyWholeTranscript(): Promise<void> {
        const chat = this.controller.chat;
        if (!this.canCopyTranscript || !chat) return;
        const button = document.getElementById('dope.chat.copyTranscript');
        try {
            await copyChatText(chatTranscriptCopyText(chat, this.controller.stream,
                this.controller.transientUser?.chatId === chat.id ? this.controller.transientUser : undefined));
            if (button) this.flashCopyFeedback(button, 'Copied.');
        } catch { if (button) this.flashCopyFeedback(button, 'Copy failed.'); }
    }
    openTranscriptCopyMenu(anchor: HTMLElement): void {
        this.copyMenu.open(anchor, () => {
            const chat = this.controller.chat;
            return chat && this.canCopyTranscript ? chatDiagnosticCopyText(chat, { transcript: true }, this.controller.stream) : undefined;
        }, copyChatText, message => this.flashCopyFeedback(anchor, message));
    }
    private bindDiagnosticCopy(button: HTMLButtonElement, message: ChatAssistantMessage): void {
        this.copyMenu.bind(button, () => {
            const chat = this.controller.chat;
            return chat && chat.messages.some(item => item.id === message.id && item.role === 'assistant' &&
                item.execution.id === message.execution.id) ?
                chatDiagnosticCopyText(chat, { messageId: message.id }, this.controller.stream) : undefined;
        }, copyChatText, feedback => this.flashCopyFeedback(button, feedback));
    }
    private flashCopyFeedback(button: HTMLElement, message: string): void {
        const previous = this.copyFeedbackTimers.get(button);
        if (previous) clearTimeout(previous.timer);
        const label = previous ? previous.label : button.getAttribute('aria-label');
        const title = previous ? previous.title : button.getAttribute('title');
        button.dataset.copyFeedback = message;
        button.setAttribute('aria-label', message);
        button.setAttribute('title', message);
        const timer = setTimeout(() => {
            delete button.dataset.copyFeedback;
            if (label === null) button.removeAttribute('aria-label');
            else button.setAttribute('aria-label', label);
            if (title === null) button.removeAttribute('title');
            else button.setAttribute('title', title);
            this.copyFeedbackTimers.delete(button);
        }, 2000);
        this.copyFeedbackTimers.set(button, { timer, label, title });
    }
    toggleChatSettings(): void {
        const chat = this.controller.chat;
        if (!this.canOpenChatSettings || !chat) return;
        if (this.settingsOpen) { this.closeChatSettings(); return; }
        this.settingsOpen = true;
        this.settingsEntering = true;
        this.settingsDraft = structuredClone(chat.settings);
        this.settingsChatId = chat.id;
        this.render();
    }
    private skillsOpen = false;
    private skillFormOpen = false;
    private skills?: ChatSkill[];
    private skillsLoading = false;
    private skillEditId?: string;
    private skillName = '';
    private skillTitle = '';
    private skillDescription = '';
    private skillBody = '';
    private skillError = '';
    private async loadSkills(): Promise<void> {
        if (this.skillsLoading) return;
        this.skillsLoading = true;
        try { this.skills = await this.controller.listSkills(); this.skillError = ''; }
        catch (error) { this.skillError = String(error); }
        finally { this.skillsLoading = false; this.render(); }
    }
    private async changeSkill(change: ChatSkillChange): Promise<void> {
        try {
            this.skills = await this.controller.changeSkill(change);
            this.skillError = ''; this.skillEditId = undefined;
            this.skillName = ''; this.skillTitle = ''; this.skillDescription = ''; this.skillBody = '';
            this.skillFormOpen = false;
        } catch (error) { this.skillError = String(error); }
        this.render();
    }
    private openSkills(): void {
        this.skillsOpen = true;
        if (this.controller.mode === 'chat') this.controller.select(undefined);
        if (!this.skills && !this.skillsLoading) void this.loadSkills();
        this.render();
    }
    private closeSkills(): void {
        this.skillsOpen = false; this.skillFormOpen = false; this.skillEditId = undefined; this.skillError = '';
        this.render();
    }
    private settingsEntering = false;
    private settingsClosing = false;
    private closeChatSettings(): void {
        if (this.settingsClosing) return;
        this.settingsClosing = true;
        const finish = () => {
            if (!this.settingsClosing) return;
            this.settingsClosing = false;
            this.settingsOpen = false;
            this.settingsEntering = false;
            this.settingsDraft = undefined;
            this.render();
        };
        const overlay = this.content.querySelector<HTMLElement>('.dope-chat-settings-overlay');
        if (!overlay || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { finish(); return; }
        const backdrop = this.content.querySelector<HTMLElement>('.dope-chat-settings-backdrop');
        backdrop?.animate([{ opacity: 1 }, { opacity: 0 }],
            { duration: 140, easing: 'ease-in', fill: 'forwards' });
        void overlay.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }],
            { duration: 140, easing: 'ease-in', fill: 'forwards' }).finished.then(finish, finish);
    }
    private viewedProposal?: { uri: string; chatId: string; id: string; proposal: ChatPlanningProposal };
    private autoPreviewTurn?: { uri: string; chatId: string };
    private readonly autoPreviewedProposals = new Set<string>();
    private readonly openPlanningActivities = new Set<string>();
    private readonly openResponseInfo = new Set<string>();
    private readonly activityExpansion = new Map<string, boolean>();
    private readonly activityAutoCollapsed = new Set<string>();
    private liveReasoning?: { key: string; body: HTMLElement; runs: Array<{
        kind: 'thinking' | 'provisional' | 'tool'; raw: string; node: HTMLElement;
        buffer?: ReasoningRevealBuffer }> };
    private readonly answerBatcher = new LiveAnswerUpdateBatcher(() => {
        const before = this.liveAnswerReveal.current();
        if (!this.updateLiveStreamAnswer()) this.render();
        if (this.liveAnswerReveal.pending() && this.liveAnswerReveal.current() !== before)
            this.answerBatcher.request();
    });
    private readonly liveAnswerReveal = new LiveAnswerRevealBuffer();
    private liveAnswerVisible?: { key: string; text: string };
    private promptStacksOnly = false;
    private readonly workSectionsOpen = { stacks: false };
    private readonly openChatFolders = new Set<string>();
    private folderCreateOpen = false;
    private folderCreateDraft = '';
    private folderCreateError = '';
    private lastWorkSelection?: WorkSelection;
    private readonly rootsListener;
    private readonly connectionListener;
    private readonly modelsListener;
    private readonly planningListener;
    private readonly status = document.createElement('p');
    private module: 'chat' | 'work';
    get moduleKind(): 'chat' | 'work' { return this.module; }
    historyFocusTarget(projectUri?: string): HistoryFocusTarget | undefined {
        return panelFocusTarget({ module: this.module, projectUri, panelWorkspace: this.panel.workspace,
            chatWorkspace: this.controller.workspace, chatId: this.controller.chatId,
            workProject: this.workController?.project, work: this.panel.work });
    }
    private readonly content = document.createElement('div');
    private workspaceRequest = 0;
    private initialAttach: Promise<void> = Promise.resolve();
    private workReconnect?: Promise<void>;
    private backendOffline = false;
    private workspaceAttachFailed = false;
    private workspaceRootCount?: number;
    private workAttachmentError = false;
    private workAttachTimer?: ReturnType<typeof setTimeout>;
    private reconnectProbe?: ReturnType<typeof setInterval>;
    private elapsedTicker?: ReturnType<typeof setInterval>;
    private probingBackend = false;
    private workNavigator?: WorkSelectionNavigator;
    private modelsRequest = 0;
    private models: ModelConnectionsSnapshot = { connections: [] };
    private settingsOpen = false;
    private settingsDraft?: ChatSettings;
    private settingsChatId?: string;
    private titleEditingChatId?: string;
    private titleDraft = '';
    private titleEditingWorkKey?: string;
    private workTitleDraft = '';
    private readonly scrollFollow = new ChatScrollFollow();
    private readonly transcriptDrag = new ChatTranscriptDrag();
    private readonly workFollow = new ChatScrollFollow();
    private readonly workDrag = new ChatTranscriptDrag();
    private workPointerId?: number;
    private workScrollKey?: string;
    private readonly workReveal = new WorkTranscriptReveal();
    private workDisplayMode: ReasoningDisplayMode = 'paragraphs';
    private workFadeIn = true;
    private workRevealTimer?: ReturnType<typeof setTimeout>;
    private workSelectionChanged = false;
    private workDetailsOpen = false;
    private workSettingsOpen = false;
    private workSettingsEntering = false;
    private workSettingsClosing = false;
    private workScrollTop = 0;
    private cancelWorkAnimation?: () => void;
    private workAnimationUntil = 0;
    private dragPointerId?: number;
    private dragChatId?: string;
    private chatListDrag?: { kind: 'chat' | 'folder'; id: string };
    private spacePanPressed = false;
    private cancelScrollAnimation?: () => void;
    private scrollAnimationUntil = 0;
    private transcriptTouchChatId?: string;
    private transcriptTouchActive = false;
    private transcriptTouchMoved = false;
    private transcriptTouchSettleTimer?: ReturnType<typeof setTimeout>;
    private transcriptRenderPending = false;

    /** Replacing the scroll node during a native swipe cancels touch momentum. */
    private settleTranscriptTouch(): void {
        if (this.transcriptTouchSettleTimer) clearTimeout(this.transcriptTouchSettleTimer);
        this.transcriptTouchSettleTimer = setTimeout(() => {
            this.transcriptTouchSettleTimer = undefined;
            this.transcriptTouchChatId = undefined;
            if (this.transcriptRenderPending) {
                this.transcriptRenderPending = false;
                this.render();
            }
        }, 160);
    }

    constructor(connect: () => ChatConnection, private readonly workspaces: WorkspaceService,
        private readonly shell: ApplicationShell, owners: ChatOpenOwners, workOwners: WorkOpenOwners,
        private readonly options: ChatPanelOptions,
        private readonly markdown: MarkdownRenderer,
        private readonly modelConnections?: ModelConnectionsService,
        private readonly editors?: EditorManager, private readonly map?: SoftwareMapController,
        private readonly aiCenter?: AICenterContribution, onModelsChanged?: Event<void>,
        runtime?: AgentRuntimeService, registry?: AIRegistryService, roles?: AIRolePolicyService,
        private readonly planningSelection?: ChatPlanningSelection,
        private readonly openPromptSource?: (project: string, path: string, promptText: string,
            isCurrent: () => boolean) => Promise<void>,
        connectionStatus?: ConnectionStatusService,
        private readonly openRoadmapDraft?: (projectUri: string, projectId: string, chatId: string,
            revision: number) => Promise<void>,
        private readonly fileDialogs?: FileDialogService, private readonly files?: FileService,
        private readonly viewRoadmapProposal?: (uri: string, chatId: string, proposal: ChatPlanningProposal,
            isCurrent: () => boolean, activate?: boolean) => Promise<void>,
        private readonly clearRoadmapProposal?: (uri: string, chatId: string, proposalId: string,
            accepted: boolean, changedIds: string[]) => Promise<void>,
        private readonly roadmapPicker?: { available: (projectUri: string) => boolean;
            active?: () => boolean;
            begin: (projectUri: string) => Promise<ChatContextSelection[] | undefined> },
        private readonly onRoadmapStage?: (event: Extract<ChatEvent, { kind: 'roadmap-stage' }>, workspace: string) => void,
        private readonly viewLiveRoadmapStage?: (uri: string,
            readLatest: () => Promise<NonNullable<ChatPanelController['roadmapStage']>>) => Promise<void>,
        private readonly openDocumentationReview?: (uri: string, owner: ChatPanelController,
            proposalId: string, digest: string, paths: string[]) => Promise<void>,
        private readonly syncDocumentationTabs?: (proposal: ChatDocumentationProposal, status: string) => void,
        private readonly openPromptStackReview?: (uri: string, owner: ChatPanelController,
            proposalId: string, digest: string, paths: string[]) => Promise<void>,
        private readonly syncPromptStackTabs?: (proposal: ChatPromptStackProposal, status: string) => void,
        private readonly openStagedReview?: (uri: string, owner: ChatPanelController, progress: ChatProposalProgress,
            paths: string[]) => Promise<void>,
        private readonly syncStagedTabs?: (progress: ChatProposalProgress) => void,
        private readonly openWorkGitDiff?: (project: string, path: string) => Promise<void>,
        private readonly voice?: VoiceService) {
        super();
        if (voice) this.voiceRecording = new VoiceRecording(voice, () => {
            if (!this.isDisposed) {
                this.render();
                if (this.voiceRecording?.state !== 'idle' && !this.voiceMode) this.content.querySelector<HTMLButtonElement>(
                    '.dope-chat-composer .dope-voice-action:not(:disabled)')?.focus();
                if (this.voiceMode) this.content.querySelector<HTMLButtonElement>('.dope-voice-record-button')?.focus();
            }
        }, text => {
            if (this.voiceMode) {
                const owner = this.voiceReleaseOwner;
                this.voiceReleaseOwner = undefined;
                if (!owner || owner.workspace !== this.controller.workspace || owner.chatId !== this.controller.chatId ||
                    this.panel.mode !== 'chat' || this.controller.mode !== 'chat' ||
                    this.voiceReleaseToken !== this.controller.voiceOwnerToken() ||
                    this.voiceReleaseContext !== this.controller.voiceContextToken() ||
                    JSON.stringify(this.voiceReleaseModel) !== JSON.stringify(this.selectedModel())) return;
                if (!this.voiceReleaseModel) return;
                void this.controller.runVoiceTurn(owner, text.trim(), this.voiceReleaseModel,
                    this.voiceReleaseContext,
                    () => window.confirm('Send this Voice message, history and selected project context to the hosted model chosen by Interactive?'),
                    this.voiceReleaseToken);
                return;
            }
            const draft = dictationDraftForChat(this.voiceOwner, this.controller, this.controller.draft, text);
            if (draft === undefined || this.panel.mode !== 'chat') return;
            this.controller.setDraft(draft);
            this.render();
            this.content.querySelector<HTMLTextAreaElement>('.dope-chat-composer textarea')?.focus();
        }, level => {
            this.content.querySelector<HTMLElement>('.dope-voice-level')?.setAttribute('aria-valuenow', String(Math.round(level * 100)));
            this.content.querySelectorAll<HTMLElement>('.dope-voice-level-bar').forEach((bar, index) => {
                bar.style.height = `${4 + Math.round(level * (12 + 16 * Math.abs(Math.sin(index * 1.7))))}px`;
            });
        });
        this.module = panelModule(options);
        this.id = chatPanelWidgetId(options);
        this.title.label = this.title.caption = this.id === workLauncherIds.left || this.id === workLauncherIds.right ?
            'Work' : 'Chat';
        this.title.iconClass = this.id === workLauncherIds.left || this.id === workLauncherIds.right ?
            codicon('tools') : codicon('comment-discussion');
        this.title.closable = this.id !== chatLauncherIds.left && this.id !== chatLauncherIds.right &&
            this.id !== workLauncherIds.left && this.id !== workLauncherIds.right;
        this.addClass('dope-chat-panel');
        this.node.tabIndex = -1;
        this.controller = new ChatPanelController(connect, kind => {
            for (const message of this.controller.chat?.messages ?? []) {
                if (message.role === 'assistant' && message.proposalProgress)
                    this.syncStagedTabs?.(message.proposalProgress);
                if (message.role === 'assistant' && message.planningActivity?.kind === 'documentation-proposal' &&
                    message.planningActivity.documentProposal)
                    this.syncDocumentationTabs?.(message.planningActivity.documentProposal,
                        message.planningActivity.status);
                if (message.role === 'assistant' && message.planningActivity?.kind === 'prompt-stack-proposal' &&
                    message.planningActivity.promptStackProposal)
                    this.syncPromptStackTabs?.(message.planningActivity.promptStackProposal,
                        message.planningActivity.status);
            }
            if (kind === 'activity' && !this.transcriptTouchActive && !this.transcriptTouchSettleTimer &&
                this.updateLiveStreamActivity()) return;
            if (kind === 'answer' && !this.transcriptTouchActive && !this.transcriptTouchSettleTimer) {
                const stream = this.controller.stream;
                if (stream?.content) {
                    const saved = this.controller.chat?.messages.find(message => message.id === stream.messageId);
                    const partial = saved?.role === 'assistant' ? saved : undefined;
                    const key = `${stream.chatId}:${stream.messageId}:${stream.executionId}:${partial?.answerPartial?.cursor ?? 0}`;
                    this.liveAnswerReveal.update(key, liveAnswerSource(partial, stream.content));
                }
                this.answerBatcher.request(!this.liveAnswerVisible && !!stream?.content); return;
            }
            this.render();
        }, owners, this.id,
            () => { void this.shell.activateWidget(this.id); }, planningSelection, (event, workspace) => {
                onRoadmapStage?.(event, workspace);
                this.updateLiveStageNotice();
            });
        if (voice) {
            this.voicePlayback = new VoicePlayback(voice, message => {
                this.voicePlaybackStatus = message;
                if (!this.isDisposed) this.render();
            });
            this.controller.voiceSpeech = {
                answer: (utterance, messageId, executionId, text) => {
                    if (this.voiceMode) this.voicePlayback?.answerDelta(utterance, messageId, executionId, text);
                },
                complete: (utterance, content) => {
                    if (this.voiceMode) this.voicePlayback?.complete(utterance, content);
                },
                stop: () => this.voicePlayback?.stop()
            };
        }
        this.panel = new SharedPanelState(workOwners, this.id,
            () => { this.panel.setMode('work'); void this.shell.activateWidget(this.id); }, () => this.render());
        this.panel.mode = this.module;
        window.addEventListener('storage', this.workToolsStorageChanged);
        if (runtime && registry && roles) this.directController = new AgentRunController(runtime, registry, roles,
            () => this.render(), this.workTools, window.localStorage);
        if (runtime) this.workController = new WorkSelectionController(runtime, () => this.render(),
            policy => this.directController!.resolvePolicyTarget(policy), 10000, this.workTools);
        if (this.workController) this.workNavigator = new WorkSelectionNavigator(this.panel, this.workController);
        this.status.setAttribute('role', 'status');
        this.status.setAttribute('aria-live', 'polite');
        this.node.append(this.status, this.content);
        if (this.voiceRecording) this.voiceHold = new VoiceHoldController(this.voiceRecording, () => {
            const state = this.controller;
            if (!this.node.contains(document.activeElement) || this.panel.mode !== 'chat' ||
                state.mode !== 'chat' || !state.workspace || !state.chatId || state.pending ||
                state.running && !state.voiceTurnActive) return false;
            if (!this.selectedModel()) {
                state.error = 'Select a usable Chat model before using Voice.';
                this.render(); return false;
            }
            if (state.documentationRevision || state.promptStackRevision || state.promptDraftChip ||
                state.context.some(item => item.kind === 'roadmap' && item.elementKind)) {
                state.error = 'Finish or clear the protected review before sending Voice.';
                this.render(); return false;
            }
            const owner = { workspace: state.workspace, chatId: state.chatId };
            this.voiceOwner = owner;
            this.voiceReleaseOwner = undefined;
            this.voicePlaybackStatus = '';
            this.voicePlayback?.stop(true);
            if (state.voiceTurnActive) void state.cancelVoiceTurn(owner);
            return true;
        }, () => {
            this.voiceReleaseOwner = this.voiceOwner;
            this.voiceReleaseToken = this.controller.voiceOwnerToken();
            this.voiceReleaseContext = this.controller.voiceContextToken();
            this.voiceReleaseModel = this.selectedModel();
        }, this.voiceHotkey, () => this.node.contains(document.activeElement));
        this.content.addEventListener('change', event => {
            if (!(event.target instanceof HTMLSelectElement)) return;
            this.selectChangeInProgress = true;
            queueMicrotask(() => { this.selectChangeInProgress = false; });
        }, true);
        document.addEventListener('keydown', this.spacePanKeyDown);
        document.addEventListener('keyup', this.spacePanKeyUp);
        window.addEventListener('blur', this.spacePanBlur);
        this.rootsListener = workspaces.onWorkspaceChanged(() => { this.initialAttach = this.attach(); });
        this.backendOffline = connectionStatus?.currentStatus === ConnectionStatus.OFFLINE;
        this.connectionListener = connectionStatus?.onStatusChange(status => {
            this.backendOffline = status === ConnectionStatus.OFFLINE;
            if (this.backendOffline) this.startReconnectProbe();
            else this.stopReconnectProbe();
            if (this.module !== 'work') { this.render(); return; }
            if (!this.panel.workspace && !this.workspaceAttachFailed) { this.render(); return; }
            if (this.backendOffline) this.render();
            else void this.retryWorkConnection();
        });
        if (this.backendOffline) this.startReconnectProbe();
        this.modelsListener = onModelsChanged?.(() => { if (this.module === 'chat') void this.loadModels();
            void this.directController?.resolveTarget();
            void this.workController?.phase.refresh();
            if (this.panel.work?.kind === 'task') void this.workController?.select(this.panel.work); });
        this.planningListener = planningSelection?.onChange(() => this.render());
        this.initialAttach = this.attach();
        if (this.module === 'chat') void this.loadModels();
    }

    private syncViewedProposal(): void {
        const viewed = this.viewedProposal;
        if (!viewed) return;
        const state = this.controller;
        if (state.workspace === viewed.uri && state.chatId === viewed.chatId &&
            state.planningProposal?.id === viewed.id) {
            if (state.planningProposal !== viewed.proposal) {
                if (state.planningProposal.preview) void this.viewCurrentRoadmapProposal(state.planningProposal);
                else { this.viewedProposal = undefined;
                    void this.clearRoadmapProposal?.(viewed.uri, viewed.chatId, viewed.id, false, []); }
            }
            return;
        }
        this.viewedProposal = undefined;
        const decision = state.planningDecision?.id === viewed.id ? state.planningDecision : undefined;
        void this.clearRoadmapProposal?.(viewed.uri, viewed.chatId, viewed.id,
            decision?.status === 'accepted', decision?.changedIds ?? []).catch(() => {});
    }

    private syncAutoRoadmapPreview(): void {
        const state = this.controller;
        const uri = state.workspace, chatId = state.chatId;
        if (state.running) {
            this.autoPreviewTurn = uri && chatId ? { uri, chatId } : undefined;
            return;
        }
        const arriving = this.autoPreviewTurn;
        if (!arriving) return;
        this.autoPreviewTurn = undefined;
        const proposal = state.planningProposal;
        if (!uri || !chatId || !proposal || arriving.uri !== uri || arriving.chatId !== chatId ||
            proposal.chatId !== chatId || !state.canViewPlanningProposal(proposal.id) ||
            !this.roadmapPicker?.active?.()) return;
        const key = `${uri}:${chatId}:${proposal.id}`;
        if (this.autoPreviewedProposals.has(key)) return;
        this.autoPreviewedProposals.add(key);
        void this.viewCurrentRoadmapProposal(proposal, true);
    }

    /** Refresh the current assistant card in place so batches never rerender the composer or move focus. */
    private updateLiveStageNotice(): void {
        const state = this.controller, stage = state.running ? state.roadmapStage : undefined;
        const transcript = this.content.querySelector<HTMLElement>('.dope-chat-transcript');
        if (!transcript) return;
        const old = transcript.querySelector<HTMLElement>('.dope-chat-native-live');
        if (!stage || !state.workspace) { old?.remove(); return; }
        const item = [...transcript.querySelectorAll<HTMLElement>('.dope-chat-message-assistant')]
            .find(row => row.dataset.messageId === stage.turnId);
        const content = item?.querySelector<HTMLElement>('.dope-chat-message-content');
        if (!content) return;
        let card = old;
        if (!card || !content.contains(card)) {
            old?.remove();
            card = this.nativeRoadmapSummaryCard('Generating', stage.counts, [], undefined,
                this.viewLiveRoadmapStage ? { run: () => { void (async () => {
                    try {
                        await state.readCurrentRoadmapStage();
                        const uri = state.workspace;
                        if (!uri) throw new Error('Project changed before Roadmap navigation');
                        await this.viewLiveRoadmapStage!(uri, () => state.readCurrentRoadmapStage());
                    } catch (error) {
                        state.roadmapStageError = `Roadmap preview unavailable: ${String(error)}`;
                        this.updateLiveStageNotice();
                    }
                })(); } } : undefined);
            card.classList.add('dope-chat-native-live');
            card.setAttribute('role', 'status');
            card.setAttribute('aria-live', 'polite');
            content.append(card);
        }
        card.querySelector('strong')!.textContent = 'Roadmap · Generating';
        card.querySelector('p')!.textContent = `${stage.counts.phases} Phases · ${stage.counts.gates} Gates · ` +
            `${stage.counts.criteria} Criteria · ${stage.complete ? 'Final validation pending' : 'Incomplete'}`;
        let note = card.querySelector<HTMLElement>('[role="alert"]');
        const warning = state.roadmapStageError || (stage.incompletePhaseIds.length ?
            `${stage.incompletePhaseIds.length} Phase(s) still need Gates` : undefined);
        if (warning) {
            if (!note) { note = document.createElement('p'); note.setAttribute('role', 'alert'); card.append(note); }
            note.textContent = warning;
        } else note?.remove();
    }

    private async viewCurrentRoadmapProposal(proposal: ChatPlanningProposal, automatic = false): Promise<void> {
        const state = this.controller;
        const uri = state.workspace, chatId = state.chatId;
        const active = () => !automatic || !!this.roadmapPicker?.active?.();
        if (!uri || !chatId || !state.canViewPlanningProposal(proposal.id) || !this.viewRoadmapProposal ||
            !active()) return;
        const viewed = { uri, chatId, id: proposal.id, proposal };
        this.viewedProposal = viewed;
        try {
            await this.viewRoadmapProposal(uri, chatId, proposal, () =>
                this.viewedProposal === viewed && state.workspace === uri && state.chatId === chatId &&
                state.canViewPlanningProposal(proposal.id) && active(), !automatic);
        } catch (error) {
            if (this.viewedProposal !== viewed) return;
            this.viewedProposal = undefined;
            void this.clearRoadmapProposal?.(uri, chatId, proposal.id, false, []).catch(() => {});
            if (automatic && !active()) return;
            state.planningProposalError = `Roadmap preview unavailable: ${String(error)}. Refresh the selection and retry.`;
            state.planningProposalErrorMessageId = proposal.messageId;
            this.render();
        }
    }
    private nativeRoadmapSummaryCard(status: string, counts?: { phases: number; gates: number; criteria: number },
        warnings: readonly string[] = [], diagnostic?: string,
        view?: { run: () => void; disabled?: boolean },
        operations?: NonNullable<ChatPlanningProposal['operations']>): HTMLElement {
        const card = document.createElement('section');
        card.className = 'dope-chat-plan-review dope-chat-native-summary';
        card.dataset.status = status.toLowerCase().split(' ')[0];
        card.setAttribute('aria-label', `Roadmap proposal: ${status}`);
        const heading = document.createElement('strong'); heading.textContent = `Roadmap · ${status}`;
        const totals = document.createElement('p');
        const operationCount = (state: string) => operations?.filter(operation => operation.status === state).length ?? 0;
        const decisions = operations ? [
            ['Applied', operationCount('Applied')], ['Rejected', operationCount('Rejected')],
            ['Pending', operationCount('Pending')],
        ].filter(([, count]) => count) : [];
        totals.textContent = operations ? decisions.length ? decisions.map(([label, count]) =>
            `${count} ${label} operation${count === 1 ? '' : 's'}`).join(' · ') :
            `${operations.length} operations · status in Details` :
            counts ? `${counts.phases} proposed Phases · ${counts.gates} Gates · ${counts.criteria} Criteria` :
            'Roadmap counts unavailable';
        card.append(heading, totals);
        if (warnings.length || diagnostic || counts || operations) {
            const details = document.createElement('details');
            const label = document.createElement('summary');
            label.textContent = warnings.length ? `Details · ${warnings.length} warning${warnings.length === 1 ? '' : 's'}` : 'Details';
            details.append(label);
            if (counts) {
                const proposed = document.createElement('p');
                proposed.textContent = `Recorded Roadmap totals: ${counts.phases} Phases · ${counts.gates} Gates · ` +
                    `${counts.criteria} Criteria. These totals are not applied counts.`;
                details.append(proposed);
            }
            for (const operation of operations ?? []) {
                const row = document.createElement('p');
                row.textContent = `${operation.type} · ${operation.status}`;
                details.append(row);
            }
            for (const warning of warnings) {
                const line = document.createElement('p'); line.className = 'dope-chat-native-warning';
                line.textContent = warning; details.append(line);
            }
            if (diagnostic) {
                const note = document.createElement('p'); note.textContent = diagnostic.slice(0, 2048);
                details.append(note);
            }
            card.append(details);
        }
        if (view) {
            const action = this.button('View in Roadmap', view.run, !!view.disabled);
            action.className = 'dope-chat-native-view';
            card.append(action);
        }
        return card;
    }
    private roadmapProposalReviewCard(proposal: ChatPlanningProposal): HTMLElement {
        const state = this.controller;
        const review = document.createElement('section');
        review.className = 'dope-chat-plan-review';
        review.setAttribute('role', 'dialog');
        review.setAttribute('aria-label', 'Roadmap proposal review');
        if (proposal.publication) {
            const publication = proposal.publication;
            const title = document.createElement('strong');
            title.textContent = publication.mode === 'publish' ? 'Publish New Markdown' : 'Link Existing Markdown';
            const facts = document.createElement('p');
            facts.textContent = `${publication.path} · Roadmap revision ${proposal.revision} · SHA-256 ${publication.sourceHash}`;
            const counts = document.createElement('p');
            counts.textContent = `${publication.phaseCount} Phases · ${publication.gateCount} Gates · ${publication.criterionCount} Criteria`;
            review.append(title, facts, counts);
            for (const warning of [...publication.warnings, ...(publication.diagnostics ?? [])]) {
                const row = document.createElement('p'); row.textContent = warning; review.append(row);
            }
            if (publication.content !== undefined) {
                const details = document.createElement('details');
                const label = document.createElement('summary');
                label.textContent = 'Generated Markdown preview (first 16,000 characters)';
                const body = document.createElement('pre'); body.textContent = publication.content;
                details.append(label, body); review.append(details);
            } else {
                const compatible = document.createElement('p');
                compatible.textContent = 'Existing file is compatible. Approval links it without rewriting its bytes.';
                review.append(compatible);
            }
            const decisions = document.createElement('div'); decisions.className = 'dope-chat-plan-review-actions';
            decisions.append(this.button('Approve', () => void state.decidePlanningProposal(true), state.pending),
                this.button('Reject', () => void state.decidePlanningProposal(false), state.pending));
            review.append(decisions);
            return review;
        }
        if (proposal.operations) return this.nativeRoadmapSummaryCard(proposal.preview &&
            proposal.operations.some(item => item.status === 'Pending') ? 'Ready' : 'Stale', proposal.counts,
            proposal.warnings, proposal.summary, this.viewRoadmapProposal ? {
                run: () => void this.viewCurrentRoadmapProposal(proposal),
                disabled: !state.canViewPlanningProposal(proposal.id) } : undefined, proposal.operations);
        const heading = document.createElement('strong');
        const draftProposal = isDraftPlanningAction(proposal.action.type);
        heading.textContent = proposal.preview ? 'Proposed Roadmap Change' :
            `Review ${draftProposal ? 'proposed draft' : 'Roadmap proposal'} · revision ${proposal.revision}`;
        const affected = document.createElement('p');
        affected.textContent = proposal.preview ? `Proposed · Not applied · Roadmap revision ${proposal.revision}` :
            `Affected: ${proposal.changedIds.join(', ')}`;
        if (proposal.preview) {
            const preview = proposal.preview;
            const steps = document.createElement('p');
            steps.textContent = `${preview.steps.length || 1} action${preview.steps.length === 1 ? '' : 's'} · ` +
                `${preview.totalChanged} changed element${preview.totalChanged === 1 ? '' : 's'}`;
            review.append(steps);
            for (const step of preview.steps) {
                const line = document.createElement('p');
                line.className = 'dope-chat-proposal-step';
                line.textContent = `${step.type.replace('.', ' ')} · ${step.title}`;
                review.append(line);
            }
            const expanded = document.createElement('details');
            const expandedLabel = document.createElement('summary');
            expandedLabel.textContent = `${Math.max(0, preview.entities.length - 3)} more changed elements`;
            expanded.append(expandedLabel);
            for (const [index, change] of preview.entities.entries()) {
                const value = change.after ?? change.before;
                if (!value) continue;
                const card = document.createElement('section');
                card.className = 'dope-chat-roadmap-element-preview';
                card.dataset.action = change.action;
                card.setAttribute('aria-label', `${change.action} ${value.kind}: ${value.title ?? value.id}`);
                const context = document.createElement('small');
                const parent = value.parentId ? preview.parentTitles[value.parentId] ?? value.parentId : undefined;
                context.textContent = `${value.kind}${value.designation ? ` ${value.designation}` : ''} · ` +
                    `${change.action}${parent ? ` · ${parent}` : ''}`;
                const title = document.createElement('strong'); title.textContent = value.title ?? value.id;
                card.append(context, title);
                const field = (label: string, before: unknown, after: unknown) => {
                    if (JSON.stringify(before) === JSON.stringify(after)) return;
                    const row = document.createElement('p');
                    row.textContent = change.action === 'edit' ?
                        `${label}: ${before ?? 'none'} → ${after ?? 'none'}` :
                        `${label}: ${change.action === 'delete' ? before : after}`;
                    card.append(row);
                };
                if (change.action === 'edit') field('Title', change.before?.title, change.after?.title);
                field(value.kind === 'gate' ? 'Purpose' : value.kind === 'criterion' ? 'Expected result' : 'Objective',
                    change.before?.detail, change.after?.detail);
                field('Parent', change.before?.parentId && (preview.parentTitles[change.before.parentId] ?? change.before.parentId),
                    change.after?.parentId && (preview.parentTitles[change.after.parentId] ?? change.after.parentId));
                field('Order', change.before?.order, change.after?.order);
                field('Dependencies', change.before?.dependencies?.join(', '), change.after?.dependencies?.join(', '));
                if (change.action === 'create' && value.criteria?.length) {
                    const list = document.createElement('ul');
                    for (const criterion of value.criteria) {
                        const item = document.createElement('li');
                        item.textContent = `${criterion.title} — ${criterion.expectedResult}`;
                        list.append(item);
                    }
                    card.append(list);
                    if (value.additionalCriteria) {
                        const more = document.createElement('p');
                        more.textContent = `${value.additionalCriteria} additional criteria in diagnostic diff`;
                        card.append(more);
                    }
                }
                if (index < 3) review.append(card);
                else expanded.append(card);
            }
            if (preview.entities.length > 3) review.append(expanded);
            if (preview.additionalChanges) {
                const more = document.createElement('p');
                more.textContent = `${preview.additionalChanges} additional changed elements. See full diagnostic diff.`;
                review.append(more);
            }
            if (preview.sourceChanges?.length) {
                const source = document.createElement('div');
                source.className = 'dope-chat-proposal-source';
                const label = document.createElement('strong'); label.textContent = 'Linked Markdown · source-owned field';
                source.append(label);
                for (const line of preview.sourceChanges) {
                    const row = document.createElement('p'); row.textContent = `${line.before} → ${line.after}`;
                    source.append(row);
                }
                if (preview.additionalSourceChanges) {
                    const more = document.createElement('p');
                    more.textContent = `${preview.additionalSourceChanges} additional source changes in diagnostic diff`;
                    source.append(more);
                }
                review.append(source);
            }
        }
        const diff = document.createElement('details');
        diff.open = !proposal.preview && (proposal.action.type.includes('.') ||
            ['gate-sequence', 'gate-undo'].includes(proposal.action.type));
        const diffLabel = document.createElement('summary'); diffLabel.textContent = proposal.previewOnly ?
            'Validation summary' : proposal.preview ? 'Full diagnostic diff' : 'Review before and after';
        const diffText = document.createElement('pre'); diffText.textContent = proposal.summary;
        diff.append(diffLabel, diffText);
        const decisions = document.createElement('div');
        decisions.className = 'dope-chat-plan-review-actions';
        if (proposal.preview && proposal.revision >= 0 && this.viewRoadmapProposal) {
            const view = this.button('View in Roadmap', () => void this.viewCurrentRoadmapProposal(proposal),
                !state.canViewPlanningProposal(proposal.id));
            decisions.append(view);
        }
        if (proposal.previewOnly) {
            const pending = document.createElement('p');
            pending.textContent = 'Validated preview only · Review decisions are not available yet.';
            decisions.append(pending);
        } else decisions.append(
            this.button(draftProposal ? 'Accept into draft' : 'Apply proposal',
                () => void state.decidePlanningProposal(true), state.pending),
            this.button('Reject proposal', () => void state.decidePlanningProposal(false), state.pending));
        review.prepend(heading, affected);
        review.append(diff, decisions);
        return review;
    }

    /** Saved review data is display-only; only controller.planningProposal can expose decision buttons. */
    private stagedProposalCard(message: ChatAssistantMessage): HTMLElement | undefined {
        const progress = message.proposalProgress;
        if (!progress || progress.state === 'ready-for-review' ||
            message.planningActivity?.kind === 'documentation-proposal' ||
            message.planningActivity?.kind === 'prompt-stack-proposal') return undefined;
        const card = document.createElement('section');
        card.className = 'dope-chat-plan-review dope-chat-proposal-history';
        card.dataset.status = progress.state;
        card.setAttribute('aria-label', `${progress.domain === 'document' ? 'Documentation' : 'Prompt Stack'} staging progress`);
        const title = document.createElement('strong');
        title.textContent = `${progress.domain === 'document' ? 'Documentation' : 'Prompt Stack'} Draft · ` +
            `${progress.state === 'staging' ? 'Incomplete · no approval' : progress.state}`;
        const count = document.createElement('p');
        count.textContent = `${progress.targets.filter(target => target.complete).length}/${progress.targets.length} staged files complete · review unavailable until finish`;
        const next = document.createElement('p');
        next.setAttribute('role', 'status');
        next.textContent = progress.nextAction ?? 'Complete staging before review.';
        const heading = document.createElement('div');
        heading.className = 'dope-chat-documentation-file-heading';
        heading.append(count);
        const root = this.controller.workspace;
        const viewable = progress.targets.filter(target => !!target.proposed && !target.truncated);
        const canOpen = !!root && decodeURIComponent(new URL(root).pathname) === progress.root &&
            !!this.openStagedReview && viewable.length > 0;
        const open = (paths: string[]) => {
            if (!root || !this.openStagedReview) return;
            void this.openStagedReview(root, this.controller, progress, paths).catch(error => {
                this.controller.planningProposalError = `Provisional preview unavailable: ${String(error)}`;
                this.render();
            });
        };
        if (progress.targets.length) heading.append(this.button('Open All Files',
            () => open(viewable.map(target => target.path)), !canOpen));
        const files = document.createElement('div');
        files.className = 'dope-chat-documentation-files';
        for (const [index, target] of progress.targets.entries()) {
            const link = this.button(`${index + 1}. ${target.title ? `${target.title} · ` : ''}${target.path} · ${target.complete ? 'staged' : 'receiving'} · ` +
                `${target.chunks} chunk${target.chunks === 1 ? '' : 's'}${target.truncated ? ' · preview truncated' : ''}`,
                () => open([target.path]), !canOpen || !target.proposed || target.truncated);
            link.title = target.path;
            files.append(link);
        }
        card.append(title, heading, files, next);
        if (progress.diagnostic || ['failed', 'cancelled', 'interrupted', 'stopped-incomplete'].includes(message.execution.status)) {
            const diagnostic = document.createElement('p');
            diagnostic.setAttribute('role', 'status');
            diagnostic.textContent = progress.diagnostic ?? (message.execution.status === 'cancelled' ?
                'Generation cancelled. Staged files were not approved.' :
                'Generation ended before a reviewable proposal was sealed. Start a fresh request to continue.');
            card.append(diagnostic);
        }
        return card;
    }

    private savedRoadmapProposalCard(message: ChatAssistantMessage): HTMLElement | undefined {
        const activity = message.planningActivity;
        if (activity?.kind === 'prompt-stack-proposal' && activity.promptStackProposal) {
            const proposal = activity.promptStackProposal;
            const card = document.createElement('section');
            card.className = 'dope-chat-plan-review dope-chat-proposal-history';
            card.dataset.status = activity.status;
            card.setAttribute('aria-label', 'Prompt Stack Proposal');
            const title = document.createElement('strong');
            title.textContent = `Prompt Stack Proposal · ${activity.status === 'pending' ? 'Pending · no write' :
                activity.status === 'applied' ? 'Published' : activity.status}`;
            const basis = document.createElement('p');
            basis.textContent = `${proposal.folder} · revision ${proposal.revision} · ${proposal.files.length} files · version ${proposal.sourceVersion} · source ${proposal.gitHead.slice(0, 8)} · digest ${proposal.digest.slice(0, 12)}`;
            const summary = document.createElement('p');
            summary.textContent = `${proposal.files.filter(file => /\/P[1-9]\d*-/.test(file.path)).length - 1} implementation/integration prompts · one final manual closeout · Work remains unstarted`;
            card.append(title, basis, summary);
            const heading = document.createElement('div');
            heading.className = 'dope-chat-documentation-file-heading';
            const count = document.createElement('p');
            count.textContent = `Affected files (${proposal.files.length})`;
            heading.append(count);
            const canOpen = activity.status === 'pending' && !!this.openPromptStackReview &&
                this.controller.canDecidePromptStack(proposal.id, proposal.digest);
            const openFiles = (paths: string[]) => {
                const uri = this.controller.workspace;
                if (!uri || !this.openPromptStackReview) return;
                void this.openPromptStackReview(uri, this.controller, proposal.id, proposal.digest, paths)
                    .catch(error => {
                        this.controller.planningProposalError = `Prompt review unavailable: ${String(error)}`;
                        this.render();
                    });
            };
            if (activity.status === 'pending')
                heading.append(this.button('Open All Files', () => openFiles(proposal.files.map(file => file.path)), !canOpen));
            card.append(heading);
            const files = document.createElement('div');
            files.className = 'dope-chat-documentation-files';
            for (const file of proposal.files) {
                const link = this.button(file.path, () => openFiles([file.path]), !canOpen);
                link.title = file.path;
                files.append(link);
                if (activity.status === 'pending' && proposal.domain === 'direct-prompt' && /\/P[1-9]\d*-/.test(file.path)) {
                    const revise = this.button(`Revise ${file.path.split('/').at(-1)}`, () => {
                        if (this.controller.preparePromptStackRevision(proposal.id, proposal.digest, file.path))
                            queueMicrotask(() => this.content.querySelector<HTMLTextAreaElement>('.dope-chat-composer textarea')?.focus());
                    }, !this.controller.canDecidePromptStack(proposal.id, proposal.digest));
                    files.append(revise);
                }
            }
            card.append(files);
            if (activity.diagnostic) {
                const error = document.createElement('p');
                error.setAttribute('role', 'status');
                error.textContent = activity.diagnostic;
                card.append(error);
            }
            if (activity.status === 'pending') {
                card.append(this.button('Accept',
                    () => void this.controller.publishPromptStackProposal(proposal.id, proposal.digest),
                    !this.controller.canDecidePromptStack(proposal.id, proposal.digest)));
                card.append(this.button('Reject',
                    () => void this.controller.dismissPromptStackProposal(proposal.id, proposal.digest),
                    !this.controller.canDecidePromptStack(proposal.id, proposal.digest)));
                if (proposal.domain !== 'direct-prompt') card.append(this.button('Revise Proposal', () => {
                    if (this.controller.preparePromptStackRevision(proposal.id, proposal.digest))
                        queueMicrotask(() => this.content.querySelector<HTMLTextAreaElement>('.dope-chat-composer textarea')?.focus());
                }, !this.controller.canDecidePromptStack(proposal.id, proposal.digest)));
            } else if (activity.status === 'approved' || activity.status === 'failed') {
                card.append(this.button('Recover publication',
                    () => void this.controller.recoverPromptStackProposal(proposal.id, proposal.digest),
                    this.controller.pending));
            }
            return card;
        }
        if (activity?.kind === 'documentation-proposal' && activity.documentProposal) {
            const card = document.createElement('section');
            card.className = 'dope-chat-plan-review dope-chat-proposal-history';
            card.dataset.status = activity.status;
            card.setAttribute('aria-label', 'Documentation review proposal');
            const heading = document.createElement('strong');
            heading.textContent = `Documentation review${(activity.documentProposal.proposalRevision ?? 1) > 1 ?
                ` · Revision ${activity.documentProposal.proposalRevision}` : ''} · ${activity.status === 'pending' ? 'Pending · no write' :
                activity.status === 'applied' ? 'Applied' : activity.status}`;
            card.append(heading);
            const summary = document.createElement('p');
            summary.textContent = `Affected files (${activity.documentProposal.targets.length})`;
            const fileHeading = document.createElement('div');
            fileHeading.className = 'dope-chat-documentation-file-heading';
            fileHeading.append(summary);
            const canOpen = activity.status === 'pending' && !!this.openDocumentationReview &&
                this.controller.canDecideDocumentation(activity.proposalId!, activity.documentProposal.digest);
            const openFiles = (paths: string[]) => {
                const uri = this.controller.workspace;
                if (!uri || !this.openDocumentationReview) return;
                void this.openDocumentationReview(uri, this.controller, activity.proposalId!,
                    activity.documentProposal!.digest, paths).catch(error => {
                    this.controller.planningProposalError = `Documentation review unavailable: ${String(error)}`;
                    this.render();
                });
            };
            if (activity.status === 'pending') fileHeading.append(this.button('Open All Files',
                () => openFiles(activity.documentProposal!.targets.map(target => target.path)), !canOpen));
            card.append(fileHeading);
            const files = document.createElement('div');
            files.className = 'dope-chat-documentation-files';
            for (const target of activity.documentProposal.targets) {
                const link = this.button(target.path, () => openFiles([target.path]), !canOpen);
                link.title = target.path;
                files.append(link);
            }
            card.append(files);
            if (activity.documentationDiscovery) {
                const discovery = activity.documentationDiscovery;
                const section = document.createElement('details');
                section.className = 'dope-chat-documentation-discovery';
                const title = document.createElement('summary');
                title.textContent = 'Documentation Discovery';
                section.append(title);
                const counts = document.createElement('p');
                counts.textContent = `Detected documentation files: ${discovery.detected ?? 'Unavailable'} · Files read: ${discovery.reads.length}`;
                section.append(counts);
                if (discovery.omitted.length) {
                    const warning = document.createElement('p');
                    warning.textContent = `Inventory limits: ${discovery.omitted.join('; ')}`;
                    section.append(warning);
                }
                const table = document.createElement('table');
                const header = document.createElement('tr');
                for (const label of ['File', 'Reads']) {
                    const cell = document.createElement('th'); cell.textContent = label; header.append(cell);
                }
                table.append(header);
                const error = document.createElement('p');
                error.setAttribute('role', 'status');
                for (const read of discovery.reads) {
                    const row = document.createElement('tr');
                    const file = document.createElement('td');
                    const link = document.createElement('a');
                    link.href = '#'; link.textContent = read.path;
                    link.onclick = event => {
                        event.preventDefault();
                        void this.openDocumentationDiscoveryFile(activity.documentProposal!.root, read.path, error);
                    };
                    file.append(link);
                    const count = document.createElement('td'); count.textContent = String(read.count);
                    row.append(file, count); table.append(row);
                }
                if (!discovery.reads.length) {
                    const empty = document.createElement('p'); empty.textContent = 'No successful document reads.';
                    section.append(empty);
                } else section.append(table);
                section.append(error);
                card.append(section);
            }
            const note = document.createElement('p');
            note.textContent = activity.status === 'pending' ?
                'Review only. Apply requires a separate developer decision and will recheck every source.' :
                activity.status === 'approved' ? 'Approval recorded. Recover and verify the application outcome.' :
                activity.status === 'denied' ? 'You rejected this documentation proposal. No document was changed.' :
                activity.status === 'stale' ? 'This unapproved proposal is stale. No document was changed by it. Review current source again.' :
                activity.diagnostic ?? 'This proposal was not fully applied. Check History for any verified retained changes.';
            if (activity.status !== 'applied') card.append(note);
            if (activity.status === 'pending') {
                card.append(this.button('Open Review', () => {
                    openFiles(activity.documentProposal!.targets.slice(0, 1).map(target => target.path));
                }, !this.openDocumentationReview || !this.controller.canDecideDocumentation(
                    activity.proposalId!, activity.documentProposal.digest)));
                card.append(this.button('Accept',
                    () => void this.controller.applyDocumentationProposal(activity.proposalId!, activity.documentProposal!.digest),
                    !this.controller.canDecideDocumentation(activity.proposalId!, activity.documentProposal.digest)));
                card.append(this.button('Reject',
                    () => void this.controller.dismissDocumentationProposal(activity.proposalId!, 'deny'),
                    !this.controller.canDecideDocumentation(activity.proposalId!, activity.documentProposal.digest)));
                card.append(this.button('Revise Proposal', () => {
                    if (this.controller.prepareDocumentationRevision(activity.proposalId!, activity.documentProposal!.digest))
                        queueMicrotask(() => this.content.querySelector<HTMLTextAreaElement>('.dope-chat-composer textarea')?.focus());
                }, !this.controller.canDecideDocumentation(activity.proposalId!, activity.documentProposal.digest)));
            } else if (activity.status === 'approved') {
                card.append(this.button('Recover application',
                    () => void this.controller.recoverDocumentationProposal(activity.proposalId!), this.controller.pending));
            }
            return card;
        }
        if (!activity || !['roadmap-gate-proposal', 'roadmap-gate-undo', 'roadmap-publication'].includes(activity.kind))
            return undefined;
        if (activity.status === 'pending' && this.controller.planningProposal?.messageId === message.id)
            return this.roadmapProposalReviewCard(this.controller.planningProposal);
        const proposal = activity.proposal;
        if (proposal?.operations) {
            const applied = proposal.operations.some(operation => operation.status === 'Applied');
            const rejected = proposal.operations.some(operation => operation.status === 'Rejected');
            const status = activity.status === 'applied' && applied && rejected ? 'Partially applied' :
                nativeRoadmapCardStatus(activity.status, false);
            return this.nativeRoadmapSummaryCard(status, proposal.counts, proposal.warnings,
                activity.status === 'applied' ? undefined : activity.diagnostic ?? proposal.summary,
                undefined, proposal.operations);
        }
        const status = activity.status === 'applied' ? 'Applied' :
            activity.status === 'denied' ? 'Rejected · no change' :
            activity.status === 'rejected' && activity.proposalId ? 'Failed · no change' :
            activity.status === 'rejected' ? 'Denied · no change' :
            activity.status === 'stale' ? 'Stale' :
            activity.status === 'superseded' ? 'Superseded' :
            activity.status === 'pending' ? proposal?.previewOnly ? 'Validated preview · no change' :
                'Pending · review unavailable' :
            activity.status === 'cancelled' ? 'Cancelled' : 'Failed';
        const card = document.createElement('section');
        card.className = 'dope-chat-plan-review dope-chat-proposal-history';
        card.dataset.status = status.split(' ')[0].toLowerCase();
        card.setAttribute('aria-label', `Roadmap proposal: ${status}`);
        const heading = document.createElement('div');
        heading.className = 'dope-chat-proposal-history-heading';
        const mark = document.createElement('span');
        mark.className = 'dope-chat-proposal-history-mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = activity.status === 'applied' ? '✓' :
            activity.status === 'stale' || activity.status === 'pending' ? '!' :
            activity.status === 'rejected' ? '×' : '•';
        const action = document.createElement('strong');
        const step = proposal?.preview?.steps[0];
        action.textContent = activity.kind === 'roadmap-gate-undo' ? 'Roadmap undo' :
            activity.kind === 'roadmap-publication' ?
                `${proposal?.publication?.mode === 'link' ? 'Linked existing' : 'Published new'} Markdown · ${proposal?.publication?.path ?? 'Roadmap'}` :
                'Proposed Roadmap Change';
        const result = document.createElement('span');
        result.textContent = `${status}${activity.appliedRevision === undefined ? '' : ` · revision ${activity.appliedRevision}`}`;
        heading.append(mark, action, result);
        if (step) {
            const change = document.createElement('p');
            change.className = 'dope-chat-proposal-step';
            change.textContent = `${step.type.replace('.', ' ')} · ${step.title}`;
            card.append(heading, change);
        } else card.append(heading);
        if (activity.diagnostic) {
            const diagnostic = document.createElement('p');
            diagnostic.className = 'dope-chat-proposal-diagnostic';
            diagnostic.setAttribute('role', 'status');
            diagnostic.textContent = activity.diagnostic;
            card.append(diagnostic);
        }
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = 'Details';
        summary.onkeydown = event => {
            if (event.key !== ' ' && event.key !== 'Spacebar') return;
            event.preventDefault();
            details.open = !details.open;
        };
        details.append(summary);
        if (proposal) {
            const basis = document.createElement('p');
            basis.textContent = `Review basis: Roadmap revision ${proposal.revision}${proposal.sourceHash ?
                ` · linked source SHA-256 ${proposal.sourceHash}` : ''}.`;
            details.append(basis);
            for (const step of proposal.preview?.steps ?? []) {
                const row = document.createElement('p');
                row.className = 'dope-chat-proposal-step';
                row.textContent = `${step.type.replace('.', ' ')} · ${step.title}`;
                details.append(row);
            }
            for (const entity of proposal.preview?.entities ?? []) {
                const row = document.createElement('p');
                const before = entity.before, after = entity.after;
                row.textContent = `${entity.action} ${after?.kind ?? before?.kind ?? 'element'}: ` +
                    `${before?.title ?? before?.id ?? 'new'} → ${after?.title ?? after?.id ?? 'removed'}` +
                    `${before?.detail !== after?.detail ? ` · ${before?.detail ?? 'none'} → ${after?.detail ?? 'none'}` : ''}`;
                details.append(row);
            }
            for (const change of proposal.preview?.sourceChanges ?? []) {
                const row = document.createElement('p');
                row.textContent = `Linked source: ${change.before} → ${change.after}`;
                details.append(row);
            }
            const diff = document.createElement('pre');
            diff.textContent = proposal.summary;
            details.append(diff);
        } else {
            const fallback = document.createElement('p');
            fallback.textContent = 'Older saved activity has no review details. This card cannot apply a change.';
            details.append(fallback);
        }
        card.append(details);
        return card;
    }

    private async openDocumentationDiscoveryFile(root: string, path: string, error: HTMLElement): Promise<void> {
        error.textContent = '';
        const workspace = this.panel.workspace;
        const target = workspace && documentationDiscoveryFileUri(workspace, root, path);
        if (!target || !this.editors || !this.files) {
            error.textContent = 'This file cannot be opened from the current project.'; return;
        }
        try {
            const base = new URI(workspace!);
            let part = base;
            for (const segment of path.split('/')) {
                part = part.resolve(segment);
                const stat = await this.files.resolve(part);
                if (stat.isSymbolicLink) throw new Error('Unsafe linked path');
            }
            const stat = await this.files.resolve(new URI(target));
            if (stat.isDirectory) throw new Error('Path is a directory');
            await this.editors.open(new URI(target), { mode: 'activate', preview: false });
        } catch {
            error.textContent = 'File unavailable or unsafe to open. The proposal is unchanged.';
        }
    }
    private roadmapActionCard(message: ChatAssistantMessage): HTMLElement | undefined {
        const action = message.roadmapAction, state = this.controller;
        if (!action || action.chatId !== state.chatId || !state.workspace ||
            action.sourceMessageId !== undefined && action.sourceMessageId !== message.id) return undefined;
        const card = document.createElement('section');
        card.className = 'dope-chat-roadmap-offer';
        card.setAttribute('aria-label', 'Roadmap action');
        const heading = document.createElement('strong');
        const note = document.createElement('p'); note.setAttribute('role', 'status');
        const actions = document.createElement('div'); actions.className = 'dope-chat-roadmap-offer-actions';
        const status = action.status;
        if (status === 'offered') {
            heading.textContent = 'Create Roadmap Draft';
            note.textContent = 'This saved offer is no longer active. To generate a Roadmap, submit /gen-roadmap with a prompt in Chat.';
            const generate = this.button('Write generation command', () => state.prefillRoadmapGeneration(),
                state.pending || state.running);
            generate.className = 'dope-chat-roadmap-offer-primary';
            actions.append(generate);
        } else if (status === 'accepted') {
            heading.textContent = 'Roadmap Draft Accepted';
            note.textContent = 'Accepted draft · not yet published. Canonical Markdown still requires separate approval.';
            if (action.draftRevision !== undefined) actions.append(this.button('Open Roadmap', () => {
                const workspace = state.workspace, chatId = state.chatId;
                if (workspace && chatId === action.chatId)
                    void this.openRoadmapDraft?.(workspace, action.projectId, chatId, action.draftRevision!);
            }));
        } else {
            heading.textContent = status === 'rejected' ? 'Roadmap Draft Rejected' :
                status === 'declined' ? 'Roadmap Creation Declined' :
                status === 'failed' ? 'Roadmap Generation Failed' :
                status === 'cancelled' ? 'Roadmap Generation Canceled' :
                status === 'stale' ? 'Roadmap Action Stale' :
                status === 'ready' ? 'Roadmap Review No Longer Available' : 'Roadmap Offer No Longer Available';
            note.textContent = status === 'stale' ?
                'The offer or review session ended. Ask Chat for a new phase outline to continue.' :
                action.diagnostic ?? (status === 'ready' ?
                'The review session ended. Request a new draft to continue.' :
                status === 'declined' ? 'You chose not to prepare this Roadmap draft.' :
                status === 'rejected' ? 'The proposed draft was rejected. No Roadmap was created.' :
                status === 'cancelled' ? 'Draft preparation was canceled.' : 'No active Roadmap action.');
        }
        card.append(heading, note);
        if (actions.childElementCount) card.append(actions);
        return card;
    }
    private commandApprovalCard(): HTMLElement | undefined {
        const state = this.controller;
        const pending = state.pendingCommand;
        if (!pending) return undefined;
        const card = document.createElement('section');
        card.className = 'dope-chat-command-preview';
        card.setAttribute('aria-label', 'Pending command approval');
        const heading = document.createElement('strong'); heading.textContent = 'Command approval';
        const exact = document.createElement('pre'); exact.textContent = pending.command;
        const scope = document.createElement('p');
        scope.textContent = `Project: ${pending.project} · Cwd: ${pending.cwd} · Sandbox: ${pending.sandbox} · Effect: ${pending.effect}`;
        const actions = document.createElement('div'); actions.className = 'dope-chat-roadmap-offer-actions';
        actions.append(this.button('Allow once', () => void state.decideCommand(true)),
            this.button('Deny', () => void state.decideCommand(false)));
        card.append(heading, exact, scope, actions);
        return card;
    }
    private scrollToLatest(): void {
        const scroll = this.content.querySelector<HTMLElement>('.dope-chat-scroll');
        if (!scroll) return;
        this.scrollFollow.jump();
        this.cancelScrollAnimation?.();
        this.scrollAnimationUntil = performance.now() + 200;
        this.animateLatest(scroll);
    }
    private animateLatest(scroll: HTMLElement): void {
        const remaining = Math.max(0, this.scrollAnimationUntil - performance.now());
        this.cancelScrollAnimation = animateChatToLatest(scroll,
            window.matchMedia('(prefers-reduced-motion: reduce)').matches, requestAnimationFrame, remaining);
    }
    private readonly moveTranscriptDrag = (event: PointerEvent): void => {
        if (event.pointerId !== this.dragPointerId) return;
        const scroll = this.content.querySelector<HTMLElement>('.dope-chat-scroll');
        if (!scroll || this.controller.chatId !== this.dragChatId) { this.endTranscriptDrag(); return; }
        const top = this.transcriptDrag.move(event.clientY, event.clientX, event.pointerType === 'touch');
        if (top === undefined) return;
        if (!scroll.hasPointerCapture(event.pointerId)) scroll.setPointerCapture(event.pointerId);
        this.cancelScrollAnimation?.(); this.scrollAnimationUntil = 0;
        scroll.classList.add('dope-chat-scroll-dragging');
        window.getSelection()?.removeAllRanges();
        scroll.scrollTop = top;
        this.scrollFollow.scrolled(scroll.scrollTop, scroll.scrollHeight, scroll.clientHeight);
        event.preventDefault();
    };
    private readonly endTranscriptPointer = (event: PointerEvent): void => {
        if (event.pointerId !== this.dragPointerId) return;
        const dragged = this.endTranscriptDrag();
        if (event.type !== 'pointerup' || !dragged) return;
        const suppressClick = (click: MouseEvent) => {
            click.preventDefault(); click.stopPropagation();
            document.removeEventListener('click', suppressClick, true);
        };
        document.addEventListener('click', suppressClick, true);
        setTimeout(() => document.removeEventListener('click', suppressClick, true), 0);
    };
    private endTranscriptDrag(): boolean {
        const dragged = this.transcriptDrag.end();
        const scroll = this.content.querySelector<HTMLElement>('.dope-chat-scroll');
        if (this.dragPointerId !== undefined && scroll?.hasPointerCapture(this.dragPointerId))
            scroll.releasePointerCapture(this.dragPointerId);
        scroll?.classList.remove('dope-chat-scroll-dragging', 'dope-chat-scroll-panning');
        this.dragPointerId = undefined; this.dragChatId = undefined;
        document.removeEventListener('pointermove', this.moveTranscriptDrag);
        document.removeEventListener('pointerup', this.endTranscriptPointer);
        document.removeEventListener('pointercancel', this.endTranscriptPointer);
        return dragged;
    }
    private readonly spacePanKeyDown = (event: KeyboardEvent): void => {
        if (event.code === 'Space' && !event.repeat &&
            !(event.target instanceof Element && event.target.closest('input, textarea, select, button, [contenteditable]')))
            this.spacePanPressed = true;
    };
    private readonly spacePanKeyUp = (event: KeyboardEvent): void => {
        if (event.code === 'Space') this.spacePanPressed = false;
    };
    private readonly spacePanBlur = (): void => { this.spacePanPressed = false; };

    storeState(): object {
        return { ...this.panel.layout(this.module === 'chat' ? this.controller.chatId : undefined),
            planningContext: this.controller.planningMode === 'pin' ? this.controller.pinnedPlanning : undefined,
            module: this.module, area: this.shell.getAreaFor(this) };
    }
    restoreState(state: object): void {
        const layout = readSharedPanelLayout(state);
        if (!layout?.workspace) return;
        this.module = panelModule(this.options, layout);
        if (this.module === 'work' && this.backendOffline) this.startReconnectProbe();
        layout.panelMode = this.module;
        this.panel.restore(layout);
        if (this.module === 'chat') this.controller.restore(layout.workspace, layout.chatId ? 'chat' : 'select-chat', layout.chatId);
        const pin = (state as { planningContext?: PlanningSelection }).planningContext;
        if (this.module === 'chat' && pin) this.controller.restorePlanning('pin', pin, layout.workspace);
        if (this.module === 'work') void this.initialAttach.then(() => this.restoreWorkSelection());
    }

    private async restoreWorkSelection(): Promise<void> {
        const request = this.workspaceRequest;
        const workspace = this.panel.workspace;
        const selection = this.panel.work;
        const controller = this.workController;
        if (!workspace || !selection || !controller || controller.project !== workspace || !controller.handle) return;
        const canonical = await controller.select(selection, true);
        if (request !== this.workspaceRequest || this.isDisposed || this.panel.workspace !== workspace ||
            controller.project !== workspace || this.panel.work?.kind !== selection.kind ||
            this.panel.work.id !== selection.id) return;
        if (canonical && (canonical.kind !== selection.kind || canonical.id !== selection.id))
            this.panel.selectWork(canonical);
        this.render();
    }

    private async attach(): Promise<void> {
        const request = ++this.workspaceRequest;
        ++this.workStartAttempt; this.workStartingPrompt = undefined;
        this.workspaceAttachFailed = false;
        this.workspaceRootCount = undefined;
        this.workAttachmentError = false;
        if (this.workAttachTimer) clearTimeout(this.workAttachTimer);
        const previous = this.panel.layout();
        this.composingWork = false;
        this.lastWorkSelection = undefined;
        // Invalidate the old project immediately while workspace roots resolve.
        this.panel.attach(undefined);
        if (previous.workspace) this.panel.restore(previous);
        await this.workController?.attach(undefined);
        await this.directController?.attach(undefined);
        await this.controller.attach(undefined);
        let timer: ReturnType<typeof setTimeout> | undefined;
        let roots: Awaited<WorkspaceService['roots']>;
        try {
            roots = await Promise.race([this.workspaces.roots, new Promise<never>((_, reject) => {
                timer = setTimeout(() => reject(new Error('workspace-timeout')), 10000);
            })]);
        } catch {
            if (!this.isDisposed && request === this.workspaceRequest) {
                this.workspaceAttachFailed = true;
                this.render();
            }
            return;
        } finally { if (timer) clearTimeout(timer); }
        if (this.isDisposed || request !== this.workspaceRequest) return;
        this.workspaceRootCount = roots.length;
        const workspace = roots.length === 1 ? roots[0].resource.toString() : undefined;
        this.panel.attach(workspace);
        this.panel.setMode(this.module);
        const workAttached = this.workController?.attach(workspace);
        if (workspace && this.module === 'work') {
            this.workAttachTimer = setTimeout(() => {
                if (!this.isDisposed && request === this.workspaceRequest &&
                    this.workController?.attachState === 'loading') {
                    this.workAttachmentError = true;
                    this.render();
                }
            }, 15000);
            void workAttached?.then(() => {
                if (request === this.workspaceRequest && this.workAttachTimer) {
                    clearTimeout(this.workAttachTimer);
                    this.workAttachTimer = undefined;
                }
            }, () => {
                if (request === this.workspaceRequest && this.workAttachTimer) {
                    clearTimeout(this.workAttachTimer);
                    this.workAttachTimer = undefined;
                }
            });
        }
        void this.directController?.attach(workspace);
        void workAttached?.then(() => {
            if (!this.isDisposed && request === this.workspaceRequest && this.workController?.handle) {
                this.workAttachmentError = false;
                void this.restoreWorkSelection();
            }
        });
        if (this.module === 'chat') await this.controller.attach(workspace);
        else await workAttached;
    }

    /** Reuse this panel and its saved owner; never start or approve Work during recovery. */
    private retryWorkConnection(): Promise<void> {
        if (this.backendOffline) return this.probeBackend(true);
        if (this.workReconnect) return this.workReconnect;
        if (!this.panel.workspace && this.workspaceAttachFailed && !this.backendOffline) {
            this.initialAttach = this.attach();
            return this.initialAttach;
        }
        const project = this.panel.workspace;
        const request = this.workspaceRequest;
        if (!project || !this.workController || this.backendOffline) return Promise.resolve();
        this.workAttachmentError = false;
        this.render();
        const attempt = (async () => {
            let timer: ReturnType<typeof setTimeout> | undefined;
            try {
                await Promise.race([this.workController!.attach(project), new Promise<never>((_, reject) => {
                    timer = setTimeout(() => reject(new Error('work-reattach-timeout')), 15000);
                })]);
            } catch {
                if (!this.isDisposed && request === this.workspaceRequest && this.panel.workspace === project) {
                    void this.workController!.attach(undefined);
                    this.workAttachmentError = true;
                    this.render();
                }
                return;
            } finally { if (timer) clearTimeout(timer); }
            if (this.isDisposed || request !== this.workspaceRequest || this.panel.workspace !== project ||
                this.workController?.project !== project || !this.workController.handle) return;
            await this.restoreWorkSelection();
        })();
        this.workReconnect = attempt.finally(() => {
            if (this.workReconnect === done) this.workReconnect = undefined;
        });
        const done = this.workReconnect;
        return done;
    }
    private startReconnectProbe(): void {
        if (this.reconnectProbe || this.module !== 'work') return;
        this.reconnectProbe = setInterval(() => { void this.probeBackend(); }, 3000);
    }
    private stopReconnectProbe(): void {
        if (this.reconnectProbe) clearInterval(this.reconnectProbe);
        this.reconnectProbe = undefined;
    }
    private async probeBackend(manual = false): Promise<void> {
        if (!this.backendOffline || this.probingBackend || this.isDisposed ||
            !this.panel.workspace && !this.workspaceAttachFailed) return;
        this.probingBackend = true;
        try {
            // A restarted backend can answer HTTP while Theia's old socket remains
            // offline. Reload this same tab to negotiate a fresh backend channel;
            // StatefulWidget restores its saved Work owner without execution.
            const response = await fetch(window.location.origin + '/', {
                method: 'HEAD', cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(2500)
            });
            if (response.ok && this.backendOffline && !this.isDisposed) {
                const key = 'dope.work.reconnect-reload';
                const last = Number(window.sessionStorage.getItem(key) || 0);
                if (manual || Date.now() - last > 30000) {
                    window.sessionStorage.setItem(key, String(Date.now()));
                    window.location.reload();
                }
            }
        } catch { /* Keep the visible disconnected state until the service returns. */ }
        finally { this.probingBackend = false; }
    }

    async selectChatLauncher(): Promise<void> {
        if (this.module !== 'chat') return;
        this.panel.setMode('chat');
        await this.controller.select(undefined);
    }
    async navigateChat(chatId: string, workspace: string): Promise<boolean> {
        await this.initialAttach;
        if (this.isDisposed || this.module !== 'chat' || this.panel.workspace !== workspace ||
            this.controller.workspace !== workspace || !this.controller.attached) return false;
        await this.controller.refresh();
        if (this.isDisposed || this.panel.workspace !== workspace || this.controller.workspace !== workspace ||
            !this.controller.snapshot?.chats.some(chat => chat.id === chatId)) return false;
        return await this.controller.select(chatId) && this.panel.workspace === workspace &&
            this.controller.workspace === workspace && this.controller.chatId === chatId;
    }
    async selectWorkLauncher(selection?: WorkSelection, navigationOnly = false): Promise<void> {
        ++this.workStartAttempt;
        this.workStartingPrompt = undefined;
        this.composingWork = false;
        this.promptStacksOnly = false;
        if (this.module !== 'work') return;
        this.panel.setMode('work');
        if (selection) await this.selectWork(selection, navigationOnly);
        else this.render();
        if (!navigationOnly) await this.refreshWork();
    }
    /** Exact owner navigation; never starts a task or changes the Chat conversation. */
    async navigateWork(selection: WorkSelection, workspace: string): Promise<boolean> {
        await this.initialAttach;
        if (this.module !== 'work' || this.panel.workspace !== workspace || this.workController?.project !== workspace ||
            !this.workController.handle) return false;
        await this.selectWorkLauncher(selection, true);
        if (this.panel.workspace !== workspace || this.workController.project !== workspace ||
            !this.panel.work || this.panel.work.id !== selection.id || this.panel.work.kind !== selection.kind)
            return false;
        const exact = selection.kind === 'task' ? this.workController.selectedTask?.id === selection.id :
            selection.kind === 'run' ? this.workController.selectedRun?.id === selection.id :
                this.workController.phase.selected?.id === selection.id;
        if (!exact) this.panel.selectWork(undefined);
        return exact && this.panel.workspace === workspace && this.workController.project === workspace &&
            this.panel.work?.id === selection.id && this.panel.work.kind === selection.kind;
    }
    async selectPromptStacks(): Promise<void> {
        if (this.module !== 'work') return;
        this.panel.setMode('work');
        this.selectWork();
        this.promptStacksOnly = true;
        this.render();
    }
    async refreshWork(): Promise<void> {
        if (this.panel.mode !== 'work') return;
        await Promise.all([this.workController?.refresh(), this.directController?.refresh()]);
        if (this.panel.work) await this.workController?.select(this.panel.work);
        void this.workController?.refreshGitChanges();
    }
    scheduleWorkRefresh(): void {
        if (this.workRefreshTimer || this.isDisposed || this.panel.mode !== 'work') return;
        this.workRefreshTimer = setTimeout(() => {
            this.workRefreshTimer = undefined;
            void this.refreshWork();
        }, 120);
    }

    private button(label: string, action: () => void, disabled = false): HTMLButtonElement {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.disabled = disabled;
        button.onclick = action;
        return button;
    }
    private composerActionButton(action: () => void, mode: 'send' | 'stop', label: string,
        disabled = false): HTMLButtonElement {
        const button = this.button('', action, disabled);
        button.className = 'dope-chat-composer-submit';
        button.title = label;
        button.setAttribute('aria-label', label);
        const icon = document.createElement('span');
        icon.className = codicon(mode === 'stop' ? 'debug-stop' : 'arrow-up');
        icon.setAttribute('aria-hidden', 'true');
        button.append(icon);
        return button;
    }
    private renderWorkTools(project: string, taskKey: string, locality: 'local' | 'hosted' | undefined,
        commandsAvailable: boolean, externalOffered = false, externalAvailable = false,
        validationAvailable = false, followUp?: { selected: WorkToolId[]; update: (ids: WorkToolId[]) => void },
        strategy: 'standard' | 'guided' | 'reasoning-autocomplete' = 'standard'): HTMLElement {
        const section = document.createElement('section'); section.className = 'dope-work-tools';
        section.tabIndex = -1;
        const heading = document.createElement('h3'); heading.textContent = 'Tools for this Work'; section.append(heading);
        if (locality === 'hosted') {
            const note = document.createElement('p'); note.className = 'dope-work-warning';
            note.textContent = 'This hosted provider cannot enforce individual Dope tool choices. Its existing sandbox and Work review still apply.';
            section.append(note); return section;
        }
        const resolved = followUp ? resolveWorkTools({ selected: followUp.selected }, commandsAvailable,
            externalAvailable, validationAvailable, strategy) :
            this.workTools.resolve(project, taskKey, commandsAvailable, externalAvailable, validationAvailable, strategy);
        const choice = followUp ? { selected: followUp.selected } : this.workTools.choice(project, taskKey);
        const catalog = workToolCatalogFor({ locality, commandsAvailable, validationAvailable,
            externalOffered, externalConsent: externalAvailable, strategy });
        const filters = workToolFilters(catalog, this.workTools.groups());
        const strip = document.createElement('div'); strip.className = 'dope-work-tool-groups';
        strip.setAttribute('role', 'toolbar'); strip.setAttribute('aria-label', 'Filter Work tools');
        const list = document.createElement('div'); list.className = 'dope-work-tool-list';
        const rows = new Map<string, HTMLElement>();
        const buttons: HTMLButtonElement[] = [];
        const filterKey = `${project}\u0000${taskKey}`;
        const show = (filter: typeof filters[number]) => {
            this.workToolFilter.set(filterKey, filter.id);
            for (const [id, row] of rows) row.hidden = !filter.tools.includes(id);
            for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.filter === filter.id));
        };
        for (const filter of filters) {
            const button = document.createElement('button'); button.type = 'button';
            button.className = 'dope-work-tool-filter'; button.textContent = filter.name;
            button.dataset.filter = filter.id;
            button.setAttribute('aria-pressed', String(filter.id === 'All'));
            button.onclick = () => show(filter);
            button.onkeydown = event => {
                const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                const index = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
                    delta ? (buttons.indexOf(button) + delta + buttons.length) % buttons.length : -1;
                if (index >= 0) { event.preventDefault(); buttons[index].focus(); buttons[index].click(); }
            };
            buttons.push(button); strip.append(button);
        }
        section.append(strip);
        for (const tool of catalog) {
            const label = document.createElement('label'); label.className = 'dope-work-tool-row';
            const box = document.createElement('input'); box.type = 'checkbox';
            box.setAttribute('aria-label', `Select ${tool.id}`);
            box.checked = choice.selected.includes(tool.id);
            box.disabled = !tool.available && !box.checked &&
                tool.unavailableReason !== 'Project observation consent is required';
            box.onchange = () => {
                const next = followUp ? { selected: [...followUp.selected] } : this.workTools.choice(project, taskKey);
                next.selected = box.checked ? [...new Set([...next.selected, tool.id])] :
                    next.selected.filter(id => id !== tool.id);
                if (followUp) followUp.update(next.selected as WorkToolId[]);
                else this.workTools.saveChoice(project, taskKey, next);
                this.render();
            };
            const name = document.createElement('span');
            name.textContent = `${tool.name} · ${tool.id}${tool.unavailableReason ? ' · Unavailable' : ''}`;
            name.title = `${tool.description}${tool.unavailableReason ? ` Unavailable: ${tool.unavailableReason}.` : ''}`;
            label.append(box, name); list.append(label); rows.set(tool.id, label);
        }
        section.append(list); show(filters.find(filter => filter.id === this.workToolFilter.get(filterKey)) ?? filters[0]);
        const effective = document.createElement('small');
        effective.textContent = `${choice.selected.length} selected · Effective: ${resolved.tools.join(', ') || 'none'}`;
        section.append(effective);
        const unavailableTools = catalog.filter(tool => tool.unavailableReason);
        if (unavailableTools.length) {
            const details = document.createElement('details'); details.className = 'dope-work-tool-unavailable';
            const summary = document.createElement('summary'); summary.textContent = `${unavailableTools.length} unavailable tools`;
            const reasons = document.createElement('ul');
            for (const tool of unavailableTools) {
                const item = document.createElement('li'); item.textContent = `${tool.id}: ${tool.unavailableReason}`;
                reasons.append(item);
            }
            details.append(summary, reasons); section.append(details);
        }
        if (resolved.tools.includes('find')) { const note = document.createElement('small');
            note.textContent = 'Find matches file and directory glob patterns in the selected Work view.';
            section.append(note); }
        if (resolved.tools.includes('run_validation')) { const note = document.createElement('small');
            note.textContent = 'Validation runs an exact Start Work target on a fingerprint-verified disposable snapshot. Dope still performs independent final validation.';
            section.append(note); }
        if (resolved.unavailable.length) { const unavailable = document.createElement('p');
            unavailable.className = 'dope-work-warning';
            unavailable.textContent = resolved.unavailable.join('; '); section.append(unavailable); }
        return section;
    }
    private async selectWork(selection?: WorkSelection, navigationOnly = false): Promise<void> {
        this.composingWork = false;
        if (!selection || this.lastWorkSelection?.kind !== selection.kind ||
            this.lastWorkSelection.id !== selection.id) {
            this.workMessageDraft = '';
            this.workSteerOpen = false;
            this.workChangesOpen = false;
            this.workChangesError = '';
        }
        if (selection) this.promptStacksOnly = false;
        const canonical = await this.workNavigator?.select(selection, navigationOnly);
        if (canonical) this.lastWorkSelection = canonical;
        if (!selection) await this.workController?.refresh();
    }
    private renderWorkComposer(): void {
        const controller = this.directController;
        if (!controller) return;
        const form = document.createElement('form'); form.className = 'dope-work-composer';
        form.setAttribute('aria-label', 'Prepare Work');
        const settings = document.createElement('section'); settings.className = 'dope-work-prepare-settings';
        if (controller.forkedFromRunId) {
            const fork = document.createElement('p'); fork.className = 'dope-work-detail';
            fork.textContent = `Fork from saved run ${controller.forkedFromRunId}. This creates a new task, ` +
                'model, tool selection and grant for review; no candidate is carried over.';
            settings.append(fork);
        }
        const prompt = document.createElement('textarea'); prompt.rows = 1; prompt.maxLength = 20000;
        prompt.setAttribute('aria-label', 'Work instructions'); prompt.placeholder = 'Describe one bounded task…';
        prompt.value = controller.instructions;
        const start = this.composerActionButton(() => void submit(), 'send', 'Start Work', !controller.canStart);
        start.classList.add('dope-work-prepare-submit');
        const syncStart = () => {
            start.disabled = !controller.canStart;
            const icon = start.firstElementChild as HTMLElement;
            icon.className = codicon(start.disabled ? 'circle-slash' : 'arrow-up');
        };
        const edit = () => { controller.edit(prompt.value.trim().split('\n')[0].slice(0, 1000), prompt.value);
            syncStart(); resizeChatInput(prompt); };
        prompt.oninput = edit;
        prompt.onkeydown = event => { if (shouldSendChatInput(event)) { event.preventDefault(); void submit(); } };
        const model = document.createElement('select'); model.setAttribute('aria-label', 'Coding Agent model');
        const follow = document.createElement('option'); follow.value = 'follow'; follow.textContent = 'Follow Coding Agent'; model.append(follow);
        for (const target of controller.exactTargets) { const option = document.createElement('option');
            option.value = `${target.connectionId}\u0000${target.modelId}`; option.textContent = target.label; model.append(option); }
        model.value = controller.policy.kind === 'exact' ? `${controller.policy.connectionId}\u0000${controller.policy.modelId}` : 'follow';
        const selectedModel = model.value;
        model.append(new Option('Manage Models', '__manage_models__'));
        model.onchange = () => { if (model.value === '__manage_models__') {
            model.value = selectedModel;
            void this.aiCenter?.openFromWork(this.id);
            return;
        } const target = controller.exactTargets.find(item =>
            `${item.connectionId}\u0000${item.modelId}` === model.value);
            controller.setPolicy(target ? { kind: 'exact', connectionId: target.connectionId, modelId: target.modelId } :
                { kind: 'follow-coding-agent' }); };
        const validation = document.createElement('input'); validation.type = 'text'; validation.maxLength = 160;
        const mode = document.createElement('select'); mode.setAttribute('aria-label', 'Work execution mode');
        mode.append(new Option('Direct Work — Default', 'direct'),
            new Option('Isolated Work', 'isolated'));
        mode.value = controller.executionMode;
        const modeLabel = document.createElement('label'); modeLabel.className = 'dope-work-validation-label';
        modeLabel.append('Execution mode', mode);
        const strategy = document.createElement('select');
        strategy.setAttribute('aria-label', 'Agent strategy');
        strategy.append(new Option('Standard Agent — Default', 'standard'),
            new Option('Guided Agent', 'guided'),
            new Option('Reasoning + Autocomplete', 'reasoning-autocomplete'));
        strategy.value = controller.executionStrategy;
        strategy.disabled = controller.resolved?.locality === 'hosted';
        const strategyLabel = document.createElement('label'); strategyLabel.className = 'dope-work-validation-label';
        strategyLabel.append('Agent strategy', strategy);
        const guidedNotice = document.createElement('p'); guidedNotice.className = 'dope-work-prepare-warning';
        guidedNotice.textContent = controller.executionStrategy === 'guided' ?
            'Research and Planning use read-only tools before isolated implementation steps.' :
            controller.executionStrategy === 'reasoning-autocomplete' ?
                'Select exact reasoning and autocomplete models, then select Ask Quill for code. This mode requires a fresh Quill candidate before each edit or write.' : '';
        strategy.onchange = () => {
            if (!['standard', 'guided', 'reasoning-autocomplete'].includes(strategy.value)) { strategy.value = controller.executionStrategy; return; }
            controller.setExecutionStrategy(strategy.value as typeof controller.executionStrategy);
            autocompleteLabel.hidden = controller.executionStrategy !== 'reasoning-autocomplete';
            const next = this.renderWorkTools(controller.project ?? '', 'direct', controller.resolved?.locality,
                hasApprovedWorkCommand(controller.validationCommand), !!controller.mcpOffer, controller.mcpAccepted,
                !!controller.validationCommand.trim(), undefined, controller.executionStrategy);
            toolSection.replaceWith(next); toolSection = next;
            guidedNotice.textContent = controller.executionStrategy === 'guided' ?
                'Research and Planning use read-only tools before isolated implementation steps.' :
                controller.executionStrategy === 'reasoning-autocomplete' ?
                    'Select exact reasoning and autocomplete models, then select Ask Quill for code. This mode requires a fresh Quill candidate before each edit or write.' : '';
            researchLimitLabel.hidden = controller.executionStrategy !== 'guided';
            syncStart();
        };
        const researchLimit = document.createElement('input');
        researchLimit.type = 'text'; researchLimit.inputMode = 'numeric';
        researchLimit.placeholder = 'No limit';
        researchLimit.setAttribute('aria-label', 'Research & Planning time limit in minutes');
        researchLimit.value = controller.researchPlanLimitMinutes;
        researchLimit.oninput = () => { controller.setResearchPlanLimitMinutes(researchLimit.value); syncStart(); };
        const researchLimitLabel = document.createElement('label');
        researchLimitLabel.className = 'dope-work-validation-label';
        researchLimitLabel.append('Research & Planning time limit (minutes)', researchLimit);
        researchLimitLabel.hidden = controller.executionStrategy !== 'guided';
        const autocomplete = document.createElement('select');
        autocomplete.setAttribute('aria-label', 'Autocomplete model');
        autocomplete.append(new Option('Select exact autocomplete model', ''));
        for (const target of controller.exactAutocompleteTargets) autocomplete.append(
            new Option(target.label, `${target.connectionId}\u0000${target.modelId}`));
        autocomplete.value = controller.autocompleteModel ?
            `${controller.autocompleteModel.connectionId}\u0000${controller.autocompleteModel.modelId}` : '';
        autocomplete.onchange = () => { controller.setAutocompleteModel(controller.exactAutocompleteTargets.find(target =>
            `${target.connectionId}\u0000${target.modelId}` === autocomplete.value)); syncStart(); };
        const autocompleteLabel = document.createElement('label');
        autocompleteLabel.className = 'dope-work-validation-label';
        autocompleteLabel.append('Autocomplete model', autocomplete);
        autocompleteLabel.hidden = controller.executionStrategy !== 'reasoning-autocomplete';
        const reasoning = document.createElement('select'); reasoning.setAttribute('aria-label', 'Pi reasoning level');
        for (const level of ['off', 'low', 'medium', 'high'] as const) {
            const option = new Option(level[0].toUpperCase() + level.slice(1), level);
            option.disabled = !!controller.resolved && !controller.resolved.reasoningLevels.includes(level);
            reasoning.append(option);
        }
        reasoning.value = controller.reasoningLevel;
        reasoning.disabled = controller.resolved?.locality === 'hosted';
        reasoning.onchange = () => controller.setReasoningLevel(reasoning.value as typeof controller.reasoningLevel);
        const reasoningLabel = document.createElement('label'); reasoningLabel.className = 'dope-work-validation-label';
        reasoningLabel.append('Reasoning', reasoning);
        const modeDetail = document.createElement('p'); modeDetail.className = 'dope-work-detail';
        modeDetail.textContent = controller.executionMode === 'direct' ?
            'The agent edits your open project as it works. Changes appear in the editor immediately. You can review changes and safely revert agent-owned edits.' :
            'The agent edits a separate copy. Your project stays unchanged until you review and accept the candidate.';
        const directUnavailable = document.createElement('p'); directUnavailable.className = 'dope-work-prepare-warning';
        directUnavailable.textContent = controller.resolved?.locality === 'hosted' && controller.executionMode === 'direct' ?
            'Direct Work is unavailable for this hosted model. Select Isolated Work to continue.' : '';
        mode.onchange = () => { controller.setExecutionMode(mode.value as 'isolated' | 'direct');
            modeDetail.textContent = controller.executionMode === 'direct' ?
                'The agent edits your open project as it works. Changes appear in the editor immediately. You can review changes and safely revert agent-owned edits.' :
                'The agent edits a separate copy. Your project stays unchanged until you review and accept the candidate.';
            directUnavailable.textContent = controller.resolved?.locality === 'hosted' && controller.executionMode === 'direct' ?
                'Direct Work is unavailable for this hosted model. Select Isolated Work to continue.' : '';
            validationLabel.firstChild!.textContent = 'Validation command (optional)';
            validation.setAttribute('aria-label', validationLabel.firstChild!.textContent ?? 'Validation command');
            syncStart(); };
        validation.value = controller.validationCommand;
        validation.setAttribute('aria-label', 'Validation command (optional)');
        const validationLabel = document.createElement('label'); validationLabel.className = 'dope-work-validation-label';
        validationLabel.append('Validation command (optional)', validation);
        let toolSection = this.renderWorkTools(controller.project ?? '', 'direct', controller.resolved?.locality,
            hasApprovedWorkCommand(controller.validationCommand), !!controller.mcpOffer, controller.mcpAccepted,
            !!controller.validationCommand.trim(), undefined, controller.executionStrategy);
        validation.oninput = () => { controller.setValidation(validation.value, false);
            const next = this.renderWorkTools(controller.project ?? '', 'direct', controller.resolved?.locality,
                hasApprovedWorkCommand(controller.validationCommand), !!controller.mcpOffer, controller.mcpAccepted,
                !!controller.validationCommand.trim(), undefined, controller.executionStrategy);
            toolSection.replaceWith(next); toolSection = next;
            syncStart(); };
        const lint = document.createElement('input');
        lint.value = controller.lintCommand; lint.maxLength = 160;
        lint.placeholder = 'e.g. python3 -m py_compile {file}';
        lint.setAttribute('aria-label', 'Lint command (local Pi Work only; use {file})');
        const lintLabel = document.createElement('label'); lintLabel.className = 'dope-work-validation-label';
        lintLabel.append('Lint command (local Pi Work only; use {file})', lint);
        lint.oninput = () => { controller.setLint(lint.value, false); syncStart(); };
        const mcpLabel = document.createElement('label'); mcpLabel.className = 'dope-work-grant';
        const mcp = document.createElement('input'); mcp.type = 'checkbox';
        mcp.checked = controller.mcpAccepted;
        mcp.onchange = () => { controller.acceptMCPObservation(mcp.checked);
            syncStart(); };
        if (controller.mcpOffer) mcpLabel.append(mcp,
            ` Allow one ${controller.mcpOffer.serverId} ${controller.mcpOffer.toolName} observation for this Work task; approve the call separately`);
        const hostedLabel = document.createElement('label'); hostedLabel.className = 'dope-work-grant';
        const hosted = document.createElement('input'); hosted.type = 'checkbox';
        hosted.checked = controller.hostedProjectDataAuthorized;
        hosted.onchange = () => { controller.authorizeHostedProjectData(hosted.checked); syncStart(); };
        hostedLabel.append(hosted, ' Authorize sending project data to the hosted Coding Agent');
        const hostedMode = document.createElement('p'); hostedMode.className = 'dope-work-detail';
        hostedMode.textContent = 'Hosted Work runs once. This model does not support queued messages, Finish Work, or a persistent conversation.';
        const status = document.createElement('p'); status.setAttribute('role', 'status');
        status.textContent = controller.message || controller.targetMessage;
        const unavailable = !controller.resolved;
        if (unavailable) status.className = 'dope-work-prepare-warning';
        const readiness = document.createElement('div');
        readiness.className = 'dope-chat-error-bubble dope-work-prepare-readiness';
        if (unavailable) {
            const openAI = this.button('Open AI Center', () => { void this.aiCenter?.openFromWork(this.id); });
            readiness.append(status, openAI);
        }
        const finishStart = async (run: Awaited<ReturnType<typeof controller.start>>) => {
            if (run) {
                if (this.workNewParent) this.workList.placeItem(`run:${run.id}`, this.workNewParent);
                this.workNewParent = '';
                await this.workController?.refresh(); await this.selectWork({ kind: 'run', id: run.id });
            }
        };
        const launch = async (startWork: () => Promise<AgentRun | undefined>) => {
            if (!controller.canStart || this.workStartingPrompt) return;
            const attempt = ++this.workStartAttempt;
            const project = this.panel.workspace;
            this.workStartingPrompt = controller.instructions;
            this.render();
            try {
                const run = await startWork();
                if (attempt === this.workStartAttempt && project === this.panel.workspace)
                    await finishStart(run);
            } finally {
                if (attempt === this.workStartAttempt) {
                    this.workStartingPrompt = undefined;
                    this.render();
                }
            }
        };
        const submit = () => launch(() => controller.start());
        const dirty = controller.worktreeReview;
        start.hidden = !!dirty && !dirty.clean;
        const dirtyPanel = document.createElement('section'); dirtyPanel.className = 'dope-work-dirty-review';
        if (dirty && !dirty.clean) {
            const title = document.createElement('strong'); title.textContent = dirty.sourceKind === 'folder' ?
                'Existing folder files' : 'Uncommitted project changes';
            const detail = document.createElement('p');
            detail.textContent = `${dirty.paths.length} ${dirty.sourceKind === 'folder' ? 'existing' : 'changed'} file${dirty.paths.length === 1 ? '' : 's'}. ` +
                'Work can use this exact snapshot. Existing changes stay in your project.';
            const paths = document.createElement('ul'); paths.className = 'dope-work-dirty-paths';
            for (const path of dirty.paths) { const item = document.createElement('li'); item.textContent = path;
                paths.append(item); }
            const commit = document.createElement('input'); commit.type = 'text'; commit.maxLength = 120;
            commit.setAttribute('aria-label', 'Commit message'); commit.value = controller.commitMessage;
            commit.oninput = () => { controller.commitMessage = commit.value; };
            const actions = document.createElement('div'); actions.className = 'dope-work-dirty-actions';
            actions.append(this.button(dirty.sourceKind === 'folder' ? 'Use these files and start' : 'Continue without commit',
                () => void launch(() => controller.start(true)), controller.busy));
            if (dirty.sourceKind !== 'folder') actions.append(this.button('Commit listed changes and start',
                () => void launch(() => controller.commitWorktree()), controller.busy));
            actions.append(this.button('Cancel', () => controller.cancelWorktreeReview(), controller.busy));
            dirtyPanel.append(title, detail, paths, ...(dirty.sourceKind === 'folder' ? [] : [commit]), actions);
        }
        form.onsubmit = event => { event.preventDefault(); void submit(); };
        settings.append(...(unavailable ? [readiness] : []), modeLabel, strategyLabel, autocompleteLabel, researchLimitLabel, guidedNotice,
            reasoningLabel, modeDetail,
            directUnavailable, toolSection, validationLabel, lintLabel,
            ...(controller.mcpOffer ? [mcpLabel] : []),
            ...(controller.resolved?.locality === 'hosted' ? [hostedMode, hostedLabel] : []),
            ...(dirty && !dirty.clean ? [dirtyPanel] : []), ...(unavailable ? [] : [status]));
        const composer = document.createElement('div'); composer.className = 'dope-chat-composer dope-work-prepare-composer';
        const inputWrap = document.createElement('div'); inputWrap.className = 'dope-chat-input-wrap';
        inputWrap.append(prompt);
        const toolbar = document.createElement('div'); toolbar.className = 'dope-chat-composer-toolbar';
        const menu = document.createElement('div'); menu.className = 'dope-chat-composer-menu'; menu.popover = 'auto';
        menu.id = `${this.id}-work-composer-actions`;
        menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Work options');
        const more = this.button('', () => {
            if (menu.matches(':popover-open')) { menu.hidePopover(); return; }
            const bounds = more.getBoundingClientRect();
            menu.style.left = `${Math.max(8, Math.min(bounds.left, window.innerWidth - 208))}px`;
            menu.style.bottom = `${Math.max(8, window.innerHeight - bounds.top + 6)}px`;
            menu.showPopover();
            menu.querySelector<HTMLElement>('button')?.focus();
        });
        more.className = 'dope-chat-composer-more'; more.title = 'Work options';
        more.setAttribute('aria-label', 'Work options'); more.setAttribute('aria-haspopup', 'dialog');
        more.setAttribute('aria-controls', menu.id); more.setAttribute('aria-expanded', 'false');
        const addIcon = document.createElement('span'); addIcon.className = codicon('add');
        addIcon.setAttribute('aria-hidden', 'true'); more.append(addIcon);
        menu.addEventListener('toggle', () => more.setAttribute('aria-expanded', String(menu.matches(':popover-open'))));
        const menuAction = (label: string, icon: string, getTarget: () => HTMLElement) => {
            const action = this.button('', () => { menu.hidePopover(); const target = getTarget();
                target.scrollIntoView({ block: 'nearest' });
                target.focus(); });
            const glyph = document.createElement('span'); glyph.className = codicon(icon);
            glyph.setAttribute('aria-hidden', 'true'); action.append(glyph, document.createTextNode(label));
            menu.append(action);
        };
        menuAction('Tools for this Work', 'tools', () => toolSection);
        menuAction('Validation command', 'check', () => validation);
        menuAction('Lint command', 'check', () => lint);
        const modelPicker = document.createElement('label'); modelPicker.className = 'dope-chat-model-picker';
        const modelIcon = document.createElement('span'); modelIcon.className = codicon('sparkle');
        modelIcon.setAttribute('aria-hidden', 'true'); modelPicker.append(modelIcon, model);
        toolbar.append(more, modelPicker, start);
        composer.append(menu, inputWrap, toolbar);
        syncStart();
        resizeChatInput(prompt);
        form.append(settings, composer);
        this.content.append(form);
    }
    private clearWorkListDrop(): void {
        this.content.querySelectorAll('.dope-chat-drop-before, .dope-chat-drop-after, .dope-chat-drop-inside')
            .forEach(element => element.classList.remove('dope-chat-drop-before', 'dope-chat-drop-after', 'dope-chat-drop-inside'));
    }
    private endWorkListDrag(): void {
        this.workListDrag = undefined;
        this.clearWorkListDrop();
        this.content.querySelector('.dope-work-selector-list')?.classList.remove('dope-chat-list-dragging');
    }
    private beginWorkListDrag(event: DragEvent, kind: 'item' | 'folder', id: string): void {
        if (kind === 'folder' && (event.target as HTMLElement).closest('button') ||
            kind === 'item' && (event.target as HTMLElement).closest('.dope-chat-row-more')) {
            event.preventDefault(); return;
        }
        this.workListDrag = { kind, id };
        this.content.querySelector('.dope-work-selector-list')?.classList.add('dope-chat-list-dragging');
        event.dataTransfer?.setData('text/plain', id);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    }
    private dropWorkList(event: DragEvent, parentPath: string, before?: string): void {
        event.preventDefault(); event.stopPropagation();
        const dragged = this.workListDrag;
        this.endWorkListDrag();
        if (!dragged) return;
        if (dragged.kind === 'item') this.workList.placeItem(dragged.id, parentPath, before);
        else {
            const next = this.workList.placeFolder(dragged.id, parentPath, before);
            if (next) {
                const opened = [...this.openWorkFolders].map(path =>
                    path === dragged.id || path.startsWith(`${dragged.id}/`) ? next + path.slice(dragged.id.length) : path);
                this.openWorkFolders.clear(); opened.forEach(path => this.openWorkFolders.add(path));
            }
        }
        if (parentPath) this.openWorkFolders.add(parentPath);
        this.render();
    }
    private renderWorkList(rows: WorkRow[], rowButton: (row: WorkRow) => HTMLElement): void {
        if (this.workFolderCreateOpen) {
            const form = document.createElement('form'); form.className = 'dope-chat-new-folder-form';
            const input = document.createElement('input'); input.className = 'dope-chat-new-folder-input';
            input.setAttribute('aria-label', 'New Work folder name'); input.placeholder = 'New folder name';
            input.value = this.workFolderCreateDraft; input.maxLength = 80;
            input.oninput = () => { this.workFolderCreateDraft = input.value; this.workFolderCreateError = ''; };
            const add = this.button('', () => void create()); add.type = 'submit';
            add.className = 'dope-chat-new-folder-submit'; add.setAttribute('aria-label', 'Create Work folder');
            const icon = document.createElement('span'); icon.className = codicon('add'); add.append(icon);
            const create = () => {
                const name = this.workFolderCreateDraft.trim();
                if (!name) return;
                const path = this.workList.createFolder('', name);
                if (!path) { this.workFolderCreateError = 'Choose a unique folder name without a slash.'; this.render(); return; }
                this.workFolderCreateOpen = false; this.workFolderCreateDraft = ''; this.workFolderCreateError = '';
                this.render();
            };
            form.onsubmit = event => { event.preventDefault(); create(); };
            input.onkeydown = event => {
                if (event.key === 'Escape') { event.preventDefault(); this.workFolderCreateOpen = false; this.render(); }
            };
            form.append(input, add);
            if (this.workFolderCreateError) {
                const error = document.createElement('span'); error.className = 'dope-chat-new-folder-error';
                error.setAttribute('role', 'alert'); error.textContent = this.workFolderCreateError; form.append(error);
            }
            this.content.append(form);
        }
        const nav = document.createElement('nav');
        nav.className = 'dope-chat-selector-list dope-work-selector-list';
        nav.setAttribute('aria-label', 'Work items and folders');
        const tree = this.workList.tree(rows);
        const renderTree = (node: WorkTree): HTMLUListElement => {
            const list = document.createElement('ul'); list.className = 'dope-chat-tree';
            for (const folder of node.folders) {
                const item = document.createElement('li'); item.className = 'dope-chat-folder';
                const details = document.createElement('details'); details.open = this.openWorkFolders.has(folder.path);
                details.ontoggle = () => {
                    if (!details.isConnected) return;
                    if (details.open) {
                        this.openWorkFolders.add(folder.path);
                        const hasItems = (branch: WorkTree): boolean => branch.rows.length > 0 || branch.folders.some(hasItems);
                        if (!hasItems(folder)) {
                            details.classList.add('dope-chat-empty-folder-blink');
                            window.setTimeout(() => { if (!details.isConnected) return;
                                details.open = false; details.classList.remove('dope-chat-empty-folder-blink'); }, 520);
                        }
                    } else this.openWorkFolders.delete(folder.path);
                };
                const summary = document.createElement('summary'); summary.draggable = true;
                summary.ondragstart = event => this.beginWorkListDrag(event, 'folder', folder.path);
                summary.ondragend = () => this.endWorkListDrag();
                const dropMode = (event: DragEvent): 'before' | 'after' | 'inside' => {
                    if (this.workListDrag?.kind === 'item') return 'inside';
                    const ratio = (event.clientY - summary.getBoundingClientRect().top) / summary.clientHeight;
                    return ratio < .25 ? 'before' : ratio > .75 ? 'after' : 'inside';
                };
                summary.ondragover = event => {
                    const drag = this.workListDrag;
                    if (!drag || drag.kind === 'folder' &&
                        (folder.path === drag.id || folder.path.startsWith(`${drag.id}/`))) return;
                    event.preventDefault(); event.stopPropagation(); this.clearWorkListDrop();
                    summary.classList.add(`dope-chat-drop-${dropMode(event)}`);
                };
                summary.ondrop = event => {
                    const drag = this.workListDrag;
                    if (!drag || drag.kind === 'folder' &&
                        (folder.path === drag.id || folder.path.startsWith(`${drag.id}/`))) return;
                    const mode = dropMode(event);
                    if (drag.kind === 'item' || mode === 'inside') this.dropWorkList(event, folder.path);
                    else {
                        const siblings = node.folders.filter(entry => entry.path !== drag.id);
                        const next = siblings[siblings.indexOf(folder) + (mode === 'after' ? 1 : 0)];
                        this.dropWorkList(event, node.path, next?.path);
                    }
                };
                const name = folder.path.split('/').at(-1)!;
                summary.setAttribute('aria-label', name);
                const closed = document.createElement('span');
                closed.className = `${codicon('folder')} dope-chat-folder-icon-closed`;
                closed.dataset.color = folder.color; closed.setAttribute('aria-hidden', 'true');
                const opened = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                opened.classList.add('dope-chat-folder-icon-open'); opened.setAttribute('viewBox', '0 0 16 16');
                opened.setAttribute('aria-hidden', 'true'); opened.dataset.color = folder.color;
                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                path.setAttribute('d', 'M2.5 3h3.2l1.5 1.5H12.5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 1 11.5v-7A1.5 1.5 0 0 1 2.5 3Z');
                opened.append(path);
                const label = document.createElement('span'); label.className = 'dope-chat-folder-name'; label.textContent = name;
                summary.append(closed, opened, label);
                const controls = document.createElement('div'); controls.className = 'dope-chat-folder-controls';
                const menu = document.createElement('div');
                menu.className = 'dope-chat-composer-menu dope-chat-row-menu dope-chat-folder-menu';
                menu.popover = 'auto'; menu.setAttribute('role', 'menu');
                menu.id = `${this.id}-work-folder-${encodeURIComponent(folder.path)}`;
                menu.setAttribute('aria-label', `Actions for Work folder ${name}`);
                let openOnPointerDown = false;
                const more = this.button('⋯', () => {
                    if (openOnPointerDown || menu.matches(':popover-open')) {
                        openOnPointerDown = false;
                        if (menu.matches(':popover-open')) menu.hidePopover(); return;
                    }
                    menu.showPopover();
                    const bounds = more.getBoundingClientRect(), width = menu.offsetWidth, height = menu.offsetHeight;
                    menu.style.left = `${Math.max(8, Math.min(bounds.right - width, window.innerWidth - width - 8))}px`;
                    menu.style.top = `${bounds.bottom + height + 8 <= window.innerHeight ? bounds.bottom + 4 : Math.max(8, bounds.top - height - 4)}px`;
                    menu.querySelector<HTMLButtonElement>('button')?.focus();
                });
                more.className = 'dope-chat-row-more';
                more.addEventListener('pointerdown', () => { openOnPointerDown = menu.matches(':popover-open'); });
                more.setAttribute('aria-label', `Actions for Work folder ${name}`);
                more.setAttribute('aria-haspopup', 'menu'); more.setAttribute('aria-controls', menu.id);
                menu.addEventListener('toggle', () => more.setAttribute('aria-expanded', String(menu.matches(':popover-open'))));
                menu.addEventListener('keydown', event => { if (event.key === 'Escape') { menu.hidePopover(); more.focus(); } });
                const colorLabel = document.createElement('div'); colorLabel.className = 'dope-chat-menu-color-label';
                colorLabel.textContent = 'Folder color';
                const colors = document.createElement('div'); colors.className = 'dope-chat-menu-colors';
                for (const color of CHAT_COLORS) {
                    const choice = this.button('', () => {
                        menu.hidePopover(); this.workList.setFolderColor(folder.path, color); this.render();
                    });
                    choice.dataset.color = color; choice.setAttribute('role', 'menuitemradio');
                    choice.setAttribute('aria-label', `${color} folder color`);
                    choice.setAttribute('aria-checked', String(folder.color === color)); colors.append(choice);
                }
                const divider = document.createElement('div'); divider.className = 'dope-chat-menu-divider';
                const remove = this.button('', () => {
                    menu.hidePopover();
                    const count = rows.filter(row => {
                        const place = this.workList.placement(workRowKey(row)).folderPath;
                        return place === folder.path || place.startsWith(`${folder.path}/`);
                    }).length;
                    if (count && !window.confirm(`Delete folder “${name}” and move its ${count} Work item${count === 1 ? '' : 's'} to the parent folder?`)) return;
                    this.workList.deleteFolder(folder.path); this.openWorkFolders.delete(folder.path); this.render();
                });
                remove.className = 'dope-chat-folder-delete'; remove.setAttribute('role', 'menuitem');
                remove.setAttribute('aria-label', `Delete Work folder ${name}`);
                const trash = document.createElement('span'); trash.className = codicon('trash'); trash.setAttribute('aria-hidden', 'true');
                remove.append(trash, 'Delete Folder'); menu.append(colorLabel, colors, divider, remove);
                const add = this.button('', () => {
                    if (!this.canCreateWorkFromToolbar) return;
                    this.prepareNewWork(folder.path);
                });
                add.setAttribute('aria-label', `New Work in folder ${name}`);
                const addIcon = document.createElement('span'); addIcon.className = codicon('add'); add.append(addIcon);
                controls.append(more, add);
                for (const control of [more, add]) control.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); });
                summary.append(controls); details.append(summary, renderTree(folder)); item.append(details, menu); list.append(item);
            }
            for (const row of node.rows) { const item = document.createElement('li'); item.append(rowButton(row)); list.append(item); }
            return list;
        };
        nav.append(renderTree(tree));
        if (rows.every(row => this.workList.isRemoved(workRowKey(row)))) {
            const empty = document.createElement('p');
            empty.className = 'dope-work-list-empty';
            empty.setAttribute('role', 'status');
            empty.textContent = rows.length ? 'No Work in the list.' : 'No Work yet.';
            nav.append(empty);
        }
        const rootDrop = document.createElement('div'); rootDrop.className = 'dope-chat-root-drop';
        rootDrop.textContent = 'Move to top level';
        rootDrop.ondragover = event => { if (!this.workListDrag) return; event.preventDefault(); };
        rootDrop.ondrop = event => this.dropWorkList(event, '');
        nav.append(rootDrop); this.content.append(nav);
    }
    private workDisplayTitle(work: WorkSelection): string {
        const controller = this.workController;
        return this.workList.title(`${work.kind}:${work.id}`) ?? (controller ? workTitle(work,
            work.kind === 'run' && controller.selectedRun?.id === work.id ? controller.selectedRun : undefined,
            (work.kind === 'task' && controller.selectedTask?.id === work.id ||
                work.kind === 'run' && controller.selectedRun?.id === work.id) ? controller.selectedTask : undefined,
            work.kind === 'sequence' && controller.phase.selected?.id === work.id ? controller.phase.selected : undefined) : 'Work');
    }
    private renderWork(): void {
        const work = this.panel.work, controller = this.workController;
        this.workList.attach(this.panel.workspace ?? '');
        const key = work && `${work.kind}:${work.id}`;
        if (key !== this.workScrollKey) {
            this.cancelWorkAnimation?.(); this.workAnimationUntil = 0;
            if (this.workRevealTimer) clearTimeout(this.workRevealTimer);
            this.workRevealTimer = undefined; this.workReveal.reset();
            this.workScrollKey = key; this.workFollow.select(key); this.workSelectionChanged = true;
            this.workDetailsOpen = false;
            this.workSettingsOpen = false;
            this.workSettingsClosing = false;
            this.workSettingsEntering = false;
        }
        if (this.titleEditingWorkKey && this.titleEditingWorkKey !== key) this.titleEditingWorkKey = undefined;
        if (work) {
            const header = document.createElement('header');
            header.className = 'dope-chat-title-card dope-work-title-card';
            const title = this.workDisplayTitle(work);
            const fullTitle = this.workList.title(key!) ??
                (work.kind !== 'sequence' ? controller?.selectedTask?.objective : undefined) ?? title;
            if (this.titleEditingWorkKey === key) {
                const input = document.createElement('input');
                input.className = 'dope-chat-title-input'; input.setAttribute('aria-label', 'Work title');
                input.maxLength = 200; input.value = this.workTitleDraft;
                input.oninput = () => { this.workTitleDraft = input.value; };
                input.onkeydown = event => {
                    if (event.key === 'Enter') { event.preventDefault(); this.toggleWorkTitleEditing(key!, title); }
                    else if (event.key === 'Escape') { this.titleEditingWorkKey = undefined; this.render(); }
                };
                header.append(input);
            } else {
                const heading = document.createElement('h2'); heading.textContent = title;
                heading.title = fullTitle; header.append(heading);
            }
            const editTitle = this.button('', () => this.toggleWorkTitleEditing(key!, title), !this.panel.workspace);
            editTitle.className = 'dope-chat-title-edit';
            editTitle.setAttribute('aria-label', this.titleEditingWorkKey === key ? 'Save Work title' : 'Edit Work title');
            editTitle.title = this.titleEditingWorkKey === key ? 'Save Work title' : 'Edit Work title';
            const editIcon = document.createElement('span'); editIcon.className = codicon('edit');
            editIcon.setAttribute('aria-hidden', 'true'); editTitle.append(editIcon);
            header.append(editTitle);
            this.content.append(header);
        }
        if (this.backendOffline || this.workAttachmentError) return;
        if (!controller?.handle) return;
        if (work && controller.selectionState !== 'attached') {
            const detail = document.createElement('p'); detail.setAttribute('role', 'status');
            detail.textContent = controller.selectionState === 'loading' ? 'Loading Work detail…' :
                controller.selectionState === 'not-found' ? 'Work was not found in this project.' :
                    controller.selectionState === 'unavailable' ?
                        controller.message || controller.phase.message || 'Work detail is unavailable.' :
                        'Select Work to continue.';
            this.content.append(detail);
            if (controller.selectionState === 'unavailable' || controller.selectionState === 'not-found')
                this.content.append(this.button('Retry', () => void this.restoreWorkSelection()));
            return;
        }
        if (!work && this.workStartingPrompt) {
            const heading = document.createElement('header');
            heading.className = 'dope-chat-title-card dope-work-title-card';
            const title = document.createElement('h2');
            const objective = this.directController?.objective || 'Work';
            title.textContent = compactWorkTitle(objective);
            title.title = objective;
            heading.append(title); this.content.append(heading);
            const region = document.createElement('section'); region.className = 'dope-chat-transcript-region';
            region.setAttribute('aria-label', 'Selected Work');
            const scroll = document.createElement('div'); scroll.className = 'dope-chat-scroll dope-work-scroll';
            scroll.setAttribute('role', 'log'); scroll.setAttribute('aria-label', 'Work transcript');
            const conversation = renderWorkConversation(this.markdown, [], undefined,
                this.workStartingPrompt);
            conversation.dataset.color = 'blue';
            const activity = document.createElement('details');
            activity.className = 'dope-chat-stream-activity dope-work-run-activity';
            activity.open = true;
            const summary = document.createElement('summary'); summary.textContent = 'Working…';
            activity.append(summary); conversation.append(activity);
            scroll.append(conversation);
            region.append(scroll); this.content.append(region);
            const composer = document.createElement('form');
            composer.className = 'dope-work-conversation-composer dope-chat-composer';
            composer.setAttribute('aria-label', 'Work message composer');
            const inputWrap = document.createElement('div'); inputWrap.className = 'dope-chat-input-wrap';
            const input = document.createElement('textarea'); input.rows = 1; input.disabled = true;
            input.setAttribute('aria-label', 'Message Work agent');
            input.placeholder = 'Message the Work agent…';
            inputWrap.append(input);
            const toolbar = document.createElement('div'); toolbar.className = 'dope-chat-composer-toolbar';
            const mode = document.createElement('span'); mode.className = 'dope-work-composer-mode';
            mode.textContent = 'Starting Work…';
            toolbar.append(mode, this.composerActionButton(() => {}, 'send', 'Queue message', true));
            composer.append(inputWrap, toolbar); this.content.append(composer);
            return;
        }
        if (!work && this.composingWork) { this.renderWorkComposer(); return; }
        if (work && (controller.message || work.kind === 'sequence' && controller.phase.message)) {
            const status = document.createElement('p'); status.setAttribute('role', 'status');
            status.textContent = (controller.message || controller.phase.message).replaceAll('Phase Stack', 'Prompt Stack');
            this.content.append(status);
        }
        if (!work) {
            const groups = workRows(controller.tasks, controller.runs, controller.phase.sequences);
            if (this.workListProject !== (this.panel.workspace ?? '')) {
                this.workListProject = this.panel.workspace ?? '';
                this.openWorkFolders.clear();
                this.workFolderCreateOpen = false;
                this.workNewParent = '';
            }
            this.workList.attach(this.panel.workspace ?? '');
            const section = (heading: string) => {
                const details = document.createElement('details');
                details.className = 'dope-work-section';
                details.open = this.workSectionsOpen.stacks;
                details.ontoggle = () => { this.workSectionsOpen.stacks = details.open; };
                const summary = document.createElement('summary'); summary.textContent = heading;
                const body = document.createElement('div'); body.className = 'dope-work-section-body';
                details.append(summary, body);
                return { details, body };
            };
            const rowButton = (row: WorkRow): HTMLElement => {
                const container = document.createElement('div'); container.className = 'dope-chat-row dope-work-list-row';
                const rowKey = workRowKey(row);
                container.draggable = true;
                container.ondragstart = event => this.beginWorkListDrag(event, 'item', rowKey);
                container.ondragend = () => this.endWorkListDrag();
                container.ondragover = event => {
                    if (!this.workListDrag || this.workListDrag.kind !== 'item' || this.workListDrag.id === rowKey) return;
                    event.preventDefault(); event.stopPropagation(); this.clearWorkListDrop();
                    container.classList.add(`dope-chat-drop-${event.clientY < container.getBoundingClientRect().top + container.clientHeight / 2 ? 'before' : 'after'}`);
                };
                container.ondrop = event => {
                    if (!this.workListDrag || this.workListDrag.kind !== 'item') return;
                    const after = event.clientY >= container.getBoundingClientRect().top + container.clientHeight / 2;
                    const tree = this.workList.tree([...groups.running, ...groups.history]);
                    const find = (node: WorkTree): WorkTree | undefined =>
                        node.rows.some(entry => workRowKey(entry) === rowKey) ? node : node.folders.map(find).find(Boolean);
                    const parent = find(tree);
                    const siblings = parent?.rows.filter(entry => workRowKey(entry) !== this.workListDrag?.id) ?? [];
                    const index = siblings.findIndex(entry => workRowKey(entry) === rowKey);
                    const before = siblings[index + (after ? 1 : 0)];
                    this.dropWorkList(event, parent?.path ?? '', before ? workRowKey(before) : undefined);
                };
                const button = this.button('', () => this.selectWork(row.selection));
                button.className = 'dope-chat-select dope-work-row';
                button.draggable = true;
                button.ondragstart = event => { event.stopPropagation(); this.beginWorkListDrag(event, 'item', rowKey); };
                button.ondragend = () => this.endWorkListDrag();
                button.dataset.workKey = `${row.selection.kind}:${row.selection.id}`;
                button.dataset.status = row.status;
                const displayTitle = this.workList.title(rowKey) ?? row.title;
                button.setAttribute('aria-label', `${displayTitle} · ${row.status}: ${row.activity}`);
                button.dataset.dopeTooltip = this.workList.title(rowKey) ?? row.fullTitle ?? displayTitle;
                button.setAttribute('aria-current', this.lastWorkSelection?.kind === row.selection.kind &&
                    this.lastWorkSelection.id === row.selection.id ? 'true' : 'false');
                const cue = document.createElement('span'); cue.className = 'dope-chat-color-dot';
                cue.dataset.color = this.workList.color(rowKey); cue.setAttribute('aria-hidden', 'true');
                const title = document.createElement('span'); title.className = 'dope-work-row-title'; title.textContent = displayTitle;
                const time = document.createElement('time'); time.dateTime = row.updatedAt;
                const date = new Date(row.updatedAt);
                time.textContent = Number.isFinite(date.getTime()) ? `${date.getMonth() + 1}/${date.getDate()}` : '';
                time.title = Number.isFinite(date.getTime()) ? date.toLocaleDateString() : '';
                const state = document.createElement('span'); state.className = 'dope-work-list-status';
                state.dataset.status = row.status;
                state.setAttribute('aria-label', `${row.status}: ${row.activity}`);
                state.title = `${row.status}: ${row.activity}`;
                state.textContent = row.running ? '●' : row.status === 'failed' || row.status === 'blocked' ? '!' : '';
                button.append(cue, title);
                const menu = document.createElement('div');
                menu.className = 'dope-chat-composer-menu dope-chat-row-menu';
                menu.popover = 'auto';
                menu.id = `${this.id}-work-actions-${row.selection.kind}-${row.selection.id}`;
                menu.setAttribute('role', 'menu');
                menu.setAttribute('aria-label', `Actions for Work ${displayTitle}`);
                let openOnPointerDown = false;
                const more = this.button('⋯', () => {
                    if (openOnPointerDown || menu.matches(':popover-open')) {
                        openOnPointerDown = false;
                        if (menu.matches(':popover-open')) menu.hidePopover();
                        return;
                    }
                    menu.showPopover();
                    const bounds = more.getBoundingClientRect();
                    const width = menu.offsetWidth, height = menu.offsetHeight;
                    menu.style.left = `${Math.max(8, Math.min(bounds.right - width, window.innerWidth - width - 8))}px`;
                    menu.style.top = `${bounds.bottom + height + 8 <= window.innerHeight ? bounds.bottom + 4 :
                        Math.max(8, bounds.top - height - 4)}px`;
                    menu.querySelector<HTMLButtonElement>('button')?.focus();
                });
                more.className = 'dope-chat-row-more';
                more.addEventListener('pointerdown', () => { openOnPointerDown = menu.matches(':popover-open'); });
                more.setAttribute('aria-label', `Actions for Work ${displayTitle}`);
                more.setAttribute('aria-haspopup', 'menu');
                more.setAttribute('aria-controls', menu.id);
                more.setAttribute('aria-expanded', 'false');
                menu.addEventListener('toggle', () => more.setAttribute('aria-expanded', String(menu.matches(':popover-open'))));
                menu.addEventListener('focusout', event => {
                    if (event.relatedTarget && !menu.contains(event.relatedTarget as Node) && menu.matches(':popover-open'))
                        menu.hidePopover();
                });
                menu.addEventListener('keydown', event => {
                    const entries = [...menu.querySelectorAll<HTMLButtonElement>('button')];
                    const index = entries.indexOf(document.activeElement as HTMLButtonElement);
                    if (event.key === 'Escape') { event.preventDefault(); menu.hidePopover(); more.focus(); return; }
                    const next = event.key === 'ArrowDown' ? (index + 1) % entries.length :
                        event.key === 'ArrowUp' ? (index + entries.length - 1) % entries.length :
                            event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1 : -1;
                    if (next >= 0) { event.preventDefault(); entries[next].focus(); }
                });
                more.addEventListener('keydown', event => {
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        if (!menu.matches(':popover-open')) more.click();
                        const entries = menu.querySelectorAll<HTMLButtonElement>('button');
                        (event.key === 'ArrowUp' ? entries[entries.length - 1] : entries[0])?.focus();
                    }
                });
                const menuEntry = (label: string, action: () => void): HTMLButtonElement => {
                    const entry = this.button(label, () => { menu.hidePopover(); action(); });
                    entry.setAttribute('role', 'menuitem');
                    return entry;
                };
                const colorLabel = document.createElement('div'); colorLabel.className = 'dope-chat-menu-color-label';
                colorLabel.textContent = 'Work color';
                const colors = document.createElement('div'); colors.className = 'dope-chat-menu-colors';
                for (const color of CHAT_COLORS) {
                    const choice = this.button('', () => {
                        menu.hidePopover(); this.workList.setItemColor(rowKey, color); this.render();
                    });
                    choice.dataset.color = color;
                    choice.setAttribute('role', 'menuitemradio');
                    choice.setAttribute('aria-label', `${color} Work color`);
                    choice.setAttribute('aria-checked', String(this.workList.color(rowKey) === color));
                    colors.append(choice);
                }
                const divider = document.createElement('div'); divider.className = 'dope-chat-menu-divider';
                menu.append(colorLabel, colors, divider);
                menu.append(menuEntry('Open Work', () => void this.selectWork(row.selection)));
                const copyWork = (value: string, label: string) => {
                    const copied = navigator.clipboard?.writeText(value) ?? copyChatText(value);
                    void copied.then(() => { more.dataset.dopeTooltip = `${label} copied`; },
                        () => { more.dataset.dopeTooltip = `Could not copy ${label.toLowerCase()}`; });
                };
                more.dataset.dopeTooltip = 'Work actions';
                menu.append(menuEntry('Copy title', () => copyWork(row.fullTitle ?? row.title, 'Title')),
                    menuEntry('Copy ID', () => copyWork(row.selection.id, 'ID')));
                const remove = menuEntry('Delete Work', () => {
                    if (row.running || !window.confirm(`Remove “${displayTitle}” from this Work list? Saved Work evidence remains on disk.`)) return;
                    this.workList.removeItem(rowKey);
                    this.render();
                });
                remove.className = 'dope-chat-folder-delete';
                remove.disabled = row.running;
                if (row.running) remove.title = 'Stop this Work before deleting it from the list';
                const trash = document.createElement('span'); trash.className = codicon('trash');
                trash.setAttribute('aria-hidden', 'true'); remove.prepend(trash);
                const removeDivider = document.createElement('div'); removeDivider.className = 'dope-chat-menu-divider';
                menu.append(removeDivider, remove);
                container.append(button, state, time, more, menu);
                return container;
            };
            if (!this.promptStacksOnly) this.renderWorkList([...groups.running, ...groups.history], rowButton);
            const { details: stacks, body: stackBody } = section('Prompt Stacks');
            stacks.classList.add('dope-work-stack-section');
            const sourceNote = document.createElement('p');
            sourceNote.textContent = 'Discovered source is a preview only. Opening a stack does not approve or run it.';
            stackBody.append(sourceNote);
            if (controller.phase.message) {
                const stackStatus = document.createElement('p'); stackStatus.setAttribute('role', 'status');
                stackStatus.textContent = controller.phase.message.replaceAll('Phase Stack', 'Prompt Stack');
                stackBody.append(stackStatus);
            }
            const root = document.createElement('input'); root.type = 'text'; root.value = controller.phase.tasksRoot;
            root.setAttribute('aria-label', 'Tasks folder');
            root.onchange = () => controller.phase.setTasksRoot(root.value);
            const scan = document.createElement('div'); scan.className = 'dope-work-stack-scan';
            scan.append(root, this.button('Refresh', () => { controller.phase.setTasksRoot(root.value); void controller.scan(); },
                controller.phase.busy));
            stackBody.append(scan);
            if (!controller.phase.stacks.length && !controller.phase.busy) {
                const empty = document.createElement('p'); empty.textContent = 'No Prompt Stacks found in this folder.';
                stackBody.append(empty);
            }
            for (const stack of controller.phase.stacks) {
                const button = this.button('', () => this.selectWork({ kind: 'sequence', id: stack.sequenceId ?? stack.folderName }),
                    controller.phase.busy || !stack.valid && !stack.sequenceId);
                button.className = 'dope-work-row'; button.dataset.status = stack.valid ? stack.sequenceStatus ?? 'discovered' : 'invalid';
                button.dataset.workKey = `sequence:${stack.sequenceId ?? stack.folderName}`;
                button.setAttribute('aria-current', this.lastWorkSelection?.kind === 'sequence' &&
                    this.lastWorkSelection.id === (stack.sequenceId ?? stack.folderName) ? 'true' : 'false');
                const cue = document.createElement('span'); cue.className = 'dope-work-state-cue'; cue.setAttribute('aria-hidden', 'true');
                const text = document.createElement('span'); text.className = 'dope-work-row-text';
                const title = document.createElement('span'); title.className = 'dope-work-row-title';
                title.textContent = this.workList.title(`sequence:${stack.sequenceId ?? stack.folderName}`) ?? stack.folderName;
                const meta = document.createElement('span'); meta.className = 'dope-work-row-meta';
                meta.textContent = stack.valid ? stack.sequenceStatus ?? 'Discovered Prompt Stack' :
                    `${stack.sequenceStatus ? `${stack.sequenceStatus} · ` : ''}Invalid Prompt Stack`;
                text.append(title, meta); button.append(cue, text); stackBody.append(button);
                if (!stack.valid) { const error = document.createElement('p'); error.textContent = stack.error ?? 'Invalid Prompt Stack.';
                    error.className = 'dope-work-warning'; stackBody.append(error); }
            }
            this.content.append(stacks);
            return;
        }
        const region = document.createElement('section'); region.className = 'dope-chat-transcript-region';
        region.setAttribute('aria-label', 'Selected Work');
        const scroll = document.createElement('div'); scroll.className = 'dope-chat-scroll dope-work-scroll';
        scroll.setAttribute('role', 'log'); scroll.setAttribute('aria-label', 'Work transcript');
        scroll.addEventListener('keydown', workDisclosureKeydown);
        const latest = this.button('', () => {
            this.workFollow.jump();
            this.workAnimationUntil = performance.now() + 200;
            this.cancelWorkAnimation?.();
            this.cancelWorkAnimation = animateChatToLatest(scroll,
                window.matchMedia('(prefers-reduced-motion: reduce)').matches);
            latest.hidden = true;
        });
        latest.setAttribute('aria-label', 'Scroll to latest'); latest.title = 'Scroll to latest';
        const down = document.createElement('span'); down.className = codicon('chevron-down');
        down.setAttribute('aria-hidden', 'true'); latest.append(down);
        latest.className = 'dope-chat-latest dope-work-latest';
        scroll.onscroll = () => {
            this.workScrollTop = scroll.scrollTop;
            if (performance.now() < this.workAnimationUntil) return;
            this.workFollow.scrolled(scroll.scrollTop, scroll.scrollHeight, scroll.clientHeight);
            latest.hidden = !this.workFollow.latestBelow;
        };
        scroll.onwheel = event => {
            if (event.deltaY < 0) { this.cancelWorkAnimation?.(); this.workAnimationUntil = 0; }
        };
        scroll.onpointerdown = event => {
            if (event.pointerType === 'touch' || event.button !== 0 || !event.isPrimary ||
                !canDragChatTranscript(event.target as Element, this.spacePanPressed)) return;
            this.workPointerId = event.pointerId;
            this.cancelWorkAnimation?.(); this.workAnimationUntil = 0;
            this.workDrag.start(event.clientY, scroll.scrollTop, event.clientX);
            if (this.spacePanPressed) { scroll.classList.add('dope-chat-scroll-panning'); event.preventDefault(); }
        };
        scroll.onpointermove = event => {
            if (event.pointerId !== this.workPointerId) return;
            const top = this.workDrag.move(event.clientY, event.clientX, event.pointerType === 'touch');
            if (top === undefined) return;
            if (!scroll.hasPointerCapture(event.pointerId)) scroll.setPointerCapture(event.pointerId);
            scroll.classList.add('dope-chat-scroll-dragging');
            scroll.scrollTop = top;
        };
        scroll.onpointerup = scroll.onpointercancel = event => {
            if (event.pointerId !== this.workPointerId) return;
            if (scroll.hasPointerCapture(event.pointerId)) scroll.releasePointerCapture(event.pointerId);
            this.workPointerId = undefined; this.workDrag.end();
            scroll.classList.remove('dope-chat-scroll-dragging', 'dope-chat-scroll-panning');
        };
        region.append(scroll, latest);
        const detail = (text: string, className = 'dope-work-detail') => {
            const paragraph = document.createElement('p'); paragraph.className = className;
            paragraph.textContent = text; scroll.append(paragraph);
        };
        const view = controller.view(work);
        const overview = document.createElement('p');
        overview.className = 'dope-work-overview';
        overview.setAttribute('role', 'status');
        overview.setAttribute('aria-live', 'polite');
        overview.textContent = `${view.origin === 'prompt-stack' ? 'Prompt Stack' : view.origin === 'work-item' ? 'WorkItem' : 'Direct Work'} · ${view.status}`;
        if (work.kind !== 'run') scroll.append(overview);
        const displayedRun = work.kind === 'sequence' ? controller.phase.run :
            work.kind === 'run' ? controller.selectedRun : undefined;
        for (const pending of this.directController?.pendingMCP ?? []) {
            if (displayedRun?.id !== pending.runId) continue;
            const approval = document.createElement('section'); approval.className = 'dope-work-start';
            approval.setAttribute('aria-label', 'MCP observation approval');
            const title = document.createElement('h3'); title.textContent = 'Approve one MCP observation';
            const detail = document.createElement('p');
            detail.textContent = `${pending.serverId} · ${pending.toolName} · Work task ${pending.taskId}. ` +
                'This reads bounded external server information. It cannot edit the project or promote candidate files.';
            approval.append(title, detail,
                this.button('Allow once', () => void this.directController?.decideMCPObservation(
                    pending.runId, pending.id, true)),
                this.button('Deny', () => void this.directController?.decideMCPObservation(
                    pending.runId, pending.id, false)));
            scroll.append(approval);
        }
        if (work.kind !== 'run' && displayedRun?.startedAt) scroll.append(this.elapsedClock(displayedRun.startedAt,
            displayedRun.endedAt, displayedRun.status === 'running'));
        const decision = document.createElement('section'); decision.className = 'dope-work-actions';
        decision.setAttribute('aria-label', 'Work actions');
        const primary = (label: string, action: () => void, enabled: boolean): HTMLButtonElement => {
            const button = this.button(label, action, !enabled);
            if (enabled && !decision.querySelector('.dope-work-primary')) button.className = 'dope-work-primary';
            if (!enabled) button.title = view.gateMessage || view.next;
            decision.append(button);
            return button;
        };
        const support = (label: string, action: () => void, enabled = true): HTMLButtonElement => {
            const button = this.button(label, action, !enabled);
            if (!enabled) button.title = view.gateMessage || view.next;
            decision.append(button);
            return button;
        };
        let conversationComposer: HTMLElement | undefined;
        let changesReview: HTMLElement | undefined;
        let revertAllChangesButton: HTMLButtonElement | undefined;
        let followUpReview: HTMLElement | undefined;
        let runSteerComposer: HTMLElement | undefined;
        let runDetailsControl: HTMLElement | undefined;
        let lockedConfig: HTMLDetailsElement | undefined;
        const transcriptButton = (runId: string): HTMLButtonElement => {
            return this.button('View Work conversation', () => void this.selectWork({ kind: 'run', id: runId }),
                !this.panel.workspace || controller.project !== this.panel.workspace);
        };
        scroll.append(decision);
        if (work.kind === 'sequence') {
            const phase = controller.phase, sequence = phase.selected?.id === work.id ? phase.selected : undefined;
            if (sequence) {
                if (view.current) detail(`P${view.current.number} of ${view.current.total} · ${view.current.execution === 'manual-gate' ?
                    'Manual verification' : 'Agent task'}`, 'dope-work-detail');
                if (view.blockedReason) detail(`Repository: ${view.blockedReason}. ${view.gateMessage ||
                    'Inspect saved evidence before continuing.'}`, 'dope-work-warning');
                const executableSteps = sequence.stack.entries.filter(item => item.execution === 'agent-task').length;
                const executableCheckpoints = sequence.checkpoints.filter(checkpoint => checkpoint.sha &&
                    sequence.stack.entries.find(entry => entry.number === checkpoint.entryNumber)?.execution === 'agent-task').length;
                const checkpointRunId = sequence.checkpoints.at(-1)?.runId;
                const checkpointRun = checkpointRunId ? controller.runs.find(item => item.id === checkpointRunId) : undefined;
                const evidenceRun = phase.run ?? checkpointRun;
                detail(`Agent: ${view.runState} · Git checkpoints: ${executableCheckpoints} of ${executableSteps} agent steps · ` +
                    `Required validation: ${view.validation} · Owner qualification: not recorded`, 'dope-work-detail');
                if (view.validation === 'unavailable' || view.validation === 'failed')
                    detail(`Required check ${view.validation === 'unavailable' ? 'did not complete' : 'failed'}: ` +
                        `${evidenceRun?.validationResults.find(result => result.reason)?.reason ?? 'inspect the saved validation and transcript.'}`,
                        'dope-work-warning');
                if (evidenceRun?.validationResults.length) {
                    const checks = document.createElement('details'); checks.className = 'dope-work-diagnostics';
                    const summary = document.createElement('summary'); summary.textContent = 'Required validation evidence'; checks.append(summary);
                    for (const result of evidenceRun.validationResults) {
                        const item = document.createElement('p'); item.textContent = `${result.label} · ${result.status}${result.reason ? ` · ${result.reason}` : ''}`;
                        checks.append(item);
                    }
                    scroll.append(checks);
                }
                if (sequence.checkpoints.length) {
                    const checkpoint = document.createElement('small'); checkpoint.className = 'dope-work-system';
                    checkpoint.textContent = `${sequence.checkpoints.length} checkpoint${sequence.checkpoints.length === 1 ? '' : 's'} recorded`;
                    scroll.append(checkpoint);
                }
                const progress = document.createElement('section'); progress.className = 'dope-work-progress';
                progress.setAttribute('aria-label', 'Authored Prompt Stack progress');
                const progressTitle = document.createElement('h3'); progressTitle.textContent = 'Authored steps'; progress.append(progressTitle);
                const entries = document.createElement('ol');
                for (const entry of sequence.stack.entries) {
                    const item = document.createElement('li');
                    const checkpoint = sequence.checkpoints.find(value => value.entryNumber === entry.number);
                    const current = entry.number === sequence.currentEntryNumber && sequence.status !== 'completed';
                    if (current) item.setAttribute('aria-current', 'step');
                    const state = checkpoint ? entry.execution === 'manual-gate' ? 'Manual verification recorded' :
                        'Checkpoint verified' : current ? view.status : 'Pending';
                    item.textContent = `P${entry.number} - ${entry.title} · ${state}${checkpoint ? ` · ${checkpoint.sha}` : ''}`;
                    const sourcePath = `${sequence.stack.sourcePath ?? `docs/tasks/${sequence.stack.folderName}`}/${entry.filename}`;
                    const source = document.createElement('small');
                    source.textContent = ` · ${entry.execution === 'manual-gate' ? 'Manual gate' : 'Agent task'}`;
                    item.append(source);
                    const sourceDetail = document.createElement('details'); sourceDetail.className = 'dope-work-diagnostics';
                    const sourceSummary = document.createElement('summary'); sourceSummary.textContent = 'Immutable prompt source';
                    const sourceText = document.createElement('code'); sourceText.textContent = sourcePath;
                    sourceDetail.append(sourceSummary, sourceText); item.append(sourceDetail);
                    const workItem = /^- Accepted WorkItem: ([^\n]+)\./mu.exec(entry.promptText)?.[1];
                    const dependencies = /^- Depends on: ([^\n]+)\./mu.exec(entry.promptText)?.[1];
                    if (workItem || dependencies) {
                        const lineage = document.createElement('small');
                        lineage.textContent = ` · ${workItem ? `WorkItem ${workItem}` : 'No WorkItem reference'} · Depends on ${dependencies ?? 'unrecorded'}`;
                        item.append(lineage);
                    }
                    const workingSet = /^Working set:\n((?:- [^\n]+\n?)*)/mu.exec(entry.promptText)?.[1]
                        .split('\n').filter(line => line.startsWith('- ')).map(line => line.slice(2)) ?? [];
                    if (workingSet.length) {
                        const files = document.createElement('small');
                        files.textContent = ` · Working set: ${workingSet.join(', ')}`;
                        item.append(files);
                    }
                    if (this.openPromptSource && this.panel.workspace) item.append(' ', this.button('Open Prompt', () => {
                        const project = this.panel.workspace;
                        if (!project || controller.phase.selected?.id !== sequence.id) return;
                        void this.openPromptSource!(project, sourcePath, entry.promptText,
                            () => this.panel.workspace === project && controller.phase.selected?.id === sequence.id).catch(error => {
                            if (this.panel.workspace !== project || controller.phase.selected?.id !== sequence.id) return;
                            controller.phase.message = error instanceof Error ? error.message : String(error);
                            this.render();
                        });
                    }));
                    if (checkpoint?.runId && this.panel.workspace) item.append(' ', transcriptButton(checkpoint.runId));
                    entries.append(item);
                }
                progress.append(entries); scroll.append(progress);
                const metadata = document.createElement('details'); metadata.className = 'dope-work-diagnostics';
                const metadataTitle = document.createElement('summary'); metadataTitle.textContent = 'Prompt Stack details';
                const metadataText = document.createElement('p');
                metadataText.textContent = `${sequence.stack.mode === 'correction' ? 'Correction' : 'Phase'} ${sequence.stack.phase} · ${sequence.stack.folderName} · Model: ${phase.resolvedTarget?.label ?? 'Coding Agent'}`;
                metadata.append(metadataTitle, metadataText); scroll.append(metadata);
                if (sequence.runIds?.length && this.panel.workspace) {
                    const previousRuns = document.createElement('details'); previousRuns.className = 'dope-work-diagnostics';
                    const previousTitle = document.createElement('summary'); previousTitle.textContent = 'Saved run transcripts';
                    previousRuns.append(previousTitle);
                    for (const runId of sequence.runIds) {
                        const run = controller.runs.find(candidate => candidate.id === runId);
                        const button = transcriptButton(runId);
                        button.textContent = `${run ? `Run · ${run.status}` : 'Saved run'} · View Work conversation`;
                        previousRuns.append(button);
                    }
                    scroll.append(previousRuns);
                }
                if (phase.run) {
                    detail(`Run: ${phase.run.status} · ${phase.run.changedFiles.length} changed files`, 'dope-work-detail');
                    detail(`Authority: ${phase.run.authorityDecision ? phase.run.authorityDecision.allowed ? 'Allowed' : 'Blocked' : 'Pending'}`,
                        phase.run.authorityDecision && !phase.run.authorityDecision.allowed ? 'dope-work-warning' : 'dope-work-detail');
                    if (phase.run.changedFiles.length) {
                        const files = document.createElement('details'); files.className = 'dope-work-diagnostics';
                        const summary = document.createElement('summary'); summary.textContent = `${phase.run.changedFiles.length} candidate changed files`;
                        const list = document.createElement('p'); list.textContent = phase.run.changedFiles.join(', ');
                        files.append(summary, list); scroll.append(files);
                    }
                }
                const entry = phase.current;
                if (entry) {
                    if (entry.execution === 'manual-gate' && sequence.status !== 'completed') {
                        const promptDetail = document.createElement('details'); promptDetail.className = 'dope-work-diagnostics';
                        const promptSummary = document.createElement('summary'); promptSummary.textContent = 'Manual gate prompt';
                        const prompt = document.createElement('pre'); prompt.textContent = entry.promptText;
                        promptDetail.append(promptSummary, prompt); scroll.append(promptDetail);
                        if (!workManualGateReady(sequence))
                            detail('Manual verification is unavailable until the repository block is resolved.', 'dope-work-warning');
                        primary('Verify manual gate', () => void phase.reconcile(), view.actions.includes('verify-manual-gate'));
                    } else if (entry.execution === 'agent-task' && sequence.status !== 'completed') {
                        const model = document.createElement('select'); model.setAttribute('aria-label', 'Coding Agent model');
                        const follow = document.createElement('option'); follow.value = 'follow';
                        follow.textContent = 'Follow Coding Agent'; model.append(follow);
                        for (const target of phase.exactTargets) { const option = document.createElement('option');
                            option.value = `${target.connectionId}\u0000${target.modelId}`;
                            option.textContent = target.label; model.append(option); }
                        model.value = phase.modelPolicy.kind === 'exact' ?
                            `${phase.modelPolicy.connectionId}\u0000${phase.modelPolicy.modelId}` : 'follow';
                        model.onchange = () => { const target = phase.exactTargets.find(item =>
                            `${item.connectionId}\u0000${item.modelId}` === model.value);
                            phase.setModelPolicy(target ? { kind: 'exact', connectionId: target.connectionId,
                                modelId: target.modelId } : { kind: 'follow-coding-agent' }); };
                        decision.append(model);
                        const validation = document.createElement('input'); validation.type = 'text';
                        validation.value = phase.validationCommand; validation.maxLength = 160;
                        validation.setAttribute('aria-label', 'Required validation command');
                        validation.oninput = () => { phase.validationCommand = validation.value; syncStart(); };
                        decision.append(validation);
                        const modeLabel = document.createElement('label'); modeLabel.className = 'dope-work-validation-label';
                        const mode = document.createElement('select'); mode.setAttribute('aria-label', 'Prompt Stack execution mode');
                        mode.append(new Option('Choose Execution Mode', ''),
                            new Option('Direct Work — Unavailable for checkpointed Prompt Stacks', 'direct'),
                            new Option('Isolated Work', 'isolated'));
                        mode.options[1].disabled = true;
                        mode.value = phase.isolatedModeConfirmed ? 'isolated' : '';
                        mode.onchange = () => { phase.isolatedModeConfirmed = mode.value === 'isolated'; syncStart(); };
                        modeLabel.append('Execution Mode', mode);
                        const modeReason = document.createElement('p'); modeReason.className = 'dope-work-detail';
                        modeReason.textContent = 'Direct Work is unavailable here because this Prompt Stack requires held candidate review and a separate Git checkpoint. Select Isolated Work explicitly.';
                        decision.append(modeLabel, modeReason);
                        decision.append(this.renderWorkTools(phase.project ?? '', `sequence:${sequence.id}`,
                            phase.resolvedTarget?.locality, hasApprovedWorkCommand(phase.validationCommand),
                            false, false, !!phase.validationCommand.trim()));
                        if (phase.resolvedTarget?.locality === 'hosted') {
                            const hostedLabel = document.createElement('label');
                            const hosted = document.createElement('input'); hosted.type = 'checkbox';
                            hosted.checked = phase.hostedProjectDataAuthorized;
                            hosted.onchange = () => { phase.hostedProjectDataAuthorized = hosted.checked; syncStart(); };
                            hostedLabel.append(hosted, ' Authorize sending project data to the hosted Coding Agent');
                            decision.append(hostedLabel);
                        }
                        if (phase.needsDirtyAcceptance && !phase.dirtyPromptDismissed)
                            decision.append(primary('Continue with dirty worktree', () => void phase.continueDirty(),
                                view.actions.includes('continue-dirty')),
                                support('Cancel dirty acceptance', () => phase.cancelDirty(), !phase.busy));
                        const readiness = document.createElement('p'); readiness.setAttribute('role', 'status');
                        readiness.className = phase.canStart ? 'dope-work-detail' : 'dope-work-warning';
                        readiness.textContent = phase.readinessMessage;
                        decision.append(readiness);
                        const start = primary(sequence.status === 'ready' ? 'Start Work' : 'Resume Work',
                            () => void phase.start(), phase.canStart);
                        const syncStart = () => {
                            start.disabled = !phase.canStart;
                            readiness.textContent = phase.readinessMessage;
                            readiness.className = phase.canStart ? 'dope-work-detail' : 'dope-work-warning';
                            if (!phase.canStart) start.classList.remove('dope-work-primary');
                            else if (!decision.querySelector('.dope-work-primary')) start.classList.add('dope-work-primary');
                        };
                        if (sequence.status === 'running') primary('Stop', () => void phase.stop(), view.actions.includes('stop'));
                    }
                }
                if (sequence.blockedReason === 'checkpoint-pending' || sequence.blockedReason === 'checkpoint-failed')
                    primary('Verify checkpoint', () => void phase.checkpoint(), view.actions.includes('verify-checkpoint'));
                else if (sequence.blockedReason === 'candidate-review-pending' && phase.run?.candidateReview)
                    primary('Review candidate', () =>
                        void this.selectWork({ kind: 'run', id: phase.run!.id }), view.actions.includes('review-candidate'));
                else if (sequence.status !== 'running' && sequence.status !== 'completed')
                    primary('Reconcile repository', () => void phase.reconcile(), view.actions.includes('reconcile'));
                if (sequence.gateMessage) detail(sequence.gateMessage, 'dope-work-warning');
                const transcriptRunId = phase.run?.id ?? sequence.runIds?.at(-1) ?? sequence.checkpoints.at(-1)?.runId;
                if (transcriptRunId && this.panel.workspace) scroll.append(transcriptButton(transcriptRunId));
            } else detail('Prompt Stack could not be opened. Refresh and try again.');
        } else {
            const run = work.kind === 'run' && controller.selectedRun?.id === work.id ? controller.selectedRun : undefined;
            if (run) {
                const session = controller.session;
                if (session?.segments.some(segment => segment.runId === run.id)) {
                    const config = document.createElement('details');
                    config.className = 'dope-work-diagnostics dope-work-locked-config';
                    const label = document.createElement('summary'); label.textContent = 'Locked Work configuration';
                    const values = document.createElement('p');
                    const currentSegment = session.segments.find(segment => segment.runId === run.id);
                    const turn = workTurnDisplay(run, controller.transcript, session);
                    const composerMode = workComposerMode(run, session, turn);
                    const sealedMode = lockedWorkMode(run, currentSegment,
                        controller.selectedTask?.id === run.taskId ? controller.selectedTask : undefined);
                    values.textContent = `Model: ${currentSegment?.connectionId ?? session.connectionId} / ` +
                        `${currentSegment?.modelId ?? session.modelId} · ` +
                        `${run.toolSelection?.autocompleteModel ? `Autocomplete model: ${
                            run.toolSelection.autocompleteModel.connectionId} / ${
                            run.toolSelection.autocompleteModel.modelId} · ` : ''}` +
                        `Tools: ${run.toolSelection?.tools.map(tool => tool.id).join(', ') ?? 'selection unavailable'} · ` +
                        `Mode: ${sealedMode.mode ?? 'unavailable/unknown'} · ${sealedMode.description} · ` +
                        `Strategy: ${currentSegment?.executionStrategy ?? run.executionStrategy ?? 'standard'} · ` +
                        `${(currentSegment?.executionStrategy ?? run.executionStrategy) === 'guided' ?
                            `Research & Planning time limit: ${currentSegment?.researchPlanLimitMinutes ?? run.researchPlanLimitMinutes ?? 'No limit'}${(currentSegment?.researchPlanLimitMinutes ?? run.researchPlanLimitMinutes) == null ? '' : ' min'} · ` : ''}` +
                        `Sandbox binding: ${(currentSegment?.sandboxHash ?? session.sandboxHash).slice(0, 12)} · ` +
                        `Grant: ${currentSegment?.grantId ?? session.grantId} revision ` +
                        `${currentSegment?.grantRevision ?? session.grantRevision}`;
                    const ceiling = document.createElement('p');
                    ceiling.textContent = 'Reviewed permissions: ' + EFFECT_KINDS.map(kind =>
                        `${kind} ${(currentSegment?.permissions ?? session.permissionCeiling)[kind] ? 'allowed' : 'denied'}`).join(' · ');
                    config.append(label, values, ceiling); lockedConfig = config;
                    if (composerMode === 'running') {
                        const form = document.createElement('form');
                        form.className = 'dope-work-conversation-composer dope-work-running-composer dope-chat-composer';
                        form.setAttribute('aria-label', 'Work message composer');
                        if (currentSegment?.guided) {
                            const phase = document.createElement('p');
                            phase.className = 'dope-work-detail'; phase.setAttribute('role', 'status');
                            const guided = currentSegment.guided;
                            phase.textContent = guided.phase === 'research-planning' ? 'Research & Planning active' :
                                guided.phase === 'implementation' ?
                                    `Implementation · Step ${(guided.stepIndex ?? 0) + 1}/${currentSegment.stepProgress?.steps.length ?? '?'} active` :
                                    'Verification active';
                            form.append(phase);
                        }
                        const send = async () => {
                            const text = (this.workMessageDraft || controller.sessionRetryText).trim();
                            if (!text || controller.sessionBusy) return;
                            await controller.submitSessionMessage(text);
                            if (!controller.sessionError) this.workMessageDraft = '';
                            else this.workSteerOpen = true;
                            this.render();
                        };
                        form.onsubmit = event => { event.preventDefault(); void send(); };
                        const steerTab = this.button(this.workSteerOpen ? 'Hide' : 'Steer', () => {
                            this.workSteerOpen = !this.workSteerOpen;
                            this.render();
                        });
                        steerTab.className = 'dope-work-steer-tab';
                        steerTab.setAttribute('aria-expanded', String(this.workSteerOpen));
                        if (this.workSteerOpen) steerTab.setAttribute('aria-controls', 'dope-work-steer-input');
                        form.append(steerTab);
                        if (this.workSteerOpen) {
                            const input = document.createElement('textarea'); input.rows = 1;
                            input.id = 'dope-work-steer-input';
                            input.setAttribute('aria-label', 'Message Work agent');
                            input.placeholder = 'Steer this Work run…';
                            input.maxLength = 16000; input.value = this.workMessageDraft || controller.sessionRetryText;
                            input.onkeydown = event => {
                                if (shouldSendChatInput(event)) { event.preventDefault(); void send(); }
                            };
                            const queue = this.composerActionButton(() => void send(), 'send', 'Queue message',
                                controller.sessionBusy || !input.value.trim());
                            input.oninput = () => { this.workMessageDraft = input.value; queue.disabled =
                                controller.sessionBusy || !input.value.trim(); resizeChatInput(input); };
                            const inputWrap = document.createElement('div');
                            inputWrap.className = 'dope-chat-input-wrap dope-work-steer-input-wrap';
                            inputWrap.append(input, queue); form.append(inputWrap);
                            resizeChatInput(input);
                        }
                        const toolbar = document.createElement('div'); toolbar.className = 'dope-chat-composer-toolbar';
                        const timer = this.compactElapsedClock(turn.startedAt, undefined, true);
                        timer.setAttribute('aria-label', 'Work elapsed time');
                        const modelPicker = this.workModelPicker(currentSegment?.connectionId ?? session.connectionId,
                            currentSegment?.modelId ?? session.modelId, 'Work model (locked for this run)');
                        const stop = this.composerActionButton(() => void controller.stopSession(), 'stop', 'Stop Work',
                            controller.sessionBusy);
                        const lockNotice = document.createElement('small'); lockNotice.className = 'dope-work-detail';
                        lockNotice.textContent = 'Agent Change Locks cannot change until this Work run fully settles.';
                        form.append(lockNotice);
                        toolbar.append(timer, modelPicker, stop); form.append(toolbar);
                        if (controller.sessionError) {
                            const error = document.createElement('p'); error.setAttribute('role', 'alert');
                            error.textContent = controller.sessionError; form.append(error);
                        }
                        if (controller.sessionRetryId) {
                            const retry = document.createElement('small'); retry.className = 'dope-work-detail';
                            retry.textContent = `Unconfirmed message ID ${controller.sessionRetryId}. Retry the same text with this ID.`;
                            form.append(retry);
                        }
                        conversationComposer = form;
                    }
                    if (composerMode === 'continuation') {
                        const form = document.createElement('form');
                        form.className = 'dope-work-conversation-composer dope-chat-composer';
                        form.setAttribute('aria-label', 'Work message composer');
                        const prompt = document.createElement('textarea'); prompt.rows = 1;
                        prompt.setAttribute('aria-label', 'New Work prompt');
                        prompt.placeholder = 'Continue this Work conversation…';
                        prompt.maxLength = 16000; prompt.value = this.workMessageDraft || controller.sessionRetryText;
                        const send = async () => {
                            const text = (this.workMessageDraft || controller.sessionRetryText).trim();
                            if (!text || controller.sessionBusy) return;
                            await controller.submitSessionMessage(text);
                            if (!controller.sessionError) this.workMessageDraft = '';
                            this.render();
                        };
                        prompt.onkeydown = event => { if (shouldSendChatInput(event)) {
                            event.preventDefault(); void send(); } };
                        form.onsubmit = event => { event.preventDefault(); void send(); };
                        const sendButton = this.composerActionButton(() => void send(), 'send', 'Send Work message',
                            controller.sessionBusy || !prompt.value.trim());
                        prompt.oninput = () => { this.workMessageDraft = prompt.value;
                            sendButton.disabled = controller.sessionBusy || !prompt.value.trim(); resizeChatInput(prompt); };
                        const modelPicker = this.workModelPicker(currentSegment?.connectionId ?? session.connectionId,
                            currentSegment?.modelId ?? session.modelId, 'Work model (locked for this session)');
                        const toolbar = document.createElement('div'); toolbar.className = 'dope-chat-composer-toolbar';
                        toolbar.append(modelPicker, sendButton);
                        const inputWrap = document.createElement('div'); inputWrap.className = 'dope-chat-input-wrap';
                        inputWrap.append(prompt); form.append(inputWrap, toolbar);
                        resizeChatInput(prompt);
                        if (controller.sessionError) {
                            const error = document.createElement('p'); error.setAttribute('role', 'alert');
                            error.textContent = controller.sessionError; form.append(error);
                        }
                        conversationComposer = form;
                    }
                    if (composerMode === 'terminal') {
                        {
                            const form = document.createElement('form');
                            form.className = 'dope-work-conversation-composer dope-chat-composer';
                            form.setAttribute('aria-label', 'New Work segment composer');
                            const prompt = document.createElement('textarea'); prompt.rows = 1;
                            prompt.setAttribute('aria-label', 'New Work prompt');
                            prompt.placeholder = 'Continue this Work conversation…';
                            prompt.maxLength = 16000;
                            prompt.value = this.workMessageDraft;
                            let reviewButton: HTMLButtonElement;
                            prompt.oninput = () => { this.workMessageDraft = prompt.value;
                                controller.followUpInstructions = prompt.value.trim();
                                reviewButton.disabled = !workSegmentReviewEnabled(prompt.value, controller.followUpBusy,
                                    controller.followUpOpen, controller.followUpTargetsBusy, !!controller.followUpTarget);
                                resizeChatInput(prompt); };
                            const send = () => {
                                const text = this.workMessageDraft.trim();
                                if (!text || controller.followUpBusy) return;
                                controller.followUpInstructions = text;
                                if (!controller.followUpOpen) { controller.openFollowUp(); return; }
                                void controller.continueSession(!!controller.followUpDirtyReview).then(next => {
                                    if (next) { this.workMessageDraft = ''; void this.selectWork({ kind: 'run', id: next.id }); }
                                });
                            };
                            prompt.onkeydown = event => { if (shouldSendChatInput(event)) {
                                event.preventDefault(); send(); } };
                            form.onsubmit = event => { event.preventDefault(); send(); };
                            reviewButton = this.composerActionButton(send, 'send', controller.followUpOpen ?
                                'Start reviewed segment' : 'Review new segment', !workSegmentReviewEnabled(this.workMessageDraft,
                                    controller.followUpBusy, controller.followUpOpen, controller.followUpTargetsBusy,
                                    !!controller.followUpTarget));
                            const toolbar = document.createElement('div'); toolbar.className = 'dope-chat-composer-toolbar';
                            const modelPicker = this.workModelPicker(currentSegment?.connectionId ?? session.connectionId,
                                currentSegment?.modelId ?? session.modelId, 'Previous Work model');
                            modelPicker.title = 'Choose the model during new segment review';
                            toolbar.append(modelPicker, reviewButton);
                            if (run.status === 'interrupted' && session.status === 'recovery-required') {
                                const recovery = document.createElement('small'); recovery.className = 'dope-work-detail';
                                recovery.textContent = 'Interrupted Direct Work: review the run, then settle its journal to restore Agent Change Lock controls.';
                                form.append(recovery);
                                toolbar.append(this.composerActionButton(() => void controller.stopSession(), 'stop',
                                    'Review journal and settle interrupted Work', controller.sessionBusy));
                            }
                            const inputWrap = document.createElement('div'); inputWrap.className = 'dope-chat-input-wrap';
                            inputWrap.append(prompt); form.append(inputWrap, toolbar);
                            if (controller.sessionError) {
                                const error = document.createElement('p'); error.setAttribute('role', 'alert');
                                error.textContent = controller.sessionError; form.append(error);
                            }
                            resizeChatInput(prompt);
                            conversationComposer = form;
                        }
                        if (controller.followUpOpen) {
                            const follow = document.createElement('section');
                            follow.className = 'dope-work-review dope-work-segment-review dope-work-controls';
                            follow.setAttribute('aria-label', 'New Work segment review');
                            const title = document.createElement('h3');
                            title.textContent = 'Review new Work segment';
                            const facts = document.createElement('p'); facts.className = 'dope-work-detail';
                            facts.textContent = `Conversation ${session.id} · fresh Pi session and grant. ` +
                                'The prior result and candidate decision remain separate. Current source is checked at Send.';
                            const modeLabel = document.createElement('label'); modeLabel.className = 'dope-work-validation-label';
                            const mode = document.createElement('select'); mode.setAttribute('aria-label', 'New segment execution mode');
                            mode.append(new Option('Direct Work — Default', 'direct'), new Option('Isolated Work', 'isolated'));
                            mode.value = controller.followUpMode;
                            mode.onchange = () => { controller.followUpMode = mode.value as 'direct' | 'isolated'; this.render(); };
                            modeLabel.append('Execution Mode', mode);
                            const modeDescription = document.createElement('p'); modeDescription.className = 'dope-work-detail';
                            modeDescription.textContent = controller.followUpMode === 'direct' ?
                                'The agent edits your open project as it works. Changes appear in the editor immediately. You can review changes and safely revert agent-owned edits.' :
                                'The agent edits a separate copy. Your project stays unchanged until you review and accept the candidate.';
                            const model = document.createElement('select'); model.setAttribute('aria-label', 'New segment model');
                            model.append(new Option('Select an eligible local model', '', true,
                                !controller.followUpTarget));
                            for (const target of controller.followUpTargets) {
                                const option = document.createElement('option');
                                option.value = `${target.connectionId}\u0000${target.modelId}`;
                                option.textContent = target.label;
                                option.selected = target.connectionId === controller.followUpTarget?.connectionId &&
                                    target.modelId === controller.followUpTarget?.modelId;
                                model.append(option);
                            }
                            model.onchange = () => { controller.followUpTarget = controller.followUpTargets.find(target =>
                                `${target.connectionId}\u0000${target.modelId}` === model.value);
                                this.render(); };
                            const refreshModels = this.button('Refresh eligible models',
                                () => void controller.refreshFollowUpTargets(), controller.followUpTargetsBusy);
                            const modelStatus = document.createElement('p'); modelStatus.className = 'dope-work-detail';
                            modelStatus.textContent = controller.followUpTargetReason;
                            const tools = this.renderWorkTools(controller.project ?? '',
                                `follow-up:${session.id}`, 'local',
                                controller.selectedTask?.completion.validation.some(item =>
                                    hasApprovedWorkCommand(item.command, item.kind)) ?? false,
                                false, false,
                                controller.selectedTask?.completion.validation.some(item => !!item.command?.trim()) ?? false,
                                { selected: controller.followUpToolIds,
                                    update: ids => { controller.followUpToolIds = ids; } },
                                controller.selectedTask?.executionStrategy ?? 'standard');
                            follow.append(title, facts, model, refreshModels, modelStatus, modeLabel,
                                modeDescription, tools);
                            const verifiedNoEffect = verifiedNoEffectWorkSegment(run, session);
                            const uncertain = run.executionMode !== 'direct' && (run.status === 'interrupted' ||
                                run.status === 'failed' && !verifiedNoEffect ||
                                run.status === 'cancelled' && !!run.candidateDelta?.effects.length);
                            if (run.candidateReview && !run.reviewDecision) {
                                const pending = document.createElement('p'); pending.className = 'dope-work-warning';
                                pending.textContent = 'Decide the pending candidate above before starting another segment.';
                                follow.append(pending);
                            }
                            if (uncertain) {
                                const discard = document.createElement('label'); discard.className = 'dope-work-grant';
                                const check = document.createElement('input'); check.type = 'checkbox';
                                check.checked = controller.followUpRecoveryDiscardAccepted;
                                check.onchange = () => { controller.followUpRecoveryDiscardAccepted = check.checked; this.render(); };
                                discard.append(check, ' Discard unverified isolated effects and uncertain in-flight delivery; ' +
                                    'retain never-delivered queued messages');
                                follow.append(discard);
                            }
                            if (controller.followUpDirtyReview && !controller.followUpDirtyReview.clean) {
                                const dirty = document.createElement('p'); dirty.className = 'dope-work-warning';
                                dirty.textContent = `Review ${controller.followUpDirtyReview.paths.length} current project changes ` +
                                    'as the exact follow-up source basis: ' + controller.followUpDirtyReview.paths.join(', ');
                                follow.append(dirty);
                            }
                            if (controller.followUpError) { const error = document.createElement('p');
                                error.setAttribute('role', 'alert'); error.textContent = controller.followUpError;
                                follow.append(error); }
                            const actions = document.createElement('div'); actions.className = 'dope-work-conversation-actions';
                            actions.append(this.button('Cancel review', () => controller.cancelFollowUp(), controller.followUpBusy));
                            follow.append(actions); followUpReview = follow;
                        }
                    }
                }
                if (!session) {
                    const mode = document.createElement('p'); mode.className = 'dope-work-detail';
                    mode.textContent = run.provenance?.runtimeKind === 'hosted' ?
                        'Hosted Work is a one-shot run. Queued messages, Finish Work, and a persistent conversation are unavailable.' :
                        'No persistent Work session is saved for this run. Conversation controls are unavailable.';
                    scroll.append(mode);
                }
                if (controller.transcriptUnavailableSegments.length || controller.transcriptIncomplete) {
                    const gap = document.createElement('p'); gap.className = 'dope-work-warning';
                    gap.textContent = controller.transcriptUnavailableSegments.length ?
                        `Saved transcript evidence unavailable for ${controller.transcriptUnavailableSegments.length} ` +
                        `run segment${controller.transcriptUnavailableSegments.length === 1 ? '' : 's'}. ` +
                        'Recorded turns from other segments remain visible; missing turns cannot be reconstructed.' :
                        'Saved transcript is incomplete. Missing turns cannot be reconstructed.';
                    scroll.append(gap);
                }
                const progress = session?.segments.find(segment => segment.runId === run.id)?.stepProgress;
                if (progress) {
                    const section = document.createElement('section'); section.className = 'dope-work-detail';
                    section.setAttribute('aria-label', 'Work step progress');
                    const heading = document.createElement('strong');
                    heading.textContent = `Sequential steps · ${Math.min(progress.activeIndex + 1, progress.steps.length)}/${progress.steps.length}`;
                    const list = document.createElement('ol');
                    for (const [index, step] of progress.steps.entries()) {
                        const item = document.createElement('li');
                        item.textContent = `${step.title} · ${step.reportedAt ? 'model reported done' :
                            index === progress.activeIndex ? 'active' : 'pending'}`;
                        list.append(item);
                    }
                    section.append(heading, list); scroll.append(section);
                }
                const conversation = this.renderSelectedWorkConversation(run, session);
                conversation.dataset.color = this.workList.color(key!);
                scroll.append(conversation);
                if (this.workReveal.hasQueued && !this.workRevealTimer) this.workRevealTimer = setTimeout(() => {
                    this.workRevealTimer = undefined; this.render();
                }, 120);
                requestAnimationFrame(() => {
                    if (!conversation.isConnected) return;
                    conversation.querySelectorAll<HTMLDetailsElement>(':scope > details.dope-work-run-activity')
                        .forEach(activity => { activity.open = true; });
                });
                const steer = document.createElement('div');
                steer.className = 'dope-chat-composer dope-work-steer-composer';
                steer.setAttribute('aria-label', 'Work steering');
                const steerInput = document.createElement('input');
                steerInput.type = 'text';
                steerInput.setAttribute('aria-label', 'Steering unavailable');
                steerInput.placeholder = 'Steering unavailable';
                steerInput.title = 'Active-turn steering is unavailable';
                steerInput.disabled = true;
                const stop = this.composerActionButton(() => {
                    if (session?.segments.at(-1)?.runId === run.id) {
                        void controller.stopSession();
                    } else if (controller.selectedTask?.origin.kind === 'work-item') {
                        void controller.stopOneShot();
                    } else if (controller.selectedTask?.origin.kind === 'direct') {
                        const project = this.panel.workspace;
                        if (!project || controller.project !== project || this.panel.work?.kind !== 'run' ||
                            this.panel.work.id !== run.id || controller.selectedTask?.id !== run.taskId || !this.directController) return;
                        void this.directController.select(run.id).then(() => {
                            if (this.panel.workspace === project && controller.project === project &&
                                this.panel.work?.kind === 'run' && this.panel.work.id === run.id &&
                                this.directController?.selected?.id === run.id) void this.directController.stop();
                        });
                    }
                }, run.status === 'running' ? 'stop' : 'send', run.status === 'running' ? 'Stop Work' : 'Send steering',
                run.status !== 'running' || controller.sessionBusy || !controller.selectedTask ||
                    !!session && session.segments.at(-1)?.runId !== run.id ||
                    !session && controller.selectedTask?.origin.kind === 'direct' && !this.directController);
                if (run.status !== 'running') stop.title = 'Steering unavailable';
                steer.append(steerInput, stop);
                if (!session) runSteerComposer = steer;
                const overview = workRunOverview(run, controller.selectedTask);
                if (controller.selectedTask?.forkedFromRunId) {
                    const origin = document.createElement('p'); origin.className = 'dope-work-detail';
                    origin.append('Forked from saved Work run ', this.button(controller.selectedTask.forkedFromRunId,
                        () => void this.selectWork({ kind: 'run', id: controller.selectedTask!.forkedFromRunId! })));
                    scroll.append(origin);
                }
                const runDetailsBody = document.createElement('section');
                runDetailsBody.className = 'dope-chat-settings-form dope-work-run-details';
                runDetailsControl = runDetailsBody;
                const runDetailsTitle = document.createElement('h3');
                runDetailsTitle.textContent = 'Run details';
                runDetailsBody.append(runDetailsTitle);
                if (lockedConfig) runDetailsBody.append(lockedConfig);
                const runDetail = (text: string, className = 'dope-work-detail') => {
                    const paragraph = document.createElement('p'); paragraph.className = className;
                    paragraph.textContent = text; runDetailsBody.append(paragraph);
                };
                runDetail(overview.state);
                if (run.provenance?.runtimeKind === 'local')
                    runDetail(`Pi reasoning: ${controller.selectedTask?.controls.reasoningEffort ?? 'not recorded'}`);
                if (session?.segments.some(segment => segment.runId === run.id)) {
                    runDetail(`Conversation ${session.status.replaceAll('-', ' ')}`);
                    const segments = document.createElement('details'); segments.className = 'dope-work-diagnostics';
                    const segmentSummary = document.createElement('summary'); segmentSummary.textContent = 'Saved run segments';
                    segments.append(segmentSummary);
                    for (const segment of session.segments) {
                        const saved = controller.runs.find(candidate => candidate.id === segment.runId);
                        const item = document.createElement('p'); item.className = 'dope-work-detail';
                        item.textContent = `Run ${segment.runId} · ${saved?.status ?? 'unavailable'} · ${segment.startedAt}` +
                            `${saved?.outcome ? ` · ${saved.outcome.summary}` : ''}` +
                            `${saved?.reviewDecision ? ` · Candidate ${saved.reviewDecision.kind}` :
                                saved?.candidateReview ? ' · Candidate decision pending' : ''}`;
                        segments.append(item);
                    }
                    runDetailsBody.append(segments);
                    if (session.status === 'recovery-required') runDetail(
                        verifiedNoEffectWorkSegment(run, session) ?
                            'Saved Git and effect receipts verify no effect from this authority denial. A new segment can be reviewed here.' :
                            run.executionMode === 'direct' ?
                            'Recovery required. In-flight delivery and Direct effects need source and journal review. Applied changes remain in the project; a new segment needs fresh authority.' :
                            'Recovery required. In-flight delivery and candidate effects cannot be assumed safe. ' +
                            'A reviewed recovery discards uncertain effects and keeps only messages still Queued.',
                        verifiedNoEffectWorkSegment(run, session) ? 'dope-work-detail' : 'dope-work-warning');
                }
                runDetail(`Required validation: ${view.validation} · ${run.changedFiles.length} changed files · ` +
                    'Git checkpoint and owner qualification are separate');
                if (run.toolSelection)
                    runDetail(`Approved Pi tools (${run.toolSelection.tools.length}): ${run.toolSelection.tools.map(tool => tool.id).join(', ') || 'none'}`);
                if (view.validation === 'unavailable' || view.validation === 'failed')
                    runDetail(`Required check ${view.validation === 'unavailable' ? 'did not complete' : 'failed'}: ` +
                        `${run.validationResults.find(result => result.reason)?.reason ?? 'inspect the saved validation and transcript.'}`,
                        'dope-work-warning');
                const provenance = document.createElement('details'); provenance.className = 'dope-work-diagnostics';
                const provenanceTitle = document.createElement('summary'); provenanceTitle.textContent = 'Model and provenance';
                const provenanceText = document.createElement('p');
                provenanceText.textContent = run.provenance ? `${run.provenance.providerId} · ${run.provenance.modelId}` : 'Coding Agent';
                provenance.append(provenanceTitle, provenanceText); runDetailsBody.append(provenance);
                if (run.outcome) runDetail(`Run outcome: ${run.outcome.summary}`);
                if (run.resumedFrom)
                    runDetail(`Resumed from run ${run.resumedFrom.runId} · restored candidate ${run.resumedFrom.candidateFingerprint.slice(0, 12)}`);
                const resume = controller.resumePreview;
                if (resume?.sourceRunId === run.id && resume.eligible && !controller.resumeOpen)
                    primary('Resume from saved candidate', () => void controller.openResumePreview(), !controller.resumeBusy);
                if (resume?.sourceRunId === run.id && controller.resumeOpen && resume.task) {
                    const section = document.createElement('section'); section.className = 'dope-work-review';
                    const title = document.createElement('h3'); title.textContent = 'Review saved candidate continuation'; section.append(title);
                    const facts = [
                        `Task: ${resume.task.objective}`,
                        `Original run: ${run.id} · ${run.status}`,
                        `Source ${run.basis?.folder ? 'folder fingerprint' : 'Git HEAD'}: ${run.basis?.folder?.fingerprint ?? run.basis?.head ?? 'unknown'}`,
                        `Verified candidate: ${resume.candidateFingerprint}`,
                        `Change counts: ${resume.effects?.effects.filter(effect => effect.kind === 'create').length ?? 0} created, ` +
                            `${resume.effects?.effects.filter(effect => effect.kind === 'modify').length ?? 0} modified`,
                        `Changes: ${resume.effects?.effects.map(effect => `${effect.kind} ${effect.path}`).join(', ') ?? 'none'}`,
                        `Uncertain prior commands: ${resume.uncertainCommands?.join(', ') || 'none recorded'}${resume.transcriptIncomplete ? ' · transcript incomplete' : ''}. None will be replayed.`,
                        `Selected model: ${controller.resumeTarget?.modelId ?? 'Unavailable'}`,
                        `Fresh grant: workspace read, write, process, test, build; project create and modify` +
                            (resume.task.origin.kind === 'work-item' ?
                                ` within delegated paths: ${resume.task.origin.scope.delegablePaths.join(', ')}` : ''),
                        `Validation: ${resume.task.completion.validation.map(target => target.label).join(', ')}`,
                        'Restored changes require normal validation and human candidate review before application.'
                    ];
                    for (const fact of facts) { const item = document.createElement('p'); item.className = 'dope-work-detail';
                        item.textContent = fact; section.append(item); }
                    section.append(this.renderWorkTools(controller.project ?? '', `resume:${run.id}`,
                        controller.resumeTarget?.locality,
                        resume.task.completion.validation.some(item => hasApprovedWorkCommand(item.command)),
                        false, false, resume.task.completion.validation.some(item => !!item.command?.trim()),
                        undefined, resume.task.executionStrategy ?? 'standard'));
                    if (controller.resumeTarget?.locality === 'hosted') {
                        const hostedApproval = document.createElement('label'); hostedApproval.className = 'dope-work-grant';
                        const hosted = document.createElement('input'); hosted.type = 'checkbox';
                        hosted.checked = controller.resumeHostedAuthorized;
                        hosted.onchange = () => { controller.resumeHostedAuthorized = hosted.checked; this.render(); };
                        hostedApproval.append(hosted, ' Authorize sending project data to the hosted Coding Agent');
                        section.append(hostedApproval);
                    }
                    section.append(this.button('Cancel', () => controller.cancelResumePreview()),
                        this.button('Confirm Resume', () => void controller.confirmResume().then(newRun => {
                            if (newRun) this.selectWork({ kind: 'run', id: newRun.id });
                        }), controller.resumeBusy || !controller.resumeTarget ||
                        controller.resumeTarget.locality === 'hosted' && !controller.resumeHostedAuthorized));
                    scroll.append(section);
                }
                if (!session && controller.sessionError) detail(controller.sessionError, 'dope-work-warning');
                if (controller.transcriptState === 'not-recorded') detail('Transcript not recorded for this historical run.');
                const diagnostics = document.createElement('details'); diagnostics.className = 'dope-work-diagnostics';
                const summary = document.createElement('summary'); summary.textContent = 'Run diagnostics'; diagnostics.append(summary);
                const modeDetail = document.createElement('p');
                modeDetail.textContent = `Execution mode · ${run.executionMode === 'direct' ? 'Direct project edits' : 'Isolated candidate'}`;
                diagnostics.append(modeDetail);
                if (run.directJournal) { const journalDetail = document.createElement('p');
                    journalDetail.textContent = `Direct change journal · ${run.directJournal.id}`;
                    diagnostics.append(journalDetail); }
                if (controller.selectedTask) { const instructions = document.createElement('p');
                    instructions.textContent = controller.selectedTask.instructions; diagnostics.append(instructions); }
                for (const target of controller.selectedTask?.completion.validation ?? []) {
                    const item = document.createElement('p');
                    item.textContent = `Required check · ${target.label} · ${target.command ?? 'command not recorded'}`;
                    diagnostics.append(item);
                }
                for (const path of run.changedFiles) {
                    const item = document.createElement('p'); item.textContent = `Changed · ${path}`; diagnostics.append(item);
                }
                if (run.changedFiles.length) { const status = document.createElement('small'); status.className = 'dope-work-system';
                    status.textContent = `${run.changedFiles.length} changed file${run.changedFiles.length === 1 ? '' : 's'}`; runDetailsBody.append(status); }
                for (const result of run.validationResults) {
                    const item = document.createElement('p'); item.textContent = `${run.executionMode === 'direct' ? 'Applied source' : 'Candidate'} validation · ${result.label} · ${result.status}` +
                        `${result.reason ? ` · ${result.reason}` : ''}`;
                    diagnostics.append(item);
                    if (result.status === 'failed') { const status = document.createElement('small');
                        status.className = 'dope-work-system dope-work-warning'; status.textContent = item.textContent;
                        runDetailsBody.append(status); }
                }
                if (run.validationResults.length && !run.validationResults.some(result => result.status === 'failed')) {
                    const status = document.createElement('small'); status.className = 'dope-work-system';
                    status.textContent = `${run.validationResults.length} ${run.executionMode === 'direct' ? 'applied-source' : 'candidate'} validation result${run.validationResults.length === 1 ? '' : 's'}`;
                    runDetailsBody.append(status);
                }
                if (run.executionMode === 'direct') {
                    const section = document.createElement('section'); section.className = 'dope-work-review';
                    if (controller.directReview?.uncertain) { const warning = document.createElement('p');
                        warning.className = 'dope-work-warning';
                        warning.textContent = 'Some writes have uncertain attribution. Inspect the source before another action.';
                        section.append(warning); }
                    if (controller.directReviewError) { const error = document.createElement('p');
                        error.className = 'dope-work-warning'; error.textContent = controller.directReviewError;
                        section.append(error); }
                    if (controller.directReview) {
                        const pending = directBatchRevertPaths(controller.directReview);
                        if (pending.length) {
                            revertAllChangesButton = this.button('', () => void controller.revertDirect(pending),
                                controller.directReviewBusy);
                            revertAllChangesButton.className = 'dope-work-revert-all';
                            revertAllChangesButton.title = 'Undo all';
                            revertAllChangesButton.setAttribute('aria-label', 'Undo all changes');
                            const icon = document.createElement('span'); icon.className = codicon('discard');
                            icon.setAttribute('aria-hidden', 'true'); revertAllChangesButton.append(icon);
                        }
                    }
                    if (section.childElementCount) changesReview = section;
                }
                if (run.candidateReview && controller.selectedTask?.reviewPolicy?.kind === 'required') {
                    const review = run.candidateReview;
                    const state = workReviewState(run, controller.selectedTask, controller.reviewBusy);
                    const section = document.createElement('section'); section.className = 'dope-work-review';
                    const title = document.createElement('h3'); title.textContent = 'Work candidate review'; section.append(title);
                    const status = document.createElement('p'); status.setAttribute('role', 'status');
                    status.textContent = state === 'pending' ? 'Candidate held for developer review. No changes applied.' :
                        state === 'busy' ? 'Review decision in progress.' :
                        state === 'stale' ? 'Review is stale or no longer eligible. Refresh Work.' :
                        state === 'accepted' ? `Accepted · ${run.status}${run.status === 'completed' ? ' · candidate applied' : ' · inspect outcome'}` :
                        state === 'rejected' ? 'Rejected · candidate not applied' : 'Review is unavailable.';
                    section.append(status);
                    const scope = document.createElement('p'); scope.className = 'dope-work-detail';
                    scope.textContent = controller.selectedTask.origin.kind === 'work-item' ?
                        `Delegated paths: ${controller.selectedTask.origin.scope.delegablePaths.join(', ')} · ` +
                        `Human reserved: ${controller.selectedTask.origin.scope.humanReservedPaths.join(', ') || 'none'}` :
                        controller.selectedTask.origin.kind === 'phase-stack' ?
                            'Phase-stack candidate: inspect changed paths against the authored prompt and accepted grant.' :
                            'Isolated Work candidate: inspect changed paths against your instructions and accepted grant.';
                    section.append(scope);
                    const paths = document.createElement('p'); paths.className = 'dope-work-detail';
                    paths.textContent = `Changed paths: ${review.changedPaths.join(', ') || 'none'}`; section.append(paths);
                    for (const result of review.validation) {
                        const item = document.createElement('p'); item.className = 'dope-work-detail';
                        item.textContent = `Dope validation · ${result.label} · ${result.status}${result.summary ? ` · ${result.summary}` : ''}`;
                        section.append(item);
                    }
                    const diff = document.createElement('details'); diff.className = 'dope-work-diagnostics';
                    const diffTitle = document.createElement('summary'); diffTitle.textContent = 'Candidate diff';
                    const pre = document.createElement('pre'); pre.textContent = review.diff;
                    diff.append(diffTitle, pre);
                    if (review.diffTruncated) { const truncated = document.createElement('p');
                        truncated.textContent = 'Diff preview truncated. Review the changed paths before deciding.'; diff.append(truncated); }
                    section.append(diff);
                    if (state === 'pending' && !workReviewCanAccept(run, controller.selectedTask)) {
                        const unavailable = document.createElement('p'); unavailable.className = 'dope-work-warning';
                        unavailable.textContent = 'Required Dope validation is missing or stale. Candidate cannot be accepted.';
                        section.append(unavailable);
                    }
                    if (state === 'pending' || state === 'busy') {
                        primary('Accept candidate', () => void controller.decideCandidate('accept'),
                            view.actions.includes('accept-candidate') && workReviewCanAccept(run, controller.selectedTask));
                        section.append(this.button('Reject candidate', () => void controller.decideCandidate('reject'),
                            !view.actions.includes('reject-candidate')));
                    }
                    scroll.append(section);
                }
                if (controller.selectedTask?.id === run.taskId) {
                    const steering = document.createElement('details'); steering.className = 'dope-work-diagnostics dope-work-controls';
                    const title = document.createElement('summary'); title.textContent = `Steering · ${controller.steering?.entries.length ?? 0} requests`;
                    steering.append(title);
                    for (const entry of controller.steering?.entries ?? []) {
                        const item = document.createElement('p'); item.className = 'dope-work-detail';
                        item.textContent = `#${entry.revision} ${entry.request.kind}: ${entry.request.text} · ${entry.acknowledgement.status}. ` +
                            'Active-turn steering unavailable; explicitly stop and start a new task to change instructions.';
                        steering.append(item);
                    }
                    runDetailsBody.append(steering);
                }
                if (controller.actions.length) {
                    const actions = document.createElement('details'); actions.className = 'dope-work-diagnostics';
                    const title = document.createElement('summary');
                    title.textContent = `Blocked actions · ${controller.actions.filter(action => !action.decision).length} open`;
                    actions.append(title);
                    for (const action of controller.actions) {
                        const item = document.createElement('p'); item.className = 'dope-work-detail';
                        item.textContent = `${action.effect.kind} · ${action.effect.path ?? action.effect.scope} · ` +
                            `${action.requiredAuthority} · ${action.rationale} · ${action.decision?.kind ?? 'blocked'}`;
                        actions.append(item);
                        if (!action.decision) actions.append(
                            this.button('Acknowledge blocked action', () => void controller.decideAction(action.id, 'acknowledged'), controller.actionBusy),
                            this.button('Reject blocked action', () => void controller.decideAction(action.id, 'rejected'), controller.actionBusy));
                    }
                    const notice = document.createElement('p'); notice.className = 'dope-work-warning';
                    notice.textContent = 'Decisions record review only. They do not grant permission or execute the blocked effect.';
                    actions.append(notice); scroll.append(actions);
                }
                if (controller.mapImpact) {
                    const impact = controller.mapImpact;
                    const section = document.createElement('details'); section.className = 'dope-work-diagnostics';
                    const title = document.createElement('summary'); title.textContent = `Map impact · ${impact.paths.length} changed paths`;
                    section.append(title);
                    const notice = document.createElement('p'); notice.className = 'dope-work-detail';
                    notice.textContent = run.executionMode === 'direct' ?
                        'Recorded after applied Direct changes. Re-analysis needed; canonical Architecture is unchanged.' :
                        'Recorded after candidate promotion. Re-analysis needed; canonical Architecture is unchanged.';
                    section.append(notice);
                    for (const path of impact.paths) {
                        const item = document.createElement('p'); item.className = 'dope-work-detail';
                        item.textContent = path.status === 'resolved' ?
                            `${path.path} · affected map IDs: ${path.nodeIds.join(', ')} · evidence IDs: ${path.evidenceIds.join(', ') || 'none'} · stale` :
                            `${path.path} · unknown map impact (${path.reason})`;
                        section.append(item);
                    }
                    runDetailsBody.append(section);
                }
                if (run.authorityDecision) { const item = document.createElement('p');
                    item.textContent = `Authority · ${run.authorityDecision.allowed ? 'allowed' : 'blocked'}`; diagnostics.append(item);
                    const status = document.createElement('small'); status.className = run.authorityDecision.allowed ?
                        'dope-work-system' : 'dope-work-system dope-work-warning';
                    status.textContent = item.textContent; runDetailsBody.append(status); }
                if (run.capacityRetries) { const item = document.createElement('p');
                    item.textContent = `Retries · ${run.capacityRetries}`; diagnostics.append(item); }
                if (run.outcome) { const item = document.createElement('p');
                    item.textContent = `${run.outcome.code} · ${run.outcome.summary}`; diagnostics.append(item);
                    const status = document.createElement('small'); status.className = run.status === 'completed' ?
                        'dope-work-system' : 'dope-work-system dope-work-warning';
                    status.textContent = item.textContent; runDetailsBody.append(status); }
                if (diagnostics.children.length > 1) runDetailsBody.append(diagnostics);
                if (controller.events.length) {
                    const activity = document.createElement('details'); activity.className = 'dope-work-diagnostics';
                    const activityTitle = document.createElement('summary'); activityTitle.textContent = 'Activity events';
                    activity.append(activityTitle);
                    for (const event of controller.events) {
                        const item = document.createElement('p'); item.className = 'dope-work-detail';
                        item.textContent = `${event.kind} · ${event.summary}`; activity.append(item);
                    }
                    runDetailsBody.append(activity);
                }
            } else if (work.kind === 'task' && controller.selectedTask?.id === work.id) {
                const task = controller.selectedTask;
                detail(task.instructions);
                if (task.origin.kind === 'work-item') {
                    const section = document.createElement('section'); section.className = 'dope-work-start';
                    const title = document.createElement('h3'); title.textContent = 'Pending WorkItem task'; section.append(title);
                    const info = (value: string) => { const item = document.createElement('p');
                        item.className = 'dope-work-detail'; item.textContent = value; section.append(item); };
                    info(`Objective: ${task.objective}`);
                    info(`Origin: WorkItem ${task.origin.workItemId} · Planning Map ${task.origin.planningMapId}`);
                    info(`Delegated paths: ${task.origin.scope.delegablePaths.join(', ')}`);
                    if (task.origin.scope.humanReservedPaths.length)
                        info(`Human reserved: ${task.origin.scope.humanReservedPaths.join(', ')}`);
                    info(`Dope validation: ${task.completion.requireValidationPass && task.completion.validation.length ?
                        task.completion.validation.map(target => `${target.label}: ${target.command ?? 'no command'}`).join('; ') :
                        'Missing from this saved task'}`);
                    info(`Coding Agent: ${controller.startTarget ? `${controller.startTarget.label} (${controller.startTarget.locality}${
                        controller.startTarget.context ? `, observed context ${controller.startTarget.context} tokens` : ''})` :
                        controller.startTargetReason}`);
                    info(task.executionMode === 'direct' ?
                        'Direct Work edits this project as it runs. Dope validates the applied source; the Changes tray offers source-checked review and revert.' :
                        'Candidate changes remain held for Dope validation and developer review.');
                    section.append(this.renderWorkTools(controller.project ?? '', `task:${task.id}`,
                        controller.startTarget?.locality,
                        task.completion.validation.some(item => hasApprovedWorkCommand(item.command)),
                        !!controller.startMCPOffer, controller.startMCPAccepted,
                        task.completion.validation.some(item => !!item.command?.trim())));
                    if (controller.startMCPOffer) {
                        const mcpLabel = document.createElement('label'); mcpLabel.className = 'dope-work-grant';
                        const mcp = document.createElement('input'); mcp.type = 'checkbox';
                        mcp.checked = controller.startMCPAccepted;
                        mcp.onchange = () => { controller.acceptStartMCPObservation(mcp.checked); };
                        mcpLabel.append(mcp, ` Allow one ${controller.startMCPOffer.serverId} ` +
                            `${controller.startMCPOffer.toolName} observation for this WorkItem; approve the call separately`);
                        section.append(mcpLabel);
                    }
                    if (controller.startTarget?.locality === 'hosted') {
                        info('Hosted Work runs once. Queued messages, Finish Work, and a persistent conversation are unavailable.');
                        const hostedLabel = document.createElement('label'); hostedLabel.className = 'dope-work-grant';
                        const hosted = document.createElement('input'); hosted.type = 'checkbox';
                        hosted.checked = controller.hostedProjectDataAuthorized;
                        hosted.onchange = () => controller.authorizeHostedProjectData(hosted.checked);
                        hostedLabel.append(hosted, ' Authorize sending project data to the hosted Coding Agent');
                        section.append(hostedLabel);
                    }
                    const reason = controller.startBlockReason;
                    if (reason) { const status = document.createElement('p'); status.className = 'dope-work-warning';
                        status.setAttribute('role', 'status'); status.textContent = reason; section.append(status); }
                    const finishStart = (run: Awaited<ReturnType<typeof controller.startSelectedWorkItemTask>>) => {
                            if (run && this.panel.work?.kind === 'task' && this.panel.work.id === task.id)
                                this.selectWork({ kind: 'run', id: run.id });
                    };
                    if (controller.startWorktreeReview && !controller.startWorktreeReview.clean) {
                        const dirty = controller.startWorktreeReview;
                        const panel = document.createElement('section'); panel.className = 'dope-work-dirty-review';
                        const title = document.createElement('strong'); title.textContent = dirty.sourceKind === 'folder' ?
                            'Existing folder files' : 'Uncommitted project changes';
                        const text = document.createElement('p'); text.textContent =
                            `${dirty.paths.length} ${dirty.sourceKind === 'folder' ? 'existing' : 'changed'} files. Work can use this exact snapshot.`;
                        const paths = document.createElement('ul'); paths.className = 'dope-work-dirty-paths';
                        for (const path of dirty.paths) { const item = document.createElement('li'); item.textContent = path;
                            paths.append(item); }
                        const commit = document.createElement('input'); commit.type = 'text'; commit.maxLength = 120;
                        commit.setAttribute('aria-label', 'Commit message'); commit.value = controller.startCommitMessage;
                        commit.oninput = () => { controller.startCommitMessage = commit.value; };
                        const actions = document.createElement('div'); actions.className = 'dope-work-dirty-actions';
                        actions.append(this.button(dirty.sourceKind === 'folder' ? 'Use these files and start' : 'Continue without commit',
                            () => void controller.startSelectedWorkItemTask(true).then(finishStart), controller.startBusy));
                        if (dirty.sourceKind !== 'folder') actions.append(this.button('Commit listed changes and start',
                            () => void controller.commitStartWorktree().then(finishStart)));
                        actions.append(this.button('Cancel', () => controller.cancelStartWorktreeReview()));
                        panel.append(title, text, paths, ...(dirty.sourceKind === 'folder' ? [] : [commit]), actions); section.append(panel);
                    } else primary('Start WorkItem task', () => {
                        void controller.startSelectedWorkItemTask().then(finishStart);
                    }, !reason && view.actions.includes('start'));
                    scroll.append(section);
                }
            }
            else detail('Work record could not be found.');
        }
        if (!decision.children.length) decision.remove();
        this.content.append(region);
        if (runSteerComposer) this.content.append(runSteerComposer);
        if (followUpReview) this.content.append(followUpReview);
        if (conversationComposer && displayedRun?.executionMode === 'direct') {
            conversationComposer.classList.add('dope-work-tabbed-composer');
            const changes = controller.gitChanges;
            const count = (kind: 'added' | 'removed', value: number) => {
                const span = document.createElement('span');
                span.className = `dope-work-change-${kind}`;
                span.textContent = `+${value}`;
                return span;
            };
            const separator = () => {
                const span = document.createElement('span');
                span.className = 'dope-work-change-separator';
                span.textContent = ' | ';
                return span;
            };
            const tab = this.button('Changes', () => {
                this.workChangesOpen = !this.workChangesOpen;
                if (this.workChangesOpen) {
                    void controller.refreshGitChanges(true);
                    if (!controller.directReview && !controller.directReviewBusy &&
                        ['completed', 'cancelled', 'failed', 'interrupted'].includes(displayedRun.status))
                        void controller.reviewDirect();
                }
                this.render();
            });
            tab.append(' ', count('added', changes?.added ?? 0), separator(), count('removed', changes?.removed ?? 0));
            tab.className = 'dope-work-changes-tab';
            tab.setAttribute('aria-expanded', String(this.workChangesOpen));
            tab.setAttribute('aria-controls', 'dope-work-changes-tray');
            tab.setAttribute('aria-label', `Changes: ${changes?.added ?? 0} lines added, ${changes?.removed ?? 0} lines removed`);
            conversationComposer.prepend(tab);
            if (this.workChangesOpen) {
                const tray = document.createElement('section'); tray.id = 'dope-work-changes-tray';
                tray.className = 'dope-work-changes-tray'; tray.setAttribute('aria-label', 'Changed files');
                if (controller.gitChangesError || this.workChangesError) {
                    const error = document.createElement('p'); error.setAttribute('role', 'alert');
                    error.textContent = controller.gitChangesError || this.workChangesError; tray.append(error);
                }
                if (!changes?.files.length) {
                    const empty = document.createElement('p'); empty.textContent = 'No changed files for this Work.';
                    tray.append(empty);
                }
                for (const file of changes?.files ?? []) {
                    const row = document.createElement('div'); row.className = 'dope-work-change-row';
                    const path = this.button(file.path, () => {
                        const project = controller.project;
                        if (!project || !this.openWorkGitDiff) return;
                        void this.openWorkGitDiff(project, file.path).then(() => {
                            this.workChangesError = '';
                        }).catch(error => {
                            this.workChangesError = error instanceof Error ? error.message : 'Git diff unavailable';
                            this.render();
                        });
                    });
                    path.className = 'dope-work-change-path';
                    path.setAttribute('aria-label', `Open Git diff for ${file.path}`);
                    const fileArea = document.createElement('div'); fileArea.className = 'dope-work-change-file';
                    fileArea.append(path);
                    const reviewFile = controller.directReview?.files.find(review => review.path === file.path);
                    let undo: HTMLButtonElement | undefined;
                    if (reviewFile && !reviewFile.reverted) {
                        undo = this.button('', () => void controller.revertDirect([file.path]),
                            controller.directReviewBusy || reviewFile.conflict);
                        undo.className = 'dope-work-change-revert';
                        undo.title = 'Undo';
                        undo.setAttribute('aria-label', `Undo changes to ${file.path}`);
                        const icon = document.createElement('span'); icon.className = codicon('discard');
                        icon.setAttribute('aria-hidden', 'true'); undo.append(icon);
                    }
                    const stat = document.createElement('span'); stat.className = 'dope-work-change-stat';
                    stat.append(count('added', file.added), separator(), count('removed', file.removed));
                    stat.setAttribute('aria-label', `${file.added} lines added, ${file.removed} lines removed`);
                    row.append(fileArea, stat, ...(undo ? [undo] : [])); tray.append(row);
                }
                if (changesReview) tray.append(changesReview);
                if (revertAllChangesButton) {
                    const undoAll = document.createElement('div'); undoAll.className = 'dope-work-undo-all';
                    const label = document.createElement('small'); label.textContent = 'Undo All';
                    undoAll.append(label, revertAllChangesButton); tray.append(undoAll);
                }
                conversationComposer.prepend(tray);
            }
        }
        if (conversationComposer) {
            if (!conversationComposer.classList.contains('dope-work-running-composer')) {
                const toolbar = conversationComposer.querySelector('.dope-chat-composer-toolbar');
                if (toolbar) {
                    const menu = document.createElement('div'); menu.className = 'dope-chat-composer-menu';
                    menu.popover = 'auto'; menu.id = `${this.id}-conversation-composer-actions`;
                    menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Work actions');
                    const more = this.button('', () => {
                        if (menu.matches(':popover-open')) { menu.hidePopover(); return; }
                        const bounds = more.getBoundingClientRect();
                        menu.style.left = `${Math.max(8, Math.min(bounds.left, window.innerWidth - 208))}px`;
                        menu.style.bottom = `${Math.max(8, window.innerHeight - bounds.top + 6)}px`;
                        menu.showPopover(); menu.querySelector<HTMLElement>('button')?.focus();
                    });
                    more.className = 'dope-chat-composer-more'; more.title = 'Work actions';
                    more.setAttribute('aria-label', 'Work actions'); more.setAttribute('aria-haspopup', 'dialog');
                    more.setAttribute('aria-controls', menu.id); more.setAttribute('aria-expanded', 'false');
                    const addIcon = document.createElement('span'); addIcon.className = codicon('add');
                    addIcon.setAttribute('aria-hidden', 'true'); more.append(addIcon);
                    menu.addEventListener('toggle', () => more.setAttribute('aria-expanded', String(menu.matches(':popover-open'))));
                    const menuAction = (label: string, icon: string, action: () => void) => {
                        const button = this.button('', () => { menu.hidePopover(); action(); });
                        const glyph = document.createElement('span'); glyph.className = codicon(icon);
                        glyph.setAttribute('aria-hidden', 'true'); button.append(glyph, document.createTextNode(label));
                        menu.append(button);
                    };
                    menuAction('Run details', 'info', () => this.toggleWorkDetails());
                    if (conversationComposer.querySelector('.dope-work-changes-tab'))
                        menuAction('Changed files', 'diff', () =>
                            conversationComposer.querySelector<HTMLButtonElement>('.dope-work-changes-tab')?.click());
                    toolbar.prepend(more); conversationComposer.prepend(menu);
                }
            }
            this.content.append(conversationComposer);
        }
        if (runDetailsControl && (this.workDetailsOpen || this.workSettingsOpen)) {
            region.classList.add('dope-chat-settings-region');
            const backdrop = document.createElement('div');
            backdrop.className = 'dope-chat-settings-backdrop';
            backdrop.setAttribute('aria-hidden', 'true');
            backdrop.onclick = () => this.workSettingsOpen ? this.closeWorkSettings() : this.toggleWorkDetails();
            if (this.workSettingsOpen) {
                const overlay = this.renderWorkSettings();
                if (this.workSettingsEntering) {
                    backdrop.classList.add('dope-chat-settings-entering');
                    overlay.classList.add('dope-chat-settings-entering');
                    this.workSettingsEntering = false;
                }
                region.append(backdrop, overlay);
            } else {
                const overlay = document.createElement('div');
                overlay.className = 'dope-chat-settings-overlay';
                overlay.setAttribute('role', 'dialog');
                overlay.setAttribute('aria-label', 'Run details');
                overlay.onkeydown = event => {
                    if (event.key === 'Escape') { event.stopPropagation(); this.toggleWorkDetails(); }
                };
                const pullTab = this.button('↑', () => this.toggleWorkDetails());
                pullTab.className = 'dope-chat-settings-pull-tab';
                pullTab.setAttribute('aria-label', 'Close run details');
                overlay.append(runDetailsControl, pullTab);
                region.append(backdrop, overlay);
            }
        }
        latest.hidden = !this.workFollow.latestBelow;
    }
    private renderSelectedWorkConversation(run: AgentRun, session?: WorkSession): HTMLElement {
        const controller = this.workController!;
        return renderWorkConversation(this.markdown, controller.transcript,
            session?.segments.some(segment => segment.runId === run.id) ? session : undefined,
            session ? session.segments[0]?.prompt || controller.tasks.find(task => task.id === session.taskId)?.instructions :
                controller.selectedTask?.instructions || controller.selectedTask?.objective,
            controller.selectedTask?.id === run.taskId ? controller.steering : undefined,
            controller.runs, run, controller.events, run.status === 'running' ?
                { mode: this.workDisplayMode, fadeIn: this.workFadeIn, reveal: this.workReveal } : undefined);
    }
    /** Keep the native select mounted while live Work evidence changes. */
    private refreshFocusedWorkTranscript(): void {
        const run = this.workController?.selectedRun;
        if (this.panel?.mode !== 'work' || this.panel.work?.kind !== 'run' || this.panel.work.id !== run?.id) return;
        const scroll = this.content.querySelector<HTMLElement>('.dope-work-scroll');
        const current = scroll?.querySelector<HTMLElement>('.dope-work-transcript');
        if (!scroll || !current) return;
        const before = scroll.scrollTop;
        patchWorkTranscript(current, this.renderSelectedWorkConversation(run, this.workController?.session));
        scroll.scrollTop = restoreWorkScroll(this.workFollow, before, scroll.scrollHeight, scroll.clientHeight, false);
        if (this.workReveal.hasQueued && !this.workRevealTimer) this.workRevealTimer = setTimeout(() => {
            this.workRevealTimer = undefined; this.render();
        }, 120);
        const stop = this.content.querySelector<HTMLButtonElement>('button[aria-label="Stop Work"]');
        if (stop && run.status !== 'running') stop.disabled = true;
    }
    private renderWorkSettings(): HTMLElement {
        const overlay = document.createElement('div');
        overlay.className = 'dope-chat-settings-overlay dope-work-display-settings';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-label', 'Work settings');
        overlay.onkeydown = event => {
            if (event.key === 'Escape') { event.stopPropagation(); this.closeWorkSettings(); }
        };
        const form = document.createElement('section'); form.className = 'dope-chat-settings-form';
        const modeLabel = document.createElement('label'); modeLabel.className = 'dope-chat-settings-field';
        modeLabel.textContent = 'Display mode';
        const mode = document.createElement('select'); mode.setAttribute('aria-label', 'Work display mode');
        mode.append(new Option('Paragraphs', 'paragraphs'), new Option('Short Chunks', 'short-chunks'),
            new Option('Live Tokens', 'live-tokens'));
        mode.value = this.workDisplayMode;
        mode.onchange = () => { this.workDisplayMode = mode.value as ReasoningDisplayMode;
            this.workReveal.reset(); this.render(); };
        modeLabel.append(mode);
        const fadeLabel = document.createElement('label'); fadeLabel.className = 'dope-chat-settings-check';
        fadeLabel.textContent = 'Fade in new text';
        const fade = document.createElement('input'); fade.type = 'checkbox'; fade.checked = this.workFadeIn;
        fade.setAttribute('aria-label', 'Fade in new Work text');
        fade.onchange = () => { this.workFadeIn = fade.checked; this.render(); };
        fadeLabel.append(fade); form.append(modeLabel, fadeLabel);
        const pullTab = this.button('↑', () => this.closeWorkSettings());
        pullTab.className = 'dope-chat-settings-pull-tab';
        pullTab.setAttribute('aria-label', 'Close Work settings');
        overlay.append(form, pullTab);
        return overlay;
    }
    private elapsedClock(startedAt: string, endedAt?: string, running = false): HTMLSpanElement {
        const clock = document.createElement('span');
        clock.className = 'dope-elapsed-time';
        clock.dataset.startedAt = startedAt;
        if (endedAt) clock.dataset.endedAt = endedAt;
        if (running) clock.dataset.running = 'true';
        clock.textContent = `Elapsed ${formatRunElapsed(startedAt, endedAt) ?? '—'}`;
        return clock;
    }
    private workModelPicker(connectionId: string, modelId: string, label: string): HTMLLabelElement {
        const picker = document.createElement('label'); picker.className = 'dope-chat-model-picker';
        const icon = document.createElement('span'); icon.className = codicon('sparkle');
        icon.setAttribute('aria-hidden', 'true');
        const selector = document.createElement('select');
        selector.setAttribute('aria-label', label);
        selector.title = 'Model is locked for this Work session'; selector.disabled = true;
        const connection = this.models.connections.find(item => item.id === connectionId);
        const model = connection?.models.find(item => item.id === modelId);
        selector.append(new Option(connection?.label ?
            `${connection.label} · ${model?.label ?? modelId}` : model?.label ?? modelId));
        picker.append(icon, selector);
        return picker;
    }
    private compactElapsedClock(startedAt: string, endedAt?: string, running = false): HTMLSpanElement {
        const clock = document.createElement('span');
        clock.className = 'dope-elapsed-time';
        clock.dataset.startedAt = startedAt;
        clock.dataset.compact = 'true';
        if (running) clock.dataset.running = 'true';
        clock.textContent = formatRunElapsedCompact(startedAt, endedAt ? Date.parse(endedAt) : Date.now()) ?? '0s';
        return clock;
    }
    private activityText(diagnostic: ChatActivityDisplay): HTMLElement {
        const body = document.createElement('div');
        body.className = 'dope-chat-stream-text dope-chat-message-content';
        for (const part of diagnostic.parts) {
            if (part.kind === 'tool') {
                const call = document.createElement('div');
                call.className = 'dope-chat-stream-tool';
                call.textContent = chatToolCallLabel(part);
                body.append(call);
            } else if (part.text) {
                const prose = renderUntrustedMessageMarkdown(this.markdown, part.text);
                prose.className = 'dope-chat-stream-prose';
                body.append(prose);
            }
        }
        if (!body.childNodes.length) body.textContent = 'No activity captured';
        return body;
    }
    private appendReasoningActivity(item: HTMLElement, messageId: string | undefined,
        diagnostic: ReturnType<typeof chatStreamingActivityPresentation>, active: boolean,
        startedAt: string, endedAt?: string, outcome: 'Working...' | 'Finished' | 'Canceled' | 'Error' |
            'Paused at generation limit' | 'Incomplete' = 'Working...', answerStartedAt?: string): void {
        const details = document.createElement('details');
        details.className = 'dope-chat-stream-activity';
        details.open = messageId ? this.activityExpansion.get(messageId) ?? active : active;
        const heading = document.createElement('summary');
        if (messageId) heading.addEventListener('click', () => this.activityExpansion.set(messageId, !details.open));
        const label = document.createElement('span');
        label.textContent = active && answerStartedAt ? 'Answering' : outcome;
        heading.append(label, this.compactElapsedClock(startedAt, answerStartedAt ?? endedAt,
            active && !answerStartedAt));
        details.append(heading);
        if (diagnostic) {
            if (diagnostic.unavailable && diagnostic.parts.some(part => part.kind === 'provisional')) {
                const note = document.createElement('span');
                note.className = 'dope-chat-stream-note';
                note.textContent = 'Provisional output';
                details.append(note);
            }
            if (active) {
                const body = document.createElement('div');
                body.className = 'dope-chat-stream-text dope-chat-message-content';
                details.append(body);
            } else details.append(this.activityText(diagnostic));
            if (diagnostic.truncated) {
                const limit = document.createElement('span'); limit.className = 'dope-chat-stream-limit';
                limit.textContent = 'Activity capture stopped before completion; later activity was not captured.';
                details.append(limit);
            }
            if (diagnostic.issue === 'persistence-failed') {
                const failure = document.createElement('span'); failure.className = 'dope-chat-stream-limit';
                failure.textContent = 'Activity persistence failed; the recovered record may be incomplete.';
                details.append(failure);
            }
            if (diagnostic.issue === 'interrupted') {
                const interrupted = document.createElement('span'); interrupted.className = 'dope-chat-stream-note';
                interrupted.textContent = 'Generation interrupted; recent activity may not have reached storage.';
                details.append(interrupted);
            }
            if (diagnostic.issue === 'provider-truncated') {
                const provider = document.createElement('span'); provider.className = 'dope-chat-stream-note';
                provider.textContent = 'Provider stopped at its output limit; reasoning may be incomplete.';
                details.append(provider);
            }
        } else if (!active) {
            const note = document.createElement('span');
            note.className = 'dope-chat-stream-note';
            note.textContent = 'No captured reasoning or provisional activity';
            details.append(note);
        }
        item.prepend(details);
    }
    private syncElapsedTicker(): void {
        const active = this.content.querySelector('.dope-elapsed-time[data-running="true"]');
        if (!active) { this.stopElapsedTicker(); return; }
        if (this.elapsedTicker) return;
        this.elapsedTicker = setInterval(() => {
            const clocks = this.content.querySelectorAll<HTMLElement>('.dope-elapsed-time[data-running="true"]');
            if (!clocks.length) { this.stopElapsedTicker(); return; }
            const now = Date.now();
            clocks.forEach(clock => {
                clock.textContent = clock.dataset.compact === 'true' ?
                    formatRunElapsedCompact(clock.dataset.startedAt ?? '', now) ?? '0s' :
                    `Elapsed ${formatRunElapsed(clock.dataset.startedAt ?? '', undefined, now) ?? '—'}`;
            });
        }, 1000);
    }
    private stopWorkingClock(item: HTMLElement, startedAt: string, answerStartedAt: string): void {
        const heading = item.querySelector<HTMLElement>('.dope-chat-stream-activity > summary');
        if (!heading) return;
        const label = heading.querySelector<HTMLElement>('span');
        if (label) label.textContent = 'Answering';
        const clock = heading.querySelector<HTMLElement>('.dope-elapsed-time');
        if (clock) {
            delete clock.dataset.running;
            clock.dataset.endedAt = answerStartedAt;
            clock.textContent = formatRunElapsedCompact(startedAt, Date.parse(answerStartedAt)) ?? '0s';
        }
        if (item.getAttribute('aria-label') === 'Assistant working')
            item.setAttribute('aria-label', 'Assistant answering');
        this.syncElapsedTicker();
    }
    private updateLiveStreamActivity(): boolean {
        const state = this.controller;
        const stream = state.stream;
        if (this.panel.mode !== 'chat' || state.mode !== 'chat' || !state.running ||
            !stream || stream.chatId !== state.chatId) return false;
        const item = [...this.content.querySelectorAll<HTMLElement>('.dope-chat-message')].find(candidate =>
            candidate.dataset.messageId === stream.messageId) ??
            this.content.querySelector<HTMLElement>('.dope-chat-message[aria-label="Assistant working"]');
        const scroll = this.content.querySelector<HTMLElement>('.dope-chat-scroll');
        const diagnostic = chatStreamingActivityPresentation(stream.events, !!stream.content);
        if (!item || !scroll || !diagnostic) return false;
        let details = item.querySelector<HTMLDetailsElement>('.dope-chat-stream-activity');
        if (!details) {
            this.appendReasoningActivity(item, stream.messageId, diagnostic, true,
                state.runStartedAt ?? new Date().toISOString(), undefined, 'Working...', stream.answerStartedAt);
            details = item.querySelector<HTMLDetailsElement>('.dope-chat-stream-activity')!;
        }
        const note = details.querySelector<HTMLElement>('.dope-chat-stream-note');
        if (diagnostic.unavailable && diagnostic.parts.some(part => part.kind === 'provisional')) {
            if (!note) {
                const unavailable = document.createElement('span');
                unavailable.className = 'dope-chat-stream-note';
                unavailable.textContent = 'Provisional output';
                details.append(unavailable);
            }
        } else {
            note?.remove();
        }
        let body = details.querySelector<HTMLElement>('.dope-chat-stream-text');
        if (!body) {
            body = document.createElement('div');
            body.className = 'dope-chat-stream-text dope-chat-message-content';
            details.append(body);
        }
        const key = `${stream.chatId}:${stream.messageId}:${stream.executionId}`;
        if (!this.liveReasoning || this.liveReasoning.key !== key || this.liveReasoning.body !== body) {
            body.replaceChildren();
            this.liveReasoning = { key, body, runs: [] };
        }
        const mode = state.chat?.settings.reasoningDisplay?.mode ?? 'paragraphs';
        const fade = state.chat?.settings.reasoningDisplay?.fadeIn !== false;
        const runs = diagnostic.parts.reduce<Array<{ kind: 'thinking' | 'provisional' | 'tool'; text: string }>>(
            (result, part) => {
                const last = result.at(-1);
                if (part.kind !== 'tool' && last?.kind === part.kind) last.text += part.text;
                else result.push({ kind: part.kind, text: part.kind === 'tool' ? chatToolCallLabel(part) : part.text });
                return result;
            }, []);
        let presentation = this.liveReasoning;
        if (presentation.runs.length > runs.length || presentation.runs.some((run, index) =>
            run.kind !== runs[index].kind || run.kind !== 'tool' && !runs[index].text.startsWith(run.raw))) {
            body.replaceChildren();
            presentation = this.liveReasoning = { key, body, runs: [] };
        }
        let revealed = false;
        const appendChunk = (container: HTMLElement, chunk: string) => {
            const prose = renderUntrustedMessageMarkdown(this.markdown, chunk);
            prose.className = 'dope-chat-stream-prose dope-chat-reasoning-chunk';
            if (fade) prose.classList.add('dope-chat-reasoning-fade');
            container.append(prose);
            revealed = true;
        };
        runs.forEach((part, index) => {
            let run = presentation.runs[index];
            if (!run) {
                const node = document.createElement('div');
                node.className = part.kind === 'tool' ? 'dope-chat-stream-tool' : 'dope-chat-reasoning-run';
                body!.append(node);
                run = { kind: part.kind, raw: '', node,
                    ...(part.kind !== 'tool' ? { buffer: new ReasoningRevealBuffer(mode) } : {}) };
                presentation.runs.push(run);
            }
            if (run.kind === 'tool') {
                if (run.raw !== part.text) { run.node.textContent = part.text; revealed = true; }
            } else if (run.buffer) {
                if (mode === 'live-tokens') {
                    if (run.raw !== part.text) {
                        const prose = renderUntrustedMessageMarkdown(this.markdown, part.text);
                        prose.className = 'dope-chat-stream-prose';
                        run.node.replaceChildren(prose); revealed = true;
                    }
                } else for (const chunk of run.buffer.update(part.text)) appendChunk(run.node, chunk);
            }
            run.raw = part.text;
            if (index < runs.length - 1 && run.buffer)
                for (const chunk of run.buffer.flush()) appendChunk(run.node, chunk);
        });
        let indicator = details.querySelector<HTMLElement>('.dope-chat-reasoning-generating');
        const pending = mode !== 'live-tokens' && presentation.runs.some(run => run.buffer?.bufferedLength);
        if (!indicator) {
            indicator = document.createElement('span');
            indicator.className = 'dope-chat-reasoning-generating';
            indicator.setAttribute('aria-label', 'Generating reasoning');
            indicator.setAttribute('role', 'status');
            details.append(indicator);
        }
        indicator.hidden = !pending;
        let limit = details.querySelector<HTMLElement>('.dope-chat-stream-limit');
        if (diagnostic.truncated && !limit) {
            limit = document.createElement('span'); limit.className = 'dope-chat-stream-limit';
            limit.textContent = 'Activity capture stopped before completion; later activity was not captured.';
            details.append(limit);
        } else if (!diagnostic.truncated) limit?.remove();
        if (revealed && this.scrollFollow.following && details.open) scroll.scrollTop = scroll.scrollHeight;
        return true;
    }
    private renderLiveAnswer(source: string, key: string, advance = this.liveAnswerVisible?.key !== key): HTMLElement {
        this.liveAnswerReveal.update(key, source);
        const visible = advance ? this.liveAnswerReveal.advance() : this.liveAnswerReveal.current();
        const rendered = renderUntrustedMessageMarkdown(this.markdown, visible);
        const previous = this.liveAnswerVisible?.key === key ? this.liveAnswerVisible.text : '';
        const text = fadeInNewAnswerText(rendered, previous,
            this.controller.chat?.settings.reasoningDisplay?.fadeIn !== false);
        this.liveAnswerVisible = { key, text };
        return rendered;
    }
    private updateLiveStreamAnswer(): boolean {
        const state = this.controller;
        const stream = state.stream;
        if (this.panel.mode !== 'chat' || state.mode !== 'chat' || !state.running ||
            !stream || stream.chatId !== state.chatId) return false;
        const item = [...this.content.querySelectorAll<HTMLElement>('.dope-chat-message')].find(candidate =>
            candidate.dataset.messageId === stream.messageId) ??
            this.content.querySelector<HTMLElement>('.dope-chat-message[aria-label="Assistant working"]');
        const scroll = this.content.querySelector<HTMLElement>('.dope-chat-scroll');
        if (!item || !scroll) return false;
        const saved = state.chat?.messages.find(message => message.id === stream.messageId);
        const partial = saved?.role === 'assistant' ? saved : undefined;
        const source = liveAnswerSource(partial, stream.content);
        if (stream.answerStartedAt)
            this.stopWorkingClock(item, state.runStartedAt ?? stream.answerStartedAt, stream.answerStartedAt);
        let answer = item.querySelector<HTMLElement>('.dope-chat-live-answer');
        if (!source) { answer?.remove(); this.liveAnswerVisible = undefined; this.liveAnswerReveal.reset(); return true; }
        if (!answer) {
            const content = item.querySelector<HTMLElement>(':scope > .dope-chat-message-content');
            if (!content) return false;
            if (!partial?.answerPartial) content.replaceChildren();
            answer = document.createElement('div');
            answer.className = 'dope-chat-live-answer';
            content.append(answer);
        }
        answer.replaceChildren(this.renderLiveAnswer(source,
            `${stream.chatId}:${stream.messageId}:${stream.executionId}:${partial?.answerPartial?.cursor ?? 0}`, true));
        if (!this.activityAutoCollapsed.has(stream.messageId)) {
            this.activityAutoCollapsed.add(stream.messageId);
            this.activityExpansion.set(stream.messageId, false);
            const activity = item.querySelector<HTMLDetailsElement>('.dope-chat-stream-activity');
            if (activity) activity.open = false;
        }
        if (this.scrollFollow.following && !this.transcriptDrag.dragging) {
            this.cancelScrollAnimation?.();
            this.scrollAnimationUntil = performance.now() + 180;
            this.animateLatest(scroll);
        }
        return true;
    }
    private stopElapsedTicker(): void {
        if (this.elapsedTicker) clearInterval(this.elapsedTicker);
        this.elapsedTicker = undefined;
    }
    private toggleTitleEditing(chatId: string, currentTitle: string): void {
        if (this.titleEditingChatId === chatId) {
            const title = this.titleDraft.trim();
            this.titleEditingChatId = undefined;
            if (title && title !== currentTitle) this.mutate({ type: 'rename-chat', chatId, title });
        } else {
            this.titleEditingChatId = chatId;
            this.titleDraft = currentTitle;
        }
        this.render();
        if (this.titleEditingChatId === chatId) {
            const input = this.content.querySelector<HTMLInputElement>('.dope-chat-title-input');
            input?.focus(); input?.select();
        }
    }
    private toggleWorkTitleEditing(key: string, currentTitle: string): void {
        if (this.titleEditingWorkKey === key) {
            const title = this.workTitleDraft.trim();
            this.titleEditingWorkKey = undefined;
            if (title && title !== currentTitle) this.workList.setItemTitle(key, title);
        } else {
            this.titleEditingWorkKey = key;
            this.workTitleDraft = currentTitle;
        }
        this.render();
        if (this.titleEditingWorkKey === key) {
            const input = this.content.querySelector<HTMLInputElement>('.dope-work-title-card .dope-chat-title-input');
            input?.focus(); input?.select();
        }
    }
    private async name(title: string, value = ''): Promise<string | undefined> {
        const result = await new SingleTextInputDialog({ title, initialValue: value, confirmButtonLabel: 'Save' }).open();
        return result?.trim() || undefined;
    }
    private mutate(operation: ChatOperation): void { void this.controller.mutate(operation); }
    private async loadModels(): Promise<void> {
        if (!this.modelConnections) return;
        const request = ++this.modelsRequest;
        try {
            const models = await this.modelConnections.list();
            if (this.isDisposed || request !== this.modelsRequest) return;
            this.models = models; this.render();
        } catch (error) { if (request === this.modelsRequest) this.status.textContent = String(error); }
    }
    private projectRelativePath(workspace: string, uri: string): string {
        const root = decodeURIComponent(new URL(workspace).pathname).replace(/\/$/, '');
        const file = decodeURIComponent(new URL(uri).pathname);
        if (!file.startsWith(`${root}/`)) throw new Error('Choose a file inside the active project');
        const path = file.slice(root.length + 1);
        if (path === '.dope' || path.startsWith('.dope/')) throw new Error('Private project data cannot be attached as a file');
        return path;
    }
    private selectedCode(): ChatContextSelection | undefined {
        const workspace = this.controller.workspace;
        const editor = this.editors?.currentEditor?.editor;
        const range = editor?.selection;
        if (!workspace || !editor || !range) return undefined;
        let path: string;
        try { path = this.projectRelativePath(workspace, editor.document.uri.toString()); }
        catch { return undefined; }
        const start = editor.document.offsetAt(range.start), end = editor.document.offsetAt(range.end);
        if (start === end) return undefined;
        return { kind: 'selection', id: path, text: editor.document.getText(range), start, end };
    }
    private attachSelection(selection: ChatContextSelection, workspace?: string, chatId?: string): void {
        if (!workspace || !chatId || this.controller.workspace !== workspace || this.controller.chatId !== chatId)
            throw new Error('Chat or project changed; choose the context again');
        this.controller.addContext(selection);
    }
    private async pickProjectFile(workspace: string, chatId: string): Promise<void> {
        try {
            if (!this.fileDialogs || !this.files) throw new Error('Project file picker is unavailable');
            const root = await this.files.resolve(new URI(workspace));
            const selected = await this.fileDialogs.showOpenDialog({ title: 'Attach project file',
                openLabel: 'Attach', canSelectFiles: true, canSelectFolders: false }, root);
            if (!selected) return;
            const path = this.projectRelativePath(workspace, selected.toString());
            const info = await this.files.resolve(selected);
            if (!info.isFile || info.size === undefined || info.size > 1_000_000)
                throw new Error('File is unavailable or exceeds the 1 MB context limit');
            this.attachSelection({ kind: 'file', id: path }, workspace, chatId);
        } catch (error) { this.status.textContent = `Could not attach file: ${String(error)}`; }
    }
    private usableModels(): Array<{ selection: ChatModelSelection; label: string;
        controls: readonly { id: string; values: readonly string[] }[] }> {
        return this.models.connections.flatMap(connection => connection.ready ? connection.models
            .filter(model => model.usable).map(model => ({ selection: { connectionId: connection.id, modelId: model.id },
                label: `${connection.label} · ${model.label}`, controls: model.capabilities.reasoningControls ?? [] })) : []);
    }
    private sameModel(a?: ChatModelSelection, b?: ChatModelSelection): boolean {
        return !!a && !!b && a.connectionId === b.connectionId && a.modelId === b.modelId;
    }
    private selectedModel(): ChatModelSelection | undefined {
        const state = this.controller, usable = this.usableModels();
        return resolveChatModel(usable, state.turnModel,
            state.chat?.settings.modelPolicy.type === 'exact' ? state.chat.settings.modelPolicy.model : undefined);
    }
    private renderSettings(chatId: string): HTMLElement {
        const overlay = document.createElement('div');
        overlay.className = 'dope-chat-settings-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-label', 'Chat settings');
        overlay.onkeydown = event => {
            if (event.key === 'Escape') { event.stopPropagation(); this.toggleChatSettings(); }
        };
        const form = document.createElement('section');
        form.className = 'dope-chat-settings-form';
        const draft = this.settingsDraft!;
        const color = document.createElement('fieldset');
        color.className = 'dope-chat-color-picker';
        const legend = document.createElement('legend'); legend.textContent = 'Chat color';
        color.append(legend);
        for (const value of CHAT_COLORS) {
            const choice = this.button(value, () => this.mutate({ type: 'set-color', chatId, color: value }),
                this.controller.pending || this.controller.running);
            choice.className = 'dope-chat-color-choice';
            choice.dataset.color = value;
            choice.setAttribute('aria-label', `${value} Chat color`);
            choice.setAttribute('aria-pressed', String(this.controller.chat?.color === value));
            color.append(choice);
        }
        const section = (label: string) => {
            const group = document.createElement('section'); group.className = 'dope-chat-settings-section';
            const heading = document.createElement('h4'); heading.textContent = label;
            group.append(heading); form.append(group); return group;
        };
        const field = (parent: HTMLElement, label: string, input: HTMLElement) => {
            const row = document.createElement('label');
            row.className = input instanceof HTMLInputElement && input.type === 'checkbox' ?
                'dope-chat-settings-check' : 'dope-chat-settings-field';
            row.textContent = label; row.append(input); parent.append(row);
        };
        const appearance = section('Appearance'); appearance.append(color);
        const reasoningDisplay = section('Response streaming');
        const displayMode = document.createElement('select');
        displayMode.append(new Option('Paragraphs', 'paragraphs'), new Option('Short Chunks', 'short-chunks'),
            new Option('Live Tokens', 'live-tokens'));
        displayMode.value = draft.reasoningDisplay?.mode ?? 'paragraphs';
        displayMode.onchange = () => { draft.reasoningDisplay = {
            mode: displayMode.value as NonNullable<ChatSettings['reasoningDisplay']>['mode'],
            fadeIn: draft.reasoningDisplay?.fadeIn ?? true }; };
        field(reasoningDisplay, 'Display mode', displayMode);
        const fadeIn = document.createElement('input'); fadeIn.type = 'checkbox';
        fadeIn.checked = draft.reasoningDisplay?.fadeIn ?? true;
        fadeIn.onchange = () => { draft.reasoningDisplay = {
            mode: draft.reasoningDisplay?.mode ?? 'paragraphs', fadeIn: fadeIn.checked }; };
        field(reasoningDisplay, 'Fade in new text', fadeIn);
        const modelSection = section('Model');
        const model = document.createElement('select');
        model.append(new Option('Follow Interactive role', ''));
        for (const entry of this.usableModels()) model.append(new Option(entry.label,
            JSON.stringify(entry.selection)));
        const exact = draft.modelPolicy.type === 'exact' ? draft.modelPolicy.model : undefined;
        if (exact && !this.usableModels().some(entry => this.sameModel(entry.selection, exact)))
            model.append(new Option(`Pinned model unavailable (${exact.modelId})`, JSON.stringify(exact)));
        model.value = exact ? JSON.stringify(exact) : '';
        model.onchange = () => { draft.modelPolicy = model.value ?
            { type: 'exact', model: JSON.parse(model.value) as ChatModelSelection } : { type: 'follow-interactive' };
            draft.reasoningControls = undefined; this.render(); };
        field(modelSection, 'Default model', model);
        if (!this.usableModels().length || exact && !this.usableModels().some(entry => this.sameModel(entry.selection, exact)))
            modelSection.append(this.button('Manage AI connections', () => { void this.aiCenter?.openFromChat(this.id); }));
        if (draft.modelPolicy.type === 'follow-interactive')
            modelSection.append(this.button('Configure Interactive role', () => { void this.aiCenter?.openRole('interactive'); }));
        const active = this.usableModels().find(entry => this.sameModel(entry.selection,
            exact ?? this.selectedModel()));
        if (!active || !active.controls.length) {
            const note = document.createElement('p'); note.className = 'dope-chat-settings-note';
            note.textContent = exact ? 'This saved model is unavailable. Choose an available model or Follow Interactive role.' :
                'Select an available model for the next turn or pin a model to configure reasoning.';
            modelSection.append(note);
        } else if (!active.controls.length) {
            const note = document.createElement('p'); note.className = 'dope-chat-settings-note';
            note.textContent = 'No configurable reasoning options are reported for this model.';
            modelSection.append(note);
        }
        if (!active) {
            const select = document.createElement('select'); select.disabled = true;
            for (const level of ['off', 'low', 'medium', 'high'])
                select.append(new Option(level[0].toUpperCase() + level.slice(1), level));
            field(modelSection, 'Reasoning', select);
        }
        for (const control of active?.controls ?? []) {
            const select = document.createElement('select');
            const qwen = control.values.includes('on');
            select.append(new Option('Model default', ''));
            for (const level of ['off', 'low', 'medium', 'high']) {
                const option = new Option(level[0].toUpperCase() + level.slice(1), level);
                option.disabled = !control.values.includes(qwen && level === 'medium' ? 'on' : level);
                select.append(option);
            }
            const selected = draft.reasoningControls?.[control.id];
            if (selected && !control.values.includes(selected)) {
                const unavailable = new Option(`${selected[0].toUpperCase() + selected.slice(1)} unavailable`, selected);
                unavailable.disabled = true;
                select.append(unavailable);
            }
            select.value = selected === 'on' ? 'medium' : selected ?? '';
            select.onchange = () => {
                draft.reasoningControls = { ...draft.reasoningControls };
                if (select.value) draft.reasoningControls[control.id] = qwen && select.value === 'medium' ?
                    'on' : select.value;
                else delete draft.reasoningControls[control.id];
            };
            field(modelSection, 'Reasoning', select);
            const activeModel = this.models.connections.find(connection =>
                connection.id === active?.selection.connectionId)?.models.find(item =>
                    item.id === active?.selection.modelId);
            if (control.id === 'reasoning.effort' &&
                activeModel?.capabilities.localReasoning?.format === 'qwen-chat-template' &&
                !control.values.includes('off')) {
                const note = document.createElement('p');
                note.textContent = 'Off is unavailable for this LM Studio Qwen model through the Pi tool endpoint. Choose Model default or Medium.';
                modelSection.append(note);
            }
        }
        const conversation = section('Conversation');
        const outputLimit = document.createElement('select');
        outputLimit.append(new Option('Ask each time', 'ask'), new Option('Allow each time', 'allow'),
            new Option('Cancel each time', 'cancel'));
        outputLimit.value = draft.outputLimitPolicy;
        outputLimit.onchange = () => { draft.outputLimitPolicy = outputLimit.value as ChatSettings['outputLimitPolicy']; };
        field(conversation, 'At generation limit', outputLimit);
        const history = document.createElement('input'); history.type = 'checkbox';
        history.checked = draft.context.history === 'recent';
        history.onchange = () => { draft.context.history = history.checked ? 'recent' : 'none'; };
        field(conversation, 'Use previous messages', history);
        const advanced = document.createElement('details'); advanced.className = 'dope-chat-settings-advanced';
        const advancedTitle = document.createElement('summary'); advancedTitle.textContent = 'Advanced settings';
        advanced.append(advancedTitle); form.append(advanced);
        const contextMode = document.createElement('select');
        contextMode.append(new Option('Managed', 'managed'), new Option('Unmanaged', 'unmanaged'));
        contextMode.value = draft.contextMode ?? 'managed';
        field(advanced, 'Context limits', contextMode);
        const budgetNote = document.createElement('p'); budgetNote.className = 'dope-chat-settings-note';
        const describeContextMode = () => {
            budgetNote.textContent = contextMode.value === 'managed' ?
                'Dope manages context limits for each command within the selected model’s capacity.' :
                'Dope adds no discretionary context limits. Model capacity and safety checks still apply.';
        };
        describeContextMode();
        contextMode.onchange = () => {
            draft.contextMode = contextMode.value as ChatSettings['contextMode'];
            describeContextMode();
        };
        advanced.append(budgetNote);
        const saved = document.createElement('input'); saved.type = 'checkbox'; saved.checked = draft.context.savedChatSearch;
        saved.onchange = () => { draft.context.savedChatSearch = saved.checked; };
        field(advanced, 'Allow saved Chat retrieval', saved);
        const savedNote = document.createElement('p'); savedNote.className = 'dope-chat-settings-note';
        savedNote.textContent = 'Lets you select an excerpt from another saved Chat. Your current conversation history is controlled above.';
        advanced.append(savedNote);
        const actions = document.createElement('footer');
        const save = this.button('Save settings', () => {
            draft.contextMode = contextMode.value as ChatSettings['contextMode'];
            void this.controller.mutate({ type: 'set-settings', chatId,
            settings: draft }).then(saved => {
            if (saved && this.settingsChatId === chatId) {
                this.closeChatSettings();
            }
        }); }, this.controller.pending);
        save.className = 'dope-chat-settings-save';
        actions.append(save);
        form.append(actions);
        const pullTab = this.button('↑', () => this.closeChatSettings());
        pullTab.className = 'dope-chat-settings-pull-tab';
        pullTab.setAttribute('aria-label', 'Close chat settings');
        pullTab.title = 'Close chat settings';
        overlay.append(form, pullTab);
        return overlay;
    }
    private renderSkillsDrawer(): HTMLElement {
        const drawer = document.createElement('section');
        drawer.className = 'dope-chat-skills-drawer';
        drawer.setAttribute('role', 'dialog');
        drawer.setAttribute('aria-label', 'Skills');
        drawer.onkeydown = event => {
            if (event.key === 'Escape') this.closeSkills();
        };
        const header = document.createElement('header');
        const title = document.createElement('h3'); title.textContent = 'Skills';
        const close = this.button('×', () => this.closeSkills());
        close.setAttribute('aria-label', 'Close Skills');
        header.append(title, close); drawer.append(header);
        const list = document.createElement('div'); list.className = 'dope-chat-skills-list';
        for (const skill of this.skills ?? []) {
            const row = document.createElement('div'); row.className = 'dope-chat-skills-row';
            if (!skill.enabled) row.classList.add('dope-chat-skills-disabled');
            const name = document.createElement('strong'); name.textContent = `/${skill.name}`;
            const title = document.createElement('span'); title.textContent = skill.title;
            title.className = 'dope-chat-skills-title';
            const description = document.createElement('span'); description.textContent = skill.description;
            description.className = 'dope-chat-skills-description';
            row.append(name, title, description);
            if (skill.provenance === 'user') {
                const actions = document.createElement('div'); actions.className = 'dope-chat-skills-actions';
                actions.append(this.button('Edit', () => {
                    this.skillEditId = skill.id; this.skillName = skill.name; this.skillTitle = skill.title;
                    this.skillDescription = skill.description; this.skillBody = skill.body;
                    this.skillFormOpen = true; this.render();
                }), this.button(skill.enabled ? 'Disable' : 'Enable', () =>
                    void this.changeSkill({ type: 'enable', id: skill.id, enabled: !skill.enabled })),
                this.button('Delete', () => {
                    if (window.confirm(`Delete /${skill.name}?`)) void this.changeSkill({ type: 'delete', id: skill.id });
                }));
                row.append(actions);
            }
            list.append(row);
        }
        drawer.append(list);
        if (!this.skillFormOpen) {
            const add = this.button('Add Skill', () => {
                this.skillEditId = undefined; this.skillName = ''; this.skillTitle = '';
                this.skillDescription = ''; this.skillBody = '';
                this.skillError = ''; this.skillFormOpen = true; this.render();
            });
            add.className = 'dope-chat-skills-add'; drawer.append(add);
        } else {
            const form = document.createElement('div'); form.className = 'dope-chat-skills-form';
            const field = (label: string, value: string, set: (value: string) => void, multiline = false) => {
                const wrapper = document.createElement('label'); wrapper.textContent = label;
                const input = multiline ? document.createElement('textarea') : document.createElement('input');
                input.value = value; input.setAttribute('aria-label', label);
                if (multiline) input.maxLength = 1500;
                input.oninput = () => set(input.value);
                wrapper.append(input); form.append(wrapper);
            };
            field('Command name', this.skillName, value => this.skillName = value);
            field('Title', this.skillTitle, value => this.skillTitle = value);
            field('Summary', this.skillDescription, value => this.skillDescription = value);
            field('Instructions', this.skillBody, value => this.skillBody = value, true);
            form.append(this.button(this.skillEditId ? 'Save Skill' : 'Add Skill', () => void this.changeSkill(
                this.skillEditId ? { type: 'edit', id: this.skillEditId, name: this.skillName, title: this.skillTitle,
                    description: this.skillDescription, body: this.skillBody } :
                    { type: 'add', name: this.skillName, title: this.skillTitle,
                        description: this.skillDescription, body: this.skillBody })));
            form.append(this.button('Cancel', () => { this.skillFormOpen = false; this.skillError = ''; this.render(); }));
            drawer.append(form);
        }
        if (this.skillError) {
            const error = document.createElement('p'); error.setAttribute('role', 'alert');
            error.className = 'dope-chat-skills-error'; error.textContent = this.skillError; drawer.append(error);
        }
        return drawer;
    }
    private clearChatListDrop(): void {
        this.content.querySelectorAll('.dope-chat-drop-before, .dope-chat-drop-after, .dope-chat-drop-inside')
            .forEach(element => element.classList.remove('dope-chat-drop-before', 'dope-chat-drop-after', 'dope-chat-drop-inside'));
    }
    private endChatListDrag(): void {
        this.chatListDrag = undefined;
        this.clearChatListDrop();
        this.content.querySelector('.dope-chat-selector-list')?.classList.remove('dope-chat-list-dragging');
    }
    private beginChatListDrag(event: DragEvent, kind: 'chat' | 'folder', id: string): void {
        this.chatListDrag = { kind, id };
        this.content.querySelector('.dope-chat-selector-list')?.classList.add('dope-chat-list-dragging');
        event.dataTransfer?.setData('text/plain', id);
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    }
    private dropChatList(event: DragEvent, folderPath: string, before?: string): void {
        event.preventDefault(); event.stopPropagation();
        const dragged = this.chatListDrag;
        this.endChatListDrag();
        if (!dragged) return;
        if (dragged.kind === 'chat') {
            void this.controller.mutate({ type: 'place-chat', chatId: dragged.id, folderPath,
                ...(before === undefined ? {} : { beforeChatId: before }) }).then(ok => {
                    if (ok && folderPath) { this.openChatFolders.add(folderPath); this.render(); }
                });
        } else {
            const oldPath = dragged.id;
            const newPath = [folderPath, oldPath.split('/').at(-1)].filter(Boolean).join('/');
            void this.controller.mutate({ type: 'place-folder', path: oldPath, parentPath: folderPath,
                ...(before === undefined ? {} : { beforePath: before }) }).then(ok => {
                    if (!ok) return;
                    const expanded = [...this.openChatFolders].map(path =>
                        path === oldPath || path.startsWith(`${oldPath}/`) ? newPath + path.slice(oldPath.length) : path);
                    this.openChatFolders.clear();
                    expanded.forEach(path => this.openChatFolders.add(path));
                    if (folderPath) this.openChatFolders.add(folderPath);
                    this.render();
                });
        }
    }
    private renderTree(node: ChatTree): HTMLElement {
        const list = document.createElement('ul');
        list.className = 'dope-chat-tree';
        for (const folder of node.folders) {
            const item = document.createElement('li');
            item.className = 'dope-chat-folder';
            const details = document.createElement('details');
            details.open = this.openChatFolders.has(folder.path);
            details.ontoggle = () => {
                if (details.open) {
                    this.openChatFolders.add(folder.path);
                    const hasChats = (entry: ChatTree): boolean =>
                        entry.chats.length > 0 || entry.folders.some(hasChats);
                    if (!hasChats(folder)) {
                        details.classList.add('dope-chat-empty-folder-blink');
                        window.setTimeout(() => {
                            details.open = false;
                            details.classList.remove('dope-chat-empty-folder-blink');
                        }, 520);
                    }
                } else {
                    this.openChatFolders.delete(folder.path);
                    details.classList.remove('dope-chat-empty-folder-blink');
                }
            };
            const summary = document.createElement('summary');
            summary.draggable = true;
            summary.ondragstart = event => {
                if ((event.target as HTMLElement).closest('button')) { event.preventDefault(); return; }
                this.beginChatListDrag(event, 'folder', folder.path);
            };
            summary.ondragend = () => this.endChatListDrag();
            const folderDrop = (event: DragEvent): 'before' | 'after' | 'inside' => {
                if (this.chatListDrag?.kind === 'chat') return 'inside';
                const bounds = summary.getBoundingClientRect();
                const ratio = (event.clientY - bounds.top) / bounds.height;
                return ratio < .25 ? 'before' : ratio > .75 ? 'after' : 'inside';
            };
            summary.ondragover = event => {
                const dragged = this.chatListDrag;
                if (!dragged) return;
                if (dragged.kind === 'folder' &&
                    (folder.path === dragged.id || folder.path.startsWith(`${dragged.id}/`))) {
                    event.stopPropagation(); return;
                }
                event.preventDefault(); event.stopPropagation();
                this.clearChatListDrop();
                summary.classList.add(`dope-chat-drop-${folderDrop(event)}`);
                if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
            };
            summary.ondrop = event => {
                const dragged = this.chatListDrag;
                if (!dragged) return;
                if (dragged.kind === 'folder' &&
                    (folder.path === dragged.id || folder.path.startsWith(`${dragged.id}/`))) {
                    event.preventDefault(); event.stopPropagation(); this.clearChatListDrop(); return;
                }
                const mode = folderDrop(event);
                if (dragged.kind === 'chat' || mode === 'inside') this.dropChatList(event, folder.path);
                else {
                    const parent = node.path;
                    const siblings = node.folders.filter(entry => entry.path !== dragged.id);
                    const next = siblings[siblings.indexOf(folder) + (mode === 'after' ? 1 : 0)];
                    this.dropChatList(event, parent, next?.path);
                }
            };
            const folderName = folder.path.slice(folder.path.lastIndexOf('/') + 1);
            summary.setAttribute('aria-label', folderName);
            const folderIcon = document.createElement('span'); folderIcon.className = `${codicon('folder')} dope-chat-folder-icon-closed`;
            folderIcon.dataset.color = folder.color ?? 'blue';
            folderIcon.setAttribute('aria-hidden', 'true');
            const openFolderIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            openFolderIcon.classList.add('dope-chat-folder-icon-open');
            openFolderIcon.setAttribute('viewBox', '0 0 16 16');
            openFolderIcon.setAttribute('aria-hidden', 'true');
            openFolderIcon.dataset.color = folder.color ?? 'blue';
            const openFolderPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            openFolderPath.setAttribute('d', 'M2.5 3h3.2l1.5 1.5H12.5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 1 11.5v-7A1.5 1.5 0 0 1 2.5 3Z');
            openFolderIcon.append(openFolderPath);
            const name = document.createElement('span'); name.className = 'dope-chat-folder-name'; name.textContent = folderName;
            summary.append(folderIcon, openFolderIcon, name);
            const controls = document.createElement('div'); controls.className = 'dope-chat-folder-controls';
            const menu = document.createElement('div');
            menu.className = 'dope-chat-composer-menu dope-chat-row-menu dope-chat-folder-menu';
            menu.popover = 'auto';
            menu.id = `${this.id}-folder-actions-${encodeURIComponent(folder.path)}`;
            menu.setAttribute('role', 'menu');
            menu.setAttribute('aria-label', `Actions for folder ${folderName}`);
            let openOnPointerDown = false;
            const more = this.button('⋯', () => {
                if (openOnPointerDown || menu.matches(':popover-open')) {
                    openOnPointerDown = false;
                    if (menu.matches(':popover-open')) menu.hidePopover();
                    return;
                }
                menu.showPopover();
                const bounds = more.getBoundingClientRect();
                const width = menu.offsetWidth, height = menu.offsetHeight;
                menu.style.left = `${Math.max(8, Math.min(bounds.right - width, window.innerWidth - width - 8))}px`;
                menu.style.top = `${bounds.bottom + height + 8 <= window.innerHeight ? bounds.bottom + 4 :
                    Math.max(8, bounds.top - height - 4)}px`;
                menu.querySelector<HTMLButtonElement>('button')?.focus();
            });
            more.className = 'dope-chat-row-more';
            more.addEventListener('pointerdown', () => { openOnPointerDown = menu.matches(':popover-open'); });
            more.setAttribute('aria-label', `Actions for folder ${folder.path}`);
            more.setAttribute('aria-haspopup', 'menu');
            more.setAttribute('aria-controls', menu.id);
            more.setAttribute('aria-expanded', 'false');
            menu.addEventListener('toggle', () => more.setAttribute('aria-expanded', String(menu.matches(':popover-open'))));
            menu.addEventListener('keydown', event => {
                if (event.key === 'Escape') { event.preventDefault(); menu.hidePopover(); more.focus(); }
            });
            const colorLabel = document.createElement('div');
            colorLabel.className = 'dope-chat-menu-color-label';
            colorLabel.textContent = 'Folder color';
            const colors = document.createElement('div');
            colors.className = 'dope-chat-menu-colors';
            for (const color of CHAT_COLORS) {
                const choice = this.button('', () => {
                    menu.hidePopover();
                    void this.controller.mutate({ type: 'set-folder-color', path: folder.path, color });
                });
                choice.dataset.color = color;
                choice.setAttribute('role', 'menuitemradio');
                choice.setAttribute('aria-label', `${color} folder color`);
                choice.setAttribute('aria-checked', String((folder.color ?? 'blue') === color));
                colors.append(choice);
            }
            const divider = document.createElement('div'); divider.className = 'dope-chat-menu-divider';
            const remove = this.button('', () => void (async () => {
                menu.hidePopover();
                await this.controller.refresh();
                const snapshot = this.controller.snapshot;
                if (!snapshot?.folders.some(entry => entry.path === folder.path)) return;
                const count = snapshot.chats.filter(chat =>
                    chat.folderPath === folder.path || chat.folderPath.startsWith(`${folder.path}/`)).length;
                if (count && !window.confirm(`Delete folder "${folderName}" and its ${count} chat${count === 1 ? '' : 's'}?`)) return;
                if (await this.controller.mutate({ type: 'delete-folder', path: folder.path, deleteChats: count > 0 }))
                    for (const path of this.openChatFolders)
                        if (path === folder.path || path.startsWith(`${folder.path}/`)) this.openChatFolders.delete(path);
            })());
            remove.className = 'dope-chat-folder-delete';
            remove.setAttribute('role', 'menuitem');
            remove.setAttribute('aria-label', `Delete folder ${folder.path}`);
            remove.title = `Delete folder ${folderName}`;
            const trashIcon = document.createElement('span'); trashIcon.className = codicon('trash');
            trashIcon.setAttribute('aria-hidden', 'true'); remove.append(trashIcon, 'Delete Folder');
            menu.append(colorLabel, colors, divider, remove);
            const add = this.button('', () => void this.controller.newChat(folder.path));
            add.setAttribute('aria-label', `New Chat in folder ${folder.path}`);
            add.title = `New Chat in ${folderName}`;
            const addIcon = document.createElement('span'); addIcon.className = codicon('add');
            addIcon.setAttribute('aria-hidden', 'true'); add.append(addIcon);
            controls.append(more, add);
            for (const button of [more, add]) button.addEventListener('click', event => {
                event.preventDefault(); event.stopPropagation();
            });
            summary.append(controls);
            details.append(summary);
            details.append(this.renderTree(folder));
            item.append(details, menu);
            list.append(item);
        }
        for (const chat of node.chats) {
            const item = document.createElement('li');
            const row = document.createElement('div');
            row.className = 'dope-chat-row';
            row.draggable = true;
            row.ondragstart = event => {
                if ((event.target as HTMLElement).closest('.dope-chat-row-more, .dope-chat-row-menu')) {
                    event.preventDefault(); return;
                }
                this.beginChatListDrag(event, 'chat', chat.id);
            };
            row.ondragend = () => this.endChatListDrag();
            row.ondragover = event => {
                if (this.chatListDrag?.kind !== 'chat') return;
                if (this.chatListDrag.id === chat.id) { event.stopPropagation(); return; }
                event.preventDefault(); event.stopPropagation();
                this.clearChatListDrop();
                row.classList.add(`dope-chat-drop-${event.clientY < row.getBoundingClientRect().top + row.clientHeight / 2 ? 'before' : 'after'}`);
                if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
            };
            row.ondrop = event => {
                if (this.chatListDrag?.kind !== 'chat') return;
                if (this.chatListDrag.id === chat.id) {
                    event.preventDefault(); event.stopPropagation(); this.clearChatListDrop(); return;
                }
                const after = event.clientY >= row.getBoundingClientRect().top + row.clientHeight / 2;
                const siblings = node.chats.filter(entry => entry.id !== this.chatListDrag?.id);
                const next = siblings[siblings.indexOf(chat) + (after ? 1 : 0)];
                this.dropChatList(event, node.path, next?.id);
            };
            const select = this.button('', () => void this.controller.select(chat.id));
            select.className = 'dope-chat-select';
            select.draggable = true;
            select.ondragstart = event => { event.stopPropagation(); this.beginChatListDrag(event, 'chat', chat.id); };
            select.ondragend = () => this.endChatListDrag();
            select.setAttribute('aria-label', `Open Chat ${chat.title}`);
            const dot = document.createElement('span');
            dot.className = 'dope-chat-color-dot'; dot.dataset.color = chat.color;
            dot.setAttribute('aria-hidden', 'true');
            const title = document.createElement('span');
            title.className = 'dope-chat-row-title'; title.textContent = chat.title;
            const time = document.createElement('time');
            time.dateTime = chat.lastInteractedAt;
            const date = new Date(chat.lastInteractedAt);
            time.title = date.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', year: 'numeric' });
            time.textContent = `${date.getMonth() + 1}/${date.getDate()}`;
            select.append(dot, title);
            const menu = document.createElement('div');
            menu.className = 'dope-chat-composer-menu dope-chat-row-menu';
            menu.popover = 'auto';
            menu.id = `${this.id}-chat-actions-${chat.id}`;
            menu.setAttribute('role', 'menu');
            menu.setAttribute('aria-label', `Actions for Chat ${chat.title}`);
            let openOnPointerDown = false;
            const more = this.button('⋯', () => {
                if (openOnPointerDown || menu.matches(':popover-open')) {
                    openOnPointerDown = false;
                    if (menu.matches(':popover-open')) menu.hidePopover();
                    return;
                }
                menu.showPopover();
                const bounds = more.getBoundingClientRect();
                const width = menu.offsetWidth, height = menu.offsetHeight;
                menu.style.left = `${Math.max(8, Math.min(bounds.right - width, window.innerWidth - width - 8))}px`;
                menu.style.top = `${bounds.bottom + height + 8 <= window.innerHeight ? bounds.bottom + 4 :
                    Math.max(8, bounds.top - height - 4)}px`;
                menu.querySelector<HTMLButtonElement>('button')?.focus();
            });
            more.className = 'dope-chat-row-more';
            more.addEventListener('pointerdown', () => { openOnPointerDown = menu.matches(':popover-open'); });
            more.setAttribute('aria-label', `Actions for Chat ${chat.title}`);
            more.setAttribute('aria-haspopup', 'menu');
            more.setAttribute('aria-controls', menu.id);
            more.setAttribute('aria-expanded', 'false');
            menu.addEventListener('toggle', () => more.setAttribute('aria-expanded', String(menu.matches(':popover-open'))));
            menu.addEventListener('focusout', event => {
                if (event.relatedTarget && !menu.contains(event.relatedTarget as Node) && menu.matches(':popover-open'))
                    menu.hidePopover();
            });
            menu.addEventListener('keydown', event => {
                const entries = [...menu.querySelectorAll<HTMLButtonElement>('button')];
                const index = entries.indexOf(document.activeElement as HTMLButtonElement);
                if (event.key === 'Escape') { event.preventDefault(); menu.hidePopover(); more.focus(); return; }
                const next = event.key === 'ArrowDown' ? (index + 1) % entries.length :
                    event.key === 'ArrowUp' ? (index + entries.length - 1) % entries.length :
                        event.key === 'Home' ? 0 : event.key === 'End' ? entries.length - 1 : -1;
                if (next >= 0) { event.preventDefault(); entries[next].focus(); }
            });
            more.addEventListener('keydown', event => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault();
                    if (!menu.matches(':popover-open')) more.click();
                    const entries = menu.querySelectorAll<HTMLButtonElement>('button');
                    (event.key === 'ArrowUp' ? entries[entries.length - 1] : entries[0])?.focus();
                }
            });
            const menuEntry = (label: string, iconName: string, paths: string[], action: () => void): HTMLButtonElement => {
                const entry = this.button('', () => { menu.hidePopover(); action(); });
                entry.setAttribute('role', 'menuitem');
                const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                icon.setAttribute('class', `lucide lucide-${iconName}`);
                icon.setAttribute('viewBox', '0 0 24 24');
                icon.setAttribute('fill', 'none');
                icon.setAttribute('stroke', 'currentColor');
                icon.setAttribute('stroke-width', '2');
                icon.setAttribute('stroke-linecap', 'round');
                icon.setAttribute('stroke-linejoin', 'round');
                icon.setAttribute('aria-hidden', 'true');
                for (const d of paths) {
                    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                    path.setAttribute('d', d); icon.append(path);
                }
                const text = document.createElement('span'); text.textContent = label;
                entry.append(icon, text);
                return entry;
            };
            const rename = menuEntry('Rename', 'pencil',
                ['M21.174 6.812a1.2 1.2 0 0 0 0-1.698l-2.288-2.288a1.2 1.2 0 0 0-1.698 0L3 17l-1 4 4-1Z', 'm15 5 4 4'],
                () => void this.name('Rename Chat', chat.title).then(title => {
                    if (title) this.mutate({ type: 'rename-chat', chatId: chat.id, title });
                }));
            const colorLabel = document.createElement('div');
            colorLabel.className = 'dope-chat-menu-color-label';
            colorLabel.textContent = 'Chat color';
            const colors = document.createElement('div');
            colors.className = 'dope-chat-menu-colors';
            for (const color of CHAT_COLORS) {
                const choice = this.button('', () => {
                    menu.hidePopover();
                    void this.controller.mutate({ type: 'set-color', chatId: chat.id, color });
                });
                choice.dataset.color = color;
                choice.setAttribute('role', 'menuitemradio');
                choice.setAttribute('aria-label', `${color} chat color`);
                choice.setAttribute('aria-checked', String(chat.color === color));
                colors.append(choice);
            }
            const divider = document.createElement('div'); divider.className = 'dope-chat-menu-divider';
            const remove = menuEntry('Delete Chat', 'trash-2',
                ['M3 6h18', 'M8 6V4h8v2', 'M5 6l1 15h12l1-15', 'M10 10v7', 'M14 10v7'],
                () => {
                    if (window.confirm(`Permanently delete “${chat.title}” and its saved Chat file? This cannot be undone.`))
                        void this.controller.deleteChat(chat.id);
                });
            menu.append(colorLabel, colors, divider, rename, remove);
            row.append(select, time, more, menu);
            item.append(row);
            list.append(item);
        }
        return list;
    }
    private render(): void {
        const state = this.controller;
        this.voiceHotkeyCapture?.abort();
        this.voiceHotkeyCapture = undefined;
        const storedHotkey = normalizeVoiceHotkey(window.localStorage.getItem('dope.voiceHotkey'));
        if (storedHotkey !== this.voiceHotkey) {
            this.voiceHotkey = storedHotkey;
            this.voiceHold?.setKey(storedHotkey);
        }
        this.voiceHold?.setEnabled(this.voiceMode && this.panel.mode === 'chat' && state.mode === 'chat');
        if (this.voiceOwner && (this.panel.mode !== 'chat' || state.mode !== 'chat' ||
            this.voiceOwner.workspace !== state.workspace || this.voiceOwner.chatId !== state.chatId)) {
            this.voiceOwner = undefined;
            this.voiceReleaseOwner = undefined;
            this.voicePlayback?.stop(true);
            this.voiceRecording?.cancel();
        }
        if (this.deferInteractiveRender()) return;
        if (this.transcriptTouchChatId && (this.transcriptTouchChatId !== state.chatId ||
            this.panel.mode !== 'chat' || state.mode !== 'chat')) {
            if (this.transcriptTouchSettleTimer) clearTimeout(this.transcriptTouchSettleTimer);
            this.transcriptTouchSettleTimer = undefined;
            this.transcriptTouchChatId = undefined;
            this.transcriptTouchActive = false;
            this.transcriptTouchMoved = false;
            this.transcriptRenderPending = false;
        }
        if (this.transcriptTouchChatId === state.chatId &&
            (this.transcriptTouchActive || this.transcriptTouchSettleTimer) &&
            this.panel.mode === 'chat' && state.mode === 'chat') {
            this.transcriptRenderPending = true;
            return;
        }
        this.syncViewedProposal();
        this.syncAutoRoadmapPreview();
        const toolbarState = `${this.canBackToChats}:${this.canCopyTranscript}:${this.canOpenChatSettings}:${this.isChatSettingsOpen}:${this.canShowChatSelectorActions}:${this.canUseChatSelectorActions}:${this.canShowWorkListActions}:${this.canCreateWorkFromToolbar}:${this.canBackToWorkList}:${this.canRefreshSelectedWork}:${this.canOpenWorkDetails}:${this.workDetailsOpen}:${this.isWorkSettingsOpen}`;
        if (toolbarState !== this.toolbarState) {
            this.toolbarState = toolbarState;
            ChatPanelWidget.toolbarChanged.fire();
        }
        if (this.dragPointerId !== undefined && (this.panel.mode !== 'chat' || state.mode !== 'chat' || state.chatId !== this.dragChatId))
            this.endTranscriptDrag();
        if (this.id !== chatLauncherIds.left && this.id !== chatLauncherIds.right &&
            this.id !== workLauncherIds.left && this.id !== workLauncherIds.right)
            this.title.iconClass = codicon(this.panel.mode === 'work' ? 'tools' : 'comment-discussion');
        this.title.label = this.title.caption = this.panel.mode === 'work' ?
            this.workSettingsOpen ? 'WORK SETTINGS' :
                this.composingWork && !this.panel.work && !this.workStartingPrompt ? 'PREPARE WORK' : 'Work' :
            this.settingsOpen ? 'CHAT SETTINGS' : 'Chat';
        this.content.className = this.panel.mode === 'work' ? 'dope-chat-content dope-chat-content-work' :
            state.mode !== 'chat' ? 'dope-chat-content dope-chat-content-select' :
                'dope-chat-content dope-chat-content-conversation';
        if (this.panel.mode === 'work' && !this.panel.work && !this.workStartingPrompt)
            this.content.classList.add('dope-work-select');
        this.scrollFollow.select(this.panel.mode === 'chat' && state.mode === 'chat' ? state.chatId : undefined);
        if (this.liveReasoning && (this.panel.mode !== 'chat' || state.mode !== 'chat' ||
            state.chatId !== state.stream?.chatId || !state.running || !state.stream ||
            !this.liveReasoning.key.startsWith(`${state.stream.chatId}:${state.stream.messageId}:`)))
            this.liveReasoning = undefined;
        if (this.liveAnswerVisible && (this.panel.mode !== 'chat' || state.mode !== 'chat' ||
            state.chatId !== state.stream?.chatId || !state.running || !state.stream ||
            !this.liveAnswerVisible.key.startsWith(`${state.stream.chatId}:${state.stream.messageId}:`))) {
            this.liveAnswerVisible = undefined;
            this.liveAnswerReveal.reset();
        }
        this.answerBatcher.cancel();
        const oldScroll = this.content.querySelector<HTMLElement>('.dope-chat-scroll');
        const scrollTop = oldScroll?.scrollTop ?? 0;
        const settingsScrollTop = this.content.querySelector<HTMLElement>('.dope-chat-settings-form')?.scrollTop ?? 0;
        const active = document.activeElement as HTMLElement | null;
        const focused = this.content.contains(active) ? active?.getAttribute('aria-label') : undefined;
        const focusedWorkKey = this.content.contains(active) ? active?.dataset.workKey : undefined;
        const selection = active instanceof HTMLTextAreaElement ? [active.selectionStart, active.selectionEnd] : undefined;
        // Work and Chat selection keep their root status. Active Chat places it
        // with other notices in the scrollable response area below.
        this.node.insertBefore(this.status, this.content);
        const latestMessage = state.chat?.messages.at(-1);
        const failedTurn = this.panel.mode === 'chat' && state.mode === 'chat' &&
            latestMessage?.role === 'assistant' && latestMessage.execution.status === 'failed' && !state.running;
        const inlineTurnError = failedTurn ? state.error : '';
        this.status.className = this.panel.mode === 'chat' && state.error && !inlineTurnError ? 'dope-chat-error-bubble' : '';
        this.status.textContent = this.panel.mode === 'chat' ?
            (inlineTurnError ? '' : state.error) || (state.loading ? 'Loading Chats…' : !state.workspace ?
                this.workspaceRootCount === undefined ? 'Checking the attached project…' :
                this.workspaceRootCount === 0 ? 'Open a project folder to use Chats.' :
                'Multiple project roots are open. Open one project folder to use Chats.' : '') :
            this.workspaceAttachFailed ? 'Work project did not respond. Retry the connection.' :
            !this.panel.workspace ? 'Open one project to use Work.' : this.backendOffline ?
                'Work is temporarily disconnected. Reconnecting when the backend returns…' :
            this.workAttachmentError ? 'Work connection did not respond. Retry connection.' :
            this.workController?.attachState === 'loading' ?
                this.workController.phase.handle ? 'Loading saved Work…' : 'Connecting to Work…' :
            this.workController?.attachState === 'unavailable' ?
                    this.workController.message || 'Work is unavailable.' : '';
        if (this.panel.mode === 'work' && (this.workspaceAttachFailed || this.workAttachmentError || this.panel.workspace &&
            (this.backendOffline || this.workController?.attachState === 'unavailable'))) {
            this.status.append(' ', this.button('Retry connection', () => void this.retryWorkConnection(),
                !!this.workReconnect || this.probingBackend));
            if (this.panel.workspace) this.status.append(' ', this.button('Back to Select Work', () => { void this.selectWork(); }));
        }
        if (this.panel.mode === 'chat' && !inlineTurnError && state.error.includes('Interactive role')) this.status.append(' ',
            this.button('Open AI Center', () => { void this.aiCenter?.openRole('interactive'); }));
        if (this.panel.mode === 'chat' && !inlineTurnError && state.error.includes('Verify Local agent execution')) {
            const failed = [...(state.chat?.messages ?? [])].reverse().find(message =>
                message.role === 'assistant' && message.execution.status === 'failed');
            const model = failed?.role === 'assistant' ? failed.execution.selectedModel : state.turnModel;
            this.status.append(' ', this.button('Open tool verification', () => {
                if (model) void this.aiCenter?.openLocalAgentVerification(this.id, model.connectionId, model.modelId);
                else void this.aiCenter?.openFromChat(this.id);
            }));
        }
        const preserveWork = this.panel.mode === 'work' &&
            (this.panel.work?.kind === 'run' &&
                this.panel.work.id === this.workController?.selectedRun?.id &&
                this.workController.selectionState === 'attached' ||
                !this.panel.work && !!this.workStartingPrompt) &&
            !!this.content.querySelector('.dope-work-transcript');
        this.composerResizeObserver?.disconnect();
        this.composerResizeObserver = undefined;
        const oldWorkNodes = preserveWork ? Array.from(this.content.childNodes) : undefined;
        this.content.replaceChildren();
        this.stopElapsedTicker();
        if (this.panel.mode === 'work') {
            this.renderWork();
            if (oldWorkNodes) {
                const newWorkNodes = Array.from(this.content.childNodes);
                const oldShell = document.createElement('div'); oldShell.append(...oldWorkNodes);
                const newShell = document.createElement('div'); newShell.append(...newWorkNodes);
                if (reuseWorkTranscript(oldShell, newShell)) {
                    this.content.append(...oldWorkNodes);
                } else this.content.append(...newWorkNodes);
            }
            const current = this.content.querySelector<HTMLElement>('.dope-work-scroll');
            if (current) {
                current.scrollTop = restoreWorkScroll(this.workFollow, this.workScrollTop,
                    current.scrollHeight, current.clientHeight, this.workSelectionChanged);
                const latest = this.content.querySelector<HTMLElement>('.dope-work-latest');
                if (latest) latest.hidden = !this.workFollow.latestBelow;
            }
            this.workSelectionChanged = false;
            this.syncElapsedTicker();
            if (focused) this.content.querySelectorAll<HTMLElement>('[aria-label]').forEach(element => {
                if (element.getAttribute('aria-label') === focused) {
                    element.focus({ preventScroll: true });
                    if (element instanceof HTMLTextAreaElement && selection)
                        element.setSelectionRange(selection[0], selection[1]);
                }
            });
            if (focusedWorkKey) this.content.querySelectorAll<HTMLElement>('[data-work-key]').forEach(element => {
                if (element.dataset.workKey === focusedWorkKey) element.focus({ preventScroll: true });
            });
            return;
        }
        if (!state.snapshot) {
            if (state.error && state.workspace) this.content.append(this.button('Retry', () => void this.attach()));
            return;
        }
        if (state.mode === 'select-chat') {
            this.settingsOpen = false; this.settingsDraft = undefined; this.settingsChatId = undefined;
            this.titleEditingChatId = undefined;
            if (this.folderCreateOpen) {
                const form = document.createElement('form');
                form.className = 'dope-chat-new-folder-form';
                form.onsubmit = event => { event.preventDefault(); void this.createFolderInline(); };
                const input = document.createElement('input');
                input.className = 'dope-chat-new-folder-input';
                input.type = 'text'; input.placeholder = 'Folder name';
                input.setAttribute('aria-label', 'New folder name');
                input.value = this.folderCreateDraft;
                input.oninput = () => { this.folderCreateDraft = input.value; this.folderCreateError = ''; };
                input.onkeydown = event => {
                    if (event.key === 'Escape') { this.folderCreateOpen = false; this.render(); }
                };
                const add = document.createElement('button');
                add.type = 'submit'; add.className = 'dope-chat-new-folder-submit';
                add.setAttribute('aria-label', 'Create folder');
                add.title = 'Create folder';
                const addIcon = document.createElement('span'); addIcon.className = codicon('add');
                addIcon.setAttribute('aria-hidden', 'true'); add.append(addIcon);
                form.append(input, add);
                if (this.folderCreateError) {
                    const error = document.createElement('span'); error.className = 'dope-chat-new-folder-error';
                    error.setAttribute('role', 'alert'); error.textContent = this.folderCreateError;
                    form.append(error);
                }
                this.content.append(form);
            }
            const navigation = document.createElement('nav');
            navigation.className = 'dope-chat-selector-list';
            navigation.setAttribute('aria-label', 'Chats and folders');
            navigation.ondragover = event => {
                if (!this.chatListDrag) return;
                event.preventDefault();
                this.clearChatListDrop();
                if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
            };
            navigation.ondrop = event => this.dropChatList(event, '');
            navigation.append(this.renderTree(chatTree(state.snapshot)));
            const rootDrop = document.createElement('div');
            rootDrop.className = 'dope-chat-root-drop';
            rootDrop.textContent = 'Drop here for top level';
            rootDrop.ondragover = event => {
                if (!this.chatListDrag) return;
                event.preventDefault(); event.stopPropagation();
                rootDrop.classList.add('dope-chat-drop-inside');
                if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
            };
            rootDrop.ondragleave = () => rootDrop.classList.remove('dope-chat-drop-inside');
            rootDrop.ondrop = event => this.dropChatList(event, '');
            navigation.append(rootDrop);
            this.content.append(navigation);
            if (this.skillsOpen) this.content.append(this.renderSkillsDrawer());
            return;
        }
        this.folderCreateOpen = false;
        this.skillsOpen = false;
        const chat = state.chat;
        if (!chat) { state.select(undefined); return; }
        if (this.settingsChatId !== chat.id) {
            this.settingsOpen = false; this.settingsDraft = undefined; this.settingsChatId = chat.id;
        }
        if (this.titleEditingChatId && this.titleEditingChatId !== chat.id) this.titleEditingChatId = undefined;
        const header = document.createElement('header');
        header.className = 'dope-chat-title-card';
        if (this.titleEditingChatId === chat.id) {
            const input = document.createElement('input');
            input.className = 'dope-chat-title-input';
            input.setAttribute('aria-label', 'Chat title');
            input.maxLength = 200;
            input.value = this.titleDraft;
            input.oninput = () => { this.titleDraft = input.value; };
            input.onkeydown = event => {
                if (event.key === 'Enter') { event.preventDefault(); this.toggleTitleEditing(chat.id, chat.title); }
                else if (event.key === 'Escape') { this.titleEditingChatId = undefined; this.render(); }
            };
            header.append(input);
        } else {
            const heading = document.createElement('h2');
            heading.textContent = chat.title;
            header.append(heading);
        }
        const editTitle = this.button('', () => this.toggleTitleEditing(chat.id, chat.title), state.pending);
        editTitle.className = 'dope-chat-title-edit';
        editTitle.setAttribute('aria-label', this.titleEditingChatId === chat.id ? 'Save chat title' : 'Edit chat title');
        editTitle.title = this.titleEditingChatId === chat.id ? 'Save chat title' : 'Edit chat title';
        const editIcon = document.createElement('span');
        editIcon.className = codicon('edit'); editIcon.setAttribute('aria-hidden', 'true');
        editTitle.append(editIcon);
        header.append(editTitle);
        const activePlanning = state.activePlanning;
        if (activePlanning) {
            const pinned = state.planningMode === 'pin';
            const selectionMode = this.button('', () => pinned ? state.followPlanning() : state.pinPlanning(),
                !pinned && (!state.workspace || !this.planningSelection?.current(state.workspace)));
            selectionMode.className = 'dope-chat-title-edit';
            selectionMode.setAttribute('aria-label', pinned ? 'Follow planning selection' : 'Pin planning selection');
            selectionMode.title = pinned ? 'Follow planning selection' : 'Pin planning selection';
            const pinIcon = document.createElement('span');
            pinIcon.className = codicon(pinned ? 'pinned' : 'pin'); pinIcon.setAttribute('aria-hidden', 'true');
            selectionMode.append(pinIcon); header.append(selectionMode);
            if (activePlanning.kind === 'roadmap-checkpoint' && !state.running) {
                const bridge = this.button('', () => {
                    const entered = window.prompt('Affected Architecture branch IDs, comma separated');
                    if (entered === null) return;
                    const branchIds = entered.split(',').map(id => id.trim()).filter(Boolean);
                    if (!branchIds.length) { this.status.textContent = 'Select an affected Architecture branch'; return; }
                    void state.runTurn(state.turnModel, undefined, undefined, branchIds);
                }, state.pending || !state.draft.trim() || !this.selectedModel());
                bridge.className = 'dope-chat-title-edit';
                bridge.setAttribute('aria-label', 'Suggest Bridge change'); bridge.title = 'Suggest Bridge change';
                const bridgeIcon = document.createElement('span');
                bridgeIcon.className = codicon('git-merge'); bridgeIcon.setAttribute('aria-hidden', 'true');
                bridge.append(bridgeIcon); header.append(bridge);
            }
        }
        const shell = document.createElement('section'); shell.className = 'dope-chat-shell';
        const region = document.createElement('div'); region.className = 'dope-chat-transcript-region';
        if (this.settingsOpen) region.classList.add('dope-chat-settings-region');
        const scroll = document.createElement('div'); scroll.className = 'dope-chat-scroll';
        scroll.setAttribute('role', 'log'); scroll.setAttribute('aria-label', 'Chat conversation');
        scroll.onscroll = () => {
            if (!this.transcriptTouchActive && this.transcriptTouchSettleTimer) this.settleTranscriptTouch();
            if (performance.now() < this.scrollAnimationUntil) return;
            this.scrollFollow.scrolled(scroll.scrollTop, scroll.scrollHeight, scroll.clientHeight);
            latest.hidden = !this.scrollFollow.latestBelow;
        };
        scroll.ontouchstart = () => {
            if (this.transcriptTouchSettleTimer) clearTimeout(this.transcriptTouchSettleTimer);
            this.transcriptTouchSettleTimer = undefined;
            this.transcriptTouchChatId = state.chatId;
            this.transcriptTouchActive = true;
            this.transcriptTouchMoved = false;
            this.cancelScrollAnimation?.(); this.scrollAnimationUntil = 0;
        };
        scroll.ontouchmove = () => { this.transcriptTouchMoved = true; };
        scroll.ontouchend = scroll.ontouchcancel = event => {
            if (event.touches.length) return;
            this.transcriptTouchActive = false;
            if (this.transcriptTouchMoved) this.settleTranscriptTouch();
            else {
                this.transcriptTouchChatId = undefined;
                if (this.transcriptRenderPending) {
                    this.transcriptRenderPending = false;
                    this.render();
                }
            }
        };
        scroll.onwheel = event => { if (event.deltaY < 0) { this.cancelScrollAnimation?.(); this.scrollAnimationUntil = 0; } };
        scroll.onpointerdown = event => {
            if (event.pointerType === 'touch' || event.button !== 0 || !event.isPrimary ||
                !canDragChatTranscript(event.target as Element, this.spacePanPressed)) return;
            this.endTranscriptDrag();
            this.dragPointerId = event.pointerId; this.dragChatId = state.chatId;
            this.transcriptDrag.start(event.clientY, scroll.scrollTop, event.clientX);
            if (this.spacePanPressed) { scroll.classList.add('dope-chat-scroll-panning'); event.preventDefault(); }
            document.addEventListener('pointermove', this.moveTranscriptDrag);
            document.addEventListener('pointerup', this.endTranscriptPointer);
            document.addEventListener('pointercancel', this.endTranscriptPointer);
        };
        scroll.onpointermove = event => {
            if (event.pointerType === 'touch' && event.buttons) {
                this.cancelScrollAnimation?.(); this.scrollAnimationUntil = 0;
            }
        };
        const transcript = document.createElement('ol');
        transcript.className = 'dope-chat-transcript';
        const named = currentPromptDraft(chat);
        let namedCard: HTMLElement | undefined;
        let namedCardAnchorId: string | undefined;
        if (named) {
            const card = document.createElement('div'); card.className = 'dope-chat-prompt-draft-card';
            card.setAttribute('aria-label', 'Prompt Stack Draft');
            const title = document.createElement('strong'); title.className = 'dope-chat-prompt-draft-name';
            title.textContent = named.identity.slug; title.title = named.identity.slug;
            const status = document.createElement('span'); status.setAttribute('role', 'status');
            status.textContent = named.state === 'assessment' ? 'Assessment in progress' :
                named.state === 'review' ? `Assessment revision proposed · ${named.review?.count} work prompts` :
                named.state === 'plan' ? named.stageMessageId ?
                    named.assessmentRevision && named.assessmentRevision > 1 ?
                        'Assessment revised · Plan needs updating' : 'Assessment ready · Plan next' :
                    'Plan in progress' :
                named.state === 'write' ? named.stageMessageId ? 'Plan ready · Write next' : 'Writing in progress' :
                named.state === 'ready' ? 'Prompt proposal ready for review' : `Blocked · ${named.error}`;
            if (named.state === 'error') {
                card.classList.add('dope-chat-prompt-draft-card-error');
                card.setAttribute('role', 'alert');
                status.removeAttribute('role');
            }
            card.append(title, status);
            const assessmentSource = chat.messages.find(message => message.role === 'assistant' &&
                message.id === (named.state === 'review' ? named.review?.messageId :
                    named.assessmentMessageId ?? named.stageMessageId));
            if (assessmentSource?.role === 'assistant') {
                const count = /## Work prompts \((\d+)\)/u.exec(assessmentSource.content);
                const tasks = [...assessmentSource.content.matchAll(/^- step-\d+: ([^\n—]+) —/gmu)]
                    .map(match => match[1].trim());
                if (count && tasks.length === Number(count[1])) {
                    const details = document.createElement('details');
                    details.className = 'dope-chat-prompt-draft-outline';
                    const summary = document.createElement('summary');
                    summary.textContent = `${count[1]} work prompts · View task division`;
                    const list = document.createElement('ol');
                    for (const task of tasks) { const item = document.createElement('li'); item.textContent = task; list.append(item); }
                    details.append(summary, list); card.append(details);
                }
            }
            const reviewMessage = named.state === 'write' || named.state === 'ready' ||
                named.recoveryStage === 'plan' ?
                chat.messages.filter(message => message.role === 'assistant' &&
                    message.content.startsWith('# Unpublished prompt plan')).at(-1) :
                chat.messages.find(message => message.role === 'assistant' &&
                    message.id === (named.state === 'review' ? named.review?.messageId :
                        named.assessmentMessageId ?? named.stageMessageId));
            if (reviewMessage) {
                const review = this.button('Review saved stage', () => {
                    const row = [...this.content.querySelectorAll<HTMLElement>('.dope-chat-message')]
                        .find(item => item.dataset.messageId === reviewMessage.id);
                    row?.scrollIntoView({ block: 'nearest' }); row?.setAttribute('tabindex', '-1'); row?.focus();
                });
                review.title = 'Open the saved read-only Chat stage'; card.append(review);
            }
            if (named.stageMessageId && (named.state === 'plan' || named.state === 'write' || named.recoveryStage)) {
                const stage = named.recoveryStage ?? (named.state === 'plan' ? 'assessment' : 'plan');
                const action = this.button(named.recoveryStage ? 'Retry stage' :
                    stage === 'assessment' ? '/prompt-plan' : '/prompt-write', () => {
                    if (state.preparePromptDraft(stage))
                        queueMicrotask(() => this.content.querySelector<HTMLTextAreaElement>('.dope-chat-composer textarea')?.focus());
                });
                action.title = 'Place command and trusted draft context in the composer'; card.append(action);
            }
            const published = chat.messages.some(message => message.role === 'assistant' &&
                message.planningActivity?.kind === 'prompt-stack-proposal' &&
                message.planningActivity.status === 'applied');
            if (!published && named.state !== 'assessment' && named.state !== 'review') {
                const revise = this.button('Revise wireframe', () => {
                    if (state.prepareAssessmentRevision())
                        queueMicrotask(() => this.content.querySelector<HTMLTextAreaElement>(
                            '.dope-chat-composer textarea')?.focus());
                });
                revise.title = 'Place a protected revision request and Assessment chip in the composer';
                card.append(revise);
            }
            if (named.state === 'review' && named.review) {
                const review = named.review;
                const accept = this.button('Accept revision', () => {
                    void state.decideAssessmentRevision(review.messageId, review.digest, 'accept');
                });
                const reject = this.button('Reject revision', () => {
                    void state.decideAssessmentRevision(review.messageId, review.digest, 'reject');
                });
                card.append(accept, reject);
            }
            const ownerIndex = chat.messages.findIndex(message => message.id === named.identity.userMessageId);
            const stageIndex = chat.messages.reduce((latest, message, index) =>
                index >= ownerIndex && message.role === 'user' &&
                (message.id === named.identity.userMessageId ||
                    message.skill?.name === 'prompt-ass' || message.skill?.name === 'prompt-plan' ||
                    message.skill?.name === 'prompt-write') ? index : latest,
            ownerIndex);
            const nextUserIndex = chat.messages.findIndex((message, index) => index > stageIndex && message.role === 'user');
            const stageMessages = chat.messages.slice(stageIndex + 1, nextUserIndex < 0 ? undefined : nextUserIndex);
            namedCardAnchorId = stageMessages.filter(message => message.role === 'assistant').at(-1)?.id;
            namedCard = card;
        }
        const lastUserIndex = chat.messages.map(message => message.role).lastIndexOf('user');
        const activeAssistant = [...chat.messages.slice(lastUserIndex + 1)].reverse().find(message =>
            message.role === 'assistant' && ['pending', 'streaming', 'paused-output-limit'].includes(message.execution.status));
        for (const message of chat.messages) {
            const placement = message.role === 'assistant' ? proposalCardPlacement(message, chat.messages) : undefined;
            const revisedSource = placement?.source;
            const relocated = placement?.relocated;
            const item = document.createElement('li');
            item.className = `dope-chat-message dope-chat-message-${message.role}`;
            item.dataset.messageId = message.id;
            item.setAttribute('aria-label', message.role === 'user' ? 'You' : 'Assistant');
            if (message.role === 'user') item.dataset.color = chat.color;
            const content = document.createElement('div');
            content.className = 'dope-chat-message-content';
            const body = message.role === 'assistant' ? documentationReviewDisplayText(message) : message.content;
            if (message.role === 'assistant' && message.execution.status === 'pending' && !body) {
                if (!(state.running && message.id === activeAssistant?.id)) content.textContent = 'Working...';
            } else if (message.role === 'assistant') {
                const activity = planningActivityPresentation(message);
                const outcome = message.execution.status === 'failed' ? undefined : planningOutcome(message);
                const proposalFinal = message.execution.status === 'complete' &&
                    (message.planningActivity?.kind === 'documentation-proposal' ||
                        message.planningActivity?.kind === 'prompt-stack-proposal' || !!revisedSource);
                if (proposalFinal) {
                    const response = document.createElement('div');
                    response.className = 'dope-chat-proposal-final-message';
                    response.style.whiteSpace = 'pre-wrap';
                    response.textContent = body;
                    content.append(response);
                }
                if (outcome && !proposalFinal && !isInlineRoadmapProposal(message)) {
                    if (message.planningActivity?.kind === 'no-action' &&
                        message.planningActivity.status === 'no-action') {
                        content.append(renderUntrustedMessageMarkdown(this.markdown, outcome.summary));
                    } else {
                        const explanation = document.createElement('div');
                        explanation.className = 'dope-chat-planning-outcome';
                        const summary = document.createElement('p'); summary.textContent = outcome.summary;
                        explanation.append(summary);
                        if (outcome.questions.length) {
                            const questions = document.createElement('p');
                            questions.textContent = outcome.questions.join(' ');
                            explanation.append(questions);
                        }
                        content.append(explanation);
                    }
                }
                if (activity && !proposalFinal && !isInlineRoadmapProposal(message)) {
                    const planAnswer = implementationPlanAnswer(message);
                    if (planAnswer) content.append(renderUntrustedMessageMarkdown(this.markdown, planAnswer));
                    const details = document.createElement('details');
                    details.className = 'dope-chat-planning-activity';
                    details.open = this.openPlanningActivities.has(message.id);
                    details.addEventListener('toggle', () => {
                        if (details.open) this.openPlanningActivities.add(message.id);
                        else this.openPlanningActivities.delete(message.id);
                    });
                    const summary = document.createElement('summary');
                    summary.setAttribute('aria-label', `${activity.label}: ${activity.status}. Original JSON`);
                    const label = document.createElement('span'); label.className = 'dope-chat-activity-label';
                    label.textContent = activity.label;
                    const status = document.createElement('span'); status.className = 'dope-chat-activity-status';
                    status.textContent = activity.status;
                    summary.append(label, status);
                    const raw = document.createElement('pre'); raw.className = 'dope-chat-activity-raw';
                    raw.textContent = body;
                    const copy = this.button('Copy JSON', () => {
                        void copyChatText(body)
                            .then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = 'Copy failed'; });
                    });
                    copy.setAttribute('aria-label', `Copy original JSON for ${activity.label}`);
                    copy.setAttribute('aria-live', 'polite');
                    this.bindDiagnosticCopy(copy, message);
                    details.append(summary, raw, copy);
                    content.append(details);
                    if (activity.alert) item.classList.add('dope-chat-message-alert');
                } else if (!proposalFinal && !isInlineRoadmapProposal(message) && (message.planningActivity?.status === 'failed' ||
                    message.planningActivity?.status === 'cancelled')) {
                    if (body) {
                        const raw = document.createElement('pre');
                        raw.className = 'dope-chat-planning-invalid-raw';
                        raw.textContent = body;
                        content.append(raw);
                    }
                } else if (message.execution.status === 'complete' && !proposalFinal && !isInlineRoadmapProposal(message) &&
                    !(message.planningActivity?.kind === 'no-action' && outcome))
                    content.append(renderUntrustedMessageMarkdown(this.markdown, body));
                else if (message.execution.status === 'cancelled' && !message.answerPartial) {
                    content.classList.add('dope-chat-final-answer');
                    const note = document.createElement('p'); note.textContent = 'No final response'; content.append(note);
                }
                if (['streaming', 'paused-output-limit', 'stopped-incomplete', 'interrupted', 'cancelled'].includes(message.execution.status) &&
                    message.answerPartial) {
                    if (message.execution.status !== 'streaming') {
                        const marker = document.createElement('strong');
                        marker.className = 'dope-chat-incomplete-marker';
                        marker.textContent = 'Incomplete';
                        content.append(marker);
                    }
                    if (message.answerPartial.text) {
                        const partial = renderUntrustedMessageMarkdown(this.markdown, message.answerPartial.text);
                        partial.className = 'dope-chat-partial-answer';
                        content.append(partial);
                    }
                }
            } else if (message.role === 'user' && message.skill) {
                const current = this.skills?.find(skill => skill.id === message.skill?.id);
                appendSkillText(content, body, { name: message.skill.name,
                    title: message.skill.title ?? current?.title,
                    description: message.skill.description ?? current?.description });
            } else content.textContent = body;
            if (message.role === 'assistant' &&
                state.running && message.id === activeAssistant?.id &&
                state.stream?.messageId === message.id && state.stream.executionId === message.execution.id &&
                state.stream.content) {
                const source = liveAnswerSource(message, state.stream.content);
                if (source) {
                    if (!message.answerPartial) content.replaceChildren();
                    const live = document.createElement('div'); live.className = 'dope-chat-live-answer';
                    live.append(this.renderLiveAnswer(source,
                        `${state.stream.chatId}:${state.stream.messageId}:${state.stream.executionId}:` +
                        `${message.answerPartial?.cursor ?? 0}`));
                    content.append(live);
                }
            }
            if (message.role === 'assistant' && message.execution.status === 'failed' && message.execution.failure) {
                const recovery = document.createElement('div');
                recovery.className = 'dope-chat-error-bubble';
                const description = document.createElement('span');
                description.textContent = inlineTurnError && message.id === latestMessage?.id ?
                    inlineTurnError : message.execution.failure;
                recovery.append(description);
                if (message.execution.failure.includes('Verify Local agent execution') ||
                    description.textContent.includes('Verify Local agent execution')) {
                    const target = message.execution.selectedModel;
                    recovery.append(this.button('Open tool verification', () => {
                        void this.aiCenter?.openLocalAgentVerification(this.id, target.connectionId, target.modelId);
                    }));
                }
                content.append(recovery);
            }
            if (message.role === 'assistant' && message.lockedRoadmapPlan) {
                const inspection = document.createElement('details');
                inspection.className = 'dope-chat-locked-roadmap-plan';
                const heading = document.createElement('summary');
                heading.textContent = 'Natural Roadmap plan · saved for inspection';
                const note = document.createElement('p');
                note.textContent = 'Planning text only. No Roadmap changes were applied from this snapshot.';
                const plan = document.createElement('pre');
                plan.textContent = message.lockedRoadmapPlan.text;
                inspection.append(heading, note, plan);
                content.append(inspection);
            }
            const time = document.createElement('time');
            time.dateTime = message.createdAt;
            time.textContent = new Date(message.createdAt).toLocaleString();
            if (message.role === 'user') item.append(content);
            if (message.role === 'assistant') {
                if (isInlineRoadmapProposal(message)) item.classList.add('dope-chat-message-roadmap-proposal');
                const diagnostic = chatActivityPresentation(message, state.stream);
                const active = state.running && message.id === activeAssistant?.id;
                if ((message.execution.status === 'complete' ||
                    active && state.stream?.messageId === message.id && !!state.stream.content) &&
                    !this.activityAutoCollapsed.has(message.id)) {
                    this.activityAutoCollapsed.add(message.id);
                    this.activityExpansion.set(message.id, false);
                }
                if (diagnostic || active || message.execution.status === 'complete')
                    this.appendReasoningActivity(item, message.id, diagnostic, active,
                        message.execution.startedAt, message.execution.finishedAt,
                        message.execution.status === 'complete' ? 'Finished' :
                        message.execution.status === 'paused-output-limit' ? 'Paused at generation limit' :
                        message.execution.status === 'stopped-incomplete' ? 'Incomplete' :
                        message.execution.status === 'cancelled' ? 'Canceled' :
                        ['failed', 'interrupted'].includes(message.execution.status) ? 'Error' : 'Working...',
                        active && state.stream?.messageId === message.id ? state.stream.answerStartedAt : undefined);
                if (message.execution.finishReason === 'length') {
                    const providerLimit = document.createElement('span');
                    providerLimit.className = 'dope-chat-stream-note';
                    const segment = message.answerPartial?.segments.at(-1);
                    const ceiling = segment?.outputCeilingTokens;
                    const output = segment?.tokenUsage?.tokenMeasurement === 'provider-reported' ?
                        segment.tokenUsage.outputTokens : undefined;
                    providerLimit.textContent = `Provider reported an output length limit${ceiling ?
                        ` at a ${ceiling.toLocaleString()} token segment ceiling` : ''}${output === undefined ? '' :
                        ` · ${output.toLocaleString()} provider-reported output tokens`}. The answer remains incomplete.`;
                    item.append(providerLimit);
                }
                if (!diagnostic && message.execution.tokenUsage?.reasoningTokens !== undefined) {
                    const usage = document.createElement('span');
                    usage.className = 'dope-chat-stream-note';
                    usage.textContent = `Reasoning tokens: ${message.execution.tokenUsage.reasoningTokens} · Reasoning stream unavailable`;
                    item.append(usage);
                }
                if (message.execution.status === 'failed' && message.execution.failure ||
                    message.execution.status === 'complete' && chatResponseCopyText(message) ||
                    active && state.stream?.content) content.classList.add('dope-chat-final-answer');
                item.append(content);
                if (namedCard && message.id === namedCardAnchorId) item.append(namedCard);
                const savedProposal = revisedSource ?
                    this.savedRoadmapProposalCard(revisedSource) : relocated ? undefined :
                        this.savedRoadmapProposalCard(message) ?? this.stagedProposalCard(message);
                if (message.execution.status === 'failed' &&
                    (savedProposal || namedCard && message.id === namedCardAnchorId)) {
                    content.querySelector('.dope-chat-error-bubble')?.remove();
                    if (!content.textContent?.trim() && !content.childElementCount) content.remove();
                }
                if (savedProposal) item.append(savedProposal);
                const action = savedProposal ? undefined : this.roadmapActionCard(message);
                if (action) item.append(action);
                if (state.pendingCommand && message.id === activeAssistant?.id) {
                    const command = this.commandApprovalCard();
                    if (command) item.append(command);
                }
            }
            if (message.role === 'user') {
                const meta = document.createElement('small'); meta.className = 'dope-chat-message-meta';
                meta.append(time);
                if (message.contextRefs.length) {
                    for (const [origin, label] of [['manual', 'Context'], ['automatic', 'Auto context']] as const) {
                        const sources = message.contextRefs.filter(ref => (ref.origin ?? 'manual') === origin);
                        if (!sources.length) continue;
                        const refs = document.createElement('details');
                        const summary = document.createElement('summary');
                        summary.textContent = ` · ${label} (${sources.length})`;
                        refs.append(summary);
                        const list = document.createElement('ul');
                        for (const ref of sources) {
                            const entry = document.createElement('li');
                            entry.textContent = `${ref.kind}: ${ref.label}${origin === 'manual' ? ` (${ref.id})` : ''}` +
                                `${ref.includedBytes === 0 ? ' (omitted by budget)' : ''}`;
                            list.append(entry);
                        }
                        refs.append(list); meta.append(refs);
                    }
                }
                item.append(meta);
            } else if (['complete', 'stopped-incomplete', 'failed', 'cancelled', 'interrupted'].includes(message.execution.status)) {
                const execution = message.execution;
                if (['failed', 'cancelled', 'interrupted'].includes(execution.status))
                    item.classList.add('dope-chat-message-alert');
                const footer = document.createElement('div'); footer.className = 'dope-chat-response-footer';
                const actions = document.createElement('div'); actions.className = 'dope-chat-response-actions';
                const copyText = chatResponseCopyText(message);
                const copy = this.button('', () => {
                    if (!copyText) { this.flashCopyFeedback(copy, 'No final response to copy.'); return; }
                    void copyChatText(copyText)
                        .then(() => { icon.className = codicon('check');
                            this.flashCopyFeedback(copy, 'Copied.');
                            setTimeout(() => { icon.className = codicon('copy'); }, 2000); },
                            () => this.flashCopyFeedback(copy, 'Copy failed.'));
                });
                copy.className = 'dope-chat-copy-response';
                copy.setAttribute('aria-label', 'Copy Response'); copy.setAttribute('aria-live', 'polite');
                copy.title = 'Copy Response';
                this.bindDiagnosticCopy(copy, message);
                const icon = document.createElement('span'); icon.className = codicon('copy');
                icon.setAttribute('aria-hidden', 'true'); copy.append(icon);
                const info = document.createElement('div'); info.className = 'dope-chat-response-info';
                info.id = `dope-chat-response-info-${message.id}`;
                info.hidden = !this.openResponseInfo.has(message.id);
                const detail = (label: string, value: string) => {
                    const row = document.createElement('div');
                    row.textContent = `${label}: ${value}`;
                    info.append(row);
                };
                detail('Status', `${execution.status}${execution.failure ? ` · ${execution.failure}` : ''}`);
                if (message.planningActivity?.kind === 'roadmap-gate-proposal') {
                    const raw = document.createElement('details');
                    const label = document.createElement('summary'); label.textContent = 'Original proposal JSON';
                    const payload = document.createElement('pre'); payload.textContent = message.content;
                    const copyJson = this.button('Copy JSON', () => void copyChatText(message.content)
                        .then(() => { copyJson.textContent = 'Copied'; }, () => { copyJson.textContent = 'Copy failed'; }));
                    raw.append(label, payload, copyJson); info.append(raw);
                }
                detail('Selected', `${execution.selectedModel.connectionId}/${execution.selectedModel.modelId}`);
                if (execution.actualModel) detail('Actual',
                    `${execution.actualModel.providerId}/${execution.actualModel.modelLabel}`);
                if (execution.routingProvenance) {
                    const route = execution.routingProvenance;
                    detail('Routing', `${route.requestedRole ?? 'Exact'} · ${route.source}`);
                    detail('Constraints', `${route.effectiveHard.locality}, ` +
                        `${route.effectiveHard.requiredCapabilities.join(', ') || 'none'}, ` +
                        `context ≥${route.effectiveHard.minimumKnownContextTokens ?? 0}, ` +
                        `hosted egress ${route.effectiveHard.hostedProjectData}`);
                    detail('Preferred', route.preferredTarget ?
                        `${route.preferredTarget.connectionId}/${route.preferredTarget.modelId}` : 'none');
                    detail('Route actual', `${route.executionLabels.connection}/${route.executionLabels.model}`);
                    detail('Attempts', route.attempts.map(attempt =>
                        `${attempt.target.connectionId}/${attempt.target.modelId} ${attempt.outcome}`).join(' → ') || 'none');
                } else if (execution.resolutionSource) {
                    detail('Resolution', execution.resolutionSource);
                }
                const infoButton = this.button('', () => {
                    const open = !this.openResponseInfo.has(message.id);
                    if (open) this.openResponseInfo.add(message.id);
                    else this.openResponseInfo.delete(message.id);
                    info.hidden = !open;
                    infoButton.setAttribute('aria-expanded', String(open));
                    infoButton.setAttribute('aria-label', open ? 'Hide response info' : 'Show response info');
                    infoButton.title = open ? 'Hide response info' : 'Show response info';
                });
                infoButton.className = 'dope-chat-response-info-button';
                infoButton.setAttribute('aria-label', info.hidden ? 'Show response info' : 'Hide response info');
                infoButton.setAttribute('aria-expanded', String(!info.hidden));
                infoButton.setAttribute('aria-controls', info.id);
                infoButton.title = info.hidden ? 'Show response info' : 'Hide response info';
                const infoIcon = document.createElement('span'); infoIcon.className = codicon('info');
                infoIcon.setAttribute('aria-hidden', 'true'); infoButton.append(infoIcon);
                actions.append(copy, infoButton);
                if (['failed', 'cancelled'].includes(message.execution.status)) {
                    const retry = this.button('Retry', () => {
                        if (this.selectedModel()) void state.runTurn(state.turnModel, message.id,
                            () => window.confirm('Send this Chat message, history and selected project context to the hosted model?'));
                    }, state.running || state.pending || !this.selectedModel());
                    retry.className = 'dope-chat-response-retry';
                    actions.append(retry);
                }
                footer.append(actions, time);
                item.append(info, footer);
            }
            transcript.append(item);
        }
        if (state.transientUser?.chatId === chat.id) {
            const item = document.createElement('li');
            item.className = 'dope-chat-message dope-chat-message-user';
            item.dataset.color = chat.color;
            item.setAttribute('aria-label', 'You');
            const content = document.createElement('div');
            content.className = 'dope-chat-message-content';
            const command = /^\/([a-z0-9-]+)(?=\s|$)/.exec(state.transientUser.content)?.[1];
            const skill = this.skills?.find(entry => entry.name === command && entry.enabled);
            if (skill) appendSkillText(content, state.transientUser.content, skill);
            else content.textContent = state.transientUser.content;
            item.append(content); transcript.append(item);
        }
        if (state.running && !activeAssistant) {
            const item = document.createElement('li'); item.className = 'dope-chat-message dope-chat-message-assistant';
            item.setAttribute('aria-label', 'Assistant working');
            const content = document.createElement('div'); content.className = 'dope-chat-message-content';
            if (!state.runStartedAt) content.textContent = 'Working...';
            transcript.append(item);
            const diagnostic = chatStreamingActivityPresentation(state.stream?.chatId === chat.id ?
                state.stream.events : [], !!state.stream?.content);
            if (state.stream?.content && !this.activityAutoCollapsed.has(state.stream.messageId)) {
                this.activityAutoCollapsed.add(state.stream.messageId);
                this.activityExpansion.set(state.stream.messageId, false);
            }
            if (state.runStartedAt) this.appendReasoningActivity(item, state.stream?.messageId, diagnostic,
                true, state.runStartedAt, undefined, 'Working...', state.stream?.answerStartedAt);
            item.append(content);
            if (state.stream?.chatId === chat.id && state.stream.content) {
                    content.replaceChildren();
                    content.classList.add('dope-chat-final-answer');
                    const live = document.createElement('div'); live.className = 'dope-chat-live-answer';
                    live.append(this.renderLiveAnswer(state.stream.content,
                        `${state.stream.chatId}:${state.stream.messageId}:${state.stream.executionId}:0`));
                    content.append(live);
            }
            if (state.pendingCommand && !activeAssistant) {
                const command = this.commandApprovalCard();
                if (command) item.append(command);
            }
        }
        scroll.append(transcript);
        const latest = this.button('', () => this.scrollToLatest());
        latest.setAttribute('aria-label', 'Scroll to latest'); latest.title = 'Scroll to latest';
        const down = document.createElement('span'); down.className = codicon('chevron-down');
        down.setAttribute('aria-hidden', 'true'); latest.append(down);
        latest.className = 'dope-chat-latest'; latest.hidden = !this.scrollFollow.latestBelow;
        region.append(scroll, latest);
        if (!this.settingsOpen) shell.append(header);
        shell.append(region);
        const outputLimit = state.outputLimitDecisionTarget;
        if (outputLimit) {
            const notice = document.createElement('div');
            notice.className = 'dope-chat-output-limit-notice';
            notice.setAttribute('role', 'status');
            notice.setAttribute('aria-label', 'Generation limit reached');
            const prompt = document.createElement('span');
            prompt.textContent = 'Generation limit reached. Stop generating?';
            const actions = document.createElement('div');
            actions.className = 'dope-chat-output-limit-actions';
            const stop = this.button('Stop', () => { void state.decideOutputLimit('stop'); },
                state.outputLimitDecisionPending);
            stop.setAttribute('aria-label', 'Stop generating');
            const resume = this.button('Continue generating', () => { void state.decideOutputLimit('continue'); },
                state.outputLimitDecisionPending);
            resume.setAttribute('aria-label', 'Continue generating');
            notice.onkeydown = event => {
                if (event.key === 'Escape') {
                    event.preventDefault(); event.stopPropagation();
                    shell.querySelector<HTMLTextAreaElement>('.dope-chat-composer textarea')?.focus();
                }
            };
            actions.append(stop, resume);
            notice.append(prompt, actions);
            shell.append(notice);
        }
        const composer = document.createElement('div'); composer.className = 'dope-chat-composer';
        const input = document.createElement('textarea'); input.rows = 1; input.placeholder = 'Message';
        input.setAttribute('aria-label', 'Message'); input.value = state.draft;
        const inputWrap = document.createElement('div'); inputWrap.className = 'dope-chat-input-wrap';
        const mirror = document.createElement('div'); mirror.className = 'dope-chat-input-mirror';
        mirror.setAttribute('aria-hidden', 'true');
        const skillTooltip = document.createElement('span');
        skillTooltip.className = 'dope-chat-skill-tooltip'; skillTooltip.hidden = true;
        inputWrap.append(mirror, input, skillTooltip);
        const updateSkillHighlight = () => {
            const command = /^\/([a-z0-9-]+)(?=\s|$)/.exec(input.value)?.[1];
            const skill = this.skills?.find(entry => entry.name === command && entry.enabled);
            inputWrap.classList.toggle('dope-chat-input-has-skill', !!skill);
            mirror.replaceChildren(); mirror.hidden = !skill; skillTooltip.hidden = true;
            if (skill) {
                appendSkillText(mirror, input.value, skill);
                skillTooltip.textContent = `${skill.title} — ${skill.description}`;
                mirror.scrollTop = input.scrollTop; mirror.scrollLeft = input.scrollLeft;
            }
        };
        input.onscroll = () => { mirror.scrollTop = input.scrollTop; mirror.scrollLeft = input.scrollLeft; };
        input.onmousemove = event => {
            if (!skillPopup.hidden) { skillTooltip.hidden = true; return; }
            const token = mirror.querySelector<HTMLElement>('.dope-chat-skill-token');
            const bounds = token?.getBoundingClientRect();
            skillTooltip.hidden = !bounds || event.clientX < bounds.left || event.clientX > bounds.right ||
                event.clientY < bounds.top || event.clientY > bounds.bottom;
        };
        input.onmouseleave = () => { skillTooltip.hidden = true; };
        if (!this.skills && !this.skillsLoading) void this.loadSkills();
        const skillPopup = document.createElement('div'); skillPopup.className = 'dope-chat-skill-popup';
        skillPopup.setAttribute('role', 'dialog'); skillPopup.setAttribute('aria-label', 'Skills');
        let skillChoices: ChatSkill[] = [];
        let skillIndex = 0;
        const updateSkillPopup = () => {
            const caret = input.selectionStart;
            const match = /^\/([a-z0-9-]*)/i.exec(input.value);
            if (!match || caret > match[0].length ||
                input.value[match[0].length] !== undefined) { skillPopup.hidden = true; return; }
            const query = match[1].toLowerCase();
            const candidates = (this.skills ?? []).filter(skill => skill.enabled);
            const detected = candidates.find(skill => skill.name === query);
            skillChoices = candidates.filter(skill => skill.name.startsWith(query)).concat(
                candidates.filter(skill => !skill.name.startsWith(query) && skill.name.includes(query))).slice(0, 8);
            skillIndex = detected ? skillChoices.findIndex(skill => skill.id === detected.id) :
                Math.max(0, Math.min(skillIndex, skillChoices.length - 1));
            skillPopup.replaceChildren(); skillPopup.hidden = false;
            skillChoices.forEach((skill, index) => {
                const option = document.createElement('button'); option.type = 'button';
                option.className = 'dope-chat-skill-option'; option.setAttribute('role', 'option');
                option.setAttribute('aria-selected', String(index === skillIndex));
                const name = document.createElement('strong'); name.textContent = `/${skill.name}`;
                const title = document.createElement('span'); title.textContent = skill.title;
                title.className = 'dope-chat-skill-option-title';
                const summary = document.createElement('span'); summary.textContent = skill.description;
                summary.className = 'dope-chat-skill-option-summary';
                option.append(name, title, summary);
                option.onmousedown = event => event.preventDefault();
                option.onclick = () => selectSkill(skill);
                skillPopup.append(option);
            });
            const add = document.createElement('button'); add.type = 'button';
            add.className = 'dope-chat-skill-add'; add.textContent = '+ Add Skill';
            add.onclick = () => { this.skillFormOpen = true; this.openSkills(); };
            skillPopup.append(add);
        };
        const selectSkill = (skill: ChatSkill) => {
            const token = /^\/[a-z0-9-]*/i.exec(input.value)?.[0] ?? '/';
            input.value = `/${skill.name}${input.value.slice(token.length) || ' '}`;
            state.setDraft(input.value); skillPopup.hidden = true;
            input.focus(); input.setSelectionRange(skill.name.length + 2, skill.name.length + 2);
            resizeChatInput(input);
            updateSkillHighlight();
        };
        const toolbar = document.createElement('div'); toolbar.className = 'dope-chat-composer-toolbar';
        const menu = document.createElement('div'); menu.className = 'dope-chat-composer-menu'; menu.popover = 'auto';
        menu.id = `${this.id}-composer-actions`;
        menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'Attach context');
        const more = this.button('', () => {
            if (menu.matches(':popover-open')) { menu.hidePopover(); return; }
            buildMenu();
            const bounds = more.getBoundingClientRect();
            menu.style.left = `${Math.max(8, Math.min(bounds.left, window.innerWidth - 208))}px`;
            menu.style.bottom = `${Math.max(8, window.innerHeight - bounds.top + 6)}px`;
            menu.showPopover();
            menu.querySelector<HTMLElement>('button, input')?.focus();
        });
        more.className = 'dope-chat-composer-more';
        more.title = 'Attach context'; more.setAttribute('aria-label', 'Attach context');
        const addIcon = document.createElement('span'); addIcon.className = codicon('add');
        addIcon.setAttribute('aria-hidden', 'true'); more.append(addIcon);
        more.setAttribute('aria-haspopup', 'dialog'); more.setAttribute('aria-controls', menu.id);
        more.setAttribute('aria-expanded', 'false');
        menu.addEventListener('toggle', () => more.setAttribute('aria-expanded', String(menu.matches(':popover-open'))));
        menu.onkeydown = event => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            const choices = [...menu.querySelectorAll<HTMLElement>('button, input')];
            const index = choices.indexOf(document.activeElement as HTMLElement);
            choices[(index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length]?.focus();
            event.preventDefault();
        };
        const buildMenu = () => {
            menu.replaceChildren();
            const heading = document.createElement('div');
            heading.className = 'dope-chat-attach-heading';
            heading.textContent = 'Add Context:';
            menu.append(heading);
            const action = (label: string, icon: string, run: () => void) => {
                const button = this.button('', () => { menu.hidePopover(); run(); });
                const glyph = document.createElement('span'); glyph.className = codicon(icon); glyph.setAttribute('aria-hidden', 'true');
                button.append(glyph, document.createTextNode(label)); menu.append(button);
            };
            const workspace = state.workspace, chatId = state.chatId;
            if (!workspace || !chatId) return;
            action('File', 'file', () => void this.pickProjectFile(workspace, chatId));
            if (this.roadmapPicker?.available(workspace)) action('Roadmap Element', 'milestone', () => {
                void this.roadmapPicker!.begin(workspace).then(selections => {
                    if (!selections?.length) return;
                    if (this.controller.workspace !== workspace || this.controller.chatId !== chatId)
                        throw new Error('Chat or project changed; select Roadmap elements again');
                    this.controller.addRoadmapElements(selections);
                }).catch(error => { this.status.textContent = `Could not attach Roadmap elements: ${String(error)}`; });
            });
            const code = this.selectedCode();
            if (code) action('Selected code', 'code', () => {
                try {
                    const current = this.selectedCode();
                    if (!current || current.id !== code.id || current.start !== code.start ||
                        current.end !== code.end || current.text !== code.text)
                        throw new Error('Editor selection changed; select the code again');
                    this.attachSelection(current, workspace, chatId);
                } catch (error) { this.status.textContent = String(error); }
            });
            const planning = this.planningSelection?.current(workspace);
            const included = state.activePlanning;
            if (planning && !(included?.kind === planning.kind && included.id === planning.id &&
                included.projectId === planning.projectId && included.ownerRevision === planning.ownerRevision))
                action('Current planning selection', 'target', () => {
                    void this.planningSelection!.resolve(workspace, planning, true).then(resolved => {
                        this.attachSelection(resolved, workspace, chatId);
                    }).catch(error => { this.status.textContent = `Could not attach planning selection: ${String(error)}`; });
                });
            if (chat.settings.context.savedChatSearch) action('Saved Chat excerpt', 'comment-discussion', () => {
                menu.replaceChildren(heading);
                const search = document.createElement('input'); search.type = 'search';
                search.placeholder = 'Search saved Chats'; search.setAttribute('aria-label', 'Search saved Chats');
                const results = document.createElement('div'); results.className = 'dope-chat-attach-results';
                const find = async () => {
                    results.textContent = 'Searching…';
                    try {
                        const hits = await state.searchSaved(search.value.trim());
                        if (state.workspace !== workspace || state.chatId !== chatId || !menu.matches(':popover-open')) return;
                        results.replaceChildren();
                        if (!hits.length) results.textContent = 'No matching saved messages';
                        for (const hit of hits) {
                            const choice = this.button(`${hit.title} · ${hit.excerpt}`, () => {
                                try { this.attachSelection({ kind: 'saved-chat', id: hit.chatId,
                                    messageId: hit.messageId }, workspace, chatId); menu.hidePopover(); }
                                catch (error) { this.status.textContent = String(error); }
                            });
                            results.append(choice);
                        }
                    } catch (error) { results.textContent = `Search failed: ${String(error)}`; }
                };
                search.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); void find(); } };
                const searchButton = this.button('Search', () => void find());
                menu.append(search, searchButton, results); menu.showPopover(); search.focus();
            });
            if (menu.childElementCount === 1) {
                const empty = document.createElement('div');
                empty.className = 'dope-chat-attach-empty';
                empty.textContent = 'No context available to attach';
                menu.append(empty);
            }
        };
        const modelPicker = document.createElement('label'); modelPicker.className = 'dope-chat-model-picker';
        const modelIcon = document.createElement('span'); modelIcon.className = codicon('sparkle');
        modelIcon.setAttribute('aria-hidden', 'true');
        const modelSelector = document.createElement('select'); modelSelector.setAttribute('aria-label', 'Model for next turn');
        modelPicker.append(modelIcon, modelSelector);
        if (chat.settings.modelPolicy.type === 'follow-interactive') modelSelector.append(new Option('Follow Interactive', ''));
        for (const connection of this.models.connections) {
            if (!connection.ready && !connection.models.length) {
                const option = new Option(`${connection.label} · Connection unavailable`, '');
                option.disabled = true; option.className = 'dope-chat-model-error';
                modelSelector.append(option);
            }
            for (const model of connection.models) {
                const option = new Option(`${connection.label} · ${model.label}`,
                    JSON.stringify({ connectionId: connection.id, modelId: model.id }));
                if (!connection.ready || !model.usable) {
                    option.disabled = true; option.className = 'dope-chat-model-error';
                    option.title = connection.ready ? 'Model unavailable' : 'Connection unavailable';
                }
                modelSelector.append(option);
            }
        }
        const selected = this.selectedModel();
        if (selected) modelSelector.value = JSON.stringify(selected);
        else if (chat.settings.modelPolicy.type === 'follow-interactive' && !state.turnModel) modelSelector.value = '';
        else {
            const option = new Option('No Model', '', true, true);
            option.className = 'dope-chat-model-error';
            modelSelector.append(option);
            modelPicker.dataset.unavailable = 'true';
        }
        const selectedIndex = modelSelector.selectedIndex;
        const manageModels = '__manage_models__';
        modelSelector.append(new Option('Manage Models', manageModels));
        modelSelector.onchange = () => {
            if (modelSelector.value === manageModels) {
                modelSelector.selectedIndex = selectedIndex;
                void this.aiCenter?.openFromChat(this.id);
                return;
            }
            state.turnModel = modelSelector.value ? JSON.parse(modelSelector.value) as ChatModelSelection : undefined;
            this.render();
        };
        const commandLabel = document.createElement('label');
        commandLabel.className = 'dope-chat-command-mode';
        commandLabel.dataset.mode = state.commandMode;
        const terminalIcon = document.createElement('span');
        terminalIcon.className = codicon('terminal');
        terminalIcon.setAttribute('aria-hidden', 'true');
        const commandMode = document.createElement('select');
        commandMode.setAttribute('aria-label', 'Commands');
        commandMode.append(new Option('Ask', 'ask'), new Option('Allow', 'allow'));
        commandMode.value = state.commandMode;
        commandMode.onchange = () => void state.setCommandMode(commandMode.value as 'ask' | 'allow');
        commandLabel.append(terminalIcon, commandMode);
        let submitButton: HTMLButtonElement;
        if (state.running) {
            submitButton = this.composerActionButton(() => void state.cancel(), 'stop', 'Cancel');
        } else {
            const canSend = Boolean(selected || chat.settings.modelPolicy.type === 'follow-interactive' && !state.turnModel);
            const confirmHosted = () => window.confirm('Send this Chat message, history and selected project context to the hosted model chosen by Interactive?');
            const submit = () => {
                if (this.voiceMode || !canSend || state.pending || !hasSendableChatDraft(state.draft)) return;
                const previousTop = scroll.scrollTop;
                void state.runTurn(state.turnModel, undefined, confirmHosted);
                const current = this.content.querySelector<HTMLElement>('.dope-chat-scroll');
                if (current) current.scrollTop = previousTop;
                this.scrollToLatest();
            };
            submitButton = this.composerActionButton(submit, 'send', 'Send',
                this.voiceMode || !canSend || state.pending || !hasSendableChatDraft(state.draft));
            input.onkeydown = event => {
                if (!event.isComposing && !skillPopup.hidden) {
                    if (event.key === 'Escape') { skillPopup.hidden = true; event.preventDefault(); return; }
                    if (skillChoices.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                        skillIndex = (skillIndex + (event.key === 'ArrowDown' ? 1 : -1) + skillChoices.length) % skillChoices.length;
                        updateSkillPopup(); event.preventDefault(); return;
                    }
                    if ((event.key === 'Enter' || event.key === 'Tab') && skillChoices[skillIndex]) {
                        selectSkill(skillChoices[skillIndex]); event.preventDefault(); return;
                    }
                }
                if (!shouldSendChatInput(event)) return;
                event.preventDefault();
                submit();
            };
        }
        input.oninput = () => {
            state.setDraft(input.value);
            if (input.value !== state.draft) input.value = state.draft;
            if (!state.running) submitButton.disabled =
                this.voiceMode || !(selected || chat.settings.modelPolicy.type === 'follow-interactive' && !state.turnModel) ||
                state.pending || !hasSendableChatDraft(state.draft);
            resizeChatInput(input);
            updateSkillPopup();
            updateSkillHighlight();
        };
        let voiceNotice: HTMLElement | undefined;
        let voiceContent: HTMLElement | undefined;
        if (this.voiceRecording) {
            const capture = this.voiceRecording;
            composer.classList.toggle('dope-chat-voice-composer', this.voiceMode);
            const tabs = document.createElement('div'); tabs.className = 'dope-chat-mode-tabs';
            tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Chat input mode');
            for (const [voice, icon, label] of [[false, 'symbol-text', 'Text'], [true, 'mic', 'Voice']] as const) {
                const tab = this.button('', () => {
                    if (this.voiceMode === voice) return;
                    this.voiceMode = voice;
                    this.voiceReleaseOwner = undefined;
                    if (!voice) {
                        this.voiceHold?.cancel();
                        this.voicePlayback?.stop(true);
                        if (state.workspace && state.chatId) void state.cancelVoiceTurn({ workspace: state.workspace, chatId: state.chatId });
                    }
                    capture.cancel();
                    this.render();
                    this.content.querySelector<HTMLButtonElement>(`.dope-chat-mode-tab[data-mode="${label.toLowerCase()}"]`)?.focus();
                });
                tab.className = 'dope-chat-mode-tab'; tab.dataset.mode = label.toLowerCase();
                tab.title = `${label} input`; tab.setAttribute('aria-label', `${label} input`);
                tab.setAttribute('aria-pressed', String(this.voiceMode === voice));
                const glyph = document.createElement('span'); glyph.className = codicon(icon);
                glyph.setAttribute('aria-hidden', 'true'); tab.append(glyph); tabs.append(tab);
            }
            composer.append(tabs);
            inputWrap.hidden = this.voiceMode;
            if (this.voiceMode) {
                voiceContent = document.createElement('div'); voiceContent.className = 'dope-chat-voice-content';
                const level = document.createElement('div'); level.className = 'dope-voice-level';
                level.setAttribute('role', 'meter'); level.setAttribute('aria-label', 'Microphone input level');
                level.setAttribute('aria-valuemin', '0'); level.setAttribute('aria-valuemax', '100');
                level.setAttribute('aria-valuenow', String(Math.round(capture.level * 100)));
                for (let i = 0; i < 25; i++) {
                    const bar = document.createElement('span'); bar.className = 'dope-voice-level-bar';
                    bar.setAttribute('aria-hidden', 'true'); level.append(bar);
                }
                const mic = this.button('', () => {});
                mic.className = 'dope-voice-record-button';
                const micIcon = document.createElement('span'); micIcon.className = codicon(capture.state === 'recording' ? 'mic-filled' : 'mic');
                micIcon.setAttribute('aria-hidden', 'true'); mic.append(micIcon);
                mic.title = `Hold microphone or ${this.voiceHold?.hotkey} to talk; release to send; press again to interrupt`;
                mic.setAttribute('aria-label', mic.title);
                mic.onpointerdown = event => {
                    mic.focus();
                    if (event.button !== 0 || !this.voiceHold?.pressPointer(event.pointerId)) return;
                    event.preventDefault();
                };
                mic.onkeydown = event => { if ((event.code === 'Space' || event.code === 'Enter') && !event.repeat) {
                    event.preventDefault(); this.voiceHold?.press(); } };
                mic.onkeyup = event => { if (event.code === 'Space' || event.code === 'Enter') {
                    event.preventDefault(); this.voiceHold?.release(); } };
                const prompt = document.createElement('strong'); prompt.textContent = capture.state === 'recording' ?
                    'Listening… release to send' : `Hold ${this.voiceHold?.hotkey} to speak`;
                const detail = document.createElement('span'); detail.className = 'dope-chat-voice-hint';
                detail.textContent = 'Release to send · Press again to interrupt';
                const hotkey = this.button('Set hotkey', () => {
                    const captureKey = new AbortController();
                    const pressed = new Set<string>();
                    this.voiceHotkeyCapture = captureKey;
                    this.voiceHold?.setEnabled(false);
                    hotkey.textContent = 'Press keys…';
                    hotkey.title = 'Press and release keys to save · click away to cancel';
                    const finish = () => {
                        captureKey.abort(); this.voiceHotkeyCapture = undefined;
                        this.voiceHold?.setEnabled(this.voiceMode && this.panel.mode === 'chat' && state.mode === 'chat');
                        hotkey.textContent = 'Set hotkey'; hotkey.title = 'Set microphone hotkey';
                    };
                    window.addEventListener('keydown', event => {
                        event.preventDefault(); event.stopImmediatePropagation();
                        if (!updateVoiceKeys(pressed, event)) hotkey.textContent = 'Key unavailable here';
                    }, { capture: true, signal: captureKey.signal });
                    window.addEventListener('keyup', event => {
                        event.preventDefault(); event.stopImmediatePropagation();
                        const keys = [...pressed];
                        const released = updateVoiceKeys(pressed, event);
                        if (!released || !keys.includes(released)) return;
                        this.voiceHotkey = keys.join('+');
                        window.localStorage.setItem('dope.voiceHotkey', this.voiceHotkey);
                        this.voiceHold?.setKey(this.voiceHotkey);
                        finish(); this.render();
                        this.content.querySelector<HTMLButtonElement>('.dope-voice-hotkey')?.focus();
                    }, { capture: true, signal: captureKey.signal });
                    hotkey.addEventListener('blur', finish, { once: true, signal: captureKey.signal });
                });
                hotkey.className = 'dope-voice-hotkey'; hotkey.title = 'Set microphone hotkey';
                voiceContent.append(level, mic, prompt, detail, hotkey);
            }
            if (capture.state === 'requesting' || capture.state === 'recording' || capture.state === 'processing') {
                const cancel = this.button('', () => { this.voiceOwner = undefined; this.voiceReleaseOwner = undefined;
                    this.voiceHold?.cancel(); capture.cancel(); });
                cancel.className = 'dope-chat-composer-submit dope-voice-action';
                cancel.title = 'Cancel recording'; cancel.setAttribute('aria-label', cancel.title);
                const icon = document.createElement('span'); icon.className = codicon('close');
                icon.setAttribute('aria-hidden', 'true'); cancel.append(icon); voiceContent?.append(cancel);
            }
            if (this.voiceMode || capture.state !== 'idle') {
                voiceNotice = document.createElement('p'); voiceNotice.setAttribute('role', 'status');
                voiceNotice.setAttribute('aria-live', 'polite'); voiceNotice.className = 'dope-chat-voice-status';
                voiceNotice.textContent = voiceComposerStatus(this.voiceMode ? 'voice' : 'text',
                    capture.state, state.voiceTurnActive, this.voicePlaybackStatus, capture.error, this.voiceHold?.hotkey);
                if (this.voiceMode) {
                    voiceNotice.hidden = capture.state === 'idle' && !state.voiceTurnActive && !this.voicePlaybackStatus;
                    voiceContent?.append(voiceNotice);
                    voiceNotice = undefined;
                }
            }
        }
        toolbar.append(more, modelPicker, commandLabel, submitButton);
        composer.append(skillPopup, inputWrap);
        if (voiceContent) composer.append(voiceContent);
        composer.append(toolbar);
        if (voiceNotice) composer.append(voiceNotice);
        updateSkillPopup();
        updateSkillHighlight();
        const responseNotices = document.createElement('div');
        responseNotices.className = 'dope-chat-response-notices';
        responseNotices.setAttribute('aria-label', 'Chat notices and reviews');
        if (state.running && state.planningProgress?.stage === 'validating' && !state.roadmapStage) {
            const progress = document.createElement('p');
            progress.className = 'dope-chat-planning-progress';
            progress.setAttribute('role', 'status');
            progress.textContent = 'Validating local planning result…';
            responseNotices.append(progress);
        }
        if (state.context.length || state.documentationRevision || state.promptDraftChip) {
            const selectedContext = document.createElement('ul');
            selectedContext.className = 'dope-chat-selected-context';
            if (state.documentationRevision) {
                const row = document.createElement('li');
                const label = document.createElement('span');
                label.textContent = `Documentation proposal · Revision ${state.documentationRevision.revision}`;
                const remove = this.button('×', () => state.restoreDocumentationDraft());
                remove.setAttribute('aria-label', 'Remove documentation proposal revision target');
                row.append(label, remove); selectedContext.append(row);
            }
            if (state.promptDraftChip) {
                const chip = state.promptDraftChip;
                const current = currentPromptDraft(chat);
                const valid = current?.identity.id === chip.draftId && current.stageMessageId === chip.stageMessageId &&
                    current.stageRevision === chip.stageRevision &&
                    (current.state === (chip.stage === 'assessment' ? 'plan' : 'write') ||
                        current.state === 'error' && current.recoveryStage === chip.stage);
                const row = document.createElement('li');
                const label = document.createElement('span');
                const revisionValid = chip.purpose === 'revise-assessment' &&
                    current?.identity.id === chip.draftId &&
                    (current.assessmentMessageId ?? current.stageMessageId) === chip.stageMessageId &&
                    (current.assessmentRevision ?? current.stageRevision) === chip.stageRevision &&
                    current.state !== 'review';
                label.textContent = `${current?.identity.slug ?? 'Prompt draft'} · ${chip.purpose === 'revise-assessment' ?
                    'Assessment revision' : chip.stage === 'assessment' ? 'Assessment' : 'Plan'}${valid || revisionValid ? '' : ' · Stale'}`;
                const remove = this.button('×', () => state.removePromptDraftChip());
                remove.setAttribute('aria-label', 'Remove prompt draft context');
                row.append(label, remove); selectedContext.append(row);
            }
            state.context.forEach((item, index) => {
                const row = document.createElement('li');
                const label = document.createElement('span');
                const title = item.kind === 'saved-chat' ? state.snapshot?.chats.find(chat => chat.id === item.id)?.title : undefined;
                const kind = item.kind === 'roadmap' && item.elementKind ? 'Roadmap' :
                    item.kind === 'saved-chat' ? 'Chat' : item.kind === 'selection' ? 'Code' :
                    item.kind === 'file' ? 'File' : 'Planning';
                label.textContent = `${kind}: ${item.label ?? title ?? item.id}${item.start !== undefined ? `:${item.start}-${item.end}` : ''}`;
                const remove = this.button('×', () => state.removeContext(index));
                remove.setAttribute('aria-label', `Remove ${label.textContent}`);
                row.append(label, remove);
                selectedContext.append(row);
            });
            composer.prepend(selectedContext);
        }
        if (state.previousDocumentationDraft !== undefined && !state.documentationRevision) {
            const restore = this.button('Restore previous draft', () => state.restoreDocumentationDraft());
            composer.prepend(restore);
        }
        if (state.planningProposal && !state.planningProposal.preview)
            responseNotices.append(this.roadmapProposalReviewCard(state.planningProposal));
        if (state.planningProposalError) {
            const note = document.createElement('p');
            note.setAttribute('role', 'status');
            note.textContent = state.planningProposalError;
            const messageId = state.planningProposalErrorMessageId ?? [...chat.messages].reverse().find(message =>
                message.role === 'assistant' && isInlineRoadmapProposal(message) &&
                message.planningActivity?.diagnostic === state.planningProposalError)?.id;
            const source = Array.from(transcript.children).find(item =>
                (item as HTMLElement).dataset.messageId === messageId);
            const card = source?.querySelector('.dope-chat-plan-review');
            const saved = chat.messages.find(message => message.id === messageId);
            if (card && saved?.role === 'assistant' && isInlineRoadmapProposal(saved)) {
                if (saved.planningActivity?.diagnostic !== state.planningProposalError) card.append(note);
            } else if (source) source.append(note);
            else responseNotices.append(note);
        }
        responseNotices.prepend(this.status);
        scroll.append(responseNotices);
        shell.append(composer, menu);
        if (this.settingsOpen) {
            const backdrop = document.createElement('div');
            backdrop.className = 'dope-chat-settings-backdrop';
            backdrop.setAttribute('aria-hidden', 'true');
            backdrop.onclick = () => this.closeChatSettings();
            const overlay = this.renderSettings(chat.id);
            if (this.settingsEntering) {
                backdrop.classList.add('dope-chat-settings-entering');
                overlay.classList.add('dope-chat-settings-entering');
                this.settingsEntering = false;
            }
            region.append(backdrop, overlay);
        }
        this.content.append(shell);
        this.updateLiveStageNotice();
        resizeChatInput(input);
        this.composerResizeObserver = new ResizeObserver(() => resizeChatInput(input));
        this.composerResizeObserver.observe(shell);
        scroll.scrollTop = this.scrollFollow.restore(scrollTop, scroll.scrollHeight, scroll.clientHeight);
        if (this.dragPointerId !== undefined && this.dragChatId === state.chatId) {
            scroll.scrollTop = scrollTop;
            if (this.transcriptDrag.dragging) scroll.classList.add('dope-chat-scroll-dragging');
        }
        if (performance.now() < this.scrollAnimationUntil) {
            scroll.scrollTop = scrollTop;
            this.cancelScrollAnimation?.();
            this.animateLatest(scroll);
        }
        const settings = shell.querySelector<HTMLElement>('.dope-chat-settings-form');
        if (settings) settings.scrollTop = settingsScrollTop;
        latest.hidden = !this.scrollFollow.latestBelow;
        if (state.running && state.stream?.chatId === chat.id) this.updateLiveStreamActivity();
        this.syncElapsedTicker();
        if (focused) {
            const replacement = [...this.content.querySelectorAll<HTMLElement>('[aria-label]')]
                .find(element => element.getAttribute('aria-label') === focused);
            replacement?.focus({ preventScroll: true });
            if (selection && replacement instanceof HTMLTextAreaElement)
                replacement.setSelectionRange(selection[0], selection[1]);
        }
    }

    protected override onActivateRequest(msg: Message): void {
        super.onActivateRequest(msg);
        if (document.activeElement !== this.node && this.node.contains(document.activeElement)) return;
        const control = this.content.querySelector<HTMLElement>(
            '.dope-chat-settings-overlay input, .dope-chat-settings-overlay select, ' +
            '.dope-chat-settings-overlay button, .dope-work-prepare-composer textarea, ' +
            '.dope-work-conversation-composer textarea, ' +
            '.dope-work-steer-composer input, .dope-chat-composer textarea, ' +
            '.dope-work-row, .dope-chat-select');
        (control ?? this.node).focus({ preventScroll: true });
    }

    private deferInteractiveRender(): boolean {
        if (this.interactiveRenderPending) { this.refreshFocusedWorkTranscript(); return true; }
        if (this.selectChangeInProgress) return false;
        const active = document.activeElement;
        const popover = this.content.querySelector<HTMLElement>(':popover-open');
        const select = !popover && active instanceof HTMLSelectElement && this.content.contains(active) ? active : undefined;
        if (!select && !popover) return false;
        this.refreshFocusedWorkTranscript();
        this.interactiveRenderPending = true;
        let finished = false;
        const finish = () => {
            if (finished) return;
            finished = true;
            select?.removeEventListener('blur', finish);
            select?.removeEventListener('change', finish);
            select?.removeEventListener('keydown', onKeyDown);
            popover?.removeEventListener('toggle', onToggle);
            window.setTimeout(() => {
                this.interactiveRenderPending = false;
                if (!this.isDisposed) this.render();
            }, 0);
        };
        const onToggle = () => { if (!popover?.matches(':popover-open')) finish(); };
        const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') finish(); };
        select?.addEventListener('blur', finish, { once: true });
        select?.addEventListener('change', finish, { once: true });
        select?.addEventListener('keydown', onKeyDown);
        popover?.addEventListener('toggle', onToggle);
        return true;
    }
    override dispose(): void {
        if (this.workRefreshTimer) clearTimeout(this.workRefreshTimer);
        window.removeEventListener('storage', this.workToolsStorageChanged);
        const viewed = this.viewedProposal;
        if (viewed) {
            this.viewedProposal = undefined;
            void this.clearRoadmapProposal?.(viewed.uri, viewed.chatId, viewed.id, false, []).catch(() => {});
        }
        this.copyMenu.close(false);
        this.composerResizeObserver?.disconnect();
        this.voiceOwner = undefined;
        this.voiceHotkeyCapture?.abort();
        this.voicePlayback?.stop(true);
        this.controller.voiceSpeech = undefined;
        this.voiceHold?.dispose();
        this.voiceRecording?.dispose();
        this.liveReasoning = undefined;
        this.liveAnswerVisible = undefined;
        this.liveAnswerReveal.reset();
        this.answerBatcher.cancel();
        this.stopElapsedTicker();
        this.endTranscriptDrag();
        document.removeEventListener('keydown', this.spacePanKeyDown);
        document.removeEventListener('keyup', this.spacePanKeyUp);
        window.removeEventListener('blur', this.spacePanBlur);
        this.cancelScrollAnimation?.();
        if (this.transcriptTouchSettleTimer) clearTimeout(this.transcriptTouchSettleTimer);
        ++this.workspaceRequest;
        ++this.modelsRequest;
        this.rootsListener.dispose();
        this.connectionListener?.dispose();
        this.stopReconnectProbe();
        if (this.workAttachTimer) clearTimeout(this.workAttachTimer);
        this.modelsListener?.dispose();
        this.planningListener?.dispose();
        this.panel.dispose();
        this.controller.dispose();
        super.dispose();
    }
}
