# Guided simplified plan: live attempt 20 (2026-12-04)

## Verdict and retained evidence

**NOT GREEN.** One real local-model run naturally read seven distinct repository files and made one valid simplified `plan_submit` call. Dope settled the provider turn, checked the source, and durably sealed the four-step plan. The Work session advanced to Implementation step 1, but no Implementation provider request or tool execution was observed. The run ended `failed` / `provider-error`. This fails the required handoff boundary even though Research & Planning sealed successfully. No repair, retry, commit, version change, phase runner, Gate award, or Phase 15 closeout was performed.

- Fresh workspace: `/home/jfin/dev/llm-zone/littlejs-dope-guided-live-01-simplified-plan-attempt-20`.
- Run `11de4cd9-efba-46f7-9635-4c35202bb63d`; task `47c4158a-7185-4b24-9c34-968256535c98`; direct journal `000d6eec-0b38-45ad-94d9-c44fe59aa943`.
- Retained under the clone: `.dope/agent/runs/11de4cd9-efba-46f7-9635-4c35202bb63d/{run.json,events.jsonl,transcript.jsonl,phase-archive.jsonl}`, `.dope/agent/work-sessions/11de4cd9-efba-46f7-9635-4c35202bb63d/session.json`, and the direct journal. The clone and historical attempts remain in place.
- Final Git is clean at the benchmark HEAD. The journal reports zero applied and zero uncertain files. Required `node tests/run-phase.mjs 01` validation is `not-started` because execution never reached it.

## Source, build, model, and benchmark

Dope HEAD was clean `a248626d06d3f036e81c49f0d0d4d48441e79498`, manifest version `0.15.16`. This commit tightens the Research prompt and adds a bounded overgeneration guard; the preceding `2b971ff8` commit ends the Research turn after accepted `plan_submit`. The earlier [simplified plan source/mock receipt](../recovery/qualification/2026-12-04-guided-plan-submit-simplification.md) is scoped evidence, not this live result. `npm run build:browser` and `npm run check:pi-runtime` passed. The stale backend predating HEAD was stopped. The rebuilt browser backend started at `2026-12-04T16:17:55Z` on port 3000, returned HTTP 200, and served this run after restart. Compiled SHA-256 identities: `pi-work-execution.js` `053665367c1eb78741cca3637af750497539e593d5eaf6639fed99fd2982d92d`; `guided-plan.js` `9724970f5395d526ecc8af4e331392b360f76d1b97d08fa11d7647930802a0fc`; Pi `worker.mjs` `2b7e38ac003034496d10932e48a6e174718f5b06e0be51ccfb28315e20fe7f23`; browser backend `665ef821b4d2fa7a10d5f45303bcb61d48619786d8df58bca27bfc09ba72bc76`; frontend bundle `87a8306e39a23f4682571fd0e57fafe1206e01169ebd035a8727d28dc3781d16`.

The fresh clone used benchmark HEAD `0229ad9f32d3b91949924eedf95aaa94475c4c7e`, tree `13bbe3ceed36cdf35aae9ab9569bc5d8c76c13bc`. Original `docs/tasks/01.md` SHA-256 was `7a51161dbe90e0a9b69faf55cc26dff64889473fff21898e0543e5421da8c814`; `tests/run-phase.mjs` was `a2de7fb5dcef615a1d838016d8b12348e81042796cb43bd8fcf15693930044ea`. The normal Work UI stored the original task at 2,263 characters, omitting only the source file's final newline, consistent with earlier attempts. No benchmark prompt, acceptance test, or model setting was edited.

LM Studio initially had no model loaded. The specified `gemma-4-a4b-98e-v7-coderx-it` was loaded with context 65,536 and parallel 1. `lms ps --json` reported that exact loaded identifier, context, and tool-use trained model; AI Center refreshed its local connection and the synthetic Coding Agent tool check reported supported. The Work UI resolved the Coding Agent to this local model and locked the run to it. Other load-time settings were not independently measured. Work selected Guided Agent, Direct Work, Research & Planning **No limit**, Reasoning **Off**, `read`, `ls`, `write`, `edit`, `run_validation`, and the exact required validation command above. No steering message was sent.

## Actual initial request and plan tool

The first captured outgoing provider request at `16:21:51.480Z` was 3,881 bytes: system instructions 223; project instructions 0; original-task category 0; user timing message 35; tool definitions 1,272; request metadata 2,351. The 2,088-byte compact task brief was in request metadata, with the accepted task and starting paths; the inspector excerpt is display-truncated. The system instruction said to read relevant source, follow a linked topic when an API detail is uncertain, submit a short ordered plan, leave code calculations for Implementation, and make no file edits. The timing message said `Elapsed: 0m 0s. Time limit: none.` The request offered `read` (561 definition bytes), `ls` (422), and `plan_submit` (289). Provider usage for request 1 was 930 input and 498 output tokens.

The live request observation protects raw tool-definition bytes. The built Pi worker served by this backend defines `plan_submit` with the description `Submit an ordered list of implementation steps. Each step is one string.` and this parameter shape:

```json
{"type":"object","properties":{"steps":{"type":"array","items":{"type":"string"}}},"required":["steps"],"additionalProperties":false}
```

The live observation independently confirms the tool name and 289-byte definition; the precise parameter shape is source-verified. No nested submission object, requirement IDs, evidence IDs, or file classifications exist in the current worker/validator path. Dope validates 1–12 nonempty strings, assigns IDs/positions, and binds retained broker observations at plan level.

## Research behavior, submission, and plan quality

Run start was `16:21:49.953Z`. The first tool request was `read({"path":"docs/gameplay.md"})` at `16:22:20.073Z`, **30.120 seconds** from run start and 28.593 seconds from the first outgoing request. The model made seven successful, distinct `read` calls and zero `ls` calls. It read `docs/gameplay.md`, `assets/README.md`, `docs/littlejs-docs/README.md`, `docs/littlejs-docs/getting-started/README.md`, `docs/littlejs-docs/getting-started/initialization.md`, `index.html`, and `game/game.js`. No call was repeated. Seven broker source observations were archived (`research-plan-tool-1` through `-7`). It did not follow the rendering route to `sprites.md`, `display-settings.md`, or `camera-settings.md`, and did not read `tests/README.md`.

The first and only `plan_submit` was requested at `16:23:18.501Z`, **88.548 seconds** after run start. It was accepted pending settlement; zero submissions were rejected. The actual model argument was an ordered array of these exact strings:

1. `Update \`game/game.js\` to include \`'assets/sprites/background.png'\` in the \`engineInit\` call.`
2. `In \`gameInit\`, set up the camera for a 32x18 world size and implement letterboxing logic to maintain the aspect ratio of the 960x540 playfield when resizing.`
3. `In \`gameRender\`, draw the background image using \`tile\` at the center of the world.`
4. `Implement a helper function or constant for the coordinate mapping: logical top-left \`(x,y)\` to LittleJS world \`vec2((x - 480) / 30, (270 - y) / 30)\`.`

Dope sealed `guided-plan-8c413a6477210e0a561e69f7` in phase archive sequence 8 at `16:23:19.174Z`, **89.221 seconds** after run start, after provider settlement and source checks. The archive preserves the submitted text, Dope-assigned `step-1` through `step-4` with positions 1–4, task hash, checked `AGENTS.md` digest, and all seven actual observation IDs. The Work session retained the exact original task as authoritative and recorded `implementation`, `step-1`, context index 1.

The plan is structurally valid and focuses on the central playfield work. Its practical coverage is incomplete: it gives no step for the required `tests/README.md` observation adapter, reread, validation, or defect repair. The quoted image path in step 1 and bare `tile` instruction in step 3 are ambiguous. The model did not read the routed rendering API topics that would ground the image draw and camera fit. Structural acceptance therefore does not establish an informed or sufficient implementation plan.

Eight settled Research provider requests reported **28,078 input and 1,218 output tokens** in total. The final Research request had 20,601 outgoing bytes and 5,756 reported input tokens. The complete run ended at `16:23:20.365Z`, **90.412 seconds** after start. Research time to seal was 89.221 seconds from run start; a distinct monotonic phase-entry duration was not persisted in the visible receipt. The model spent its calls on source reads and one submission rather than submission bookkeeping, but its final plan missed material task work.

## Handoff failure boundary

The phase archive contains the sealed plan and a Verification record stating required validation `not-started`. The Work session shows Implementation step 1 active, but the retained provider-request trace contains only the eight Research requests. There is **no first Implementation outgoing request**, no Implementation archive record, and no Implementation tool call. The precise observed boundary is after the durable seal and Work-session phase update, before an Implementation provider request. The saved run outcome is `provider-error` and the session is `recovery-required`; neither retains the underlying exception. Current evidence does not distinguish a failure in Implementation startup preflight, Pi context initialization/binding, or another step before request dispatch. It does not support blaming the model's submitted schema or the provider for this post-seal failure.

For owner review, capture the underlying exception at the `startGuidedImplementation`/first-request boundary and run a focused exact-source handoff check with this sealed-plan shape. Keep the existing task authority, source checks, and model-facing string-array schema; do not add administrative fields to the model. This receipt makes no source correction and starts no retry.

## Comparison with GR4-R3 attempt 4

| Measurement | Previous attempt 4 | New attempt 20 |
| --- | ---: | ---: |
| Research & Planning duration | 12m30.171s to plan seal; 12m31.542s total | 1m29.221s from run start to seal; 1m30.412s total run |
| Source investigation calls | 1 `ls`, 9 `read` requested | 0 `ls`, 7 successful `read` |
| Plan submission attempts | 4 | 1 |
| Rejected submissions | 3 | 0 |
| Required model-supplied requirement IDs | 33 | 0 |
| Required model-supplied evidence IDs | Yes | No |
| Required file classifications | Yes | No |
| Plan successfully sealed | Yes | Yes |
| Implementation provider request successful | No successful request established | No request observed |
| Implementation tool execution | None | None |

These are individual observed attempts, not a reliability or statistical performance comparison. This run does not qualify complete Meteor Dodge, final Verification, product Gate, or Phase 15.

PHASE_VERDICT: NOT GREEN
