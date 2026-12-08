# Implementation plan — c15-voice-chat (nine prompts)

**Owner-approved revision 2026-12-08:** Nine-prompt sequence supersedes the unexecuted sixteen-prompt draft at [54bcfec](https://github.com/jfin602/dope/commit/54bcfec896b79002566f716ba6e799c7aad53080). Original prompt bytes remain in Git history, not active runner files. Do not run the old stack. No remote implementation checkpoints/evidence were present; local execution state is not accessible from this review. If any old prompt ran locally, stop and reconcile before using the replacement. No scope/contract reduction, version change or qualification.

## Dependencies

P1 audit/admission primitive → P2 Pi handshake + singleton → P3 direct/Quill/remaining routes and all-path guard. No voice exposure before shared admission safety. P4 local STT/TTS → P5 hold capture + checked existing Chat turn/controller → P6 compact profile + classified audio/interruption → P7 fixed composer/AI Center controls → P8 headless integration → P9 independent live native and Gemma. Preserve verified cancellation settlement, no third request, no same-Chat competing turns or nested Quill deadlock, no raw audio persistence, no approval bypass or unrelated Work cancellation.

| Prompt | Responsibility | Tier | Execution | Estimate (min) |
| --- | --- | --- | --- | --- |
| [P1](P1-audit-and-inference-scheduler.txt) | Source audit and shared inference scheduler | T1 | Runner | 10–15 |
| [P2](P2-pi-inference-integration.txt) | Pi inference integration and cancellation | T1/T2 boundary | Runner | 10–15 |
| [P3](P3-remaining-inference-and-quill.txt) | Remaining inference paths, Quill and concurrency tests | T2 boundary | Runner | 10–15 |
| [P4](P4-local-speech-services.txt) | Local transcription and speech synthesis services | T1/T2 boundary | Runner | 10–15 |
| [P5](P5-push-to-talk-and-chat.txt) | Push-to-talk and unified Chat submission | T1/T2 boundary | Runner | 10–15 |
| [P6](P6-voice-profile-and-playback.txt) | Low-latency inference and streaming audio playback | T1/T2 boundary | Runner | 10–15 |
| [P7](P7-voice-composer-ui.txt) | Voice composer UI and interruption controls | T1 | Runner | 6–8 |
| [P8](P8-headless-integration.txt) | Integrated regression testing | T2 | Runner | dedicated |
| [P9](P9-manual-live-closeout.txt) | Live native Voice Chat and Gemma qualification closeout | T3 | Manual | manual |

## Prompt Efficiency Gate / explicit exceptions

Owner chose condensed nine-prompt alternative after review of excessive decomposition. P1–P6 combine closely related seams and may require 10–15 minutes each, exceeding <=8m target and 10m soft ceiling; estimates not measured. This is an explicit authoring exception to normal target, NOT a relaxation of 15m ordinary hard stop. At 10m assess remaining work; stop PARTIAL/BLOCKED at 15m if unsafe/incomplete, preserve evidence, request focused repair/split rather than waive safety or start next prompt. P7 is scoped 6–8m. P8 dedicated T2 and P9 T3 may exceed routine budget. High model recommendations match reviewed condensed table; no XHigh. P2/P3/P4/P5/P6 cross subsystem/authority boundaries and include focused integrated negative tests before advancing.

Compile only changed compiled-lib dependencies in order (contracts/chat/extension as applicable), once per prompt; Pi worker check and focused tests for actual seam. P8 owns one product aggregate (includes build:extension), plus necessary uncovered Pi/runtime/restart mock tests, registers new and relevant existing voice/Quill guards. P9 owns actual browser/native builds and live local audio/model evidence, rerun source-bound aggregate only if invalidated/required; no broad duplicated tests/builds each prompt. No headless real provider, mic or GUI. All safety negatives before exposure. Grammar: contiguous P1–P9 correction 15, unchanged 0.15.16, one recommendation and Browser field per file; P9 sole manual closeout.

UI and Human Usability Gate: P4/P5/P7/P9 follow ADR 0016/0037, Chat visual contract, existing semantic theme tokens, fixed composer, accessible focus, neutral utility, intentional orange, narrow pane and noncolor state. Actual human task: same Chat, toggle, hold/release, hear, interrupt and return to Text/draft, recover from unavailable services and queue. P7 focused visual/presentation tests; P9 real native operator evidence, alternate theme, narrow keyboard. No duplicate panel or palette.

## Qualification coverage

| Contract | Implementation | Proof |
| --- | --- | --- |
| VC1/VC2 | P5/P7 | P8 same history/draft; P9 native toggle |
| VC3/VC4 | P4/P5/P7 | P8 fake capture/local services; P9 live hold/release, actual STT/TTS |
| VC5 | P1–P3/P7 | P8 no-third/nested/settlement/Work survival; P9 actual one/two slot |
| VC6/VC7 | P5/P6 | P8 request/authority negatives; P9 ordinary and authorized investigation |
| VC8/VC9/VC10 | P4–P7 | P8 classified audio/interruption/restart/failure; P9 actual audible answer/stop/recovery |

P9 measures cold/warm STT, queue, TTFT/prefill, classified phrase, synthesis, end-to-end substantive audible answer, stop latency, provider cancel settlement, CPU/RAM/GPU/throughput. <=3s warm and <=150ms stop targets not guarantees. One slot functional, two optional and not default until qualified. Missing support or missed target remains explicit gap. No version, Phase 15/Gate award or automatic follow-on Run.
