# P2 — Work mutation change-lock enforcement

**Result:** PASS for P2 Work mutation boundaries and focused checks. This is a Work-boundary result only; Phase 15 and FL1–FL9 remain open.

## Source and scope

- Pre-task HEAD: `5e90e5733d29fe79bb491d40c6695611114e9f27`. Entry tree clean. P1's `P1-authority.md` records an actual PASS at coherent `0.15.2` and supplies the backend policy and filesystem mutex.
- Implementation is uncommitted for the phase runner. Product manifests, internal pins, and `packages/pi-runtime/package-lock.json` now say `0.15.3`; dependencies and the absent root lockfile were unchanged.
- No owner project or live Work run was mutated. Tests used disposable project and candidate fixtures. No feature control or model lock-mutation tool was exposed.

## Implementation

- Direct journal create/modify holds P1 `withMutation` through the journaled canonical effect. Selective revert holds the same policy across restoration and parent cleanup, checks the full requested set, and gives explicit unlock/owner recovery guidance on a lock conflict.
- Isolated Pi write/edit checks the canonical project's current policy while the sandboxed candidate operation runs. The writer rejects hard-linked targets and rechecks its open directory chain immediately before replacement. Authorized reads remain available.
- Candidate promotion parses and freezes the complete delta, checks every affected path (both endpoints for a rename) under one policy guard, and holds that guard through all file applications. A lock added after candidate creation prevents partial promotion. Promotion's existing source, grant, path and descriptor checks remain in force; file targets with multiple hard links are rejected.
- Pi file results return terminal `CHANGE_LOCKED: <path>` denial and an attributable `CHANGE_LOCKED` observation. Review and automatic promotion outcomes carry lock denial instead of reporting a generic apply failure.

## Verification

- `corepack yarn workspace @dope/agent-core build` — PASS after final source edits.
- `corepack yarn workspace @dope/theia-extension build` — PASS after its source edits.
- `XDG_CONFIG_HOME=/tmp/dope-p15-focused-config node --test --test-concurrency=1 test/unit/direct-work-journal.test.ts test/unit/isolated-file-operations.test.ts test/unit/agent-execution-workspace.test.ts` — PASS, three suites after final source build.
- `XDG_CONFIG_HOME=/tmp/dope-p15-focused-config node test/unit/pi-work-execution.test.ts` — PASS, 25/25 after final source build.
- `XDG_CONFIG_HOME=/tmp/dope-p15-focused-config node --test test/unit/pi-work-execution.test.ts` — PASS in the child-process test runner after final source build.
- Tests exercise locked and allowed Pi reads/writes, inherited creation, same-grant post-candidate lock, whole-candidate no-partial-apply, Direct edit/restore, a lock racing an in-flight journal effect, hard-link alias denial, and unchanged protected bytes/inode/link count/timestamps.
- An initial run without `XDG_CONFIG_HOME` could not create P1's registry in this sandbox's read-only home. A combined child-process test invocation later had an opaque Pi file-level failure; the same Pi suite passed 25/25 when run directly. This is test-harness evidence, not a product Work denial.

P3 process containment, P4 additional mutation routes, UI/editor protection and live qualification remain separate gates. This report awards no FL or whole-phase Green.
