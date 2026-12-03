# Phase 15B — Guided Agent

**CURRENT CHECKPOINT ROUTE (2026-12-03):** P1 is committed at `0.15.8`; P2's durable archive foundation has a scoped PASS adjudication and checkpoint at `0.15.9`, preserving its original runner PARTIAL report. P3's original runner attempt was [NOT GREEN](qualification/P3-research-readonly-phase.md); the [manual P3-R1 recovery](recovery/P3-R1-research-settlement-checkpoint.txt) records the scoped PASS and `0.15.10` checkpoint. P4's original runner attempt is [NOT GREEN](qualification/P4-informed-plan-capture.md); the [manual P4-R1 recovery](recovery/P4-R1-plan-seal-checkpoint.txt) records a source-bound GA3 PASS and `0.15.11` checkpoint. P5–P8 have not run; P9 remains independent and manual. No integrated Guided, Phase 15 or product Gate qualification follows from the P1–P4 checkpoints. Owner chose runner continuation `p15b` from committed coherent 0.15.7, superseding the proposed correction-folder name. Authority: [ADR 0064](../../decisions/0064-guided-agent-execution.md), [GA1–GA8](../../planning/p15/guided-agent-contract.md), [Work UI contract](../../ui/work-conversational-session-contract.md). Original authoring basis GitHub main 3aa33dd814eb8c4b05f727b233a5e6a96ccc3568; actual local HEAD/dirty state must be checked. Preserve Agent Change Locks scoped evidence and original P7 NOT GREEN; [c15-step-injection](../c15-step-injection/README.md) M1/M2/M2-I are focused historical evidence, not a Guided PASS.

| Prompt | Target | Responsibility | Gate | Tier | Model | Browser |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [P1](P1-strategy-consolidation.txt) | 0.15.8 | Standard/Guided contracts, removal of A/B and manual input; Guided unavailable until integrated | GA1 foundation | T2 | Sol High | no |
| [P2](P2-phase-archive-persistence.txt) | 0.15.9 | Existing transcript/evidence owner, bounded archive and restart | GA5 foundation | T2 | Sol High | no |
| [P3](P3-research-readonly-phase.txt) | 0.15.10 | Read-only Research and explicit settled findings boundary | GA2 | T2 | Sol High | no |
| [P4](P4-informed-plan-capture.txt) | 0.15.11 | Typed plan submission in same Research context and checked durable seal | GA3 | T2 | Sol High | no |
| [P5](P5-isolated-implementation-verification.txt) | 0.15.12 | Checked phase transitions, reused reset and final validation | GA4 and GA8 core | T2 | Sol High | no |
| [P6](P6-selective-context-recall.txt) | 0.15.13 | Deterministic retrieval and actual model injection only on request | GA6 | T2 | Sol High | no |
| [P7](P7-guided-work-inspector.txt) | 0.15.14 | Existing bottom-dock UI and phase/recall telemetry | GA7 | T1/T2 | Sol Medium | no |
| [P8](P8-guided-integration-enable.txt) | 0.15.15 | Full integrated mock/broker lifecycle, clean removal and safe enablement | GA1–GA8 integrated | T2 | Sol High | no |
| [P9](P9-quick-closeout.txt) | 0.15.16 | Brief independent connected UI and exact-source readiness check | GA1–GA8 scoped closeout | Manual T3 | Sol Medium | yes |

Entry: 0.15.7. P1–P8 runner route with owner-authorized manual P3-R1 and P4-R1 recovery checkpoints; P9 sole independent manual closeout. P1 target implies lettered continuation offset 7 in actual parser; no unsliced entry-version field. Each prompt owns its version transition; runner owns ordinary implementation commits. P8 ends at 0.15.15; P9 advances to 0.15.16 only on scoped PASS and leaves changes for owner review. Do not pre-bump. No new version from authoring.

Validate: `npm run codex:phase:validate -- p15b`. Separate deliberate owner Run: `npm run codex:phase -- p15b` (no --closeout). Stop at non-PASS; never run P9 automatically. Preserve executed prompts and their original verdict evidence; P3–P9 now state explicit stage PASS boundaries. No additional activation requirement. No benchmark campaign: developer runs Standard/Guided trials separately after readiness. Phase 15 remains OPEN; no Phase 16 or Roadmap award.

See [assessment](prompt-assessment.md) and [implementation plan](implementation-plan.md). Guided remains unavailable until the integrated P8 gate; Standard remains usable. No obsolete execution fallback or second Work owner.
