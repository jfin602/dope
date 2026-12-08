# Implementation plan — c15-voice-chat

Authority: [ADR 0065](../../decisions/0065-unified-voice-chat.md) / [VC1–VC10](../../planning/p15/voice-chat-contract.md). Baseline `d2df7d5ce53b52db74918bd3fce07d32583d93a8` / unchanged 0.15.16.

## Dependency order

P1 actual audit → P2 admission core → P3 Pi provider handshake → P4 Pi singleton wiring → P5 direct local/Quill → P6 remaining providers and coverage guard. No visible Voice before all admission and settlement invariants pass. Quill is a dependent actual request, not a second Work owner. Do not conflate HTTP headers/abort or worker exit with verified server settlement; quarantine uncertain capacity.

P7 STT capability → P8 TTS → P9 key capture; P10 backend turn authority → P11 controller → P12 profile/classification → P13 audio/interrupt → P14 composer and settings. P7/P8 may prove local adapter via mocks and label actual unavailable deployment GAP; no fake streaming or cloud fallback. P15 integrated headless → P16 independent native and real local-model closeout.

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

## Efficiency, UI and usability gate

Each ordinary P1–P14 slice has one coherent boundary and 6–8/7–8 minute estimate (not measured); 10-minute soft /15 hard. If scope cannot fit, stop PARTIAL and review a split, never weaken safety. High for architecture/authority/privacy/cancellation; Medium for bounded P14 visual integration. No XHigh. P15/P16 dedicated gates may exceed ordinary limit.

Tests import compiled lib outputs: compile changed packages only in dependency order (contracts/chat before extension where changed). Inspect actual local test imports/names. P3 Pi worker check and focused host/worker cases. P15 one product aggregate (already builds extension), only necessary extra Pi/runtime/restart-mock tests; register new tests plus existing voice/Quill guards in product script without changing version/pins/lockfile. P16 owns final real native/browser build and evidence; reuse source-applicable T2, rerun only if invalidated or required. No repeated full build/test/check during ordinary prompts; no actual provider during headless work. Permanent safety guards cover no third/nested deadlock, exact capture, classified audio, trusted ordinary send and cancellation. No safety deferral past exposure.

UI P8/P9/P11/P14/P16: ADR 0016, ADR 0037 and Chat visual contract; existing fixed composer, accessible neutral utility/semantic theme tokens, orange intentional emphasis, visible focus, narrow pane, noncolor cues, transcript progress/recovery. Human task: open existing Chat, toggle Voice, hold/release, hear, interrupt, return to Text draft with same conversation/model; recover from missing service/queue. P14 focused UI checks; P16 native operator observation, alternate theme and keyboard. No second UI/palette/owner.

Grammar: contiguous P1–P16 Correction 15, one canonical Sol recommendation and Browser field each, identical unchanged version, final sole manual closeout. Validate actual runner locally before separate Run. Authoring does not execute product tests.

## Qualification matrix

| Contract | Implementation | Final evidence |
| --- | --- | --- |
| VC1/VC2 | P10–P11, P14 | P15 mixed history/draft/one send; P16 native toggle |
| VC3/VC4 | P7–P9, P14 | P15 fake mic/local/cancel; P16 live hold/release and local service proof |
| VC5 | P1–P6, P14 | P15 all-route admission/Quill/uncertain settlement; P16 one/two-slot real latency/resources |
| VC6/VC7 | P10–P12 | P15 request/authority tests; P16 ordinary + authorized investigation |
| VC8/VC9/VC10 | P7–P14 | P15 classification/playback/cancel/failure/restart; P16 audible response, interrupt and recovery |

Measure STT, queue, TTFT/prefill, first classified phrase, synthesis, first audible substantive answer, playback stop and provider cancel settlement, CPU/RAM/GPU and throughput. <=3s warm and <=150ms interruption are engineering targets, not measured or guaranteed acceptance thresholds. One slot functional, two optional; unqualified dual-slot cannot become default. Missing capabilities or missed targets are explicit gaps, not PASS by assertion. Preserve all Phase 15/Guided historical evidence; no automatic next work, version change or Gate award.
