# Attempt 23 Direct Work blank-denial feedback recovery (2026-12-04)

## Scope and source

**Source/mock feedback repair only.** HEAD `5e4428b57a2c92c41b1cdc4c3fc5fc6acf9515ac`; manifests remain `0.15.16`. Before editing, `test/unit/pi-native-file-tools.test.ts` was already modified by the diagnosis, and the diagnosis prompt, feedback-recovery prompt, diagnosis receipt, and attempt 22/23 live receipts were untracked. All were preserved. The retained attempt 23 run, journal, benchmark game, prompt, tests, model settings, and grant were read only. Reviewed BOOT, AGENTS, workflow, ADR 0064, GA1–GA8, p15b, ADR 0059, Work tool selection, and the attempt 23 live and diagnosis receipts.

The retained pi-12/pi-13 calls reached `broker-execute`, ended `denied` with zero output bytes, `effectExecuted: false`, no terminal branch code, and no journal change. Their cause is **unknown**. Pi-14's `EDIT_MATCH_CONFLICT` came from different, absent old text. Neither it nor a successful disposable replay diagnoses pi-12/pi-13.

## Correction and controlled observations

`brokerPiFileOperation` and `brokerDirectFileOperation` now return fixed, non-sensitive reason codes and instructions for invalid file input, stale tool/grant/run/workspace binding, delegated path denial, missing Direct owner, unsafe or unavailable candidate paths, cancellation, editor guard failure, source change, journal reconciliation, change lock, and unclassified exceptions. The last case says to stop for developer review. Raw exception text, paths from lock errors, and editor exception details are not returned. Existing `EDIT_MATCH_CONFLICT`, source/editor conflict feedback, journaled canonical write, candidate mirror, denial statuses, and no-effect classifications remain. No denial retries or expands authority.

The Pi Work boundary now places the safe broker code in the terminal observation. It also recognizes the broker's **model-visible** `APPLIED_REVIEW_REQUIRED` and `EFFECT_UNCERTAIN` results, preserving the distinction between a completed canonical edit with an unavailable model mirror and an uncertain effect. Those results stop further Work; they cannot mark a Guided step or validation complete.

In disposable selected Direct Work fixtures:

| Case | Model/broker feedback and terminal observation | Canonical, candidate, journal |
| --- | --- | --- |
| Exact `engineInit(...)` edit | `Successfully edited`; runtime `completed`, `effectExecuted: true` | Exact replacement bytes in both files; one completed journal change |
| Absent old text | `EDIT_MATCH_CONFLICT`, `failed` | Unchanged; zero changes |
| Stale workspace identity | `DIRECT_BINDING_CHANGED`, `denied` | Unchanged; zero changes |
| Unavailable editor guard | `EDITOR_GUARD_UNAVAILABLE`, `denied`; runtime code matches, `effectExecuted: false` | Unchanged; zero changes |
| Stale grant/run, reserved path, malformed/empty edits, unsafe path/symlink, cancellation, stale source, journal review, lock denial, unknown journal exception, missing Direct owner | Specific safe code, `denied` or `cancelled` as applicable; no exception secret or private path | Unchanged; zero changes in each injection |
| Canonical edit followed by an injected candidate mirror failure | `APPLIED_REVIEW_REQUIRED`; runtime `failed`, code `FILE_EFFECT_REVIEW_REQUIRED`, `effectExecuted: true` | Canonical edit and completed journal change retained; no false model-view success |

The Guided Direct guard-denial fixture retained step index 0, archived `EDITOR_GUARD_UNAVAILABLE`, left `README.md` unchanged, recorded no completed Implementation step, and did not enter Verification. The existing Guided denied-path check also passed. These are source/mock checks, not new live Guided runs.

## Verification

- `corepack yarn workspace @dope/theia-extension build`: PASS; TypeScript compilation included.
- `node --test --test-name-pattern='attempt 23 exact engineInit edit' test/unit/pi-native-file-tools.test.ts`: 1 pass, 0 fail.
- `node --test --test-name-pattern='Direct edit guard denial and exact follow-up|Direct edit applied without a model mirror' test/unit/pi-work-execution.test.ts`: 2 pass, 0 fail.
- `node --test --test-name-pattern='Guided Work denied retains phase' test/unit/guided-implementation-runtime.test.ts`: 1 pass, 0 fail.
- `node --test --test-name-pattern='Guided Work direct-guard-denied retains phase' test/unit/guided-implementation-runtime.test.ts`: 1 pass, 0 fail.
- `node --test --test-name-pattern='unversioned Direct Work mirrors a real broker write' test/unit/greenfield-work-source.test.ts`: 1 pass, 0 fail.
- A full `node --test test/unit/pi-work-execution.test.ts` run before the final narrow branch/test additions: 29 pass, 0 fail; final changed paths were rerun above.
- Full `node --test test/unit/pi-native-file-tools.test.ts`: 1 pass, 2 fail at the two existing `one\r\ntwo` read-output assertions identified in the diagnosis. Those assertions were not edited; the new fixture passed.
- `git diff --check`: PASS. `npm run check:pi-runtime` was not run because the Pi worker boundary did not change.

Changed product files: `packages/theia-extension/src/node/local-agent-turn-loop.ts`, `packages/theia-extension/src/node/pi-work-execution.ts`. Changed tests: `test/unit/pi-native-file-tools.test.ts` (extended the owner diagnosis fixture), `test/unit/pi-work-execution.test.ts`, `test/unit/guided-implementation-runtime.test.ts`. New file: this receipt. Final HEAD is unchanged. Final dirty inventory is those five modified files plus this receipt and the five pre-existing untracked prompt/receipt paths named above. No browser qualification, local-model Work run, phase runner, commit, version change, Gate award, or Phase 15 closeout occurred.

The blank-feedback defect passes these controlled source/mock checks. The historical pi-12/pi-13 denial cause remains a live evidence gap until a separately authorized run records a safe branch code. Attempt 23 remains NOT GREEN; Implementation, Verification, Phase 15, and product Gate are not awarded.

PHASE_VERDICT: PASS
