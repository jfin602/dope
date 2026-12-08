# Prompt assessment — c15-voice-chat

Reviewed main `d2df7d5ce53b52db74918bd3fce07d32583d93a8`, version 0.15.16, ADR 0065 and VC1–VC10. Correction-format standalone enhancement, not Phase 15 activation/exit.

## Source-backed seams

| Source | Observed implementation and implication |
| --- | --- |
| packages/contracts/src/voice-service.ts; voice-recording.ts; voice-backend.ts | read/save/transcribe, completed 30s WAV, final transcript, local profiles and bounds; no Dope incremental transport proved. |
| ai-center-widget.ts; chat-panel-widget.ts | Existing local Voice settings/test and click record/append-to-draft, not conversation. |
| packages/chat/src/service.ts; chat-panel-controller.ts; chat-backend.ts | Existing runTurn/lease/draft/command/answer ownership; extend, no parallel store. |
| backend-module.ts | PiRuntimeFactory and PiModelBridge singleton bindings; shared backend admission seam. |
| packages/pi-runtime/worker.mjs; pi-runtime-host.ts | Existing fetch wrapper observes chat/completions request and headers, not full stream settlement; need per-request handshake. |
| pi-model-bridge.ts; pi-work-execution.ts | completeAutocomplete separately generates bounded HTTP response inside ask_quill_for_code; holding slot across Work session can deadlock with one slot. |
| conversational-providers.ts; ai-registry-backend.ts; codex-agent-execution.ts; synthesis adapters | Other inference/probe paths require P1 full inventory and same admission. |
| packages/contracts/src/model-runtime.ts; ADR 0042 | ConversationEvent thinking/provisional/answer distinctions; only positively classified answer may reach TTS, final history unchanged. |
| package.json; test/unit/voice.test.ts | Tests consume compiled extension lib; current test:product omits voice and reasoning-autocomplete suites. P15 adds relevant guards. |

No installed Voice Lab incremental API, local TTS deployment, microphone, backend parallelism or actual latency observed in authoring. P1 verifies actual protocols and critical call-site/settlement map; P16 qualifies native live results. Configurable hotkey and TTS provider selection delegated within approved VC3/VC4; no invented protocol, unsafe authority or automatic dependency installation. Material architectural conflict requires review.

## Recommendation

16 prompts: 15 headless runner, one independent manual closeout. Front-load global admission before exposing Voice. Split cross-process worker protocol from production wiring; Quill/direct local from remaining adapters; backend turn authority from frontend controller. Speech transport, capture, profile, playback and UI are separate slices to fit focused runtime budgets.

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

Exclude always-listening/full duplex, wake words, cloud fallback, speaker identity, separate Chat, mandatory extra LLM or agent framework, automatic approvals and unrelated Phase changes.
