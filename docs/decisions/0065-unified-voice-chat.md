# ADR 0065 — Unified Voice Chat

**Decision date:** 2026-12-08. **Status:** OWNER-APPROVED FOR FORWARD IMPLEMENTATION / DOCUMENTATION ONLY. **Reviewed source:** `69c5059692b84ddbbf6e586fe8b357ff985aae26`, product `0.15.16`. **Authority:** [VC1–VC10 Voice Chat contract](../planning/p15/voice-chat-contract.md). Separate implementation planning, owner Run and qualification are required; no Phase 15 exit requirement, Gate award or product version change follows.

## Context

The pushed source provides local speech-to-text dictation in Chat and an AI Center Voice profile. It captures a bounded recording, submits completed WAV audio to a configured localhost service, and appends the returned transcript to the same Chat draft. It does not implement conversational voice submission, incremental audio transport, synthesized assistant speech, or Voice inference arbitration. The owner's hardware may support two simultaneous Gemma 4 inference contexts at most; even that is not qualified. Long reasoning/tool loops and prompt prefill can dominate response latency.

## Decision

Voice is a native input/output mode of the existing Chat composer, not another Chat domain. Toggle Text / Voice inside the existing fixed composer. Both modes share one Chat identity, durable message history, project, model selection, context owner, permission policies and guarded approval paths. Preserve ordinary Text dictation. Voice uses explicit hold-to-talk, release-to-send and press-to-interrupt; the microphone is off outside the key hold. Use existing AI Center Voice settings and local speech service boundary for recognition and synthesis. No mandatory floating overlay, dedicated Voice panel, separate history, wake word or continuous listening.

Optimize ordinary conversation for the first classified audible answer phrase with a compact capability-aware context, minimal/off reasoning where supported, and streamed speech. Preserve authorized project investigation through existing Chat/agent paths. Do not speak reasoning or unclassified activity or manufacture a completed answer on cancellation; retain [ADR 0042](0042-chat-reasoning-lifecycle-and-diagnostic-copy.md) and its output-limit amendment.

One Dope-owned inference admission policy shall bound all Dope-managed LLM requests to a configured maximum of one or two, default one until dual-slot qualification. Prefer one resident selected model with independent contexts where supported; a second context is optional, not a second required model or duplicate weights. Text and Voice share Interactive capacity; Work/investigation may use available separate capacity, without granting new authority or requiring simultaneous inference. Include auxiliary inference (including Quill) and avoid nested admission deadlock. Queue safely when busy; give Interactive priority for available capacity, never forcibly cancel unrelated Work to admit Voice. No silent model load, provider switch or cloud speech fallback.

## Rationale and alternatives

Separate voice Chats fragment context and duplicate ownership. A permanent microphone/full-duplex call adds privacy and interruption complexity not needed for the requested hotkey interaction. Mandatory small conversational LLM or duplicate Gemma copies consume scarce memory. A shared admission limit and local CPU-preferred speech services allow single-slot use and optional verified dual-slot use without introducing a separate agent loop.

## Consequences and revisit conditions

The current capture/service contracts need capability-aware incremental recognition, local TTS, a scoped Voice turn controller and integrated resource admission before the feature can be qualified. Reuse existing Chat, AI Center, Pi, Work, and approval owners; do not add competing authorities. Verify actual loaded backend parallelism, cache isolation, cancellation and memory/latency before enabling two slots by default or advertising a latency result. Revisit the exact hotkey, speech synthesis provider and backend optimizations during implementation assessment. See VC1–VC10 and their performance qualification matrix. Preserve previous qualification receipts unchanged.
