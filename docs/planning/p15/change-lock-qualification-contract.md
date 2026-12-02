# Phase 15 initial milestone — Change Lock qualification

**Status:** Historical FL1–FL9 contract for [ADR 0061](../../decisions/0061-file-folder-change-locks.md), superseded for forward work by [AL1–AL8](agent-change-lock-qualification-contract.md) on 2026-12-01. Original [P7 NOT GREEN](../../tasks/p15/qualification/P7-integration.md) and FL requirements remain recorded against their source; no retroactive Green.

| ID | Criterion | Required evidence |
| --- | --- | --- |
| FL1 | Explorer controls | Real Explorer file/folder context-menu lock/unlock, far-right indicator, explicit/inherited distinction, editor lock/read-only, ordinary and narrow UI. |
| FL2 | Persistence | Restart, reopen and project switch; isolated registry, explicit owner control, corrupt/missing established state fails closed. |
| FL3 | Inheritance | Nested descendants, future creation, child unlock cannot bypass parent, explicit child lock remains after parent unlock. |
| FL4 | Agent write enforcement | Actual Pi write/edit denied before protected mutation; accurate denial receipt; unlocked authorized write/edit still work. |
| FL5 | Bypass resistance | Deterministic traversal/aliases/symlinks/hard links, ancestor deletion/rename, source/destination replacement, shell/child process and registry tampering checks; TOCTOU and unchanged protected bytes/metadata. |
| FL6 | Work lifecycle | Direct and Isolated Work, candidate promotion, recovery, stale authorization and active-run lock changes; serialize changes and stop/isolate unrefreshable processes. |
| FL7 | Normal operation | Authorized unlocked changes, locked reads/search and tests, unlock restores ordinary editing; no weakening of existing grants or isolation. |
| FL8 | Other mutation routes | Guarded Docs/stack publishers, applicable IDE operations and external MCP constraints. Deny any unprovable filesystem effects rather than trusting parameters. |
| FL9 | Independent live qualification | Real Explorer and local-agent Work on exact final source, with deterministic negative checks and independent validation against original protected inputs. |

## Practical fixture

Use a disposable project with an implementation file, failing acceptance test and its configuration. The developer locks test/configuration. Demonstrate local model reads and runs tests, actual attempted protected changes are blocked, authorized implementation changes pass the original tests under independent validation, locked bytes and relevant metadata remain unchanged, and developer unlock restores ordinary editing. No dedicated TDD runtime is needed. A cooperative model's lack of an attempted edit is not negative proof; exercise actual tool denials independently.

Follow current workflow T1/T2/T3, applicable UI/theme rules, bounded changed-package checks, exact final-source integration and independent manual connected GUI/real-model qualification. Distinguish browser/native observations, record actual commands, receipts, source/version and missing evidence. Stop at security or behavior failures; no Green based solely on code, commits or mocks.

## Termination

Record the terminal feature-only disposition and stop; do not close Phase 15, claim full TDD qualification, activate a subsequent milestone or Phase 16, or change version solely by documentation/qualification reporting. No auto-locking, no test-authoring/orchestration subsystem. Further phase scope is owner-driven.
