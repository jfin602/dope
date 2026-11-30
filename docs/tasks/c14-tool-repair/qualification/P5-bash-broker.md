# Correction 14 / P5 — bounded Bash broker

**Date:** 2026-11-30. **Pre-task HEAD:** `aa6eb9d01448361b29ea1e0832ff581ff472b0c5`. Entry working tree was clean. This report describes the uncommitted P5 tree; the phase runner owns its checkpoint. Root and agent-core manifests remain `0.14.13`; installed integrity-checked Pi is `1.4.0`. P4's shell proof belongs to its recorded earlier source.

## Implemented boundary

`brokerLocalBash` accepts Pi 1.4.0's `{command, timeout?}` input after a trusted Bash registration/selection. It rejects extra fields, oversized or NUL commands, forged task/model/project/mode/connection/workspace bindings, unselected Bash, stale grants, and missing process/read/test/build effects. The caller supplies the process class; model arguments cannot select a writable view. The Bash schema hash is the installed Pi definition's hash. The catalog advertises Bash as **unavailable for model use** in P5, and the worker does not register it. P6 owns model exposure and the live worker-to-broker mapping.

Investigation mounts the held Work view read-only. Test/build copies that view into a fresh disposable directory, checks the source fingerprint before and after copying and the copy fingerprint before launch, then mounts only that copy writable. Every command executes through `launchLocalSandboxedTool` with its P4 namespace, path masks, no-socket filter, sterile environment, process-group cancellation and resource limits. No canonical Direct root is ever passed as a writable mount. The separate Dope final validation path is unchanged.

The result contains bounded, redacted stdout and stderr; exit code, timeout, cancellation and truncation flags; a Pi-shaped output object; and one terminal receipt with a code and output hash. It caps the combined model result below 32 KiB and 1,900 lines, so Pi's 50 KiB/2,000-line accumulator does not create a host full-output file or require another model-facing fetch. An exclusive call-ID marker outside the sandbox is synced before dispatch. Captured stdout/stderr bytes are separately synced as the sandbox reads them; the bounded terminal result is synced before return. Recovery returns a complete saved result, or marks an interrupted in-flight call **uncertain** with its safely bounded captured output. Reusing either call ID is denied. Bytes still in a child or kernel pipe at the instant the owning process crashes cannot be recovered; they are never reported as a completed result.

## Verification

| Check | Result |
| --- | --- |
| `corepack yarn workspace @dope/agent-core build` | PASS |
| `node test/unit/local-tool-broker-bash.test.ts` | PASS, 1 fixture covering approved shell, child write denial, scratch build, private/Git/network/outside denial, source drift, forged/unselected/stale grant, timeout, cancelled child, multibyte flood, redaction, journal recovery/replay denial and exact Pi SDK one-result behavior |
| `node test/unit/local-tool-sandbox.test.ts` | PASS, 7/7 P4 sandbox canaries |
| `node test/unit/local-tool-broker-process.test.ts` | PASS, 1/1 |
| `node test/unit/local-tool-broker-read.test.ts` | PASS, 2/2 |
| `node test/unit/local-tool-broker-edit.test.ts` | PASS, 1/1 |
| `node test/unit/work-tool-selection.test.ts` | PASS, 15/15; Bash remains unavailable in user choices |
| `node test/unit/pi-work-execution.test.ts` | PASS, 25/25 existing Work regression checks |
| `npm run check:pi-runtime` | PASS, Pi 1.4.0 and 121 integrity-locked packages |
| `git diff --check` | PASS |

No owner-project Work, model Bash exposure, browser qualification, product version change or commit occurred. P6 must connect the maintained Pi Bash tool's whole-operation callback and transcript owner to this broker; this P5 result does not qualify that integration or final product Work.

PHASE_VERDICT: PASS
