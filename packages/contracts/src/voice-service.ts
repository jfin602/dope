export const voiceServicePath = '/services/dope/voice';
export const VoiceService = Symbol('VoiceService');
export const VOICE_LAB_MODEL_ID = 'Moonshine English Small Streaming';

export type VoiceProfile = {
    type: 'openai' | 'voice-lab';
    endpoint: string;
    model: string;
};

export interface VoiceService {
    read(): Promise<VoiceProfile | undefined>;
    save(profile: VoiceProfile): Promise<void>;
    transcribe(wavBase64: string): Promise<string>;
}
