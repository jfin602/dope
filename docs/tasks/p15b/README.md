# Phase 15B — Guided Agent

**CURRENT FORWARD ROUTE (2026-12-03):** [ADR 0064](../../decisions/0064-guided-agent-execution.md) / [GA1–GA8](../../planning/p15/guided-agent-contract.md) require Research & Planning, Implementation and Verification; one direct-evidence `plan_submit`, no `research_submit`. [GR1–GR4](recovery/README.md) are superseded as a separate handoff route; retain prompt bytes and evidence. GR4-R2A has a [scoped source/mock PASS](recovery/qualification/2026-12-03-GR4-R2A-combined-research-planning.md) at unchanged `0.15.16`. GR4-R2B adds compact Research prompt delivery, exact original task/instructions in fresh Implementation contexts and an optional time limit defaulting to **No limit**; its source/mock qualification and separate live retry remain distinct. P1–P8 scoped checkpoints and [P9](closeout.md) scoped browser PASS remain historical. Six later [live Meteor Dodge attempts](qualification/live-meteor-dodge-01/research-phase-handoff-2026-12-03.md) are NOT GREEN. No new live PASS or Phase 15/Gate qualification follows. Preserve Agent Change Locks scoped evidence, original P7 NOT GREEN and [c15-step-injection](../c15-step-injection/README.md) historical evidence.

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

Historical execution basis: [assessment](prompt-assessment.md), [implementation plan](implementation-plan.md) and [superseded Research handoff recovery](recovery/README.md). Do not rerun the original runner or GR stack to implement consolidation. Guided enablement is source-bound to the P8 receipt; Standard remains usable. The P9 browser closeout does not supply live-model Research qualification. No obsolete execution fallback or second Work owner.
