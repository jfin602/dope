import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { VoiceBackend, validateSynthesisProfile, validateVoiceProfile, voiceText } from '../../packages/theia-extension/lib/node/voice-backend.js';
import { dictationDraftForChat, normalizeVoiceHotkey, updateVoiceKeys, voiceComposerStatus, voiceHotkeyLabel, VoiceHoldController, VoiceRecording } from '../../packages/theia-extension/lib/browser/voice-recording.js';
import { VoicePlayback } from '../../packages/theia-extension/lib/browser/voice-playback.js';
import { InferenceAdmission } from '../../packages/theia-extension/lib/node/inference-admission.js';

const openai = { type: 'openai' as const, endpoint: 'http://127.0.0.1:1234/v1/audio/transcriptions', model: 'whisper-1' };
const lab = { type: 'voice-lab' as const, endpoint: 'http://127.0.0.1:8765/api/transcribe',
    model: 'Moonshine English Small Streaming' };
const wav = () => {
    const data = Buffer.alloc(44 + 320);
    data.write('RIFF'); data.writeUInt32LE(data.length - 8, 4); data.write('WAVE', 8);
    data.write('fmt ', 12); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20);
    data.writeUInt16LE(1, 22); data.writeUInt32LE(16_000, 24); data.writeUInt32LE(32_000, 28);
    data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34);
    data.write('data', 36); data.writeUInt32LE(320, 40);
    return data.toString('base64');
};

test('Voice P7 composer stays microphone-off until hold and preserves the Text draft', () => {
    let access = 0;
    const recording = new VoiceRecording({} as never, () => { access++; }, () => {});
    assert.equal(recording.state, 'idle');
    assert.equal(access, 0);
    const draft = 'Unsent Text draft';
    assert.equal(dictationDraftForChat({ workspace: 'project', chatId: 'chat' },
        { workspace: 'project', chatId: 'chat' }, draft, ''), draft);
    assert.match(voiceComposerStatus('voice', recording.state, false, '', ''), /Microphone off.*release to send/u);
    assert.match(voiceComposerStatus('voice', 'recording', false, '', ''), /Listening.*Release to send/u);
    assert.match(voiceComposerStatus('voice', 'processing', false, '', ''), /Microphone off.*Transcribing/u);
    assert.match(voiceComposerStatus('voice', 'idle', true, '', ''), /queued or processing.*interrupt/u);
    assert.match(voiceComposerStatus('voice', 'idle', false, 'Speaking…', ''), /Speaking/u);
    recording.dispose();
});

test('Voice P7 capacity defaults to one and two needs an idle controlled test', async () => {
    const gate = new InferenceAdmission();
    const backend = new VoiceBackend(undefined, fetch, gate);
    assert.equal((await backend.readInferenceCapacity()).capacity, 1);
    await assert.rejects(backend.setInferenceCapacity(2, false), /controlled test/u);
    await assert.rejects(backend.setInferenceCapacity(3 as never, true), /while idle/u);
    const lease = await gate.acquire({ ownerId: 'owner', requestId: 'request', connectionId: 'local',
        modelId: 'model', priority: 'interactive' });
    await assert.rejects(backend.setInferenceCapacity(2, true), /while idle/u);
    gate.settle(lease, 'verified');
    await backend.setInferenceCapacity(2, true);
    assert.equal((await backend.readInferenceCapacity()).capacity, 2);
    await backend.setInferenceCapacity(1, false);
    assert.equal((await backend.readInferenceCapacity()).capacity, 1);
});

test('Voice P6 queues classified phrases, cancels exact synthesis and retains text on audio failure', async () => {
    const oldAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
    const oldCreate = URL.createObjectURL, oldRevoke = URL.revokeObjectURL;
    const synthesized: string[] = [], cancelled: string[] = [], statuses: string[] = [];
    let finish: (() => void) | undefined;
    let fail = false;
    class FakeAudio {
        onended?: () => void;
        onerror?: () => void;
        pause() { finish?.(); }
        async play() { finish = () => this.onended?.(); }
    }
    Object.defineProperty(globalThis, 'Audio', { configurable: true, value: FakeAudio });
    URL.createObjectURL = () => 'blob:fake'; URL.revokeObjectURL = () => {};
    let pending!: (value: string) => void;
    const service = { synthesize: async (text: string) => {
        synthesized.push(text);
        if (fail) throw new Error('Piper unavailable');
        return new Promise<string>(resolve => { pending = resolve; });
    }, cancelSynthesis: async (id: string) => { cancelled.push(id); } };
    try {
        const playback = new VoicePlayback(service as never, message => statuses.push(message));
        playback.answerDelta('turn-1', 'answer', 'execution', 'Hello. ');
        assert.deepEqual(synthesized, ['Hello.']);
        playback.answerDelta('turn-1', 'other', 'execution', 'wrong turn.');
        assert.deepEqual(synthesized, ['Hello.']);
        playback.stop();
        assert.equal(cancelled.length, 1);
        pending(wav());
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.deepEqual(synthesized, ['Hello.']);
        playback.complete('turn-2', 'Final answer.');
        assert.deepEqual(synthesized, ['Hello.', 'Final answer.']);
        pending(wav());
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.ok(finish);
        finish();
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.ok(!statuses.some(message => /completed answer.*differed/u.test(message)));
        playback.stop(true);
        fail = true;
        playback.complete('turn-3', 'Text survives.');
        await new Promise(resolve => setTimeout(resolve, 0));
        assert.ok(statuses.some(message => message.includes('Speech unavailable')));
        fail = false;
        playback.answerDelta('turn-4', 'answer', 'execution', 'Hello. ');
        const beforeFinal = synthesized.length;
        playback.complete('turn-4', 'Hello.');
        assert.equal(synthesized.length, beforeFinal, 'the committed final does not replay a classified phrase');
        playback.stop(true);
    } finally {
        if (oldAudio) Object.defineProperty(globalThis, 'Audio', oldAudio);
        else Reflect.deleteProperty(globalThis, 'Audio');
        URL.createObjectURL = oldCreate; URL.revokeObjectURL = oldRevoke;
    }
});

test('Voice setup allows only local transcription protocols and a fixed Voice Lab route', () => {
    assert.deepEqual(validateVoiceProfile(openai), openai);
    assert.deepEqual(validateVoiceProfile(lab), lab);
    for (const endpoint of ['https://127.0.0.1:1234/v1/audio/transcriptions',
        'http://example.com:1234/v1/audio/transcriptions', 'http://localhost:1234/redirect',
        'http://127.0.0.1:1234/v1/audio/transcriptions?next=evil',
        'http://user:pass@127.0.0.1:1234/v1/audio/transcriptions'])
        assert.throws(() => validateVoiceProfile({ ...openai, endpoint }));
    assert.throws(() => validateVoiceProfile({ ...lab, model: 'ultra' }));
    assert.throws(() => validateVoiceProfile({ ...lab, endpoint: 'http://127.0.0.1:8765/api/load' }));
    assert.throws(() => voiceText('openai', { text: '' }), /No speech/);
    assert.throws(() => voiceText('voice-lab', { partial: 'not final' }), /no valid transcript/);
});

test('Voice routes WAV to each protocol, rejects redirects, and keeps only settings', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dope-voice-'));
    try {
        const requests: { url: string; init: RequestInit }[] = [];
        let response = new Response(JSON.stringify({ text: 'hello' }), { headers: { 'content-type': 'application/json' } });
        const backend = new VoiceBackend(directory, async (url, init) => {
            requests.push({ url: String(url), init: init! }); return response;
        });
        await backend.save(openai);
        assert.equal(await backend.transcribe(wav()), 'hello');
        assert.equal(requests[0].url, openai.endpoint);
        assert.equal(requests[0].init.redirect, 'manual');
        assert.equal((requests[0].init.body as FormData).get('model'), 'whisper-1');
        assert.equal((requests[0].init.body as FormData).get('file') instanceof Blob, true);
        await backend.save(lab);
        response = new Response(JSON.stringify({ final: 'done', partial: 'ignored' }));
        assert.equal(await backend.transcribe(wav()), 'done');
        assert.equal(requests[1].url, lab.endpoint);
        assert.equal(requests[1].init.headers && (requests[1].init.headers as Record<string, string>)['Content-Type'], 'audio/wav');
        response = new Response(null, { status: 302, headers: { location: 'https://example.com/audio' } });
        await assert.rejects(backend.transcribe(wav()), /redirected/);
        response = new Response(JSON.stringify({ error: 'Load a configuration first' }), { status: 400 });
        await assert.rejects(backend.transcribe(wav()), /Load a configuration first/);
        response = new Response(JSON.stringify({ final: '' }));
        await assert.rejects(backend.transcribe(wav()), /No speech/);
        response = new Response('x'.repeat(65_000));
        await assert.rejects(backend.transcribe(wav()), /too large/);
        await assert.rejects(backend.transcribe('bad'), /invalid/);
        assert.deepEqual(JSON.parse(await readFile(backend.path, 'utf8')), lab);
    } finally { await rm(directory, { recursive: true, force: true }); }
});

test('Piper synthesis is local, bounded WAV, transient and exactly cancelable', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dope-piper-'));
    const profile = { type: 'piper' as const, endpoint: 'http://127.0.0.1:5000/synthesize' };
    try {
        assert.deepEqual(validateSynthesisProfile(profile), profile);
        for (const endpoint of ['https://127.0.0.1:5000/synthesize', 'http://example.com:5000/synthesize',
            'http://127.0.0.1:5000/synthesize?x=1', 'http://user:pass@localhost:5000/synthesize',
            'http://localhost:5000/redirect'])
            assert.throws(() => validateSynthesisProfile({ ...profile, endpoint }));
        let seen!: RequestInit;
        const audio = Buffer.from(wav(), 'base64');
        const backend = new VoiceBackend(directory, async (_url, init) => {
            seen = init!; return new Response(audio, { headers: { 'content-type': 'audio/wav' } });
        });
        assert.deepEqual(await backend.capabilities(), { recognition: 'final-only', synthesis: 'unconfigured' });
        await backend.saveSynthesis(profile);
        assert.deepEqual(await backend.capabilities(), { recognition: 'final-only', synthesis: 'piper-wav' });
        assert.equal(await backend.synthesize('Hello.', 'one'), audio.toString('base64'));
        assert.equal(seen.redirect, 'manual');
        assert.equal(seen.method, 'POST');
        assert.deepEqual(JSON.parse(String(seen.body)), { text: 'Hello.' });
        assert.deepEqual(JSON.parse(await readFile(backend.synthesisPath, 'utf8')), profile);
        const canceled = new VoiceBackend(directory, async (_url, init) => new Promise<Response>((_resolve, reject) => {
            init!.signal!.addEventListener('abort', () => reject(new Error('canceled')), { once: true });
        }));
        const pending = canceled.synthesize('Cancel me.', 'exact');
        await new Promise(resolve => setImmediate(resolve));
        await canceled.cancelSynthesis('other');
        await canceled.cancelSynthesis('exact');
        await assert.rejects(pending, /canceled/);
        await assert.rejects(backend.synthesize('', 'empty'), /Speech text/);
    } finally { await rm(directory, { recursive: true, force: true }); }
});

test('final transcription cancellation aborts only its capture request', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'dope-stt-cancel-'));
    try {
        const backend = new VoiceBackend(directory, async (_url, init) => new Promise<Response>((_resolve, reject) => {
            init!.signal!.addEventListener('abort', () => reject(new Error('capture canceled')), { once: true });
        }));
        await backend.save(lab);
        const pending = backend.transcribe(wav(), 'capture-one');
        await new Promise(resolve => setImmediate(resolve));
        await backend.cancelTranscription('another-capture');
        await backend.cancelTranscription('capture-one');
        await assert.rejects(pending, /capture canceled/);
    } finally { await rm(directory, { recursive: true, force: true }); }
});

test('dictation appends to the latest draft only in the same Chat', () => {
    const owner = { workspace: 'project-a', chatId: 'chat-a' };
    assert.equal(dictationDraftForChat(owner, owner, 'typed while processing', 'spoken'), 'typed while processing spoken');
    assert.equal(dictationDraftForChat(owner, owner, 'typed\n', ' spoken '), 'typed\nspoken');
    assert.equal(dictationDraftForChat(owner, { workspace: 'project-a', chatId: 'chat-b' }, 'draft', 'spoken'), undefined);
    assert.equal(dictationDraftForChat(owner, { workspace: 'project-b', chatId: 'chat-a' }, 'draft', 'spoken'), undefined);
    assert.equal(dictationDraftForChat(undefined, owner, 'draft', 'spoken'), undefined);
});

test('cancel while microphone permission is pending releases a late stream', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    let release!: (stream: MediaStream) => void;
    const pending = new Promise<MediaStream>(resolve => { release = resolve; });
    let stopped = 0;
    const stream = { getTracks: () => [{ stop: () => { stopped++; } }] } as unknown as MediaStream;
    Object.defineProperty(globalThis, 'navigator', { configurable: true,
        value: { mediaDevices: { getUserMedia: () => pending } } });
    const recorder = Object.getOwnPropertyDescriptor(globalThis, 'MediaRecorder');
    Object.defineProperty(globalThis, 'MediaRecorder', { configurable: true, value: class {} });
    try {
        const capture = new VoiceRecording({ read: async () => undefined, save: async () => {},
            transcribe: async () => { throw new Error('must not transcribe'); } }, () => {}, () => {});
        const started = capture.start();
        assert.equal(capture.state, 'requesting');
        capture.cancel(); release(stream); await started;
        assert.equal(capture.state, 'idle');
        assert.equal(stopped, 1);
    } finally {
        if (original) Object.defineProperty(globalThis, 'navigator', original);
        else Reflect.deleteProperty(globalThis, 'navigator');
        if (recorder) Object.defineProperty(globalThis, 'MediaRecorder', recorder);
        else Reflect.deleteProperty(globalThis, 'MediaRecorder');
    }
});

test('Voice input level follows the recording and resets when capture ends', async () => {
    const originals = ['navigator', 'MediaRecorder', 'AudioContext', 'requestAnimationFrame', 'cancelAnimationFrame']
        .map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
    let closed = 0, stopped = 0, frameCanceled = 0;
    const levels: number[] = [];
    const stream = { getTracks: () => [{ stop: () => { stopped++; } }] } as unknown as MediaStream;
    Object.defineProperty(globalThis, 'navigator', { configurable: true,
        value: { mediaDevices: { getUserMedia: async () => stream } } });
    Object.defineProperty(globalThis, 'MediaRecorder', { configurable: true, value: class {
        state = 'recording'; start() {} stop() { this.state = 'inactive'; }
    } });
    Object.defineProperty(globalThis, 'AudioContext', { configurable: true, value: class {
        createMediaStreamSource() { return { connect() {} }; }
        createAnalyser() { return { fftSize: 256, getByteTimeDomainData(samples: Uint8Array) { samples.fill(148); } }; }
        async close() { closed++; }
    } });
    Object.defineProperty(globalThis, 'requestAnimationFrame', { configurable: true, value: () => 1 });
    Object.defineProperty(globalThis, 'cancelAnimationFrame', { configurable: true,
        value: () => { frameCanceled++; } });
    try {
        const capture = new VoiceRecording({} as never, () => {}, () => {}, level => levels.push(level));
        await capture.start();
        assert.equal(capture.state, 'recording');
        assert.ok(capture.level > 0);
        capture.cancel();
        assert.equal(capture.level, 0);
        assert.equal(closed, 1);
        assert.equal(frameCanceled, 1);
        assert.equal(stopped, 1);
        assert.ok(levels.some(level => level > 0));
    } finally {
        for (const [key, descriptor] of originals) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else Reflect.deleteProperty(globalThis, key);
        }
    }
});

test('Voice P5 hold releases one utterance and cancels an ambiguous hold', () => {
    const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const documentEvents = new EventTarget();
    const windowEvents = new EventTarget();
    Object.defineProperty(globalThis, 'document', { configurable: true,
        value: Object.assign(documentEvents, { hidden: false }) });
    Object.defineProperty(globalThis, 'window', { configurable: true, value: windowEvents });
    const calls: string[] = [];
    const capture = { state: 'idle', start: () => { calls.push('start'); capture.state = 'recording'; },
        stop: () => { calls.push('stop'); capture.state = 'processing'; },
        cancel: () => { calls.push('cancel'); capture.state = 'idle'; } } as unknown as VoiceRecording;
    const key = (type: string, repeat = false, code = 'KeyV', modifiers: Partial<Pick<KeyboardEvent,
        'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>> = {}) => {
        const event = new Event(type, { cancelable: true });
        Object.assign(event, { code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, repeat }, modifiers);
        documentEvents.dispatchEvent(event);
    };
    try {
        let focused = true;
        const hold = new VoiceHoldController(capture, () => true, () => calls.push('release'),
            'KeyV', () => focused);
        hold.setEnabled(true);
        key('keydown'); key('keydown', true); key('keyup'); key('keyup');
        assert.deepEqual(calls, ['start', 'release', 'stop']);
        capture.state = 'idle'; key('keydown'); windowEvents.dispatchEvent(new Event('blur')); key('keyup');
        assert.deepEqual(calls.slice(3), ['start', 'cancel']);
        key('keydown'); focused = false; documentEvents.dispatchEvent(new Event('focusin')); key('keyup');
        assert.deepEqual(calls.slice(5), ['start', 'cancel']);
        focused = true;
        assert.equal(hold.pressPointer(7), true);
        const up = new Event('pointerup'); Object.assign(up, { pointerId: 7 });
        documentEvents.dispatchEvent(up);
        assert.deepEqual(calls.slice(7), ['start', 'release', 'stop']);
        capture.state = 'idle'; hold.setKey('KeyM');
        assert.equal(hold.hotkey, 'M');
        const before = calls.length;
        key('keydown'); key('keydown', false, 'KeyM'); key('keyup', false, 'KeyM');
        assert.deepEqual(calls.slice(before), ['start', 'release', 'stop']);
        capture.state = 'idle'; hold.setKey('Ctrl+Alt+F23');
        assert.equal(hold.hotkey, 'Ctrl+Alt+F23');
        const aiBefore = calls.length;
        key('keydown', false, 'F23', { ctrlKey: true, altKey: true });
        key('keyup', false, 'F23', { ctrlKey: true, altKey: true });
        assert.deepEqual(calls.slice(aiBefore), ['start', 'release', 'stop']);
        capture.state = 'idle'; hold.setKey('KeyA+KeyB');
        const chordBefore = calls.length;
        key('keydown', false, 'KeyA'); key('keydown', false, 'KeyB'); key('keyup', false, 'KeyA');
        assert.deepEqual(calls.slice(chordBefore), ['start', 'release', 'stop']);
        capture.state = 'idle'; hold.setKey('Shift');
        const modifierBefore = calls.length;
        key('keydown', false, 'ShiftLeft', { shiftKey: true }); key('keyup', false, 'ShiftLeft');
        assert.deepEqual(calls.slice(modifierBefore), ['start', 'release', 'stop']);
        const idleBefore = calls.length;
        hold.setEnabled(false);
        assert.equal(calls.length, idleBefore);
        hold.dispose();
    } finally {
        if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument);
        else Reflect.deleteProperty(globalThis, 'document');
        if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
        else Reflect.deleteProperty(globalThis, 'window');
    }
});

test('Voice hotkeys accept one physical key or a bounded key chord', () => {
    assert.equal(normalizeVoiceHotkey('KeyM'), 'KeyM');
    assert.equal(normalizeVoiceHotkey('Meta+Shift+F23'), 'Meta+Shift+F23');
    assert.equal(normalizeVoiceHotkey(''), 'KeyV');
    assert.equal(voiceHotkeyLabel('KeyM'), 'M');
    assert.equal(voiceHotkeyLabel('Meta+Shift+F23'), 'Meta+Shift+F23');
    assert.equal(voiceHotkeyLabel('F23+Shift+Meta'), 'Meta+Shift+F23');
    const keys = new Set<string>();
    const aiKey = Object.assign(new Event('keydown'), { code: 'F23', key: 'F23', keyCode: 0,
        ctrlKey: false, altKey: false, shiftKey: true, metaKey: true }) as KeyboardEvent;
    assert.equal(updateVoiceKeys(keys, aiKey), 'F23');
    assert.deepEqual([...keys], ['F23', 'Shift', 'Meta']);
});
