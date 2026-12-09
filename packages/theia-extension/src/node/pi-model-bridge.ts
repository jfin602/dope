import type { AIInventoryState } from '@dope/contracts/lib/ai-registry-service';
import { ModelRuntimeFailure, type ConversationRequest } from '@dope/contracts/lib/model-runtime';
import { providerSetup } from './provider-setup';
import type { PiRuntimeHost } from './pi-runtime-host';
import { WORK_TOOL_CATALOG_REVISION } from '@dope/agent-core/lib/work-tool-selection';
import { randomUUID } from 'node:crypto';
import type { InferenceAdmission } from './inference-admission';

export interface PiLocalSelection { connectionId: string; modelId: string; registryRevision?: number; loadedContextTokens?: number }
export interface PiLocalBinding {
    connectionId: string;
    modelId: string;
    registryRevision: number;
    endpoint: string;
    contextWindowTokens: number;
    maxOutputTokens: number;
    reasoningEnabled: boolean;
    credentialReference?: { source: 'environment' | 'session' | 'secure'; name?: string };
}

export interface PiModelBridgeDependencies {
    inventory(): Promise<AIInventoryState>;
    refreshModels(connectionId: string): Promise<AIInventoryState>;
    credential(connectionId: string): Promise<string | undefined>;
    verifyLocalAgentExecution?(connectionId: string, modelId: string): Promise<string>;
}

const unavailable = (message: string) => new ModelRuntimeFailure(message, 'model-unavailable');

/** Exact, explicit AI Center selection. A fresh LM Studio probe is required for every binding. */
export class PiModelBridge {
    constructor(private readonly dependencies: PiModelBridgeDependencies,
        private readonly admission?: InferenceAdmission) {}

    /** A second, exact local model may return text only; it never receives Work tools. */
    async assertAutocompleteReady(selection: { connectionId: string; modelId: string }): Promise<{
        endpoint: string; registryRevision: number; loadedContextTokens: number }> {
        const state = await this.dependencies.inventory();
        const connection = state.registry.connections.find(item => item.id === selection.connectionId);
        const model = state.registry.models.find(item => item.connectionId === selection.connectionId &&
            item.providerModelKey === selection.modelId);
        const loaded = state.loadedLocalModels?.find(item => item.connectionId === selection.connectionId &&
            item.providerModelKey === selection.modelId)?.contextWindowTokens;
        if (!connection || connection.lifecycle !== 'enabled' || connection.config.type !== 'local' ||
            connection.config.runtime !== 'lm-studio' || !model || !model.enabled ||
            model.state !== 'ready' || model.locality !== 'local' ||
            model.capabilities.conversationalText?.value !== true ||
            state.observations.find(item => item.connectionId === selection.connectionId)?.health !== 'ready' ||
            !loaded || loaded < 2048)
            throw unavailable('Selected autocomplete model changed or is unavailable');
        providerSetup(connection);
        const credential = await this.dependencies.credential(selection.connectionId);
        if (connection.credential && !credential) throw unavailable('Autocomplete credential unavailable');
        return { endpoint: connection.config.endpoint, registryRevision: state.registry.revision,
            loadedContextTokens: loaded };
    }

    async completeAutocomplete(selection: { connectionId: string; modelId: string },
        prompt: string, signal: AbortSignal, bound: { endpoint: string; registryRevision: number;
            loadedContextTokens: number }): Promise<string> {
        if (Buffer.byteLength(prompt, 'utf8') > 12_000 || signal.aborted)
            throw unavailable('Autocomplete request unavailable');
        if (JSON.stringify(await this.assertAutocompleteReady(selection)) !== JSON.stringify(bound))
            throw unavailable('Autocomplete model binding changed since Start Work');
        const state = await this.dependencies.inventory();
        const connection = state.registry.connections.find(item => item.id === selection.connectionId);
        if (!connection || connection.config.type !== 'local') throw unavailable('Autocomplete connection changed');
        const credential = await this.dependencies.credential(selection.connectionId);
        const body = JSON.stringify({ model: selection.modelId, stream: false, temperature: 0,
            max_tokens: 512, messages: [
                { role: 'system', content: 'Return only a candidate code completion. You have no Work tools, file access, approval authority, or verified-source status.' },
                { role: 'user', content: prompt }] });
        const timed = AbortSignal.any([signal, AbortSignal.timeout(20_000)]);
        const endpoint = bound.endpoint.replace(/\/$/u, '');
        const lease = await this.admission?.acquire({ ownerId: 'quill', requestId: randomUUID(),
            connectionId: selection.connectionId, modelId: selection.modelId, priority: 'background' }, timed);
        let verified = false;
        let dispatched = false;
        try {
            if (timed.aborted || JSON.stringify(await this.assertAutocompleteReady(selection)) !== JSON.stringify(bound) ||
                await this.dependencies.credential(selection.connectionId) !== credential || timed.aborted) {
                verified = true; // The queued request was never dispatched.
                throw unavailable('Autocomplete model binding changed before dispatch');
            }
            dispatched = true;
            const response = await fetch(`${endpoint.endsWith('/v1') ? endpoint : `${endpoint}/v1`}/chat/completions`,
                { method: 'POST', redirect: 'error', signal: timed,
                    headers: { 'Content-Type': 'application/json', ...(credential ? { Authorization: `Bearer ${credential}` } : {}) }, body });
            if (!response.ok || !response.body) {
                await response.body?.cancel().catch(() => undefined);
                throw unavailable('Autocomplete model request failed');
            }
            const chunks: Uint8Array[] = []; let bytes = 0;
            for await (const chunk of response.body) {
                bytes += chunk.byteLength;
                if (timed.aborted || bytes > 24_000) {
                    await response.body.cancel().catch(() => undefined);
                    throw unavailable('Autocomplete response cancelled or exceeded limit');
                }
                chunks.push(chunk);
            }
            verified = true;
            if (timed.aborted) throw unavailable('Autocomplete request cancelled or timed out');
            const result = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
                model?: string; choices?: { message?: { content?: unknown; tool_calls?: unknown } }[] };
            const content = result.choices?.[0]?.message?.content;
            if (result.model !== selection.modelId || result.choices?.length !== 1 ||
                result.choices[0].message?.tool_calls || typeof content !== 'string' ||
                !content.trim() || Buffer.byteLength(content, 'utf8') > 8_000)
                throw unavailable('Autocomplete response had changed model or invalid content');
            return content;
        } finally { if (lease) this.admission!.settle(lease, verified || !dispatched ? 'verified' : 'uncertain'); }
    }

    /** A Work tool invocation must still use the exact approved Local selection. */
    async assertWorkSelection(selection: PiLocalSelection, endpoint: string): Promise<void> {
        const state = await this.dependencies.inventory();
        const connection = state.registry.connections.find(item => item.id === selection.connectionId);
        const model = state.registry.models.find(item => item.connectionId === selection.connectionId &&
            item.providerModelKey === selection.modelId);
        const loaded = state.loadedLocalModels?.find(item => item.connectionId === selection.connectionId &&
            item.providerModelKey === selection.modelId)?.contextWindowTokens;
        if (!connection || connection.lifecycle !== 'enabled' || connection.config.type !== 'local' ||
            connection.config.runtime !== 'lm-studio' || connection.config.endpoint.replace(/\/$/, '') !== endpoint ||
            !model || !model.enabled || model.state !== 'ready' || model.locality !== 'local' ||
            model.capabilities.agentExecution?.source !== 'adapter-known' ||
            model.capabilities.agentExecution.value !== true || model.capabilities.toolCalling.value === false ||
            state.observations.find(item => item.connectionId === selection.connectionId)?.health !== 'ready' ||
            selection.registryRevision !== state.registry.revision || selection.loadedContextTokens !== loaded)
            throw unavailable('Local Work model changed during execution');
    }

    async bind(selection: PiLocalSelection, host: Pick<PiRuntimeHost, 'openNoToolSession' | 'openWorkSession' | 'openChatToolsSession'>,
        cwd: string, options: { tools?: boolean; chatTools?: boolean; roadmapTools?: boolean;
            roadmapGeneration?: boolean; proposalTools?: boolean; directProposalTools?: boolean;
            assessmentTools?: boolean; planTools?: boolean;
            mcpTools?: NonNullable<NonNullable<ConversationRequest['projectTools']>['mcpTools']>;
            operationPolicy?: NonNullable<ConversationRequest['projectTools']>['operationPolicy'];
            reasoningMode?: string; workToolNames?: readonly string[]; initialStepIndex?: number } = {}): Promise<PiLocalBinding> {
        if (!selection.connectionId?.trim() || !selection.modelId?.trim())
            throw unavailable('Select a Local model in AI Center first');
        const before = await this.dependencies.inventory();
        if (selection.registryRevision !== undefined && selection.registryRevision !== before.registry.revision)
            throw unavailable('AI Center selection changed; reselect the Local model');
        const original = before.registry.connections.find(item => item.id === selection.connectionId);
        if (!original || original.lifecycle !== 'enabled' || original.config.type !== 'local' ||
            original.config.runtime !== 'lm-studio')
            throw unavailable('Select an enabled Local LM Studio connection in AI Center');
        const selectedEndpoint = original.config.endpoint;
        try { providerSetup(original); }
        catch { throw unavailable('Check the Local LM Studio endpoint in AI Center'); }
        let refreshed: AIInventoryState;
        try { refreshed = await this.dependencies.refreshModels(selection.connectionId); }
        catch { throw unavailable('Local server unreachable; check the AI Center connection and retry'); }
        if (options.tools || options.chatTools) {
            const alreadyVerified = refreshed.registry.models.some(model =>
                model.connectionId === selection.connectionId && model.providerModelKey === selection.modelId &&
                model.capabilities.agentExecution?.source === 'adapter-known' &&
                model.capabilities.agentExecution.value === true);
            if (!alreadyVerified) {
                const result = await this.dependencies.verifyLocalAgentExecution?.(selection.connectionId, selection.modelId);
                if (result !== 'supported')
                    throw unavailable('Verify Local agent execution in AI Center before using tools');
                refreshed = await this.dependencies.inventory();
            }
        }
        const connection = refreshed.registry.connections.find(item => item.id === selection.connectionId);
        if (!connection || connection.lifecycle !== 'enabled' || connection.config.type !== 'local' ||
            connection.config.runtime !== 'lm-studio' || connection.config.endpoint !== selectedEndpoint)
            throw unavailable('Local endpoint changed; reselect the model in AI Center');
        try { providerSetup(connection); }
        catch { throw unavailable('Check the Local LM Studio endpoint in AI Center'); }
        const model = refreshed.registry.models.find(item => item.connectionId === selection.connectionId &&
            item.providerModelKey === selection.modelId);
        const loaded = refreshed.loadedLocalModels?.find(item => item.connectionId === selection.connectionId &&
            item.providerModelKey === selection.modelId)?.contextWindowTokens;
        if (!model || !model.enabled || model.state !== 'ready' || model.locality !== 'local' ||
            refreshed.observations.find(item => item.connectionId === selection.connectionId)?.health !== 'ready' ||
            model.capabilities.conversationalText.value !== true ||
            model.capabilities.streaming.value !== true ||
            !Number.isSafeInteger(loaded) || !loaded || loaded < 2048)
            throw unavailable('Selected Local model is unavailable or unloaded; load and refresh it in AI Center');
        if (selection.loadedContextTokens !== undefined && selection.loadedContextTokens !== loaded)
            throw unavailable('Local selection or loaded context changed; reselect in AI Center');
        if ((options.tools || options.chatTools) && (model.capabilities.agentExecution?.source !== 'adapter-known' ||
            model.capabilities.agentExecution.value !== true || model.capabilities.toolCalling.value === false))
            throw unavailable('Selected Local model is not verified for tools in AI Center');
        const reasoning = model.capabilities.localReasoning?.source === 'provider-reported' ?
            model.capabilities.localReasoning.value : undefined;
        const requested = options.reasoningMode === 'medium' && reasoning?.format === 'qwen-chat-template' ?
            'on' : options.reasoningMode;
        if (requested === 'off' && reasoning?.format === 'qwen-chat-template' &&
            !reasoning.values.includes('off'))
            throw new ModelRuntimeFailure('Reasoning Off is unavailable for this LM Studio Qwen model through the Pi tool endpoint; choose Auto or On',
                'unsupported-capability');
        if (requested !== undefined && requested !== 'off' &&
            (!reasoning || !reasoning.values.includes(requested)))
            throw unavailable('Selected Local model does not support that reasoning mode');
        const mode = requested ?? reasoning?.default;
        const thinkingLevel = mode === 'on' ? 'medium' : mode ?? 'off';
        const reasoningEnabled = !!reasoning && mode !== 'off';
        const declared = model.limits.maxOutputTokens.value;
        // Register the physical per-call ceiling. Operation-specific allowances are sent
        // with each turn; the model registration must not impose another hidden quota.
        const maxOutputTokens = Math.min(loaded - 1536,
            Number.isSafeInteger(declared) && declared! > 0 ? declared! : Infinity);
        if (!Number.isSafeInteger(maxOutputTokens) || maxOutputTokens < 1)
            throw unavailable('Selected Local model has insufficient output budget');
        const credential = await this.dependencies.credential(selection.connectionId)
            .catch(() => { throw unavailable('Local credential unavailable; restore it in AI Center'); });
        if (connection.credential && !credential)
            throw unavailable('Local credential unavailable; restore it in AI Center');
        const latest = await this.dependencies.inventory();
        if (latest.registry.revision !== refreshed.registry.revision ||
            JSON.stringify(latest.registry.connections.find(item => item.id === selection.connectionId)) !== JSON.stringify(connection) ||
            latest.loadedLocalModels?.find(item => item.connectionId === selection.connectionId &&
                item.providerModelKey === selection.modelId)?.contextWindowTokens !== loaded ||
            latest.observations.find(item => item.connectionId === selection.connectionId)?.health !== 'ready')
            throw unavailable('Local model changed during binding; refresh AI Center and retry');
        const endpoint = connection.config.endpoint.replace(/\/$/, '');
        const modelSpec = { id: selection.modelId, name: model.label,
            provider: 'dope-local', api: 'openai-completions', baseUrl: endpoint,
            reasoning: !!reasoning, input: ['text'],
            ...(selection.modelId === 'openai/gpt-oss-20b' ?
                { samplingParams: { temperature: 1.0, top_p: 1.0 } } : {}),
            compat: { maxTokensField: 'max_tokens', ...(reasoning ? reasoning.format === 'qwen-chat-template' ?
                { thinkingFormat: 'qwen-chat-template' } : { supportsReasoningEffort: true } : {}) },
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
            contextWindow: loaded, maxTokens: maxOutputTokens };
        const opened = options.chatTools && options.roadmapGeneration ?
            await host.openChatToolsSession(modelSpec, cwd, credential, thinkingLevel, false, true,
                false, false, options.operationPolicy) :
            options.chatTools && options.proposalTools ?
            await host.openChatToolsSession(modelSpec, cwd, credential, thinkingLevel, false, false, true,
                false, options.operationPolicy) :
            options.chatTools && options.directProposalTools ?
            await host.openChatToolsSession(modelSpec, cwd, credential, thinkingLevel, false, false, false,
                false, options.operationPolicy, false, true) :
            options.chatTools && options.assessmentTools ?
            await host.openChatToolsSession(modelSpec, cwd, credential, thinkingLevel, false, false, false, true,
                options.operationPolicy) :
            options.chatTools && options.planTools ?
            await host.openChatToolsSession(modelSpec, cwd, credential, thinkingLevel, false, false, false, false,
                options.operationPolicy, true) :
            options.chatTools && options.roadmapTools ?
            await host.openChatToolsSession(modelSpec, cwd, credential, thinkingLevel, true, false, false, false,
                options.operationPolicy) :
            options.tools ? await host.openWorkSession(modelSpec, cwd, credential, thinkingLevel,
                options.mcpTools, options.workToolNames, options.initialStepIndex) : options.chatTools ?
                await host.openChatToolsSession(modelSpec, cwd, credential, thinkingLevel, false, false, false, false,
                    options.operationPolicy, false, false, options.mcpTools) :
                await host.openNoToolSession(modelSpec, cwd, credential, thinkingLevel);
        const expected = options.tools ? options.workToolNames ? [...options.workToolNames] : [] :
            options.chatTools ? options.roadmapGeneration ?
                ['roadmap_finish', 'roadmap_phase'] :
                options.proposalTools ? ['ls', 'read', 'search_paths', 'search_text',
                    'proposal_status', 'proposal_stage_document', 'proposal_stage_prompt', 'proposal_finish'] :
                options.directProposalTools ? ['ls', 'read', 'search_paths', 'search_text',
                    'proposal_status', 'proposal_stage_file', 'proposal_replace_file', 'proposal_finish'] :
                options.assessmentTools ? ['ls', 'read', 'search_paths', 'search_text',
                    'assessment_stage', 'assessment_status', 'assessment_finish'] :
                options.planTools ? ['ls', 'read', 'search_paths', 'search_text',
                    'plan_status', 'plan_stage_step', 'plan_correct_step', 'plan_stage_closeout',
                    'plan_stage_efficiency', 'plan_finish'] :
                options.roadmapTools ? ['roadmap_cancel', 'roadmap_read', 'roadmap_stage'] :
                ['ls', 'read', 'investigate_command', 'search_paths', 'search_text'] : [];
        const offeredMCP = options.mcpTools?.map(tool => tool.name) ?? [];
        if (offeredMCP.length > 8 || offeredMCP.some(name => !/^mcp_[a-z][a-z0-9_]{0,79}$/u.test(name) ||
            expected.includes(name)) || new Set(offeredMCP).size !== offeredMCP.length ||
            offeredMCP.length && (!options.chatTools && !options.tools || options.tools && offeredMCP.length !== 1 || options.roadmapTools ||
                options.roadmapGeneration || options.proposalTools || options.directProposalTools ||
                options.assessmentTools || options.planTools ||
                options.chatTools && !['chat', 'investigation'].includes(options.operationPolicy?.snapshot.operation ?? '')))
            throw unavailable('MCP tool boundary invalid');
        const actualBuiltins = opened.tools?.filter(name => !offeredMCP.includes(name));
        const actualMCP = opened.tools?.filter(name => offeredMCP.includes(name));
        if (opened.version !== '1.4.0' || opened.resources !== 'isolated' ||
            options.tools && (!('workCatalogRevision' in opened) ||
                opened.workCatalogRevision !== WORK_TOOL_CATALOG_REVISION) ||
            JSON.stringify(actualBuiltins?.slice().sort()) !== JSON.stringify(expected.slice().sort()) ||
            JSON.stringify(actualMCP?.slice().sort()) !== JSON.stringify(offeredMCP.slice().sort()))
            throw unavailable('Pi tool boundary changed; restart Dope');
        return { connectionId: selection.connectionId, modelId: selection.modelId,
            registryRevision: latest.registry.revision, endpoint,
            contextWindowTokens: loaded, maxOutputTokens, reasoningEnabled,
            ...(connection.credential ? { credentialReference: { source: connection.credential.source,
                ...(connection.credential.source === 'environment' ? { name: connection.credential.name } : {}) } } : {}) };
    }
}
