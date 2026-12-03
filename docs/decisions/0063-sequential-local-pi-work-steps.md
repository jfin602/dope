# ADR 0063 — Sequential local Pi Work steps

**Status:** Owner-approved forward design, 2026-12-02; documentation only. This evolves the existing request-local Work rule card for embedded local Pi. It does not implement source, start Work, qualify a model, change the version, or advance Phase 15. Phase 15's [Agent Change Locks milestone](../planning/p15/phase-15-plan.md) remains separate.

## Decision

Dope owns a simple ordered Work sequence and shows its progress in the existing Work conversation. Pi works on one active step at a time. The original accepted task, applicable instructions, approved validation targets and full transcript remain with Dope; step progress is not a validation verdict.

Prepare steps at Start Work from developer-supplied steps or reviewed structured Work fields, preserving their exact requirements and source identities. Do not ask the executing model to summarize its instructions or invent a sequence. If a freeform task has no reviewed step structure, use one step containing that task. Keep steps coarse enough for useful coding work; do not require separate inspect, edit and test steps for every change. Record the ordered sequence, active index and source identities with existing Work evidence, without creating another execution engine or store.

The active card contains only the current **Task**, essential **Context**, applicable behavioral **Rules** and **Completion** condition; omit empty fields. Prefer a card below 150 tokens when the exact requirements allow it. It must not show future steps, claim success, or add tool authority. Mandatory applicable instructions cannot disappear merely because the card is short. Continue the existing checked `AGENTS.md` read at Work start and nested routing before affected tool operations. The first Pi prompt must supply the active step and checked applicable instructions; Dope retains the original full task rather than repeatedly sending the entire sequence. Each step's wording must remain traceable to the accepted task or reviewed fields.

Use Pi's existing request-local context hook to place **one current card before every model call**, including calls after tool results, continuation and compaction. A step transition replaces the card at the next call; earlier cards do not enter saved Pi conversation history. Dope sends a new bounded card and checked step identity only after the previous turn settles. Keep useful ordinary conversation and tool results across steps. Do not reread `AGENTS.md` for each call. Record each card hash and its source identities in run evidence; a changed source identity requires checked handling before a new step card is used. Preserve tool-result order and cancellation.

## Progress and validation

A settled final Pi answer for the active step is the model's **reported done** signal. Dope advances the active index exactly once. It does not guess required files, demand a file edit, or run a test for each step. A cancelled or failed turn, authority denial, uncertain effect, or exact `STEP_BLOCKED` final marker does not advance. The marker is only a way to report a blocker; do not parse ordinary prose as proof that implementation is correct. A reported-done step is shown as progressed, never as tested or verified.

After the last reported-done step, enter the existing Work Finish and Dope-owned final validation path exactly once. Run only the approved validation target or suite against its checked frozen snapshot; do not ask the model to write tests or select new commands. Optional in-turn tests are diagnostic, not a replacement for final validation. If no validation target was approved, report validation as unavailable or not run, never passed. If the final suite fails, keep the sequence incomplete, show the actual failure and allow repair through the existing Work continuation and fresh authority rules; rerun final validation after repair. A passing suite proves only its covered checks. Candidate review, Direct applied-change review, grants, source checks, Roadmap qualification and owner acceptance remain separate.

Show ordered step titles and the active index in the existing Work surface. Preserve the full step and transcript history for the developer while the model sees only the active card. Do not add a supervisor model, dependency graph, recursive planning, custom progression tool, per-step formal test gate or parallel validator.

## Qualification and limits

With the mock provider, inspect the actual payload: exactly one active card per call; the same card after tool results; a replaced card after one reported-done transition; no previous card accumulation; no premature future step; one initial applicable `AGENTS.md` read; unchanged selected tools, grant and validation target. Check cancellation, blocked/failure, duplicate settlement, continuation, compaction and changed source identity. Confirm final suite runs once on the frozen basis, and that a failure never becomes a passed step or Work completion. Compare injected and total input tokens and actual task success against the current card on an equal local-model task before claiming a reliability gain.

The card cannot interrupt an answer already being generated. Per-call output-budget and length-stop handling is separate work. This decision does not change historical Work or Phase 15 qualification results.
