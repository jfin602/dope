# Assessment — clean Pi tool surface and secure Bash

**Date:** 2026-11-30. **Status:** reviewed prompt count and responsibilities, not execution. **Basis:** main `61dbb7e`, product `0.14.13`, Pi `1.4.0` observed. Read [README](README.md), ADR 0060, selection contract and [workflow](../../workflow.md).

## Source-backed problem

`packages/agent-core/src/work-tool-selection.ts` registers Pi-facing `read/ls/find/write/edit` but retains `HISTORICAL_WORK_FILE_TOOLS`, historical revision parsing and special old hashes. `work-tool-preferences.ts` migrates old group/draft selections. `chat-panel-widget.ts` renders group checkboxes, which mutate authorization; it lists them vertically alongside individual tool checkboxes. Other Work entry paths include phase, WorkItem, resume and follow-up selectors. `packages/pi-runtime/worker.mjs` explicitly omits native Pi Bash and supplies custom `run_command`, `read_command_output`, `inspect_repository`, `run_validation`, with matching worker/adapter/broker plumbing. `read_file/list_files` are **active Chat/Planning** tools in `pi-model-bridge.ts`, `chat-backend.ts` and the Chat domain, not simply historical Work compatibility; do not delete until replaced.

The Linux sandbox already has process isolation, network/socket denial, protected paths, read-only Work view and scratch. `run_command` permits a narrow preapproved Node command, while `run_validation` uses an independently fingerprinted candidate validation snapshot. `inspect_repository` reports Work-view status/diff without exposing private `.git`. This is why an unrestricted native Bash substitution is not presently safe. No source-backed proof yet shows the pinned Pi SDK can provide a whole-operation injectable Bash callback with adequate results/receipts; P4–P6 must verify it.

## Ten-prompt responsibility assessment

- **P1 (T1)** removes obsolete Work selection revisions and old preference migrations without touching active Chat names.
- **P2 (T2)** changes the active Chat/Planning tool interface and tests as one coherent protected-source retrieval boundary, removing obsolete names in final code. Treat range/continuation/coverage semantics as real requirements, not an excuse for a fallback.
- **P3 (T1/T2)** implements horizontal visual filters only; tool permission and frozen grant identities remain separate. Includes all Work start/resume/follow-up entry points.
- **P4 (T2)** proves the shell containment and effect model before exposing a new tool.
- **P5 (T2)** implements one brokered whole Bash operation with bounded output/cancellation, without creating a second process authority.
- **P6 (T2)** wires the SDK-maintained Pi Bash tool/schema through the attested worker and host into that operation and narrows provider-visible selection.
- **P7 (T1/T2)** retires model-facing command/output wrappers completely when P6 succeeds.
- **P8 (T2)** evaluates `inspect_repository` and `run_validation` individually for true capability redundancy, retaining only a necessary current distinct operation, never an alias.
- **P9 (T2)** proves cross-surface negative security, legacy-removal search and integrated test/build truth without a second broad test campaign.
- **P10 (T3)** is one independently initiated browser/real-model qualification, including same-task standalone Pi comparison, Direct/Isolated and recovery.

Ordinary prompts are narrow; cross-boundary T2 prompts may exceed the 8-minute target only for their assigned focused security/registration seam, not unrelated features. No arbitrary extra prompts or parallel adapters.

## Risk register and stop gates

1. **Chat read contract:** Pi's native `read` parameters/results may differ from Chat's existing offset/source-hash evidence. P2 must either preserve needed safe provenance internally with Pi-facing behavior or return BLOCKED; no permanent `read_file` alias.
2. **Selection resets:** old alpha preferences/grants must not silently become broader authority. Fail visibly or require explicit review; no silent destructive localStorage clearing.
3. **Bash effects:** standard shell syntax is familiar, but shell parsing cannot itself enforce safe behavior. Only OS confinement, broker checks and disposable work views can grant bounded execution. Raw canonical write, network, secrets or protected Git remain denied.
4. **Validation vs command convenience:** independently required validation is Dope-owned. Test/build output from Bash never automatically qualifies a criterion or phase. `inspect_repository` and `run_validation` can remain model-visible temporarily only if proven genuinely distinct and current.
5. **Worker/sdk drift:** pinned Pi revision and exact schema hashes must be rechecked before registration; do not substitute a homegrown Bash schema under the Pi name.
6. **Owner source and evidence:** never overwrite dirty local files or invent current builds. Source reports and historic PASS/NOT GREEN remain scoped to their original commits.

The technical stop gates are P2 active Chat parity, P4 secure shell feasibility, P6 exact Pi/Broker integration, P7 full wrapper retirement, and P9 final source integrity. Do not interpret one passing focused test or a runner checkpoint as a qualified product.
