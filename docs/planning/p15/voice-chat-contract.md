# Unified Voice Chat — behavioral and qualification contract

**Authority:** [ADR 0065](../../decisions/0065-unified-voice-chat.md). **Owner-approved:** 2026-12-08. **Status:** forward design / docs only; not implemented or qualified as a complete Voice Chat feature. Reviewed GitHub main `69c5059692b84ddbbf6e586fe8b357ff985aae26`, version `0.15.16`. Standalone enhancement; Phase 15 exit/qualification and historical evidence remain unchanged. No prompt stack, product implementation, Work Run, version advance or Gate award is authorized by documentation application.

## Source baseline

- `packages/contracts/src/voice-service.ts` — existing VoiceService read/save/transcribe and local VoiceProfile; OpenAI-compatible or Voice Lab (Moonshine English Small Streaming).
- `packages/theia-extension/src/browser/voice-recording.ts` — MediaRecorder capture, bounded 30-second recording, mono 16 kHz PCM WAV conversion, generation-based cancellation and owner-bound draft append. Currently transcribes **after** a complete recording, not while key is held.
- `packages/theia-extension/src/node/voice-backend.ts` — localhost-only validated HTTP routes, credential/query/redirect restrictions, bounded WAV and response, final transcript extraction, timeout, settings-only persistence.
- `packages/theia-extension/src/browser/chat-panel-widget.ts` — current click start/stop dictation, project/Chat ownership and stale capture cancellation; `ai-center-widget.ts` — local Voice setup and test capture. Voice Lab test establishes transcription, not verified loaded model identity.
- `test/unit/voice.test.ts` — focused test definitions for local routes, bounded input/response and no redirect, same-Chat draft append, late microphone permission cancellation. Tests inspected, not executed for this review.

No current Voice hotkey conversation, incremental recognition transport, synthesis, speech playback interruption or shared Voice inference scheduling is established by this baseline. Recheck actual local HEAD, dirty state, provider support and relevant implementation before work.

## VC1 — Unified conversation ownership

Use the existing ChatPanel, ChatPanelController, ChatBackend, ChatRepository and context/model/lease owners. Text and Voice are interchangeable composer modes of one Chat, with the same project, saved history, model selection and permissions. Preserve unsent text drafts when switching; Voice submits the newly finalized utterance only, not an unrelated text draft. A transcribed utterance becomes one ordinary user message; assistant speech corresponds to ordinary assistant response content. No separate Voice history, conversation database, second Chat owner or second Pi agent loop. Retain ordinary Text composer dictation as draft-only insertion. Save complete Chat history independently from active inference budgeting. Preserve existing exact-model / Follow Interactive policy, per-turn model snapshot and no silent fallback.

## VC2 — Composer presentation

Extend the existing fixed bottom composer with an accessible Text / Voice toggle, hold-to-talk instruction, meaningful microphone/recording state and release-to-send / press-to-interrupt instruction. Keep existing model selector, applicable context attachments and Commands permission controls; preserve fixed composer layout, normal Chat docking, transcript and scroll behavior, narrow width, keyboard focus, accessible labels, theme tokens and reduced motion. Use compact state feedback for capture/playback controls; longer progress, warnings, approvals, errors and reviews remain associated with the originating turn in the existing transcript. No mandatory floating overlay, dedicated panel or replacement Chat interface. Optional replay of completed text through local synthesis can use the existing response footer, preserving its order/copy/info/timestamp semantics and avoiding duplicate history. No automatic replay on reopening.

## VC3 — Push-to-talk lifecycle

1. Idle: microphone off, no continuous capture or wake word.
2. Configurable hotkey press in the active Voice composer: interrupt eligible Voice output and begin capture, bound to exact workspace/Chat/capture identity.
3. Hold: capture and incrementally transcribe only through a verified supported service capability.
4. Release: stop microphone tracks, finalize transcription and submit one nonempty valid utterance automatically through existing Chat send/authority checks. No silence-based submission. Never submit stale, failed, invented or empty text.
5. Processing: surface queue/admission/actual generation state truthfully. Speaking: synthesize classified answer phrases as available.
6. Return to idle with conversation retained and temporary audio resources released.

Handle key repeat, missed release, focus loss, permission denial/late permission resolution, project or Chat switch, panel disposal, mode switch, timeout and stale asynchronous events. Cancel unsafe or ambiguous capture rather than submitting into another context. Retain bounded recording duration and size safeguards, including the existing 30-second limit unless separately reviewed. Stop the microphone at the limit; no continued listening outside a valid hold. Exact shortcut binding deferred to implementation assessment; avoid collisions with editor/system shortcuts.

## VC4 — Local speech services

Extend existing AI Center Voice and VoiceService, not a separate settings owner. Prefer CPU recognition and synthesis to preserve GPU bandwidth and memory for LLMs. Reuse local Voice Lab / OpenAI-compatible transcription where appropriate; the label Streaming does not prove an incremental API. Verify the recognition and synthesis capabilities independently; completed-recording transcription remains truthful and must never be presented as incremental. Local speech synthesis provider choice deferred. Preserve loopback-only endpoint validation, bounded payloads, credential/query restrictions, redirect refusal, timeouts and safe configuration persistence. No silent cloud speech fallback or unapproved audio egress. Raw recordings and synthesized audio are transient by default; retain ordinary text transcripts as the durable record, not raw audio. Release microphone and audio resources promptly on completion, failure, cancellation or shutdown.

## VC5 — Shared inference resource management

One shared Dope-owned admission policy, integrated with existing AI Center/runtime/Chat/Work ownership, bounds **all Dope-managed LLM inference** to configured one or two concurrent requests/contexts; default one until dual-slot qualification. Prefer one resident selected model with independent inference contexts and KV caches when supported; no mandatory second LLM, duplicate weight load or third inference. Text and Voice share Interactive capacity; Work, authorized investigations and deep reasoning may use separate available capacity. Slots describe admission policy, not permanent reserved processes. Interactive requests receive priority for available capacity; running Work must not be forcibly interrupted for Voice. Single-slot operation remains supported; queue conflicting requests, report actual waiting and permit safe cancellation. Do not admit competing generations against the same mutable Chat context.

Include Pi Chat and Work model turns, Guided/Standard strategies, planning/background activity, capability probes and auxiliary LLM requests (including Reasoning + Autocomplete / Quill) in the concurrency budget when Dope manages them. Account for nested calls without deadlock: distinguish logical task ownership from active provider inference, release or transfer eligible capacity only when prior provider work has actually settled, and queue/admit dependent calls safely without bypassing grants or pretending cancellation completed. Never start an unbounded third request or silently load/substitute a model/provider. A voice interrupt affects only the eligible originating conversational turn/playback, never unrelated Work. The application limit cannot claim control over external clients of the model server; qualify exact backend capacity and contention separately. No second scheduling/agent authority; reuse existing admission mechanisms where present.

## VC6 — Low-latency conversation profile

Voice uses the existing selected Chat model, with capability-aware minimal/off reasoning where supported for ordinary conversation, compact relevant bounded context, verified safe reuse of prompt/KV cache where available, and concise natural responses. Retain completed saved history independently; no silent loss of user text, accepted task, explicit attachments, approvals or provenance. Project tools remain available when needed and authorized. Stream text and speech from the same turn; no extra LLM call solely for per-turn intent classification, acknowledgment or speech-friendly rewriting. Preserve exact model/provider identity and supported capabilities; do not claim a reasoning-off or cache feature without backend evidence. Do not inject raw thinking or unfinished output into normal history.

## VC7 — Project investigation and authority

Voice requests may enter the existing authorized project-aware Chat/agent investigation path. Preserve current Chat command/skill routing, Commands Ask/Allow, tool broker, project/source and protected-path checks, MCP/hosted-data consent, Docs/Roadmap proposal and Work grant/Start Work boundaries. Voice does not itself authorize mutation, commands, MCP calls, document application, Work Run or approval. Spoken text is untrusted ordinary user input; no accidental execution of slash commands or approval bypass from transcription. Keep consequential operations behind their existing trusted controls and exact review. Give immediate truthful capture/processing/queue/tool progress feedback in the existing Chat surface, not fabricated findings. Brief spoken acknowledgment before a longer investigation is optional only if genuinely classified and supported by the current turn without redundant inference or weakening the existing authority path. Retain Work identity separate from Chat; no automatic delegation with broader privileges.

## VC8 — Streaming spoken responses

Feed TTS complete sentences or suitable phrases from positively classified answer deltas of the exact turn. Never speak exposed reasoning, unclassified provisional output, raw tool calls/results, private data from diagnostics, approval tokens or diagnostic events as if they were answers. Do not infer classification from text style. Providers lacking verified incremental answer classification may only speak verified answer content; report limitations rather than voicing provisional streams. Code blocks and long structured content remain accessible in normal Markdown transcript without requiring verbatim audio; no extra LLM summarization pass. Maintain the distinction between preview and successfully committed final response under [ADR 0042](../../decisions/0042-chat-reasoning-lifecycle-and-diagnostic-copy.md) and [output-limit contract](../p13/chat-output-limit-continuation-contract.md). Do not commit early merely because a phrase played. TTS failures do not invalidate completed text.

## VC9 — Interruption and cancellation

Pressing the Voice hotkey during eligible processing or speaking immediately stops playback, discards queued speech, requests cancellation of the exact still-active conversational inference (if any), and starts the next owned microphone capture. Guard late transcription, synthesis, playback and provider events by project/Chat/turn/generation identity. Do not reuse a provider slot until cancellation/termination is confirmed; queue the next submitted turn if necessary. Keep an already completed assistant answer in history when playback alone is interrupted. If generation is incomplete, preserve labeled activity under ADR 0042/0052; never promote it to completed history. Do not treat unspoken portions as heard; distinguish playback interruption from generation cancellation in presentation/context handling without changing canonical final text. No cancellation of unrelated Work, grants, pending reviews or other Chats.

## VC10 — Failure and recovery

Fail safely for absent microphone, denied permission, unsupported or unavailable speech service, inference slot, selected model, speech synthesis or audio device. Surface actual failure/status. Preserve completed text if audio fails; allow switching to Text without losing Chat/draft. Release owned resources on cancellation, mode change, project switch, disposal and shutdown; prevent late results or stale auto-send. No automatic microphone activation, retry that duplicates a user turn, or audio replay after restart. Keep local privacy, source guards and existing Work/Chat approval paths intact.

## Performance and qualification

Proposed engineering targets, **not measured results or guaranteed pass thresholds**: warm ordinary conversation key-release to first audible substantive answer phrase <=3 seconds; local playback interruption <=150 ms. One slot required; at most two Dope-managed simultaneous inference requests/contexts. Report actual percentiles and run configuration; separate truthful feedback or acknowledgments from substantive answer latency. Measure:

| Metric | Boundary |
| --- | --- |
| Transcription | Key release to finalized transcript |
| Queue | Submission to inference admission |
| Prompt processing / TTFT | Admission to first generated token (include prefill) |
| First answer phrase | Admission to first positively classified answer phrase |
| Synthesis | First eligible phrase to audio playback |
| End-to-end | Key release to first audible answer |
| Interruption | Hotkey press to playback stop; separate provider cancel settlement |
| Resources | CPU, RAM, GPU-accessible memory, model throughput and actual concurrent capacity |

T1: deterministic capture/key lifecycle (repeat, release-before-permission, focus loss, time/size limits, empty/error/stale events); one-time same-Chat send and draft retention; localhost/redirect and audio lifetime negatives; answer classification, playback queue/cancel and TTS failure; one/two-slot admission, cancellation settlement, nested Quill/no third request and same-Chat exclusion. T2: existing Chat/AI Center/Work integrations, mixed Text/Voice history and permission equivalence, project switching/restart, source/approval negatives, contention/queue fairness and independent Work survival. Preserve regression coverage and existing historical verdicts. T3: separately authorized real native hotkey/mic/audio plus actual local Gemma 4 on owner's Linux Mint laptop, exact model/quantization/context/backend/parallel config, cold and warm runs, extended mixed conversation, one-slot and dual-slot with concurrent Work, measured latency and memory/throughput; record unavailable capabilities or failed targets as gaps, not invented PASS. Browser/mock proof alone does not establish native or live qualification. Do not exceed available hardware memory or enable dual-slot by default before qualification.

## Exclusions and deferred choices

No always-listening microphone, wake word, full-duplex phone-call style, separate Voice history, dedicated conversational LLM, mandatory second Gemma, cloud speech fallback, voice biometrics, speaker identification or autonomous speech approval. Configurable hotkey binding and local TTS provider deferred; default concurrency one, optional two after qualification; raw audio transient by default. Existing AI Center Voice settings and fixed Chat composer are the owners. Standalone enhancement, no new Phase 15 exit criterion. Open evidence: real incremental Voice Lab transport, exact LM Studio/Gemma parallel capacity, cache correctness/isolation, concurrent throughput and latency. No version or qualification change by this document.
