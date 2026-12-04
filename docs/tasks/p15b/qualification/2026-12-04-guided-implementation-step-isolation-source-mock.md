# Guided Implementation step isolation — source/mock qualification, 2026-12-04

## Basis and result

Starting HEAD `c4b1a6ca6c4b0da9b60e78ef01fa449500469ae2` was clean. This uncommitted correction keeps version `0.15.16`. **Scoped source/mock PASS:** each fresh Guided Implementation context receives checked applicable AGENTS.md instructions and the exact current `plan_submit` step as its task input. The accepted original task remains in the durable Work task for Dope-owned Verification. No live inference, Meteor Dodge retry, phase runner, commit, Gate award or version advance was performed.

## Captured outgoing request evidence

`test/unit/guided-implementation-runtime.test.ts` captures actual JSON requests at a local mock provider, including requests after a brokered tool result and after context reset. Deliberately distinct strings were used:

- Original accepted objective: `ORIGINAL_OBJECTIVE_SENTINEL Inspect README.md`.
- Original accepted instructions: `Report its source baseline. ORIGINAL_ONLY_SENTINEL.`
- Checked `AGENTS.md`: `Read README.md before concluding.`
- Sealed steps: `STEP_ONE_SENTINEL Inspect README baseline` and `STEP_TWO_SENTINEL Confirm README baseline`.

The first Implementation request has the Implementation system prompt, one checked AGENTS instruction and a user text part ending in the unchanged first step. Its tools include the selected Work tools and `archive_recall`. Captured Implementation requests contain neither original-task sentinel nor `Exact accepted user task:` injection. The second provider request in step one retains the first step once through normal message history, together with its assistant tool call and broker result; it does not append a second card or instructions. The fresh step-two request contains the second step once and neither the first step nor Research & Planning history. A queued user message at the boundary accompanies the new step rather than replacing it. The mock request composition records `originalTask: 0`, project instruction and Work Step bytes, tool definitions, and subsequent tool call/result or recalled-context bytes according to the outgoing payload. A within-step compaction no longer re-injects a Work Card.

The test also reads the sealed plan archive and asserts both saved step strings remain byte-for-byte unchanged. It reads the persisted Work task and confirms both original-task sentinels remain in the accepted objective and instructions. Existing recall, authority denial, source drift, final validation and Standard Agent tests passed.

## Change and checks

The Guided adapter now constructs the initial task from checked instructions and the active step, omits the accepted-task recovery anchor, and uses that structure after each context reset. The Pi worker keeps the Work Card for trusted step identity but does not append it to Guided Implementation provider requests. `plan_submit` still accepts only `{ steps: string[] }`; its concise tool description now asks for self-contained steps with needed values, paths, constraints and expected behavior. Work Inspector labels the exact step observed in request content. Current architecture and UI contracts were updated; historical GR4-R2B prompts and receipts were not changed.

- Changed extension package build: pass.
- `npm run check:pi-runtime`: pass.
- Affected Guided, Pi Work/runtime and Inspector suite: 154/154 pass; objective-marker cases 3/3 pass, followed by the final stored-objective assertion 1/1 pass.
- After the last captured-request assertion update, targeted passing, recall, queued-message and compaction cases: 5/5 pass. After the final Inspector label edit, its focused rendering test: 1/1 pass.
- `git diff --check`: pass.

Limits: source/mock evidence does not qualify real local-model behavior, connected browser or native Electron. Within-step native compaction may summarize earlier messages; the test confirms it does not replay a separate card or prior context. Historical live failures and broader Phase 15 status remain unchanged.

PHASE_VERDICT: PASS
