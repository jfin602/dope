# Correction 14 / P2 — Chat file tool identity qualification

**Date:** 2026-11-30. **Verdict:** BLOCKED. **Pre-task and final HEAD:** `2961ae5716c1a9b860da7cac9f2e9749c65e7d6c`. The working tree was clean at entry. This report is the only new file; product code remains unchanged and uncommitted. Root and affected package manifests remain `0.14.13`; the pinned Pi package remains `1.4.0`. P1's PASS report applies to its recorded earlier source and does not qualify this seam.

## Exact incompatibility

The pinned SDK definitions returned by `createReadToolDefinition('/dope-broker-only')` and `createLsToolDefinition('/dope-broker-only')` expose these model inputs:

- `read`: required `path`, optional **1-indexed line** `offset`, optional line `limit`.
- `ls`: optional `path`, optional entry `limit`.

Neither definition has a byte cursor, source hash, result hash, or continuation token. The worker attests the Pi `read` and `ls` schema hashes in `packages/pi-runtime/worker.mjs`; changing their input semantics while retaining their names would misrepresent the pinned SDK contract.

Active Chat's `read_file` uses a 4096-byte maximum page and an exact `sourceHash`-bound byte `nextOffset` (`chat-backend.ts` and `chat-project-grounder.ts`). Protected Assessment records contiguous byte ranges and marks a required file inspected only when coverage reaches `fileBytes` (`incremental-assessment.ts`). For a source containing one UTF-8 line longer than a bounded output page, Pi `read({path,offset:1})` can identify only that same line on every call. `limit` counts lines. There is no Pi-schema value for the remaining bytes within that line. Treating `offset` or `limit` as bytes would violate the attested schema; silently advancing an identical call would violate line-offset semantics and make receipts non-repeatable. Returning a clipped line as complete would falsely award Assessment coverage. The current byte reader handles this case with its verified next byte offset.

`ls` has a related bounded-output issue: Chat's `list_files` can page a listing with `nextOffset` and `expectedResultHash`. A `path`/`limit` pair can shorten a listing but cannot address entries after the limit. The current grounder limits a directory to 60 visible entries, and its text can still exceed the Chat result frame. Silently dropping the remainder would misstate discovery completeness.

No safe, Pi-compatible mapping that preserves all supported source coverage and bounded discovery was implemented in this turn. A future owner decision must provide a qualified SDK-compatible continuation mechanism or explicitly change the supported coverage contract and its tests. A historical-name shim or raw filesystem read is not an acceptable repair. Consequently the active `read_file`/`list_files` registrations and callers were left intact; this is **not** a P2 implementation PASS. No UI or later prompt work was started.

## Inspection and validation

- Inspected P1 report, current product/router contracts, worker schemas and attestation, Pi bridge expected names, Chat backend and skills, source grounder, Assessment receipt and coverage logic, Chat transcript/activity types, Work local tool contracts and directly affected tests. Active source still contains 67 matches for `read_file`, `list_files`, or `edit_file` across tracked package TypeScript/JavaScript; no removal claim is made.
- Confirmed the pinned Pi definitions directly from installed `@earendil-works/pi-coding-agent` `1.4.0` and observed the exact schemas above.
- Built `@dope/contracts`, `@dope/agent-core`, `@dope/chat`, and `@dope/theia-extension` successfully before the final focused test run. No product source changed.
- `node test/unit/chat-grounded-turn.test.ts` — 2/13 baseline cases passed. The other 11 failed on this unchanged source, including input-budget assertions, expected denial/output differences, and one fixture cleanup error. These are independent unresolved baseline failures; they cannot establish P2 qualification.
- `node test/unit/protected-assessment-worker.test.ts` — 2/3 passed, including source-drift rejection. Its real-worker case could not listen on `127.0.0.1` (`EPERM`).
- `node test/unit/pi-model-bridge.test.ts` — 18/19 passed; its real-worker case hit the same socket `EPERM`.
- `node test/unit/chat-activity.test.ts` — 5/5 passed.

The exact source/coverage incompatibility is the implementation blocker. Existing baseline test failures and the socket restriction are additional verification limitations, not evidence of a P2 product regression.

PHASE_VERDICT: BLOCKED
