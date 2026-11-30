# Correction 14 / P6 — Pi-native Bash wiring

**Date:** 2026-11-30. **Pre-task HEAD:** `aa781fde616bdd39ffe01c0bb1c528b3b5bfc0e1`. Entry working tree was clean. This report describes the uncommitted P6 working tree; the phase runner owns staging and the checkpoint. Product manifests remain `0.14.13`. Installed Pi is integrity-locked `1.4.0`.

## Implemented boundary

The Work catalog and worker now expose `bash` only for a selected local Pi Work session. Catalog revision 8 invalidates revision 7 approvals. The worker imports Pi 1.4.0's `createBashToolDefinition`, checks its JSON parameter schema SHA-256 (`1ad6bb2c22082daa3c896b8b96ee6f799cbe3c6efeca93a3cbefbb4f9965f1fb`), and instantiates each call with an injected Dope operation. Pi's raw local shell operations are never registered. The model sees Pi's `bash` name, `{command, timeout?}` parameter schema, and native Bash result formatting. The operation returns the P5 broker's bounded output and verified terminal receipt to that formatter; the transport sends one compact receipt/result per call, avoiding duplicate 32 KiB output copies.

The host checks selected names and revision/version/schema before dispatch. The Work adapter rechecks grant identity, frozen selection, selected model/registry, active workspace and candidate before invoking `brokerLocalBash`. The P5 broker independently checks selected Bash, grant/effect ceilings, project/task/model/mode and source basis, and journals a call ID before execution. Neither a forged Bash call nor a Bash denial routes to `run_command`. Legacy `run_command` remains selected only by its own exact approval for P7's later retirement.

Ordinary Bash investigation mounts the selected Work view read-only in both Direct and Isolated modes. Only an exact reviewed `/dope-node` test/build command with shell-safe argument bytes receives a writable disposable copy; the model cannot choose this process class in its parameters. The Work instruction lists the eligible exact commands. Direct canonical files never become a writable Bash mount. Per-call Work observations retain request order, terminal broker outcome and receipt; Pi receives one native formatted tool result.

## Verification

| Check | Result |
| --- | --- |
| `corepack yarn workspace @dope/agent-core build` and `corepack yarn workspace @dope/theia-extension build` | PASS |
| Focused `pi-runtime.test.mjs` worker/host protocol tests | PASS, 6/6: pinned SDK schema bytes/hash, exact exposure, native model-visible result, selected host dispatch, forged Chat Bash rejection and excluded legacy tool when not selected |
| Focused `pi-work-execution.test.ts` Bash adapter tests | PASS, 2/2: five ordered selected calls, read-only denial, exact disposable approved Node test, one receipt per call, Direct canonical denial |
| Full `pi-work-execution.test.ts` and `work-tool-selection.test.ts` run before final narrow refinements | PASS; final focused Bash and full selection tests rerun PASS |
| `local-tool-broker-bash.test.ts` | PASS, including P5 forged/stale/unselected/model/source/call replay checks and added Direct read-only/disposable test checks |
| `npm run check:pi-runtime`; `git diff --check` | PASS |

The broader `pi-runtime.test.mjs` file reports 44 pass / 17 fail on current source because old Chat/Assessment fixtures still expect retired `read_file`/`list_files` names and related byte-cursor behavior. The retired-name mismatch exists in both the pre-task test and pre-task worker at HEAD; P2's source-bound report identifies these stale fixtures. The P6-specific worker/host cases pass. No browser, real model, owner-project Work, product version change or commit occurred.

**P6 T2 result:** PASS for the native Bash implementation and the specified focused acceptance checks. Broader stale Chat fixtures remain a separate existing test gap; P10 owns manual model/browser qualification.

PHASE_VERDICT: PASS
