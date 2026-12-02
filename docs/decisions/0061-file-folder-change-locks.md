# ADR 0061 — File & Folder Change Locks

**Status:** Historical owner-approved design, superseded for forward work by [ADR 0062 — Agent Change Locks](0062-agent-change-locks.md) on 2026-12-01. **Phase:** [15 — TDD](../planning/p15/phase-15-plan.md). This original contract governed P1–P7 and its [P7 NOT GREEN](../tasks/p15/qualification/P7-integration.md) evidence; the text below is preserved for that history.

## Decision

Provide general-purpose manual change protection for project files and folders, including acceptance tests, fixtures and test configuration. Read/search and execution remain available only as already authorized; the lock denies mutation, not observation. No automatic locking.

Use the existing Explorer context menu with **Lock Changes** / **Unlock Changes**, far-right padlocks without disturbing filenames, icons or alignment, and distinct explicit/inherited state using existing semantic theme tokens. Locked editor tabs show a padlock and ordinary editing/saving is read-only until unlocked. Preserve native Theia editor and Explorer behavior, keyboard accessibility and normal/narrow layout. An inherited lock cannot be removed by unlocking a child; explicit child locks survive parent unlock. Folder protection includes all current and future descendants and creation underneath.

## Authority and lifetime

One backend-owned persistent project-scoped registry, shared by existing mutation owners; no competing permission system. Only explicit developer interaction may change it; agent tools and processes cannot mutate it. Restore across restarts/project reopening and isolate project identities. Missing or corrupt previously established state fails closed rather than silently losing protection. Lock state supplements, never grants or overrides, existing consent, source and grant checks.

Resolve canonical project identity and paths safely. Check source and destination for rename/move/replace, ancestor destructive operations, creation, deletion, write/edit and alternate aliases including traversal, symlinks and hard links. Serialize policy changes with mutations and protect against TOCTOU. A lock is effective only after conflicting in-flight operations are safely resolved; stale grants cannot bypass it. Stop or isolate active processes before reporting a newly applied lock effective if their view cannot be updated safely. A rejected operation leaves protected content and relevant metadata unchanged and returns a concise attributable denial (e.g. CHANGE_LOCKED with path), with existing receipt semantics.

## Enforcement

Integrate with existing Pi write/edit and Work authority, Direct journals/recovery, Isolated candidate mutations and promotion, existing IDE mutations, guarded documentation and stack publishers and any other applicable mutation path. A reviewed candidate or user approval of a proposal does not override a lock. No raw or alternate tool fallback. Confined Bash and validation processes must enforce protection at the actual filesystem/process boundary, including disposable snapshots used for test execution; preserve ADR 0060 OS containment, and verify protected test/configuration inputs independently. External MCP or other opaque filesystem-capable operations must fail closed if they cannot enforce locks across all effects; a supplied-path check alone is insufficient. Preserve authorized unlocked work and existing grant/catalog restrictions, source verification, safe recovery and independent validation. Do not claim protection against arbitrary external OS processes outside Dope's controlled authority.

## Qualification

[FL1–FL9](../planning/p15/change-lock-qualification-contract.md) require deterministic adversarial checks and actual connected GUI/local-agent proof on final source. No cooperative-model-only safety claim, no auto-locking, no separate TDD subsystem. Locking qualification is not a phase closeout.
