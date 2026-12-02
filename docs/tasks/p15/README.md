# p15 — Phase 15 Agent Change Locks

**P7 AND S2 NOT GREEN / S2-R1 REPAIR AUTHORED / FEATURE NOT QUALIFIED** — 2026-12-01. [Phase 15 plan](../../planning/p15/phase-15-plan.md), [ADR 0062](../../decisions/0062-agent-change-locks.md), [AL1–AL8](../../planning/p15/agent-change-lock-qualification-contract.md), [S2 report](agent-change-locks/qualification/S2-agent-authority.md) and [S2-R1 prompt](agent-change-locks/S2-R1-roadmap-origin-recovery.txt). Current local product version is `0.15.7`; Phase 15 remains OPEN. Original [ADR 0061](../../decisions/0061-file-folder-change-locks.md)/[FL1–FL9](../../planning/p15/change-lock-qualification-contract.md) remain historical P1–P7 authority.

[Assessment](prompt-assessment.md) · [Implementation plan](implementation-plan.md)

## Current route — S1 audit, then S2–S5 (2026-12-01)

The owner-supplied S1 source audit found that Phase 15's global filesystem protection exceeds the TDD objective. [Agent Change Locks stack](agent-change-locks/README.md) narrows protection to AI-initiated effects, keeps Explorer indicators, agent tools/processes, promotion and original-test verification, and restores ordinary developer/IDE writes. [ADR 0062](../../decisions/0062-agent-change-locks.md) and [AL1–AL8](../../planning/p15/agent-change-lock-qualification-contract.md) are accepted forward docs. S2 ran after approval and remains NOT GREEN; [S2-R1](agent-change-locks/S2-R1-roadmap-origin-recovery.txt) is the next manual repair, and S3 remains blocked until S2 PASS. The old R2/R3 route is abandoned; its deleted local files remain the owner's dirty work.

## Historical P7 recovery routing — NOT GREEN

P1–P6 reached 0.15.7 with scoped evidence; [P7 integration](qualification/P7-integration.md) is NOT GREEN, with repaired store bypasses and unresolved native process effects under the original global contract. Remote review source `5595ca280b41113b95d1dcba9026c8040f4b4df2`; verify local changes. The prior R1/R2/R3 recovery route was authored but is now superseded by Agent Change Locks. Its local files are deleted in the owner's working tree. Original root P*.txt and failure evidence remain history; do not run them as the new route.

## Historical entry — direct runner from 0.15.1

The initial unexecuted stack stopped at clean preflight (owner terminal report, 2026-12-01): no prompts ran because the unsliced runner expected 0.15.0. Corrected P1 explicitly declares required entry project version 0.15.1. This is a baseline, not a completion marker; P1 targets 0.15.2. Existing checkpoint and PASS rules are unchanged. No manual entry checkpoint or dirty-tree workaround.

The following original runner instructions and prompt inventory are historical. Do not use them for Agent Change Locks.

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

No subsequent milestones, auto-locking, TDD controller or phase closeout. No implementation or product version change by this authoring. Original runner/P7/P8 instructions are superseded for forward execution; their recorded source and evidence remain historical.
