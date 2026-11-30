# Work tool selection — single authorization and horizontal filters

**Current owner-approved design, 2026-11-30. Documentation only.** See [ADR 0060](../../decisions/0060-pi-native-work-tools-dope-controlled-operations.md), [Direct/Isolated Work ADR 0059](../../decisions/0059-direct-and-isolated-work-execution-modes.md), [alpha clean-removal policy](../../PRINCIPLES.md), and actual source. Approval of this document does not implement tools, authorize a Work run, bump product version or award qualifications.

## Current source and objective

At inspected GitHub main `d2ee9a34` / product `0.14.13`, `WORK_TOOL_CATALOG` registers native Pi-facing `read`, `ls`, `find`, `write`, `edit`, bounded Dope adapters `run_command`, `read_command_output`, `inspect_repository`, `run_validation`, and one eligible Godot MCP observation. `grep`, `bash` and `powershell` are reported unavailable. Source retains obsolete Work tool IDs and selection-revision compatibility; the user directs their complete removal. Active Chat/Planning still has differently owned `read_file` and `list_files` interfaces; these require a tested current-schema replacement before deleting active consumers. Do not conflate active Chat functions with historical Work readers.

**Target:** a small Pi-native model-facing tool surface, an explicit individually selected tool set, and Dope-controlled whole-operation enforcement. Do not add a parallel security broker, a second tool selection owner, or another model-facing command wrapper merely to enforce effects.

## One Work authorization surface

- `Tools for this Work` contains a horizontal, keyboard-accessible filter strip: **All** (default), Inspect, Discovery, Edit, Commands, Repository, Validation, External and applicable custom filters. Each tool is listed in one primary group.
- Filters only change displayed rows. Switching a filter does **not** select, deny, authorize, un-authorize, reset or mutate grants. `All` displays the entire catalog, including explicitly unavailable entries when useful, but is not a select-all permission.
- Only individual tool checkboxes select executable identities. Show exact selected count/list in a compact summary. Availability reasons are short and consolidated; do not repeat lengthy warnings in each row. Narrow panes scroll horizontally rather than breaking the strip into a tall list; support keyboard/focus, labels, screen readers and theme tokens.
- Optional named custom group definitions are display filters/organization, not bulk permission sources. If an explicit preset is ever supported it must be a clearly separate action setting individual selections before Start; no implicit membership-based authorization.
- New draft starts with a safe documented selection. Saved project defaults and new group changes never auto-approve a run. Freeze the *exact current* selected IDs and catalog/schema hashes, grant revision, project/source, execution mode, model/connection and task on **Start Work**. The same selection UX applies to New Work, WorkItem, stack/phase execution, follow-ups, retry/resume and recovery.
- Start Work is the ordinary owner approval that internally creates the existing `ExecutionGrant`; no second abstract effect-matrix checkbox. Dirty-source consent, hosted-project-data consent, external MCP per-call review, and later Isolated Accept/Reject remain separate approvals.
- The model sees only selected eligible registered tools. Independently reject unselected, forged, stale, changed-schema or changed-provider calls at the broker. Never grant a tool merely because a provider/plugin exposes it. Unknown tools fail closed.

## Standard Pi tools and replacement criteria

Prefer Pi SDK-maintained names, input schemas, descriptions and feedback. The default target is `read`, `bash`, `edit`, `write` with optional `ls`, `find`, `grep`; use only names supported by the pinned, verified SDK. File effects must be whole Dope-authorized operations. Unsupported native behavior stays unavailable rather than falling back to an unbrokered tool.

Native Bash is **not yet available**. Investigate Pi's public Bash operation seam and extend the **existing** `local-tool-sandbox.ts` / broker. Shell compatibility means familiar command syntax with enforceable effect boundaries, not arbitrary canonical-root writes. Initial read-only exploration must have no private mounts, network, Git mutation or canonical write path. Tests/builds requiring temporary writes use disposable snapshots and bounded process limits. Direct canonical mutations remain through journaled `write`/`edit`. If command effect classification, process confinement or Pi schema behavior cannot be enforced, stop and document the blocker; never enable raw Bash for parity alone.

Retire `run_command` and `read_command_output` completely only after Pi-compatible Bash provides bounded command/output/cancellation receipts. Retire `inspect_repository` only after trusted read-only repository inspection (including Work-view truth without leaking private Git control) is equivalent. Retire the model-facing `run_validation` only after in-turn validation parity; Dope's independent final candidate/source validation is never retired. External MCP remains separately installed globally, activated per project (default off) and approved per call. No prohibited effect becomes allowed through tool selection or grouping.

## Alpha removal and persisted state

No historical Work IDs, catalog revisions, parser branches, schema-hash exceptions, preference migrations, fallback tool implementations or aliases remain in active product after the correction. Current selection parsing accepts only the current contract. Old unsupported alpha selections/Work state fail visibly and do not silently migrate or grant capabilities; offer an explicit reviewed reset where needed, without deleting owner files. Remove obsolete tests, update active callers, and prove no retired model-facing names remain registered. Historical qualification reports can remain as evidence; Git history retains removed implementations. Do not rewrite older PASS/NOT GREEN verdicts.

## Work boundaries and evidence

Retain immutable internal grants, fixed denied effects (outside root, secrets, private state, network, Git writes/history, delete/rename, package/system/destructive effects), Linux namespace confinement, source/path/symlink protections, unsaved editor conflict checks, Direct write-ahead journal/selective revert and Isolated candidate review/promotion. Only validated current file operations can mutate canonical Direct source. Dope's independent validation stays source-bound and separate from model claims.

For local Pi debugging, retain the owner-approved full captured arguments, broker output, exact model-visible output, reasoning and final answer within existing storage ceilings, as specified in ADR 0060; show incomplete capture truthfully. Never claim data that was not captured. This does not extend external/hosted data consent.

## Implementation gates

1. Remove historical Work selection parsing and preference migration, with focused negatives for old IDs/revisions and stale/forged approvals.
2. Normalize active Chat/Planning old tool identities to qualified current Pi names (no alias leftovers), testing protected proposal and assessment paths.
3. Make horizontal filters presentation-only across every Work entry path; test selection persistence, keyboard/narrow pane and no permission change.
4. Qualify secure Bash sandbox/worker integration on disposable Linux projects, testing shell composition, subprocesses, readonly/diff evidence, output/cancellation and OS negatives before exposure.
5. Remove redundant custom tools completely only after proven parity; if blocked, retain a currently necessary tool as a named active capability (not as a legacy compatibility fallback) and mark the partial gate honestly.
6. Compare one equivalent local-model task in standalone Pi and Dope with tool-schema bytes, selected prompt/context, calls, task/validation result, denial recovery and elapsed time. Independently test Direct, Isolated, and persisted Work/History truth.

See approved `docs/tasks/c14-tool-repair` stack after authoring; documentation acceptance alone is not implementation or qualification.
