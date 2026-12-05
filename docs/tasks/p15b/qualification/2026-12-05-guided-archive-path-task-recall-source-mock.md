# Guided archive path discovery and accepted-task recall: source/mock receipt (2026-12-05)

## Source and scope

- Entry HEAD: `d5fdc81f178026f6d9b6f6538d3b17319f436898`; product version remains `0.15.16`.
- Preserved the untracked attempt-29 prompt and live receipt. No Dope Work run, local-model benchmark, phase runner, commit, deployment, version change, or Gate/Phase advancement occurred.
- This receipt covers the edited source and controlled mock-provider payloads. Attempt 29 and earlier historical verdicts are unchanged.

## Changes

- `packages/pi-runtime/worker.mjs` adds concise Implementation archive guidance, a path-only historical pointer list, empty-list discovery guidance, checked index wire validation, and a typed `{ "request": "accepted-task" }` form of `archive_recall`. The list is stable within a step and reset with a fresh step context.
- `packages/theia-extension/src/node/pi-work-execution.ts` derives the path list from authorized Work-session segments and successful broker archive records. It filters unverified, protected, omitted, failed, duplicate, and pathless records; orders paths named in the active step first; caps the rendered list and wire at 2,048 bytes, 30 paths, and reports omissions. Successful Implementation read/write/edit records retain broker-verified relative paths. Reads also retain the broker source hash; write/edit freshness remains unknown until rechecked.
- The same adapter reads the exact accepted objective and instructions from the backend-bound task only after the typed request, checks run/task/grant/strategy/status and current Work authority, and returns the complete task ID/hash/content. A separate 36,000-byte response, 40,000-byte cumulative, and selected-context bound fails before partial delivery. The archive keeps only hash and byte-count receipt metadata, while Work observation records delivered bytes.
- `packages/theia-extension/src/node/pi-runtime-host.ts` carries the checked index into the worker. `packages/agent-core/src/work-tool-selection.ts` pins the new schema hash. ADR 0064 and GA wording describe the forward on-demand exception. Only the focused Guided runtime fixture changed.

## Controlled provider evidence

- In the first Implementation provider request, the system message has the archive guidance and `Research & Planning: README.md`; the user message has checked `AGENTS.md` content and only step 1 once. It contains no original-task sentinel, future step, archive body, or prior tool transcript. The first tool set remains the selected Work tools.
- The second fresh step request contains `Research & Planning: README.md` and the prior successful `Implementation step-1: ARTIFACT.md`, with step 2 and checked rules once. A duplicate README path appears once. Protected `.env`, omitted, failed, foreign-run, and pathless fixture records do not appear. An empty index says `None retained; use approved source-discovery tools`, after which the fixture makes a brokered current-source `read` call.
- Ordinary path recall returns source-labeled archive evidence. A deliberately mismatched source hash yields `freshness: stale` with no archived excerpt. The model is directed to reread current source.
- Typed accepted-task recall delivers the exact objective and instructions, including an instruction body over 8 KiB, with matching SHA-256 task hash and `complete: true` in the next provider request only. The original task is absent before recall and again in the fresh next-step request. Its archive receipt has hash and delivered bytes, not the task body. Forged mixed fields, wrong owner, an undersized context budget, and cancellation produce no complete-task receipt or partial task exposure. A foreign Work-session index is rejected before the first Implementation provider request. No selected tool or grant is expanded.
- Existing final Verification fixtures retain their prior expected outcomes.

## Checks

- `corepack yarn workspace @dope/agent-core build && corepack yarn workspace @dope/theia-extension build` — passed.
- `node --test test/unit/guided-implementation-runtime.test.ts test/unit/guided-research.test.ts test/unit/phase-archive-store.test.ts test/unit/pi-work-execution.test.ts test/unit/pi-runtime.test.mjs` — 167 passed, 0 failed.
- `node --test --test-name-pattern='Guided Work (filtered-index|duplicate-path|task-recall-long|empty-index|recall-continuation|no-edit)' test/unit/guided-implementation-runtime.test.ts` — 6 passed, 0 failed after the last source build.
- `node --test --test-name-pattern='Guided Work (recall-stale|filtered-index|task-recall-long)' test/unit/guided-implementation-runtime.test.ts` — final run: 3 passed, 0 failed.
- `npm run typecheck` — passed.
- `npm run check:pi-runtime` — passed; Pi 1.4.0, 121 integrity-locked packages.
- `git diff --check` — passed.

The first stale-source targeted run had 2 passes and 1 test-assertion failure: it matched escaped JSON in the outer request instead of parsing the tool payload. The assertion was corrected; the final targeted run above passed without a product-source change.

## Limits

This source/mock pass does not establish natural live-model recall, complete Prompt 01 Implementation, final real-model Verification, native Electron behavior, a product Gate, or Phase 15 completion. A task that cannot fit the conservative selected-context bound fails explicitly and requires a larger supported context; it is never truncated. Live qualification remains a separate owner task.

PHASE_VERDICT: PASS
