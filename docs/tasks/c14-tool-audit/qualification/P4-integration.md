# Correction 14 / P4 — Pi Find model-result integration

**Initial verdict: NOT GREEN for the required T2 exit. Final recovery verdict: PASS on the source and bundles recorded below (2026-11-29).** The initial failure evidence in this report remains intact. The recovery established a passing full focused suite and real worker → production host → adapter → runtime → reopened saved transcript parity, including denied paths.

## Exact source and prior boundary

- Pre-task and final HEAD: `07b41e68e568e206e511e1598720bff5a8968975`; clean entry tree, uncommitted implementation at exit. Root version stays `0.14.0`; no manifest, dependency, lockfile, Pi pin, catalog schema, grant, or product version change. Pi is `@earendil-works/pi-coding-agent` `1.4.0`, integrity check `node packages/pi-runtime/check.mjs` PASS. Catalog revision 6; Find schema SHA-256 `fd95c0d507c9b0e6db36704bbe038363f24d43d72d5c5f217dd5c44f94459632`, ls `ad4ee18683e9c3d6bfa7969709a0683bc9f896099ed6a74db0b6c49444718a0c`, inspect_repository `ff12d4ef01767f9598272ba84cb3e72ade52e661fd94546972908d75e9dc563f`.
- Read `docs/CURRENT-STATE.md`, this stack's README, P1/P2/P3 source reports, ADR 0060 including its local Pi transcript amendment, original `P4-find-closeout.md`, the P4-R1 final owner-reduced path gate, worker, host protocol, adapter, store and tests. P1/P2 scoped implementation PASS and the later owner-reduced path gate GREEN allow this source task to proceed; P3, original P4, and historical P4-R1 NOT GREEN reports remain unchanged. No Work run, GUI, owner project mutation, commit or P5 was performed.
- Pi 1.4.0's `tool_execution_end` event carries the finalized `result` and original `toolCallId`. The worker correlates that ID to the one Dope broker call and emits `modelText` from `result.content[0].text`. Dope does not reformat the JSON. Host validates the bounded event; the adapter emits `work-model-result`; runtime/store append it after the terminal broker receipt under the same `pi-N` ID. Transcript storage rejects orphan or duplicate Find model results. Existing local Pi storage ceilings still mark an incomplete transcript on overflow.

## Verification

- `corepack yarn workspace @dope/agent-core build`: PASS.
- `corepack yarn workspace @dope/theia-extension build`: PASS after fixing the new transcript-kind type narrowing in the Work presentation. The first build failed on that narrowing and is not hidden.
- `node packages/pi-runtime/check.mjs`: PASS, pinned Pi 1.4.0.
- `node test/unit/pi-find-runtime.test.mjs`: **5/5 PASS**. The in-process pinned worker and deterministic provider fixture compared the exact emitted model text with the next actual provider tool message for positive, empty, no-match, invalid-argument and denied cases. It saved broker JSON and Pi model bytes separately to an `AgentStore` transcript and reloaded the correlated records. The original positive test also attests Pi's maintained schema, description and formatter with one broker call.
- `node --test-name-pattern='Pi Find terminal broker JSON' test/unit/pi-work-execution.test.ts`: **1/1 PASS**. The adapter emitted one terminal JSON receipt followed by the same call's model-result observation. The first version of this assertion expected immediate adjacency and failed because the existing Pi lifecycle provider event sits between them; the corrected assertion checks order and identity.
- `node --test test/unit/agent-transcript-store.test.ts`: PASS. Find broker JSON and exact model text survived reopen; duplicate model-result append was rejected.
- Cross-package command: `node --test --test-concurrency=2 test/unit/pi-runtime.test.mjs test/unit/pi-find-runtime.test.mjs test/unit/pi-model-bridge.test.ts test/unit/pi-work-execution.test.ts test/unit/work-tool-selection.test.ts test/unit/work-find.test.ts test/unit/local-tool-sandbox.test.ts test/unit/repository-inspection.test.ts test/unit/agent-transcript-store.test.ts test/unit/agent-runtime-transcript.test.ts test/unit/work-no-effect-recovery.test.ts test/unit/work-benign-continuation.test.ts test/unit/direct-work-journal.test.ts test/unit/direct-work-runtime.test.ts test/unit/work-session-runtime.test.ts test/unit/work-session-finish-race.test.ts test/unit/candidate-validation.test.ts test/unit/work-integration.test.ts test/unit/phase-stack-composer.test.ts test/unit/phase-stack-ui.test.ts`: **16 file suites PASS, 4 FAIL**. Find, adapter, transcript restart, sandbox masks, Direct journal/recovery, project-switch/Phase Stack integration and Finish race files passed. `candidate-validation.test.ts` alone aborts Node 24.21.0 with `InternalCallbackScope::Close` assertion. `work-session-runtime.test.ts` alone fails `listen EPERM 127.0.0.1`. `pi-runtime.test.mjs` alone passes 59/60, with the worker initialization child exiting before diagnostics. `pi-model-bridge.test.ts` alone had loopback `listen EPERM` plus three stale test fixtures claiming catalog revision 5. Those fixtures now use the current catalog constant; the three affected bridge checks passed alone (`node --test-name-pattern='Pi bridge caps output|Pi Work binding' test/unit/pi-model-bridge.test.ts`, 3/3). The full suite was not repeated after this test-only fix.
- A separate real worker child/loopback provider fixture was attempted and removed because this sandbox rejects `listen EPERM 127.0.0.1`; it is not counted as passing evidence. The passing pinned-worker fixture runs in process and the host/adapter/store paths have separate focused checks. Full production-path saved transcript parity remains unverified here.
- `corepack yarn build:browser`: PASS on final product source. `git diff --check`: PASS.

## Source and bundle hashes (SHA-256)

| Item | Hash |
| --- | --- |
| Pi worker source | `8114faa975479ac59c533d3b33b6d98ab50034c7c85297b004f813df4e37341b` |
| Pi pinned dist index | `4569157e6038be9840fa514db4b00a27fd0be9e3622cc7b49a281de6c027d7ff` |
| Host compiled | `3dfb367fcaf409809abfc98d0a1e3356b430ef8b62e0010f99a67b50e9ea0a80` |
| Work adapter compiled | `c375e868f1302ed72d3c97eea978a06e49523f127599ab8146aee062daaec252` |
| Work runtime compiled | `b173a82c2c918089d1393e17ff1734ae321cb9827bbf0e1341ec89fd347025b9` |
| Transcript compiled | `77ebaf8e33a6cd687a44b31cf351a872dfc2c973bc771db8958a49d0b3b17f4a` |
| Store compiled | `6cb8aff15d2453393e8195160ba3ec4ecc94891b013ea3018072562c6064fb3a` |
| Browser backend | `d8dca5025b42b1e46a902cee416577b518e650e165263d1db049da3f46c678da` |
| Browser frontend | `4543cde957490e2725a38ccde07a6936b334a8f0df4058114c342ec223251109` |

## Open boundary

The required focused suite is not green, and this sandbox cannot run the separate loopback provider/host fixture. Repeat the four failed files in an environment with permitted loopback and working candidate sandbox process startup, then verify the final saved transcript bytes through the production host/runtime on the same built source. Preserve the original P4 Find report and P4-R1 verdicts. No authority, recovery, browser, Electron, version, Roadmap or Gate award follows from this report.

## Recovery on 2026-11-29 — final P4 PASS

### Source and diagnosis

- Entry HEAD was exactly `07b41e68e568e206e511e1598720bff5a8968975`. The dirty tree had exactly the 12 P4 files listed in the initial attempt and the misplaced untracked report copied verbatim into this file before this section was added. Product manifests remained `0.14.0`; Pi stayed pinned at `1.4.0`. The entry worker, pinned Pi dist, host, adapter, runtime, transcript, store and browser bundle hashes matched the initial report's table. No source drift was found.
- Read `AGENTS.md`, `docs/CURRENT-STATE.md`, this stack's README and P4/P5 prompts, P1–P3 reports, the initial P4 report and ADR 0060. The P1–P3 reports remain scoped historical PASS evidence; the original Find and P4-R1 failure reports and verdicts remain unchanged.
- The four previously failed files each passed unfiltered after rebuilding affected package output in an environment where loopback binding and sandbox children worked: `node --test test/unit/candidate-validation.test.ts` **3/3**, `node --test test/unit/work-session-runtime.test.ts` **1/1**, `node --test test/unit/pi-runtime.test.mjs` **60/60**, and `node --test test/unit/pi-model-bridge.test.ts` **18/18**. Their earlier Node assertion, `listen EPERM`, early worker exit and stale catalog-fixture failures remain recorded above. The three bridge fixtures already used catalog revision 6 at recovery entry. No product change was needed for those four files.
- The new production-path test first exposed a test expectation error: an existing directory with no glob match correctly reports `exists: true`. After correcting the assertion, the protected-path case found a product defect: the adapter interrupted Pi before a finalized Find result could be saved. A first repair returned a bounded denied result but classified the final Work outcome as `provider-error`; the first full 20-file focused run therefore finished **218/219, NOT GREEN**. The final repair defers the Work authority-denied observation until after Pi has received its denied tool result and emitted the model-facing text. The run still ends `authority-denied`, and no protected or outside operation reaches the broker.

### Final production-path evidence

- `test/unit/pi-find-runtime.test.mjs` now drives a deterministic loopback provider through the **real child worker** created by `PiRuntimeFactory`, `PiRuntimeHost`, `PiWorkExecutionAdapter`, `AgentExecutionRuntime`, `AgentRuntimeBackend`, and a reopened `AgentStore` transcript. This is distinct from the retained in-process formatter fixture.
- Eight fresh disposable Git projects cover positive results using `scripts/`, `./scripts/`, and the reviewed workspace-absolute `scripts/` directory; an empty directory; no glob match in a nonempty directory; invalid `path: null`; protected `.git/`; and an outside absolute path. Each case asserts one original Find request and one terminal broker receipt, then compares the saved `work-model-result` text under that same `pi-N` call ID byte-for-byte with the tool message in the provider's next request. The terminal receipt precedes that separate model-result record and retains `rawOutput` apart from model text. Completed cases retain parseable Find JSON; invalid and denied cases retain bounded feedback. Protected and outside calls have `brokerInvoked: false` and fail the Work run with `authority-denied`. No canonical project edit is part of the fixture.
- The final unfiltered cross-package command was `node --test --test-concurrency=2 test/unit/pi-runtime.test.mjs test/unit/pi-find-runtime.test.mjs test/unit/pi-model-bridge.test.ts test/unit/pi-work-execution.test.ts test/unit/work-tool-selection.test.ts test/unit/work-find.test.ts test/unit/local-tool-sandbox.test.ts test/unit/repository-inspection.test.ts test/unit/agent-transcript-store.test.ts test/unit/agent-runtime-transcript.test.ts test/unit/work-no-effect-recovery.test.ts test/unit/work-benign-continuation.test.ts test/unit/direct-work-journal.test.ts test/unit/direct-work-runtime.test.ts test/unit/work-session-runtime.test.ts test/unit/work-session-finish-race.test.ts test/unit/candidate-validation.test.ts test/unit/work-integration.test.ts test/unit/phase-stack-composer.test.ts test/unit/phase-stack-ui.test.ts`: **219/219 PASS, 0 fail, 0 skipped** on the final product source. The suite includes Finish/budgets, sandbox masks, transcript restart, Find, Direct journal/recovery, Isolated candidates and project-switch/Phase Stack. The earlier filtered diagnostic pass is not counted as this suite result.
- `corepack yarn workspace @dope/agent-core build`: PASS before compiled-output tests. `corepack yarn workspace @dope/theia-extension build`: PASS after the final adapter repair and before the final focused suite. `node packages/pi-runtime/check.mjs`: PASS, 121 integrity-locked packages. `corepack yarn build:browser`: PASS on final source, browser and backend both finished with zero errors. `git diff --check`: PASS.

### Final SHA-256 identities

| Item | SHA-256 |
| --- | --- |
| Pi worker source | `8114faa975479ac59c533d3b33b6d98ab50034c7c85297b004f813df4e37341b` |
| Pinned Pi dist index | `4569157e6038be9840fa514db4b00a27fd0be9e3622cc7b49a281de6c027d7ff` |
| Work adapter source | `04680e5964817d2ac19a0b5bd7f53d8bd1d72c3e15560698db25fe0832153c45` |
| Host compiled | `3dfb367fcaf409809abfc98d0a1e3356b430ef8b62e0010f99a67b50e9ea0a80` |
| Work adapter compiled | `d80db10c7c770654e2628d7209c3ee39192ff45c827ecd9266fb2e5b4eb5cd4d` |
| Work runtime compiled | `b173a82c2c918089d1393e17ff1734ae321cb9827bbf0e1341ec89fd347025b9` |
| Transcript compiled | `77ebaf8e33a6cd687a44b31cf351a872dfc2c973bc771db8958a49d0b3b17f4a` |
| Store compiled | `6cb8aff15d2453393e8195160ba3ec4ecc94891b013ea3018072562c6064fb3a` |
| Browser backend | `177a11591213db4a9322b49e7a32f57fe9b222cb315459d02260ee677c571bb5` |
| Browser frontend | `4543cde957490e2725a38ccde07a6936b334a8f0df4058114c342ec223251109` |

**Final P4 verdict: PASS for the correction's T2 source/build/test boundary.** This qualifies P4 entry for the owner's separate manual P5. It does not run P5, a live Work task, a native Electron journey, or award a product Roadmap/Gate/phase result.
