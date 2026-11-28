# Correction 14 / P1 — directory listing and no-effect recovery

**Disposition: PASS for P1 implementation and disposable headless verification.** No LittleJS Work run, phase stack, version change, commit, or historical receipt mutation was performed. P2 remains separate.

## Source and historical diagnosis

- Inspected Dope HEAD `aabef5e7cafa554e49df09e53275add29fe65d05`, product `0.14.0`, pinned Pi `@earendil-works/pi-coding-agent` `1.4.0`, and the full dirty status before editing. Owner changes in the Work, source, UI and broker files were retained.
- Read the complete saved LittleJS `run.json`, `events.jsonl`, `transcript.jsonl`, Work session, and direct journal for `e4a9a012-3544-4284-b1c2-bf0c0dd62711` read-only. Transcript tool `pi-5` was `ls` with `{"path":"scripts/"}`. Its one terminal receipt was `denied`, `stage=request-parse`, `brokerInvoked=false`, `effectExecuted=false`. The earlier four calls were read-only. The direct journal had `changes: []`, `directApplied` and `appliedFiles` were empty, and required validation was `not-started`. The recorded outcome remains `failed` / `authority-denied`.
- `projectPathForPiFile` rejected the empty final component before the broker. The Work session became `recovery-required` because `verifiedNoEffectWorkSegment` only recognizes clean-tree Git denial receipts; this run began with accepted dirty owner files. The new direct recovery proof checks the saved terminal transcript, exact empty journal, unchanged run/source evidence and fresh owner basis. It leaves the old failure and receipt intact. A security denial or any applied/uncertain effect cannot use this exception.

## Changed paths

- `packages/theia-extension/src/node/pi-work-execution.ts`: list-only canonicalization of a single relative trailing separator; all other file paths retain the strict parser and broker/source/tool gates.
- `packages/theia-extension/src/node/work-no-effect-recovery.ts`: read-only durable proof for the specific benign historical parse denial.
- `packages/theia-extension/src/node/agent-execution-runtime.ts`: require that proof before a fresh reviewed Direct segment after an authority-denied run; preserve the ordinary grant, model, selection, source and owner checks. The empty historical journal is not reconciled or rewritten on this path.
- `test/unit/pi-work-execution.test.ts`: broker equivalence and path-denial coverage; updated two preexisting prompt-label assertions to the current `source Git HEAD` wording.
- `test/unit/work-benign-continuation.test.ts`: disposable full Work-session continuation, fresh grant, source drift and stale selection checks, old receipt and journal preservation.
- `test/unit/work-no-effect-recovery.test.ts`: disposable empty, applied and uncertain journal, protected denial, command and owner-drift cases.
- This qualification report.

## Verification

- `corepack yarn workspace @dope/agent-core build`: PASS.
- `corepack yarn workspace @dope/theia-extension build`: PASS.
- `node --test --test-name-pattern='Pi list directory spelling|Pi ls trailing slash|saved benign Pi list denial|dirty Direct parse denial' test/unit/pi-work-execution.test.ts test/unit/work-no-effect-recovery.test.ts test/unit/work-benign-continuation.test.ts`: 5/5 PASS.
- `node --test test/unit/work-no-effect-recovery.test.ts test/unit/work-benign-continuation.test.ts`: 2/2 PASS after read-only journal refinement.
- `node --test --test-skip-pattern='Pi Work model-selected read/edit/test stays in a disposable candidate until Dope promotion' test/unit/pi-work-execution.test.ts test/unit/work-session-runtime.test.ts test/unit/work-benign-continuation.test.ts`: 19/19 PASS. The excluded test initially failed on the preexisting `source HEAD` vs current `source Git HEAD` wording; the assertions have since been corrected and the full affected suite was rerun (result recorded below).
- `node --test test/unit/pi-work-execution.test.ts test/unit/work-session-runtime.test.ts test/unit/work-benign-continuation.test.ts test/unit/work-no-effect-recovery.test.ts`: 21/21 PASS on the final source.
- Read-only replay of the proof against the saved LittleJS `AgentStore` run/session and direct journal returned `savedBenignNoEffect=true`, while the historical run remains `failed` and session remains `recovery-required`. This is evidence classification only; it did not start a new segment.
- `git diff --check`: PASS.

The real LittleJS project was used only for read-only diagnosis. No claim is made that its present owner source, model availability or reviewed tool selection still qualifies for a new segment; Start Work must recheck those facts at the time of any owner-approved continuation.
