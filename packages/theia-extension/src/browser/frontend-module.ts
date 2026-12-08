import { ContainerModule } from '@theia/core/shared/inversify';
import { injectable } from '@theia/core/shared/inversify';
import { AbstractViewContribution, ApplicationShell, FrontendApplicationContribution, ViewContainer, WidgetFactory, WidgetManager, open } from '@theia/core/lib/browser';
import { ConnectionStatusService } from '@theia/core/lib/browser/connection-status-service';
import URI from '@theia/core/lib/common/uri';
import { CommandContribution, CommandRegistry, Emitter, MenuContribution } from '@theia/core/lib/common';
import { WindowTitleService } from '@theia/core/lib/browser/window/window-title-service';
import { bindViewContribution } from '@theia/core/lib/browser/shell/view-contribution';
import { TabBarToolbarContribution, type TabBarToolbarRegistry } from '@theia/core/lib/browser/shell/tab-bar-toolbar/tab-bar-toolbar-registry';
import { codicon, type Widget } from '@theia/core/lib/browser/widgets/widget';
import { NoteService, noteServicePath } from '@dope/contracts/lib/note-service';
import { ProjectMindClient, ProjectMindService, projectMindServicePath } from '@dope/contracts/lib/project-mind-service';
import { AgentRuntimeService, agentRuntimeServicePath, type AgentRuntimeClient } from '@dope/contracts/lib/agent-runtime-service';
import type { RpcServer } from '@theia/core/lib/common/messaging/proxy-factory';
import { ServiceConnectionProvider } from '@theia/core/lib/browser/messaging/service-connection-provider';
import { WorkspaceService } from '@theia/workspace/lib/browser/workspace-service';
import { EditorManager } from '@theia/editor/lib/browser/editor-manager';
import { MonacoDiffEditor } from '@theia/monaco/lib/browser/monaco-diff-editor';
import { DiffUris } from '@theia/core/lib/browser/diff-uris';
import { EditorWidgetFactory } from '@theia/editor/lib/browser/editor-widget-factory';
import { EditorPreviewWidgetFactory } from '@theia/editor-preview/lib/browser/editor-preview-widget-factory';
import { NativeDocumentEditorWidgetFactory, NativeDocumentPreviewWidgetFactory } from './native-doc-editor-widget';
import { ProposalDocumentResources, ProposalDocumentTabs } from './native-doc-editor-proposal';
import { ResourceResolver } from '@theia/core/lib/common/resource';
import { TabBarDecorator } from '@theia/core/lib/browser/shell/tab-bar-decorator';
import { AgentChangeLockTabDecorator } from './change-lock-tab-decorator';
import { FileService } from '@theia/filesystem/lib/browser/file-service';
import { FileDialogService } from '@theia/filesystem/lib/browser/file-dialog/file-dialog-service';
import { OpenerService } from '@theia/core/lib/browser';
import { ConfirmDialog } from '@theia/core/lib/browser/dialogs';
import { StorageService } from '@theia/core/lib/browser/storage-service';
import { ThemeService } from '@theia/core/lib/browser/theming';
import { CoreMarkdownRenderer, type MarkdownRenderer } from '@theia/core/lib/browser/markdown-rendering/markdown-renderer';
import { dopeDarkTheme } from './dope-theme';
import './dope.css';
import './clipboard-history.css';
import './work-inspector.css';
import { ElectronIpcConnectionProvider } from '@theia/core/lib/electron-browser/messaging/electron-ipc-connection-source';
import { clipboardHistoryPath, type ClipboardHistoryService } from '../clipboard/clipboard-service';
import { ClipboardHistoryWidget, CLIPBOARD_HISTORY_ID } from './clipboard-history-widget';
import { ClipboardHistoryContribution } from './clipboard-history-contribution';
import { WorkInspectorWidget, WorkInspectorContribution, WORK_INSPECTOR_ID } from './work-inspector-widget';
import { DopeTooltipContribution } from './dope-tooltip';
import { DopeWindowTitleService, ProjectMindWidget, PROJECT_MIND_ID } from './dope-workbench';
import { openProjectMindOwner } from './project-mind-navigation';
import { SoftwareMapService, softwareMapServicePath } from '@dope/software-map';
import type { SoftwareMapClient } from '@dope/software-map';
import { SoftwareMapView, SoftwareMapWidget, SOFTWARE_MAP_ID } from './software-map-widget';
import { SoftwareMapController } from './software-map-controller';
import { SoftwareMapReviewWidget, SOFTWARE_MAP_REVIEW_ID } from './software-map-review-widget';
import { PhysicalMapWidget, PHYSICAL_MAP_ID } from './physical-map-widget';
import { physicalMapTabOptions, type PhysicalMapTabOptions } from './physical-map-controller';
import { PlanningMapController } from './planning-map-controller';
import { SmapPresentationState } from './smap-presentation-state';
import { VisualPlanningService, visualPlanningServicePath } from '@dope/visual-planning/lib/service';
import { chatServicePath, type ChatService } from '@dope/chat/lib/service';
import { ModelConnectionsService, modelConnectionsServicePath } from '@dope/contracts/lib/model-connections-service';
import { VoiceService, voiceServicePath } from '@dope/contracts/lib/voice-service';
import { AICredentialService, aiCredentialServicePath } from '@dope/contracts/lib/ai-credential-service';
import { codexAuthServicePath, type CodexAuthService } from '@dope/contracts/lib/codex-auth-service';
import type { AICredentialClient } from '@dope/contracts/lib/ai-credential-service';
import type { ModelConnectionsClient } from '@dope/contracts/lib/model-connections-service';
import type { ChatClient } from '@dope/chat/lib/service';
import { ChatPanelWidget } from './chat-panel-widget';
import { bindSharedAgentRuntime } from './agent-runtime-connection';
import { ChatOpenOwners } from './chat-panel-controller';
import { ChatPlanningSelection } from './chat-planning-selection';
import { WorkOpenOwners } from './shared-panel-state';
import { AIRegistryService, aiRegistryServicePath, type AIRegistryClient } from '@dope/contracts/lib/ai-registry-service';
import { MCPServerRegistryService, mcpServerRegistryServicePath, type MCPServerRegistryClient } from '@dope/contracts/lib/mcp-server-registry-service';
import { MCPProjectActivationService, mcpProjectActivationServicePath,
    type MCPProjectActivationClient, type MCPProjectActivationEvent } from '@dope/contracts/lib/mcp-project-activation-service';
import { AIRolePolicyService, aiRolePolicyServicePath, type AIRolePolicyClient } from '@dope/contracts/lib/ai-role-policy-service';
import type { AIRolePolicyMutationRequest } from '@dope/ai';
import { mcpServerRegistryFrontendService } from './mcp-server-registry-frontend';
import { AICenterWidget, AI_CENTER_ID } from './ai-center-widget';
import { AICenterContribution } from './ai-center-contribution';
import { AICenterBottomMenuWidget } from './ai-center-launcher';
import { SidebarBottomMenuWidget } from '@theia/core/lib/browser/shell/sidebar-bottom-menu-widget';
import { CHAT_PANEL_ID, chatAreas, chatLauncherIds, chatLauncherOptions, workLauncherIds, workLauncherOptions, openChatPanel, type ChatArea, type ChatPanelOptions } from './chat-panel-presentation';
import { historyServicePath, historyFocusServicePath, historyPlanningServicePath, HistoryService } from '@dope/contracts/lib/history-service';
import { HistoryWidget, HISTORY_WIDGET_ID } from './history-widget';
import { HistoryFocusContribution } from './history-focus-contribution';
import { historyOwnerNavigation } from './history-owner-navigation';
import { RoadmapCanvasWidget, ROADMAP_CANVAS_ID } from './roadmap-canvas-widget';
import { checkedDocumentationHandoff } from './documentation-handoff';
import { roadmapServicePath, type RoadmapClient, type RoadmapService } from '../roadmap-service';
import { RoadmapInspectorModel } from './roadmap-inspector-model';
import { verifyPrepareWorkNavigation } from './prepare-work-navigation';
import { RoadmapInspectorWidget, ROADMAP_INSPECTOR_ID } from './roadmap-inspector-widget';
import { FileNavigatorWidget } from '@theia/navigator/lib/browser/navigator-widget';
import { createFileNavigatorContainer } from '@theia/navigator/lib/browser/navigator-container';
import { EXPLORER_VIEW_CONTAINER_ID } from '@theia/navigator/lib/browser/navigator-widget-factory';
import { SearchInWorkspaceFrontendContribution } from '@theia/search-in-workspace/lib/browser/search-in-workspace-frontend-contribution';
import { ExplorerSearchWidget } from './explorer-search-widget';
import { ExplorerChangeLocks } from './explorer-change-lock';
import { changeLockExplorerServicePath, type ChangeLockExplorerService } from '../change-lock-explorer-service';
import { ExplorerInlineNewFileCommands } from './explorer-inline-new-file';
import { WorkspaceCommandContribution } from '@theia/workspace/lib/browser/workspace-commands';
import { SearchNavigationContribution } from './search-navigation-contribution';
import { RoadmapNavigationContribution, roadmapLauncherFactory } from './roadmap-navigation-contribution';
import type { RoadmapChange, RoadmapIndex } from '@dope/project-intelligence/lib/node/roadmap-store';
import type { GreenfieldChange } from '@dope/project-intelligence/lib/node/roadmap-greenfield';
import type { PlanningActionRequest } from '@dope/project-intelligence/lib/node/project-planning-actions';

const modelInventoryChanged = new Emitter<void>();

abstract class ChatLauncherView extends AbstractViewContribution<ChatPanelWidget> implements FrontendApplicationContribution {
    private observed?: ChatPanelWidget;
    protected constructor(side: 'left' | 'right') {
        super({ widgetId: chatLauncherIds[side], widgetName: 'Chat', defaultWidgetOptions: { area: side, rank: 250 } });
    }
    async onDidInitializeLayout(): Promise<void> { this.observe(await this.openView()); }
    async openLauncher(): Promise<ChatPanelWidget> {
        const widget = await this.widget;
        await widget.selectChatLauncher();
        this.observe(await this.openView({ activate: true }));
        return widget;
    }
    private observe(widget: ChatPanelWidget): void {
        if (this.observed === widget) return;
        const tabBar = this.shell.getTabBarFor(widget);
        if (!tabBar) return;
        const activated = (_sender: typeof tabBar, { title }: { title: typeof widget.title }) => {
            if (title.owner === widget && widget.panel.mode === 'chat') void widget.selectChatLauncher();
        };
        tabBar.tabActivateRequested.connect(activated);
        widget.disposed.connect(() => tabBar.tabActivateRequested.disconnect(activated));
        this.observed = widget;
    }
}

@injectable()
class LeftChatLauncher extends ChatLauncherView { constructor() { super('left'); } }

@injectable()
class RightChatLauncher extends ChatLauncherView { constructor() { super('right'); } }

abstract class WorkLauncherView extends AbstractViewContribution<ChatPanelWidget> implements FrontendApplicationContribution {
    protected constructor(side: 'left' | 'right') {
        super({ widgetId: workLauncherIds[side], widgetName: 'Work', defaultWidgetOptions: { area: side, rank: 251 } });
    }
    async onDidInitializeLayout(): Promise<void> {
        const widget = await this.openView();
        const tabBar = this.shell.getTabBarFor(widget);
        if (tabBar) {
            const activated = (_sender: typeof tabBar, { title }: { title: typeof widget.title }) => {
                if (title.owner === widget && widget.panel.mode === 'chat') void widget.selectWorkLauncher();
            };
            tabBar.tabActivateRequested.connect(activated);
            widget.disposed.connect(() => tabBar.tabActivateRequested.disconnect(activated));
        }
    }
    async openLauncher(): Promise<ChatPanelWidget> {
        const widget = await this.openView({ activate: true });
        await widget.selectWorkLauncher();
        return widget;
    }
}

@injectable()
class LeftWorkLauncher extends WorkLauncherView { constructor() { super('left'); } }

@injectable()
class RightWorkLauncher extends WorkLauncherView { constructor() { super('right'); } }

@injectable()
class RightHistoryLauncher extends AbstractViewContribution<HistoryWidget> implements FrontendApplicationContribution {
    constructor() {
        super({ widgetId: HISTORY_WIDGET_ID, widgetName: 'History', defaultWidgetOptions: { area: 'right', rank: 252 } });
    }
    async onDidInitializeLayout(): Promise<void> { await this.openView(); }
    async openLauncher(): Promise<HistoryWidget> {
        const widget = await this.openView({ activate: true });
        await widget.refresh();
        return widget;
    }
    override registerCommands(commands: CommandRegistry): void {
        super.registerCommands(commands);
        commands.registerCommand({ id: 'dope.history.open', label: 'Dope: Open History' },
            { execute: () => this.openLauncher() });
    }
}

export default new ContainerModule((bind, _unbind, _isBound, rebind) => {
    bindViewContribution(bind, ClipboardHistoryContribution);
    bindViewContribution(bind, WorkInspectorContribution);
    bind(FrontendApplicationContribution).toService(WorkInspectorContribution);
    bind(WidgetFactory).toDynamicValue(context => ({ id: WORK_INSPECTOR_ID,
        createWidget: () => new WorkInspectorWidget(context.container.get(AgentRuntimeService),
            context.container.get(WidgetManager), context.container.get(ApplicationShell))
    })).inSingletonScope();
    bind(clipboardHistoryPath).toDynamicValue(context =>
        ElectronIpcConnectionProvider.createProxy<ClipboardHistoryService>(context.container, clipboardHistoryPath)).inSingletonScope();
    bind(WidgetFactory).toDynamicValue(context => ({ id: CLIPBOARD_HISTORY_ID,
        createWidget: () => new ClipboardHistoryWidget('electronTheiaCore' in window ?
            context.container.get<ClipboardHistoryService>(clipboardHistoryPath) : undefined)
    })).inSingletonScope();
    bind(DopeTooltipContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(DopeTooltipContribution);
    bind(FrontendApplicationContribution).toDynamicValue(context => ({
        onStart: () => {
            const editors = context.container.get(EditorManager);
            const simplifyDiff = (widget: { editor: unknown }) => {
                if (widget.editor instanceof MonacoDiffEditor)
                    widget.editor.diffEditor.updateOptions({ renderOverviewRuler: false });
            };
            editors.onCreated(simplifyDiff);
            editors.all.forEach(simplifyDiff);
        }
    })).inSingletonScope();
    rebind(EditorWidgetFactory).to(NativeDocumentEditorWidgetFactory).inSingletonScope();
    rebind(EditorPreviewWidgetFactory).to(NativeDocumentPreviewWidgetFactory).inSingletonScope();
    bind(ProposalDocumentResources).toSelf().inSingletonScope();
    bind(ResourceResolver).toService(ProposalDocumentResources);
    bind(ProposalDocumentTabs).toSelf().inSingletonScope();
    bind(changeLockExplorerServicePath).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<ChangeLockExplorerService>(context.container, changeLockExplorerServicePath)).inSingletonScope();
    bind(ExplorerChangeLocks).toSelf().inSingletonScope();
    bind(CommandContribution).toService(ExplorerChangeLocks);
    bind(MenuContribution).toService(ExplorerChangeLocks);
    bind(AgentChangeLockTabDecorator).toSelf().inSingletonScope();
    bind(TabBarDecorator).toService(AgentChangeLockTabDecorator);
    rebind(FileNavigatorWidget).toDynamicValue(context => {
        const child = createFileNavigatorContainer(context.container);
        child.rebind(FileNavigatorWidget).to(ExplorerSearchWidget);
        return child.get(FileNavigatorWidget);
    });
    rebind(WorkspaceCommandContribution).to(ExplorerInlineNewFileCommands).inSingletonScope();
    bind(FrontendApplicationContribution).toDynamicValue(context => ({
        onDidInitializeLayout: async () => {
            const explorer = await context.container.get(WidgetManager).getWidget<ViewContainer>(EXPLORER_VIEW_CONTAINER_ID);
            if (!explorer) return;
            const configureExplorerViews = () => {
                for (const part of explorer.getParts()) {
                    if (part.wrapped.id === 'theia-open-editors-widget') explorer.removeWidget(part.wrapped);
                    if (part.wrapped.id === 'timeline-view') part.setHidden(true);
                }
            };
            explorer.onDidChangeTrackableWidgets(() => queueMicrotask(configureExplorerViews));
            configureExplorerViews();
        }
    })).inSingletonScope();
    rebind(SearchInWorkspaceFrontendContribution).to(SearchNavigationContribution).inSingletonScope();
    bind(RoadmapNavigationContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(RoadmapNavigationContribution);
    bind(WidgetFactory).toDynamicValue(context =>
        roadmapLauncherFactory(context.container.get(RoadmapNavigationContribution))).inSingletonScope();
    rebind(SidebarBottomMenuWidget).to(AICenterBottomMenuWidget);
    bind(AICenterContribution).toSelf().inSingletonScope();
    bind(VoiceService).toDynamicValue(context => ServiceConnectionProvider.createProxy<VoiceService>(
        context.container, voiceServicePath)).inSingletonScope();
    bind(codexAuthServicePath).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<CodexAuthService>(context.container, codexAuthServicePath)).inSingletonScope();
    bind(CommandContribution).toService(AICenterContribution);
    bind(MenuContribution).toService(AICenterContribution);
    bind(FrontendApplicationContribution).toService(AICenterContribution);
    bind(AIRegistryService).toDynamicValue(context => ServiceConnectionProvider.createProxy<AIRegistryService & RpcServer<AIRegistryClient>>(
        context.container, aiRegistryServicePath, {
            notifyAIRegistryChanged: () => { modelInventoryChanged.fire(); void context.container.get(AICenterContribution).refresh();
                void context.container.get(SoftwareMapController).refreshInventory(); },
            notifyAIInventoryChanged: () => { modelInventoryChanged.fire(); void context.container.get(AICenterContribution).refresh();
                void context.container.get(SoftwareMapController).refreshInventory(); }
        })).inSingletonScope();
    bind(MCPServerRegistryService).toDynamicValue(context => {
        const changed = new Emitter<number>();
        const proxy = ServiceConnectionProvider.createProxy<MCPServerRegistryService & RpcServer<MCPServerRegistryClient>>(
            context.container, mcpServerRegistryServicePath,
            { notifyMCPServerRegistryChanged: (revision: number) => changed.fire(revision) });
        return mcpServerRegistryFrontendService(proxy, changed.event);
    }).inSingletonScope();
    bind(MCPProjectActivationService).toDynamicValue(context => {
        const changed = new Emitter<MCPProjectActivationEvent>();
        const proxy = ServiceConnectionProvider.createProxy<MCPProjectActivationService & RpcServer<MCPProjectActivationClient>>(
            context.container, mcpProjectActivationServicePath,
            { notifyMCPProjectActivationChanged: (event: MCPProjectActivationEvent) => changed.fire(event) });
        return { switchProject: (root?: string) => proxy.switchProject(root), current: () => proxy.current(),
            setEnabled: (request: Parameters<MCPProjectActivationService['setEnabled']>[0]) => proxy.setEnabled(request),
            onDidChange: changed.event };
    }).inSingletonScope();
    bind(AIRolePolicyService).toDynamicValue(context => {
        const changed = new Emitter<number>();
        const proxy = ServiceConnectionProvider.createProxy<AIRolePolicyService & RpcServer<AIRolePolicyClient>>(
            context.container, aiRolePolicyServicePath, { notifyAIRolePolicyChanged: (revision: number) => {
                changed.fire(revision); modelInventoryChanged.fire(); void context.container.get(AICenterContribution).refresh();
            } });
        return { list: () => proxy.list(), mutate: (request: AIRolePolicyMutationRequest) => proxy.mutate(request),
            onDidChange: changed.event };
    }).inSingletonScope();
    bind(WidgetFactory).toDynamicValue(context => ({ id: AI_CENTER_ID, createWidget: () => new AICenterWidget(
        context.container.get(AIRegistryService), context.container.get(AICredentialService),
        context.container.get(AIRolePolicyService), context.container.get<CodexAuthService>(codexAuthServicePath),
        context.container.get(MCPServerRegistryService), context.container.get(MCPProjectActivationService),
        context.container.get(WorkspaceService), context.container.get(VoiceService)) })).inSingletonScope();
    bind(ModelConnectionsService).toDynamicValue(context =>
        ServiceConnectionProvider.createProxy<ModelConnectionsService & RpcServer<ModelConnectionsClient>>(
            context.container, modelConnectionsServicePath,
            { notifyModelConnectionsChanged() { modelInventoryChanged.fire(); } } satisfies ModelConnectionsClient)).inSingletonScope();
    bind(FrontendApplicationContribution).toDynamicValue(context => ({
        initialize: () => {
            context.container.get(ThemeService).register(dopeDarkTheme);
            const openTranscriptMenu = (event: MouseEvent | KeyboardEvent) => {
                const button = (event.target as Element | null)?.closest<HTMLElement>('[id="dope.chat.copyTranscript"]');
                if (!button || (event instanceof KeyboardEvent &&
                    event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return;
                const widget = context.container.get(ApplicationShell).currentWidget;
                if (!(widget instanceof ChatPanelWidget) || !widget.canCopyTranscript) return;
                event.preventDefault(); event.stopPropagation();
                widget.openTranscriptCopyMenu(button);
            };
            document.addEventListener('contextmenu', openTranscriptMenu, true);
            document.addEventListener('keydown', openTranscriptMenu, true);
        },
    })).inSingletonScope();
    bindViewContribution(bind, SoftwareMapView);
    bindViewContribution(bind, LeftChatLauncher);
    bindViewContribution(bind, RightChatLauncher);
    bindViewContribution(bind, LeftWorkLauncher);
    bindViewContribution(bind, RightWorkLauncher);
    bindViewContribution(bind, RightHistoryLauncher);
    bind(FrontendApplicationContribution).toService(SoftwareMapView);
    bind(FrontendApplicationContribution).toService(LeftChatLauncher);
    bind(FrontendApplicationContribution).toService(RightChatLauncher);
    bind(FrontendApplicationContribution).toService(LeftWorkLauncher);
    bind(FrontendApplicationContribution).toService(RightWorkLauncher);
    bind(FrontendApplicationContribution).toService(RightHistoryLauncher);
    bind(TabBarToolbarContribution).toConstantValue({ registerToolbarItems: (registry: TabBarToolbarRegistry) => {
        registry.registerItem({ id: 'dope.work.aiCenter', command: 'dope.work.aiCenter', icon: codicon('sparkle'),
            tooltip: 'AI Center', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canShowWorkListActions,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.work.newFolder', command: 'dope.work.newFolder', icon: codicon('new-folder'),
            tooltip: 'New Folder', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canShowWorkListActions,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.work.new', command: 'dope.work.new', icon: codicon('add'),
            tooltip: 'New Work', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canCreateWorkFromToolbar,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.work.back', command: 'dope.work.back', icon: codicon('arrow-left'),
            tooltip: 'Back to Work list', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canBackToWorkList,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.work.refresh', command: 'dope.work.refresh', icon: codicon('refresh'),
            tooltip: 'Refresh Work', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canRefreshSelectedWork,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.work.details', command: 'dope.work.details', icon: codicon('info'),
            tooltip: 'Run details', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canOpenWorkDetails,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.work.settings', command: 'dope.work.settings', icon: codicon('gear'),
            tooltip: 'Work settings', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canOpenWorkSettings && !widget.isWorkSettingsOpen,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.work.closeSettings', command: 'dope.work.settings', icon: codicon('close'),
            tooltip: 'Close Work settings', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.isWorkSettingsOpen,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.chat.aiCenter', command: 'dope.chat.aiCenter', icon: codicon('sparkle'),
            tooltip: 'AI Center', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canShowChatSelectorActions,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.chat.skills', command: 'dope.chat.skills', icon: codicon('mortar-board'),
            tooltip: 'Skills', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canShowChatSelectorActions,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.chat.newFolder', command: 'dope.chat.newFolder', icon: codicon('new-folder'),
            tooltip: 'New Folder', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canShowChatSelectorActions,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.chat.newChat', command: 'dope.chat.newChat', icon: codicon('add'),
            tooltip: 'New Chat', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canShowChatSelectorActions,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.chat.back', command: 'dope.chat.back', icon: codicon('arrow-left'),
            tooltip: 'Back to Chats', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canBackToChats,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.chat.copyTranscript', command: 'dope.chat.copyTranscript',
            icon: codicon('copy'), tooltip: 'Copy whole transcript', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canOpenChatSettings,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.chat.settings', command: 'dope.chat.settings',
            icon: codicon('gear'), tooltip: 'Chat settings', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canOpenChatSettings && !widget.isChatSettingsOpen,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
        registry.registerItem({ id: 'dope.chat.closeSettings', command: 'dope.chat.settings',
            icon: codicon('close'), tooltip: 'Close chat settings', group: 'navigation',
            isVisible: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.isChatSettingsOpen,
            onDidChange: ChatPanelWidget.onDidChangeToolbar });
    } });
    bind(CommandContribution).toConstantValue({ registerCommands: (commands: CommandRegistry) => {
        commands.registerCommand({ id: 'dope.work.aiCenter', label: 'AI Center' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.openWorkAICenterFromToolbar(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canShowWorkListActions
        });
        commands.registerCommand({ id: 'dope.work.newFolder', label: 'New Work Folder' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.newWorkFolderFromToolbar(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canShowWorkListActions
        });
        commands.registerCommand({ id: 'dope.work.new', label: 'New Work' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.newWorkFromToolbar(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canCreateWorkFromToolbar
        });
        commands.registerCommand({ id: 'dope.work.back', label: 'Back to Work list' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.backToWorkList(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canBackToWorkList
        });
        commands.registerCommand({ id: 'dope.work.refresh', label: 'Refresh Work' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.refreshSelectedWork(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canRefreshSelectedWork
        });
        commands.registerCommand({ id: 'dope.work.details', label: 'Run details' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.toggleWorkDetails(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canOpenWorkDetails
        });
        commands.registerCommand({ id: 'dope.work.settings', label: 'Work settings' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.toggleWorkSettings(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canOpenWorkSettings
        });
        commands.registerCommand({ id: 'dope.chat.aiCenter', label: 'AI Center' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.openAICenterFromToolbar(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canShowChatSelectorActions
        });
        commands.registerCommand({ id: 'dope.chat.newChat', label: 'New Chat' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.newChatFromToolbar(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canUseChatSelectorActions
        });
        commands.registerCommand({ id: 'dope.chat.newFolder', label: 'New Folder' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) void widget.newFolderFromToolbar(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canUseChatSelectorActions
        });
        commands.registerCommand({ id: 'dope.chat.skills', label: 'Skills' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.toggleSkillsFromToolbar(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canShowChatSelectorActions
        });
        commands.registerCommand({ id: 'dope.chat.back', label: 'Back to Chats' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.backToChats(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canBackToChats
        });
        commands.registerCommand({ id: 'dope.chat.copyTranscript', label: 'Copy whole transcript' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) void widget.copyWholeTranscript(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canCopyTranscript
        });
        commands.registerCommand({ id: 'dope.chat.settings', label: 'Chat settings' }, {
            execute: (widget?: Widget) => { if (widget instanceof ChatPanelWidget) widget.toggleChatSettings(); },
            isEnabled: (widget?: Widget) => widget instanceof ChatPanelWidget && widget.canOpenChatSettings
        });
    } });
    bind(HistoryService).toDynamicValue(context => ServiceConnectionProvider.createProxy<HistoryService>(
        context.container, historyServicePath)).inSingletonScope();
    bind('HistoryFocusService').toDynamicValue(context => ServiceConnectionProvider.createProxy<HistoryService>(
        context.container, historyFocusServicePath)).inSingletonScope();
    bind(HistoryFocusContribution).toSelf().inSingletonScope();
    bind(FrontendApplicationContribution).toService(HistoryFocusContribution);
    bind(WidgetFactory).toDynamicValue(context => ({ id: HISTORY_WIDGET_ID, createWidget: () => new HistoryWidget(
        () => context.container.get(HistoryService), context.container.get(WorkspaceService), (handle, project) =>
            historyOwnerNavigation({ shell: context.container.get(ApplicationShell), manager: context.container.get(WidgetManager),
                chats: context.container.get(ChatOpenOwners), work: context.container.get(WorkOpenOwners),
                planning: context.container.get(PlanningMapController), map: context.container.get(SoftwareMapController),
                history: context.container.get(HistoryService), editors: context.container.get(EditorManager),
                opener: context.container.get(OpenerService) }, handle, project)) })).inSingletonScope();
    const openPhysicalMap = async (manager: WidgetManager, shell: ApplicationShell,
        map?: SoftwareMapController, options?: PhysicalMapTabOptions) => {
        const widget = await manager.getOrCreateWidget<PhysicalMapWidget>(PHYSICAL_MAP_ID, options);
        if (options && (map?.workspace !== options.workspace || !map.nodes.some(node => node.id === options.focusId) || widget.isDisposed)) return;
        if (!widget.isAttached) await shell.addWidget(widget, { area: 'main' });
        if (options && (map?.workspace !== options.workspace || widget.isDisposed)) return;
        await shell.activateWidget(widget.id);
    };
    const openFocusedMap = (manager: WidgetManager, shell: ApplicationShell, map: SoftwareMapController, id: string) => {
        if (!map.workspace || !map.nodes.some(node => node.id === id && node.kind !== 'project')) return Promise.resolve();
        return openPhysicalMap(manager, shell, map,
            physicalMapTabOptions(map.workspace, id));
    };
    bind(CommandContribution).toDynamicValue(context => ({ registerCommands: (commands: CommandRegistry) =>
        commands.registerCommand({ id: 'dope.physicalMap.open', label: 'Dope: Open Physical Map' },
            { execute: () => openPhysicalMap(context.container.get(WidgetManager), context.container.get(ApplicationShell)) }) })).inSingletonScope();
    bind(CommandContribution).toDynamicValue(context => ({ registerCommands: (commands: CommandRegistry) =>
        commands.registerCommand({ id: 'dope.roadmap.open', label: 'Dope: Open Roadmap' }, { execute: async () => {
            const manager = context.container.get(WidgetManager);
            const shell = context.container.get(ApplicationShell);
            const widget = await manager.getOrCreateWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID);
            if (!widget.isAttached) await shell.addWidget(widget, { area: 'main' });
            await shell.activateWidget(widget.id);
        } }) })).inSingletonScope();
    bind(CommandContribution).toDynamicValue(context => ({ registerCommands: (commands: CommandRegistry) =>
        commands.registerCommand({ id: 'dope.roadmap.inspector', label: 'Dope: Show Roadmap Details' }, { execute: async () => {
            const manager = context.container.get(WidgetManager);
            const shell = context.container.get(ApplicationShell);
            const widget = await manager.getOrCreateWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID);
            if (!widget.isAttached) await shell.addWidget(widget, { area: 'main' });
            await shell.activateWidget(widget.id);
            widget.openDetails();
        } }) })).inSingletonScope();
    const openMind = (context: { container: import('@theia/core/shared/inversify').interfaces.Context['container'] },
        id?: string, workspace?: string) => openProjectMindOwner(
        () => context.container.get(WidgetManager).getOrCreateWidget<ProjectMindWidget>(PROJECT_MIND_ID),
        async widget => {
            const shell = context.container.get(ApplicationShell);
            const mind = widget as ProjectMindWidget;
            if (!mind.isAttached) await shell.addWidget(mind, { area: 'right' });
            await shell.activateWidget(mind.id);
        }, id, workspace);
    bind(CommandContribution).toDynamicValue(context => ({ registerCommands: (commands: CommandRegistry) =>
        commands.registerCommand({ id: 'dope.projectMind.open', label: 'Dope: Show Project Mind' },
            { execute: () => openMind(context) }) })).inSingletonScope();
    bind(CommandContribution).toDynamicValue(context => ({ registerCommands: (commands: CommandRegistry) => {
        for (const name of Object.keys(chatAreas) as ChatArea[]) commands.registerCommand(
            { id: `dope.chat.open.${name}`, label: `Dope: Open Chat Panel in ${name[0].toUpperCase()}${name.slice(1)}` },
            { execute: () => name === 'left' ? context.container.get(LeftChatLauncher).openLauncher() :
                name === 'right' ? context.container.get(RightChatLauncher).openLauncher() :
                openChatPanel(name, options => context.container.get(WidgetManager)
                    .getOrCreateWidget<ChatPanelWidget>(CHAT_PANEL_ID, options), context.container.get(ApplicationShell)) });
    } })).inSingletonScope();
    bind(CommandContribution).toDynamicValue(context => ({ registerCommands: (commands: CommandRegistry) => {
        const openWork = async (area: ChatArea, promptStack = false): Promise<ChatPanelWidget> => {
            const widget = area === 'left' ? await context.container.get(LeftWorkLauncher).openLauncher() :
                area === 'right' ? await context.container.get(RightWorkLauncher).openLauncher() :
                    await openChatPanel<ChatPanelWidget>(area, options => context.container.get(WidgetManager)
                        .getOrCreateWidget<ChatPanelWidget>(CHAT_PANEL_ID, options), context.container.get(ApplicationShell), 'work');
            if (promptStack) await widget.selectPromptStacks();
            else await widget.selectWorkLauncher();
            return widget;
        };
        for (const area of Object.keys(chatAreas) as ChatArea[]) commands.registerCommand(
            { id: `dope.work.open.${area}`, label: `Dope: Open Work in ${area[0].toUpperCase()}${area.slice(1)}` },
            { execute: () => openWork(area) });
        commands.registerCommand({ id: 'dope.work.open', label: 'Dope: Open Work' },
            { execute: () => openWork('center') });
        commands.registerCommand({ id: 'dope.work.openPromptStack', label: 'Dope: Open Prompt Stack' },
            { execute: () => openWork('center', true) });
        commands.registerCommand({ id: 'dope.agentRun.open' }, { execute: () => openWork('center') });
        commands.registerCommand({ id: 'dope.phaseStack.open' }, { execute: () => openWork('center', true) });
    } })).inSingletonScope();
    bind(NoteService).toDynamicValue(context => ServiceConnectionProvider.createProxy<NoteService>(context.container, noteServicePath)).inSingletonScope();
    bind(ProjectMindService).toDynamicValue(context => ServiceConnectionProvider.createProxy<ProjectMindService & RpcServer<ProjectMindClient>>(context.container, projectMindServicePath));
    bindSharedAgentRuntime(bind, (container, client) => ServiceConnectionProvider.createProxy<AgentRuntimeService & RpcServer<AgentRuntimeClient>>(
        container, agentRuntimeServicePath, client), (container, change) => {
            const widgets = container.get(WidgetManager);
            for (const widget of [...widgets.getWidgets(CHAT_PANEL_ID),
                    ...(['left', 'right'] as const).flatMap(side => [widgets.tryGetWidget(chatLauncherIds[side]),
                        widgets.tryGetWidget(workLauncherIds[side])])].filter(Boolean) as ChatPanelWidget[])
                widget.scheduleWorkRefresh();
            widgets.tryGetWidget<WorkInspectorWidget>(WORK_INSPECTOR_ID)?.scheduleRefresh();
            if (change.kind === 'run' || change.kind === 'task' || change.kind === 'event')
                void widgets.tryGetWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID)?.refreshWorkMonitor();
        });
    bind(ChatOpenOwners).toSelf().inSingletonScope();
    bind(WorkOpenOwners).toSelf().inSingletonScope();
    bind(SoftwareMapService).toDynamicValue(context => ServiceConnectionProvider.createProxy<SoftwareMapService & RpcServer<SoftwareMapClient>>(context.container, softwareMapServicePath)).inSingletonScope();
    bind(AICredentialService).toDynamicValue(context => ServiceConnectionProvider.createProxy<AICredentialService & RpcServer<AICredentialClient>>(
        context.container, aiCredentialServicePath, {
            notifyAICredentialChanged: (id: string) => { void context.container.get(AICenterContribution).refresh();
                context.container.get(SoftwareMapController).credentialChanged(id); }
        })).inSingletonScope();
    bind(SoftwareMapController).toDynamicValue(context => new SoftwareMapController(
        () => context.container.get(SoftwareMapService) as SoftwareMapService & RpcServer<SoftwareMapClient>,
        () => {}, context.container.get(AIRegistryService), context.container.get(AIRolePolicyService))).inSingletonScope();
    bind(PlanningMapController).toDynamicValue(context => new PlanningMapController(context.container.get(SoftwareMapController),
        () => ServiceConnectionProvider.createProxy<VisualPlanningService>(context.container, visualPlanningServicePath),
        context.container.get(AgentRuntimeService),
        ServiceConnectionProvider.createProxy<HistoryService>(context.container, historyPlanningServicePath))).inSingletonScope();
    bind<RoadmapService>('RoadmapService').toDynamicValue(context => ServiceConnectionProvider.createProxy<RoadmapService & RpcServer<RoadmapClient>>(
        context.container, roadmapServicePath, { notifyRoadmapChanged: (change: RoadmapChange) => {
            void context.container.get(RoadmapInspectorModel).remoteChange(change);
        }, notifyDraftChanged: (change: GreenfieldChange) => {
            void context.container.get(WidgetManager).getWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID)
                .then(widget => widget?.draftChanged(change));
        }, notifyLinkedDocumentChanged: (root: string, projectId: string) => {
            void context.container.get(WidgetManager).getWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID)
                .then(widget => widget?.linkedSourceChanged(root, projectId));
        }, notifyPhaseFocusEvidenceChanged: (root: string) => {
            void context.container.get(WidgetManager).getWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID)
                .then(widget => widget?.phaseEvidenceChanged(root));
        } })).inSingletonScope();
    bind(RoadmapInspectorModel).toDynamicValue(context => new RoadmapInspectorModel(
        context.container.get<RoadmapService>('RoadmapService'),
        async uri => { await open(context.container.get(OpenerService), new URI(uri)); },
        async selection => {
            const planning = context.container.get(PlanningMapController);
            const map = context.container.get(SoftwareMapController);
            const { projectId: planningProjectId, revision: planningRevision, existingMapId } =
                await verifyPrepareWorkNavigation(selection, map, planning);
            const manager = context.container.get(WidgetManager);
            const shell = context.container.get(ApplicationShell);
            const widget = await manager.getOrCreateWidget<PhysicalMapWidget>(PHYSICAL_MAP_ID);
            if (map.workspace !== selection.workspace || planning.focusWorkspace !== selection.workspace ||
                planning.collection?.projectId !== planningProjectId ||
                planning.collection?.revision !== planningRevision || widget.isDisposed)
                throw new Error('Project changed while opening Planning Map. Select the checkpoint again.');
            if (selection.mapId) planning.select(selection.mapId);
            else if (existingMapId) planning.select(existingMapId);
            else planning.clearSelection();
            if (selection.mapId && planning.selectedMapId !== selection.mapId ||
                existingMapId && planning.selectedMapId !== existingMapId)
                throw new Error('Planning Map selection changed. Select the checkpoint again.');
            planning.setPrepareWorkContext({ ...selection, planningProjectId,
                ...(selection.phase && !selection.mapId && existingMapId ? {
                    mapId: existingMapId, mapRevision: planning.collection?.maps.find(item => item.id === existingMapId)?.revision
                } : {}) });
            planning.setMode(true);
            if (!widget.isAttached) await shell.addWidget(widget, { area: 'main' });
            if (map.workspace !== selection.workspace || planning.focusWorkspace !== selection.workspace ||
                planning.collection?.projectId !== planningProjectId ||
                planning.collection?.revision !== planningRevision) {
                planning.setPrepareWorkContext(undefined);
                throw new Error('Project changed while opening Planning Map. Select the checkpoint again.');
            }
            await shell.activateWidget(widget.id);
        })).inSingletonScope();
    bind(ChatPlanningSelection).toDynamicValue(context => new ChatPlanningSelection(context.container.get(RoadmapInspectorModel),
        context.container.get(PlanningMapController), context.container.get<RoadmapService>('RoadmapService'))).inSingletonScope();
    bind(SmapPresentationState).toDynamicValue(context => new SmapPresentationState(context.container.get(StorageService))).inSingletonScope();
    bind(WidgetFactory).toDynamicValue(context => ({ id: SOFTWARE_MAP_ID, createWidget: () => new SoftwareMapWidget(
        context.container.get(SoftwareMapController), context.container.get(WorkspaceService), context.container.get(OpenerService),
        async () => {
            const manager = context.container.get(WidgetManager);
            const shell = context.container.get(ApplicationShell);
            const widget = await manager.getOrCreateWidget<SoftwareMapReviewWidget>(SOFTWARE_MAP_REVIEW_ID);
            if (!widget.isAttached) await shell.addWidget(widget, { area: 'main' });
            await shell.activateWidget(widget.id);
        }, () => openPhysicalMap(context.container.get(WidgetManager), context.container.get(ApplicationShell)),
        () => context.container.get(AICenterContribution).openFromSoftwareMap()
    ) })).inSingletonScope();
    bind(WidgetFactory).toDynamicValue(context => ({ id: PHYSICAL_MAP_ID, createWidget: (options?: PhysicalMapTabOptions) =>
        new PhysicalMapWidget(context.container.get(SoftwareMapController),
            context.container.get(OpenerService), id => openFocusedMap(context.container.get(WidgetManager),
                context.container.get(ApplicationShell), context.container.get(SoftwareMapController), id),
            context.container.get(PlanningMapController), context.container.get(SmapPresentationState), options,
            async taskId => {
                const widget = await openChatPanel<ChatPanelWidget>('center', panelOptions => context.container.get(WidgetManager)
                    .getOrCreateWidget<ChatPanelWidget>(CHAT_PANEL_ID, panelOptions), context.container.get(ApplicationShell), 'work');
                await widget.selectWorkLauncher({ kind: 'task', id: taskId });
            }, async (handoff, mapId) => {
                const planning = context.container.get(PlanningMapController);
                const inspector = context.container.get(RoadmapInspectorModel);
                const roadmap = context.container.get<RoadmapService>('RoadmapService');
                if (planning.prepareWorkContext !== handoff || planning.focusWorkspace !== handoff.workspace ||
                    planning.selectedMapId !== mapId || planning.collection?.projectId !== handoff.planningProjectId ||
                    inspector.projectUri !== handoff.workspace || inspector.selectedId !== handoff.checkpointId)
                    throw new Error('Checkpoint or Planning Map selection changed. Prepare Work again.');
                const map = await planning.navigationCurrentMap(mapId);
                if (!map || map.projectId !== handoff.planningProjectId || !['draft', 'active'].includes(map.status))
                    throw new Error('Planning Map owner or basis changed. Refresh and review it.');
                const attached = await roadmap.attach(handoff.workspace);
                try {
                    const index = attached.snapshot;
                    const checkpoint = index.checkpoints.find(item => item.id === handoff.checkpointId);
                    const planningLinks = checkpoint?.links.filter(link => link.owner === 'planning-map') ?? [];
                    if (index.projectId !== handoff.projectId || index.projectRoot !== new URI(handoff.workspace).path.toString() ||
                        index.revision !== inspector.index?.revision || !checkpoint || checkpoint.readOnly ||
                        planningLinks.length > 1 || planningLinks.length === 1 &&
                            (planningLinks[0].targetId !== map.id || planningLinks[0].ownerProjectId !== map.projectId) ||
                        index.linkedDocument?.syncState !== 'synced' ||
                        checkpoint.source?.sha256 !== index.linkedDocument.sourceHash)
                        throw new Error('Roadmap scope or source changed. Refresh and review the checkpoint.');
                    const request: PlanningActionRequest = { projectHandle: attached.projectHandle, ownerId: index.projectId,
                        expectedRevision: index.revision, sourceHashes: { [checkpoint.id]: checkpoint.source.sha256 },
                        actions: [...planningLinks.map(link => ({ type: 'unlink' as const, id: checkpoint.id, link })),
                            { type: 'link' as const, id: checkpoint.id, link: { owner: 'planning-map' as const, targetId: map.id,
                            ownerProjectId: map.projectId, ownerRevision: map.revision, basis: map.basis } }] };
                    const preview = await roadmap.preview(request);
                    if (planning.prepareWorkContext !== handoff || planning.selectedMapId !== mapId ||
                        !(await planning.navigationCurrentMap(mapId)) || inspector.index?.revision !== index.revision)
                        throw new Error('Selection or source changed during link preview. Prepare Work again.');
                    const result = await roadmap.apply(request, preview.token, true);
                    inspector.setSnapshot(handoff.workspace, result);
                } finally { await roadmap.detach(attached.projectHandle); }
            }, async () => {
                const widget = await openChatPanel<ChatPanelWidget>('center', panelOptions => context.container.get(WidgetManager)
                    .getOrCreateWidget<ChatPanelWidget>(CHAT_PANEL_ID, panelOptions), context.container.get(ApplicationShell), 'work');
                await widget.selectPromptStacks();
            }, async (handoff, links) => {
                const planning = context.container.get(PlanningMapController);
                const inspector = context.container.get(RoadmapInspectorModel);
                const roadmap = context.container.get<RoadmapService>('RoadmapService');
                if (!handoff.phase || planning.prepareWorkContext !== handoff ||
                    planning.focusWorkspace !== handoff.workspace || inspector.projectUri !== handoff.workspace ||
                    inspector.selectedId !== handoff.checkpointId ||
                    planning.collection?.projectId !== handoff.planningProjectId)
                    throw new Error('Phase or Planning owner changed. Prepare Work again.');
                const index = inspector.gateIndex;
                if (!index || index.projectId !== handoff.projectId ||
                    index.phases.find(phase => phase.id === handoff.checkpointId)?.planningLock?.approvalId !==
                        handoff.phase.lockApprovalId)
                    throw new Error('Phase planning lock changed. Prepare Work again.');
                const review = await roadmap.previewPhaseWork(handoff.workspace, index.projectId, index.revision,
                    handoff.checkpointId, links);
                if (planning.prepareWorkContext !== handoff || inspector.gateIndex?.revision !== review.revision)
                    throw new Error('Phase Work preview changed. Prepare Work again.');
                const accepted = await new ConfirmDialog({ title: 'Review Phase Work coverage',
                    msg: `${review.items.map(item => `${item.title} (${item.id}) → ${item.criterionIds.join(', ')}\nAcceptance: ${item.acceptanceCriteria.join('; ')}\nValidation: ${item.validationTargets.join('; ')}`).join('\n\n')}\n\nThis records links only. Architecture approval, Work grant, Run and promotion remain separate.`,
                    ok: 'Approve links', cancel: 'Cancel' }).open();
                if (!accepted) return 'Phase Work links were not applied.';
                const result = await roadmap.applyPhaseWork(handoff.workspace, review, true, 'owner');
                inspector.setSnapshot(handoff.workspace, result as unknown as RoadmapIndex);
                return `Linked ${review.items.length} WorkItems to locked Phase ${handoff.title}. No Work started.`;
            }) })).inSingletonScope();
    bind(WidgetFactory).toDynamicValue(context => ({ id: ROADMAP_CANVAS_ID, createWidget: () =>
        new RoadmapCanvasWidget(context.container.get<RoadmapService>('RoadmapService'), context.container.get(WorkspaceService),
            context.container.get(RoadmapInspectorModel),
            (id, workspace) => openMind(context, id, workspace), workspace => {
                const chats = new Map<string, string>();
                const widgets = context.container.get(WidgetManager);
                const openChats = [...widgets.getWidgets(CHAT_PANEL_ID),
                    ...(['left', 'right'] as const).map(side => widgets.tryGetWidget(chatLauncherIds[side]))]
                    .filter(Boolean) as ChatPanelWidget[];
                for (const widget of openChats) {
                    if (widget.moduleKind !== 'chat' || widget.controller.workspace !== workspace || !widget.controller.chat) continue;
                    chats.set(widget.controller.chat.id, widget.controller.chat.title);
                }
                return [...chats].map(([id, title]) => ({ id, title }));
            }, context.container.get(StorageService), async () => {
                await context.container.get(CommandRegistry).executeCommand('dope.work.openPromptStack');
            }, async (workspace, path) => {
                await open(context.container.get(OpenerService), new URI(workspace).resolve(path));
            }, async (uri, chatId, proposalId, ids, decision) => {
                const widgets = context.container.get(WidgetManager);
                const matches = [...widgets.getWidgets(CHAT_PANEL_ID),
                    ...(['left', 'right'] as const).map(side => widgets.tryGetWidget(chatLauncherIds[side]))]
                    .filter(Boolean) as ChatPanelWidget[];
                const chat = matches.find(widget => widget.moduleKind === 'chat' &&
                    widget.controller.workspace === uri && widget.controller.chatId === chatId &&
                    widget.controller.planningProposal?.id === proposalId);
                if (!chat) throw new Error('Original Chat proposal is unavailable; return to Chat');
                await chat.controller.reviewNativeRoadmap(ids, decision);
                const review = chat.controller.nativeRoadmapReview;
                if (!review || review.proposalId !== proposalId || review.decision !== decision ||
                    JSON.stringify(review.ids) !== JSON.stringify(ids))
                    return { error: chat.controller.planningProposalError ?? 'Roadmap subset review failed' };
                await chat.controller.decideNativeRoadmap();
                if (chat.controller.nativeRoadmapReview)
                    return { error: 'Roadmap decision did not complete' };
                return { proposal: chat.controller.planningProposal,
                    ...(chat.controller.planningProposalError?.startsWith('Roadmap decision was not applied:') ?
                        { error: chat.controller.planningProposalError } : {}) };
            }, async (uri, chatId, proposalId, operationId, entityId, field, value) => {
                const widgets = context.container.get(WidgetManager);
                const matches = [...widgets.getWidgets(CHAT_PANEL_ID),
                    ...(['left', 'right'] as const).map(side => widgets.tryGetWidget(chatLauncherIds[side]))]
                    .filter(Boolean) as ChatPanelWidget[];
                const chat = matches.find(widget => widget.moduleKind === 'chat' &&
                    widget.controller.workspace === uri && widget.controller.chatId === chatId &&
                    widget.controller.planningProposal?.id === proposalId);
                if (!chat) throw new Error('Original Chat proposal is unavailable; return to Chat');
                return chat.controller.reviseNativeRoadmap(operationId, entityId, field, value);
            }, async uri => {
                const widgets = context.container.get(WidgetManager);
                const matches = [...widgets.getWidgets(CHAT_PANEL_ID),
                    ...(['left', 'right'] as const).map(side => widgets.tryGetWidget(chatLauncherIds[side]))]
                    .filter(Boolean) as ChatPanelWidget[];
                for (const chat of matches) if (chat.moduleKind === 'chat' &&
                    chat.controller.workspace === uri && chat.controller.running &&
                    (chat.controller.roadmapStage || chat.controller.stream || chat.controller.toolProgress)) {
                    try {
                        const stage = await chat.controller.rehydrateRoadmapStage();
                        if (stage) return stage;
                    } catch { /* Another Chat's invalid lease cannot hide the active owner. */ }
                }
                return undefined;
            }, async (project, runId) => {
                const widget = await openChatPanel<ChatPanelWidget>('center', options =>
                    context.container.get(WidgetManager).getOrCreateWidget<ChatPanelWidget>(
                        CHAT_PANEL_ID, options), context.container.get(ApplicationShell), 'work');
                await widget.selectWorkLauncher({ kind: 'run', id: runId });
                if (widget.panel.workspace !== project)
                    throw new Error('Saved Work belongs to a different project');
            }, context.container.get(AgentRuntimeService)) })).inSingletonScope();
    // Saved pre-overlay workbench layouts may restore this sidebar. It shares the model but cannot edit.
    bind(WidgetFactory).toDynamicValue(context => ({ id: ROADMAP_INSPECTOR_ID, createWidget: () =>
        new RoadmapInspectorWidget(context.container.get(RoadmapInspectorModel), false) })).inSingletonScope();
    bind(WidgetFactory).toDynamicValue(context => ({ id: SOFTWARE_MAP_REVIEW_ID, createWidget: () =>
        new SoftwareMapReviewWidget(context.container.get(SoftwareMapController), context.container.get(WorkspaceService),
            context.container.get(OpenerService), () => context.container.get(AICenterContribution).openFromSoftwareMapReview()) })).inSingletonScope();
    bind(WidgetFactory).toDynamicValue(context => ({ id: PROJECT_MIND_ID, createWidget: () => new ProjectMindWidget(
        () => context.container.get(ProjectMindService) as ProjectMindService & RpcServer<ProjectMindClient>,
        context.container.get(WorkspaceService), context.container.get(FileService), context.container.get(OpenerService)
    ) })).inSingletonScope();
    const createChatWidget = (context: { container: import('@theia/core/shared/inversify').interfaces.Context['container'] }, options: ChatPanelOptions) =>
        new ChatPanelWidget(() => ServiceConnectionProvider.createProxy<ChatService & RpcServer<ChatClient>>(
            context.container, `${chatServicePath}/${options.instanceId}`),
            context.container.get(WorkspaceService), context.container.get(ApplicationShell),
            context.container.get(ChatOpenOwners), context.container.get(WorkOpenOwners), options,
            context.container.get<MarkdownRenderer>(CoreMarkdownRenderer),
            context.container.get(ModelConnectionsService), context.container.get(EditorManager),
            context.container.get(SoftwareMapController), context.container.get(AICenterContribution), modelInventoryChanged.event,
            context.container.get(AgentRuntimeService), context.container.get(AIRegistryService),
            context.container.get(AIRolePolicyService),
            context.container.get(ChatPlanningSelection), async (project, path, promptText, isCurrent) => {
                const bytes = new TextEncoder().encode(promptText);
                const digest = await crypto.subtle.digest('SHA-256', bytes);
                const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
                const source = await context.container.get<RoadmapService>('RoadmapService')
                    .resolvePromptSource(project, path, fingerprint);
                if (!isCurrent()) throw new Error('Work selection changed. Select the prompt again.');
                await open(context.container.get(OpenerService), new URI(source));
            }, context.container.get(ConnectionStatusService), async (projectUri, projectId, chatId, revision) => {
                const roadmap = context.container.get<RoadmapService>('RoadmapService');
                const index = await roadmap.read(projectUri);
                if (index.projectId !== projectId || index.revision !== 0)
                    throw new Error('Roadmap project or canonical revision changed');
                const drafts = await roadmap.recoverDrafts(projectUri);
                if (!drafts.some(item => item.chatId === chatId && item.draft.revision === revision))
                    throw new Error('Accepted draft is unavailable for this Chat and project');
                const widget = await context.container.get(WidgetManager)
                    .getOrCreateWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID);
                await widget.revealAcceptedChatDraft(projectUri, projectId, chatId, revision);
                const roots = await context.container.get(WorkspaceService).roots;
                if (roots.length !== 1 || roots[0].resource.toString() !== projectUri)
                    throw new Error('Project changed before Roadmap editor navigation');
                await context.container.get(CommandRegistry).executeCommand('dope.roadmap.open');
            }, context.container.get<FileDialogService>(FileDialogService), context.container.get(FileService),
            async (projectUri, chatId, proposal, isCurrent, activate = true) => {
                const roots = await context.container.get(WorkspaceService).roots;
                if (!isCurrent() || roots.length !== 1 || roots[0].resource.toString() !== projectUri)
                    throw new Error('Project or Chat changed before Roadmap preview');
                const widgets = context.container.get(WidgetManager);
                const widget = activate ? await widgets.getOrCreateWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID) :
                    widgets.tryGetWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID);
                if (!widget || !isCurrent()) throw new Error('Active Roadmap editor changed before preview');
                await widget.presentChatProposal(projectUri, chatId, proposal);
                if (!isCurrent()) {
                    await widget.clearChatProposal(projectUri, chatId, proposal.id);
                    throw new Error('Chat proposal changed before Roadmap preview');
                }
                if (activate) await context.container.get(CommandRegistry).executeCommand('dope.roadmap.open');
            }, async (projectUri, chatId, proposalId, accepted, changedIds) => {
                const widget = await context.container.get(WidgetManager).getWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID);
                await widget?.clearChatProposal(projectUri, chatId, proposalId, accepted, changedIds);
            }, {
                available: projectUri => !!context.container.get(WidgetManager)
                    .tryGetWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID)?.canPickContext(projectUri),
                active: () => {
                    const widget = context.container.get(WidgetManager)
                        .tryGetWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID);
                    return !!widget && widget.isVisible &&
                        context.container.get(ApplicationShell).getCurrentWidget('main') === widget;
                },
                begin: projectUri => {
                    const widget = context.container.get(WidgetManager)
                        .tryGetWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID);
                    if (!widget?.canPickContext(projectUri))
                        throw new Error('Open Chat and the same project Roadmap side by side first');
                    return widget.beginContextPicker(projectUri);
                }
            }, (event, workspace) => {
                const widget = context.container.get(WidgetManager).tryGetWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID);
                if (widget) widget.receiveChatStage(workspace, event,
                    context.container.get(ApplicationShell).getCurrentWidget('main') === widget);
            }, async (uri, readLatest) => {
                const roots = await context.container.get(WorkspaceService).roots;
                if (roots.length !== 1 || roots[0].resource.toString() !== uri)
                    throw new Error('Project changed before Roadmap navigation');
                await context.container.get(CommandRegistry).executeCommand('dope.roadmap.open');
                const latestRoots = await context.container.get(WorkspaceService).roots;
                if (latestRoots.length !== 1 || latestRoots[0].resource.toString() !== uri)
                    throw new Error('Project changed before Roadmap preview');
                const widget = await context.container.get(WidgetManager)
                    .getOrCreateWidget<RoadmapCanvasWidget>(ROADMAP_CANVAS_ID);
                const snapshot = await readLatest();
                await widget.presentLiveChatStage(uri, { projectHandle: '', kind: 'roadmap-stage',
                    chatId: snapshot.chatId, messageId: snapshot.turnId, snapshot });
            }, async (uri, owner, proposalId, digest, paths) => {
                const roots = await context.container.get(WorkspaceService).roots;
                if (roots.length !== 1 || roots[0].resource.toString() !== uri || owner.workspace !== uri)
                    throw new Error('Project changed before Documents review');
                return checkedDocumentationHandoff(owner, uri, proposalId, digest, async candidate => {
                    if (!paths.length) throw new Error('No proposal files are available');
                    const tabs = context.container.get(ProposalDocumentTabs);
                    let firstId: string | undefined;
                    for (const path of paths) {
                        if (owner.workspace !== uri || !owner.currentDocumentationProposal(proposalId, digest))
                            throw new Error('Documentation proposal changed during navigation');
                        const tab = await tabs.open(candidate, path);
                        firstId ??= tab.id;
                    }
                    if (firstId) await context.container.get(ApplicationShell).activateWidget(firstId);
                });
            }, (proposal, status) => context.container.get(ProposalDocumentTabs).syncStatus(proposal, status),
            async (uri, owner, proposalId, digest, paths) => {
                const roots = await context.container.get(WorkspaceService).roots;
                if (roots.length !== 1 || roots[0].resource.toString() !== uri || owner.workspace !== uri)
                    throw new Error('Project changed before prompt review');
                const candidate = await owner.inspectPromptStackProposal(proposalId, digest);
                if (candidate.status !== 'applicable' || !paths.length ||
                    paths.length > candidate.proposal.files.length ||
                    paths.some((path, index) => candidate.proposal.files.findIndex(file => file.path === path) < 0 ||
                        paths.indexOf(path) !== index))
                    throw new Error('Exact pending prompt files are unavailable');
                const tabs = context.container.get(ProposalDocumentTabs);
                let firstId: string | undefined;
                for (const path of paths) {
                    if (owner.workspace !== uri || !owner.currentPromptStackProposal(proposalId, digest))
                        throw new Error('Prompt proposal changed during navigation');
                    const tab = await tabs.openPrompt(candidate.proposal, path, 'pending');
                    firstId ??= tab.id;
                }
                if (firstId) await context.container.get(ApplicationShell).activateWidget(firstId);
            }, (proposal, status) => context.container.get(ProposalDocumentTabs).syncPromptStatus(proposal, status),
            async (uri, owner, progress, paths) => {
                const roots = await context.container.get(WorkspaceService).roots;
                const current = () => owner.workspace === uri && owner.chat?.messages.some(message =>
                    message.role === 'assistant' && message.proposalProgress?.proposalId === progress.proposalId &&
                    message.proposalProgress.revision === progress.revision &&
                    message.proposalProgress.state === progress.state);
                if (!current() || roots.length !== 1 || roots[0].resource.toString() !== uri ||
                    decodeURIComponent(new URL(uri).pathname) !== progress.root ||
                    !paths.length || paths.length > progress.targets.length ||
                    paths.some((path, index) => !progress.targets.some(target => target.path === path &&
                        !!target.proposed && !target.truncated) ||
                        paths.indexOf(path) !== index))
                    throw new Error('Exact provisional files are unavailable for this project');
                const tabs = context.container.get(ProposalDocumentTabs);
                let firstId: string | undefined;
                for (const path of paths) {
                    const currentRoots = await context.container.get(WorkspaceService).roots;
                    if (!current() || currentRoots.length !== 1 || currentRoots[0].resource.toString() !== uri)
                        throw new Error('Project changed during provisional navigation');
                    const tab = await tabs.openStaged(progress, path);
                    firstId ??= tab.id;
                }
                if (firstId) await context.container.get(ApplicationShell).activateWidget(firstId);
            }, progress => context.container.get(ProposalDocumentTabs).syncStaged(progress),
            async (project, path) => {
                const roots = await context.container.get(WorkspaceService).roots;
                if (roots.length !== 1 || roots[0].resource.toString() !== project ||
                    path.startsWith('/') || path.split('/').some(part => !part || part === '.' || part === '..'))
                    throw new Error('Work Git diff belongs to a different project');
                const file = new URI(project).resolve(path);
                const original = file.withScheme('git').withQuery(JSON.stringify({ path: file.path.fsPath(), ref: 'HEAD' }));
                await context.container.get(EditorManager).open(DiffUris.encode(original, file, `${path} (Git Diff)`));
            }, context.container.get(VoiceService));
    bind(WidgetFactory).toDynamicValue(context => ({ id: CHAT_PANEL_ID, createWidget: (options: ChatPanelOptions) =>
        createChatWidget(context, options) })).inSingletonScope();
    for (const side of ['left', 'right'] as const) bind(WidgetFactory).toDynamicValue(context => ({
        id: chatLauncherIds[side], createWidget: () => createChatWidget(context, chatLauncherOptions[side])
    })).inSingletonScope();
    for (const side of ['left', 'right'] as const) bind(WidgetFactory).toDynamicValue(context => ({
        id: workLauncherIds[side], createWidget: () => createChatWidget(context, workLauncherOptions[side])
    })).inSingletonScope();
    rebind(WindowTitleService).to(DopeWindowTitleService).inSingletonScope();
});
