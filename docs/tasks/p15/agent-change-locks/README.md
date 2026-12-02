# Phase 15 recovery stack — Agent Change Locks

**CURRENT 2026-12-02 ROUTE:** [S5-R2](qualification/S5-R2-final.md) passed its exact-source gates and independent connected-browser real-Pi AL6 replay. **S5 recovery complete / feature-only GREEN under the 2026-12-02 owner-narrowed blocker scope.** The original [S5](qualification/S5-final.md) and [S5-R1](qualification/S5-R1-final.md) reports remain dated **NOT GREEN** history, including S5-R1's generic interrupted-after-restart outcome. [S5-D1](qualification/S5-D1-source-drift-outcome-diagnosis.md) remains the prior read-only diagnosis. The owner removed native Electron inspection, guarded Docs/Prompt Stack/Roadmap destinations, and ordinary upload from the forward blocker list; their S5-R1 observations were not replayed. P7 remains NOT GREEN. No version change, product Roadmap Gate award or Phase 15 closeout follows.

**HISTORICAL 2026-12-01 AUTHORING STATE:** S2 was NOT GREEN and S2-R1 was authored but unrun at entry HEAD `0fbc4684` / `0.15.7`, with uncommitted S2 implementation and the owner's existing dirty deletions. [S1](S1-audit-basis.md) records the completed owner-supplied read-only source audit; it is not a product qualification receipt. Original [P7 NOT GREEN](../qualification/P7-integration.md), P1–P6 reports and root P*.txt prompts remain historical evidence. Phase 15 stays OPEN.

The owner narrowed File & Folder Change Locks to **Agent Change Locks**: restrict AI-initiated project-file mutations while ordinary developer and IDE operations remain available. The accepted [ADR 0062](../../../decisions/0062-agent-change-locks.md) and [AL1–AL8 contract](../../../planning/p15/agent-change-lock-qualification-contract.md) are authoritative after the [documentation review](docs-review-2026-12-01.md). The [proposal](contract-proposal.md) remains the review basis. ADR 0061 and FL1–FL9 remain historical. S2's original NOT GREEN and its later [S2-R1 PASS](qualification/S2-R1-roadmap-origin-recovery.md) are distinct historical results.

The [S2 report](qualification/S2-agent-authority.md) preserves its initial BLOCKED entry and subsequent manual NOT GREEN retry. The [S2-R1 prompt](S2-R1-roadmap-origin-recovery.txt) addressed its Roadmap origin and validation-test blockers; its separate PASS report cleared S3's entry. Later [S3](qualification/S3-ui-work.md), [S4-R1](qualification/S4-R1-integrated-closeout.md) and [S5](qualification/S5-final.md) reports retain their own source and verdicts.

| Step | Responsibility | Route |
| --- | --- | --- |
| S1 | Source audit and removal inventory | Completed read-only; owner-supplied audit recap |
| [S2](S2-agent-authority.txt) | Consolidate agent-only authority and indirect write checks | Manual T2, NOT GREEN |
| [S2-R1](S2-R1-roadmap-origin-recovery.txt) | Durable Roadmap origin, validation test and S2 repair qualification | Manual T2, PASS in separate report |
| [S3](S3-explorer-editor-work.txt) | Simplify Explorer, editor indicator and fixed Work lifecycle | Manual T2, PASS in separate report |
| [S4](S4-integrated-regression.txt) | Integrated AL1–AL7 security and clean-removal gate | Manual T2, S4-R1 PASS on recorded source |
| [S5](S5-manual-qualification.txt) | Real local-agent TDD fixture and AL1–AL8 disposition | Independent manual T3, NOT GREEN |
| [S5-R1](S5-R1-recovery-and-final-qualification.txt) | Repair S5 blockers and independently requalify AL1–AL8 | Manual T3, NOT GREEN on recorded source |
| [S5-D1](S5-D1-source-drift-outcome-diagnosis.txt) | Diagnose the saved source-drift run outcome without changing source or fixture | Manual read-only diagnosis, confirmed cause in separate report |
| [S5-R2](S5-R2-source-drift-outcome-recovery.txt) | Repair terminal source-drift attribution and requalify the narrowed S5 gate | Manual T3, [PASS](qualification/S5-R2-final.md) under owner-narrowed scope |

The S2-R1 → S5-R2 sequence above records completed progression on each step's source and scope. Do not invoke `codex:phase`, resume P7 recovery, run the old R2/R3 or P8, or treat S5-R2 as a phase closeout. Product version stays `0.15.7` throughout this stack; any later version/checkpoint requires a separate owner decision. Leave implementation changes uncommitted for review. S5-R1 remains feature-only qualification history with its original NOT GREEN verdict; S5-R2's recovery PASS cannot close Phase 15 or advance TDD scope.

The essential split is origin and effect: remove locks on routine `.dope` state and developer IDE actions, but check an AI-originated proposal at every actual project-file write, including Roadmap linked Markdown, Docs application, prompt publication and recovery. Preserve existing grants, source checks, sandboxing, review approvals, journals and historical evidence. No feature flag, compatibility branch, second registry or native process framework.
