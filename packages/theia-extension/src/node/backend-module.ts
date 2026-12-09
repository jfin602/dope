import { ContainerModule } from '@theia/core/shared/inversify';
import { randomUUID } from 'node:crypto';
import { ConnectionHandler, RpcConnectionHandler } from '@theia/core/lib/common';
import { NoteClient, noteServicePath } from '@dope/contracts/lib/note-service';
import { NoteBackend } from './note-backend';
import { NoteStore } from './note-store';
import { ProjectMindClient, projectMindServicePath } from '@dope/contracts/lib/project-mind-service';
import { ProjectMindStore } from '@dope/project-intelligence/lib/node/project-mind-store';
import { ProjectMindBackend } from './project-mind-backend';
import { softwareMapServicePath } from '@dope/software-map';
import type { SoftwareMapClient } from '@dope/software-map';
import { SoftwareMapIndex } from '@dope/code-analysis/lib/node/software-map-index';
import { TypeScriptAnalyzer } from '@dope/code-analysis-typescript';
import { SoftwareMapBackend } from './software-map-backend';
import { visualPlanningServicePath } from '@dope/visual-planning/lib/service';
import { PlanningStore } from '@dope/visual-planning/lib/node/planning-store';
import { VisualPlanningBackend } from './visual-planning-backend';
import { ChatRepository } from '@dope/chat/lib/node';
import { chatServicePath, type ChatClient } from '@dope/chat/lib/service';
import { ChatBackend } from './chat-backend';
import { ChatContextComposer } from './chat-context-composer';
import { ChatProjectGrounder } from './chat-project-grounder';
import { modelConnectionsServicePath, type ModelConnectionsClient } from '@dope/contracts/lib/model-connections-service';
import { ModelConnectionsBackend, ModelConnectionsRegistry } from './model-connections';
import { voiceServicePath } from '@dope/contracts/lib/voice-service';
import { VoiceBackend } from './voice-backend';
import { aiRegistryServicePath, type AIRegistryClient } from '@dope/contracts/lib/ai-registry-service';
import { AIRegistryStore } from './ai-registry-store';
import { MCPServerRegistryStore } from './mcp-server-registry-store';
import { MCPServerRegistryBackend } from './mcp-server-registry-backend';
import { mcpServerRegistryServicePath, type MCPServerRegistryClient } from '@dope/contracts/lib/mcp-server-registry-service';
import { MCPProjectPreferencesStore } from './mcp-project-preferences-store';
import { MCPProjectActivationBackend } from './mcp-project-activation-backend';
import { mcpProjectActivationServicePath, type MCPProjectActivationClient } from '@dope/contracts/lib/mcp-project-activation-service';
import { AIRolePolicyStore } from './ai-role-policy-store';
import { AIRoleRoutingService } from './ai-role-routing';
import { AIRolePolicyBackend } from './ai-role-policy-backend';
import { aiRolePolicyServicePath, type AIRolePolicyClient } from '@dope/contracts/lib/ai-role-policy-service';
import { AIInventoryController, AIRegistryBackend } from './ai-registry-backend';
import { aiCredentialServicePath, type AICredentialClient } from '@dope/contracts/lib/ai-credential-service';
import { AICredentialManager } from './ai-credential-manager';
import { AICredentialBackend } from './ai-credential-backend';
import { codexAuthServicePath } from '@dope/contracts/lib/codex-auth-service';
import { CodexAuthManager } from './codex-auth-manager';
import { CodexAppServer } from './codex-app-server';
import { BackendApplicationContribution } from '@theia/core/lib/node/backend-application';
import { CodexAuthBackend } from './codex-auth-backend';
import { AgentStore } from '@dope/agent-core/lib/node/agent-store';
import { ChangeLockAuthority } from '@dope/agent-core/lib/node/change-lock-authority';
import { changeLockExplorerServicePath } from '../change-lock-explorer-service';
import { ChangeLockExplorerBackend } from './change-lock-explorer-backend';
import { agentRuntimeServicePath, type AgentRuntimeClient } from '@dope/contracts/lib/agent-runtime-service';
import { AgentRuntimeBackend } from './agent-runtime-backend';
import { AgentExecutionRuntime } from './agent-execution-runtime';
import { CodexAgentExecutionAdapter } from './codex-agent-execution';
import { PiWorkExecutionAdapter } from './pi-work-execution';
import { WorkMCPObservationAuthority } from './mcp-work-observation';
import { PiRuntimeFactory } from './pi-runtime-host';
import { InferenceAdmission } from './inference-admission';
import { LocalAgentCapabilityProbe } from './local-agent-capability';
import { LocalToolTurnTransport } from './local-tool-turn';
import { PiModelBridge } from './pi-model-bridge';
import type { AgentExecutionAdapter } from '@dope/agent-core';
import { historyServicePath, historyFocusServicePath, historyPlanningServicePath } from '@dope/contracts/lib/history-service';
import { HistoryBackend } from './history-backend';
import { RoadmapStore } from '@dope/project-intelligence/lib/node/roadmap-store';
import { RoadmapGreenfield } from '@dope/project-intelligence/lib/node/roadmap-greenfield';
import { RoadmapLinkedObserver } from '@dope/project-intelligence/lib/node/roadmap-linked-observer';
import { RoadmapOwnerLinks } from '@dope/project-intelligence/lib/node/roadmap-owner-links';
import { readRoadmapProjection } from '@dope/project-intelligence/lib/node/roadmap-projection-reader';
import { discoverRoadmapCandidates, previewRoadmapImport } from '@dope/project-intelligence/lib/node/roadmap-import';
import { discoverRoadmapTaskStacks } from '@dope/agent-core/lib/node/roadmap-task-discovery';
import { resolveRoadmapPromptSource } from './roadmap-prompt-open';
import { roadmapServicePath, type RoadmapClient, type RoadmapService } from '../roadmap-service';
import { readPhaseFocusEvidence } from './phase-focus-evidence';
import { roadmapPhaseNumber } from '@dope/project-intelligence/lib/roadmap-phase-association';
import { createRoadmapActionRuntime } from './roadmap-action-runtime';
import { RoadmapPlanningLinks } from './roadmap-planning-links';

export default new ContainerModule((bind, _unbind, _isBound, rebind) => {
    bind(InferenceAdmission).toSelf().inSingletonScope();
    bind(PiRuntimeFactory).toDynamicValue(context => new PiRuntimeFactory(
        context.container.get(InferenceAdmission))).inSingletonScope();
    bind(VoiceBackend).toDynamicValue(context => new VoiceBackend(undefined, fetch,
        context.container.get(InferenceAdmission))).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler(voiceServicePath,
        () => context.container.get(VoiceBackend))).inSingletonScope();
    bind(PiModelBridge).toDynamicValue(context => {
        const inventory = context.container.get(AIInventoryController);
        const credentials = context.container.get(AICredentialManager);
        return new PiModelBridge({ inventory: () => inventory.inventory(),
            refreshModels: id => inventory.refreshModels(id),
            credential: id => credentials.readForExecution(id),
            verifyLocalAgentExecution: (id, modelId) => inventory.verifyLocalAgentExecution(id, modelId) },
            context.container.get(InferenceAdmission));
    }).inSingletonScope();
    bind(BackendApplicationContribution).toDynamicValue(context => ({
        onStop: () => {
            context.container.get(PiRuntimeFactory).dispose();
            context.container.get(InferenceAdmission).dispose();
        }
    })).inSingletonScope();
    bind(NoteStore).toSelf().inSingletonScope();
    bind(ProjectMindStore).toSelf().inSingletonScope();
    bind(AgentStore).toSelf().inSingletonScope();
    bind(ChangeLockAuthority).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler(changeLockExplorerServicePath,
        () => new ChangeLockExplorerBackend(context.container.get(ChangeLockAuthority)))).inSingletonScope();
    bind(CodexAgentExecutionAdapter).toDynamicValue(context => new CodexAgentExecutionAdapter(
        context.container.get(CodexAuthManager), {}, context.container.get(InferenceAdmission))).inSingletonScope();
    bind(WorkMCPObservationAuthority).toDynamicValue(context => new WorkMCPObservationAuthority(
        context.container.get(MCPServerRegistryStore), context.container.get(MCPProjectPreferencesStore))).inSingletonScope();
    bind(AgentExecutionRuntime).toDynamicValue(context => {
        const inventory = context.container.get(AIInventoryController);
        let runtime!: AgentExecutionRuntime;
        const local = new PiWorkExecutionAdapter(context.container.get(PiModelBridge),
            context.container.get(PiRuntimeFactory), request => runtime.localWorkspace(request),
            request => runtime.localCommands(request), context.container.get(WorkMCPObservationAuthority),
            request => runtime.localDirect(request));
        runtime = new AgentExecutionRuntime(context.container.get(AgentStore),
            context.container.get(AIRoleRoutingService), inventory,
            new Map<string, AgentExecutionAdapter>([
                ['codex', context.container.get(CodexAgentExecutionAdapter)], ['local', local]]),
            undefined, undefined, context.container.get(SoftwareMapIndex), undefined,
            context.container.get(PlanningStore), context.container.get(RoadmapStore));
        return runtime;
    }).inSingletonScope();
    bind(BackendApplicationContribution).toDynamicValue(context => ({
        onStop: () => context.container.get(AgentExecutionRuntime).dispose()
    })).inSingletonScope();
    bind(SoftwareMapIndex).toDynamicValue(() => new SoftwareMapIndex(new TypeScriptAnalyzer())).inSingletonScope();
    bind(PlanningStore).toSelf().inSingletonScope();
    bind(RoadmapStore).toDynamicValue(context => new RoadmapStore((root, paths, effect) =>
        context.container.get(ChangeLockAuthority).withMutation(root, paths, effect))).inSingletonScope();
    bind(RoadmapGreenfield).toDynamicValue(context => new RoadmapGreenfield(context.container.get(RoadmapStore))).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<RoadmapClient>(
        roadmapServicePath, client => {
            const { actions, dispose } = createRoadmapActionRuntime(context.container.get(RoadmapStore),
                () => new VisualPlanningBackend(context.container.get(PlanningStore), context.container.get(SoftwareMapIndex)),
                'developer');
            const handles = new Set<string>();
            const store = context.container.get(RoadmapStore);
            const greenfield = context.container.get(RoadmapGreenfield);
            const draftHandles = new Set<string>();
            const observer = new RoadmapLinkedObserver(root => store.read(root),
                (root, projectId) => client.notifyLinkedDocumentChanged(root, projectId));
            const off = store.onChange(change => {
                client.notifyRoadmapChanged(change);
                // Sync settles without a new canonical revision. Refresh the linked
                // status even when no source-file change can wake the observer.
                if (!change.changedIds.length) client.notifyLinkedDocumentChanged(change.root, change.projectId);
            });
            const offDraft = greenfield.onChange(change => client.notifyDraftChanged(change));
            const offAgent = context.container.get(AgentStore).onChange((root, change) => {
                if (change.kind === 'sequence' || change.kind === 'run' || change.kind === 'task')
                    client.notifyPhaseFocusEvidenceChanged(root);
            });
            client.onDidCloseConnection(() => { off(); offDraft(); offAgent(); observer.dispose(); for (const handle of handles) actions.detach(handle);
                dispose(); });
            const phasePlanning = async (root: string, links: import('@dope/project-intelligence/lib/node/roadmap-gate-domain').PhaseWorkLink[]) => {
                const service = new VisualPlanningBackend(context.container.get(PlanningStore), context.container.get(SoftwareMapIndex));
                try {
                    const resolver = new RoadmapPlanningLinks(root, service);
                    for (const link of links) if (!await resolver.resolvePhaseWork(root, link))
                        throw new Error(`WorkItem ${link.workItemId} has a stale or foreign Planning/Physical Map basis`);
                    return context.container.get(PlanningStore).read(root);
                } finally { service.dispose(); }
            };
            const backend: RoadmapService = {
                previewPhaseCoverage: async (uri, projectId, revision, phaseId) =>
                    store.previewPhaseCoverage(await context.container.get(PlanningStore).root(uri),
                        projectId, revision, phaseId),
                approvePhaseCoverage: async (uri, review, approved, reviewerId) =>
                    store.approvePhaseCoverage(await context.container.get(PlanningStore).root(uri),
                        review, approved, reviewerId),
                previewFinishPlanning: async (uri, projectId, revision, phaseId) =>
                    store.previewFinishPlanning(await context.container.get(PlanningStore).root(uri),
                        projectId, revision, phaseId),
                finishPlanning: async (uri, preview, approved, reviewerId) =>
                    store.finishPlanning(await context.container.get(PlanningStore).root(uri),
                        preview, approved, reviewerId),
                previewPhaseWork: async (uri, projectId, revision, phaseId, links) => {
                    const root = await context.container.get(PlanningStore).root(uri);
                    return store.previewPhaseWork(root, projectId, revision, phaseId, links,
                        () => phasePlanning(root, links));
                },
                applyPhaseWork: async (uri, review, approved, reviewerId) => {
                    const root = await context.container.get(PlanningStore).root(uri);
                    return store.applyPhaseWork(root, review, approved, reviewerId,
                        () => phasePlanning(root, review.links));
                },
                previewPhaseAmendment: async (uri, projectId, revision, phaseId, operations, reviewerId) =>
                    store.previewPhaseAmendment(await context.container.get(PlanningStore).root(uri),
                        projectId, revision, phaseId, operations, reviewerId),
                applyPhaseAmendment: async (uri, review, approved, reviewerId) =>
                    store.applyPhaseAmendment(await context.container.get(PlanningStore).root(uri),
                        review, approved, reviewerId, 'developer'),
                manageRoadmap: async (uri, revision, projectId, action) => {
                    const root = await context.container.get(PlanningStore).root(uri);
                    await greenfield.ensureRestored(root);
                    const result = await store.manageGateIndex(root, revision, projectId, action);
                    await greenfield.retire(root);
                    await observer.observe(root);
                    return result;
                },
                beginDraft: async uri => { const result = await greenfield.begin(await context.container.get(PlanningStore).root(uri));
                    draftHandles.add(result.handle); return result; },
                recoverDrafts: async uri => {
                    const root = await context.container.get(PlanningStore).root(uri);
                    const restored = await greenfield.list(root);
                    const chats = new Set((await context.container.get(ChatRepository).read(root)).chats.map(chat => chat.id));
                    for (const item of restored) if (!item.chatId || chats.has(item.chatId)) draftHandles.add(item.handle);
                    return restored.filter(item => !item.chatId || chats.has(item.chatId));
                },
                listImplementationPlans: async uri => greenfield.listImplementationPlans(
                    await context.container.get(PlanningStore).root(uri)),
                editDraft: async (handle, revision, action) => {
                    if (!draftHandles.has(handle)) throw new Error('Unknown draft'); return greenfield.edit(handle, revision, action);
                },
                previewDraftEdit: async (handle, revision, action) => {
                    if (!draftHandles.has(handle)) throw new Error('Unknown draft'); return greenfield.previewEdit(handle, revision, action);
                },
                applyDraftEdit: async (handle, preview, approved) => {
                    if (!draftHandles.has(handle)) throw new Error('Unknown draft'); return greenfield.applyEdit(handle, preview, approved);
                },
                undoDraftEdit: async (handle, revision) => {
                    if (!draftHandles.has(handle)) throw new Error('Unknown draft'); return greenfield.undoEdit(handle, revision);
                },
                redoDraftEdit: async (handle, revision) => {
                    if (!draftHandles.has(handle)) throw new Error('Unknown draft'); return greenfield.redoEdit(handle, revision);
                },
                readDraft: async handle => {
                    if (!draftHandles.has(handle)) throw new Error('Unknown draft'); return greenfield.read(handle);
                },
                previewDraft: async (handle, path) => {
                    if (!draftHandles.has(handle)) throw new Error('Unknown draft'); return greenfield.preview(handle, path);
                },
                acceptDraft: async (handle, preview, approved) => {
                    if (!draftHandles.has(handle)) throw new Error('Unknown draft');
                    const result = await greenfield.accept(handle, preview, approved); draftHandles.delete(handle); return result;
                },
                cancelDraft: async handle => { if (draftHandles.has(handle)) { greenfield.cancel(handle); draftHandles.delete(handle); } },
                bindDraftChat: async (uri, handle, chatId) => {
                    if (!draftHandles.has(handle)) throw new Error('Unknown draft');
                    const root = await context.container.get(PlanningStore).root(uri);
                    if (!chatId) { greenfield.unbindChat(root, handle); return; }
                    const chat = (await context.container.get(ChatRepository).read(root)).chats.find(item => item.id === chatId);
                    if (!chat) throw new Error('Saved Chat not found in project');
                    greenfield.bindChat(root, handle, chatId);
                },
                read: async (uri) => context.container.get(RoadmapStore).read(await context.container.get(PlanningStore).root(uri)),
                initializeRevisionArchive: async (uri, projectId) => store.initializeRevisionArchive(
                    await context.container.get(PlanningStore).root(uri), projectId),
                listRevisions: async (uri, projectId, before, limit) => store.listRevisions(
                    await context.container.get(PlanningStore).root(uri), projectId, before, limit),
                fetchRevision: async (uri, projectId, revision) => store.fetchRevision(
                    await context.container.get(PlanningStore).root(uri), projectId, revision),
                previewRestore: async (uri, projectId, revision) => store.previewRestore(
                    await context.container.get(PlanningStore).root(uri), projectId, revision),
                applyRestore: async (uri, preview, approved) => store.applyRestore(
                    await context.container.get(PlanningStore).root(uri), preview, approved, 'developer'),
                readProjection: async (uri, presentation = {}) => {
                    const root = await context.container.get(PlanningStore).root(uri);
                    const owners = await new RoadmapOwnerLinks().list(root);
                    return readRoadmapProjection(store, root, owners, presentation);
                },
                owners: async (uri) => new RoadmapOwnerLinks().list(await context.container.get(PlanningStore).root(uri)),
                discoverTasks: async (uri) => {
                    const root = await context.container.get(PlanningStore).root(uri);
                    try { return await discoverRoadmapTaskStacks(root); }
                    catch (error) {
                        if (error instanceof Error && error.message.startsWith('Tasks folder not found:')) return [];
                        throw error;
                    }
                },
                phaseFocusEvidence: async (uri, expectedProjectId, phaseId) => {
                    const root = await context.container.get(PlanningStore).root(uri);
                    const index = await store.read(root);
                    if (index.projectId !== expectedProjectId || index.projectRoot !== root)
                        throw new Error('Phase Focus project identity changed');
                    const phase = index.checkpoints.find(item => item.id === phaseId && item.kind === 'phase');
                    const number = phase && roadmapPhaseNumber(phase.title);
                    if (number === undefined) throw new Error('Phase Focus phase changed');
                    const stacks = await discoverRoadmapTaskStacks(root).catch(error => {
                        if (error instanceof Error && error.message.startsWith('Tasks folder not found:')) return [];
                        throw error;
                    });
                    return readPhaseFocusEvidence(root, index, stacks.filter(item => item.phase === number),
                        context.container.get(AgentStore));
                },
                resolvePromptSource: async (uri, path, fingerprint) => resolveRoadmapPromptSource(
                    await context.container.get(PlanningStore).root(uri), path, fingerprint),
                discoverImports: async uri => discoverRoadmapCandidates(await context.container.get(PlanningStore).root(uri)),
                previewImport: async (uri, path) => previewRoadmapImport(await context.container.get(PlanningStore).root(uri), path),
                acceptGateImport: async (uri, revision, projectId, importPreview) => context.container.get(RoadmapStore)
                    .acceptGateImport(await context.container.get(PlanningStore).root(uri), revision,
                        projectId === 'uninitialized' ? randomUUID() : projectId, importPreview),
                previewRoadmapPublication: async (uri, path) => store.previewRoadmapPublication(
                    await context.container.get(PlanningStore).root(uri), path),
                applyRoadmapPublication: async (uri, preview, approved) => store.applyRoadmapPublication(
                    await context.container.get(PlanningStore).root(uri), preview, approved, 'developer'),
                recoverRoadmapPublication: async uri => store.recoverRoadmapPublication(
                    await context.container.get(PlanningStore).root(uri)),
                recoverAutoSync: async uri => store.recoverAutoSync(
                    await context.container.get(PlanningStore).root(uri)),
                previewAutoSyncReconciliation: async uri => store.previewAutoSyncReconciliation(
                    await context.container.get(PlanningStore).root(uri)),
                applyAutoSyncReconciliation: async (uri, preview, approved) => store.applyAutoSyncReconciliation(
                    await context.container.get(PlanningStore).root(uri), preview, approved),
                previewExistingRoadmapLink: async (uri, path) => store.previewExistingRoadmapLink(
                    await context.container.get(PlanningStore).root(uri), path),
                applyExistingRoadmapLink: async (uri, preview, approved) => store.applyExistingRoadmapLink(
                    await context.container.get(PlanningStore).root(uri), preview, approved),
                previewGateDocumentPatch: async (uri, edit) => store.previewGateDocumentPatch(
                    await context.container.get(PlanningStore).root(uri), edit),
                publishGateDocumentPatch: async (uri, preview, approved) => store.publishGateDocumentPatch(
                    await context.container.get(PlanningStore).root(uri), preview, approved, 'developer'),
                previewGateDocumentSync: async uri => store.previewGateDocumentSync(
                    await context.container.get(PlanningStore).root(uri)),
                applyGateDocumentSync: async (uri, preview, approved) => store.applyGateDocumentSync(
                    await context.container.get(PlanningStore).root(uri), preview, approved),
                previewGateRelink: async (uri, path) => store.previewGateRelink(
                    await context.container.get(PlanningStore).root(uri), path),
                applyGateRelink: async (uri, preview, approved) => {
                    const root = await context.container.get(PlanningStore).root(uri);
                    const result = await store.applyGateRelink(root, preview, approved);
                    if (approved) await observer.observe(root);
                    return result;
                },
                recoverGateDocumentPatch: async (uri, approved) => store.recoverGateDocumentPatch(
                    await context.container.get(PlanningStore).root(uri), approved),
                acceptImport: async (uri, revision, projectId, importPreview) => context.container.get(RoadmapStore)
                    .acceptImport(await context.container.get(PlanningStore).root(uri), revision, importPreview, projectId),
                previewReplacement: async (uri, path) => store.previewReplacement(
                    await context.container.get(PlanningStore).root(uri), path),
                applyReplacement: async (uri, preview, approved) => {
                    const root = await context.container.get(PlanningStore).root(uri);
                    const result = await store.applyReplacement(root, preview, approved);
                    if (approved) {
                        try { await observer.rebindIfObserving(root); }
                        catch {
                            client.notifyLinkedDocumentChanged(root, result.projectId);
                            throw new Error('Roadmap replacement committed, but linked observation failed; reopen the Roadmap to retry observation');
                        }
                        client.notifyLinkedDocumentChanged(root, result.projectId);
                    }
                    return result;
                },
                previewDocumentSync: async uri => context.container.get(RoadmapStore)
                    .previewDocumentSync(await context.container.get(PlanningStore).root(uri)),
                applyDocumentSync: async (uri, preview) => context.container.get(RoadmapStore)
                    .applyDocumentSync(await context.container.get(PlanningStore).root(uri), preview),
                previewPendingRecovery: async uri => context.container.get(RoadmapStore)
                    .previewPendingRecovery(await context.container.get(PlanningStore).root(uri)),
                applyPendingRecovery: async (uri, preview, approved) => context.container.get(RoadmapStore)
                    .applyPendingRecovery(await context.container.get(PlanningStore).root(uri), preview, approved),
                previewRelink: async (uri, path) => context.container.get(RoadmapStore)
                    .previewRelink(await context.container.get(PlanningStore).root(uri), path),
                applyRelink: async (uri, preview, approved) => context.container.get(RoadmapStore)
                    .applyRelink(await context.container.get(PlanningStore).root(uri), preview, approved),
                observeLinkedDocument: async uri => observer.observe(uri ? await context.container.get(PlanningStore).root(uri) : undefined),
                attach: async (uri) => {
                    const result = await actions.attach(await context.container.get(PlanningStore).root(uri));
                    handles.add(result.projectHandle);
                    return result;
                },
                detach: async (handle) => { actions.detach(handle); handles.delete(handle); },
                preview: request => actions.preview(request),
                apply: (request, token, approved) => actions.apply(request, token, approved),
                undo: request => actions.undoEligible(request),
                undoToken: (handle, ownerId) => Promise.resolve(actions.undoToken(handle, ownerId))
            };
            return backend;
        })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler(historyServicePath, client => {
        const backend = new HistoryBackend(context.container.get(PlanningStore),
            context.container.get(AIRoleRoutingService), context.container.get(ModelConnectionsRegistry));
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler(historyFocusServicePath, client => {
        const backend = new HistoryBackend(context.container.get(PlanningStore));
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler(historyPlanningServicePath, client => {
        const backend = new HistoryBackend(context.container.get(PlanningStore));
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
    bind(ChatRepository).toSelf().inSingletonScope();
    bind(ChatContextComposer).toDynamicValue(context => new ChatContextComposer(
        context.container.get(ProjectMindStore), context.container.get(PlanningStore),
        context.container.get(SoftwareMapIndex), context.container.get(ChatRepository),
        context.container.get(RoadmapStore), async (root, link) => {
            const service = new VisualPlanningBackend(context.container.get(PlanningStore), context.container.get(SoftwareMapIndex));
            try { return !!await new RoadmapPlanningLinks(root, service).resolve(root, link); }
            finally { service.dispose(); }
        }, context.container.get(RoadmapGreenfield))).inSingletonScope();
    bind(ChatProjectGrounder).toDynamicValue(context => new ChatProjectGrounder(
        context.container.get(SoftwareMapIndex))).inSingletonScope();
    bind(AIRegistryStore).toSelf().inSingletonScope();
    bind(MCPServerRegistryStore).toSelf().inSingletonScope();
    bind(MCPProjectPreferencesStore).toSelf().inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<MCPProjectActivationClient>(
        mcpProjectActivationServicePath, client => {
            // AI Center selection is connection-scoped. It cannot launch a server:
            // the global recent-workspace value is not an active-project authority.
            const backend = new MCPProjectActivationBackend(context.container.get(MCPProjectPreferencesStore),
                context.container.get(MCPServerRegistryStore), client);
            client.onDidCloseConnection(() => backend.dispose());
            return backend;
        })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<MCPServerRegistryClient>(
        mcpServerRegistryServicePath, client => {
            const backend = new MCPServerRegistryBackend(context.container.get(MCPServerRegistryStore), client);
            client.onDidCloseConnection(() => backend.dispose());
            return backend;
        })).inSingletonScope();
    bind(AIRolePolicyStore).toSelf().inSingletonScope();
    bind(AIRoleRoutingService).toDynamicValue(context => new AIRoleRoutingService(
        context.container.get(AIRolePolicyStore), context.container.get(AIInventoryController),
        context.container.get(ModelConnectionsRegistry))).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<AIRolePolicyClient>(aiRolePolicyServicePath, client => {
        const backend = new AIRolePolicyBackend(context.container.get(AIRolePolicyStore),
            context.container.get(AIRegistryStore), client);
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
    bind(AICredentialManager).toDynamicValue(context => new AICredentialManager(context.container.get(AIRegistryStore))).inSingletonScope();
    bind(CodexAuthManager).toDynamicValue(context => new CodexAuthManager(context.container.get(AIRegistryStore))).inSingletonScope();
    bind(CodexAppServer).toDynamicValue(context => new CodexAppServer(context.container.get(CodexAuthManager), {},
        context.container.get(InferenceAdmission))).inSingletonScope();
    bind(BackendApplicationContribution).toDynamicValue(context => ({
        onStop: () => context.container.get(CodexAppServer).dispose()
    })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler(codexAuthServicePath,
        () => new CodexAuthBackend(context.container.get(CodexAuthManager)))).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<AICredentialClient>(aiCredentialServicePath, client => {
        const backend = new AICredentialBackend(context.container.get(AICredentialManager), client);
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
    bind(ModelConnectionsRegistry).toDynamicValue(context => new ModelConnectionsRegistry(undefined,
        context.container.get(AIRegistryStore), context.container.get(AICredentialManager),
        () => ({ bridge: context.container.get(PiModelBridge),
            factory: context.container.get(PiRuntimeFactory) }),
        context.container.get(InferenceAdmission))).inSingletonScope();
    bind(AIInventoryController).toDynamicValue(context => new AIInventoryController(context.container.get(AIRegistryStore),
        context.container.get(ModelConnectionsRegistry), context.container.get(AICredentialManager),
        context.container.get(CodexAppServer), new LocalAgentCapabilityProbe(
            new LocalToolTurnTransport(globalThis.fetch, context.container.get(InferenceAdmission))))).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<AIRegistryClient>(aiRegistryServicePath, client => {
        const backend = new AIRegistryBackend(context.container.get(AIRegistryStore), client, undefined,
            context.container.get(AIInventoryController));
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<ModelConnectionsClient>(modelConnectionsServicePath, client => {
        const backend = new ModelConnectionsBackend(context.container.get(ModelConnectionsRegistry), client);
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<ChatClient>(`${chatServicePath}/:panelId`, client => {
        const { actions, dispose } = createRoadmapActionRuntime(context.container.get(RoadmapStore),
            () => new VisualPlanningBackend(context.container.get(PlanningStore), context.container.get(SoftwareMapIndex)));
        const backend = new ChatBackend(context.container.get(ChatRepository), client,
            context.container.get(ModelConnectionsRegistry), context.container.get(ChatContextComposer),
            context.container.get(AIRoleRoutingService), context.container.get(ChatProjectGrounder),
            actions, context.container.get(RoadmapGreenfield),
            new VisualPlanningBackend(context.container.get(PlanningStore), context.container.get(SoftwareMapIndex),
                context.container.get(RoadmapStore)), context.container.get(RoadmapStore),
            context.container.get(MCPServerRegistryStore), context.container.get(MCPProjectPreferencesStore));
        client.onDidCloseConnection(() => { backend.dispose(); dispose(); });
        return backend;
    })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<object>(visualPlanningServicePath, client => {
        const backend = new VisualPlanningBackend(context.container.get(PlanningStore), context.container.get(SoftwareMapIndex),
            context.container.get(RoadmapStore));
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<SoftwareMapClient>(softwareMapServicePath, client => {
        const backend = new SoftwareMapBackend(context.container.get(SoftwareMapIndex), client, undefined, undefined,
            context.container.get(AIRegistryStore), context.container.get(AICredentialManager),
            context.container.get(InferenceAdmission));
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<ProjectMindClient>(projectMindServicePath, client => {
        const backend = new ProjectMindBackend(context.container.get(ProjectMindStore), client);
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<AgentRuntimeClient>(agentRuntimeServicePath, client => {
        const backend = new AgentRuntimeBackend(context.container.get(AgentStore), client,
            context.container.get(AgentExecutionRuntime), context.container.get(PlanningStore),
            context.container.get(WorkMCPObservationAuthority), context.container.get(ChatProjectGrounder),
            context.container.get(PiModelBridge), context.container.get(PiRuntimeFactory),
            context.container.get(AIInventoryController));
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
    bind(ConnectionHandler).toDynamicValue(context => new RpcConnectionHandler<NoteClient>(noteServicePath, client => {
        const backend = new NoteBackend(context.container.get(NoteStore), client);
        client.onDidCloseConnection(() => backend.dispose());
        return backend;
    })).inSingletonScope();
});
