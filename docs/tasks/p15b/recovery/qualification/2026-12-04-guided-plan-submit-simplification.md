# Guided plan_submit simplification — source/mock qualification, 2026-12-04

## Source and scope

Starting HEAD `867eda2f1483a5fc687a7f11c4e43e0c770766bb` was clean. This uncommitted correction keeps product version `0.15.16`. No live local-model attempt, phase runner, commit, Gate award or phase closeout was performed. The GR4-R3 attempt 4 handoff and earlier qualification records remain unchanged.

## Result

The model-facing `plan_submit` takes only an ordered `steps` array of strings. The captured mock-provider tool definition has a top-level object with `additionalProperties: false`, one required `steps` property, and string array items; its description says to submit an ordered list of implementation steps. There are no model-facing requirement IDs, evidence IDs, file classifications or separate context/completion fields.

Dope validates 1–12 nonempty strings, each at most 500 UTF-8 bytes, and a 7,600-byte submission ceiling. It preserves each exact string, assigns `step-1` onward and one-based positions, stores a task hash and checked rule digests, and links actual retained broker research observations at plan level. The complete original task stays in the accepted Work task owner and is delivered during Implementation. The provider must settle and source, evidence, authority, deadline and archive checks must pass before one durable plan seal. Implementation still uses the sealed step order, checked rules, broker permissions, isolated contexts and final Dope-owned validation. Old plan submissions remain historical archive records; their executable format is no longer accepted.

## Checks

- `corepack yarn workspace @dope/agent-core build`: pass.
- `corepack yarn workspace @dope/theia-extension build`: pass.
- `npm run check:pi-runtime`: pass.
- `npm run test:pi-runtime`: 63/63 pass.
- Focused Guided Research, Implementation and Inspector suite: 52/52 pass. This includes captured mock-provider schema, malformed/oversized rejection, missing or foreign evidence rejection, source drift and authority conflict after submission, cancellation, failed settlement/archive, step order, context isolation and final validation.
- Focused worker registration test: 3/3 pass, including rejection of the retired `research_submit` registration.
- Four final targeted Research tests after the long-task hash and validator cleanup: 4/4 pass. The extension build passed again after that cleanup.
- `git diff --check`: pass. Manifests remain `0.15.16`.

An extra broad Agent Execution runtime sweep was interrupted after about three minutes because it was outside this focused gate. It had 70 passes, no completed test failures and one interrupted file; it is not recorded as a passing suite. No connected browser, native Electron or real local-model qualification is claimed. Structural plan acceptance does not prove semantic task completeness; Verification remains responsible for assessing actual requirements.

PHASE_VERDICT: PASS
