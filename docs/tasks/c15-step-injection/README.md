# C15 — Step injection experiment

**PROMPTS AUTHORED / NOT QUALIFIED**, 2026-12-02. Owner reports M1 running locally; no result verified by this authoring. M2, M2-I and amended M3 are future separately initiated manual gates. Owner-approved [ADR 0063](../../decisions/0063-sequential-local-pi-work-steps.md) and [Work UI contract](../../ui/work-conversational-session-contract.md). Authoring basis: GitHub main 4ecf1f3, root version 0.15.7. Recheck local source and owner changes before execution. This is a separate feature experiment, not a Phase 15 closeout. Preserve the Agent Change Locks [S5-R2 scoped recovery PASS](../p15/agent-change-locks/qualification/S5-R2-final.md) and earlier NOT GREEN evidence.

| Manual prompt | Scope | Entry |
| --- | --- | --- |
| [M1](M1-selector-and-sequential.txt) | Strategy selector, Off/A controls, shared sequential B controller | Separate owner Run |
| [M2](M2-isolated-step-context.txt) | C fresh context and lifecycle/authority integration | M1 PASS |
| [M2-I](M2-I-work-inspector.txt) | Default bottom-dock Work Inspector and actual context-composition telemetry | M2 PASS |
| [M3](M3-four-mode-benchmark.txt) | Independent connected-browser real-local-model comparison and Inspector qualification | M2-I PASS |

Run each manually, separately, in order; never use codex:phase or automatically run the next prompt. M1/M2 are bounded T2 integration tasks (Sol High due to cross-runtime/authority coupling); M3 is manual T3 (Sol High, real local model selected in Dope, not the implementing agent). The owner approved the additional manual M2-I observability gate after M2; M1 and M2 prompt bytes remain unchanged. M2-I is manual Sol High T2 across the request telemetry/UI boundary. M1/M2/M2-I may require longer than an ordinary eight-minute T1 slice; M3 depends on real inference durations. Stop on a blocker rather than expanding scope or bypassing verification. Build changed dependencies once per gate and use focused suites; reserve the final exact-source aggregate and real GUI comparison for M3. No tests have been run during this authoring. Retain the Inspector after experimental strategy cleanup; no new tuning controls or second runtime owner.

Keep four temporary strategies: Off, A (initial default), B, C. B/C share the same reviewed steps; C changes only context retention. No automatic winner selection or cleanup. No version advance, self-commit of implementation, Roadmap award, Phase 15 close or follow-on work. Leave implementation changes for owner review. Each prompt writes its own qualification record and one PHASE_VERDICT line; preserve failed attempts separately.
