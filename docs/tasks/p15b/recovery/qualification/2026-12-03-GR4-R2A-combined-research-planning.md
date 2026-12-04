# GR4-R2A — combined Guided Research & Planning structural qualification

**Date:** 2026-12-03  
**Verdict:** PASS for the GR4-R2A source/mock structural boundary; GR4-R2B and live-model qualification remain pending.

## Source and scope

- Entry inspection: HEAD `e9a4a12b`, coherent manifests `0.15.16`. Owner edits were present in ADR 0063, the recovery README, the Work UI contract and Inspector CSS; the GR4-R2 prompt and GR4-R1 evidence directory were untracked. These paths were preserved during implementation.
- An external commit advanced HEAD during this task to `2e46b7d50ffa3f67c136289c1f2f55c80b6ec0d8`. This task did not create that commit. Final tests used that HEAD plus the uncommitted GR4-R2A working tree. SHA-256 of the tracked product-source diff against HEAD: `860dfc82ea69207b3c862360c149470739e115cf633b9c91a297d01d7057edbc`.
- Product version remains `0.15.16`. No live model, phase runner, Work execution, deployment, commit, version advance or Gate/Phase 15 award was performed here.

## Changed active behavior

- New Guided runs have Research & Planning, Implementation and Verification phase identities. The combined phase uses one Pi context and one Work/run owner; the separate Planning controller and transition are gone. Historical four-phase records still parse and display, but their old transition cannot resume execution.
- `plan_submit` is available with selected read-only tools from phase entry. Active `research_submit` schema, registration, hash, parser, dispatch, finding gate and submission-only retry have been removed. The temporary fixed deadline now covers the combined phase.
- Completed broker reads are durably archived and return source observation IDs to the model. Plan steps cite those records directly. Validation checks exact owner, run, context, retained source identity and excerpt, original requirement coverage, observed/proposed files, grant scope and current source. Dope derives step IDs, positions and checked applicable rule metadata. The sealed plan retains the full implementation structure and its original-task binding.
- A typed submission is accepted only through the correlated provider tool lifecycle. The plan seals once after safe provider settlement, authority/source rechecks and durable archive checks. A prose plan, failed/denied effect, invalid evidence, cancellation, failed settlement or archive failure cannot advance. The existing implementation reset, recall, journaling, review and final validation paths remain in use.
- The Inspector groups new records into three phases and keeps historical four-phase grouping. A naturally available final model decision can be archived as an unverified, optional `decision` record.

## Checks

| Check | Result |
| --- | --- |
| `corepack yarn workspace @dope/agent-core build` | PASS |
| `corepack yarn workspace @dope/theia-extension build` | PASS |
| `npm run check:pi-runtime` | PASS, bundled Pi 1.4.0 and 121 integrity-locked packages |
| `npm run test:pi-runtime` | 63/63 PASS |
| `node --test test/unit/guided-research.test.ts test/unit/phase-archive-store.test.ts test/unit/work-inspector.test.mjs test/unit/work-session-runtime.test.ts` | 25/25 PASS on final source; includes read-only mock provider, direct citations, failure boundaries, historical inspection and Standard behavior |
| `node --test test/unit/guided-implementation-runtime.test.ts` | 26/26 PASS on final source; includes reset, recall, continuation, validation, source drift and failure recovery |
| `node --test test/unit/pi-work-execution.test.ts test/unit/guided-research.test.ts` | 33/33 PASS during correction; Standard and Pi broker behavior |
| `git diff --check` | PASS |
| Active product source search for `research_submit` | No matches |

## Remaining limits

GR4-R2B must provide compact prompt assembly, the complete accepted requirements in fresh Implementation contexts, and the optional Prepare Work phase time limit defaulting to **No limit**. The current fixed deadline is temporary; source/mock tests do not establish real-model timing or Meteor Dodge success. Historical GR4 and GR4-R1 live attempts remain NOT GREEN. Structural coverage and source linkage do not prove the submitted plan's semantic quality.
