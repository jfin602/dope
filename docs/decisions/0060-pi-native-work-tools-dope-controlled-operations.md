# ADR 0060 — Pi-native Work tools with Dope-controlled whole operations

**Status:** owner-approved design, revised 2026-11-30; documentation applied only. **Amends:** ADR 0039, ADR 0059, [Work tool selection](../planning/p13/work-tool-selection-proposal.md). **Companion:** [alpha clean-removal rule](../PRINCIPLES.md). This current contract replaces obsolete prototype compatibility directions previously recorded in this ADR; old text remains in Git history. It does not implement a product change or qualify Work.

## Problem and inspected source

Dope's Pi Work currently exposes Pi-maintained `read`, `ls`, `find`, `write` and `edit` definitions through an attested broker, plus custom `run_command`, `read_command_output`, `inspect_repository` and `run_validation`. `bash`, `grep` and `powershell` are disabled. The current Work catalog still parses obsolete IDs/revisions; Chat/Planning has separate active `read_file` and `list_files` tools. The tool UI incorrectly renders authorization groups as a vertical checkbox list above actual tools. This creates unnecessary model-facing custom behavior and UI friction. Historical c14 failure/repair evidence stays at its original source; this is a forward architectural decision.

## Decision

Use the pinned Pi SDK's maintained tool names, schemas, descriptions and result conventions when a **single Dope-owned whole operation** can enforce each effect. Registration attests SDK version, current schema hash and exact broker eligibility. Prefer native `read`, `bash`, `edit`, `write`, optionally `ls`, `find`, `grep`; external MCP tools remain explicitly scoped integrations. Dope owns grants, trusted execution and receipts, not a competing shell/file API. A thin adapter is allowed only for a **current necessary** atomicity/safety gap, must match the appropriate Pi schema, and must not preserve obsolete tool identity.

The `Tools for this Work` groups are horizontal **filters**, starting with `All`; they are never permissions. Only individual tool selections authorize callable identities at Start. Keep the internal `ExecutionGrant`, source/model/project/mode/catalog binding, registered-tool checks on both exposure and invocation, and separate consent and required final validation.

## Shell effects and security

Investigate Pi 1.4.0's native Bash extension points and replace custom process tools only when enforceable. Reuse the existing Linux sandbox (`bwrap`, `unshare`, private-path masks, no-socket filter, limits) and broker. Do **not** mount canonical Direct Work writable inside model-controlled Bash. Permit familiar read-only shell investigation in a confined project view; tests/builds may run with bounded scratch/disposable snapshots. Constrain all child-process effects by OS isolation rather than trusting a shell-string allowlist. No raw spawn fallback or unreviewed network, secrets, Git mutation, package administration, outside root, destructive system effects. Journaled Direct `write`/`edit` remains the only canonical mutation path. If this cannot be implemented within the fixed effect ceiling, keep Bash unavailable and report NOT GREEN/BLOCKED rather than weaken the ceiling.

Dope-owned required validation runs separately on a fingerprinted snapshot even if the model performs in-turn Bash tests. Safe Git/Work-view inspection remains available only through a genuinely brokered read-only operation; do not expose private Git objects by dropping sandbox masks. Direct results describe *applied* changes and partial/uncertain outcomes, never candidate promotion. Isolated mode preserves held candidate, Accept/Reject and promotion. Editor viewing is not a write conflict; dirty/unsaved or concurrent edits are.

Every attempted tool call needs one attributable, terminal completed/failed/denied/cancelled/uncertain receipt, with truthful Pi-visible feedback. Owner-approved local Pi debugging stores the exact captured arguments, broker result, model-visible result and available reasoning/final text verbatim within explicit ceilings, indicating incomplete captures. This rule does not authorize hosted egress or insecure credential exposure.

## Complete alpha cleanup

After a replacement qualifies, **delete** obsolete internal tool names, legacy revision parsers, aliases, migration branches, adapters, fallback tool registration and related tests, plus stale current docs. Do not keep old Work selections or obsolete serialized alpha schemas readable through compatibility code. Incompatible state is rejected with explicit non-destructive user reset/review guidance. Normalize active Chat/Planning tool paths before removal so existing supported behavior continues on the new contract, then remove old definitions entirely. Git history preserves old implementations; historical qualification evidence remains truthful. External provider compatibility and safety invariants are not internal legacy obligations.

## Qualification

Use disposable projects, verify missing parents/create/update/edit, exact selected/forged/stale tool gates, protected/private/symlink/TOCTOU/cancel/partial-journal negatives, process/shell composition/subprocess/network attempts, output capture, current Chat proposal/assessment reading, filter-only UI, Direct/Isolated lifecycle, independent final validation and History. Compare equal-task equal-model standalone Pi versus Dope, recording schemas/prompt/context bytes, call counts, elapsed time and actual success. The implementation stack must stop at the first security or behavior gate failure. No docs approval can award Green, change version or start Work.
