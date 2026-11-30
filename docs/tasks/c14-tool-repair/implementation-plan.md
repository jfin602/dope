# Implementation plan — c14-tool-repair

**Status:** source-informed plan, not implementation, 2026-11-30. **Required unchanged manifest version:** `0.14.13`. **Pi observed:** `1.4.0`. Re-evaluate actual local HEAD, selected dependency and dirty tree before code changes. The source already has Direct/Isolated Pi Work; extend its owners, not parallel them.

## Dependencies and bounded work

| Order | Changes and owner | Focused evidence | Stop condition |
| --- | --- | --- | --- |
| P1 | `work-tool-selection.ts`, `work-tool-preferences.ts`, their tests: current-only parsing, remove obsolete aliases/revision compatibility and preference migration | Old IDs/revisions refused without effective grant; new selection still frozen | Unknown old grants coerced or selection widened |
| P2 | `worker.mjs`, `pi-model-bridge.ts`, `chat-backend.ts`, Chat domain/activity/skills and affected contracts: replace active Chat old file tool names | Protected docs/assessment/prompt/Roadmap reads, continuation, messages, selected safety | Any active old name or broken protected grounding |
| P3 | `chat-panel-widget.ts`, `dope.css`, tool preferences/controllers: horizontal filter strip and individual selection | All versus group filter unchanged grant, keyboard/focus/narrow, follow-up, phase/WorkItem | Filter changes selection/grant |
| P4 | `local-tool-sandbox.ts`, execution workspace and sandbox tests: bounded read-only/scratch Bash feasibility | Read-only shell/child/process negatives, approved disposable build/test proof | Canonical/private/network/write escape |
| P5 | `local-tool-broker.ts` and narrow operation types/tests: one safe Bash whole-operation path | Command results, bounded stdout/stderr/exit, cancellation, byte caps, no raw spawn | Bypass or unbounded effects |
| P6 | `worker.mjs`, Pi host/bridge, `pi-work-execution.ts`, trusted catalog: SDK-maintained Bash definition wired to P5 | Exact hash/version, selected/unselected, worker-to-broker receipts | Non-native schema or raw shell fallback |
| P7 | Catalog, Pi worker/host, adapter, command broker and tests: delete `run_command` and `read_command_output` | No model-facing wrappers remain; approved test/build equivalent through Bash | In-turn command parity or evidence lost |
| P8 | Repository inspection and validation owners: justify or replace `inspect_repository`/`run_validation` on actual distinct capability | Safe source-view Git/status/diff, exact validation and independent final proof | Dropping unique authority/evidence behavior |
| P9 | Cross-package tests and one appropriate integrated build/aggregate | Old names absent in active sources; safety negatives; current grants/workflow | Security, compilation or source truth fails |
| P10 | MANUAL browser + local model, disposable fixtures; final report | Filter behavior, Direct/Isolated, History, standalone Pi comparative metrics | Any unverified mandatory condition |

## Current and replacement contracts

**Work selection:** after P1 only the current revision/identity is parsed; after P3 the saved choice expresses explicit tool IDs, never group-based authorization. When P6 changes catalog/hash, generate a new current revision and require review; old alpha selections remain unsupported (clear reject/review, not silent migrate). Exact current provider/tool attestation remains in worker and broker.

**Active Chat:** P2 must migrate `read_file/list_files` to actual Pi-native-facing `read/ls` or fail with evidence if schema/continuation cannot be made correct. The old `edit_file` Work identity and Work-only recoverable handler disappear. Internal broker operations named `read/list/edit` need not be renamed if they are active implementation operations rather than compatibility aliases. No replacing security-protected reads with unsafe raw filesystem access.

**Shell:** the repo's `launchLocalSandboxedTool` uses bwrap/unshare, path masking, and no-network sockets; the new broker must use this boundary. Read-only investigative commands may run in a canonical-safe *view*; tests/builds run only on a separate writeable disposable execution copy, never canonical Direct source. Shell expansion/subprocess effects cannot bypass containment. Allowed effects are still fixed by grant; protected Git and private data remain unavailable. If necessary shell behavior or useful Git reads cannot be made safe, document limitation instead of privileged fallback. Independently validated final source is mandatory.

**Retirement:** P7 removes superseded `run_command/read_command_output` model-facing definitions/registrations/guards/tests after P6 parity. P8 evaluates remaining custom tools based on function, not history: if truly redundant, delete fully; if uniquely necessary, keep a single current named tool plus evidence, not historical reader. Removed tool references in old immutable qualification documents are permitted as historical text; no active code, templates or current instructional docs may mandate them.

## Prompt efficiency and validation

P1/P3/P7 use narrow T1 tests, P2/P4–P6/P8 limited cross-package T2, P9 the sole final integrated T2 (changed compiled targets, `npm run check` only when the scope justifies it and without separate duplicated nested commands). P10 is independently manual T3; do not run `--closeout` or package Electron for a headless task. Each P1–P9 writes `qualification/Pn-<slug>.md` with exact SHA/dirty status, touched files, test commands and PASS/GAP/FAIL, plus one `PHASE_VERDICT` line.

Use current `docs/workflow.md`'s <=8-minute ordinary prompt target, 10-minute soft/15-minute hard budget; T2/T3 exceptions require an explicit narrow reason. No version bump, surprise upgrade, workspace reset, self-commit, live Work on owner's project, or Roadmap Green. Runner checkpoints are not evidence that the product qualifies. Preserve source-bound historical reports without maintaining old executable formats.
