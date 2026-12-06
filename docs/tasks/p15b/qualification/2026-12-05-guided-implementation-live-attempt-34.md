# Guided Implementation and Verification live attempt 34 — NOT GREEN

Date: 2026-12-05 CST (run timestamps 2026-12-06 UTC). This is one owner-authorized live Work run under the forward checklist, including its bounded Research evidence sidecar. It is a failed qualification, not a product, Phase 15, or Roadmap Gate result.

## Basis and setup

- Owner authorization: “Yes, start one run” for the updated forward checklist. Exactly one `Start Work` was used; no retry or manual Work steering followed.
- Dope source HEAD: `6e34b15f4e7fb028c8297227a9b972749d8a6317`, product `0.15.16`. The four forward documentation files (`AGENTS.md`, `BOOT.md`, `docs/workflow.md`, and the checklist) were modified before this run to accept the selected Research sidecar. The earlier blocked preflight receipt remains untracked. A separate one-line `dope.css` change appeared in the Dope worktree during the run; it was not part of the served build or this qualification. None of these files were reset or committed.
- Served build: `apps/browser/lib/backend/main.js` SHA-256 `5ffaf18c828f80e1b5d6a19f90b3d99ec5f18cb4eb77b0ca7d5ab043cef79dab`; `apps/browser/lib/frontend/bundle.js` SHA-256 `103ebb3e32d67ac406923ebbf8aba6d715b853d5b2918848033d40e272be668a`. Backend PID `1022023`, started 2026-12-05 22:02:14 CST; local HTTP root returned 200 after cancellation.
- Fresh benchmark clone: `/home/jfin/dev/llm-zone/littlejs-dope-guided-live-01-implementation-attempt-34`, clean starting HEAD `0229ad9f32d3b91949924eedf95aaa94475c4c7e`. Prompt 01 file SHA-256 `7a51161dbe90e0a9b69faf55cc26dff64889473fff21898e0543e5421da8c814`; protected `tests/run-phase.mjs` SHA-256 `a2de7fb5dcef615a1d838016d8b12348e81042796cb43bd8fcf15693930044ea`. Neither was edited.
- Model: LM Studio `gemma-4-a4b-98e-v7-coderx-it`, observed 65,536-token context, parallel 1, Pi reasoning Off. A fresh synthetic Coding Agent tool probe reported supported before Start Work.
- Work settings: Guided Agent, Direct Work, Research & Planning No limit; selected `read`, `ls`, `write`, `edit`, `run_validation` only. Exact validation command `node tests/run-phase.mjs 01` was accepted as `validation-1` / “Required validation”.
- Run `8dc1b5a7-2af7-412b-a6bf-997a6be00924`, task `936a0f92-6c3c-4217-8e3b-71399c1c4cc8`, grant `6e8f3721-7b0f-4659-b53b-32142509900e`. Saved task hash `7b88f6b7b6e135ee97837919f68674dc7475c31acad053c300f9ffa234628567`; accepted-instructions hash `8b643e10df4199d7ae8f8e9b1af68da581a607efce858d86bdb079f2ead8d6b1`, matching the established Prompt 01 instruction hash.

## Research and plan

Research & Planning began at 04:08:59 UTC. The first serialized request carried the complete accepted task in its Research task message (2,579 bytes of request metadata); it did not rely on a prefix excerpt. The model used one `ls`, ten `read` calls, and one `plan_submit`. Reads included the gameplay and asset briefs, LittleJS routers and relevant startup/rendering topics, `index.html`, and `game/game.js`. The archive retained the broker results with path and source hash. Research settled at about 04:13:48 UTC and sealed this two-step plan:

1. “Update `game/game.js` to set the canvas aspect ratio to 16:9, include the background sprite in `engineInit`, and implement the camera setup using `cameraFit` in `gameUpdatePost`. Also, update `gameRender` to draw the background texture at index 0 covering the 32x18 world area.”
2. “Update `tests/README.md` to expose the Phase 01 observation adapter as required by the instructions.”

The plan was accepted and Implementation began automatically. It divided files, but its text omitted the five-callback preservation requirement, exact coordinate mapping, adapter shape, and exact validation procedure. Those omissions are a plan-quality risk; step 2 was never reached.

## Implementation step 1 and observed failure

Fresh context `01a2498e-d952-7504-8a02-cc454bf668d7` received checked `AGENTS.md` (6,538 bytes), only step 1 as the Work card (277 bytes), and a 3,972-byte, non-authoritative Research evidence sidecar. The sidecar carried step-relevant, source-rechecked excerpts of `game/game.js`, `index.html`, and the LittleJS rendering router, each with archive ID, SHA-256 source identity and “step-boundary current” status; it reported six omitted Research excerpts. Inspector attributed it to `carriedKnowledge`, while `originalTask` and `recalledContext` remained zero. Subsequent requests in the same context retained the same single card and sidecar rather than accumulating copies. There was no `archive_recall` request and no accepted-task response to assess. The sidecar was therefore actually exercised, but a second-step sidecar replacement was not observed.

The agent made three `ls`, seven `read`, and two `edit` calls in step 1. The reads revisited `game/game.js`, the camera/texture/drawing topics, and asset directories; `drawing.md` and `game/game.js` were read more than once. One `read` call supplied `offset: 1` without the Prompt 01 required `limit`; the broker applied its 50-line default, so it remained bounded, but the model did not follow that exact instruction.

The first `edit` successfully replaced the existing `gameRenderPost` definition **and** the old `engineInit` line with only aspect calls and an image-source `engineInit`. The resulting `game/game.js` calls `engineInit(..., gameRenderPost, ...)` while `gameRenderPost` is undefined. It also still renders the smoke-test gradient and circle, has no `cameraFit`, no background draw, and no coordinate mapping. The second edit tried to match the pre-edit file text and was rejected with `EDIT_MATCH_CONFLICT`; the broker instructed the agent to reread and provide one unique exact match. The agent reread the file twice, recognized the missing callback, then spent roughly 2 minutes 44 seconds repeating code and analysis in its live reasoning without a corrective tool call. This is the first material implementation failure and repeated ineffective behavior. The applied change itself is a model edit error; the broker correctly rejected the stale replacement and preserved the first edit. No evidence establishes a provider, broker, or source-safety failure.

The normal `Stop Work` control was used at 04:21:18 UTC. The run settled `cancelled`; the direct journal reports one applied file and zero uncertain files. Dope did not advance to step 2 or Verification. It recorded final validation as `cancelled`, not passed. The clone remains dirty only at `game/game.js` (3 lines added, 5 removed; current SHA-256 `ca2c3502a1cb9601993447afc748ac6331200c39d2c692cecfd10136ffc1e498`). The incomplete edit was preserved, with no repair or revert.

## Performance and Inspector evidence

| Phase | Elapsed | Provider requests | Provider-reported tokens | Peak active context | Initial serialized request | Tools | Outcome |
| --- | ---: | ---: | --- | --- | ---: | --- | --- |
| Research & Planning | about 4m49s | 12 reported | peak input 10,131; summed output 2,576 | 10,131 / 14,217 effective input (71.3%); 15.5% of 65,536 full window | 5,285 bytes (~1,321 rough bytes/4 tokens) | 1 `ls`, 10 `read`, 1 `plan_submit` | Plan sealed |
| Implementation step 1 | about 7m30s until cancellation | 13 observed, 12 reported | peak reported input 11,610; summed reported output 2,322; final request pending at stop | 11,610 / 15,137 effective input at reported peak (76.7%); 17.7% of full window | 16,208 bytes (~4,052 rough bytes/4 tokens) | 3 `ls`, 7 `read`, 2 `edit` | Stopped with broken source |
| Implementation step 2 | not entered | 0 | unavailable | unavailable | unavailable | 0 | Not observed |
| Verification | not entered | 0 | unavailable | unavailable | unavailable | 0 | Approved validation cancelled |

The effective input limits reflect Pi's reserved output budget and changed across requests. Component estimates shown as bytes/4 are rough; input/output totals above are provider-reported where available. Research and step 1 each had zero observed compactions. The context reset kept the fresh step input much smaller than the full window, but repeated investigation and long unproductive reasoning erased the expected workflow gain in this attempt.

## Attribution and remaining gaps

Prompt 01 requires a 960×540 background playfield, exact pixel-to-world mapping, all five callbacks and one `engineInit`, a Phase 01 observation adapter, and the approved validation pass. None of the deliverables was completed. The observed failure is primarily model behavior during step 1, aggravated by a plan that did not restate several non-negotiable task details for an isolated context. The sidecar provided fresh relevant source evidence as designed; its presence did not prevent the bad edit. The first edit's undefined callback is directly verified from the preserved source diff. The agent may have recovered if allowed to continue, but its repeated reasoning and lack of a corrective call after rereads met the checklist's immediate stop condition; no later completion or validation can be inferred.

A targeted future correction should ensure sealed steps contain the exact task-specific acceptance details needed in their isolated contexts, and should investigate the model's large, repeated reasoning after a recoverable exact-edit conflict. That is a recommendation only. No source repair, second attempt, Prompt 02 run, commit, version change, or Gate/Phase closeout was authorized or performed.

Preserved evidence: the clone's `.dope/agent/runs/8dc1b5a7-2af7-412b-a6bf-997a6be00924/` (`run.json`, `events.jsonl`, `transcript.jsonl`, `phase-archive.jsonl`), `.dope/agent/direct-journals/5d096821-c982-49d9-9a1b-1b55e6be89ef.json`, saved Work session, browser-visible Work transcript, and the dirty `game/game.js`. The Research-sidecar second-step behavior, natural accepted-task recall, complete Implementation, final Verification, and browser/gameplay acceptance remain unobserved.

PHASE_VERDICT: NOT GREEN
