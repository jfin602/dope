# c14-tool-audit — Pi Work session and tool reliability

**Status:** FIVE PROMPTS AUTHORED / NOT RUN / NOT QUALIFIED. **Authoring basis:** clean `bbb4a1e253d5f44a4b78fe1dff09fb4463cfb414`, product `0.14.0`, pinned Pi Coding Agent `1.4.0` (2026-11-29). Recheck HEAD, dirty files, versions, source and prior evidence at execution; this basis is not an execution lock or qualification receipt.

## Outcome and boundaries

Repair the five source-audit findings in the existing Pi Work system: Finish versus last-turn snapshot revision race; inconsistent lifetime tool/event limits; repeated full dependency-tree sandbox scans; whole-transcript rewrite on every observation; and missing exact model-facing Find result in the saved receipt. Keep the current `ExecutionGrant`, exact selected tools/schema hashes, per-call review, workspace/path/OS protections, Direct journal and guarded recovery, Isolated candidate review/promotion, final validation and History authority. Preserve ADR 0060's **owner-approved full local Pi Work transcript visibility**, including exact captured arguments, broker output, model-visible output and emitted reasoning. Do not apply older safe-summary wording to this local transcript.

This is a correction stack at unchanged `0.14.0`. It does not reopen or revise the original P4-R1 and recovery 1–4 reports, the [owner-reduced P4-R1 GREEN](../c14-work-exploration-repair/qualification/recovery/P4R1-final-path-gate-closeout.md), or their exact-source limits. Owner-native Electron Work qualification remains with the owner and is excluded from this stack's closeout. No Roadmap, Gate, phase, provider-wide or product progress follows from implementation or this stack.

## Ordered prompts

| Prompt | Tier | Responsibility | Gate |
| --- | --- | --- | --- |
| [P1](P1-session-finish-and-budgets.txt) | T1/T2 | Serialize Finish with turn settlement; make session lifetime limits coherent and honest | Deterministic race and across-turn budget tests |
| [P2](P2-sandbox-mask-scan.txt) | T1 | Avoid redundant dependency-tree mask scans while retaining private-path confinement | Repeated-call measurement and mutation/secret negatives |
| [P3](P3-transcript-append-recovery.txt) | T1 | Bound transcript write cost without weakening crash/partial-record truth | Long-log, crash and historical-read tests |
| [P4](P4-find-model-result-receipt.txt) | T2 | Capture Pi's actual formatted Find result and integrate the preceding repairs | Real-worker receipt parity and focused cross-package suite |
| [P5](P5-manual-live-closeout.txt) | T3, **manual browser** | One final-source real-model and connected-browser qualification | Per-finding PASS/FAIL/GAP/BLOCKED, scoped verdict |

P1–P4 are runner-managed implementation prompts; P5 is the sole independent manual closeout. The four fixes are scoped by existing code owners. P1 has two closely related Work-session lifecycle changes, and P4 owns the cross-package integration check; do not add a separate blanket refactor or duplicate broad test runs in each prompt. Each implementation prompt must leave changes uncommitted and end with exactly one `PHASE_VERDICT` line. The runner owns staging and checkpoint commits and stops on PARTIAL, NOT GREEN or BLOCKED. A checkpoint commit is not a qualification receipt. Do not self-commit inside an implementation or closeout prompt.

## Execution route

Prompt authoring here does **not** authorize a Work run. Before a later deliberate owner Run, inspect `BOOT.md`, `AGENTS.md`, [current state](../../CURRENT-STATE.md), [workflow](../../workflow.md), [ADR 0060](../../decisions/0060-pi-native-work-tools-dope-controlled-operations.md), [ADR 0059](../../decisions/0059-direct-and-isolated-work-execution-modes.md), and the [Work tool selection contract](../../planning/p13/work-tool-selection-proposal.md). Validate the prompt grammar against the checkout with `npm run codex:phase:validate -- c14-tool-audit`. A distinct owner Run may use `npm run codex:phase -- c14-tool-audit` for P1–P4; the runner stops before P5. **Never auto-run P5 or use `--closeout` for it.** Initiate P5 manually with the connected browser only after a source-bound P4 PASS. No `/activate` or extra activation command.

Use fresh disposable Git projects and bounded synthetic fixtures, never the owner's persistent game project. No reset, stash, clean, destructive checkout, self-commit, version/manifest/pin change, unreviewed permission expansion or historical evidence rewrite. Build only affected compiled package targets before tests that import `lib/`. P1–P3 run the smallest focused tests; P4 runs one relevant focused cross-package suite and affected backend/worker/browser builds; P5 runs final-source live checks, rebuilding/restarting after any repair. Do not run an unconditional full aggregate or Electron packaging without a concrete remaining risk.

## Prompt efficiency and final evidence

Each prompt has one bounded owner, explicit source/test targets, an acceptance condition, a stop condition and a truthful report under `qualification/`. P1's cross-owner synchronization and P4's worker/host integration are justified T2-sized exceptions to the ordinary eight-minute target; narrow their work if they grow beyond the stated five findings. UI changes are limited to clear existing Work-session status or budget feedback if required; follow ADR 0016/0037, existing theme tokens, keyboard and narrow-pane behavior, with visual proof at P5. Do not change the full local transcript disclosure decision to solve performance or receipt problems.

P5 must record final HEAD/dirty status, product/Pi versions, selected source and built bundle hashes, model/settings, tool-schema hashes, exact grants, fixture and canary hashes, calls/receipts, saved Work/Chat/History, Direct journal and Isolated candidate outcomes, tests/builds, timing, failures and unknowns. Mark **GREEN FOR THIS CORRECTION SCOPE** only if all five findings pass on one final source. Otherwise report **NOT GREEN** and the exact boundary. Native Electron remains owner-only and unobserved here.
