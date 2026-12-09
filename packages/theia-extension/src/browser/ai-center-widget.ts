import { BaseWidget, codicon, Message } from '@theia/core/lib/browser/widgets/widget';
import { AI_REGISTRY_VERSION, AI_ROLE_IDS } from '@dope/ai';
import type { AIConnection, AIConnectionConfig, AIRoleHardConstraints, AIRoleId, AIRolePolicy,
    AIRolePolicyEntry, AIRoleSoftPreference } from '@dope/ai';
import type { AIRegistryService } from '@dope/contracts/lib/ai-registry-service';
import type { AICredentialService } from '@dope/contracts/lib/ai-credential-service';
import type { CodexAuthService } from '@dope/contracts/lib/codex-auth-service';
import type { AIRolePolicyService } from '@dope/contracts/lib/ai-role-policy-service';
import type { MCPServer } from '@dope/ai';
import type { MCPServerRegistryService } from '@dope/contracts/lib/mcp-server-registry-service';
import type { MCPProjectActivationService } from '@dope/contracts/lib/mcp-project-activation-service';
import { WorkspaceService } from '@theia/workspace/lib/browser/workspace-service';
import { VOICE_LAB_MODEL_ID } from '@dope/contracts/lib/voice-service';
import type { SynthesisProfile, VoiceProfile, VoiceService } from '@dope/contracts/lib/voice-service';
import { VoiceRecording } from './voice-recording';
import { AICenterMCPController } from './ai-center-mcp';
import { AICenterController, connectionHealth, localPiReadiness, usableModelSummary } from './ai-center-controller';
import { AICenterRolesController, emptyRoleHard, ROLE_DETAILS, ROLE_REASON_LABELS,
    roleEntryLabel, roleResolution, roleTargetLabel } from './ai-center-roles';

export const AI_CENTER_ID = 'dope-ai-center';

function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, text?: string, className?: string): HTMLElementTagNameMap[Tag] {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
}

function button(label: string, action: () => void, disabled = false): HTMLButtonElement {
    const node = element('button', label);
    node.type = 'button'; node.disabled = disabled; node.addEventListener('click', action);
    return node;
}

function field(form: HTMLElement, label: string, name: string, value = '', secret = false): HTMLInputElement {
    const wrapper = element('label', label);
    const input = element('input');
    input.name = name; input.value = value; input.type = secret ? 'password' : 'text';
    if (secret) input.autocomplete = 'new-password';
    wrapper.append(input); form.append(wrapper);
    return input;
}

function value(form: HTMLFormElement, name: string): string {
    return (form.elements.namedItem(name) as HTMLInputElement).value.trim();
}

function safeEndpoint(endpoint: string): string {
    try {
        const url = new URL(endpoint);
        return `${url.origin}${['/', '/v1', '/v1/'].includes(url.pathname) ? url.pathname : '/[custom path]'}`;
    } catch { return 'Invalid endpoint'; }
}

export class AICenterWidget extends BaseWidget {
    readonly controller: AICenterController;
    readonly roles: AICenterRolesController;
    readonly mcp: AICenterMCPController;
    private readonly content = element('div');
    private surface: 'connections' | 'models' | 'roles' | 'mcp' | 'voice' = 'connections';
    private voiceProfile?: VoiceProfile;
    private synthesisProfile?: SynthesisProfile;
    private voiceMessage = 'No Voice service configured.';
    private synthesisMessage = 'No speech synthesis configured.';
    private inferenceCapacity?: { capacity: number; occupied: number; queued: number; uncertain: number };
    private capacityMessage = '';
    private synthesisRequest?: string;
    private speechAudio?: HTMLAudioElement;
    private speechUrl?: string;
    private readonly voiceRecording: VoiceRecording;
    private editing = false;
    private mcpEditing?: string;
    private mcpTokenEditing?: string;
    private modelsOpen = false;
    private mcpWorkspaceRequest = 0;
    private returnToChat?: () => void;
    private returnLabel = 'Return to Chat';

    constructor(registry: AIRegistryService, credentials: AICredentialService, roles: AIRolePolicyService,
        codex: CodexAuthService, mcpServers: MCPServerRegistryService, mcpActivation: MCPProjectActivationService,
        private readonly workspaces: WorkspaceService, private readonly voice: VoiceService) {
        super();
        this.id = AI_CENTER_ID;
        this.title.label = this.title.caption = 'AI Center';
        this.title.iconClass = codicon('sparkle');
        this.title.closable = true;
        this.node.tabIndex = -1;
        this.addClass('dope-ai-center');
        this.controller = new AICenterController(registry, credentials, () => this.render(), codex);
        this.roles = new AICenterRolesController(roles, () => this.render());
        this.mcp = new AICenterMCPController(mcpServers, mcpActivation, () => this.render());
        this.voiceRecording = new VoiceRecording(voice, () => {
            this.render();
            if (this.voiceRecording.state !== 'idle') this.content.querySelector<HTMLButtonElement>(
                '.dope-ai-voice .dope-voice-action:not(:disabled)')?.focus();
        }, text => {
            this.voiceMessage = `Test succeeded: ${text}`;
        });
        this.toDispose.push(workspaces.onWorkspaceChanged(() => void this.refreshMCP()));
        this.toDispose.push(workspaces.onWorkspaceLocationChanged(() => void this.refreshMCP()));
        const serverChanged = mcpServers.onDidChange?.(() => void this.mcp.load());
        if (serverChanged) this.toDispose.push(serverChanged);
        const activationChanged = mcpActivation.onDidChange?.(() => void this.mcp.load());
        if (activationChanged) this.toDispose.push(activationChanged);
        this.node.append(this.content);
        void this.controller.load();
        void this.roles.load();
        void this.refreshMCP();
        void this.refreshVoice();
    }

    refresh(): void { void this.controller.load(); void this.roles.load(); void this.refreshMCP(); void this.refreshVoice(); }

    private async refreshVoice(): Promise<void> {
        try { this.inferenceCapacity = await this.voice.readInferenceCapacity(); }
        catch (error) { this.inferenceCapacity = undefined;
            this.capacityMessage = `Inference capacity unavailable: ${String(error)}`; }
        try { this.voiceProfile = await this.voice.read(); this.voiceMessage = this.voiceProfile ?
            'Configured. Record a test to check this local service.' : 'No Voice service configured.'; }
        catch (error) { this.voiceMessage = `Voice settings unavailable: ${String(error)}`; }
        try { this.synthesisProfile = await this.voice.readSynthesis(); }
        catch (error) { this.synthesisMessage = `Speech settings unavailable: ${String(error)}`; }
        if (!this.isDisposed) this.render();
    }

    private async refreshMCP(): Promise<void> {
        const request = ++this.mcpWorkspaceRequest;
        try {
            const roots = await this.workspaces.roots;
            if (this.isDisposed || request !== this.mcpWorkspaceRequest) return;
            await this.mcp.attach(roots.length === 1 && roots[0].resource.scheme === 'file' ?
                roots[0].resource.path.toString() : undefined);
        } catch {
            if (this.isDisposed || request !== this.mcpWorkspaceRequest) return;
            this.mcp.message = 'Workspace context is unavailable. Refresh MCP Servers after opening a local project.';
            this.render();
        }
    }

    async focusRole(id: AIRoleId): Promise<void> {
        this.surface = 'roles';
        this.roles.select(id);
        await this.roles.load();
        this.content.querySelector<HTMLElement>('.dope-ai-role-editor h3')?.focus();
    }

    async focusLocalAgentVerification(connectionId: string, modelId: string): Promise<void> {
        this.surface = 'connections';
        await this.controller.load();
        await this.controller.select(connectionId);
        this.modelsOpen = true;
        this.render();
        const target = [...this.content.querySelectorAll<HTMLButtonElement>('[data-verify-model]')]
            .find(button => button.dataset.verifyModel === modelId);
        target?.scrollIntoView({ block: 'center' });
        target?.focus();
    }

    setReturnToChat(action?: () => void, label = 'Return to Chat'): void { this.returnToChat = action; this.returnLabel = label; this.render(); }

    private select(id?: string): void {
        this.editing = false; this.modelsOpen = false;
        void this.controller.select(id);
    }

    private render(): void {
        const controller = this.controller;
        this.content.replaceChildren();
        const title = element('h2', 'AI Center');
        const status = element('p', controller.message, 'dope-ai-message');
        status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
        this.content.append(title, status);
        const roleStatus = element('p', this.roles.message, 'dope-ai-message');
        roleStatus.setAttribute('role', 'status'); roleStatus.setAttribute('aria-live', 'polite');
        this.content.append(roleStatus);
        if (this.surface === 'mcp') {
            const mcpStatus = element('p', this.mcp.message, 'dope-ai-message');
            mcpStatus.setAttribute('role', 'status'); mcpStatus.setAttribute('aria-live', 'polite');
            this.content.append(mcpStatus);
        }
        if (this.surface !== 'voice') this.content.append(element('p',
            'Local Chat and coding use the Pi runtime bundled with Dope. Pi is checked when used; an installed runtime does not mean the Local server or model is ready. Connect and select a model here once. Codex remains a separate provider.'));
        if (this.returnToChat) this.content.append(button(this.returnLabel, () => {
            const action = this.returnToChat;
            this.returnToChat = undefined;
            this.render();
            action?.();
        }));
        const tabs = element('nav', undefined, 'dope-ai-tabs'); tabs.setAttribute('aria-label', 'AI Center sections');
        for (const surface of ['connections', 'models', 'roles', 'mcp', 'voice'] as const) {
            const tab = button(surface === 'mcp' ? 'MCP Servers' : surface[0].toUpperCase() + surface.slice(1), () => {
                if (this.surface === 'voice' && surface !== 'voice') this.voiceRecording.cancel();
                this.surface = surface; this.render();
            });
            tab.setAttribute('aria-current', String(this.surface === surface)); tabs.append(tab);
        }
        this.content.append(tabs);
        if (this.surface === 'voice') { this.renderVoice(); return; }
        if (this.surface === 'mcp') { this.renderMCP(); return; }
        if (this.surface === 'roles') { this.renderRoles(); return; }
        if (this.surface === 'models') { this.renderModels(); return; }
        const layout = element('div', undefined, 'dope-ai-layout');
        const list = element('nav'); list.setAttribute('aria-label', 'AI connections');
        const listTitle = element('h3', 'Connections');
        const addConnection = button('Add Connection', () => this.select(undefined), controller.busy);
        addConnection.classList.add('dope-action-primary');
        list.append(listTitle, addConnection);
        const state = controller.state;
        for (const connection of state?.registry.connections ?? []) {
            const row = button('', () => this.select(connection.id), controller.busy);
            row.className = 'dope-ai-connection';
            row.setAttribute('aria-current', String(controller.selectedId === connection.id));
            const provider = controller.setups.find(setup => setup.type === connection.config.type);
            const health = connectionHealth(state!, connection);
            const healthSummary = element('span', `${health} · ${usableModelSummary(controller.usableModels, connection)}`);
            if (health === 'ready') healthSummary.classList.add('dope-ai-ready');
            row.append(element('strong', `${provider?.locality ?? 'AI'} · ${connection.config.type === 'codex' ? 'Codex / Agent Runtime' :
                connection.config.type === 'local' ? connection.config.runtime : connection.config.type} · ${connection.alias}`), healthSummary);
            if (connection.config.type === 'codex') row.append(element('span',
                `ChatGPT account: ${connection.codexAccount?.accountLabel ?? 'not selected'} · ${connection.codexAccount?.status ?? 'unknown'}`));
            list.append(row);
        }
        const detail = element('section'); detail.setAttribute('aria-label', 'Connection details');
        const selected = state?.registry.connections.find(connection => connection.id === controller.selectedId);
        if (selected) this.renderDetail(detail, selected);
        else this.renderForm(detail);
        layout.append(list, detail); this.content.append(layout);
    }

    private renderVoice(): void {
        const section = element('section', undefined, 'dope-ai-voice');
        section.setAttribute('aria-label', 'Voice');
        const capacity = element('section'); capacity.setAttribute('aria-label', 'Dope inference capacity');
        capacity.append(element('h4', 'Inference capacity'), element('p',
            `Dope-managed requests: ${this.inferenceCapacity?.capacity ?? 'unknown'} slot(s); ` +
            `${this.inferenceCapacity?.occupied ?? 'unknown'} occupied, ${this.inferenceCapacity?.queued ?? 'unknown'} queued. ` +
            'This does not control external model-server clients. One slot is the default.'));
        const controlled = element('input'); controlled.type = 'checkbox';
        const testLabel = element('label', ' Controlled two-slot test only'); testLabel.prepend(controlled);
        const two = button('Use two slots for this test', () => {
            void this.voice.setInferenceCapacity(2, controlled.checked).then(() => {
                this.capacityMessage = 'Two slots active for this process only; restart returns to one.';
                void this.refreshVoice();
            }, error => { this.capacityMessage = String(error); this.render(); });
        }, !controlled.checked || !this.inferenceCapacity || !!this.inferenceCapacity.occupied ||
            !!this.inferenceCapacity.queued || this.inferenceCapacity.capacity === 2);
        controlled.onchange = () => { two.disabled = !controlled.checked || !this.inferenceCapacity ||
            !!this.inferenceCapacity.occupied || !!this.inferenceCapacity.queued || this.inferenceCapacity.capacity === 2; };
        const one = button('Return to one slot', () => {
            void this.voice.setInferenceCapacity(1, false).then(() => {
                this.capacityMessage = 'One slot active.'; void this.refreshVoice();
            }, error => { this.capacityMessage = String(error); this.render(); });
        }, this.inferenceCapacity?.capacity !== 2 || !!this.inferenceCapacity.occupied || !!this.inferenceCapacity.queued);
        const capacityStatus = element('p', this.capacityMessage, 'dope-ai-message');
        capacityStatus.setAttribute('role', 'status'); capacityStatus.setAttribute('aria-live', 'polite');
        capacity.append(testLabel, two, one, capacityStatus); section.append(capacity);
        section.append(element('h3', 'Voice'), element('p',
            'Local speech-to-text for Chat dictation and conversation. Voice services are separate from Chat and coding models. Recordings are sent only to the configured localhost endpoint.'));
        section.append(element('p', 'Recognition: final-only after a complete recording. Incremental transcription is unavailable for these verified protocols.'));
        if (this.voiceProfile?.type === 'voice-lab') section.append(element('p',
            'Load Balanced in Voice Lab before recording. Its current service cannot report which model is loaded, so a successful test verifies transcription only.'));
        const form = element('form');
        const type = element('select'); type.name = 'type'; type.setAttribute('aria-label', 'Voice service type');
        type.append(new Option('OpenAI-compatible audio transcription', 'openai'),
            new Option('Voice Lab Balanced (Moonshine English Small Streaming)', 'voice-lab'));
        type.value = this.voiceProfile?.type ?? 'openai';
        const typeLabel = element('label', 'Service type / protocol'); typeLabel.append(type); form.append(typeLabel);
        const endpoint = field(form, 'Localhost endpoint', 'endpoint', this.voiceProfile?.endpoint ??
            'http://127.0.0.1:8765/v1/audio/transcriptions');
        const model = field(form, 'Transcription model ID', 'model', this.voiceProfile?.model ?? '');
        type.onchange = () => {
            endpoint.value = type.value === 'voice-lab' ? 'http://127.0.0.1:8765/api/transcribe' :
                'http://127.0.0.1:8765/v1/audio/transcriptions';
            model.value = type.value === 'voice-lab' ? VOICE_LAB_MODEL_ID : '';
        };
        const save = button('Save Voice setup', () => {
            void this.voice.save({ type: type.value as VoiceProfile['type'], endpoint: endpoint.value.trim(),
                model: model.value.trim() }).then(() => this.refreshVoice(), error => {
                this.voiceMessage = String(error); this.render();
            });
        });
        save.disabled = ['requesting', 'recording', 'processing'].includes(this.voiceRecording.state);
        form.onsubmit = event => { event.preventDefault(); save.click(); };
        form.append(save); section.append(form);
        const status = element('p', this.voiceMessage, 'dope-ai-message');
        status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); section.append(status);
        const capture = this.voiceRecording;
        if (this.voiceProfile) {
            const actions = capture.state === 'recording' ?
                [button('Stop test recording', () => capture.stop()), button('Cancel test recording', () => capture.cancel())] :
                capture.state === 'requesting' || capture.state === 'processing' ?
                    [button('Cancel test', () => capture.cancel())] :
                    [button('Record test', () => void capture.start())];
            for (const action of actions) action.classList.add('dope-voice-action');
            section.append(...actions);
            const state = element('p', capture.state === 'requesting' ? 'Waiting for microphone access…' :
                capture.state === 'recording' ? 'Recording… (30 seconds maximum)' :
                capture.state === 'processing' ? 'Processing recording…' : capture.error);
            state.setAttribute('role', 'status'); state.setAttribute('aria-live', 'polite'); section.append(state);
        }
        const speech = element('section'); speech.setAttribute('aria-label', 'Local speech synthesis');
        speech.append(element('h4', 'Speech synthesis'), element('p',
            'Optional local Piper HTTP service. Configure its /synthesize route separately. Piper returns WAV audio; setup does not confirm that the service is running.'));
        const speechForm = element('form');
        const speechEndpoint = field(speechForm, 'Piper localhost /synthesize endpoint', 'synthesisEndpoint',
            this.synthesisProfile?.endpoint ?? 'http://127.0.0.1:5000/synthesize');
        const speechSave = button('Save speech synthesis setup', () => {
            void this.voice.saveSynthesis({ type: 'piper', endpoint: speechEndpoint.value.trim() })
                .then(() => { this.synthesisMessage = 'Piper configured; service availability untested.'; void this.refreshVoice(); },
                    error => { this.synthesisMessage = String(error); this.render(); });
        });
        speechForm.onsubmit = event => { event.preventDefault(); speechSave.click(); };
        speechForm.append(speechSave); speech.append(speechForm);
        const speechStatus = element('p', this.synthesisMessage, 'dope-ai-message');
        speechStatus.setAttribute('role', 'status'); speechStatus.setAttribute('aria-live', 'polite'); speech.append(speechStatus);
        if (this.synthesisProfile) {
            speech.append(button('Test speech', () => void this.testSpeech(), !!this.synthesisRequest));
            if (this.synthesisRequest || this.speechAudio) speech.append(button('Stop speech test', () => this.stopSpeech()));
        }
        section.append(speech);
        this.content.append(section);
    }

    private stopSpeech(): void {
        const request = this.synthesisRequest;
        this.synthesisRequest = undefined;
        if (request) void this.voice.cancelSynthesis(request);
        this.speechAudio?.pause(); this.speechAudio = undefined;
        if (this.speechUrl) URL.revokeObjectURL(this.speechUrl);
        this.speechUrl = undefined;
        this.synthesisMessage = 'Speech test stopped.';
        if (!this.isDisposed) this.render();
    }

    private async testSpeech(): Promise<void> {
        this.stopSpeech();
        const request = crypto.randomUUID(); this.synthesisRequest = request;
        this.synthesisMessage = 'Synthesizing a local test phrase…'; this.render();
        try {
            const encoded = await this.voice.synthesize('This is a local speech test.', request);
            if (this.synthesisRequest !== request || this.isDisposed) return;
            const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
            this.speechUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
            const audio = new Audio(this.speechUrl); this.speechAudio = audio;
            audio.onended = () => { if (this.speechAudio === audio) this.stopSpeech(); };
            audio.onerror = () => { if (this.speechAudio === audio) {
                this.stopSpeech(); this.synthesisMessage = 'Speech playback failed. Check the audio device.'; this.render(); } };
            await audio.play();
            if (this.synthesisRequest === request) { this.synthesisRequest = undefined;
                this.synthesisMessage = 'Piper test audio is playing.'; this.render(); }
        } catch (error) {
            if (this.synthesisRequest === request) { this.stopSpeech();
                this.synthesisMessage = `Speech test unavailable: ${String(error)}`; this.render(); }
        }
    }

    private renderModels(): void {
        const state = this.controller.state;
        const section = element('section'); section.setAttribute('aria-label', 'AI models');
        section.append(element('h3', 'Models'));
        if (!state?.registry.models.length) section.append(element('p', 'No models discovered yet. Add or refresh a connection.'));
        for (const model of state?.registry.models ?? []) {
            const connection = state!.registry.connections.find(item => item.id === model.connectionId);
            const row = element('div', undefined, 'dope-ai-model');
            row.append(element('span', `${connection?.alias ?? 'Removed connection'} · ${model.label} · ${
                connection?.config.type === 'codex' ? 'Agent Runtime (not general Chat)' : model.locality} · ${model.state} · ${
                model.enabled ? 'enabled' : 'disabled'}`));
            if (connection) row.append(button('Open connection', () => {
                this.controller.selectedId = connection.id; this.surface = 'connections';
                void this.controller.select(connection.id);
            }));
            section.append(row);
        }
        this.content.append(section);
    }

    private renderMCP(): void {
        const section = element('section', undefined, 'dope-ai-mcp');
        section.setAttribute('aria-label', 'MCP Servers');
        section.append(element('h3', 'MCP Servers'), element('p',
            'Global server registrations are visible in every project. Registration does not install a package, start a server, connect to it, or authorize tool calls. Install and verify an executable separately before registering its absolute path.'));
        const project = this.mcp.project;
        section.append(element('p', project?.projectKey ? 'Current project: selection available.' :
            'Current project: open one local project to enable a server.'));
        section.append(button('Refresh MCP Servers', () => void this.refreshMCP(), this.mcp.busy));
        section.append(button('Add existing server', () => { this.mcpEditing = 'new'; this.render(); }, this.mcp.busy));
        const catalog = this.mcp.registry;
        if (!catalog) section.append(element('p', 'Global MCP catalog unavailable. Refresh to retry.'));
        else if (!catalog.servers.length) section.append(element('p', 'No global MCP servers registered. Add an existing executable to begin.'));
        for (const server of catalog?.servers ?? []) {
            const row = element('section', undefined, 'dope-ai-mcp-server');
            row.setAttribute('aria-label', `MCP server ${server.name}`);
            const view = project?.servers.find(item => item.serverId === server.id);
            const enabled = view?.state === 'active' || view?.state === 'unconfigured' || view?.state === 'unavailable';
            row.append(element('h4', server.name), element('p', `ID: ${server.id} · Global: ${server.lifecycle} · Configuration: ${server.configStatus}`),
                element('p', `Executable: ${server.config.command}`),
                ...(server.config.launch ? [element('p', `Isolated bridge: 127.0.0.1:${server.config.launch.bridgePort} · Installation: ${server.config.launch.installRoot}`)] : []),
                element('p', `Connection health: unverified. No server is started by this view.`),
                element('p', `This project: ${!project?.projectKey ? 'no project selected' :
                    server.lifecycle === 'disabled' ? 'disabled globally' :
                    view?.state === 'unconfigured' ? 'configuration needs attention' :
                    view?.state === 'unavailable' ? 'connection unavailable' :
                    enabled ? 'enabled for this project; connection unverified' : 'disabled for this project'}`));
            if (server.lifecycle === 'disabled') row.append(element('p', 'Enable global availability through Edit global server before selecting it for a project.'));
            if (server.configStatus === 'needs-credential') row.append(element('p',
                'Secure credential is missing or needs repair. Project enablement is unavailable until the global configuration is repaired.'));
            if (view?.state === 'unavailable') row.append(element('p', 'Connection unavailable. Check the executable and transport, then refresh.'));
            if (server.config.launch) row.append(element('p',
                `Bridge token: ${this.mcp.credentialStatuses.get(server.id) ?? 'unavailable'} · Connection health: not checked here`));
            const actions = element('div', undefined, 'dope-ai-actions');
            const toggle = button(enabled ? 'Disable for this project' : 'Enable for this project',
                () => void this.mcp.setEnabled(server, !enabled),
                this.mcp.busy || !project?.projectKey || server.lifecycle === 'disabled' || server.configStatus !== 'configured');
            toggle.setAttribute('aria-pressed', String(enabled));
            actions.append(toggle, button('Edit global server', () => { this.mcpEditing = server.id; this.render(); }, this.mcp.busy),
                button('Remove global server', () => {
                    if (window.confirm(`Remove ${server.name} from the global MCP catalog?`)) void this.mcp.remove(server.id);
                }, this.mcp.busy));
            if (!server.config.launch || server.lifecycle === 'disabled')
                actions.append(button('Set bridge token', () => {
                    this.mcpTokenEditing = this.mcpTokenEditing === server.id ? undefined : server.id;
                    this.render();
                }, this.mcp.busy));
            row.append(actions);
            if (this.mcpTokenEditing === server.id) {
                const tokenForm = element('form');
                tokenForm.setAttribute('aria-label', `Set secure bridge token for ${server.name}`);
                const secret = field(tokenForm, 'Bridge token (stored only in OS secure storage)', 'bridgeToken', '', true);
                secret.required = true; secret.minLength = 32; secret.maxLength = 256;
                const submit = button('Save bridge token', () => {}, this.mcp.busy);
                submit.type = 'submit'; tokenForm.append(submit);
                tokenForm.addEventListener('submit', event => {
                    event.preventDefault();
                    void this.mcp.setBridgeToken(server, secret.value).then(saved => {
                        secret.value = '';
                        if (saved) this.mcpTokenEditing = undefined;
                        this.render();
                    });
                });
                row.append(tokenForm);
            }
            if (this.mcpEditing === server.id) this.renderMCPForm(row, server);
            section.append(row);
        }
        if (this.mcpEditing === 'new') this.renderMCPForm(section);
        for (const view of project?.servers ?? []) if (view.state === 'uninstalled')
            section.append(element('p', `Previously selected server ${view.serverId} is missing from the global catalog. Register it again and review project selection.`));
        this.content.append(section);
    }

    private renderMCPForm(parent: HTMLElement, existing?: MCPServer): void {
        const form = element('form');
        form.setAttribute('aria-label', existing ? `Edit global server ${existing.name}` : 'Register existing MCP server globally');
        form.append(element('h4', existing ? 'Edit global server' : 'Add existing server'));
        const id = field(form, 'Server ID (lowercase letters, digits, hyphens)', 'id', existing?.id);
        id.required = true; id.readOnly = !!existing; id.pattern = '[a-z][a-z0-9-]*';
        const name = field(form, 'Display name', 'name', existing?.name); name.required = true;
        const command = field(form, 'Absolute executable path (already installed)', 'command', existing?.config.command);
        command.required = true;
        const installRoot = field(form, 'Isolated installation root (optional until P5)', 'installRoot',
            existing?.config.launch?.installRoot);
        const bridgePort = field(form, 'Local editor bridge port (optional until P5)', 'bridgePort',
            existing?.config.launch ? String(existing.config.launch.bridgePort) : '');
        bridgePort.type = 'number'; bridgePort.min = '1024'; bridgePort.max = '65535';
        field(form, 'Bridge URL environment variable', 'bridgeUrlEnv', existing?.config.launch?.environment.bridgeUrl);
        field(form, 'Bridge token environment variable', 'bridgeTokenEnv', existing?.config.launch?.environment.bridgeToken);
        field(form, 'Project root environment variable', 'projectRootEnv', existing?.config.launch?.environment.projectRoot);
        const lifecycleLabel = element('label', 'Global availability');
        const lifecycle = element('select'); lifecycle.name = 'lifecycle';
        for (const optionValue of ['installed', 'disabled'] as const) {
            const option = element('option', optionValue === 'installed' ? 'Registered / available' : 'Disabled globally');
            option.value = optionValue; option.selected = optionValue === (existing?.lifecycle ?? 'installed'); lifecycle.append(option);
        }
        lifecycleLabel.append(lifecycle); form.append(lifecycleLabel);
        form.append(element('p', 'Register the executable first. Then set its bridge token in OS secure storage and edit the server to add an isolated launch profile. A configured server must be disabled globally before its token can be rotated. Connection checks occur only when explicitly requested by an authorized operation.'));
        const save = button(existing ? 'Save global server' : 'Register existing server', () => {}, this.mcp.busy);
        save.type = 'submit'; form.append(save);
        form.append(button('Cancel', () => { this.mcpEditing = undefined; this.render(); }));
        form.addEventListener('submit', event => {
            event.preventDefault();
            const rootValue = value(form, 'installRoot').trim();
            const portValue = value(form, 'bridgePort').trim();
            if (!!rootValue !== !!portValue) {
                this.mcp.message = 'Enter both installation root and bridge port, or leave both empty.';
                this.render(); return;
            }
            if (rootValue && !existing?.credential) {
                this.mcp.message = 'Register the server without a launch profile, set its secure bridge token, then edit the launch profile.';
                this.render(); return;
            }
            const server: MCPServer = { version: 1, registrationRevision: existing?.registrationRevision ?? 1,
                id: value(form, 'id'), name: value(form, 'name'), lifecycle: lifecycle.value as MCPServer['lifecycle'],
                configStatus: existing?.configStatus ?? 'configured', config: { transport: 'stdio', command: value(form, 'command'), args: [],
                    ...(rootValue ? { launch: { mode: 'isolated-loopback-bridge', installRoot: rootValue,
                        bridgePort: Number(portValue), environment: {
                            bridgeUrl: value(form, 'bridgeUrlEnv').trim(),
                            bridgeToken: value(form, 'bridgeTokenEnv').trim(),
                            projectRoot: value(form, 'projectRootEnv').trim() } } } : {}) },
                ...(existing?.credential ? { credential: existing.credential } : {}) };
            void this.mcp.save(server, !existing).then(saved => { if (saved) { this.mcpEditing = undefined; this.render(); } });
        });
        parent.append(form);
    }

    private renderRoles(): void {
        const state = this.controller.state;
        const snapshot = this.roles.snapshot;
        const layout = element('div', undefined, 'dope-ai-layout');
        const list = element('nav'); list.setAttribute('aria-label', 'AI roles');
        list.append(element('h3', 'Roles'));
        for (const roleId of AI_ROLE_IDS) {
            const policy = snapshot?.policies.find(item => item.roleId === roleId);
            const row = button('', () => this.roles.select(roleId), this.roles.busy);
            row.className = 'dope-ai-connection';
            row.setAttribute('aria-current', String(this.roles.selectedId === roleId));
            const details = ROLE_DETAILS[roleId];
            const health = snapshot && state ? roleResolution(snapshot, state, roleId, true).health : 'loading';
            row.append(element('strong', details.name), element('span', details.purpose),
                element('span', `Preferred: ${roleEntryLabel(policy?.preferred, state)}`),
                element('span', `${policy?.fallbacks.length ?? 0} fallbacks · ${health}`),
                element('span', policy ? this.roleSummary(policy) : ''));
            list.append(row);
        }
        const detail = element('section', undefined, 'dope-ai-role-editor');
        detail.setAttribute('aria-label', 'Role policy editor');
        if (this.roles.draft) this.renderRoleEditor(detail, this.roles.draft);
        else detail.append(element('p', 'Role policy is loading.'));
        layout.append(list, detail); this.content.append(layout);
    }

    private roleSummary(policy: AIRolePolicy): string {
        const parts: string[] = [policy.hard.locality];
        if (policy.hard.requiredCapabilities.length) parts.push(policy.hard.requiredCapabilities.join(', '));
        if (policy.hard.minimumKnownContextTokens) parts.push(`context ≥ ${policy.hard.minimumKnownContextTokens}`);
        if (policy.hard.hostedProjectData === 'forbidden') parts.push('no hosted egress');
        if (policy.preferences.length) parts.push(policy.preferences.join(', '));
        return parts.join(' · ');
    }

    private renderRoleEditor(detail: HTMLElement, draft: AIRolePolicy): void {
        const info = ROLE_DETAILS[draft.roleId];
        const heading = element('h3', info.name); heading.tabIndex = -1;
        detail.append(heading, element('p', info.purpose));
        if (['coding-agent', 'background', 'deep-reasoning'].includes(draft.roleId))
            detail.append(element('p', 'No active consumer yet'));
        if (draft.roleId === 'coding-agent')
            detail.append(element('p', 'Coding Agent always requires agentExecution. Policy may narrow eligible targets further.'));
        detail.append(element('p', info.authority, 'dope-ai-role-authority'));
        detail.append(element('p', 'Global role policy can restrict hosted egress; the initiating feature must approve it.'));
        const entries = element('div');
        entries.append(element('h4', 'Preferred target'));
        this.renderEntry(entries, draft.preferred, -1);
        entries.append(element('h4', `Fallbacks (${draft.fallbacks.length})`));
        for (const [index, entry] of draft.fallbacks.entries()) this.renderEntry(entries, entry, index);
        entries.append(button('Add fallback', () => this.roles.edit(policy => ({ ...policy,
            allowFallback: true, fallbacks: [...policy.fallbacks, { type: 'constraints', hard: emptyRoleHard(), preferences: [] }] })),
            this.roles.busy || !draft.preferred || draft.fallbacks.length >= 8));
        detail.append(entries);
        const fallback = element('label', 'Allow fallback before useful output');
        const fallbackInput = element('input'); fallbackInput.type = 'checkbox'; fallbackInput.checked = draft.allowFallback;
        fallbackInput.addEventListener('change', () => this.roles.edit(policy => ({ ...policy, allowFallback: fallbackInput.checked })));
        fallback.append(fallbackInput); detail.append(fallback);
        detail.append(element('h4', 'Global hard constraints'));
        this.renderHard(detail, draft.hard, hard => this.roles.edit(policy => ({ ...policy, hard })));
        detail.append(element('h4', 'Soft preferences'));
        this.renderPreferences(detail, draft.preferences, preferences => this.roles.edit(policy => ({ ...policy, preferences })));
        const saveRole = button('Save role', () => void this.roles.save(), this.roles.busy || !this.roles.dirty);
        saveRole.classList.add('dope-action-primary');
        detail.append(saveRole);
        detail.append(button('Discard edits', () => this.roles.select(draft.roleId), this.roles.busy || !this.roles.dirty));
        this.renderEligibility(detail, draft);
    }

    private renderEntry(parent: HTMLElement, entry: AIRolePolicyEntry | undefined, fallbackIndex: number): void {
        const wrapper = element('div', undefined, 'dope-ai-role-entry');
        const update = (next?: AIRolePolicyEntry) => this.roles.edit(policy => fallbackIndex < 0 ?
            { ...policy, preferred: next, fallbacks: next ? policy.fallbacks : [] } :
            { ...policy, fallbacks: policy.fallbacks.map((item, index) => index === fallbackIndex ? next! : item) });
        const typeLabel = element('label', fallbackIndex < 0 ? 'Preferred target type' : `Fallback ${fallbackIndex + 1} target type`);
        const type = element('select');
        for (const [value, label] of [['', 'Not configured'], ['exact', 'Exact model'], ['constraints', 'Matching constraints']]) {
            if (fallbackIndex >= 0 && !value) continue;
            const option = element('option', label); option.value = value; option.selected = (entry?.type ?? '') === value; type.append(option);
        }
        type.addEventListener('change', () => update(type.value === 'exact' ?
            { type: 'exact', target: this.firstTarget() } : type.value === 'constraints' ?
                { type: 'constraints', hard: emptyRoleHard(), preferences: [] } : undefined));
        typeLabel.append(type); wrapper.append(typeLabel);
        if (entry?.type === 'exact') {
            const label = element('label', 'Model'); const select = element('select');
            const state = this.controller.state;
            const targets = state?.registry.models.map(model => ({ connectionId: model.connectionId, modelId: model.providerModelKey })) ?? [];
            if (!targets.some(target => target.connectionId === entry.target.connectionId && target.modelId === entry.target.modelId))
                targets.unshift(entry.target);
            for (const target of targets) {
                const option = element('option', state ? roleTargetLabel(target, state) : `${target.connectionId} · ${target.modelId}`);
                option.value = JSON.stringify(target);
                option.selected = target.connectionId === entry.target.connectionId && target.modelId === entry.target.modelId;
                select.append(option);
            }
            select.addEventListener('change', () => update({ type: 'exact', target: JSON.parse(select.value) }));
            label.append(select); wrapper.append(label);
        } else if (entry?.type === 'constraints') {
            this.renderHard(wrapper, entry.hard, hard => update({ ...entry, hard }));
            this.renderPreferences(wrapper, entry.preferences, preferences => update({ ...entry, preferences }));
        }
        if (fallbackIndex >= 0) {
            wrapper.draggable = true;
            wrapper.addEventListener('dragstart', event => event.dataTransfer?.setData('text/plain', String(fallbackIndex)));
            wrapper.addEventListener('dragover', event => event.preventDefault());
            wrapper.addEventListener('drop', event => {
                event.preventDefault();
                const from = event.dataTransfer?.getData('text/plain') ?? '';
                if (/^\d+$/.test(from)) this.roles.move(Number(from), fallbackIndex);
            });
            wrapper.append(button('Move Up', () => this.moveFallback(fallbackIndex, fallbackIndex - 1), fallbackIndex === 0),
                button('Move Down', () => this.moveFallback(fallbackIndex, fallbackIndex + 1),
                    fallbackIndex === (this.roles.draft?.fallbacks.length ?? 0) - 1),
                button('Remove fallback', () => this.roles.edit(policy => ({ ...policy,
                    fallbacks: policy.fallbacks.filter((_, index) => index !== fallbackIndex) }))));
        }
        parent.append(wrapper);
    }

    private moveFallback(from: number, to: number): void {
        this.roles.move(from, to);
        queueMicrotask(() => this.content.querySelectorAll('.dope-ai-role-entry')[to + 1]?.
            querySelector<HTMLButtonElement>('button')?.focus());
    }

    private firstTarget(): { connectionId: string; modelId: string } {
        const model = this.controller.state?.registry.models[0];
        return model ? { connectionId: model.connectionId, modelId: model.providerModelKey } :
            { connectionId: '', modelId: '' };
    }

    private renderHard(parent: HTMLElement, hard: AIRoleHardConstraints, update: (next: AIRoleHardConstraints) => void): void {
        const locality = element('label', 'Locality'); const select = element('select');
        for (const optionValue of ['any', 'local-only', 'hosted-only'] as const) {
            const option = element('option', optionValue); option.value = optionValue;
            option.selected = hard.locality === optionValue; select.append(option);
        }
        select.addEventListener('change', () => update({ ...hard, locality: select.value as AIRoleHardConstraints['locality'] }));
        locality.append(select); parent.append(locality);
        const context = element('label', 'Minimum known context tokens'); const input = element('input');
        input.type = 'number'; input.min = '0'; input.step = '1';
        input.value = hard.minimumKnownContextTokens?.toString() ?? '';
        input.addEventListener('change', () => {
            const { minimumKnownContextTokens: _old, ...rest } = hard;
            update(input.value ? { ...rest, minimumKnownContextTokens: Number(input.value) } : rest);
        });
        context.append(input); parent.append(context);
        for (const capability of ['conversationalText', 'streaming', 'structuredOutput', 'toolCalling', 'agentExecution'] as const) {
            const label = element('label', `Require ${capability}`); const checkbox = element('input');
            checkbox.type = 'checkbox'; checkbox.checked = hard.requiredCapabilities.includes(capability);
            checkbox.addEventListener('change', () => update({ ...hard, requiredCapabilities: checkbox.checked ?
                [...hard.requiredCapabilities, capability] : hard.requiredCapabilities.filter(item => item !== capability) }));
            label.append(checkbox); parent.append(label);
        }
        const hosted = element('label', 'Forbid hosted project-data egress'); const checkbox = element('input');
        checkbox.type = 'checkbox'; checkbox.checked = hard.hostedProjectData === 'forbidden';
        checkbox.addEventListener('change', () => update({ ...hard,
            hostedProjectData: checkbox.checked ? 'forbidden' : 'requires-feature-authorization' }));
        hosted.append(checkbox); parent.append(hosted);
        const flags = element('label', 'Enabled and usable models are always required for execution.');
        parent.append(flags);
    }

    private renderPreferences(parent: HTMLElement, preferences: readonly AIRoleSoftPreference[],
        update: (next: AIRoleSoftPreference[]) => void): void {
        for (const preference of ['prefer-local', 'prefer-hosted', 'prefer-reasoning-capable', 'prefer-larger-context'] as const) {
            const label = element('label', preference.replaceAll('-', ' ')); const checkbox = element('input');
            checkbox.type = 'checkbox'; checkbox.checked = preferences.includes(preference);
            checkbox.addEventListener('change', () => update(checkbox.checked ? [...preferences, preference] :
                preferences.filter(item => item !== preference)));
            label.append(checkbox); parent.append(label);
        }
    }

    private renderEligibility(detail: HTMLElement, draft: AIRolePolicy): void {
        const state = this.controller.state; const snapshot = this.roles.snapshot;
        detail.append(element('h4', 'Current eligible targets'));
        detail.append(element('p', 'Preview assumes no feature egress approval. A feature may impose stronger constraints.'));
        if (!state || !snapshot) return;
        try {
            const configured = roleResolution({ ...snapshot, policies: snapshot.policies.map(item =>
                item.roleId === draft.roleId ? draft : item) }, state, draft.roleId, false);
            for (const candidate of configured.candidates) detail.append(element('p',
                `${roleTargetLabel(candidate.target, state)} · Eligible under current policy`));
            for (const excluded of configured.excluded) if (excluded.target &&
                excluded.reason !== 'already-candidate') detail.append(element('p',
                `Configured ${roleTargetLabel(excluded.target, state)} · ${
                    ROLE_REASON_LABELS[excluded.reason] ?? 'Ineligible'}`));
            if (!configured.candidates.length && !configured.excluded.length && draft.preferred)
                detail.append(element('p', 'No models match this role policy.'));
            detail.append(element('h4', 'Available model suggestions'));
            detail.append(element('p', 'Suggestions use the global hard constraints; a preferred entry may narrow them.'));
            const previewPolicy: AIRolePolicy = { ...draft, preferred: { type: 'constraints', hard: emptyRoleHard(),
                preferences: draft.preferences }, fallbacks: [], allowFallback: false };
            const preview = roleResolution({ ...snapshot, policies: snapshot.policies.map(item =>
                item.roleId === draft.roleId ? previewPolicy : item) }, state, draft.roleId, false);
            for (const candidate of preview.candidates) detail.append(element('p',
                `${roleTargetLabel(candidate.target, state)} · Available under global constraints`));
            for (const excluded of preview.excluded) if (excluded.target && excluded.reason !== 'already-candidate')
                detail.append(element('p', `${roleTargetLabel(excluded.target, state)} · ${
                    ROLE_REASON_LABELS[excluded.reason] ?? 'Ineligible'}`));
            if (!preview.candidates.length && !preview.excluded.length) detail.append(element('p', 'No models available.'));
        } catch { detail.append(element('p', 'Review constraints to see eligibility.')); }
    }

    private renderDetail(detail: HTMLElement, connection: AIConnection): void {
        const controller = this.controller;
        const state = controller.state!;
        detail.append(element('h3', connection.alias), element('p', `Health: ${connectionHealth(state, connection)}`));
        detail.append(element('p', `Provider: ${connection.config.type === 'codex' ? 'Codex / Agent Runtime (App Server)' : connection.config.type}`));
        detail.append(element('p', `Lifecycle: ${connection.lifecycle}`));
        if (connection.config.type === 'local') detail.append(element('p', localPiReadiness(state, connection)));
        if (connection.preferredModelId) detail.append(element('p', `Preferred model: ${connection.preferredModelId}`));
        if ('endpoint' in connection.config && connection.config.endpoint)
            detail.append(element('p', `Endpoint: ${safeEndpoint(connection.config.endpoint)}`));
        if (connection.config.type === 'codex') this.renderCodexAccount(detail, connection);
        else {
            const credential = controller.credential;
            detail.append(element('p', `Credential: ${credential?.effectiveSource ?? 'none'} · ${credential?.sources.map(item =>
                `${item.source}${item.name ? ` (${item.name})` : ''}: ${item.status}`).join(', ') ?? 'checking'}`));
        }
        const actions = element('div', undefined, 'dope-ai-actions');
        actions.append(button('Edit', () => { this.editing = !this.editing; this.render(); }, controller.busy),
            button('Refresh Models', () => void controller.check(connection.id, 'refresh'), controller.busy || connection.lifecycle === 'disabled' ||
                (connection.config.type === 'codex' && (connection.codexAccount?.status !== 'signed-in' ||
                    connection.codexAccount.planUsage !== 'available'))),
            ...(connection.config.type === 'codex' ? [] : [button('Reconnect', () => void controller.check(connection.id, 'reconnect'),
                controller.busy || connection.lifecycle === 'disabled')]),
            button('Test Connection', () => void this.test(connection.id), controller.busy || connection.lifecycle === 'disabled' ||
                (connection.config.type === 'codex' && (connection.codexAccount?.status !== 'signed-in' ||
                    connection.codexAccount.planUsage !== 'available'))),
            button(connection.lifecycle === 'enabled' ? 'Disable' : 'Enable', () => void controller.run(() =>
                controller.mutate({ type: 'update-connection', id: connection.id, changes: {
                    alias: connection.alias, config: connection.config,
                    lifecycle: connection.lifecycle === 'enabled' ? 'disabled' : 'enabled' } }),
                'Connection state could not be changed.'), controller.busy),
            button('Remove', () => {
                if (window.confirm(`Remove connection ${connection.alias}?`)) void controller.remove(connection.id);
            }, controller.busy));
        detail.append(actions);
        if (connection.config.type === 'codex') detail.append(element('p',
            'Test Connection uses zero project data in a scratch/empty root with mutation disabled; it may consume a tiny amount of ChatGPT plan usage.'));
        if (this.editing) this.renderForm(detail, connection);
        const models = state.registry.models.filter(model => model.connectionId === connection.id);
        const disclosure = button(`Models (${models.length}) ${this.modelsOpen ? '▾' : '▸'}`, () => {
            this.modelsOpen = !this.modelsOpen; this.render();
        });
        disclosure.setAttribute('aria-expanded', String(this.modelsOpen)); detail.append(disclosure);
        if (this.modelsOpen) for (const model of models) {
            const row = element('div', undefined, 'dope-ai-model');
            const loadedContext = state.loadedLocalModels?.find(item => item.connectionId === connection.id &&
                item.providerModelKey === model.providerModelKey)?.contextWindowTokens;
            const capabilities = Object.entries(model.capabilities).map(([name, item]) =>
                `${name}: ${item.value === undefined ? 'unknown' : item.value ? 'yes' : 'no'} (${item.source})`).join(', ');
            row.append(element('span', `${model.label} · ${connection.config.type === 'codex' ? 'Agent Runtime (not general Chat) · ' : ''}${model.state} · ${capabilities} · context ${
                model.locality === 'local' ? loadedContext ?? 'unknown' : model.limits.contextWindowTokens.value ?? 'unknown'} (${
                model.locality === 'local' ? loadedContext ? 'loaded' : 'unknown' : model.limits.contextWindowTokens.source})`),
                button(model.enabled ? 'Disable model' : 'Enable model', () => void controller.toggleModel(
                    connection.id, model.providerModelKey, !model.enabled), controller.busy));
            if (connection.config.type === 'local') {
                const verify = button('Verify Coding Agent tools', () =>
                    void controller.verifyLocalAgentExecution(connection.id, model.providerModelKey),
                    controller.busy || !model.enabled || model.state !== 'ready' ||
                    loadedContext === undefined);
                verify.dataset.verifyModel = model.providerModelKey;
                row.append(verify);
            }
            detail.append(row);
        }
        const tested = state.tests.find(item => item.connectionId === connection.id);
        if (tested) detail.append(element('p', `Last test: ${tested.latencyMs} ms${tested.hostedCostPossible ? ' · hosted usage may incur cost' : ''}`));
    }

    private renderCodexAccount(detail: HTMLElement, connection: AIConnection): void {
        const controller = this.controller;
        const account = connection.codexAccount;
        detail.append(element('p', `Codex App Server: ${connectionHealth(controller.state!, connection)}`),
            element('p', `Selected ChatGPT account: ${account?.accountLabel ?? 'none'} · ${account?.status ?? 'unknown'} · plan use ${
                account?.planUsage ?? 'unknown'}`));
        detail.append(element('p', 'Uses eligible ChatGPT plan authorization, not an OpenAI API key. No API-key billing fallback.'));
        const usage = element('a', 'Manage ChatGPT usage and settings');
        usage.href = 'https://chatgpt.com/settings/usage'; usage.target = '_blank'; usage.rel = 'noopener noreferrer';
        detail.append(usage, element('p', 'In ChatGPT, open Settings → Usage to view plan usage and app limits.'));
        const actions = element('div', undefined, 'dope-ai-actions');
        actions.append(button('Continue with ChatGPT', () => void controller.signIn(connection.id), controller.busy),
            button('Refresh account status', () => void controller.refreshAccounts(connection.id), controller.busy));
        detail.append(actions);
        for (const registered of controller.accounts) {
            const row = element('div', undefined, 'dope-ai-model');
            row.append(element('span', `${registered.label} · ${registered.status} · plan use ${registered.planUsage}${
                registered.id === account?.accountId ? ' · selected' : ''}`));
            row.append(button(`Use ${registered.label}`, () => void controller.selectAccount(connection, registered),
                controller.busy || registered.id === account?.accountId),
                button(`Reauthorize ${registered.label}`, () => void controller.signIn(connection.id, registered.id), controller.busy),
                button(`Sign out ${registered.label}`, () => {
                    if (window.confirm(`Sign out ${registered.label}?`)) void controller.signOut(connection, registered);
                }, controller.busy || registered.status === 'signed-out'));
            detail.append(row);
        }
    }

    private async test(id: string): Promise<void> {
        try {
            const hosted = await this.controller.testDisclosure(id);
            if (hosted && !window.confirm(this.controller.state?.registry.connections.find(item => item.id === id)?.config.type === 'codex' ?
                'Test Connection uses zero project data and may consume a tiny amount of ChatGPT plan usage. Continue?' :
                'Test Connection sends a small hosted request that may incur cost. Continue?')) return;
            await this.controller.check(id, 'test');
        } catch { this.controller.message = 'Test availability could not be checked.'; this.render(); }
    }

    private renderForm(detail: HTMLElement, existing?: AIConnection): void {
        const setups = this.controller.setups;
        detail.append(element('h3', existing ? 'Edit Connection' : 'Add Connection'));
        if (!existing && !this.controller.state?.registry.connections.length)
            detail.append(element('p', 'Local runtimes run on your machine; hosted providers use an account and may incur cost.'));
        const form = element('form');
        const label = element('label', 'Provider');
        const select = element('select'); select.name = 'provider';
        for (const setup of setups) {
            const option = element('option', setup.type === 'codex' ? 'Codex / Agent Runtime · ChatGPT plan' :
                `${setup.locality} · ${setup.type}`);
            option.value = setup.type; option.selected = setup.type === existing?.config.type;
            option.disabled = !!existing && (setup.type === 'codex') !== (existing.config.type === 'codex');
            select.append(option);
        }
        label.append(select); form.append(label);
        const alias = field(form, 'Alias', 'alias', existing?.alias); alias.required = true;
        const extra = element('div'); form.append(extra);
        const renderFields = () => {
            extra.replaceChildren();
            const setup = setups.find(item => item.type === select.value);
            if (!setup) return;
            if (select.value === 'codex') {
                extra.append(element('p', 'Continue with ChatGPT uses eligible ChatGPT plan authorization for Codex App Server. This is separate from OpenAI API-key setup and does not configure general Chat.'));
                return;
            }
            if (setup.fields.includes('runtime')) field(extra, 'Runtime', 'runtime',
                existing?.config.type === 'local' ? existing.config.runtime : 'lm-studio').readOnly = true;
            if (setup.fields.includes('endpoint')) {
                const endpoint = field(extra, 'Endpoint', 'endpoint',
                    existing?.config.type === select.value && 'endpoint' in existing.config ? existing.config.endpoint ?? '' :
                        select.value === 'local' ? 'http://127.0.0.1:1234/v1' : '');
                endpoint.required = true;
            }
            if (setup.fields.includes('preferredModelId')) field(extra, 'Preferred model ID', 'preferredModelId', existing?.preferredModelId);
            const credentialLabel = element('label', 'Credential source');
            const credentialSelect = element('select'); credentialSelect.name = 'source';
            const defaultSource = existing?.credential?.source ??
                (setup.credential === 'optional' ? '' : setup.environmentVariable ? 'environment' : 'session');
            if (setup.credential === 'optional') {
                const option = element('option', 'none'); option.value = '';
                option.selected = !defaultSource;
                credentialSelect.append(option);
            }
            for (const source of setup.credentialSources) {
                const option = element('option', source); option.value = source;
                option.selected = source === defaultSource;
                credentialSelect.append(option);
            }
            credentialLabel.append(credentialSelect); extra.append(credentialLabel);
            const secret = field(extra, 'New credential (never displayed)', 'secret', '', true);
            const environmentName = setup.environmentVariable ? undefined : field(extra, 'Environment variable name',
                'environmentName', existing?.credential?.source === 'environment' ? existing.credential.name : '');
            const updateSecret = () => {
                secret.parentElement!.hidden = !credentialSelect.value || credentialSelect.value === 'environment';
                if (environmentName) environmentName.parentElement!.hidden = credentialSelect.value !== 'environment';
            };
            credentialSelect.addEventListener('change', updateSecret); updateSecret();
            if (setup.environmentVariable) extra.append(element('p', `Environment variable: ${setup.environmentVariable}`));
            if (select.value === 'local' && !existing) extra.append(button('Detect Local runtime', () => {
                void this.controller.detectLocal().then(config => {
                    if (config?.type === 'local') (form.elements.namedItem('endpoint') as HTMLInputElement).value = config.endpoint;
                    else { this.controller.message = 'No supported Local runtime detected.'; this.render(); }
                }).catch(() => { this.controller.message = 'Local detection failed.'; this.render(); });
            }));
        };
        select.addEventListener('change', renderFields); renderFields();
        const save = element('button', existing ? 'Save Connection' : 'Add Connection'); save.type = 'submit';
        save.classList.add('dope-action-primary');
        form.append(save);
        form.addEventListener('submit', event => {
            event.preventDefault();
            const setup = setups.find(item => item.type === select.value);
            if (!setup) return;
            if (select.value === 'codex') {
                const connection: AIConnection = { version: AI_REGISTRY_VERSION, id: existing?.id ?? crypto.randomUUID(),
                    alias: value(form, 'alias'), lifecycle: existing?.lifecycle ?? 'enabled',
                    config: { type: 'codex', runtime: 'app-server' },
                    ...(existing?.codexAccount ? { codexAccount: existing.codexAccount } : {}) };
                void this.controller.save(connection, !existing).then(async saved => {
                    if (saved) { this.editing = false; this.render(); if (!existing) await this.controller.signIn(connection.id); }
                });
                return;
            }
            const source = value(form, 'source') as 'environment' | 'session' | 'secure';
            const secret = value(form, 'secret');
            const config: AIConnectionConfig = select.value === 'local' ?
                { type: 'local', runtime: 'lm-studio', endpoint: value(form, 'endpoint') } :
                select.value === 'openai-compatible' ? { type: 'openai-compatible', endpoint: value(form, 'endpoint') } :
                    select.value === 'gemini' ? { type: 'gemini' } : { type: 'openai' };
            const connection: AIConnection = { version: AI_REGISTRY_VERSION, id: existing?.id ?? crypto.randomUUID(),
                alias: value(form, 'alias'), lifecycle: existing?.lifecycle ?? 'enabled', config,
                ...(setup.fields.includes('preferredModelId') && value(form, 'preferredModelId') ?
                    { preferredModelId: value(form, 'preferredModelId') } : {}),
                ...(source === 'environment' ?
                    { credential: { source, name: setup.environmentVariable ?? value(form, 'environmentName'), status: 'unknown' } } :
                    source === 'session' || source === 'secure' ? { credential: { source, status: 'unknown' } } : {}) };
            void this.controller.save(connection, !existing, secret, source === 'environment' ? undefined : source)
                .then(saved => { if (saved) { this.editing = false; this.render(); } });
        });
        detail.append(form);
    }

    protected override onActivateRequest(msg: Message): void { super.onActivateRequest(msg); this.node.focus(); }
    protected override onAfterAttach(msg: Message): void { super.onAfterAttach(msg); this.refresh(); }
    override dispose(): void { this.voiceRecording.dispose(); this.stopSpeech(); super.dispose(); }
}
