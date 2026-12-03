# C15 — Step injection experiment

**AUTHORED ONLY / NOT RUN / NOT QUALIFIED**, 2026-12-02. Owner-approved [ADR 0063](../../decisions/0063-sequential-local-pi-work-steps.md) and [Work UI contract](../../ui/work-conversational-session-contract.md). Authoring basis: GitHub main 4ecf1f3, root version 0.15.7. Recheck local source and owner changes before execution. This is a separate feature experiment, not a Phase 15 closeout. Preserve the Agent Change Locks [S5-R2 scoped recovery PASS](../p15/agent-change-locks/qualification/S5-R2-final.md) and earlier NOT GREEN evidence.

| Manual prompt | Scope | Entry |
| --- | --- | --- |
| [M1](M1-selector-and-sequential.txt) | Strategy selector, Off/A controls, shared sequential B controller | Separate owner Run |
| [M2](M2-isolated-step-context.txt) | C fresh context and lifecycle/authority integration | M1 PASS |
| [M3](M3-four-mode-benchmark.txt) | Independent connected-browser real-local-model comparison | M2 PASS |

Run each manually, separately, in order; never use codex:phase or automatically run the next prompt. M1/M2 are bounded T2 integration tasks (Sol High due to cross-runtime/authority coupling); M3 is manual T3 (Sol High, real local model selected in Dope, not the implementing agent). Three prompts are the owner-selected target; M1/M2 may require longer than an ordinary eight-minute T1 slice, and M3 necessarily depends on real inference durations. Stop and report a blocker rather than expanding scope, bypassing verification or inventing a fourth prompt. Build changed dependencies once per gate and use focused suites; reserve the final exact-source aggregate and real GUI comparison for M3. No tests have been run during authoring.

Keep four temporary strategies: Off, A (initial default), B, C. B/C share the same reviewed steps; C changes only context retention. No automatic winner selection or cleanup. No version advance, self-commit of implementation, Roadmap award, Phase 15 close or follow-on work. Leave implementation changes for owner review. Each prompt writes its own qualification record and one PHASE_VERDICT line; preserve failed attempts separately.
