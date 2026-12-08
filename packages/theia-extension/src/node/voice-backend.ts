import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { VOICE_LAB_MODEL_ID } from '@dope/contracts/lib/voice-service';
import type { VoiceProfile, VoiceService } from '@dope/contracts/lib/voice-service';
import { aiConfigDirectory } from './ai-config-directory';

const MAX_WAV = 3_000_000;
const MAX_REPLY = 64_000;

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
    private profile?: VoiceProfile;
    constructor(directory = aiConfigDirectory(), private readonly request: typeof fetch = fetch) {
        this.path = join(directory, 'voice.json');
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
    async transcribe(wavBase64: string): Promise<string> {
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
            response = await this.request(profile.endpoint, { method: 'POST', headers, body, redirect: 'manual',
                signal: AbortSignal.timeout(45_000) });
        } catch (error) { throw new Error(`Voice service unavailable at ${profile.endpoint}: ${String(error)}`); }
        if (response.status >= 300 && response.status < 400) throw new Error('Voice service redirected the recording; check the endpoint.');
        const length = Number(response.headers.get('content-length'));
        if (length > MAX_REPLY) throw new Error('Voice service response is too large.');
        const chunks: Uint8Array[] = [];
        let total = 0;
        const reader = response.body?.getReader();
        if (!reader) throw new Error('Voice service returned an empty response.');
        while (true) {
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
        return voiceText(profile.type, result);
    }
}
