# c15-voice-chat — Unified local Voice Chat

**Status:** ASSESSED / PLANNED / CONDENSED PROMPTS AUTHORED ONLY — NOT RUN OR QUALIFIED. Product `0.15.16` unchanged. Authority: [ADR 0065](../../decisions/0065-unified-voice-chat.md), [VC1–VC10](../../planning/p15/voice-chat-contract.md), [Chat visual contract](../../ui/chat-panel-visual-contract.md), [workflow](../../workflow.md). Standalone enhancement, not a Phase 15 exit condition.

**Owner-approved revision 2026-12-08:** Nine-prompt sequence supersedes the unexecuted sixteen-prompt draft at [54bcfec](https://github.com/jfin602/dope/commit/54bcfec896b79002566f716ba6e799c7aad53080). Original prompt bytes remain in Git history, not active runner files. Do not run the old stack. No remote implementation checkpoints/evidence were present; local execution state is not accessible from this review. If any old prompt ran locally, stop and reconcile before using the replacement. No scope/contract reduction, version change or qualification.

One saved Chat, interchangeable Text/Voice composers; hold-to-talk/release-to-send/press-to-interrupt; microphone off between holds. Local speech services and shared one/two-slot LLM admission, default one. Preserve Text dictation; no extra required model/history or unrelated Work cancellation.

Read [assessment](prompt-assessment.md) and [plan](implementation-plan.md). P1–P8 are runner-managed headless; P9 is sole browser-required independent manual native/Gemma closeout. Runner owns checkpoints; each step requires exact PASS receipt or stop.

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

## Run

Pull/reconcile source, version, dirty work and absence of old local stack execution. Validate:

`npm run codex:phase:validate -- c15-voice-chat`

After separate owner Run:

`npm run codex:phase -- c15-voice-chat`

Stops before P9. Do not use --closeout. Initiate P9 manually only after exact-source P8 PASS. No /activate. Preserve immutable executed prompts and all prior historical qualification. No product implementation or Gate award from authoring.

## Evidence

P1 complete route/capability matrix, P8 integrated headless evidence, P9 actual native/audio/Gemma and one/two slots where safe. Missing real incremental/TTS/parallel capability is GAP/NOT GREEN. No product tests run during authoring.
