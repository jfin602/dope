# GR3 — bounded Research handoff

**Verdict: PASS for scoped source and mock-provider protocol.** This is not a real-model under-five-minute result or GR4 closeout. All six earlier Meteor Dodge attempts remain NOT GREEN.

## Basis and change

- Pre-edit HEAD `a826623791f7fbced5f62165e08f95dd1fe186d2`, clean tree, root version `0.15.16`. GR1 and GR2 have scoped PASS receipts on the current source. No owner-dirty paths were present before GR3. Read BOOT.md, AGENTS.md, ADR 0064, GA2/GA3, the six-attempt handoff, GR1/GR2 prompts and receipts, and current Pi worker/host, Work, archive, transcript and cancellation paths.
- The first settled Research turn without accepted `research_submit` now offers exactly one same-context handoff. The active Pi tools switch to `research_submit` alone. The prompt lists up to 16 verified archived read IDs and bounded path labels, asks for concise findings or an insufficient-evidence statement, and leaves later read-only API checks to Planning. A second turn without a valid typed submission ends incomplete. A turn without citable source reads ends incomplete immediately. Prose, reasoning and rejected calls do not transition.
- Monotonic time starts at Guided Research entry. A completed read at or after **210 seconds** carries a submission cue and safe delivery event; new investigation calls stop at **240 seconds** while `research_submit` remains available. At **270 seconds** the existing abort/worker disposal path stops an unsettled turn, leaving 30 seconds before the 300-second target for archive and Work terminal persistence. Research has no arbitrary read-call quota. Accepted findings still require the settled turn, matching model/grant/source/workspace, and essential durable archive append. The saved Work run outcome carries a specific Research incomplete/blocked reason; the Research archive retains the reason and measured elapsed time. An overrun at terminal archive settlement emits an explicit NOT GREEN warning.
- No source or candidate bytes are promoted by this change. Standard Work, grants, locks, direct journal, candidate review, and the shared Research/Planning SDK context remain under their existing owners.

## Verification

- `npm run build --workspace=@dope/theia-extension` — PASS after final source edit.
- `node test/unit/guided-research.test.ts` — 6/6 PASS. Real mock-provider → worker → host → Work broker checks phase tool lists, one SDK context, durable read IDs, first-turn submission, prose/empty and invalid handoffs, no citable read, cancellation, archive failure, grant/source drift and unchanged project/candidate bytes. A controllable clock checks cue at 210, investigation refusal at 240, and stalled worker disposal plus a persisted incomplete record at 270 seconds. A fresh `AgentStore` reads the terminal record after settlement.
- `node test/unit/guided-implementation-runtime.test.ts` — 26/26 PASS, including the new prose-only case. `node --test --test-name-pattern='Guided Work research-prose' test/unit/guided-implementation-runtime.test.ts` — 1/1 PASS after the final cue-event edit. The case checks the failed run outcome, no Planning archive and unchanged project bytes. The mock submission schema/tool lists and recall assertions now use broker read evidence.
- `node test/unit/pi-work-execution.test.ts` — 28/28 PASS; `node test/unit/mcp-work-worker.test.ts` — 3/3 PASS; `node test/unit/pi-runtime.test.mjs` — 63/63 PASS.
- `node test/unit/phase-archive-store.test.ts` — 7/7 PASS; `node test/unit/change-lock-authority.test.ts` — 7/7 PASS; `node test/unit/work-session-runtime.test.ts` — 1/1 PASS.
- `node test/unit/agent-execution-runtime.test.ts` — 43/43 PASS on the earlier source snapshot; the final change to the run-summary branch is covered by the targeted prose-only integration case above.
- `git diff --check` — PASS.

## Timing and evidence limit

The 210/240/270-second checks use a controllable monotonic clock and fast mock provider; they establish protocol boundaries, not local-model completion latency. A broker call already in flight at 240 seconds may finish before the 270-second worker stop. Provider or archive latency can still push terminal persistence beyond 300 seconds; the measured overrun must be recorded as NOT GREEN. No live benchmark, phase runner, commit, version transition, GR4, Phase 15 qualification or product Gate award occurred.

The active Codex turn could not switch its own model to the requested GPT-6 Sol High; that model request has not been verified as the execution setting here.
