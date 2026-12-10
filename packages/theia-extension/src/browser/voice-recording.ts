import type { VoiceService } from '@dope/contracts/lib/voice-service';

export type RecordingState = 'idle' | 'requesting' | 'recording' | 'processing' | 'error';

const voiceModifiers = [['Ctrl', 'ctrlKey'], ['Alt', 'altKey'], ['Shift', 'shiftKey'], ['Meta', 'metaKey']] as const;

export function voiceKeyToken(event: KeyboardEvent): string | undefined {
    const code = event.code && event.code !== 'Unidentified' && !event.code.includes('+') ? event.code : undefined;
    if (code && /^(Control|Alt|Shift|Meta|OS)(Left|Right)?$/u.test(code)) {
        return code.startsWith('Control') ? 'Ctrl' : code.startsWith('OS') ? 'Meta' : code.replace(/(Left|Right)$/u, '');
    }
    if (code) return code;
    if (event.key && event.key !== 'Unidentified') return `key:${encodeURIComponent(event.key)}`;
    return event.keyCode ? `code:${event.keyCode}` : undefined;
}

export function updateVoiceKeys(pressed: Set<string>, event: KeyboardEvent): string | undefined {
    const token = voiceKeyToken(event);
    if (token) {
        if (event.type === 'keyup') pressed.delete(token);
        else pressed.add(token);
    }
    for (const [modifier, flag] of voiceModifiers) {
        if (event.type === 'keyup' && token === modifier || !event[flag]) pressed.delete(modifier);
        else pressed.add(modifier);
    }
    return token;
}

export function normalizeVoiceHotkey(value: string | null): string {
    const keys = value?.split('+');
    return keys?.length && keys.length <= 16 && keys.every(key => key.length > 0 && key.length <= 80 && !/\s/u.test(key)) ?
        value! : 'KeyV';
}

export function voiceHotkeyLabel(value: string): string {
    const keys = value.split('+');
    const modifiers = ['Ctrl', 'Alt', 'Meta', 'Shift'];
    return [...modifiers.filter(key => keys.includes(key)), ...keys.filter(key => !modifiers.includes(key))].map(key => {
        if (key.startsWith('key:')) {
            try { return decodeURIComponent(key.slice(4)); } catch { return key.slice(4); }
        }
        return key.startsWith('code:') ? `Key ${key.slice(5)}` : key.replace(/^Key([A-Z])$/u, '$1')
            .replace(/^Digit([0-9])$/u, '$1');
    }).join('+');
}

export function voiceComposerStatus(mode: 'text' | 'voice', capture: RecordingState,
    activeTurn: boolean, playback: string, error: string, hotkey = 'V'): string {
    if (capture === 'requesting') return 'Waiting for microphone access…';
    if (capture === 'recording') return 'Listening… Release to send.';
    if (capture === 'processing') return 'Microphone off. Transcribing…';
    if (capture === 'error') return `Microphone off. ${error}`;
    if (mode === 'text') return 'Microphone off.';
    if (playback) return `Microphone off. ${playback}`;
    if (activeTurn) return 'Microphone off. Answer queued or processing… Press and hold to interrupt.';
    return `Microphone off. Hold ${hotkey} or hold the mic to talk; release to send. Press again to interrupt.`;
}

export function appendDictation(draft: string, transcript: string): string {
    const text = transcript.trim();
    return text ? `${draft}${draft && !/\s$/u.test(draft) ? ' ' : ''}${text}` : draft;
}

export function dictationDraftForChat(owner: { workspace: string; chatId: string } | undefined,
    current: { workspace?: string; chatId?: string }, draft: string, transcript: string): string | undefined {
    return owner && owner.workspace === current.workspace && owner.chatId === current.chatId ?
        appendDictation(draft, transcript) : undefined;
}

async function wavBase64(blob: Blob): Promise<string> {
    const context = new AudioContext();
    try {
        const audio = await context.decodeAudioData(await blob.arrayBuffer());
        if (audio.duration > 30.5) throw new Error('Recording exceeded 30 seconds. Try again.');
        const rate = 16_000;
        const frames = Math.min(Math.floor(audio.duration * rate), 30 * rate);
        if (!frames) throw new Error('Recording is empty. Try again.');
        const bytes = new ArrayBuffer(44 + frames * 2);
        const view = new DataView(bytes);
        const label = (offset: number, value: string) => { for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i)); };
        label(0, 'RIFF'); view.setUint32(4, bytes.byteLength - 8, true); label(8, 'WAVE');
        label(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
        view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
        view.setUint16(32, 2, true); view.setUint16(34, 16, true);
        label(36, 'data'); view.setUint32(40, frames * 2, true);
        const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
        for (let i = 0; i < frames; i++) {
            const source = Math.min(audio.length - 1, Math.floor(i * audio.sampleRate / rate));
            const sample = Math.max(-1, Math.min(1, channels.reduce((sum, channel) => sum + channel[source], 0) / channels.length));
            view.setInt16(44 + i * 2, sample < 0 ? sample * 32768 : sample * 32767, true);
        }
        const raw = new Uint8Array(bytes);
        let binary = '';
        for (let i = 0; i < raw.length; i += 8192) binary += String.fromCharCode(...raw.subarray(i, i + 8192));
        return btoa(binary);
    } finally { await context.close(); }
}

export class VoiceRecording {
    state: RecordingState = 'idle';
    error = '';
    private recorder?: MediaRecorder;
    private stream?: MediaStream;
    private timer?: ReturnType<typeof setTimeout>;
    private generation = 0;
    private transcriptionRequest?: string;
    private levelContext?: AudioContext;
    private levelFrame?: number;
    level = 0;

    constructor(private readonly service: VoiceService, private readonly changed: () => void,
        private readonly completed: (text: string) => void,
        private readonly levelChanged: (level: number) => void = () => {}) {}

    async start(cancelAtLimit = false): Promise<void> {
        if (this.state === 'requesting' || this.state === 'recording' || this.state === 'processing') return;
        this.error = '';
        const generation = ++this.generation;
        this.state = 'requesting'; this.changed();
        try {
            if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
                throw new Error('Microphone recording is unavailable in this browser.');
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (generation !== this.generation) { stream.getTracks().forEach(track => track.stop()); return; }
            this.stream = stream;
            this.startLevelMeter(stream);
            const recorder = new MediaRecorder(stream);
            this.recorder = recorder;
            const chunks: Blob[] = [];
            let size = 0;
            recorder.ondataavailable = event => {
                if (generation !== this.generation) return;
                size += event.data.size;
                if (size > 6_000_000) { this.cancel(); this.fail('Recording is too large. Try a shorter recording.'); }
                else chunks.push(event.data);
            };
            recorder.onerror = () => { if (generation === this.generation) {
                this.cancel(); this.fail('Microphone capture failed. Try again.'); } };
            recorder.onstop = () => { stream.getTracks().forEach(track => track.stop());
                if (this.stream === stream) this.stream = undefined;
                if (generation === this.generation && this.state === 'recording') {
                    if (this.timer) clearTimeout(this.timer);
                    this.fail('Microphone capture stopped unexpectedly. Try again.'); return;
                }
                if (generation !== this.generation || this.state !== 'processing') return;
                void this.finish(new Blob(chunks, { type: recorder.mimeType }), generation);
            };
            recorder.start(1000);
            this.state = 'recording'; this.changed();
            this.timer = setTimeout(() => {
                if (cancelAtLimit) { this.cancel(); this.fail('Hold exceeded 30 seconds. Try again.'); }
                else this.stop();
            }, 30_000);
        } catch (error) {
            if (generation === this.generation) {
                this.stream?.getTracks().forEach(track => track.stop()); this.stream = undefined;
                this.fail(error instanceof DOMException && error.name === 'NotAllowedError' ?
                'Microphone access was denied. Allow microphone access and try again.' :
                error instanceof DOMException && error.name === 'NotFoundError' ?
                    'No microphone was found. Connect one and try again.' : String(error));
            }
        }
    }
    stop(): void {
        if (this.state !== 'recording') return;
        if (this.timer) clearTimeout(this.timer);
        this.state = 'processing'; this.changed();
        this.stopLevelMeter();
        try { this.recorder?.stop(); }
        catch { this.cancel(); this.fail('Microphone capture stopped unexpectedly. Try again.'); }
        finally { this.stream?.getTracks().forEach(track => track.stop()); }
    }
    cancel(notify = true): void {
        ++this.generation;
        this.stopLevelMeter();
        if (this.transcriptionRequest) void this.service.cancelTranscription(this.transcriptionRequest);
        this.transcriptionRequest = undefined;
        if (this.timer) clearTimeout(this.timer);
        this.timer = undefined;
        if (this.recorder?.state === 'recording') this.recorder.stop();
        this.stream?.getTracks().forEach(track => track.stop());
        this.stream = undefined; this.recorder = undefined;
        this.state = 'idle'; this.error = ''; if (notify) this.changed();
    }
    dispose(): void { this.cancel(false); }
    private async finish(blob: Blob, generation: number): Promise<void> {
        try {
            if (!blob.size) throw new Error('Recording is empty. Try again.');
            const wav = await wavBase64(blob);
            if (generation !== this.generation) return;
            const requestId = crypto.randomUUID();
            this.transcriptionRequest = requestId;
            const text = await this.service.transcribe(wav, requestId);
            if (generation !== this.generation) return;
            this.transcriptionRequest = undefined;
            this.state = 'idle'; this.completed(text); this.changed();
        } catch (error) { if (generation === this.generation) {
            this.transcriptionRequest = undefined; this.fail(String(error)); } }
    }
    private fail(message: string): void { this.stopLevelMeter(); this.state = 'error'; this.error = message; this.changed(); }
    private startLevelMeter(stream: MediaStream): void {
        try {
            const context = new AudioContext();
            this.levelContext = context;
            const source = context.createMediaStreamSource(stream);
            const analyser = context.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            const samples = new Uint8Array(analyser.fftSize);
            const sample = () => {
                analyser.getByteTimeDomainData(samples);
                const mean = samples.reduce((sum, value) => sum + (value - 128) ** 2, 0) / samples.length;
                this.level = Math.min(1, Math.sqrt(mean) / 40);
                this.levelChanged(this.level);
                this.levelFrame = requestAnimationFrame(sample);
            };
            sample();
        } catch { this.stopLevelMeter(); }
    }
    private stopLevelMeter(): void {
        if (this.levelFrame !== undefined) cancelAnimationFrame(this.levelFrame);
        this.levelFrame = undefined;
        if (this.levelContext) void this.levelContext.close();
        this.levelContext = undefined;
        this.level = 0;
        this.levelChanged(0);
    }
}

/** Owns one keyboard hold; the caller binds its result to the released Chat owner. */
export class VoiceHoldController {
    private held = false;
    private enabled = false;
    private readonly pressed = new Set<string>();
    private pointerId?: number;
    constructor(private readonly recording: VoiceRecording, private readonly started: () => boolean,
        private readonly released: () => void, private key = 'KeyV',
        private readonly focusValid = () => true) {
        document.addEventListener('keydown', this.down, true);
        document.addEventListener('keyup', this.up, true);
        document.addEventListener('focusin', this.focus);
        window.addEventListener('blur', this.cancel);
        document.addEventListener('visibilitychange', this.visibility);
    }
    setEnabled(enabled: boolean): void {
        if (this.enabled === enabled) return;
        this.enabled = enabled;
        if (!enabled) { if (this.held) this.cancel(); else this.pressed.clear(); }
    }
    get hotkey(): string { return voiceHotkeyLabel(this.key); }
    setKey(key: string): void { if (this.held) this.cancel(); else this.pressed.clear(); this.key = normalizeVoiceHotkey(key); }
    press(): boolean {
        if (!this.enabled || this.held || this.recording.state !== 'idle' && this.recording.state !== 'error' ||
            !this.started()) return false;
        this.held = true;
        void this.recording.start(true);
        return true;
    }
    release(): void {
        if (!this.held) return;
        this.clearPointer();
        this.pressed.clear();
        this.held = false;
        if (this.recording.state !== 'recording') { this.recording.cancel(); return; }
        try { this.released(); } finally { this.recording.stop(); }
    }
    pressPointer(pointerId: number): boolean {
        if (!this.press()) return false;
        this.pointerId = pointerId;
        document.addEventListener('pointerup', this.pointerUp, true);
        document.addEventListener('pointercancel', this.pointerCancel, true);
        return true;
    }
    private clearPointer(): void {
        this.pointerId = undefined;
        document.removeEventListener('pointerup', this.pointerUp, true);
        document.removeEventListener('pointercancel', this.pointerCancel, true);
    }
    private pointerUp = (event: PointerEvent) => { if (event.pointerId === this.pointerId) this.release(); };
    private pointerCancel = (event: PointerEvent) => { if (event.pointerId === this.pointerId) this.cancel(); };
    private matches = () => this.key.split('+').every(key => this.pressed.has(key));
    private down = (event: KeyboardEvent) => {
        if (!this.enabled) return;
        updateVoiceKeys(this.pressed, event);
        if (!this.matches()) return;
        if (this.held) { event.preventDefault(); return; }
        if (!event.repeat && this.press()) event.preventDefault();
    };
    private up = (event: KeyboardEvent) => {
        if (!this.enabled) return;
        updateVoiceKeys(this.pressed, event);
        if (!this.held || this.matches()) return;
        event.preventDefault(); this.release();
    };
    private visibility = () => { if (document.hidden) this.cancel(); };
    private focus = () => { if (this.held && !this.focusValid()) this.cancel(); };
    cancel = () => { this.clearPointer(); this.pressed.clear(); this.held = false; this.recording.cancel(); };
    dispose(): void {
        this.cancel(); document.removeEventListener('keydown', this.down, true);
        document.removeEventListener('keyup', this.up, true);
        document.removeEventListener('focusin', this.focus);
        window.removeEventListener('blur', this.cancel);
        document.removeEventListener('visibilitychange', this.visibility);
    }
}
