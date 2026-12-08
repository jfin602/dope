# c15-voice-chat — Unified local Voice Chat

> **CURRENT 2026-12-08 — OWNER-APPROVED PROGRESSION-FIRST REVISION:** [Revision record](progression-revision-2026-12-08.md) supersedes prior intermediate qualification gates. P1–P8 implementation-only with minimum direct checks and binary runner PASS/BLOCKED; P9 owns serious testing and sole final qualification. Reported original P1 PARTIAL remains historical; preserve dirty work and retry P1 in place. No automatic Run or qualification claim.

**Version:** 0.15.16 unchanged. **Authority:** [ADR 0065](../../decisions/0065-unified-voice-chat.md), [VC1–VC10](../../planning/p15/voice-chat-contract.md), [Chat visual contract](../../ui/chat-panel-visual-contract.md), [workflow](../../workflow.md). Standalone enhancement, not Phase 15 exit. Nine active prompts; revised prompt text in Git, original 16- and nine-prompt drafts retained in historical commits. Owner-reported original P1 PARTIAL; no runner checkpoint or later prompts reported. Inspect actual local checkout before retry.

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

Read [assessment](prompt-assessment.md) and [plan](implementation-plan.md). One saved Chat, interchangeable Text/Voice composers, hold/release/interrupt, microphone off between holds, local speech and shared 1/2-slot admission, default one. No additional required LLM/history or unrelated Work cancellation.

## Resume

Inspect git status and preserve existing P1 code, tests and original qualification/P1-audit.md. Pull revised prompts without discarding local changes; if conflicts exist reconcile without reset/stash/clean or overwriting evidence. No manual marker or skip. Validate `npm run codex:phase:validate -- c15-voice-chat`. On deliberate owner Run, `npm run codex:phase -- c15-voice-chat`. When runner asks whether to continue with dirty tree, confirm only if it is the intended P1 work; runner may checkpoint it on scoped implementation PASS. P1 must reuse completed code and only close genuine remaining core implementation requirements. P2–P8 progress on their scoped implementation PASS, not full qualification. Stop before P9, no --closeout. Separately initiate P9.

PASS is not GREEN. Record all deferred evidence in short progression receipts; serious tests and final qualification P9. Actual safety failures and missing current interfaces still block. No source or version change from authoring.
