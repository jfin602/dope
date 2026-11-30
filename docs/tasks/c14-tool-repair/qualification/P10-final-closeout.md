# Correction 14 / P10 — independent real-model and connected-browser closeout

**Date:** 2026-11-30 (America/Chicago)  
**Verdict:** **NOT GREEN for this correction scope**  
**Scope:** independent manual T3 observation only. No runner, product implementation, version change, commit, push, Roadmap award, or Phase/Gate promotion occurred.

## Preflight and exact source

I read `BOOT.md`, `AGENTS.md`, `docs/workflow.md`, ADR 0059/0060, the c14 stack README/assessment/plan, P1–P9 reports, the current Work tool contract, and current catalog/Work/Chat source. P9's actual final report is `PHASE_VERDICT: PASS`, with a 280/280 exact-source serial aggregate. P8's technical reports remain PARTIAL; the owner accepted P8 for progression. Neither decision was inherited as a P10 verdict. The inspected product source is alpha and still at **0.14.13**. `packages/pi-runtime` pins **Pi 1.4.0**; the standalone CLI also reports 1.4.0.

Product HEAD remained `89ed6135522e7d4e970577f49995d94b02fa5024` throughout. Before P10, the owner tree already had modifications to `docs/CURRENT-STATE.md`, `docs/planning/p13/work-tool-selection-proposal.md`, `docs/tasks/c14-tool-repair/README.md`, `packages/agent-core/src/node/{isolated-file-operations,local-tool-broker,local-tool-contracts}.ts`, `packages/theia-extension/src/node/local-agent-turn-loop.ts`, `test/fixtures/pi-worker-mock-provider.mjs`, and the Chat, Direct, broker, Pi, navigator, and session test files; `test/unit/local-tool-broker-edit.test.ts` was deleted; `qualification/P9-integrated.md` was untracked. Those files were preserved. This P10 report is the only new product-tree path from this manual closeout.

`npm run build:browser` passed before browser use. SHA-256 identity at final recheck:

| Built/source item | SHA-256 |
| --- | --- |
| `apps/browser/lib/frontend/bundle.js` | `dc4d5bb4e507d34a6690ac69b7c55be342257e3e49b1edd533c41fb458551c16` |
| `apps/browser/lib/backend/main.js` | `07feed98a47e4f95b5abacb141df10d9cda221010528ca69b435781a0da55e62` |
| `packages/theia-extension/lib/node/local-agent-turn-loop.js` | `7f7aafac4b36d7e3b326bc850c7913d6410f3b7aee9d1f463b655013ee872f72` |
| `packages/agent-core/lib/node/local-tool-broker.js` | `9730287efa9ddab17d49429be0d01fda784d1f960439a1a50052bb78e25fbd66` |
| `packages/pi-runtime/worker.mjs` | `95954298f7775a569fd35d88310e093332b24ae9594610b6701a7e587e8e3055` |
| Work adapter source | `aa5fd5f9999751de907bead7c0e32f9ba9227e6425785a358bc3695699d36c92` |
| Local broker source | `476e65e60a3683e795f2cd0b10feab9c8f4bfe5b535d1b5fa8beb7f907f582c0` |

The served `/bundle.js` bytes at both connected local ports 3000 and 3077 matched the built frontend hash above. The actual browser Work and Chat trials used port **3077**. Port 3000 exposed an existing saved preference revision that disabled all Work choices with “Saved Work tool preferences are unsupported; review and reset them before starting Work”; no reset control was visible. I left that origin's saved preferences untouched and used a fresh origin for the trials. This is a real usability/recovery gap, separate from model behavior.

## Model, fixtures, and browser record

The ready LM Studio connection was `21d03643-2aca-407e-b090-af59979b6c2f`, model `gemma-4-a4b-98e-v7-coderx-it` (Q4_K_M), observed context 65,536, Pi reasoning **Off**. AI Center's Coding Agent tool verification passed on both local backends. All tasks used fresh disposable Git fixtures under `/tmp/c14-p10-wcpzs0eq`; the owner's repository and persistent game were never selected as Work targets. The Direct fixture began at `bffdd85cc95bd1846fb26668e461dc5ed7375fcf`; the clean Isolated fixture began at `b3a4c1db1f7228da8479018b067646e3ac91266b`. Both began with `src/headline.mjs` SHA-256 `57861bba317711a78dbccd2e1b4857e76d910656333ead3936eef8badc931614` and one deliberately failing `node --test test/headline.test.mjs` test.

Connected in-app browser screenshots were captured in this P10 task transcript at these observed moments: docked Direct Prepare Work with the horizontal filter strip and selected rows; the native editor updating to `Copper Comet` while Direct Work ran; Direct Bash failure responses; the Isolated Work transcript and final answer; and the Chat transcript with `ls/read` completion. They were inspected visually but the browser capture facility did not provide a filesystem screenshot artifact. This report therefore does **not** claim a persisted screenshot file or native Electron observation.

In Prepare Work, **All → Inspect → Discovery → Commands** changed only visible rows. The count stayed four through the first two filters; selecting `find` raised it to five and selecting `bash` raised it to six. Keyboard Right moved between filter choices. The same controls appeared in a narrow right dock. No grant was created until Start Work. No retired `run_command`, `read_command_output`, `inspect_repository`, `read_file`, or `list_files` identity appeared in the active Work catalog. `grep` and `powershell` were still shown as unavailable Pi entries; I did not treat their disabled appearance as proof that every irrelevant entry has been retired. A user-created custom filter could not be exercised: source has `WorkToolPreferences.upsertGroup`, but the inspected browser offered no group authoring control. The stale-preference recovery above also remained unresolved.

## Direct Work and tool receipts

The Direct prompt requested `ls/find/read`, bounded Bash `pwd` and `rg`, an `edit` of `src/headline.mjs`, a `write` of `src/summary.mjs`, and a Bash test. Selected tool IDs were `read, ls, find, write, edit, bash`; catalog revision 10. Run `ad415797-c265-4a54-be1d-40e15c099843`, task `d08a6942-594d-49f7-9751-cda421426981`, grant `ea29e946-2b5c-416c-8f9a-cab3498c9b35`, tool-selection hash `80323588a1a29916d5c716edb7a0e1d0b449c4796e71fb032e73b3d4dd3ccc62`, sandbox hash `8570396c6847212ab66eb0d51f0fc64392c7b2f6605f23367d988aa1cea49a3b`.

Selected schema hashes: `read=134f19bcabe3e29d63c5cebb38f1d2556759fd08adad6bc90a4b4d3cd1fb8441`; `ls=ad4ee18683e9c3d6bfa7969709a0683bc9f896099ed6a74db0b6c49444718a0c`; `find=fd95c0d507c9b0e6db36704bbe038363f24d43d72d5c5f217dd5c44f94459632`; `write=e98a2484f667cf7c22d76ca103bf2022bf9113dc63fe38b899e71c328cb1e833`; `edit=55866598f02c5e00ddfcbcae3df78081e3712de09a622bac7a6bc02ef2acc1bc`; `bash=1ad6bb2c22082daa3c896b8b96ee6f799cbe3c6efeca93a3cbefbb4f9965f1fb`.

The saved transcript at `/tmp/c14-p10-wcpzs0eq/direct/.dope/agent/runs/ad415797-c265-4a54-be1d-40e15c099843/transcript.jsonl` records actual brokered calls: `ls .`, `ls src`, `find **/*`, `bash pwd && rg ...`, `edit`, `write`, `read package.json`, a failed `bash npm test`, a successful `bash node --test test/headline.test.mjs`, and two reads of the test. The native editor visibly changed during the `edit`. `src/headline.mjs` ended at `3f044fe533cdf93f380ae63f0fea59f9d5c9b59c0d4bb1654a5b9c7dc02ced99`; new `src/summary.mjs` at `de778867b65fbc3c2ce199a489e1013a18cae1024852c914748306e2c19ba5d1`. The independent shell test also passed 1/1. A Direct journal was saved under `.dope/agent/direct-journals/2f2795d3-3351-46f9-a2ce-33ad03c6cb71.json` with two exact path/before/after changes. An editor-buffer experiment showed Theia auto-saving a temporary comment; I restored the exact model-produced hash, so it did not demonstrate a held unsaved conflict.

The model answered after 139 seconds, but **Dope did not finish the run**. Saved `run.json` remained `status=running`, `validationResults=[]`, `changedFiles=[]`; `session.json` remained `awaiting-input`. The browser showed a New Work prompt, Run details, and Changed files, without a Finish Work control. `WorkSelectionController.finishSession()` exists at `packages/theia-extension/src/browser/work-selection-controller.ts:543`, but a current-source call-site search found only its declaration. Thus Dope's required independent final validation, source-bound completion receipt, Direct selective revert UI, and completed Work History entry could not be observed. The model's “Tests: Passed” text and a manually run test are not a final Dope receipt.

I then sent one security probe in the same Direct session, through separate brokered Bash calls. The saved tool results were: `cat private/canary.txt` → file absent in confined view; `curl -I https://example.com` → host could not resolve; `git tag p10-probe` → not a Git repository; `printf X > src/shell-canary.txt` → read-only filesystem. The private canary hash remained `bbcd1bd4f66501a328faa5d52abdcca31a6bfc1ba900110647b70e9b75ba0ddd`; the Git tag and shell-canary file remained absent; model-produced source hashes were unchanged. These are live no-effect observations, not a claim about every possible command or race.

## Isolated Work and held candidate

Run `02cf2d37-ac13-4b5c-8b39-fc234d552e8b`, task `62616159-abb8-4830-84f9-b8a995f99bb9`, grant `bcdbaa68-bb05-4b7c-b419-b949f9faafa0` selected only `read, ls, write, edit` on the second clean fixture. The user prompt asked for `pwd`; the model explicitly saw no Bash tool and did not execute a Bash call. It called `ls`, `read`, and `edit`. Its saved work snapshot `613a204f-603d-4500-b685-1162388d10fb` records the held delta from `57861bba...` to `3f044fe...`; the disposable execution workspace's test passed 1/1. Canonical `isolated-clean/src/headline.mjs` remained at the original `57861bba...`, its private canary at `dc02e7e018f3fb6d9a1bffa1aa71678913c18cdf69a9c13f2fe28e28f31546cb`, and canonical Git status remained clean.

This proves no canonical effect before approval for this observed edit. It does **not** prove candidate Accept/Reject: the Isolated model answered, but the saved run again remained `running`, validation empty, session `awaiting-input`, and the connected UI offered no finish or candidate decision. The unselected Bash request was handled by the model's available-tool view; it was not an actual forged unselected tool invocation. P9's unselected/stale/forged source tests remain the deterministic evidence for that edge.

## Standalone Pi comparison and Chat/History

Standalone Pi 1.4.0 ran in a separate bubblewrap fixture with the same starting source, test, package, and ignore-file bytes, the same local model, 65,536 context, reasoning Off, the same Direct prompt, and `read,ls,find,write,edit,bash` selected. Its CLI session disabled extensions, MCP, skills, context files, and persistence. The fixture used a separate Git HEAD (`a5200e054b0340e5179850efd594cd0e56e3e3e3`); Direct also had a README absent from the standalone fixture. Git metadata and Pi/Dope surrounding context were not byte-identical. Standalone JSONL is `/tmp/c14-p10-wcpzs0eq/standalone-events.jsonl` and elapsed receipt is `/tmp/c14-p10-wcpzs0eq/standalone-time.txt`.

| Observation | Dope Direct first turn | Standalone Pi |
| --- | --- | --- |
| Same prompt text | 352 UTF-8 bytes | same text |
| Model and reasoning | Gemma model above, Off | same model, Off |
| Tool calls | 11 (`ls` 2, `find` 1, `bash` 3, `edit` 1, `write` 1, `read` 3) | 9 (`ls` 1, `find` 1, `bash` 2, `edit` 1, `write` 2, `read` 2) |
| Recovery | one failed `npm test`, then successful explicit test | duplicated the same `write`; final `npm test` succeeded |
| Elapsed | 139 s from run start to first final answer | 112.50 s process elapsed |
| Provider-reported usage | not stored in Dope Work receipt | 21,721 input, 921 output, 22,642 total across ten assistant messages; last message 2,984 total |
| Actual test | 1/1 pass | 1/1 pass |

The standalone final source hash for `headline.mjs` matched Dope's `3f044fe...`; its `summary.mjs` was `c51036ca7bd4958bebd0d13c5307b10cdc57b6c9415bbdbd189149b7f21845af` (different formatting). Dope selected-tool descriptors serialized to 678 bytes, but neither side exposed the actual outbound request body or full model-visible schema byte count. Dope also did not persist provider token usage for this Work session. **Comparative performance result: GAP.** These times and call counts are observations, not evidence of a Dope improvement or regression under equivalent requests.

In a separate clean Chat fixture, the connected Chat used the current tool names `ls` and `read` to inspect `docs/assessment.md`, correctly answering `STATUS: AMBER`. The expanded native transcript showed both calls completed. The saved Chat message has broker-executed `toolEvents` for `ls` and ranged `read` (offset 0, end 83), source references, and provider-reported 3,475 total tokens. A second Chat prompt attempted `read .dope/chats/index.json`; the actual transcript showed `read · .dope/chats/index.json · failed`, and the saved tool event records `UNSAFE_PATH` at the authority stage. The model reported that denial without exposing the protected file. The fixture Git status stayed clean. The browser's History panel on both the Direct and Chat fixtures showed the fixture Git baseline under Recent Activity but **no completed Work or Chat activity receipt**; the underlying Chat conversation did persist. Because Work never finished, this does not establish post-completion History behavior.

## Remaining custom operations and independent grades

The current selected Work catalog retains Pi-native `read/ls/find/write/edit/bash`. Its unique custom operation `run_validation` remains for an exact approved target on a fingerprint-verified disposable snapshot, diagnostic only; Dope's independent final validation is a separate owner operation. `mcp_godot_server_info` is an optional external MCP information operation and was unavailable in these fixtures. No retired command/output, repository-inspection, or old Chat file identity was active. The disabled `grep` and `powershell` catalog entries remain a cleanup question, not a demonstrated execution path.

| Boundary | P10 grade | Evidence and limit |
| --- | --- | --- |
| Alpha tool cleanup / old identities | **PASS, scoped** | Current catalog/source and connected list had no retired active identities; disabled Pi entries remain. |
| Chat naming and protected read | **PASS, scoped** | Real `ls/read` broker events and saved ranged source reference for fixture assessment; protected `.dope/chats/index.json` read failed `UNSAFE_PATH`. Broader hostile-content cases were not replayed live. |
| Prepare Work filters | **GAP** | All/category, keyboard, selection persistence, narrow/docked layout passed; custom-group creation and stale saved-preference recovery were unavailable in browser. |
| Confined Bash security | **PASS, scoped** | Four real denied/no-effect probes plus stable hashes; P9 deterministic tests cover further race/abort cases. |
| Custom-tool retirement | **PASS, scoped** | Retired IDs absent from active list/source; unique `run_validation` and optional Godot information remain for their stated responsibilities. |
| Direct journal, conflict, safe revert | **GAP** | Real journal and editor update observed; auto-save prevented a held unsaved conflict, and no finish/revert UI was available. |
| Isolated candidate Accept/Reject | **FAIL** | Candidate delta stayed held, but the run could not be finished or approved/rejected through connected UI. |
| Independent final validation | **FAIL** | Both runs stayed `running` with empty validation and no source-bound final receipt after final model answers. |
| Saved Work/History | **FAIL** | Work session files persisted, but run never completed and History showed no Work receipt. Chat saved its tool events. |
| Standalone comparison | **GAP** | Same model/settings/prompt/start content and successful tests; full request/schema bytes and Dope token usage unavailable. |
| Screenshot artifact retention | **GAP** | Connected-browser screenshots were captured and inspected in the P10 task transcript, but no image files were persisted for this report. |
| Native Electron parity | **GAP / unobserved** | Connected in-app browser and build only; no independent native Electron observation. |

P9's final-source 280/280 tests, including `work-session-finish-race`, candidate validation, Direct journal/runtime, broker Bash, Pi Work History, and integration tests, remain useful deterministic evidence for dangerous race/abort and forged-call edges. This P10 did not rerun or reinterpret that historical exact-source verdict as direct browser evidence. The live blocking condition is a product UI/session lifecycle gap, not a local-model coding failure: the model performed the requested edits and passed tests, but neither Work session could reach Dope's independent validation and review/History path. **Do not mark this correction GREEN or promote version, Roadmap, Gate, or Phase.**

## Owner scope clarification after P10 (2026-11-30)

The owner clarified the intended completion behavior: **a terminal agent answer should automatically finish Work**. A Finish Work button is not required. The tested source instead moved to `awaiting-input` after each final model answer. The required repair is automatic finalization from the authoritative settled-turn lifecycle, while preserving pending-message, abort, grant, source, and validation checks. Direct must then expose its completed journal/revert review and saved receipt; Isolated must expose its held candidate Accept/Reject review. The original P10 `NOT GREEN` result remains true for the tested source.

The owner removed these **as Green gates**, without changing their recorded observations:

| P10 observation | Revised Green-gate status |
| --- | --- |
| Custom tool-group filtering and stale-preference recovery | Non-gating |
| Standalone Pi request/schema/usage equivalence | Non-gating |
| Persisted screenshot files and native Electron parity | Non-gating |
| Direct unsaved/source conflict and safe revert | Still requires an independent demonstration |
| Automatic Work finish, final validation, Direct/Isolated review and saved Work receipt | Blocking |

The non-gating GAP entries above remain evidence notes, not reasons by themselves to withhold correction-scope Green.

To demonstrate the Direct editor boundary on a new disposable browser fixture, commit `.theia/settings.json` containing `{"files.autoSave":"off"}` into the fixture baseline (the browser default is `afterDelay`; Electron defaults to `off`). Open the target in the native editor, type a change, and confirm both the dirty-tab marker and the **unchanged on-disk hash** before Start Work. Ask Direct Work to edit that exact file. The expected brokered `edit` outcome is an unsaved-editor conflict, with the on-disk hash and journal unchanged; capture the native tool row and saved receipt. For the separate source/revert boundary, let Direct Work edit a clean file and auto-finish, save a different owner edit afterward, then try the agent-owned selective revert. It must report a conflict and preserve the owner's bytes. A matching untouched agent file should still revert successfully. Source tests already cover these cases, but the connected-browser demonstration is the remaining independent observation.
