# Guided plan decomposition — source/mock receipt, 2026-12-04

## Source and scope

Preflight HEAD `50fa3672d88ca4fca941da32caf2a00c04e854cd`; root and Theia extension manifests `0.15.16`. `git status --short --untracked-files=all` was empty before editing. Phase 15 remains OPEN. The retained [attempt 28](2026-12-04-guided-implementation-live-attempt-28.md) benchmark, transcript, archive, journal, earlier receipts and owner data were not changed. No live model, Work run, browser/Electron qualification, phase runner or benchmark attempt ran.

The correction changed `packages/theia-extension/src/node/guided-plan.ts`, `packages/theia-extension/src/node/pi-work-execution.ts`, `packages/pi-runtime/worker.mjs`, `test/unit/guided-research.test.ts`, `test/unit/guided-implementation-runtime.test.ts`, `test/unit/mcp-work-worker.test.ts`, ADR 0064, GA1–GA8 and `docs/tasks/p15b/README.md`. This receipt is the tenth correction path. The `{ steps: string[] }` provider schema and its `e62a92b65ffa033fa220cdb3727d70846a78dc631be5ce614ccabed410399153` registration hash did not change; only instruction and description text changed.

## Observations

The exact one-step `game/game.js` submission retained in attempt 28 was replayed in a controlled mock Research context. The trusted `checkedGuidedPlan` boundary rejected it before plan submission could seal, with model-visible feedback: “Guided plan needs 2–12 distinct code-change steps; split the task into concrete changes, or report planning incomplete if it cannot be divided.” The mock then submitted two distinct change steps in the same Research context. One plan record sealed, with ordered `step-1`/`step-2` identity and authorized research observation linkage; no implementation record or source edit occurred during Research. An uncorrected one-step submission stopped visibly with no plan record, Implementation transition, changed file or fallback step. The integrated Work mock independently confirmed no Implementation phase, step progress or changed files for an uncorrected one-step plan.

The direct validator checks kept empty, malformed, over-12, over-500-byte, read-only and missing-evidence refusals; it now also rejects normalized duplicate strings. The 32-case Guided Implementation suite retained two-step order, step-only fresh contexts, approved tools, archive/recall, blocked/failure behavior and Dope-owned final Validation. Count and duplicate checks are structural only: they do not prove semantic task coverage or game behavior. Dope-owned Verification still checks the original accepted task.

## Focused checks

| Command | Result |
| --- | --- |
| `corepack yarn workspace @dope/theia-extension build` | PASS |
| `npm run check:pi-runtime` | PASS, Pi 1.4.0 and 121 integrity-locked packages |
| `node --test test/unit/guided-research.test.ts test/unit/mcp-work-worker.test.ts` | PASS, 30/30 |
| `node --test test/unit/guided-implementation-runtime.test.ts` | PASS, 32/32 |
| `node --test test/unit/mcp-work-worker.test.ts` | PASS, 3/3 after its fixture update |
| `git diff --check` | PASS |

The first combined three-file test command was interrupted after 60 passes, one failed new fixture assertion and two cancelled file suites; its compaction case hit a 40-second timeout under the combined load. The fixture incorrectly expected Research to end after five requests following a rejected plan. After correcting that expectation, the one-step case and compaction case each passed alone, and the complete Implementation suite passed 32/32. No focused failure remains unresolved.

Final pre-commit dirty inventory: the nine changed files listed above plus this new receipt; no other tracked or untracked path. Only these ten paths are staged for the narrow correction commit. Live model reliability, semantic coverage, Meteor Dodge behavior, native UI and Phase 15/Gate qualification remain open evidence gaps. Earlier NOT GREEN receipts retain their verdicts.

PHASE_VERDICT: PASS
