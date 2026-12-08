# Implementation plan — c15-voice-chat (progression-first)

> **CURRENT 2026-12-08 — OWNER-APPROVED PROGRESSION-FIRST REVISION:** [Revision record](progression-revision-2026-12-08.md) supersedes prior intermediate qualification gates. P1–P8 implementation-only with minimum direct checks and binary runner PASS/BLOCKED; P9 owns serious testing and sole final qualification. Reported original P1 PARTIAL remains historical; preserve dirty work and retry P1 in place. No automatic Run or qualification claim.

Authority ADR 0065 / VC1–VC10, unchanged version 0.15.16. Scope and interfaces unchanged; only verification timing revised.

| Prompt | Responsibility | Gate |
| --- | --- | --- |
| P1 | Audit and admission core (resume existing work) | Minimal implementation |
| P2 | Pi request admission/cancellation | Minimal implementation |
| P3 | Direct/Quill/remaining inference routes | Minimal implementation |
| P4 | Local speech services | Minimal implementation |
| P5 | Push-to-talk and Chat submission | Minimal implementation |
| P6 | Voice profile and playback | Minimal implementation |
| P7 | Composer UI | Minimal implementation |
| P8 | Assemble integration and register tests | Minimal implementation |
| P9 | All serious regression, integration, live native/Gemma and performance qualification | Manual T2/T3 |

## Dependencies and progression

P1 existing core and API → P2 Pi host/worker production admission → P3 remaining providers/Quill; no unsafe enabled route or visible Voice before required admission integration. P4 local speech → P5 existing Chat turn/capture → P6 profile/classification/playback → P7 unified composer → P8 assembly and test registration → P9 full integration and live proof. Preserve all source/permission/approval, privacy, cancellation, no third and same-Chat invariants. Required consumed interfaces and immediate safety checks must pass; broad unrun tests and future capability gaps don't block. P1 retry uses original code/report and new progression receipt; no retroactive PASS. Each implementation prompt gives PASS for its scoped deliverable or BLOCKED for a concrete nonwaivable current blocker; no PARTIAL or NOT GREEN qualification rating. P9 final verdict remains honest.

## Efficiency and UI gates

P1–P8 focus on code, one affected build and narrow direct smoke; reuse verified exact-source output where appropriate. Add focused permanent regression coverage, defer expanded execution to P9. Compile lib-dependent packages only in order. P1–P6 may approach 15m hard stop; do not spend budget on broad evidence or repeated audits. P8 registers tests and prepares complete checklist, no full aggregate. P9 runs product aggregate once (includes build:extension), necessary extra Pi/runtime/restart/mock tests, native/browser candidate and local speech/Gemma verification; repeat only invalidated evidence. UI P4/P5/P7/P9 follow ADR 0016/0037 and Chat visual contract: fixed composer, semantic tokens, narrow/focus/accessibility, recoverable honest feedback; actual human toggle/hold/release/hear/interrupt/return to text test P9. No new palette/owner. Contiguous P1–P9 grammar, sole final browser-required closeout, High, correction version unchanged.

## P9 deferred evidence matrix

| Contract | Required final proof |
| --- | --- |
| VC1/2 | Mixed history/draft, one send, native toggle and accessibility |
| VC3/4 | Fake capture/local endpoint negative matrix, native hold/release and real STT/TTS/capability |
| VC5 | All-route mock admission, one-slot nested Quill, two-slot no third, cancel settlement, Work survival, actual RAM/GPU/throughput |
| VC6/7 | Request profile and authority negatives, ordinary and authorized investigation |
| VC8/9/10 | Classified speech, playback/cancel/failure/restart and native audible response/interrupt/recovery |

Measure cold/warm STT/queue/TTFT/answer phrase/synthesis/end-to-end substantive audio, stop latency, provider settlement and resources. <=3s warm and <=150ms stop targets, not guarantees. Two slots optional and not default until qualified; unsupported or missing evidence remains GAP, never fabricated GREEN. Scope-specific closeout only, no Phase/Gate award.
