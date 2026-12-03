# C15 step injection M2 — isolated Work Step contexts

**Date:** 2026-12-02. **Verdict:** PASS for the exact local mock-provider and focused authority scope. This is not real-model, native Electron, M2-I, M3 or Phase 15 qualification.

## Source and entry

- Entry and final HEAD: `34249669db40a9b33691527ac507e6abad3d8843` (`m1`). Entry worktree was clean. Root, agent-core, contracts, pi-runtime and theia-extension manifests remain `0.15.7`. The M1 qualification report records PASS; its reviewed B implementation is in this HEAD. M2 changed no version, ran no runner, made no commit and did not start M3.
- Before this report, `git diff --stat` showed 17 modified tracked files, 350 insertions and 45 deletions: contracts/store, Pi worker and host, existing Work controller/adapter, selector/History type and focused tests. This report is the only added file. All implementation remains uncommitted.
- Read BOOT.md, AGENTS.md, docs/workflow.md, ADR 0063, the Work conversational session contract, C15 README and M1 prompt/report. Inspected Pi SDK 1.4.0 `createAgentSession`/`SessionManager.inMemory`, worker, host, adapter, Work service/store, broker/grant, Agent Change Locks, candidate/journal, transcript, Finish, stop and recovery paths.

## Result

C is selectable and sealed through the same Work task/run/session fields as B. It uses B's reviewed step list, current card, reported-done progression, queue, candidate snapshot and one final Dope validation. A settled, nonblocked intermediate step first records progress and the candidate snapshot. The existing Work owner then checks run/task/grant/index, frozen lock policy and workspace basis; the adapter rechecks grant, selected model and MCP scope. The worker creates a new in-memory Pi SDK session in the same worker with the same model, tools and resource policy, checks the tool list, disposes the prior Pi session and accepts only the next step/card identity. It retains the Work tool budget and message-acknowledgment set across internal contexts. No new Work run, grant, provider binding, candidate review or intermediate validation occurs.

The next C request contains the current reviewed card, checked applicable instructions, a bounded verified workspace fingerprint/delta hash and the previous step's explicitly **model-reported** status. Source artifacts remain in the same checked workspace for brokered reread. It contains no automatic narrative summary. Within a step, blocked/repair turns retain normal Pi history. A failed or interrupted reset fails the run closed and leaves the saved Work state for explicit recovery; it does not replay a completed effect. The existing Dope transcript remains outside Pi inference memory.

## Actual provider payload and identity evidence

The mock provider captured outgoing JSON **after** Pi request-local card injection. Distinctive fixture strings are test markers, not project data:

| Check | B continuous context | C isolated context |
| --- | --- | --- |
| First step | Current step card, `PRIOR_CHAT_MARKER`, tool result `PRIOR_TOOL_MARKER` | Same first card and selected `read` definition |
| Blocked/repair within first step | Ordinary history retained | `STEP_BLOCKED` does not reset; repair request retains prior chat/tool context |
| Second step | Prior chat and tool result remain in provider messages | New Pi SDK session ID; prior chat, tool result, answer and blocked marker absent; only second card, reviewed `file.txt` fact and bounded sourced carryover |
| Further call in second step | Same current card | Same new context retains that step's earlier prompt; no additional reset |

The worker test asserts initial and replacement SDK `sessionId` values differ; stale/duplicate reset and a forged task source are refused. The Work service test observes two distinct `Pi context <SDK sessionId> for Work run <same run UUID>, step 1/2` events in saved run History, while both provider requests use the same model and tool set. Those ephemeral IDs are intentionally represented here as `context-1` and `context-2`; the test compares the actual UUIDs. The service's saved transcript contains both ordered model final messages even though the second provider request does not contain the first. C's reviewed `README.md` path is present in its second step and the candidate fingerprint is separately verified; neither is inferred from the prior answer.

## Lifecycle and authority evidence

- The C adapter test observes `STEP_BLOCKED` and one repair call in context 1, one durable step report, then a simulated reset failure. No step-2 request occurs. The shared store test rejects duplicate settlement and enters Finish only after the last report for both B and C.
- The real Work service/mock-provider test runs C's two steps in one Work run, records both context IDs and final messages, keeps one Isolated candidate review, and runs the approved Dope validation exactly once. A separate C final-validation failure remains incomplete. Its repair uses the existing explicit continuation with a new reviewed grant and an explicit discard of the unverified failed candidate; a brokered write creates the required file and the approved final validation then passes in the new segment.
- The grouped focused run covers Direct journal and protected-input drift, Isolated candidate review, Agent Change Lock frozen inputs, unselected/forged tool rejection, callback cancellation, worker tool acknowledgments, continuation and compaction. No new authority is created by the internal Pi context boundary.

## Commands and results

- `corepack yarn workspace @dope/agent-core build` — PASS.
- `corepack yarn workspace @dope/contracts build` — PASS.
- `corepack yarn workspace @dope/theia-extension build` — PASS after the final production change.
- Focused nine-suite run (`pi-runtime`, `pi-work-execution`, `work-session-runtime`, `work-session-finish-race`, `work-continuation-context`, `direct-work-runtime`, `change-lock-authority`, `work-tool-selection`, `agent-run-ui`) — 157/157 PASS, 0 failed; `/tmp/c15-m2-focused-tests.log`. The last worker test assertion was checked again: `pi-runtime.test.mjs` PASS.
- `git diff --check` — PASS.

An initial grouped run exposed an old continuation test fixture with no `instructions` or `readRun` mock. The current continuation reader requires both; the fixture was repaired and its focused test and the final grouped run passed. During integration, a reset initially failed because the worker cleared the checked recovery anchor while retaining the Work turn counter. The anchor now remains frozen across contexts; the service test confirms the second request completes. Neither failure is hidden as a PASS attempt.

## Limits

Evidence is from source, SDK sessions and mock-provider payloads. It does not establish real local-model usefulness, native Electron interaction or M2-I Inspector behavior. C does not derive facts from old model prose: required carryover must come from reviewed step text, persisted workspace artifacts or verified receipts. A crash between durable progression and reset still requires the existing explicit recovery path; no in-memory Pi context is restored or replayed. This qualification ran focused suites, not a broad aggregate or benchmark.

PHASE_VERDICT: PASS
