# Correction 14 / P4 — confined Bash feasibility

**Date:** 2026-11-30. **Pre-task HEAD:** `8fa8b61ed3d37d20ee303a53c3b83b467bbc4430`. Entry working tree was clean. This report describes uncommitted source and disposable fixture runs on that HEAD. Product manifests remain `0.14.13`; the installed and integrity-checked Pi package is `@earendil-works/pi-coding-agent@1.4.0`. P1–P3 reports retain their own source-bound verdicts.

## Boundary proved

`launchLocalSandboxedTool` can run `/bin/sh -c <command>` inside its existing `unshare`/bubblewrap namespace. Shell composition and child processes inherit the namespace, private-path masks, no-socket seccomp filter, sterile environment, fixed `/work` cwd, process-group cancellation, wall limit, and now a common resource limit for both read-only and writable mounts. The limits are 30 CPU seconds, 8 GiB address space, 64 processes, 128 file descriptors and 64 MiB file size. The launcher accepts at most 60 wall seconds and retains at most 65,536 UTF-8 bytes per output stream. Byte accounting and streaming UTF-8 decoding now enforce that ceiling even for multibyte floods. A missing or substituted `bwrap`/`unshare` fails closed; no host spawn fallback exists.

The read-only fixture mounts its source at `/work` with `--ro-bind`. `pwd`, `ls`, `rg`, nested `sh -c`, and Python subprocesses work. Attempts by child processes to modify `/work`, create a file there, write outside the root, read `.git`/`.env`/an outside symlink, open loopback or external sockets, and run `git config --local` all failed. SHA-256 hashes of public, private Git, environment and outside canaries were unchanged.

The writable test/build fixture first copies a fresh source into a distinct disposable directory and mounts **only that copy** writable at `/work`. Shell composition writes build and test artifacts in the copy; the source has no such artifacts and its canary bytes remain unchanged. The writable copy still denies private Git/environment reads, Git control writes, outside/symlink access and network sockets. An output flood reached the capture ceiling and timed out; a nested delayed child did not create its file after cancellation. The existing process broker test also passed its exact approved command, wrong task/root/grant, unsupported command and cancellation checks. This is provider command evidence; required Dope-owned validation is separate.

## Pi and broker seam

The installed Pi 1.4.0 public `createBashTool(cwd, { operations })` API accepts `BashOperations.exec(command, cwd, { onData, signal, timeout, env })`. That is a whole-command interception point. `spawnHook` only rewrites command/cwd/env and cannot itself enforce this boundary. A future Dope adapter can pass the shell string as one argument to `/bin/sh -c` inside `launchLocalSandboxedTool`; it must ignore Pi's host cwd/env, clamp the optional timeout to the launcher ceiling, and bind a trusted, source-checked root and exact selected-tool grant before launch. No shell-string regex is an authority boundary. The SDK's own output accumulator can create a host temporary file and expose its path for truncated output, so P5 must ensure only the launcher's bounded, redacted-safe capture reaches that layer and account for that host-side file/path in its result contract. No Bash registration, model exposure or grant expansion occurred here.

For Direct Work, a trusted broker must present the canonical source read-only or prepare a disposable, hash-verified test/build copy. It must never pass the canonical project as a writable `workspaceRoot`. Isolated Work can use its separate ExecutionWorkspace only after the same grant/source checks. P4's `cp` is a disposable test harness, **not** a production snapshot protocol; P5 must implement source-bound copy creation, cleanup, race checks and per-call selection/receipt handling. The current `inspect_repository` remains the safe status/diff route: it checks the Work basis and derives a filtered Work-view delta and review diff without mounting private Git control into the shell. Raw `git status` in the masked shell is not a trustworthy substitute. A shell may create a new `.git` within disposable scratch; that has no authoritative Git effect, but P5 must avoid treating such output as repository truth.

## Verification and limits

- `corepack yarn workspace @dope/agent-core build` — PASS.
- `node test/unit/local-tool-sandbox.test.ts` — 7/7 PASS, including both new shell fixtures and existing namespace/mask tests.
- `node test/unit/local-tool-broker-process.test.ts` — 1/1 PASS; its contained Node test/build and negative selection/source cases remain valid with the common outer limit.
- `npm run check:pi-runtime` — PASS, Pi 1.4.0 and 121 integrity-locked packages.
- `git diff --check` — PASS.

This is a Linux x86-64 feasibility proof on disposable fixtures. It does not establish a registered Bash tool, a production copy protocol, live Pi Work behavior, browser behavior, native portability, or P10 qualification. Those are later gates; no owner project Work, version change or commit occurred.

PHASE_VERDICT: PASS
