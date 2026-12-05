# Guided Research repetition guard — source/mock qualification (2026-12-05)

**Scoped source/mock PASS; live Guided qualification remains NOT GREEN.** This change addresses the repetitive `/n` generation observed in [attempt 30](2026-12-05-guided-implementation-live-attempt-30.md). It was not tested by starting another real-model Work run.

## Change and safety boundary

- The existing long-generation guard remains 75 seconds **and** 6,000 streamed bytes without a tool call. A separate Research-only detector examines at most the last 2,048 streamed characters and recognizes an exact contiguous pattern of 1–512 characters repeated for at least four copies and 1,024 total characters. It includes both reasoning and ordinary text deltas, across provider chunks. It resets each turn and is disabled after a tool-call start or accepted plan.
- The new `repetition` observation reports only duration, total streamed bytes, pattern length, repeated span and bounded attempt number; it does not copy the repeated text into the diagnostic. The worker aborts one affected generation, permits the existing single fresh-context recovery, and fails Research explicitly if the second generation repeats. The broker and host validate the new event and failure origin. Research remains read-only; no plan is sealed from a partial response.
- Exact periodic matching is intentionally conservative. Semantically similar paraphrases, patterns longer than 512 characters, and non-contiguous repeats are outside this guard. The one fresh-context retry is bounded and retains the prior guard's effect-free recovery checks.

## Checks and identity

- Dope source HEAD was `f818ce01382912b2353189d0dde3dba6aa1fc93d` at version `0.15.16`; source changes remain uncommitted. Existing owner edits to `AGENTS.md`, `BOOT.md`, GA contract and p15b README, plus earlier untracked receipts, were preserved.
- `npm run build:extension` passed; browser workspace build passed with zero errors. `node --check packages/pi-runtime/worker.mjs` and `git diff --check` passed.
- `node --test test/unit/guided-research.test.ts test/unit/pi-runtime.test.mjs test/unit/pi-work-execution.test.ts`: **123 passed, 0 failed**. New cases cover repeated character, `/n` literal, phrase, subthreshold output, ordinary varying prose, split provider chunks, one recovery with no repeated text carried forward, and a second repetition ending without a plan or file change. Existing overgeneration recovery and failure cases still pass with non-repetitive long output.
- A read-only replay of attempt 30's captured seventh-request reasoning found the first positive match after 2,801 captured characters: a two-character pattern over a 1,024-character repeated suffix. This is a detector check against saved output, not a new model run or proof of live recovery.
- The backend was rebuilt and restarted after the checks. It returned HTTP 200 on `127.0.0.1:3000` as PID `796217`. Compiled browser backend SHA-256 `2f900b1e4f285a55a5f105d34cb8ad2cc7d33b51c2af0049f1931b94a591003a`; compiled Guided adapter `9108a0960925b914e732bf3067256dea066cc0e3ff808227e35f368248181b33`; Pi worker `b447a98cfdffb0b0411c634bab70adae4ee49d050c9da9355d2a67f8cc4f28c0`.

## Limit

These checks establish the source and mocked-provider behavior only. No real-model false-positive rate, fresh-context recovery outcome, Implementation, or final Verification was observed after this change. Attempt 30's NOT GREEN verdict and all earlier historical receipts remain unchanged. No benchmark retry, commit, version advance, phase runner, or Phase 15 closeout occurred.
