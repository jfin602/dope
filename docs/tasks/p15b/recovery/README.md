# Guided Research handoff recovery

<<<<<<< HEAD
> **SUPERSEDED FOR FORWARD EXECUTION (2026-12-03):** [ADR 0064](../../../decisions/0064-guided-agent-execution.md) / [GA1–GA8](../../../planning/p15/guided-agent-contract.md) now require a single Research & Planning phase and one plan_submit directly citing archived observations. Do not execute the old separate Research-to-Planning handoff route or rewrite its prompts/receipts. Preserve actual completed changes and useful phase-first/read-only/source-evidence/deadline repairs where applicable; inspect local source, do not assume authored or executed status from this historical README. A separately assessed correction removes research_submit and intermediate findings gate, and independently tests the merged phase with a real local model. No new prompts, Run, version or qualification change by this amendment.

**Status: four prompts authored, not run.** These manual prompts follow the six owner-stopped Meteor Dodge attempts recorded in [the handoff report](../qualification/live-meteor-dodge-01/research-phase-handoff-2026-12-03.md). They do not replace or revise the executed p15b P1–P9 prompts or their source-bound receipts. Current authoring anchor: HEAD `2f6ecd4c`, coherent `0.15.16`, with owner-dirty product and qualification work. Recheck actual source and ownership at each execution.
=======
**Status:** GR1–GR3 have scoped source/mock PASS receipts; GR4 live closeout is NOT GREEN; GR4-R1 attempt 13 stopped without a Research handoff. GR4-R2 is authored only. These manual prompts follow the six owner-stopped Meteor Dodge attempts recorded in [the handoff report](../qualification/live-meteor-dodge-01/research-phase-handoff-2026-12-03.md). They do not replace or revise the executed p15b P1–P9 prompts or their source-bound receipts. Recheck actual source and ownership at each execution.
>>>>>>> 0fa7c978 (clean)

| Order | Prompt | Scope | Evidence tier |
| --- | --- | --- | --- |
| GR1 | [Research instructions and tools](GR1-research-instructions-and-tools.txt) | Phase-first prompt, phase-specific tools, safe tool naming | Source/mock |
| GR2 | [Source-linked submission](GR2-source-linked-research-submission.txt) | Simple `research_submit` and trusted archived evidence | Source/mock |
| GR3 | [Bounded handoff](GR3-bounded-research-handoff.txt) | One submit-only continuation and under-five-minute terminal boundary | Source/mock timing |
| GR4 | [Live closeout](GR4-live-research-closeout.txt) | Root-feedback trace and one clean real-model Research-to-Planning attempt | Manual connected/live |

The historical GR1–GR4 route ran sequentially with a fixed five-minute Research cutoff. Its live attempts did not establish an accepted handoff. Preserve failed attempts and owner work. Prompt authoring changes no product source, version, qualification verdict or Phase 15 status.

## Forward correction after the live retries

[GR4-R2](GR4-R2-compact-research-plan-and-time-control.txt) is an authored-only manual recovery prompt. It replaces the forward Research/Planning request design with a compact research-and-plan submission and adds a Prepare Work Research time limit that defaults to **No limit**. The fixed five-minute rule above describes the historical GR1–GR4 route and its recorded attempts; it is not a claim that GR4-R2 has been implemented or qualified. The owner-stopped GR4-R1 attempt 13 and all earlier evidence remain unchanged. Do not start another live retry from prompt authoring.
