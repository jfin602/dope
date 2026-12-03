# Phase 15 — Test-Driven Development (TDD)

> **2026-12-03 OWNER FORWARD ROUTE:** [ADR 0064](../../decisions/0064-guided-agent-execution.md) / [GA1–GA8](guided-agent-contract.md) approved; [p15b](../../tasks/p15b/README.md) assessed/planned/authored as runner continuation from 0.15.7, targets 0.15.8–0.15.16. P1–P8 runner, P9 sole quick manual closeout, separate owner Run. Preserve historical locking mandatory stop and [S5-R2 scoped disposition](../../tasks/p15/agent-change-locks/qualification/S5-R2-final.md), original P7 NOT GREEN and all step-injection evidence. This is a subsequent owner-selected milestone, not rerun or Phase 15 closeout. No version advance, benchmark, Gate or Run by authoring. Older dated scope below remains historical to locking campaign.

**Owner-approved forward scope, 2026-12-01. Status: OPEN; Agent Change Locks not qualified.** Original P1–P6 source exists at `0.15.7`; [P7 is NOT GREEN](../../tasks/p15/qualification/P7-integration.md) under the superseded global-lock contract. [S2](../../tasks/p15/agent-change-locks/qualification/S2-agent-authority.md) ran uncommitted and is NOT GREEN; [S2-R1](../../tasks/p15/agent-change-locks/S2-R1-roadmap-origin-recovery.txt) is the next manual repair. S3 waits for S2 PASS.

The objective is dependable agent implementation against developer-approved acceptance requirements. Determine the rest of the phase through actual use after the initial milestone; do not predefine the complete TDD architecture.

## Entry and version

Preserve the historical [0.15.0 baseline](baseline.md), Phase 14 owner disposition and original `0.15.1` P1 entry. The current repair entry is uncommitted `0.15.7` at local `0fbc4684` plus owner dirty work; verify actual HEAD, dirty state and coherent manifests before S2-R1. Do not rewrite historical checkpoints or advance version during S2-R1–S5.

## Forward milestone — Agent Change Locks

Implement only [ADR 0062](../../decisions/0062-agent-change-locks.md), independently qualify it against [AL1–AL8](agent-change-lock-qualification-contract.md), and stop. A developer manually locks tests, fixtures or configuration via Explorer. AI-originated mutations are denied through the existing broker, Work containment, promotion and indirect publisher boundaries; ordinary developer/IDE operations remain available. The old [ADR 0061](../../decisions/0061-file-folder-change-locks.md) / [FL1–FL9](change-lock-qualification-contract.md) remain historical P1–P7 requirements.

S1 source audit is complete. Use the manual, sequential [S2-R1–S5 route](../../tasks/p15/agent-change-locks/README.md), focused checks and one independent manual qualification closeout. A deliberate Run is separate from prompt authoring. No auto-run or phase advancement.

## Mandatory stop

Upon terminal locking qualification, record exact source, version, test results, live observations and gaps. Stop execution and return control to the developer. A successful result qualifies only locking. Phase 15 remains OPEN; no full TDD Green, no phase closeout, no next milestone or Phase 16 activation, even on success. A failed security or behavior gate stops progression; preserve actual evidence.

## Deferred / unassigned

No auto-locking, dedicated test-authoring agent, TDD orchestration controller, automatic repair loops, new testing framework, Pi Sitter integration or PlayCanvas development in this campaign. Subsequent testing and scope decisions belong to the owner. Living Software Knowledge Model remains unassigned future work. Historical Phase 14 and earlier technical gaps remain intact.
