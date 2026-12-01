# p15 — Phase 15 first milestone: File & Folder Change Locks

**P7 NOT GREEN / RECOVERY AUTHORED / FEATURE NOT QUALIFIED** — 2026-12-01. [Phase 15 plan](../../planning/p15/phase-15-plan.md), [ADR 0061](../../decisions/0061-file-folder-change-locks.md), [FL1–FL9](../../planning/p15/change-lock-qualification-contract.md). Owner selected folder `p15` instead of proposed `p15a`. Source basis `71ce02d10587a1b617b8aa78171ef963a305f50c`, existing version 0.15.1. Phase 15 remains OPEN.

[Assessment](prompt-assessment.md) · [Implementation plan](implementation-plan.md)

## Current recovery routing — P7 NOT GREEN (2026-12-01)

P1–P6 reached 0.15.7 with scoped evidence; [P7 integration](qualification/P7-integration.md) is NOT GREEN, with repaired store bypasses and unresolved native process effects. Remote review source `5595ca280b41113b95d1dcba9026c8040f4b4df2`; verify local changes. The owner requested [three manual P7 recovery prompts](recovery/README.md), R1 inventory, R2 enforcement, R3 integrated requalification. Keep 0.15.7 until actual P7 PASS; do not run P8 or advance Phase 15. Original root P*.txt and failure evidence unchanged. Recovery authored only, not executed.

## Historical entry — direct runner from 0.15.1

The initial unexecuted stack stopped at clean preflight (owner terminal report, 2026-12-01): no prompts ran because the unsliced runner expected 0.15.0. Corrected P1 explicitly declares required entry project version 0.15.1. This is a baseline, not a completion marker; P1 targets 0.15.2. Existing checkpoint and PASS rules are unchanged. No manual entry checkpoint or dirty-tree workaround.

1. Sync the corrected stack and runner after checking local changes; verify root and all version pins, reachable history and clean intended tree.
2. Validate stack grammar: `npm run codex:phase:validate -- p15`.
3. Run `npm run codex:phase -- p15`. The runner starts P1 on existing 0.15.1 and owns P1–P7 checkpoints (0.15.2–0.15.8); stop on non-PASS.
4. P8 is the sole final manual connected-browser/local-model closeout (0.15.9). Never use `--closeout`. Report locking-only disposition, stop; Phase 15 stays OPEN.

## Prompt inventory

| Prompt | Responsibility | Version | Route |
| --- | --- | --- | --- |
| [P1](P1-change-lock-authority.txt) | Persistent change lock authority | 0.15.2 | Runner T1 |
| [P2](P2-work-mutation-enforcement.txt) | Enforce change locks across Work mutations | 0.15.3 | Runner T2 |
| [P3](P3-process-sandbox-enforcement.txt) | Enforce locks across Bash and validation processes | 0.15.4 | Runner T2 |
| [P4](P4-additional-mutation-boundaries.txt) | Guard other project mutation routes | 0.15.5 | Runner T2 |
| [P5](P5-explorer-integration.txt) | Native Explorer change-lock controls | 0.15.6 | Runner T1 |
| [P6](P6-native-editor-protection.txt) | Native editor read-only and save protection | 0.15.7 | Runner T2 |
| [P7](P7-integrated-lock-regression.txt) | Integrated change lock security and regression gate | 0.15.8 | Runner T2 |
| [P8](P8-change-lock-qualification-closeout.txt) | Independent change lock qualification closeout | 0.15.9 | Manual T3 |

No subsequent milestones, auto-locking, TDD controller or phase closeout. No implementation or product version change by authoring. Original authoring did not run the validator or qualification. Current P7 recovery and P8 remain pending.
