# p15 — Phase 15 first milestone: File & Folder Change Locks

**AUTHORED ONLY / NOT RUN / NOT QUALIFIED** — 2026-12-01. [Phase 15 plan](../../planning/p15/phase-15-plan.md), [ADR 0061](../../decisions/0061-file-folder-change-locks.md), [FL1–FL9](../../planning/p15/change-lock-qualification-contract.md). Owner selected folder `p15` instead of proposed `p15a`. Source basis `71ce02d10587a1b617b8aa78171ef963a305f50c`, existing version 0.15.1. Phase 15 remains OPEN.

[Assessment](prompt-assessment.md) · [Implementation plan](implementation-plan.md)

## Entry — important runner constraint

The unsliced `p15` runner expects version 0.15.0 before P1 or a real reachable commit with exact subject `0.15.1` and actual terminal PASS receipt for P1. The existing 0.15.1 Explorer fix is not such a checkpoint. Do not downgrade or invent a receipt, edit runner code, or manufacture a dirty tree to bypass preflight.

1. Sync reviewed docs after checking local changes; verify root and all version pins, reachable history and clean intended tree.
2. Validate stack grammar: `npm run codex:phase:validate -- p15`.
3. Manually run [P1](P1-change-lock-authority.txt) in Codex (GPT-6 Sol High) at existing 0.15.1. Only after real PASS and owner inspection, commit **only** intended P1 changes with exact subject `0.15.1` and the actual final response as commit body ending in the single `PHASE_VERDICT: PASS` line. No agent self-commit, fake/empty marker, relabeling prior Explorer fix or failure waiver. If P1 fails, stop and repair/review.
4. With P1's real checkpoint reachable and clean intended tree, run `npm run codex:phase -- p15`. Runner should resume P2; if not, STOP and inspect the actual history/version. It owns P2–P7 checkpoints.
5. P8 is the sole final manual connected-browser/local-model closeout. Never use `--closeout`. Report locking-only disposition, stop; Phase 15 stays OPEN.

## Prompt inventory

| Prompt | Responsibility | Version | Route |
| --- | --- | --- | --- |
| [P1](P1-change-lock-authority.txt) | Persistent change lock authority | 0.15.1 | Manual entry |
| [P2](P2-work-mutation-enforcement.txt) | Enforce change locks across Work mutations | 0.15.2 | Runner T2 |
| [P3](P3-process-sandbox-enforcement.txt) | Enforce locks across Bash and validation processes | 0.15.3 | Runner T2 |
| [P4](P4-additional-mutation-boundaries.txt) | Guard other project mutation routes | 0.15.4 | Runner T2 |
| [P5](P5-explorer-integration.txt) | Native Explorer change-lock controls | 0.15.5 | Runner T1 |
| [P6](P6-native-editor-protection.txt) | Native editor read-only and save protection | 0.15.6 | Runner T2 |
| [P7](P7-integrated-lock-regression.txt) | Integrated change lock security and regression gate | 0.15.7 | Runner T2 |
| [P8](P8-change-lock-qualification-closeout.txt) | Independent change lock qualification closeout | 0.15.8 | Manual T3 |

No subsequent milestones, auto-locking, TDD controller or phase closeout. No implementation or product version change by authoring. Actual local validator, source/dirty checks and all qualification remain to be run.
