# Correction 14 / P8 — repository and validation tool disposition

**Date:** 2026-11-30. **Pre-task HEAD:** `ce915653407e62bfc2041c1ec509e364dc27175a`. Entry working tree was clean. Product version remains `0.14.13`; integrity-locked Pi remains `1.4.0`. All P8 changes are uncommitted for the phase runner. P7's PASS applies to its recorded source only.

## Evidence matrix

| Capability | Native standard-tool comparison | P8 disposition |
| --- | --- | --- |
| `inspect_repository.search` | Pi `read` opens one known path; `ls`/`find` discover names but do not search contents. Pi `grep` is unavailable because its `rg` subprocess is not brokered. Selected Pi `bash` can run `rg` in a masked read-only view, but requires a separate `workspace-process` grant and lacks this operation's fixed literal query, scanned-file/result ceilings and read-only operation contract. A read-only Work grant must not silently become a process grant. | **Retain as current read-grant-only bounded literal search.** Parser rejects shell arguments, private paths and traversal; scanner skips private files, limits input and output, and checks the source basis. |
| `inspect_repository.status` | `git status` in Pi Bash cannot see masked `.git`; exposing Git control would cross the private-source boundary. `ls`/`find` cannot compare the accepted source to the current Work view. | **Retain.** `ExecutionWorkspace.delta()` supplies source-bound Work-view effects, filtered to the requested visible path. This is not Git history or a Git mutation surface. |
| `inspect_repository.diff` | `git diff` has the same masked-control limit and does not express Direct's applied journal or Isolated's held candidate without additional trusted state. | **Retain.** Isolated uses `reviewDiff` over the Work-view delta; Direct uses completed journal before/after bytes, bounded to the visible delta. |
| `run_validation` in-turn diagnostic | Selected Pi Bash can run an exact reviewed `/dope-node` Node test/build command in a fingerprint-checked disposable copy, with bounded output and a receipt. It does **not** offer a general approved validation-target ID, including the current approved `scripts/check-phase01.sh` case, nor the validation result's target/snapshot/workspace ID record. `read`/`grep` cannot execute a target. | **Retain as current exact-target diagnostic.** The broker accepts only `validation-N` for a Start Work target, verifies the snapshot before and after execution, and reports failure/cancellation. It never replaces the separate Dope-owned final validation run. |

The retained identities are current operations with distinct authority and evidence, not compatibility aliases. No retired implementation was left behind by this disposition. Pi Bash still has no private Git mount, canonical Direct write mount, unreviewed network access or arbitrary process-class selection. Direct writes remain journaled; Isolated changes remain candidates until review.

## Source and catalog result

The catalog remains revision 9. Effective registered Work tools are `read`, `ls`, `find`, `write`, `edit`, `bash`, `inspect_repository`, `run_validation`, and the separately activated/reviewed `mcp_godot_server_info`. `grep` and `powershell` remain unavailable. The worker's hidden extension has an empty tool map; selected names alone create the two bounded adapters. Catalog registration and the host reject unselected/forged or changed-schema calls. The model prompt mentions repository inspection and validation only when selected, and now describes their specific authority and evidence. Catalog, worker descriptions, Work prompt and chooser text were tightened to match this disposition; no schema, ID, grant, manifest or version changed.

## Verification on this working tree

| Check | Result |
| --- | --- |
| `@dope/agent-core` and `@dope/theia-extension` builds; Pi integrity check | PASS |
| `repository-inspection.test.ts` | PASS: literal/private/Git-control/path canaries, scoped Work-view status and diff, read-only source, truncation, symlink/source drift and cancellation |
| `pi-work-execution.test.ts` | PASS: selected inspection and exact shell-script validation without selected Bash, failed/missing target, Direct journal and Isolated candidate status/diff, snapshot/workspace IDs, forged Git/shell arguments and selected-only prompt |
| `local-tool-broker-bash.test.ts`; `work-tool-selection.test.ts`; focused Pi worker registration/host tests | PASS: masked Git/private/network, disposable Bash tests, selected catalog and exact exposed tools |
| Focused stale-fingerprint and cancellation cases in `candidate-validation.test.ts` | PASS: changed candidate is refused before execution; cancellation reaps the child process |
| Full `candidate-validation.test.ts` | **FAIL / incomplete acceptance evidence.** Its existing loopback/private-temp case aborts under this Node 24 container with an internal `InternalCallbackScope::Close` assertion. Separately, the existing pass/fail/output case reports empty stdout instead of its expected truncated output. The Work adapter's failed-target case passed, but this runner case is not qualified. |
| `direct-work-journal.test.ts` | 27 pass, 1 fail in the old `local-agent-turn-loop` broker test (`Cannot read properties of undefined (reading 'matches')`); the Pi Work Direct/Isolated adapter suite passed. This unrelated legacy test failure is preserved as a gap. |
| `git diff --check`; read-only source/catalog search | PASS; no whitespace errors or hidden second registration observed |

**P8 technical result: PARTIAL.** The functional disposition is justified and implemented without weakening authority. The failing validation-runner file and legacy Direct journal test prevent a claim that every requested acceptance check passed. No real model, owner-project Work run, browser, final-stack qualification, Roadmap Gate award or commit occurred.

PHASE_VERDICT: PARTIAL
