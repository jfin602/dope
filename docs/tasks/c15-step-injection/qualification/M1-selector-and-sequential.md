# C15 step injection M1 — selector and sequential Work qualification

**Date:** 2026-12-02. **Verdict:** PASS for this source and focused M1 scope. This is not a Phase 15, Agent Change Locks, native Electron, or live local-model verdict.

## Source and entry

- Entry HEAD and final HEAD: `b9573950e99127b10b95c2963916cf65883c95eb`. The working tree was clean at entry. Root, agent-core, contracts, pi-runtime, and theia-extension manifests remain coherent at `0.15.7`. No runner, commit, version advance, or M2 execution occurred.
- The pre-card implementation is Git commit `b0164112b9a21777a68511d09c5620abf75d96ad`, immediately before `2767dfdaec8b2e0190f50e948e429b55a5d9f6ad` (`experiment: injecting session rules into each agent loop`). The latter introduced `composeWorkRuleCard` in `packages/theia-extension/src/node/pi-work-execution.ts` and request-local injection in `packages/pi-runtime/worker.mjs`. Off retains the accepted task and ordinary instruction routing without this card or a substitute reminder.
- The C15 README requested by the task does not exist in this checkout. ADR 0063 and the current Work contract were used with current source. Agent Change Locks' `S5-R1-final.md` retains **NOT GREEN**, as does Phase 15 P7; this M1 result does not revise either.

## Implementation and source state

The local Pi **Prepare Work** form has one accessible Experimental Execution Strategy selector: **Off**, **A** (default), **B**, and a visibly disabled **C**. B accepts up to 16 explicit reviewed lines; an empty list becomes one step from the full accepted task. The selected strategy and reviewed steps are sealed into the task at Start Work, then projected into run, Work segment, diagnostics, conversation progress, and History. Parsers reject unsupported C and malformed steps; the store rejects changed strategy, source hash, text, earlier steps, and mid-run progress rewrites. The control is independent of the Direct/Isolated execution mode, selected tools, and model. Non-local Pi paths retain the existing standard strategy.

Off sends no Work card or step state. A retains the existing frozen card and continuous Pi context. B sends only the active reviewed step in the initial prompt, keeps the full accepted objective and instructions in Dope's task record, and supplies one current, request-local card on each model request. It replaces the card at a settled step transition, never saves injected cards in Pi history, and keeps ordinary conversation and tool results. Step cards include checked AGENTS routing and source identities; the source is checked at transition, not re-read for every request. The worker rejects changed card identity or skipped/reversed indices. The recovery anchor has a task hash and source identity without future step text.

A terminal model answer records **reported done** only. Exact `STEP_BLOCKED`, empty/truncated answers, and failed, denied, cancelled, or uncertain tool effects do not advance. Duplicate and stale settlements cannot advance the stored index. Queued messages retain priority at settlement. The last reported step enters the existing Finish and independent final validation once; validation failure leaves Work incomplete. Existing grant, lock, source, sandbox, journal, and candidate review owners remain in place.

At report creation, `git diff --stat` showed **19 modified tracked files, 657 insertions, 47 deletions** across agent-core contracts/store, Pi worker/adapter/runtime, local Pi UI/History, and focused tests. This report is the sole untracked file under `docs/tasks/c15-step-injection/qualification/`. No other file was added or deleted. All changes remain uncommitted.

## Verification

- `corepack yarn workspace @dope/agent-core build` — PASS.
- `corepack yarn workspace @dope/contracts build` — PASS.
- `corepack yarn workspace @dope/theia-extension build` — PASS after the final adapter change.
- Final grouped invocation: `node --test test/unit/history-work-git.test.ts test/unit/agent-run-ui.test.ts test/unit/work-session-runtime.test.ts test/unit/work-session-finish-race.test.ts test/unit/prepare-work-navigation.test.ts test/unit/pi-runtime.test.mjs test/unit/pi-work-execution.test.ts test/unit/work-tool-selection.test.ts test/unit/change-lock-authority.test.ts test/unit/direct-work-runtime.test.ts` — **163/163 PASS**, zero failed, cancelled, or skipped; 70.7 s. Output: `/tmp/c15-m1-final-tests.log` (temporary local log, not a source artifact).
- `git diff --check` — PASS.

The mock-provider frame test inspected actual outgoing Pi request JSON. Redacted shape: Off had `cardCount=0`; A's existing baseline kept one identical card through tool-result continuation; B showed step indices `0,0,1,1` for first request, after tool result, next step, and continuation, with exactly one current card. A native threshold compaction then retained the current B card. Subsequent requests had ordinary tool/history messages but no prior injected card or future step text. The adapter test observed a blocked turn, then a denied read with a model “done” answer: both remained on step 0; only later clean settlements reported steps 0 and 1. It also checked one brokered root AGENTS read per run and a changed AGENTS source rejected at transition.

The Work service/mock-provider test saved and reloaded B's strategy and reported progress across restart, rejected mid-run strategy/text mutation, kept candidate review guarded, and ran the existing approved final validation once. Its failure branch left the run/session incomplete. UI and contract tests checked the A default, local-only selector, disabled C, parser refusal, and History projection. The grouped run also covered selected/unselected tools, Agent Change Locks, and Direct/Isolated authority regressions at the touched boundaries.

## Limits and M2 disposition

This is focused source and mock-provider evidence. No connected local-model campaign, native Electron interaction, aggregate suite, or Phase 15 gate was run. The current WorkItem fields do not provide an explicit ordered reviewed-step sequence; B uses a developer-entered sequence or the one-step fallback. C remains disabled and rejected by contracts and the adapter. M2 is a separate manual slice; no isolated-step behavior or fallback was implemented here.

PHASE_VERDICT: PASS
