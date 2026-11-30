# Phase 15 — coherent 0.15.0 baseline

**Date:** 2026-11-30 (America/Chicago). **Status:** **BASELINE ESTABLISHED; PHASE 15 SCOPE AND IMPLEMENTATION NOT YET AUTHORED OR QUALIFIED.**
**Owner request:** Close out Phase 14 and set a fresh Phase 15 baseline.
**Phase 14 owner closeout:** [accepted Work and tool correction scope](../p14/phase-14-owner-closeout-2026-11-30.md), commit `922e50ef16d36fcc2ae659c9ed12f4b6938e912f`.
**Version-only baseline commit:** `6b0e1b5cf8cfe30e0991972256db9a66c076e924`, parent `922e50ef16d36fcc2ae659c9ed12f4b6938e912f`, tree `a1eabdbe567e45ccc4ecf0215dbe30bc23a55f7c`.
**Last correction-qualified product source:** `d41f87a602a2c483c10b91eb30fac565bc016317` at `0.14.13`, under [C14 P10 recovery's narrow GREEN verdict](../../tasks/c14-tool-repair/qualification/P10-recovery-automatic-work-2026-11-30.md).

The version-only commit changes exactly 14 root, app and workspace `package.json` version fields and 20 internal `@dope/*` pins from `0.14.13` to `0.15.0`. It also changes the two root-version values in `packages/pi-runtime/package-lock.json` to `0.15.0`. Its 15 paths contain no application or test source, dependency selection, Pi SDK pin, build output, or documentation changes. The Pi coding agent remains pinned to `1.4.0` in its manifest and lockfile; `yarn.lock` is unchanged. A manifest and lockfile consistency check passed, as did `git diff --check`.

No build, browser run, or test suite was rerun for the version-only commit. The `0.14.13` browser and focused-test results remain exact-source evidence for that earlier product source, not a fresh `0.15.0` qualification. [Original P10 NOT GREEN](../../tasks/c14-tool-repair/qualification/P10-final-closeout.md) and the other historical NOT GREEN results remain intact. The Phase 14 owner decision is for progression on accepted scope; it does not award a product Roadmap Gate or establish broad technical Phase 14 GREEN.

Phase 15 scope, Roadmap coverage, implementation stack, model and qualification gates require separate owner planning and source review. The deferred Living Software Knowledge Model scope is still unassigned; this baseline does not silently assign it to Phase 15. No phase runner, Work run, release, push or automatic implementation follows from this marker.
