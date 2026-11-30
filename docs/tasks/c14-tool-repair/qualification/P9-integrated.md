# Correction 14 / P9 — integrated source and security qualification

**Date:** 2026-11-30. **Parent HEAD:** `89ed6135522e7d4e970577f49995d94b02fa5024` (P8 runner checkpoint). **Working tree:** clean at entry; this report and the listed P9 changes remain uncommitted. **Product version:** `0.14.13`. **Pinned Pi:** `@earendil-works/pi-coding-agent` `1.4.0`; `npm run check:pi-runtime` passed with 121 integrity-locked packages. No manifest, dependency, lockfile, Pi pin, owner project, Work run or P10 browser/model run changed here.

## Entry and changes

P1 and P3–P7 source-bound reports say PASS; P2's final report says PASS after its dated initial BLOCKED attempt. P8's two technical reports remain PARTIAL. The owner separately approved P8 PASS **for progression** and committed its removal of `inspect_repository`; that approval does not rewrite the technical reports. I checked current HEAD, dirty state, the stack README, `docs/workflow.md`, `docs/PRINCIPLES.md`, the Work selection contract and the active catalog, host, worker, broker, sandbox and runtime source before testing.

The P8 source has Work catalog revision 10, selected Pi `read/ls/find/write/edit/bash`, and exact-target `run_validation`. This P9 pass removed a remaining executable internal local `edit` request adapter and its parser/test; the current Pi whole-file `write/edit` broker and its `edit` result receipt remain. It also removed the old unranged read branch from the internal read broker, so internal reads use a source-bound range result. Tests were updated for the current Chat tool names, Work session and broker signatures, managed Chat context policy and navigation attachment; negative tests for removed names remain. Current-state docs were reconciled without altering historical reports.

## Source and authority audit

- Active `packages`, `apps` and `scripts` source search returned no `inspect_repository`, retired command/output identities, old Chat file identities, old Work choice readers, old local edit execution seam, or old unranged read branch. Dated docs and explicit **negative** tests still name retired IDs to prove rejection. `mcp_run_command` is an external MCP fixture identity, not the retired Dope Work command.
- The catalog and host/worker schema hashes bind Pi `1.4.0` and revision 10. The Work selection parser rejects revision 9, removed IDs, duplicate/changed schemas, foreign project/task/model/grant and stale choices. Saved unsupported preferences remain on disk and cannot produce an approval. UI filters and custom display groups leave the exact selected set unchanged.
- The Work broker checks the current grant and selected tool before effect dispatch. Confined Bash requires explicit process permission and uses disposable read-only or test views; the model cannot write canonical Direct source through Bash. `run_validation` remains a selected exact approved target and a diagnostic snapshot operation. Dope's independent final validation remains in the runtime.
- Direct writes use the canonical journal, with owner-source conflict checks and selective revert. Isolated effects remain candidates until reviewed promotion. Session and History tests cover saved modes, messages, receipts and restarts. None of these source checks substitutes for P10 real-model and connected-browser qualification.

## Commands and observed results

1. `git rev-parse HEAD`, `git status --short`, `git diff --check`, `git diff --stat`, and `sha256sum` of the listed source files: PASS; no whitespace errors. `git ls-files 'packages/**/lib/**' | wc -l` returned `0`, so the ordered build was required for tests importing generated `lib/`. The active-source audit command returned no matches:

   ```bash
   rg -n 'HISTORICAL_WORK|legacyProjects|legacyDrafts|inspect_repository|repository-inspection|run_command|read_command_output|edit_file|read_file|list_files|choice\.groups|choice\.allow|choice\.deny|executeFileOperation|brokerLocalEdit|EDIT_SCRIPT|offset==.legacy.' packages apps scripts --glob '!**/lib/**' --glob '!**/node_modules/**'
   ```
2. `npm run build:extension`: PASS before the first integrated run. After retiring the internal adapter, `corepack yarn workspace @dope/agent-core build && corepack yarn workspace @dope/theia-extension build`: PASS on final changed source. No full `npm run check` was run because it repeats the extension build and many unaffected packages.
3. `npm run check:pi-runtime`: PASS, Pi `1.4.0`, 121 integrity-locked packages.
4. The first 23-file serial aggregate had 250/268 PASS; stale Chat, Direct, navigation and Work session fixtures failed. After their repair, the same aggregate had 267/268 PASS; its only failure was a transient `ENOTEMPTY` while the Chat test removed a temporary project. The cleanup fixture was corrected. Targeted current-source checks of Chat, Direct, navigation and Work session then passed 30/30; retired adapter/read contract checks passed 42/42; the Pi Work focused run passed 65/65 before the final cleanup edits. These diagnostic runs are not the final verdict.
5. Final-source serial cross-package aggregate command (output captured at `/tmp/c14-p9-final-exact.log`):

   ```bash
   node --test --test-concurrency=1 \
     test/unit/work-tool-selection.test.ts test/unit/agent-run-ui.test.ts \
     test/unit/work-selection.test.ts test/unit/work-selection-navigator.test.ts \
     test/unit/pi-runtime.test.mjs test/unit/pi-transport-fault-matrix.test.mjs \
     test/unit/pi-work-execution.test.ts test/unit/chat-grounded-turn.test.ts \
     test/unit/chat-backend.test.ts test/unit/chat-command-broker.test.ts \
     test/unit/local-agent-tool-contracts.test.ts test/unit/local-tool-turn.test.ts \
     test/unit/local-tool-sandbox.test.ts test/unit/local-tool-broker-read.test.ts \
     test/unit/local-tool-broker-bash.test.ts test/unit/candidate-validation.test.ts \
     test/unit/direct-work-journal.test.ts test/unit/direct-work-runtime.test.ts \
     test/unit/isolated-file-operations.test.ts test/unit/work-session-runtime.test.ts \
     test/unit/work-session-finish-race.test.ts test/unit/pi-work-history.test.ts \
     test/unit/history-work-git.test.ts test/unit/work-integration.test.ts
   ```

   **Final result:** **280/280 PASS**, 0 fail, 0 skipped, exit 0, duration 281,170 ms. This repeat follows the final receipt type declaration and ordered build. Its output is the exact-source verdict basis.

## Source hashes

SHA-256 on final product source: Work catalog `b220cc32d532d533c59b7f04b1fd30f20f317d41fc0737defbd92a03b82af959`; local contracts `9a2d17d6ac687b2532c9a2b108f7a2e7cc74bdbec0b4e59a7d57b498e373b05c`; local broker `476e65e60a3683e795f2cd0b10feab9c8f4bfe5b535d1b5fa8beb7f907f582c0`; isolated file operations `76389af94ec9c746a5f3e21378e07eb5d09e0b833f68385b726610bae6736b78`; Work adapter `aa5fd5f9999751de907bead7c0e32f9ba9227e6425785a358bc3695699d36c92`; Pi Work owner `4b681df6612112ff66e1d02b9299481822e7fdd06f154aa51692488027d7279b`; Direct/Isolated runtime `70b00f09de28a41cd2b9b35768164d15e875bddc994d55bd808a401f8d7486e2`; Pi worker `95954298f7775a569fd35d88310e093332b24ae9594610b6701a7e587e8e3055`.

## Boundary

The owner's P8 decision accepts that retiring `inspect_repository` removes in-turn read-grant-only literal content search and a model-facing status/diff call. Dope still records source-bound deltas and review diffs; content search requires separately selected confined Bash. P10 must still independently qualify a real model and connected browser on fresh disposable projects. No Roadmap Gate or product phase Green follows from P9.

PHASE_VERDICT: PASS
