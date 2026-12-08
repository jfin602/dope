# c15-voice-chat — Unified local Voice Chat

**Status:** ASSESSED / PLANNED / PROMPTS AUTHORED ONLY — NOT RUN OR QUALIFIED. **Date:** 2026-12-08. **Reviewed source:** `d2df7d5ce53b52db74918bd3fce07d32583d93a8`, product `0.15.16` unchanged. **Authority:** [ADR 0065](../../decisions/0065-unified-voice-chat.md), [VC1–VC10](../../planning/p15/voice-chat-contract.md), [Chat visual contract](../../ui/chat-panel-visual-contract.md), [workflow](../../workflow.md). Standalone enhancement, not a Phase 15 exit condition.

One saved Chat, interchangeable Text/Voice composers; hold-to-talk/release-to-send/press-to-interrupt. No mic between holds. Local speech services and shared one/two-slot LLM admission, default one. No extra required LLM, separate history or unrelated Work cancellation. Preserve Text dictation.

Read [assessment](prompt-assessment.md) and [plan](implementation-plan.md). P1–P15 runner-managed headless audit/implementation/T2; P16 sole independent browser-required/manual native and local-model closeout. Runner owns checkpoints; each step must have exact PASS receipt or stop.

| Prompt | Scope | Sol effort | Tier | Contract | Estimate (min) |
| --- | --- | --- | --- | --- | --- |
| [P1](P1-audit-and-capability-map.txt) | Source audit and inference capability map | High | T1 audit | VC1–VC10 | 6–8 |
| [P2](P2-inference-admission-core.txt) | Shared inference admission core | High | T1 | VC5, VC9, VC10 | 6–8 |
| [P3](P3-pi-provider-request-protocol.txt) | Pi per-request admission protocol | High | T1 | VC5, VC9 | 7–8 |
| [P4](P4-pi-runtime-wiring.txt) | Shared admission wiring for Pi runtimes | High | T1 | VC5, VC7 | 6–8 |
| [P5](P5-local-direct-and-quill.txt) | Direct local inference, capability probes and Quill | High | T1 | VC5, VC7 | 7–8 |
| [P6](P6-remaining-inference-paths.txt) | Remaining provider admission and coverage guard | High | T1 | VC5, VC7, VC10 | 7–8 |
| [P7](P7-local-recognition-service.txt) | Capability-aware local transcription | High | T1 | VC3, VC4, VC10 | 6–8 |
| [P8](P8-local-speech-synthesis.txt) | Local TTS service and AI Center configuration | High | T1 | VC4, VC8, VC10 | 6–8 |
| [P9](P9-push-to-talk-capture.txt) | Hotkey capture and microphone lifecycle | High | T1 | VC3, VC4, VC9, VC10 | 6–8 |
| [P10](P10-voice-turn-backend.txt) | Voice submission contract and authority | High | T1 | VC1, VC3, VC7, VC9 | 7–8 |
| [P11](P11-unified-composer-controller.txt) | Unified composer turn controller and draft preservation | High | T1 | VC1, VC2, VC3, VC7, VC9 | 6–8 |
| [P12](P12-voice-inference-profile.txt) | Low-latency Voice inference profile and answer classification | High | T1 | VC6, VC7, VC8 | 7–8 |
| [P13](P13-speech-playback-and-interrupt.txt) | Classified phrase playback and push interruption | High | T1 | VC8, VC9, VC10 | 7–8 |
| [P14](P14-composer-ui-and-settings.txt) | Voice composer UI and concurrency settings | Medium | T1 | VC1, VC2, VC3, VC4, VC5, VC9, VC10 | 6–8 |
| [P15](P15-headless-integration.txt) | Headless integration and permanent regression gate | High | T2 | VC1–VC10 | dedicated |
| [P16](P16-manual-live-closeout.txt) | Independent native Voice and local Gemma closeout | High | T3 | VC1–VC10 | manual |

## Operator commands

Pull the authored stack, reconcile local HEAD/version/dirty work, then validate:

`npm run codex:phase:validate -- c15-voice-chat`

After separate owner Run:

`npm run codex:phase -- c15-voice-chat`

Stops before P16. **Do not use --closeout.** Initiate P16 manually only after exact-source P15 PASS; no /activate. Preserve immutable prompts and historical failures. No product implementation/version/Phase/Gate award from authoring.

## Evidence

Record exact source, test commands/results and gaps in qualification/. P1 records complete inference/capability matrix; P15 proves headless only; P16 measures actual native/audio/local Gemma and one/two slots where safe. Missing real incremental/TTS/backend support remains GAP/NOT GREEN. No product tests executed in authoring.
