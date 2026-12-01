# P1 — Persistent change lock authority

**Result:** PASS for P1's backend authority and focused checks. This is not FL1–FL9 feature qualification. Phase 15 remains OPEN. P2–P8 have not run.

## Source and preflight

- Entry HEAD: `2dc5db4aed1fc5ffd8e4ff136897e894e8269125` (`fix: start p15 runner at explicit 0.15.1 entry`). Working tree was clean at entry; no earlier p15 qualification reports or completed locking prompts were present. The earlier Explorer fix is not a lock checkpoint.
- Root, app and package manifests and the existing `packages/pi-runtime/package-lock.json` held coherent `0.15.1` at entry. P1 changes those versions and internal pins to `0.15.2`. No dependency changes or root lockfile.
- Read BOOT/AGENTS current routers, workflow, Phase 15 plan, ADR 0061, FL1–FL9, p15 README/plan, and inspected `AgentStore`, Direct journal, execution workspace, MCP user-state storage and Theia backend composition. `AgentStore` and Direct journals use protected in-project `.dope/agent` state. The new registry lives outside the project, in the OS-user Dope config directory. Work mutation wiring remains for P2 onward.

## Decisions and implementation

- `ChangeLockAuthority` owns one registry per canonical project path in user-state storage. The registry records a hash of canonical path plus device/inode; replacing a project at the same path fails closed on identity mismatch. Distinct worktree paths have distinct registries. A project overlapping the authority's storage is rejected.
- The initialization marker precedes an atomic, synced registry replacement. A missing registry after establishment, missing/corrupt marker, corrupt/unsupported registry, unsafe file or stale mutex fails closed. The marker and state are inaccessible through ordinary project-relative agent operations. No automatic reset or recovery rewrites state.
- Explicit path locks are persisted with monotonic revision and stale-revision rejection. Ancestor locks apply to current and future descendants; an explicit child survives parent unlock. Path components are checked without following symlinks. Relative traversal, root aliases, symlinks, hard-link inode aliases, affected ancestors and both supplied mutation endpoints are rejected as appropriate.
- One filesystem mutex serializes policy changes with `withMutation` callbacks. Later mutation owners must hold the callback through each actual effect and provide all affected paths. Empty path lists fail closed. A stale mutex requires inspection rather than unsafe automatic takeover. `setExplicit` is available only as backend code for a later trusted developer control; no RPC, model tool or usable UI was exposed in P1. Theia backend composition binds a singleton.

## Validation and evidence

- `corepack yarn workspace @dope/agent-core build` — PASS.
- `node --test test/unit/change-lock-authority.test.ts` — PASS. Focused cases cover project identity and replacement, restart, independent registries, inherited and explicit locks, creation, source/destination, sibling and ancestor matching, hard links, path aliases, corrupt/missing established state, serialized effects and concurrent revision rejection.
- `./node_modules/.bin/tsc -p packages/theia-extension --noEmit` — PASS.
- Version scan across 15 product manifests/lock metadata — all `0.15.2`; root `package-lock.json` absent. `git diff --check` — PASS.
- An initial focused run exposed a hard-link alias through a locked directory. The guard was extended to compare descendant inodes, and the final focused run passed. No owner-project files were mutated; tests used temporary fixtures.

P1 does not assert effective protection at Work, shell, IDE or publisher effect boundaries. Those are later prompts, and the feature must remain unavailable to users until they are guarded and qualified.
