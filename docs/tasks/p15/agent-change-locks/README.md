# Phase 15 recovery stack — Agent Change Locks

**FORWARD DOCS APPROVED; S2 NOT GREEN; S2-R1 REPAIR AUTHORED, NOT RUN — 2026-12-01.** Entry HEAD is local `0fbc4684` / `0.15.7` with uncommitted S2 implementation and the owner's existing dirty deletions. [S1](S1-audit-basis.md) records the completed owner-supplied read-only source audit; it is not a product qualification receipt. Original [P7 NOT GREEN](../qualification/P7-integration.md), P1–P6 reports and root P*.txt prompts remain historical evidence. Phase 15 stays OPEN.

The owner narrowed File & Folder Change Locks to **Agent Change Locks**: restrict AI-initiated project-file mutations while ordinary developer and IDE operations remain available. The accepted [ADR 0062](../../../decisions/0062-agent-change-locks.md) and [AL1–AL8 contract](../../../planning/p15/agent-change-lock-qualification-contract.md) are authoritative after the [documentation review](docs-review-2026-12-01.md). The [proposal](contract-proposal.md) remains the review basis. ADR 0061 and FL1–FL9 remain historical. S2 ran after docs approval and remains NOT GREEN; S2-R1 is the next manual repair.

The [S2 report](qualification/S2-agent-authority.md) preserves its initial BLOCKED entry and subsequent manual NOT GREEN retry. The current [S2-R1 repair prompt](S2-R1-roadmap-origin-recovery.txt) addresses its Roadmap origin and validation-test blockers. Keep the earlier report as exact-source evidence; S2-R1 writes a separate result and must PASS before S3.

| Step | Responsibility | Route |
| --- | --- | --- |
| S1 | Source audit and removal inventory | Completed read-only; owner-supplied audit recap |
| [S2](S2-agent-authority.txt) | Consolidate agent-only authority and indirect write checks | Manual T2, NOT GREEN |
| [S2-R1](S2-R1-roadmap-origin-recovery.txt) | Durable Roadmap origin, validation test and S2 repair qualification | Manual T2, next; do not auto-run |
| [S3](S3-explorer-editor-work.txt) | Simplify Explorer, editor indicator and fixed Work lifecycle | Manual T2, after S2 PASS |
| [S4](S4-integrated-regression.txt) | Integrated AL1–AL7 security and clean-removal gate | Manual dedicated T2, after S3 PASS |
| [S5](S5-manual-qualification.txt) | Real local-agent TDD fixture and AL1–AL8 disposition | Independent manual T3, after S4 PASS |

Run S2-R1 deliberately next, then S3–S5 manually and sequentially only after each prior PASS. Do not invoke `codex:phase`, resume P7 recovery, run the old R2/R3 or P8, or treat prompt authoring as a Run. Product version stays `0.15.7` throughout this stack; any later version/checkpoint requires a separate owner decision. Leave implementation changes uncommitted for review. Stop on a material security, behavior or evidence blocker. S5 is the only final live qualification; it cannot close Phase 15 or advance TDD scope.

The essential split is origin and effect: remove locks on routine `.dope` state and developer IDE actions, but check an AI-originated proposal at every actual project-file write, including Roadmap linked Markdown, Docs application, prompt publication and recovery. Preserve existing grants, source checks, sandboxing, review approvals, journals and historical evidence. No feature flag, compatibility branch, second registry or native process framework.
