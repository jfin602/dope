# ADR 0064 — Guided Agent execution and persistent phase context

**Status:** Owner-approved forward design, 2026-12-03. Documentation only; not implemented, run or qualified. Supersedes [ADR 0063](0063-sequential-local-pi-work-steps.md) for forward execution. Preserve historical experiment prompts, owner data and source-bound qualification. Detailed authority: [Guided Agent contract](../planning/p15/guided-agent-contract.md).

## Context

The original Work Card experiment separated immediate instruction delivery and context isolation, but a step sequence prepared before inspecting the repository cannot reliably identify existing code, dependencies or applicable constraints. The observed natural coding-agent research loop is valuable; capture its informed plan rather than replacing research with prompt-only decomposition. At reviewed source c05538ab, the existing B/C sequence is developer-entered or falls back to one task, not an automatic source-grounded plan. M1/M2/M2-I have focused PASS evidence, not live-model comparative qualification.

## Decision

The only forward local Pi Prepare Work strategies are **Standard Agent** and **Guided Agent**. Standard (initial default) retains the old Off behavior: original task, normal continuous agent context, no Work Card and no Dope phase/step orchestration. Guided performs four logical phases in one durable Work conversation:

1. Research — unrestricted ordinary investigation within the approved read-only tool subset; preserve continuous context.
2. Planning — same inference context, capture an explicit structured ordered plan from research evidence before any implementation effect.
3. Implementation — fresh context after plan sealing and each settled step; one concise active card with essential facts and applicable rules.
4. Verification — existing independent Dope-owned approved validation on final checked source; archive actual results and report gaps honestly.

Dope owns phase and step state, accepted requirements, plan persistence, transition validation, archive and recall; the model owns investigation, informed planning and implementation. No mandatory per-run human plan-approval interruption: proceed automatically only when the submitted plan passes bounded structural, evidence, requirement-coverage and authority checks. These checks do not prove architectural correctness. Material ambiguity, conflict, drift or invalidation stops for developer review; no automatic recursive replanning. No additional supervisor model.

Guided retains a durable, logically phase-organized archive of useful authorized context from all four phases, with per-step implementation contexts. Research and Planning share an inference session but have separate logical archive boundaries. Preserve useful context before a reset; a reset never deletes the archive. Use existing transcript and evidence owners with minimal additional indexed capture for missing useful records. Retrieval is deterministic, bounded and source-labeled; only needed excerpts enter current context. Archived source can be stale and model claims are not verified evidence. No whole-history replay, vector database, embedding service, per-turn memory summary, or duplicate full provider payload storage.

The permanent read-only **Work Inspector** remains a default bottom-dock tab and exposes phase state, sealed plan/evidence, phase/step archives, active card, recalled knowledge and actual context composition/request history. Inspecting history does not inject it or alter execution.

## Consequences and removal

Reuse request-local injection, isolated Pi session replacement, step progression, existing Work transcript/Inspector, broker, grants, source and lock enforcement, journals, final validation and candidate review. Direct/Isolated Work filesystem semantics remain independent. Remove the oversized frozen card, manual reviewed-step input, prompt-only step generation, four-mode selector, separate continuous sequential branch and obsolete internal readers/aliases/tests/current documentation after replacement. Do not retain hidden fallback paths. Preserve historical evidence and owner data; unsupported old executable state is rejected clearly, never silently migrated or deleted. Hosted/provider paths outside embedded local Pi remain unchanged.

Qualification is scoped GA1–GA8 in the contract: focused implementation checks and quick correction closeout, not an automated comparative local-model campaign. The developer runs actual Standard/Guided benchmarks separately and owns any later selection. No Phase 15 closeout, Roadmap award or version change follows from documentation approval. **Subsequent owner routing (2026-12-03):** [p15b](../tasks/p15b/README.md) is the authored-only runner continuation from 0.15.7; no Run or implementation implied.
