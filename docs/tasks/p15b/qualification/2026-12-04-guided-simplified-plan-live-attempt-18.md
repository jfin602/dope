# Guided Agent simplified plan: live attempt 18 (2026-12-04)

## Verdict and retained evidence

**NOT GREEN.** The first real-model `plan_submit` used the simplified string-array schema and passed Dope's preliminary plan check. Dope then allowed another Research model request. Its subsequent `read` was denied because the plan had already been submitted, so the provider turn failed before durable plan sealing or an Implementation request. The qualification's required Implementation tool execution was not reached.

- Fresh workspace: `/home/jfin/dev/llm-zone/littlejs-dope-guided-live-01-simplified-plan-attempt-18`
- Run ID: `b3717b03-3829-44b9-a8b6-08fac81fed68`; task ID: `a65de49f-431e-4115-989e-02d6bf368649`; direct journal: `2bb5ead6-2437-493d-b2e9-c6c87a9c39ca`.
- Retained runtime files: `.dope/agent/runs/b3717b03-3829-44b9-a8b6-08fac81fed68/{run.json,events.jsonl,transcript.jsonl,phase-archive.jsonl}` under that workspace; Work session and direct journal are retained in `.dope/agent/`.
- Run status: `failed`, outcome `authority-denied`; direct journal has zero changes, workspace Git is clean, and required validation `node tests/run-phase.mjs 01` is `not-started`.

## Source, build, model, and benchmark

At live entry, Dope HEAD was `867eda2f1483a5fc687a7f11c4e43e0c770766bb`, version `0.15.16`, with retained owner-dirty source. The pre-run diff binary SHA-256 was `fb4899fbfa3f736f7e29f9e75f4e3e38a28ec85bc6de846a9e91fa86efd4fe67`. The active browser backend had started at 08:26:18 America/Chicago, after its build. Compiled identities: `guided-plan.js` SHA-256 `9724970f5395d526ecc8af4e331392b360f76d1b97d08fa11d7647930802a0fc`; `pi-work-execution.js` `7bae55641130aa3d91364c0f84966995e3f7658622bbc712c75ab42542b4ba1d`; Pi worker `746c52ff46c2d5d29cf3685129e09dc61dd324772f4b4c81bfde9b846d4d3824`; browser frontend `87a8306e39a23f4682571fd0e57fafe1206e01169ebd035a8727d28dc3781d16`; browser backend main `977a24d6c56647fb2c60dede929ddc4de34b113a7a2a325957e95ce57900a4c0`.

The fresh benchmark clone was based on clean Git HEAD `0229ad9f32d3b91949924eedf95aaa94475c4c7e` (tree `13bbe3ceed36cdf35aae9ab9569bc5d8c76c13bc`). Original `docs/tasks/01.md` SHA-256 was `7a51161dbe90e0a9b69faf55cc26dff64889473fff21898e0543e5421da8c814`; `tests/run-phase.mjs` SHA-256 was `a2de7fb5dcef615a1d838016d8b12348e81042796cb43bd8fcf15693930044ea`. No benchmark prompt, test, or model settings were changed.

The Work UI used Guided Agent, Direct Work, No limit, Reasoning Off, the approved `read`/`ls`/`write`/`edit`/`run_validation` selection, and the exact validation command above. LM Studio reported `gemma-4-a4b-98e-v7-coderx-it` loaded with a 65,536-token context and tool-use support. The active Coding Agent connection was refreshed to LM Studio before Start Work. No manual run steering occurred.

## Initial provider request and tool contract

The first outgoing Research request was 3,794 bytes. Its recorded composition was: system 136 bytes, project instructions 0, original task 0, user messages 35, tool definitions 1,272, and request metadata 2,351. Provider-reported usage for that request was 915 input and 285 output tokens. The system instruction was exactly: `Read the files relevant to the task.\nCreate an ordered implementation plan.\nSubmit the plan using plan_submit.\nDo not modify files.` The compact task brief named the original task and starting paths; request-local timing said `Elapsed: 0m 0s. Time limit: none.`

The offered Research tools were `read`, `ls`, and `plan_submit`. The actual `plan_submit` adapter schema was an object with one required `steps` property, an array of strings, and `additionalProperties: false`; its description was `Submit an ordered list of implementation steps. Each step is one string.` No requirement IDs, evidence IDs, file classifications, or nested submission metadata were offered or required. The obsolete nested schema was absent from the live tool definition.

## Natural Research behavior and submitted plan

Run start was `2026-12-04T14:31:45.970Z`; first provider request `14:31:46.924Z`; first tool request (one `ls` of `.`) `14:32:07.222Z`, 20.298 seconds after the first request. The model then made five successful, distinct `read` calls: `docs/gameplay.md`, `assets/README.md`, `docs/littlejs-docs/README.md`, `index.html`, and `game/game.js`. There were no repeated successful calls and no source mutation. The Research archive retained six successful broker observations with record IDs `research-plan-tool-1` through `research-plan-tool-6`.

The model's first and only `plan_submit` was requested at `14:32:47.161Z`, 61.191 seconds from run start. It passed the preliminary structural check with exactly these strings:

1. `Modify \`game/game.js\` to implement the 960x540 playfield with the specified coordinate mapping and background image.`
2. `Update \`gameRender\` to load and draw \`assets/sprites/background.png\` using the defined world units (32x18) and ensure it is centered and letterboxed.`
3. `Implement the camera setup in \`gameInit\` or \`gameRender\` to handle resizing with letterboxing for the 960x540 logical field.`

The response was `Plan received pending provider settlement and source checks` at `14:32:47.166Z`; zero submissions were rejected. The list was straightforward, but its practical coverage was thin: the model did not read the routed initialization/rendering API topics, and the plan omitted the requested `tests/README.md` observation adapter, reread, validation, and defect repair. Dope would have assigned step IDs/positions and associated actual observations only at seal; no sealed plan record exists in this run. The original task remained the authoritative Work session task.

## Failure boundary

After the accepted tool result, Pi sent another model request. The model called `read({"path":"docs/littlejs-docs/getting-started/README.md"})` at `14:32:50.320Z`. Dope's `planSubmitted` guard denied it as `Guided plan already submitted` at `14:32:50.333Z`. The run ended at `14:32:50.572Z`, 64.602 seconds after start. Seven settled provider requests reported 17,204 input and 676 output tokens in total; an eighth 15,018-byte request had no provider-reported usage because the turn failed. The last request's denial caused `research-planning-incomplete` and `authority-denied`. The archive recorded no plan, no Implementation, and one Verification record for validation not started. Its `reason:"cancelled"` label is a runtime failure classification, not evidence of a user cancellation.

The exact source boundary was `pi-work-execution.ts`: it accepted `plan_submit` provisionally and set `planSubmitted`, but waited for `host.runWork()` to return after a normal Pi final answer. The Pi worker therefore requested another provider continuation; the existing guard correctly refused the subsequent read but marked the whole Research turn denied. The failure was in turn control after accepted submission, not the model's schema arguments or a source mutation.

## Comparison with GR4-R3 attempt 4

| Measurement | Previous attempt 4 | This attempt 18 |
|---|---:|---:|
| Research & Planning duration | 12m30.171s to plan seal; 12m31.542s total | 1m4.602s to failure; no seal |
| Source investigation calls | 1 `ls`, 9 `read` requested | 1 `ls`, 5 successful `read`; 1 later denied `read` |
| Plan submission attempts | 4 | 1 |
| Rejected submissions | 3 | 0 |
| Required model-supplied requirement IDs | 33 | 0 |
| Required model-supplied evidence IDs | Yes | No |
| Required file classifications | Yes | No |
| Plan successfully sealed | Yes | No |
| Implementation provider request successful | No successful request established | No request |
| Implementation tool execution | None | None |

The shorter planning time and reduced submission work are one-run observations, not a reliability or statistical performance claim. This attempt did not reach the required handoff.

## Post-qualification correction, kept separate

After the live failure, the owner clarified that accepted `plan_submit` must pause the agent and end Research. Source was then changed so the Pi worker ends its current turn at the accepted submission boundary, after the tool result and provider settlement. Rejected submissions still return tool feedback. The final Dope source/evidence checks and durable seal remain in the existing owner. A fixture where the model would issue a later read now sees no later provider request or denial. Focused Research tests passed 19/19, Guided implementation runtime tests 26/26, MCP Work worker tests 3/3, the Pi runtime integrity check passed, and `git diff --check` passed. This correction was not hosted or retested with the real model during this qualification; the retained live verdict remains NOT GREEN. No commit, version change, phase runner, or second live run occurred.
