# Agent Change Locks — documentation review, 2026-12-01

**Disposition: APPROVED FOR FORWARD DOCUMENTATION.** The owner requested `/docs-review to unblock s2 now` after supplying the S1 audit recap and Agent Change Locks redesign. This review applies that decision to [ADR 0062](../../../decisions/0062-agent-change-locks.md), [AL1–AL8](../../../planning/p15/agent-change-lock-qualification-contract.md), the [Phase 15 plan](../../../planning/p15/phase-15-plan.md) and forward routing. It does not record a native Dope Chat approval-card transaction.

## Reviewed change

- Supersede the general File & Folder Change Locks design and FL1–FL9 for future work. Keep [ADR 0061](../../../decisions/0061-file-folder-change-locks.md), [FL1–FL9](../../../planning/p15/change-lock-qualification-contract.md) and [P7 NOT GREEN](../qualification/P7-integration.md) as historical exact-source evidence.
- Protect developer-locked paths against AI-originated effects through agent tools, confined Work processes, external tools, Direct/Isolated Work and promotion. Guard AI-originated Docs, Prompt Stack and Roadmap linked-file writes at their actual project-file destinations; deny ambiguous or opaque routes until proved safe.
- Keep Explorer controls, padlocks, project-scoped persistence, recursive/path safety and independent original-input verification. Permit ordinary developer editor/save/upload/terminal and internal IDE persistence. Remove Phase 15 native filesystem/editor protection and global process lifecycle rules under alpha clean removal.
- Freeze the lock revision and protected input fingerprints at Start Work; reject lock changes until Work and its agent processes settle. Developer edits to locked tests during Work trigger source-drift invalidation.

## Basis and limits

Review basis: [owner-supplied S1 audit](S1-audit-basis.md) and [contract proposal](contract-proposal.md), compared with pre-locking `1a5c1586` / `0.15.1`. Local entry at review: `0fbc4684` / `0.15.7`, with existing owner dirty recovery-doc deletions preserved. The S1 audit is a removal inventory, not proof of implemented safety. S2 must trace actual AI-triggered indirect callers before deleting guards; S4 must prove no alternate/native service escape on final source.

**S2 documentation prerequisite is satisfied.** The prior [S2 BLOCKED entry](qualification/S2-agent-authority.md) remains its historical result; no implementation was run. A separate deliberate manual S2 Run with new evidence is required. No product code, version, P7 verdict, Roadmap Gate or Phase 15 state changes by this review. The feature is unqualified and Phase 15 remains OPEN.
