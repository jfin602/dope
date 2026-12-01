# P3 — Bash and validation process change-lock enforcement

**Result:** PASS for P3 process containment and focused checks. This is a process-boundary result only. Phase 15 and FL1–FL9 remain open.

## Source and scope

- Pre-task HEAD: `34bfc85d123669aa167e7408ed411196bd56be5d`; entry tree clean. P2 has an actual PASS report in `P2-work.md`. Changes remain uncommitted for the phase runner.
- Root and package manifests, internal pins, and `packages/pi-runtime/package-lock.json` now say `0.15.4`. Dependencies and the absent root lockfile were unchanged.
- Tests used disposable projects, candidates and scratch copies. No owner project, live Work session or Git checkpoint was mutated.

## Implementation

- Bash investigate retains its read-only mount. When any project lock exists, Bash test/build and independent validation mount the entire disposable project snapshot read-only. `/tmp` remains writable for authorized test and build output. A writable ancestor cannot rename or replace a protected input. No writable canonical Bash view or fallback was added.
- Original protected files and directories are independently captured before execution and compared with the disposable view. Hash, type and mode are checked; original inode, device, modification time and change time are checked afterward. Ordinary read access time is excluded. Missing, symlinked or hard-linked protected inputs fail closed.
- The backend lock authority holds a process lease from policy read through process termination and postchecks. A lock change aborts active Bash/validation process groups and waits for lease release before publishing the new revision. If termination or a cross-process lease cannot be resolved within the bounded wait, the lock operation fails rather than reporting an effective lock. Bash emits `CHANGE_LOCKED` on a lock-triggered cancellation; validation records a cancelled result.
- Existing private-path masks, network namespace, timeouts, bounded receipts and source/grant checks remain. Bubblewrap drops capabilities; real remount and nested user/mount namespace attempts were denied. Validation captures Node stdout/stderr through private regular files before applying its existing bounded receipt sanitization, because Node 24 async pipe output was lost in this namespace.

## Verification on implementation source

- `corepack yarn workspace @dope/agent-core build` — PASS.
- `corepack yarn workspace @dope/theia-extension build` — PASS.
- `XDG_CONFIG_HOME=/tmp/dope-p15-p3-config node --test --test-isolation=none test/unit/local-tool-sandbox.test.ts test/unit/candidate-validation.test.ts` — PASS, 16/16 on final implementation source.
- `XDG_CONFIG_HOME=/tmp/dope-p15-p3-config node --test --test-isolation=none test/unit/local-tool-broker-bash.test.ts` — PASS. A first retry missed its slow scratch-copy readiness marker; increasing the bounded wait to 15 seconds passed without changing containment.
- `git diff --check` and coherent `0.15.4` manifest/internal-lockfile scan — PASS.
- Real Linux x86-64 `/usr/bin/unshare` and `/usr/bin/bwrap` namespaces were available. The host container denies socket creation, so an in-sandbox loopback positive could not be observed; external connection denial and all private path checks passed. No socket access was added.

The real negatives covered overwrite, delete, rename, parent replacement, new descendants, symlink and hard-link aliases, child shell effects, remount and nested mount attempts. Positive reads, a Node test against protected input, and separate `/tmp` output passed. Locked project snapshots require test/build commands to place generated output outside `/work`; in-tree output is denied by design.

No browser or local-model qualification was attempted; P8 owns that independent closeout. This report does not award a whole-phase or product Gate Green.
