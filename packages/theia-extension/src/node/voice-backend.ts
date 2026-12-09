import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { VOICE_LAB_MODEL_ID } from '@dope/contracts/lib/voice-service';
import type { SynthesisProfile, VoiceCapabilities, VoiceProfile, VoiceService } from '@dope/contracts/lib/voice-service';
import { aiConfigDirectory } from './ai-config-directory';
import type { InferenceAdmission } from './inference-admission';

const MAX_WAV = 3_000_000;
const MAX_REPLY = 64_000;
const MAX_SPEECH = 6_000_000;

export function validateSynthesisProfile(input: SynthesisProfile): SynthesisProfile {
    if (!input || input.type !== 'piper') throw new Error('Choose the supported Piper synthesis service.');
    let url: URL;
    try { url = new URL(input.endpoint); } catch { throw new Error('Enter a valid localhost Piper endpoint.'); }
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) ||
        !url.port || url.pathname !== '/synthesize' || url.username || url.password || url.search || url.hash)
        throw new Error('Piper endpoint must be plain HTTP localhost /synthesize without credentials or query parameters.');
    return { type: 'piper', endpoint: url.href };
}

function validateSpeechWav(bytes: Uint8Array): void {
    const wav = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (wav.length < 46 || wav.toString('ascii', 0, 4) !== 'RIFF' ||
        wav.readUInt32LE(4) !== wav.length - 8 || wav.toString('ascii', 8, 12) !== 'WAVE' ||
        wav.toString('ascii', 12, 16) !== 'fmt ' || wav.readUInt32LE(16) !== 16 ||
        wav.readUInt16LE(20) !== 1 || ![1, 2].includes(wav.readUInt16LE(22)) ||
        wav.readUInt32LE(24) < 8_000 || wav.readUInt32LE(24) > 96_000 ||
        wav.readUInt32LE(28) !== wav.readUInt32LE(24) * wav.readUInt16LE(22) * 2 ||
        wav.readUInt16LE(32) !== wav.readUInt16LE(22) * 2 || wav.readUInt16LE(34) !== 16 ||
        wav.toString('ascii', 36, 40) !== 'data' || wav.readUInt32LE(40) !== wav.length - 44 ||
        wav.readUInt32LE(40) === 0 || wav.readUInt32LE(40) % wav.readUInt16LE(32) !== 0)
        throw new Error('Piper returned an invalid PCM WAV response.');
}

export function validateVoiceProfile(input: VoiceProfile): VoiceProfile {
    if (!input || !['openai', 'voice-lab'].includes(input.type)) throw new Error('Choose a supported Voice service type.');
    let url: URL;
    try { url = new URL(input.endpoint); } catch { throw new Error('Enter a valid localhost HTTP endpoint.'); }
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname) ||
        url.username || url.password || url.hash || url.search || !url.port ||
        !/^\/(?:[a-zA-Z0-9/_-]*)$/u.test(url.pathname))
        throw new Error('Voice endpoint must be plain HTTP on localhost with a port, without credentials or query parameters.');
    if (input.type === 'voice-lab' && (url.pathname !== '/api/transcribe' || input.model !== VOICE_LAB_MODEL_ID))
        throw new Error('Voice Lab requires /api/transcribe and Moonshine English Small Streaming.');
    if (input.type === 'openai' && url.pathname !== '/v1/audio/transcriptions')
        throw new Error('OpenAI-compatible transcription endpoint must end in /v1/audio/transcriptions.');
    if (typeof input.model !== 'string' || input.type === 'openai' &&
        !/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,127}$/u.test(input.model))
        throw new Error('Enter a valid transcription model ID.');
    return { type: input.type, endpoint: url.href, model: input.model };
}

export function voiceText(type: VoiceProfile['type'], body: unknown): string {
    if (!body || typeof body !== 'object') throw new Error('Voice service returned invalid JSON.');
    const record = body as Record<string, unknown>;
    const result = type === 'voice-lab' ? record.final : record.text;
    if (typeof result !== 'string' || result.length > 32_000) throw new Error('Voice service returned no valid transcript.');
    if (!result.trim()) throw new Error('No speech was recognized. Try recording again.');
    return result.trim();
}

export class VoiceBackend implements VoiceService {
    readonly path: string;
    readonly synthesisPath: string;
    private profile?: VoiceProfile;
    private synthesis?: SynthesisProfile;
    private readonly synthesisRequests = new Map<string, AbortController>();
    private readonly transcriptionRequests = new Map<string, AbortController>();
    constructor(directory = aiConfigDirectory(), private readonly request: typeof fetch = fetch,
        private readonly admission?: InferenceAdmission) {
        this.path = join(directory, 'voice.json');
        this.synthesisPath = join(directory, 'voice-synthesis.json');
    }
    async readInferenceCapacity(): Promise<{ capacity: number; occupied: number; queued: number; uncertain: number }> {
        if (!this.admission) throw new Error('Inference admission unavailable');
        return this.admission.snapshot;
    }
    async setInferenceCapacity(capacity: 1 | 2, controlledTest: boolean): Promise<void> {
        if (!this.admission || (capacity !== 1 && capacity !== 2) ||
            (capacity === 2 && controlledTest !== true) ||
            this.admission.snapshot.occupied || this.admission.snapshot.queued)
            throw new Error('Change inference capacity only while idle; two slots require a controlled test.');
        // Test-only setting is process-local and returns to one slot on restart.
        this.admission.resize(capacity);
    }
    async read(): Promise<VoiceProfile | undefined> {
        if (this.profile) return this.profile;
        let handle;
        try { handle = await open(this.path, constants.O_RDONLY | constants.O_NOFOLLOW); }
        catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
        try {
            const stat = await handle.stat();
            if (!stat.isFile() || stat.size > 4096) throw new Error('Unsafe Voice settings file.');
            this.profile = validateVoiceProfile(JSON.parse(await handle.readFile('utf8')));
            return this.profile;
        } finally { await handle.close(); }
    }
    async save(input: VoiceProfile): Promise<void> {
        const profile = validateVoiceProfile(input);
        await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
        const temporary = `${this.path}.${randomUUID()}.tmp`;
        try {
            const handle = await open(temporary, 'wx', 0o600);
            try { await handle.writeFile(`${JSON.stringify(profile)}\n`); await handle.sync(); }
            finally { await handle.close(); }
            await rename(temporary, this.path);
            this.profile = profile;
        } finally { await rm(temporary, { force: true }); }
    }
    async transcribe(wavBase64: string, requestId = randomUUID()): Promise<string> {
        if (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/u.test(requestId) || this.transcriptionRequests.has(requestId))
            throw new Error('Invalid or active transcription request.');
        const controller = new AbortController();
        this.transcriptionRequests.set(requestId, controller);
        try {
        const profile = await this.read();
        if (!profile) throw new Error('Set up Voice in AI Center first.');
        if (typeof wavBase64 !== 'string' || wavBase64.length > Math.ceil(MAX_WAV * 4 / 3) + 4 ||
            !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(wavBase64))
            throw new Error('Recording is too large or invalid. Record up to 30 seconds.');
        const wav = Buffer.from(wavBase64, 'base64');
        if (wav.length < 44 || wav.length > MAX_WAV || wav.toString('ascii', 0, 4) !== 'RIFF' ||
            wav.toString('ascii', 8, 12) !== 'WAVE' || wav.toString('ascii', 12, 16) !== 'fmt ' ||
            wav.toString('ascii', 36, 40) !== 'data' || wav.readUInt32LE(4) !== wav.length - 8 ||
            wav.readUInt16LE(20) !== 1 || wav.readUInt16LE(22) !== 1 || wav.readUInt32LE(24) !== 16_000 ||
            wav.readUInt16LE(34) !== 16 || wav.readUInt32LE(40) !== wav.length - 44 ||
            wav.length > 44 + 30 * 16_000 * 2)
            throw new Error('Recording must be mono 16 kHz WAV of at most 30 seconds.');
        const headers: Record<string, string> = {};
        let body: BodyInit;
        if (profile.type === 'openai') {
            const form = new FormData();
            form.append('model', profile.model);
            form.append('file', new Blob([wav], { type: 'audio/wav' }), 'recording.wav');
            body = form;
        } else { headers['Content-Type'] = 'audio/wav'; body = wav; }
        let response: Response;
        try {
            if (controller.signal.aborted) throw new Error('Transcription canceled.');
            response = await this.request(profile.endpoint, { method: 'POST', headers, body, redirect: 'manual',
                signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]) });
        } catch (error) { throw new Error(`Voice service unavailable at ${profile.endpoint}: ${String(error)}`); }
        if (response.status >= 300 && response.status < 400) throw new Error('Voice service redirected the recording; check the endpoint.');
        const length = Number(response.headers.get('content-length'));
        if (length > MAX_REPLY) throw new Error('Voice service response is too large.');
        const chunks: Uint8Array[] = [];
        let total = 0;
        const reader = response.body?.getReader();
        if (!reader) throw new Error('Voice service returned an empty response.');
        while (true) {
            if (controller.signal.aborted) { await reader.cancel(); throw new Error('Transcription canceled.'); }
            const { done, value } = await reader.read();
            if (done) break;
            total += value.byteLength;
            if (total > MAX_REPLY) { await reader.cancel(); throw new Error('Voice service response is too large.'); }
            chunks.push(value);
        }
        const bytes = new Uint8Array(total);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
        let result: unknown;
        try { result = JSON.parse(new TextDecoder().decode(bytes)); }
        catch { throw new Error('Voice service returned invalid JSON.'); }
        if (!response.ok) {
            const detail = result && typeof result === 'object' && typeof (result as { error?: unknown }).error === 'string' ?
                (result as { error: string }).error.slice(0, 300) : `HTTP ${response.status}`;
            throw new Error(`Voice service failed: ${detail}`);
        }
        if (controller.signal.aborted) throw new Error('Transcription canceled.');
        return voiceText(profile.type, result);
        } finally { this.transcriptionRequests.delete(requestId); }
    }
    async cancelTranscription(requestId: string): Promise<void> {
        this.transcriptionRequests.get(requestId)?.abort();
    }

    async capabilities(): Promise<VoiceCapabilities> {
        return { recognition: 'final-only', synthesis: await this.readSynthesis() ? 'piper-wav' : 'unconfigured' };
    }
    async readSynthesis(): Promise<SynthesisProfile | undefined> {
        if (this.synthesis) return this.synthesis;
        let handle;
        try { handle = await open(this.synthesisPath, constants.O_RDONLY | constants.O_NOFOLLOW); }
        catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
        try {
            const stat = await handle.stat();
            if (!stat.isFile() || stat.size > 4096) throw new Error('Unsafe synthesis settings file.');
            this.synthesis = validateSynthesisProfile(JSON.parse(await handle.readFile('utf8')));
            return this.synthesis;
        } finally { await handle.close(); }
    }
    async saveSynthesis(input: SynthesisProfile): Promise<void> {
        const profile = validateSynthesisProfile(input);
        await mkdir(dirname(this.synthesisPath), { recursive: true, mode: 0o700 });
        const temporary = `${this.synthesisPath}.${randomUUID()}.tmp`;
        try {
            const handle = await open(temporary, 'wx', 0o600);
            try { await handle.writeFile(`${JSON.stringify(profile)}\n`); await handle.sync(); }
            finally { await handle.close(); }
            await rename(temporary, this.synthesisPath);
            this.synthesis = profile;
        } finally { await rm(temporary, { force: true }); }
    }
    async synthesize(text: string, requestId: string): Promise<string> {
        if (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/u.test(requestId) || this.synthesisRequests.has(requestId))
            throw new Error('Invalid or active synthesis request.');
        if (typeof text !== 'string' || !text.trim() || text.length > 2000 || Buffer.byteLength(text, 'utf8') > 6000)
            throw new Error('Speech text must contain 1–2000 characters.');
        const controller = new AbortController();
        this.synthesisRequests.set(requestId, controller);
        try {
            const profile = await this.readSynthesis();
            if (!profile) throw new Error('Set up local Piper synthesis in AI Center first.');
            if (controller.signal.aborted) throw new Error('Synthesis canceled.');
            const response = await this.request(profile.endpoint, { method: 'POST', redirect: 'manual',
                headers: { 'Content-Type': 'application/json', Accept: 'audio/wav' },
                body: JSON.stringify({ text: text.trim() }),
                signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]) });
            if (response.status >= 300 && response.status < 400) throw new Error('Piper redirected synthesis; check the endpoint.');
            if (!response.ok) throw new Error(`Piper synthesis failed: HTTP ${response.status}.`);
            if (!/^audio\/(?:x-)?wav(?:\s*;|$)/iu.test(response.headers.get('content-type') ?? ''))
                throw new Error('Piper did not return WAV audio.');
            if (Number(response.headers.get('content-length')) > MAX_SPEECH)
                throw new Error('Piper audio response is too large.');
            const reader = response.body?.getReader();
            if (!reader) throw new Error('Piper returned no audio.');
            const chunks: Uint8Array[] = [];
            let total = 0;
            while (true) {
                if (controller.signal.aborted) { await reader.cancel(); throw new Error('Synthesis canceled.'); }
                const { done, value } = await reader.read();
                if (done) break;
                total += value.byteLength;
                if (total > MAX_SPEECH) { await reader.cancel(); throw new Error('Piper audio response is too large.'); }
                chunks.push(value);
            }
            if (controller.signal.aborted) throw new Error('Synthesis canceled.');
            const audio = Buffer.concat(chunks.map(chunk => Buffer.from(chunk)), total);
            validateSpeechWav(audio);
            return audio.toString('base64');
        } finally { this.synthesisRequests.delete(requestId); }
    }
    async cancelSynthesis(requestId: string): Promise<void> {
        this.synthesisRequests.get(requestId)?.abort();
    }
}
