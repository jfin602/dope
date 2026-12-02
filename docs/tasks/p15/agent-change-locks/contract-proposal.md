# Proposed replacement contract — Agent Change Locks

**REVIEW BASIS, ACCEPTED 2026-12-01.** This proposal informed [ADR 0062](../../../decisions/0062-agent-change-locks.md) and the authoritative [AL1–AL8 contract](../../../planning/p15/agent-change-lock-qualification-contract.md), which supersede [ADR 0061](../../../decisions/0061-file-folder-change-locks.md) and [FL1–FL9](../../../planning/p15/change-lock-qualification-contract.md) for forward work. See the [documentation review](docs-review-2026-12-01.md). The proposal below is retained for comparison; follow the accepted documents for implementation. Do not rewrite historical P1–P7 reports or executed prompts.

## Boundary

The developer may read, edit, delete and rename project files through the normal IDE and terminal. An AI agent may read locked files and run approved tests, but may not change locked files or folders by file tool, process tool, external tool, candidate promotion or an AI-originated indirect publisher. Existing permission, grant, source, review and sandbox checks continue to apply. The lock is not a general filesystem permission and does not constrain arbitrary external OS processes.

Explorer supplies **Lock Agent Changes** / **Unlock Agent Changes**, right-aligned padlocks and clear explicit/inherited state. The icon says “AI agents cannot change this file or folder; you can.” An editor tab may show the same indicator without setting the editor read-only or blocking a developer save. Only explicit developer control changes the persistent project-scoped registry. Folder locks cover current and future descendants; a child unlock cannot override a locked ancestor. Missing or corrupt established state fails closed for agent effects.

## Work policy

At Start Work, bind the project identity, lock revision and protected input fingerprints to the existing Work session. While any Work in that project is active or unresolved, reject lock/unlock and explain how to finish, stop or recover Work first. Do not hold a filesystem mutex across a whole interactive run. Release the freeze only after the relevant agent processes have stopped and the Work lifecycle is durably settled; restart/recovery must not silently clear it. If a developer changes a protected input through an ordinary IDE path, source drift invalidates the affected candidate or validation basis. Independent final validation must use the original protected acceptance inputs and must reject drift. Reads and tests remain available under existing authority.

Check agent write/edit at the effect boundary, both rename endpoints and destructive ancestors, path traversal, symlinks, hard links and aliases. Preserve Direct journal/recovery checks, Isolated candidate checks, whole-delta preflight before promotion, and confined Bash/validation processes. Agent process containment covers Dope's Work processes, not global IDE terminal/debugger/plugin-host/SCM/background lifecycles. Prove the agent tool catalog cannot invoke an unrestricted native service. If an external AI tool's filesystem effects cannot be bounded or verified, deny that capability during protected Work. Existing read-only MCP observation may remain available if its contained mount and reviewed contract are verified.

For AI-originated Docs, Prompt Stack and Roadmap proposals, check each actual project-file destination and recovery side file through the effect. Routine internal `.dope` persistence and developer-originated Roadmap or IDE operations are not lock targets. Use existing origin/approval records where possible; an ambiguous origin must not create a bypass. Do not add a general-purpose origin framework merely to preserve the old global guard.

## Replacement qualification

| Gate | Requirement |
| --- | --- |
| AL1 | Developer Explorer file/folder lock and unlock, explicit/inherited indicator and clear scope copy. |
| AL2 | Persistent project-scoped state, recursive current/future descendants and safe corrupt-state behavior for agent effects. |
| AL3 | Actual agent write/edit denial, source/destination/ancestor and traversal/alias negatives, unchanged protected bytes. |
| AL4 | Agent Bash/validation containment and external/alternate-tool denial or proven read-only operation; no native-service escape. |
| AL5 | Direct and Isolated Work, recovery and whole-candidate promotion respect frozen locks. |
| AL6 | Original protected acceptance inputs independently verified; developer edits during Work cause source-drift invalidation. |
| AL7 | Ordinary developer editor, upload, terminal and internal IDE operations work; existing proposal approvals and agent grants remain intact. |
| AL8 | Real local-agent TDD fixture with protected failing test/config, allowed implementation edit, actual denial and independent passing validation on exact final source. |

Qualification is feature-only. No P7 or whole-phase Green follows from this reviewed proposal, its approval, source builds or synthetic tests. Phase 15 remains OPEN after a terminal AL1–AL8 disposition.
