import { GoogleGenAI } from '@google/genai';
import { ModelRuntimeFailure } from '@dope/contracts/lib/model-runtime';
import type { ConnectedModel, ConversationEvent, ConversationRequest, ConversationUsage,
    ConversationalModelRuntime } from '@dope/contracts/lib/model-runtime';
import { count, discoverGeminiModels, localModelIds, normalizeSynthesisEndpoint,
    sanitizedGeminiFailure as sanitized } from './provider-transport';

const TIMEOUT_MS = 120_000;
// CPU loaded long-context models can spend more than two minutes on prompt prefill.
const LOCAL_GENERATION_TIMEOUT_MS = 300_000;
const model = (id: string): ConnectedModel => ({ id, label: id,
    capabilities: { conversationalText: true, streaming: true } });
function localReasoning(entry: any): ConnectedModel['capabilities']['localReasoning'] {
    const reported = entry?.capabilities?.reasoning;
    const options = reported?.allowed_options;
    if (!Array.isArray(options) || !options.length || new Set(options).size !== options.length ||
        !options.every(value => typeof value === 'string') || !options.includes(reported.default)) return undefined;
    // LM Studio's OpenAI-compatible custom-tool endpoint ignores Pi's
    // chat_template_kwargs.enable_thinking=false for Qwen3.5. Its native chat
    // endpoint honors Off but cannot carry Pi's custom tools. Do not advertise
    // Off on the tool-capable path. A non-On default cannot be mapped honestly.
    if (entry.architecture === 'qwen35' && reported.default === 'on' &&
        options.every(value => ['off', 'on'].includes(value)) && options.includes('on'))
        return { values: ['on'], default: 'on', format: 'qwen-chat-template' };
    if (entry.architecture === 'gpt-oss' && options.every(value => ['low', 'medium', 'high'].includes(value)))
        return { values: ['off', ...options], default: reported.default, format: 'effort' };
    return undefined;
}
const failure = (provider: string, status: number): ModelRuntimeFailure => {
    if (status === 401 || status === 403) return new ModelRuntimeFailure(`${provider} authentication failed`, 'authentication');
    if (status === 404) return new ModelRuntimeFailure(`${provider} model or endpoint unavailable`, 'model-unavailable');
    if (status >= 500) return new ModelRuntimeFailure(`${provider} service unavailable`, 'transient-upstream');
    return new ModelRuntimeFailure(`${provider} request rejected (HTTP ${status})`, 'nonretryable-provider');
};
const cancelled = () => new ModelRuntimeFailure('Conversation cancelled', 'cancelled');

/** Chat has its own runtime instance; it never changes Software Map's selected provider or warm state. */
export class LocalConversationalProvider implements ConversationalModelRuntime {
    private readonly endpoint: string;
    private readonly token?: string;
    private readonly timeoutMs: number;
    private readonly generationTimeoutMs: number;
    private models: string[] = [];
    private generation = 0;
    private readonly compatible: boolean;
    private readonly configuredModel?: string;
    constructor(options: { endpoint?: string; token?: string; timeoutMs?: number; fetch?: typeof globalThis.fetch;
        compatible?: boolean; configuredModel?: string } = {}) {
        this.compatible = options.compatible ?? false;
        this.configuredModel = options.configuredModel;
        if (this.compatible && !options.endpoint) throw new Error('Missing compatible endpoint');
        if (this.compatible) {
            let address: URL;
            try { address = new URL(options.endpoint!); } catch { throw new Error('Invalid compatible endpoint'); }
            if (!['http:', 'https:'].includes(address.protocol) || address.username || address.password ||
                address.search || address.hash) throw new Error('Unsafe compatible endpoint');
        }
        this.endpoint = this.compatible ? options.endpoint!.replace(/\/$/, '') : normalizeSynthesisEndpoint(options.endpoint);
        if (options.token !== undefined && !/^[^\s]+$/.test(options.token)) throw new Error('Invalid local token');
        if (options.timeoutMs !== undefined && (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1))
            throw new Error('Invalid local timeout');
        this.token = options.token;
        this.timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
        this.generationTimeoutMs = options.timeoutMs ?? LOCAL_GENERATION_TIMEOUT_MS;
        this.fetch = options.fetch ?? globalThis.fetch;
    }
    private readonly fetch: typeof globalThis.fetch;
    private headers(): HeadersInit { return this.token ? { Authorization: `Bearer ${this.token}` } : {}; }
    async discoverModels(): Promise<ConnectedModel[]> {
        const generation = ++this.generation;
        this.models = [];
        try {
            if (this.compatible && this.configuredModel) {
                this.models = [this.configuredModel];
                return [model(this.configuredModel)];
            }
            const response = await this.fetch(`${this.endpoint}/models`, {
                headers: this.headers(), signal: AbortSignal.timeout(this.timeoutMs) });
            if (!response.ok) throw failure(this.compatible ? 'OpenAI-compatible' : 'Local', response.status);
            const ids = localModelIds(await response.json());
            if (this.compatible) {
                if (generation !== this.generation) return [];
                return ids.map(id => ({ id, label: id, capabilities: { conversationalText: false, streaming: false } }));
            }
            const native = await this.fetch(`${new URL(this.endpoint).origin}/api/v1/models`, {
                headers: this.headers(), signal: AbortSignal.timeout(this.timeoutMs) });
            if (!native.ok) throw failure('Local', native.status);
            const inventory: unknown = await native.json();
            if (!inventory || typeof inventory !== 'object' || !Array.isArray((inventory as { models?: unknown }).models))
                throw new Error('Invalid local model inventory');
            const entries = (inventory as { models: any[] }).models;
            const discovered = ids.map(id => {
                const capacities = entries.filter(entry => entry?.type === 'llm' &&
                    (entry.key === id || Array.isArray(entry.loaded_instances) &&
                        entry.loaded_instances.some((instance: any) => instance?.id === id)))
                    .flatMap(entry => (Array.isArray(entry.loaded_instances) ? entry.loaded_instances : [])
                        .filter((instance: any) => entry.key === id || instance?.id === id)
                        .map((instance: any) => instance?.config?.context_length));
                const safe = capacities.length > 0 && capacities.every(value => Number.isSafeInteger(value) && value > 0);
                const matching = entries.filter(entry => entry?.type === 'llm' &&
                    (entry.key === id || Array.isArray(entry.loaded_instances) &&
                        entry.loaded_instances.some((instance: any) => instance?.id === id)));
                const reasoning = safe && matching.length === 1 ? localReasoning(matching[0]) : undefined;
                return { id, label: id, capabilities: { conversationalText: safe, streaming: safe,
                    ...(safe ? { contextWindowTokens: Math.min(...capacities) } : {}),
                    ...(reasoning ? { localReasoning: reasoning,
                        reasoningControls: [{ id: 'reasoning.effort', values: reasoning.values }] } : {}) } };
            });
            if (generation !== this.generation) return [];
            this.models = discovered.filter(item => item.capabilities.conversationalText).map(item => item.id);
            return discovered;
        } catch (error) {
            if (error instanceof ModelRuntimeFailure) throw error;
            if (error instanceof SyntaxError || error instanceof Error &&
                ['Invalid synthesis model list', 'Invalid local model inventory'].includes(error.message))
                throw new ModelRuntimeFailure('Invalid local model inventory', 'invalid-json');
            throw new ModelRuntimeFailure('Local connection failed or timed out', 'transient-transport');
        }
    }
    async *generateConversation(request: ConversationRequest): AsyncIterable<ConversationEvent> {
        if (!this.models.includes(request.modelId)) throw new ModelRuntimeFailure('Selected local model unavailable', 'model-unavailable');
        if (request.controls && Object.keys(request.controls).length)
            throw new ModelRuntimeFailure('Local model control unsupported', 'unsupported-capability');
        if (request.signal?.aborted) throw cancelled();
        const generation = this.generation;
        const timeout = AbortSignal.timeout(this.generationTimeoutMs);
        const signal = AbortSignal.any([request.signal ?? new AbortController().signal, timeout]);
        const aborted = () => timeout.aborted && !request.signal?.aborted ?
            new ModelRuntimeFailure('Local generation timed out', 'transient-transport') : cancelled();
        let response: Response;
        try {
            response = await this.fetch(`${this.endpoint}/chat/completions`, {
                method: 'POST', headers: { ...this.headers(), 'Content-Type': 'application/json' }, signal,
                body: JSON.stringify({ model: request.modelId, messages: request.messages, stream: true,
                    stream_options: { include_usage: true },
                    ...(request.maxOutputTokens ? { max_tokens: request.maxOutputTokens } : {}) }),
            });
        } catch { throw signal.aborted ? aborted() :
            new ModelRuntimeFailure('Local connection failed', 'transient-transport'); }
        if (!response.ok) throw failure(this.compatible ? 'OpenAI-compatible' : 'Local', response.status);
        if (!response.body) throw new ModelRuntimeFailure('Local stream unavailable', 'invalid-json');
        let buffer = '';
        let output = '';
        let usage: ConversationUsage = { tokenMeasurement: 'unavailable' };
        let finishReason: string | undefined;
        let done = false;
        const decoder = new TextDecoder();
        try {
            for await (const chunk of response.body) {
                if (signal.aborted) throw aborted();
                if (generation !== this.generation) throw new ModelRuntimeFailure('Local connection changed', 'connection-unavailable');
                buffer += decoder.decode(chunk, { stream: true });
                buffer = buffer.replaceAll('\r\n', '\n');
                let boundary: number;
                while ((boundary = buffer.indexOf('\n\n')) >= 0) {
                    const frame = buffer.slice(0, boundary).replaceAll('\r', '');
                    buffer = buffer.slice(boundary + 2);
                    const data = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
                    if (!data) continue;
                    if (data === '[DONE]') { done = true; break; }
                    let event: any;
                    try { event = JSON.parse(data); } catch { throw new ModelRuntimeFailure('Invalid local stream event', 'invalid-json'); }
                    if (event?.error) throw new ModelRuntimeFailure('Local generation failed', 'nonretryable-provider');
                    const delta = event?.choices?.[0]?.delta?.content;
                    if (delta !== undefined && delta !== null && typeof delta !== 'string')
                        throw new ModelRuntimeFailure('Invalid local stream event', 'invalid-json');
                    if (delta) { output += delta; yield { type: 'delta', text: delta }; }
                    if (typeof event?.choices?.[0]?.finish_reason === 'string') finishReason = event.choices[0].finish_reason;
                    const reported = event?.usage;
                    if (reported) {
                        const inputTokens = count(reported.prompt_tokens);
                        const outputTokens = count(reported.completion_tokens);
                        const totalTokens = count(reported.total_tokens);
                        usage = { ...(inputTokens === undefined ? {} : { inputTokens }),
                            ...(outputTokens === undefined ? {} : { outputTokens }),
                            ...(totalTokens === undefined ? {} : { totalTokens }),
                            tokenMeasurement: inputTokens !== undefined || outputTokens !== undefined || totalTokens !== undefined
                                ? 'provider-reported' : 'unavailable' };
                    }
                }
                if (done) break;
            }
        } catch (error) {
            if (error instanceof ModelRuntimeFailure) throw error;
            throw signal.aborted ? aborted() : new ModelRuntimeFailure('Local stream failed', 'transient-transport');
        }
        if (signal.aborted) throw aborted();
        if (generation !== this.generation) throw new ModelRuntimeFailure('Local connection changed', 'connection-unavailable');
        if (!done) throw new ModelRuntimeFailure('Local stream ended early', 'transient-transport');
        yield { type: 'complete', text: output, usage, ...(finishReason ? { finishReason } : {}) };
    }
}

export class GeminiConversationalProvider implements ConversationalModelRuntime {
    private readonly client: GoogleGenAI;
    private readonly timeoutMs: number;
    private models: string[] = [];
    private generation = 0;
    constructor(options: { apiKey: string; timeoutMs?: number; fetch?: typeof globalThis.fetch }) {
        if (typeof options.apiKey !== 'string' || !options.apiKey.trim() || /\s/.test(options.apiKey))
            throw new Error('Invalid Gemini API key');
        if (options.timeoutMs !== undefined && (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1))
            throw new Error('Invalid Gemini timeout');
        this.timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
        this.client = new GoogleGenAI({ apiKey: options.apiKey,
            ...(options.fetch ? { httpOptions: { fetch: options.fetch } } : {}) });
    }
    async discoverModels(): Promise<ConnectedModel[]> {
        const generation = ++this.generation;
        this.models = [];
        try {
            const ids = await discoverGeminiModels(this.client, this.timeoutMs);
            if (generation !== this.generation) return [];
            this.models = ids;
            return ids.map(model);
        } catch (error) { throw sanitized(error, false, 'model discovery'); }
    }
    async *generateConversation(request: ConversationRequest): AsyncIterable<ConversationEvent> {
        if (!this.models.includes(request.modelId)) throw new ModelRuntimeFailure('Selected Gemini model unavailable', 'model-unavailable');
        if (request.controls && Object.keys(request.controls).length)
            throw new ModelRuntimeFailure('Gemini model control unsupported', 'unsupported-capability');
        if (request.signal?.aborted) throw cancelled();
        const generation = this.generation;
        const signal = AbortSignal.any([request.signal ?? new AbortController().signal, AbortSignal.timeout(this.timeoutMs)]);
        const systemInstruction = request.messages.filter(message => message.role === 'system').map(message => message.content).join('\n\n');
        const contents = request.messages.filter(message => message.role !== 'system').map(message => ({
            role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content }] }));
        let output = '';
        let usage: ConversationUsage = { tokenMeasurement: 'unavailable' };
        let finishReason: string | undefined;
        try {
            const stream = await this.client.models.generateContentStream({ model: request.modelId, contents,
                config: { ...(systemInstruction ? { systemInstruction } : {}), abortSignal: signal,
                    ...(request.maxOutputTokens ? { maxOutputTokens: request.maxOutputTokens } : {}) } });
            for await (const chunk of stream) {
                if (signal.aborted) throw cancelled();
                if (generation !== this.generation) throw new ModelRuntimeFailure('Gemini connection changed', 'connection-unavailable');
                const delta = chunk.text;
                if (delta) { output += delta; yield { type: 'delta', text: delta }; }
                if (chunk.candidates?.[0]?.finishReason) finishReason = chunk.candidates[0].finishReason;
                if (chunk.usageMetadata) {
                    const inputTokens = count(chunk.usageMetadata.promptTokenCount);
                    const outputTokens = count(chunk.usageMetadata.candidatesTokenCount);
                    const totalTokens = count(chunk.usageMetadata.totalTokenCount);
                    usage = { ...(inputTokens === undefined ? {} : { inputTokens }),
                        ...(outputTokens === undefined ? {} : { outputTokens }),
                        ...(totalTokens === undefined ? {} : { totalTokens }),
                        tokenMeasurement: inputTokens !== undefined || outputTokens !== undefined || totalTokens !== undefined
                            ? 'provider-reported' : 'unavailable' };
                }
            }
        } catch (error) {
            if (error instanceof ModelRuntimeFailure) throw error;
            throw sanitized(error, signal.aborted, 'conversation');
        }
        if (signal.aborted) throw cancelled();
        if (generation !== this.generation) throw new ModelRuntimeFailure('Gemini connection changed', 'connection-unavailable');
        yield { type: 'complete', text: output, usage, ...(finishReason ? { finishReason } : {}) };
    }
}
