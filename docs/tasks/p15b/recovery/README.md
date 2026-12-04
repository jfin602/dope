# Guided Research handoff recovery

**Current route (2026-12-03):** [ADR 0064](../../../decisions/0064-guided-agent-execution.md) and [GA1–GA8](../../../planning/p15/guided-agent-contract.md) require one Research & Planning phase. The forward `plan_submit` now accepts only an ordered string array and Dope links actual research evidence at plan level; see the [2026-12-04 source/mock receipt](qualification/2026-12-04-guided-plan-submit-simplification.md). GR4-R2A has a [scoped structural source/mock PASS](qualification/2026-12-03-GR4-R2A-combined-research-planning.md). GR4-R2B implements compact prompt assembly, complete original requirements in fresh Implementation contexts and an optional phase time limit defaulting to **No limit** at unchanged `0.15.16`; separate source/mock and live qualification determine its status. Earlier source/mock PASS does not prove live-model readiness.

**Historical route:** GR1–GR3 have scoped source/mock PASS receipts; GR4 live closeout is NOT GREEN; GR4-R1 attempt 13 stopped without a Research handoff. The six earlier owner-stopped Meteor Dodge attempts remain [NOT GREEN](../qualification/live-meteor-dodge-01/research-phase-handoff-2026-12-03.md). Preserve all original prompt bytes, receipts and four-phase archives. Do not execute the old separate Research-to-Planning handoff route.

| Order | Prompt | Scope | Evidence tier |
| --- | --- | --- | --- |
| GR1 | [Research instructions and tools](GR1-research-instructions-and-tools.txt) | Phase-first prompt, phase-specific tools, safe tool naming | Source/mock |
| GR2 | [Source-linked submission](GR2-source-linked-research-submission.txt) | Simple `research_submit` and trusted archived evidence | Source/mock |
| GR3 | [Bounded handoff](GR3-bounded-research-handoff.txt) | One submit-only continuation and under-five-minute terminal boundary | Source/mock timing |
| GR4 | [Live closeout](GR4-live-research-closeout.txt) | Root-feedback trace and one clean real-model Research-to-Planning attempt | Manual connected/live |

The historical GR1–GR4 route ran sequentially with a fixed five-minute Research cutoff. Its live attempts did not establish an accepted handoff. Preserve failed attempts and owner work. Prompt authoring changes no product source, version, qualification verdict or Phase 15 status.

## Forward correction after the live retries

GR4-R2A removed active `research_submit`, findings submission and the separate Planning controller. GR4-R2B removes the temporary fixed deadline and supplies compact Research delivery, complete original requirements in fresh Implementation contexts and the Guided-only Prepare Work limit selector. The [original GR4-R2 prompt](GR4-R2-compact-research-plan-and-time-control.txt) remains historical. No live retry, version advance or Phase 15/Gate award follows from these source/mock corrections.
