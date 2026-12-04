# GR4-R2B — compact Guided handoff

**Date:** 2026-12-03 (America/Chicago)  
**Verdict:** NOT GREEN for the full GR4-R2B exit because the connected Prepare Work and Inspector smoke could not complete. The source/mock correction passed its recorded checks. A separate live retry has not run.

## Source and entry

- HEAD `2e46b7d50ffa3f67c136289c1f2f55c80b6ec0d8`; product version `0.15.16`. The GR4-R2A receipt is a scoped source/mock PASS on this HEAD plus its uncommitted changes. Its historical live evidence remains unchanged.
- The tree remains dirty. Existing GR4-R2A edits and its untracked receipt were preserved. GR4-R2B edits are also uncommitted. SHA-256 of the combined tracked product and focused-test diff against HEAD at handoff: `fa24089a2da177259a341da44e329167f3abd8701070b2f3ede83574329ee5f4`. This hash includes uncommitted GR4-R2A work; it is not a commit identity.
- The retained attempt 13 **captured provider request** is `2026-12-03-GR4-R1-evidence/attempt-13-first-context.json`: 13,107 request bytes, including 6,538 project-instruction bytes, 2,398 original-task bytes, and a fixed 270-second deadline in the associated first user message. The duplicate Phase 01 heading appears in that captured request. These are retained outgoing-request observations, not reconstructed prompt text. Attempt 13 did not produce an accepted plan or source changes.

## Current behavior

- The initial Research & Planning request uses the sealed objective, starting paths and a deterministic requirement reference index. It omits full AGENTS.md, complete accepted task, repeated hashes and recovery prose. Read-only `plan_submit` remains available in the one combined context. Invalid, prose-only, late or unarchived plans cannot advance.
- Fresh Implementation contexts receive the exact accepted task, checked applicable project instructions and active Work Step once. The active card and Research timing are request-local; subsequent calls do not accumulate copies. Existing step isolation, archive recall and final validation paths remain.
- Guided Prepare Work defaults to No limit, or accepts a positive whole-minute limit. The choice is sealed in the task/run/session, shown in Work Details and Inspector, and checked again in the trusted runtime. Phase timing starts at execution entry on a monotonic clock. Each provider request receives updated elapsed/remaining time. Selected deadlines close execution authority, cancel a stalled provider and persist an explicit failure with actual elapsed time. Standard Agent has no new control.
- The retained Phase 01 task contains 33 nonempty instruction lines; structural requirement coverage now supports that count without dropping IDs.

## Checks on the handoff source

| Check | Result |
| --- | --- |
| `corepack yarn workspace @dope/agent-core build` and `corepack yarn workspace @dope/theia-extension build` | PASS |
| `node --test test/unit/guided-research.test.ts test/unit/guided-implementation-runtime.test.ts test/unit/phase-archive-store.test.ts test/unit/work-inspector.test.mjs test/unit/work-session-runtime.test.ts` | 56/56 PASS before the final 33-line coverage assertion; the assertion changes no product source |
| `node --test test/unit/guided-research.test.ts` | 15/15 PASS on final product/test source |
| `npm run check:pi-runtime` | PASS, Pi 1.4.0 and 121 integrity-locked packages |
| `npm run test:pi-runtime` | 63/63 PASS |
| `npm run build:browser` | PASS, browser and node bundles zero errors |
| `git diff --check` | PASS |

The first **captured mock-provider** Research request was 2,348 JSON bytes for the small README fixture. It included the task objective, `README.md`, `instruction-1` and one timing block; it omitted full AGENTS.md and accepted-task text. This fixture size is not a byte-for-byte comparison with the retained 13,107-byte Meteor Dodge request, which used different task and tool data.

Controlled-clock evidence: No limit crossed 360,001 ms with no phase timer and still sealed a valid plan. Distinct selected 5- and 6-minute tests stopped an unsettled provider at 300,000 and 360,000 ms respectively; neither archived a plan, both cleared timers, and each persisted its actual elapsed value. Captured consecutive provider requests carried one changing timing block apiece. Invalid durations were rejected at the task boundary.

## Remaining boundary and live handoff

The connected in-app browser at `127.0.0.1:3000` returned `ERR_CONNECTION_REFUSED` during the smoke attempt, so Prepare Work and Inspector were **not visually qualified** on this source. The focused Inspector rendering test passed, but it is not a substitute for the connected UI check. Restore the local Dope browser backend, then check Guided No limit/5/6 selection, sealed Work Details and Inspector timing without starting inference. After that, run the separate independent live retry on the exact reviewed source and preserve its provider requests, plan/archive receipts, source identity and actual outcome. Source/mock checks do not prove real-model planning, Meteor Dodge completion, P9 requalification, product Gate status or Phase 15 closure.

No live model run, phase runner, commit, deployment or version change was performed here.
