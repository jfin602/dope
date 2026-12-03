# P9 — Quick Guided Agent closeout

**Date:** 2026-12-03. **Verdict:** PASS for scoped correction readiness for developer experiments. This does not qualify local-model performance, Phase 15, or a product Roadmap Gate.

## Source and prerequisites

- Entry was clean `a5f73959c9baffc9392e0a8773704742dd7dc3b2` on `main`, coherent `0.15.15`. P1–P8 are eight successive Git checkpoints from `4bfa64c3` (`0.15.8`) through `a5f73959` (`0.15.15`). Their committed qualification receipts record final scoped PASS: P1-R1, P2 owner-adjudicated foundation, P3-R1, P4-R1, P5-R2, P6, P7 and P8. Original PARTIAL/NOT GREEN attempts remain in those receipts; c15-step-injection and Agent Change Locks reports were not changed.
- The P8 receipt's GA1–GA8 source/mock matrix applies to this exact implementation source. P8 changed the normal Guided selection and runtime/UI wiring; no product logic changed after that checkpoint. P9 inspected the relevant strategy, Work owner, Inspector and archive paths and reused P8's focused authority, lifecycle and validation evidence. No material new authority or integration failure was found in this scoped review.
- Entry inventory: 14/14 root/app/package manifests, 20/20 pinned internal `@dope/*` references and both Pi runtime lock root version fields at `0.15.15`; no root `package-lock.json`.

## Connected browser observations

- `corepack yarn workspace @dope/browser build` completed browser and node bundles with zero errors before the version-only update. One backend listened on `127.0.0.1:3000`. In the connected Codex in-app browser, a disposable Git workspace `/tmp/dope-p15b-p9-Vz8aJL` (baseline `9f0be83f1b01bbe344a211448e8796159450c634`) showed Work Inspector in the bottom dock on load. Closing its tab and using View → Work Inspector reopened it in that dock.
- Normal New Work → Prepare Work showed **Standard Agent — Default** selected and **Guided Agent** available. Selecting Guided changed the Inspector's preparation state to “ready for Research and Planning.” This browser's Coding Agent was `capability-unknown`, leaving Start Work disabled; no live model was loaded or run for P9.
- To show durable state without inference or project edits, one existing P8 mock-provider `recall-continuation` fixture was rerun solely to retain its disposable Git project `/tmp/dope-guided-runtime-2qEy3m` (baseline `c85d2260255102a17cbe19a44aeeb169ecc33ae4`). The focused fixture passed 1/1. Its selected Work title was labeled **P9 mock-provider fixture · Inspect README.md** in the browser. This is synthetic provider evidence, not live local-model evidence.
- In that connected workspace, one selected Work conversation displayed two saved run segments, failed `5eb436af-7b08-471c-903d-074804456ac3` and blocked `a90a9825-d460-43a0-a6b1-3179e117868f`; the latter held a zero-change Isolated candidate for review with Dope validation passed. The Inspector bound the selected run ID and displayed Guided verification/context 4, both reported steps, the checked card, sealed plan, all four phase archive groups, and provider request composition. Expanding Implementation showed the `archive_recall` receipt from the first run's Research finding with `model-visible` provenance and `current` source freshness. It separately labeled exact request bytes, unavailable provider token counts, and 786 recall bytes in the selected request. The fixture title and this report retain its mock source label.

## Result and limits

- Scoped GA1–GA8 closeout: PASS, combining the P8 source/mock matrix with the required connected Prepare Work, default dock/reopen and retained-fixture Inspector observations. The Work transcript still says “Sequential steps” for Guided step progress; this is stale presentation copy, with no observed effect on strategy selection, run identity, authority or archive display.
- Native Electron behavior, live local-model Guided execution, comparative Standard/Guided performance, and owner benchmark acceptance remain unobserved. The connected browser did not Start Work because the configured local Coding Agent was not ready. These are outside P9's required live-inference boundary; they are not inferred from fixture data.
- On scoped PASS, P9 advanced only the 14 manifests, 20 pinned internal references and two Pi lock root fields to coherent `0.15.16`. No root lockfile, unrelated dependency, product logic, checkpoint commit, Phase 15 closeout or Phase 16 change was made. All changes remain for owner review.

## Commands and final checks

- `corepack yarn workspace @dope/browser build`: PASS, zero errors (before the version-only update).
- `node --test --test-name-pattern='Guided Work recall-continuation' test/unit/p9-retained-guided-fixture.test.ts`: PASS 1/1; temporary test copy removed, original test unchanged. Used only to retain the P8 mock fixture for connected display.
- Version inventory: 14/14 manifests, 20/20 pinned internal references and both Pi lock root fields are `0.15.16`; no root `package-lock.json`.
- `npm run codex:phase:validate -- p15b`: PASS.
- `git diff --check`: PASS.

PHASE_VERDICT: PASS
