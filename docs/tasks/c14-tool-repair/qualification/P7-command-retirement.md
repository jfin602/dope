# Correction 14 / P7 — command tool retirement

**Date:** 2026-11-30. **Pre-task HEAD:** `5e7b90a9d203aedb8d59599cd7669931c9008038`. Entry working tree was clean; all P7 changes remain uncommitted for the phase runner. Product packages remain `0.14.13`; the installed integrity-locked Pi version remains `1.4.0`. This report describes this working tree, not a runner commit or product Gate result.

## Source result

The Work catalog is revision 9. It offers selected `bash` and rejects the retired `run_command` and `read_command_output` identities and stale revision 8 selections. The worker, host, Work adapter, chooser and Work prompt no longer register, parse, retain output handles for, or dispatch those tools. The adapter no longer has their output reader or event path. The unused pre Pi `LocalAgentExecutionAdapter` and its model-facing `process` route, broker implementation and parser branches were removed with their obsolete tests. The file broker used by current Pi Work remains.

Active Chat investigation commands retain their separate Ask/Allow, project broker and denial path under `investigate_command`. The worker schema, bridge expectation, backend dispatch, transcript/activity storage and presentation use that one identity. Protected authoring still omits it. No Work command is routed through Chat.

P6's approved Bash path supplies the replacement: investigation runs read-only; exact `/dope-node` test/build commands use a disposable writable view after the selected tool, grant/effect, model, source, OS and command checks. One bounded result and terminal receipt are persisted under the Bash call ID. The existing Bash tests cover actual Node test and build commands, output bounds/redaction, saved result and replay, cancellation, Direct canonical denial and same-grant selection. The P7 full Work adapter suite includes the selected Bash integration and no legacy output reader.

## Verification

| Check on P7 working tree | Result |
| --- | --- |
| `corepack yarn workspace @dope/agent-core build`, `@dope/chat build`, `@dope/theia-extension build` | PASS |
| `npm run check:pi-runtime` | PASS, Pi 1.4.0 integrity lock |
| Full `test/unit/pi-work-execution.test.ts` | PASS |
| `local-tool-broker-bash`, `work-tool-selection`, `local-agent-tool-contracts`, `local-tool-turn` | PASS |
| Focused `pi-runtime.test.mjs` Work selection, pinned Bash, failed Node test repair feedback, host dispatch and Chat investigation | PASS |
| Focused `pi-model-bridge.test.ts` Chat and Work boundary | PASS |
| `chat-backend.test.ts`, `chat-panel.test.ts`, focused Chat project tool case, `ai-inventory.test.ts`, replacement integration test | PASS |
| Focused runtime uncertain Bash call/no retry and MCP worker registration | PASS |
| Active `packages/` and `scripts/` search for retired IDs, legacy process broker and output parser; `git diff --check` | PASS, no matches or whitespace errors |

The broader Pi runtime suite had pre-existing stale `read_file`/`list_files` fixtures recorded in P6; its full run is not used as P7 proof. The full bridge test also has a loopback-listen `EPERM` under this container; its focused non-network boundary cases pass. The full `chat-grounded-turn` suite has unrelated existing context-budget expectation failures; its project tool case passes. No browser, real model or owner-project Work run occurred; P10 retains those checks.

**P7 result: PASS** for this focused retirement and its stated acceptance checks. No version advance, Roadmap Gate award or historical qualification rewrite follows.

PHASE_VERDICT: PASS
