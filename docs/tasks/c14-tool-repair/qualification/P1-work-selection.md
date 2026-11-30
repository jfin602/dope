# Correction 14 / P1 — Work selection qualification

**Date:** 2026-11-30. **Pre-task HEAD:** `6dbc68ca6bb4c9ff5db42f4974b7bfaab6057ec6`. The working tree was clean at entry. This report describes the uncommitted working-tree implementation on that HEAD; the phase runner owns any checkpoint commit. Root, agent-core, theia-extension and pi-runtime manifests remain `0.14.13`; pinned Pi remains `1.4.0`.

## Change and source boundary

- `packages/agent-core/src/work-tool-selection.ts`: removed `HISTORICAL_WORK_FILE_TOOLS`, historical Work IDs/types, revision 1–5 parsing, old inspection hash and schema exceptions. The parser now accepts only exact revision 6 fields, Pi version, grant ID, mode, project/task/model/connection and attested selected tool identities. Current group choices remain temporarily for P3.
- `packages/theia-extension/src/browser/work-tool-preferences.ts`: removed revision 1/2 migration and `legacyProjects`, `legacyDrafts`, `reviewed` auto-repair. Unsupported saved data remains untouched, displays an explicit review/reset block and yields no effective tools; writes against it throw. Current revision 3 choices still resolve.
- `packages/agent-core/src/authority.ts`, `packages/agent-core/src/node/{isolated-file-operations,direct-work-journal,local-tool-contracts}.ts`, `packages/theia-extension/src/node/{local-agent-turn-loop,agent-execution-runtime,pi-runtime-host}.ts`: removed retired Work-only `edit_file` acceptance and Direct fallback. The older internal edit route is denied for Direct Work; Pi `write/edit` retain their journal and broker path. Exact selected-tool checks in `pi-work-execution.ts` and the worker/broker were not loosened.
- `test/unit/work-tool-selection.test.ts`: current selection, old revision/ID, malformed hash, duplicate and saved-state negatives updated. Current Work controller test fixtures remain historical test data only.

`read_file` and `list_files` are still active in Chat/Planning via `pi-model-bridge.ts`, `chat-backend.ts`, Chat skills and related read receipts. P2 owns their replacement. This P1 makes no claim about Bash or P3 filters. Existing c14 Pi Work tool, Find and Work segment qualification reports retain their source-bound verdicts.

## Verification

- `corepack yarn workspace @dope/agent-core build` — PASS.
- `corepack yarn workspace @dope/theia-extension build` — PASS on final source.
- `node test/unit/work-tool-selection.test.ts` — 12/12 PASS on final source.
- `node test/unit/direct-work-journal.test.ts` — 28/28 PASS on final source. An intermediate run exposed a reachable retired Direct edit route; it was removed and the full focused file was rerun successfully.
- `node --test test/unit/work-selection.test.ts test/unit/agent-run-ui.test.ts` — 2/2 files PASS on final source.
- `node --test --test-name-pattern='foreign project|forged unselected|Direct write' test/unit/pi-work-execution.test.ts` — PASS on final source. Direct write, foreign project/task/model and unselected forged edit cases passed; the same filter also ran the serial Direct write/edit case (4/4 in detailed output).
- `git diff --check` — PASS. Active Work source search for `HISTORICAL_WORK_FILE_TOOLS`, `legacyProjects`, `legacyDrafts`, historical revision branches and `edit_file` — zero matches. Pre-task HEAD did not move; changes remain uncommitted.

No browser, live owner-project Work, broad aggregate or version change was run for this focused P1.

PHASE_VERDICT: PASS
