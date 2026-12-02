# P15 P7-R2 — native process change-lock boundary

**Disposition: NOT GREEN.** No process-boundary implementation was installed. This is a source-bound stop at a material lifecycle and assembly blocker, not an R2 PASS, P7 qualification, or Phase 15 closeout.

## Entry and source

- Inspected local `main` HEAD `775d7b22f92eb23fa2d48ffc087f22434d848095`, product version `0.15.7`. The pasted review basis `5595ca280b41113b95d1dcba9026c8040f4b4df2` is not local HEAD. Before this report, owner changes were the modified `R2-process-boundary-enforcement.txt` and `R1-process-inventory.md`, plus untracked `R1b-process-inventory-closeout.txt`. They were not reset, overwritten, or staged.
- Read BOOT, workflow, ADR 0061, Phase 15 plan, FL1–FL9, the original P7 prompt, P3/P4/P6/P7 reports, and the R1 inventory continuation. The final R1b continuation ends `PHASE_VERDICT: PASS` for **inventory entry only**; earlier NOT GREEN bypass evidence remains historical and P7 remains NOT GREEN.
- Current source fingerprints: `change-lock-authority.ts` SHA-256 `f99b03bf6d988532bbe30768014b16da5b692286a7230a9469d8fa548bec6f1b`; Dope `backend-module.ts` SHA-256 `e0e802dfa80cc68312ee5418169e0234ba60b6af9738b7dbeb8ef8abd0da9fd7`. No product source or version file was changed in this R2 attempt.

## Material blocker

`ChangeLockAuthority` still stores active process controllers in a static in-process map keyed by one project. `withProcessView` holds that project's `*.mutex` for the entire callback, while `setExplicit` aborts only local controllers and waits at most 300 times for the same mutex. The registry has no reverse root record, global admission gate, or durable PID/start-identity lease. It cannot atomically exclude a launch in another backend, enumerate every established lock, or establish that a detached descendant has exited before publication. Reusing this lifetime mutex for terminals or plugins would also block ordinary reads and guarded mutations.

The pinned `@theia/plugin-ext` host is a concrete incompatible owner. `HostedPluginSupport.runPluginServer` and `HostedPluginProcess.runPluginServer` are synchronous; the latter calls `child_process.fork` directly. `HostedPluginProcess.setClient` can restart it, and `runPluginServer` calls `terminatePluginServer()` without awaiting its async completion. The stop method waits for a message or timeout and then calls a process-tree termination helper without a verified detached-descendant barrier. The extension host can use direct `node:fs`, Git, and child processes, so the guarded filesystem provider cannot protect locked files or the external registry. Installing a check at only one RPC or factory would leave a launch/restart route open. A complete replacement would have to change this host lifecycle while preserving its IPC and unlocked extension activation, and prove a bounded namespace/descendant barrier on both assembled targets. That replacement and proof have not been safely established.

The separate, per-connection Theia AI `MCPServerManager` remains loaded in both generated backend module lists; its local SDK stdio and remote tool calls do not use Dope's contained MCP owner. Dope's backend module currently rebinds native filesystem/upload services but not the native process factories, plugin host, or Theia MCP manager. R1b demonstrated actual locked-file writes through a native terminal, a Git hook, and Theia's MCP manager on this source; those effects were not rerun or repaired here. The `0.15.1` metadata in ignored generated `main.js` is stale; R1b's constructed bindings demonstrate module registration, not a clean `0.15.7` connected browser/Electron runtime.

## Route coverage and verification

Read-only inspection used `git status --short --branch`, `git rev-parse HEAD`, `rg` over the launch owners and assembled module lists, `sed` on the authority and pinned Theia host/MCP modules, and `sha256sum` on the two source files above. `git diff --check` passed after this report was written. `git status --short --untracked-files=all` then showed only the three pre-existing R1b/R2 documentation changes and this new report. No build or effect test command was run in R2.

- **Unimplemented:** global registry scan/validation, short interprocess admission, durable starting/active leases, startup recovery, lock transition barrier, safe developer feedback, and registry exclusion from the first instruction of every untrusted child.
- **Unimplemented:** both native terminal RPCs and process factories; task/custom and debug/attach routes; plugin discovery/fork/reconnect; Theia AI MCP start/call/reconnect; Dope Pi, Chat/Work Codex and auth launchers; cross-root contained Bash/validation/Dope MCP proof; Git/Python helpers; file-search, download/archive, and install destination checks.
- **Not run:** new OS-effect regression cases, connected browser/Electron binding checks, package builds, and focused test suites. There is no changed implementation to qualify. The R1b disposable effects remain evidence of reachable bypasses, not a passing R2 test result. No owner project, registry, process, or live Work session was changed.

The conservative global policy remains the only documented fallback without a proven per-process write boundary: an established lock would deny new unconstrained native terminals, tasks, debug, backend extensions, plugin hosts, and opaque MCP execution; a new lock would refuse while pre-existing unconstrained processes cannot be proved stopped or contained. Those features may be unavailable during a lock. Unlock must restore normal operation. A future R2 implementation needs the single global authority and actual assembled negative and positive proofs before R3 proceeds. Do not treat partial guards as effective protection.

PHASE_VERDICT: NOT GREEN
