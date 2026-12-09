export const voiceServicePath = '/services/dope/voice';
export const VoiceService = Symbol('VoiceService');
export const VOICE_LAB_MODEL_ID = 'Moonshine English Small Streaming';

export type VoiceProfile = {
    type: 'openai' | 'voice-lab';
    endpoint: string;
    model: string;
};

/** Piper's local HTTP /synthesize route returns a complete PCM WAV. */
export type SynthesisProfile = { type: 'piper'; endpoint: string };
export type VoiceCapabilities = { recognition: 'final-only'; synthesis: 'piper-wav' | 'unconfigured' };

export interface VoiceService {
    readInferenceCapacity(): Promise<{ capacity: number; occupied: number; queued: number; uncertain: number }>;
    setInferenceCapacity(capacity: 1 | 2, controlledTest: boolean): Promise<void>;
    read(): Promise<VoiceProfile | undefined>;
    save(profile: VoiceProfile): Promise<void>;
    transcribe(wavBase64: string, requestId?: string): Promise<string>;
    cancelTranscription(requestId: string): Promise<void>;
    capabilities(): Promise<VoiceCapabilities>;
    readSynthesis(): Promise<SynthesisProfile | undefined>;
    saveSynthesis(profile: SynthesisProfile): Promise<void>;
    synthesize(text: string, requestId: string): Promise<string>;
    cancelSynthesis(requestId: string): Promise<void>;
}
