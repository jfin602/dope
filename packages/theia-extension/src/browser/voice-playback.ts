import type { VoiceService } from '@dope/contracts/lib/voice-service';

/** Speech is transient. The saved Chat answer remains the only conversational record. */
export class VoicePlayback {
    private utterance?: string;
    private answer?: { messageId: string; executionId: string };
    private pending = '';
    private queue: string[] = [];
    private classified = '';
    private speechLimited = false;
    private inCode = false;
    private generation = 0;
    private requestId?: string;
    private audio?: HTMLAudioElement;
    private url?: string;
    private finishAudio?: () => void;
    private playing = false;

    constructor(private readonly service: VoiceService, private readonly status: (message: string) => void) {}

    answerDelta(utterance: string, messageId: string, executionId: string, text: string): void {
        if (!text) return;
        if (this.utterance !== utterance) this.start(utterance);
        if (this.answer && (this.answer.messageId !== messageId || this.answer.executionId !== executionId)) return;
        if (this.speechLimited) return;
        this.answer = { messageId, executionId };
        if (this.classified.length + text.length > 6000) {
            this.speechLimited = true;
            this.status('Long answer continues in Chat; speech stopped.');
            return;
        }
        this.classified += text;
        this.add(text, false);
    }

    complete(utterance: string, content: string): void {
        if (this.utterance !== utterance) this.start(utterance);
        if (this.speechLimited) return;
        if (content.length > 6000) {
            this.speechLimited = true;
            this.status('Long answer remains in Chat; speech stopped.');
            return;
        }
        // Only the committed final can supply missing or provider-unclassified text.
        const classified = this.classified.trimEnd();
        if (!content.startsWith(classified)) {
            this.queue = [];
            this.pending = '';
            this.status('The completed answer is in Chat; spoken output differed.');
            return;
        }
        this.add(content.slice(classified.length), true);
    }

    stop(silent = false): void {
        ++this.generation;
        if (this.requestId) void this.service.cancelSynthesis(this.requestId).catch(() => {});
        this.requestId = undefined;
        this.audio?.pause();
        this.finishAudio?.();
        if (this.url) URL.revokeObjectURL(this.url);
        this.url = undefined;
        this.audio = undefined;
        this.pending = ''; this.queue = []; this.classified = ''; this.inCode = false; this.speechLimited = false;
        this.finishAudio = undefined;
        this.answer = undefined; this.utterance = undefined; this.playing = false;
        if (!silent) this.status('Speech interrupted; Chat text remains available.');
    }

    private start(utterance: string): void {
        this.stop(true);
        this.utterance = utterance;
    }

    private add(text: string, final: boolean): void {
        this.pending += text;
        // Process fenced blocks and long structured lines as text-only content.
        while (true) {
            const lineEnd = this.pending.indexOf('\n');
            if (lineEnd < 0) break;
            const line = this.pending.slice(0, lineEnd + 1);
            this.pending = this.pending.slice(lineEnd + 1);
            if (/^\s*```/u.test(line)) { this.inCode = !this.inCode; continue; }
            if (this.inCode || /^\s*(?:[-*+] |\d+\. |\| |#{1,6} )/u.test(line) || line.length > 320) continue;
            this.phrases(line);
        }
        const structured = /^\s*(?:```|[-*+] |\d+\. |\| |#{1,6} )/u.test(this.pending);
        if (!this.inCode && !structured) {
            while (true) {
                const sentence = /^[\s\S]*?[.!?]+(?=\s|$)/u.exec(this.pending);
                if (!sentence) break;
                this.pending = this.pending.slice(sentence[0].length);
                this.phrases(sentence[0], true);
            }
        }
        if (!this.inCode && !final && this.pending.length > 400) {
            this.pending = ''; this.status('Long unstructured output remains in Chat.');
        }
        if (final && !this.inCode && !structured) this.phrases(this.pending, true);
        if (final) this.pending = '';
        void this.drain();
    }

    private phrases(text: string, final = false): void {
        const parts = text.match(/[^.!?\n]+[.!?]+(?:\s+|$)|[^\n]+\n/gu) ?? [];
        const found = parts.join('');
        const candidate = final && found.length < text.length ? [...parts, text.slice(found.length)] : parts;
        for (const part of candidate) {
            const phrase = part.trim();
            if (!phrase || phrase.length > 320) continue;
            if (this.queue.length >= 8) {
                this.speechLimited = true;
                this.status('Speech queue full; remaining text is in Chat.');
                break;
            }
            this.queue.push(phrase);
        }
    }

    private async drain(): Promise<void> {
        if (this.playing || !this.queue.length) return;
        this.playing = true;
        this.status('Preparing speech…');
        const generation = this.generation;
        try {
            while (generation === this.generation && this.queue.length) {
                const phrase = this.queue.shift()!;
                const requestId = crypto.randomUUID();
                this.requestId = requestId;
                const encoded = await this.service.synthesize(phrase, requestId);
                this.requestId = undefined;
                if (generation !== this.generation) return;
                const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
                const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
                this.url = url;
                const audio = new Audio(url); this.audio = audio;
                this.status('Speaking…');
                await new Promise<void>((resolve, reject) => {
                    this.finishAudio = resolve;
                    audio.onended = () => resolve();
                    audio.onerror = () => reject(new Error('Audio playback failed'));
                    void audio.play().catch(reject);
                });
                if (generation !== this.generation) return;
                URL.revokeObjectURL(url); this.url = undefined; this.audio = undefined;
                this.finishAudio = undefined;
            }
        } catch {
            if (generation === this.generation) {
                this.queue = []; this.pending = '';
                this.speechLimited = true;
                this.audio?.pause(); this.audio = undefined; this.finishAudio = undefined;
                if (this.url) URL.revokeObjectURL(this.url);
                this.url = undefined;
                this.status('Speech unavailable; Chat text remains available.');
            }
        } finally {
            if (generation === this.generation) {
                this.playing = false;
                if (!this.speechLimited) this.status('Ready to speak again.');
            }
        }
    }
}
