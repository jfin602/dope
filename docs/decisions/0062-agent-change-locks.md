# ADR 0062 — Agent Change Locks

**Status:** Owner-approved forward design, 2026-12-01; documentation only. **Phase:** [15 — TDD](../planning/p15/phase-15-plan.md). Supersedes [ADR 0061](0061-file-folder-change-locks.md) for future implementation. [AL1–AL8](../planning/p15/agent-change-lock-qualification-contract.md) define feature qualification. Approval does not implement or qualify source, authorize a Work Run, advance `0.15.7`, or close Phase 15.

## Context and decision

The original goal was to prevent AI agents from changing developer-approved tests, fixtures and configuration. P1–P6 added useful Explorer, registry, agent and validation controls, but the general filesystem-lock design extended into internal persistence, native editor/filesystem services and global process lifecycles. [P7 remains NOT GREEN](../tasks/p15/qualification/P7-integration.md) under that historical contract. The [S1 source audit](../tasks/p15/agent-change-locks/S1-audit-basis.md) identifies removals and indirect mutation routes.

The developer manually sets **Agent Change Locks** on project files and folders in Explorer. AI agents may read locked paths and run authorized tests but may not modify them through file tools, process tools, external tools, candidate application or AI-originated indirect publication. The developer may edit, save, rename or delete those files through ordinary IDE and terminal operations, subject to existing permissions. A lock is not a general OS filesystem permission. No auto-locking.

Keep **Lock Agent Changes** / **Unlock Agent Changes**, right-aligned explicit/inherited Explorer padlocks and a tab padlock as an indicator only. The copy must explain that the agent cannot change the path and the developer can. Do not make the native editor read-only or replace native Theia filesystem and upload services to enforce this feature.

## Authority and Work lifetime

Keep one backend-owned, persistent project-scoped registry, changed only by explicit developer action. Folder locks cover current and future descendants; a child unlock cannot override a locked ancestor. Missing or corrupt established state fails closed for agent effects. Preserve canonical project/path checks, traversal and symlink/hard-link/alias protection, destructive ancestor checks and both endpoints of rename/replace. Check at the actual agent effect boundary and leave protected bytes and relevant metadata unchanged on denial.

At Start Work, bind project identity, lock revision and protected acceptance-input fingerprints to the existing Work session. Reject lock/unlock while Work for that project is active or unresolved. Release the freeze only after its agent processes stop and Work is durably settled, including restart/recovery. Do not hold a filesystem mutex for an interactive run or coordinate arbitrary IDE processes. Developer edits to locked inputs during Work remain possible; detected source drift invalidates the affected candidate or validation basis. Independent validation must compare against the original protected inputs and reject drift.

Retain Pi write/edit enforcement, Direct journals and recovery, Isolated candidate checks, whole-delta promotion preflight, confined Work Bash/validation processes and independent protected-input verification. The agent tool catalog must not expose unrestricted native terminal, filesystem, upload, debugger, SCM or plugin-host mutation routes. Deny opaque filesystem-capable external tools during protected Work unless their effects are bounded and verified; existing read-only observation may remain only when its contained mount and reviewed contract are proven.

For AI-originated Docs application, Prompt Stack publication and Roadmap linked Markdown sync, check the actual project-file target and recovery side files. A review approval does not override an Agent Change Lock. Routine `.dope` state persistence and developer-originated IDE/Roadmap actions are outside this lock. Use existing origin and approval records where possible; ambiguous origin must not become a bypass. Preserve pre-existing grants, source checks, proposal approvals, containment, atomicity and recovery.

## Removal and consequences

Remove Phase 15 guards on Roadmap, Project Mind, Planning, Notes, Chat, History, Agent Store and Software Map internal persistence, plus resulting dependencies and dead tests. Remove native filesystem/upload replacements, native editor read-only enforcement and Phase 15 global terminal/debugger/plugin-host/SCM/background-process lifecycle requirements. Remove unused synchronization and compatibility code, registrations and current instructions under the [alpha clean-removal rule](../PRINCIPLES.md). Verify actual callers and indirect effects before removal; preserve unrelated pre-existing security controls.

The developer can change a locked file during Work, so acceptance depends on explicit drift detection rather than preventing the edit. Agents remain restricted through the existing broker and Work process containment. [AL1–AL8](../planning/p15/agent-change-lock-qualification-contract.md) require exact-source deterministic negatives and a real local-agent TDD fixture before feature qualification. Phase 15 stays OPEN regardless of that feature result. Revisit this decision if a new model-callable tool can reach an unguarded project-file effect.
