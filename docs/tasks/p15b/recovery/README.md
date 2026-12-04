# Guided Research handoff recovery

> **SUPERSEDED FOR FORWARD EXECUTION (2026-12-03):** [ADR 0064](../../../decisions/0064-guided-agent-execution.md) / [GA1–GA8](../../../planning/p15/guided-agent-contract.md) now require a single Research & Planning phase and one plan_submit directly citing archived observations. Do not execute the old separate Research-to-Planning handoff route or rewrite its prompts/receipts. Preserve actual completed changes and useful phase-first/read-only/source-evidence/deadline repairs where applicable; inspect local source, do not assume authored or executed status from this historical README. A separately assessed correction removes research_submit and intermediate findings gate, and independently tests the merged phase with a real local model. No new prompts, Run, version or qualification change by this amendment.

**Status: four prompts authored, not run.** These manual prompts follow the six owner-stopped Meteor Dodge attempts recorded in [the handoff report](../qualification/live-meteor-dodge-01/research-phase-handoff-2026-12-03.md). They do not replace or revise the executed p15b P1–P9 prompts or their source-bound receipts. Current authoring anchor: HEAD `2f6ecd4c`, coherent `0.15.16`, with owner-dirty product and qualification work. Recheck actual source and ownership at each execution.

| Order | Prompt | Scope | Evidence tier |
| --- | --- | --- | --- |
| GR1 | [Research instructions and tools](GR1-research-instructions-and-tools.txt) | Phase-first prompt, phase-specific tools, safe tool naming | Source/mock |
| GR2 | [Source-linked submission](GR2-source-linked-research-submission.txt) | Simple `research_submit` and trusted archived evidence | Source/mock |
| GR3 | [Bounded handoff](GR3-bounded-research-handoff.txt) | One submit-only continuation and under-five-minute terminal boundary | Source/mock timing |
| GR4 | [Live closeout](GR4-live-research-closeout.txt) | Root-feedback trace and one clean real-model Research-to-Planning attempt | Manual connected/live |

Run sequentially and stop at a non-PASS boundary. A five-minute cutoff bounds Research time; only GR4 can establish that the recorded local model actually submitted and entered Planning within five minutes. Preserve failed attempts and owner work. Prompt authoring changes no product source, version, qualification verdict or Phase 15 status.
