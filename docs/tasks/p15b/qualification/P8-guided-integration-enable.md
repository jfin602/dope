# P8 — Guided integration and normal selection

**Source basis:** clean HEAD `50aa313fac0ae38fb2798fbdb7ea2f1e02f15ffd` at coherent `0.15.14`. P1-R1, P2 owner-adjudicated foundation, P3-R1, P4-R1, P5-R2, P6 and P7 scoped PASS receipts are present at their committed checkpoints. Their earlier failed and partial attempts, c15-step-injection and Agent Change Locks reports remain untouched. The final tracked binary diff SHA-256 is `c941764d81783b34d5b9fd7aafd62874a6ebe3cfd667bd167d279b0dc210a1a4`; this report is the sole untracked file. This receipt describes the uncommitted `0.15.15` working tree; the runner owns the checkpoint.

## Change

The existing Prepare Work controller now offers Guided for an eligible local Pi target. The ordinary backend `createTask` and `startWorkSession` paths accept its sealed strategy. The runtime routes only persistent local Pi Guided Work through the already checked Research → Planning → Implementation → Verification owner; direct adapter entry, hosted execution, sequence and candidate-resume routes still reject an unsealed Guided request. The qualification-only start method was removed. The same Work session, run, grant, model selection and workspace persist across internal phases; reviewed continuation uses a fresh segment and grant. Existing Direct/Isolated, Finish, candidate review, History, broker, locks and archive owners remain in place. The UI and Inspector no longer label Guided unavailable.

The permanent Guided implementation, Inspector and runtime-wiring suites are registered in the existing `test:product` script. The provider fixture now expects the actual bounded recall tool and exercises a requested recall, durable archive reopening and Inspector projection. The provider-backed normal-Start continuation fixture checks read-only Research/Planning tool exposure, typed plan, isolated step reset, recall from the original run after failure, reviewed continuation, final passing validation and four-phase Inspector projection. It uses a disposable Git project and local mock provider.

Old strategy strings remain only in negative parser tests and the history reader's explicit old-record detection; there is no executable A/B/C branch, manual reviewed-step input or legacy alias. Standard stays the no-card path. Unsupported old executable state is rejected. The Direct Work regressions exercise its existing journal/review owner; the integrated Guided continuation fixture exercises Isolated candidate review. No new Direct or Isolated review owner was added.

## GA1–GA8 source/mock matrix

| Gate | Evidence on this source | Result |
| --- | --- | --- |
| GA1 Consolidation | Standard default/no-card fixture, local Guided UI selection, backend and runtime sealed strategy checks; old executable strategy parsers reject old identities, while historical listing remains metadata only | PASS |
| GA2 Research | Provider-backed broker read and settled findings precede plan; Research/Planning provider payload offers only `read`, `research_submit`, `plan_submit`; guided-research denial and cancellation cases | PASS |
| GA3 Planning | Same Pi context through Research/Planning, correlated typed submission, evidence/rule/requirement checks and durable single plan; forged/stale/invalid cases in prior P4 and current Guided suites | PASS |
| GA4 Execution | Normal `startWorkSession` fixture captures fresh implementation contexts and one active card; blocked, empty, queued, duplicate, cancellation, reset and source-drift cases | PASS |
| GA5 Archive | Four phase records including verification; fresh `AgentStore` reopens durable records; archive-failure, missing/torn, retention and owner checks | PASS |
| GA6 Recall | Actual provider request receives bounded recalled excerpt after `archive_recall`; continuation reads original-run records, with stale/foreign/limit checks in archive and Guided suites | PASS |
| GA7 Inspector | Read-only projection of sealed plan, phase groups and recall from reopened fixture records; widget focus, late response, redaction and Standard telemetry checks | PASS |
| GA8 Verification | Dope-owned approved validation passes after reviewed Guided continuation; failed/no-target validation, candidate integrity, Direct/Isolated review and no automatic uncertain-effect replay checked by focused suites | PASS |

## Verification and limits

- `npm run build --workspace=@dope/theia-extension`: PASS on changed runtime/UI source.
- Initial bounded ten-suite run had one stale provider-fixture assertion: implementation offered `archive_recall` while the fixture expected only `read` and `write`. All other cases in that run passed. The fixture was corrected and its provider-backed case passed on rerun.
- `node --test --test-name-pattern='Guided Work recall-continuation' test/unit/guided-implementation-runtime.test.ts`: PASS after the final integrated fixture assertions.
- `node --test --test-reporter=dot test/unit/pi-work-execution.test.ts test/unit/work-inspector.test.mjs test/unit/agent-run-ui.test.ts test/unit/work-session-runtime.test.ts`: PASS on final changed runtime/UI source.
- `node --test --test-concurrency=1 --test-reporter=dot test/unit/guided-implementation-runtime.test.ts test/unit/phase-archive-store.test.ts test/unit/direct-work-runtime.test.ts test/unit/change-lock-authority.test.ts test/unit/change-lock-native-functionality.test.ts test/unit/candidate-validation.test.ts test/unit/mcp-work-worker.test.ts test/unit/work-session-finish-race.test.ts`: PASS, exit 0, including all Guided scenarios after the final payload and Inspector assertions.
- `npm run codex:phase:validate -- p15b`: PASS. `git diff --check`: PASS.
- Version inventory: 14/14 root/app/package manifests and 20/20 pinned internal references at `0.15.15`; Pi lock package and root metadata at `0.15.15`; no root `package-lock.json`.

P9 retains the connected UI smoke and exact-source readiness check. No native Electron, live model comparison, benchmark, Phase 15 closeout or product Gate result is claimed here.

**Verdict: PASS** for GA1–GA8 source/mock integration and normal eligible local Pi Guided selection.
