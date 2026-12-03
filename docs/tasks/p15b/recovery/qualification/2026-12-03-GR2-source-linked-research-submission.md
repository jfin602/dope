# GR2 — source-linked Research submission

**Verdict: PASS, scoped source and mock-provider evidence.** GR1's scoped PASS is in the preceding receipt and its source is the current pre-edit HEAD `598ce85ab2b877fddf26019bc3f142c5ecc5bf12` (`r1`). Preflight `git status --short` was empty. Root and package versions remain `0.15.16`. This is an uncommitted GR2 working tree; no phase runner, live model, GR3/GR4, version advance, Phase 15 closeout or product Gate award occurred.

## Source basis and change

Read BOOT.md, AGENTS.md, ADR 0064, GA2/GA3 and archive/source rules, p15b P3/P4 receipts, the six-attempt handoff, GR1 prompt and receipt, and the active worker, host, Work, plan, archive parser/store and focused fixtures. All six live attempts retain their NOT GREEN status and saved records. The current archive format remains version 1: it already has distinct `provenance`, `path`, `sourceHash`, `effectId`, `contextId`, `runId` and omission fields, so no historical parser or store conversion was introduced.

The active Pi tool schema now accepts 1–16 findings with only `observationId` and `summary`; the worker and agent-core pin the same new schema hash `bf484cd820c3e9977d588d80958a5237e9bf3e292de8f38355b30765bfb04099`. The old quote-bearing form fails schema validation. The model-visible Research instruction and empty-answer continuation no longer ask for copied quotes.

At the Work boundary, each ID must resolve to an unomitted, successful, durably archived broker read in this run, task and Pi context, with the verified path, source hash and retained nonempty read text. Listing, failed, invented, foreign, duplicate and omitted observations cannot become findings. Summaries are nonempty, single-line and at most 1,000 UTF-8 bytes. Rejections return bounded reasons (`unavailable`, `duplicate`, `noncitable`, malformed/retired schema) without source bytes; the model may correct a failed call in the same Research context. Final settlement still requires the unchanged source fingerprint and a successful essential finding archive append. A finding is explicitly labeled **Model interpretation** and references its separate **Broker source evidence** record, path and source hash; source bytes remain only in the original bounded read record. `sourceHash` is never treated as the read's `contentHash`. Planning continues to resolve `evidenceRefs` through finding → broker observation, now requiring matching run and context as well as path and hash.

## Verification on the changed source

- `npm run build --workspace=@dope/agent-core` — PASS.
- `npm run build --workspace=@dope/theia-extension` — PASS.
- `node test/unit/guided-research.test.ts` — 5/5 PASS after final source edit. Its mock-provider → Pi worker → host → Work broker → durable archive path shows the model-visible read ID, simple submission, separate broker/model provenance, same-context Research → Planning and checked plan references. Internal fixtures check a rejected directory-listing ID, duplicate retry, omitted record, invented and foreign IDs, failed read, empty/oversized summary, retired quote shape, mutation denial, source drift, cancellation, archive failure, no finding on rejected/failed paths, and unchanged canonical/candidate bytes.
- `node test/unit/pi-work-execution.test.ts` — 28/28 PASS; `node test/unit/pi-runtime.test.mjs` — 63/63 PASS.
- `node --test --test-concurrency=1 test/unit/phase-archive-store.test.ts test/unit/mcp-work-worker.test.ts test/unit/change-lock-authority.test.ts test/unit/mcp-work-observation-authority.test.ts` — 20/20 PASS.
- `git diff --check` — PASS.

Final source SHA-256: `work-tool-selection.ts` `a3b4d91602beb6edd0895e4f3dcf95474a81317a066bc4864b6ca61292d1fbca`; `worker.mjs` `9f818a38d68706b884b37dc8dec3a38d4094a64bd6b4e519f68e3bcebb90ac44`; `guided-plan.ts` `e30de46a89998a44f8cf9057c291f1feffa2503af2bca7160e556a4c3fea4382`; `pi-work-execution.ts` `6b2d9e078b0c88c135a9c3995030341c463a86668b7dce498adefbed750b3a0f`.

## Limits

Source linkage proves authorized provenance and byte retention, not the semantic truth of the model's relevance summary. An unrelated interpretation can still cite a real read; this contract labels that distinction and does not assert semantic verification. This receipt is source/mock qualification only. The active Codex task exposed no in-turn model switch, so its model setting could not be independently changed to or verified as GPT-6 Sol High. The six real local-model attempts remain NOT GREEN, and the five-minute handoff and live benchmark are reserved for GR3/GR4.
