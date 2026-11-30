# c14-tool-repair — Pi tool cleanup, filter UI and secure native Bash

**2026-11-30 execution status:** P1–P7 have runner checkpoints. P8 stopped PARTIAL, then the owner directed complete `inspect_repository` removal and [approved a P8 PASS for progression](qualification/P8-owner-progression-2026-11-30.md) with preserved technical gaps. [P9 integrated source/security verification](qualification/P9-integrated.md) passed 280/280 on its recorded built source; its changes are uncommitted for the runner checkpoint. The [original manual P10](qualification/P10-final-closeout.md) was **NOT GREEN**. A later narrow automatic-completion repair and [independent connected-browser recovery](qualification/P10-recovery-automatic-work-2026-11-30.md) are **GREEN FOR THIS CORRECTION SCOPE** on their recorded final source, with non-gating gaps preserved. No Roadmap Gate, Phase, version, commit, or push follows from that verdict. The authoring-only status and source inventory below describe the stack when it was written.

**Status:** ASSESSED / PLANNED / TEN PROMPTS AUTHORED; NOT RUN / NOT QUALIFIED. **Authoring basis:** GitHub main after the 2026-11-30 docs application `61dbb7e`, product `0.14.13`, pinned Pi SDK observed `1.4.0`. This is a remote source review, **not** a local working-tree or GUI check. Verify local HEAD, owner dirty files, SDK and current code at entry.

## Owner goal

Make Dope alpha clean: zero executable backward-compatibility paths for removed internal tools, schemas and preferences. Preserve the native Pi tool definitions where Dope can broker their operations safely. Stop presenting tool groups as selectable tools: make `All`, Inspect, Discovery, Edit, Commands, Validation and External horizontal filters, while individual tool checkboxes alone control authorization. Restore familiar `bash` behind the existing Linux sandbox and Dope broker where it is actually enforceable. Retire redundant model-facing Dope wrappers **completely** after replacement passes. No old aliases or hidden fallbacks.

## Existing source and protected boundaries

Read [ADR 0060](../../decisions/0060-pi-native-work-tools-dope-controlled-operations.md), [selection contract](../../planning/p13/work-tool-selection-proposal.md), [ADR 0059](../../decisions/0059-direct-and-isolated-work-execution-modes.md), [alpha policy](../../PRINCIPLES.md) and [workflow](../../workflow.md). Current Work provides Pi `read/ls/find/write/edit`, custom `run_command/read_command_output/inspect_repository/run_validation`, optional MCP; `bash/grep/powershell` unavailable. `work-tool-selection.ts` still parses old Work IDs and catalogs. Chat has separately active `read_file/list_files`; do not delete their consumers before migrating the active Chat/Planning behavior in P2.

Keep one `ExecutionGrant`, exact selected tools and attested schemas, source/project/model and operation checks, Linux bwrap/unshare/seccomp containment, Direct write-ahead journal and selective owner-safe revert, Isolated candidate Accept/Reject, required independent validation, MCP and hosted consent, transcript capture and Work/History truth. Shell commands do not mutate canonical Direct source; model source mutations go through `write/edit`. No sandbox bypass, arbitrary git write or secret/network exposure.

## Ordered correction stack

| Prompt | Tier | One principal responsibility | Exit |
| --- | --- | --- | --- |
| [P1](P1-work-legacy-retirement.txt) | T1 | Remove historical Work selection parsers/preferences and aliases | Current-only parser and negative tests |
| [P2](P2-chat-native-tool-names.txt) | T2 | Replace active Chat/Planning old file tool names with current Pi-facing names | Live registration/grounding tests, no old names |
| [P3](P3-horizontal-tool-filters.txt) | T1/T2 | Group-as-filter UI and explicit tool selections across entry paths | Keyboard/narrow/permission invariance |
| [P4](P4-shell-sandbox-proof.txt) | T2 | Prove controlled Bash-compatible read-only/scratch process confinement | Sandbox adversarial positives/negatives |
| [P5](P5-bash-broker-operation.txt) | T2 | Implement one bounded Dope-owned Bash operation | Command/receipt and cancellation tests |
| [P6](P6-native-pi-bash-wiring.txt) | T2 | Expose native Pi Bash schema through worker/host catalog and broker | Selected/unselected/forged real-worker proof |
| [P7](P7-retire-command-wrappers.txt) | T1/T2 | Remove superseded command/output tool implementations | All active custom command references gone |
| [P8](P8-inspection-validation-disposition.txt) | T2 | Determine repository/validation tool parity and retire only truly redundant interfaces | Explicit proof or unique-role retention |
| [P9](P9-integrated-security-check.txt) | T2 | Cross-surface integration, repo-wide dead-code and security check | One final-source focused aggregate |
| [P10](P10-manual-live-closeout.txt) | T3 **MANUAL** | Real local model/browser, Direct/Isolated, Pi comparison, final verdict | Independent source-bound Green/Not Green |

P1–P9 are runner-managed **only after a separate owner Run**. Stop on PARTIAL, NOT GREEN or BLOCKED, even if a checkpoint commit exists. P10 is manual connected-browser; runner must stop before it. Never auto-run P10, use `--closeout`, self-commit inside a prompt or perform product work during authoring.

## Sequence and engineering guardrails

Do not create dual permanent runtimes. Temporary overlap between actively used tools during one replacement gate is permitted only if P7 removes it on the same qualified correction; it is **not** an old-selection alias or supported fallback. If any required security or Pi operation seam is impossible, stop and report the blocker; do not weaken Work permissions to force completion. A custom tool may remain in P8 only where its **current distinct capability** cannot be achieved by standard tools without losing authority/evidence; such a decision must be documented, narrow and source-proven. No internal historical compatibility mechanism survives the final gate.

Each ordinary implementation prompt targets <=8 minutes including focused checks; P2/P4–P6/P8/P9 are justified architecture/security T2 with bounded subcases rather than one sprawling general rewrite. Do not repeat expensive builds/tests per prompt; build changed `lib/` packages before tests importing compiled output; P9 runs one meaningful cross-package aggregate on the final candidate. Each P1–P9 prompt records exact source/dirty status, changed files, commands, outcomes, safety evidence and one `PHASE_VERDICT` in `qualification/`. No manifest/version, Pi pin, lockfile, unrelated feature, user data, Roadmap Gate or product phase change is authorized.

## Runner route

At local execution, first inspect `BOOT.md`, `AGENTS.md`, `docs/CURRENT-STATE.md`, `docs/workflow.md`, this stack's assessment/plan, relevant ADRs, actual local HEAD/dirty files and prior reports. Check grammar with:

```bash
npm run codex:phase:validate -- c14-tool-repair
```

After distinct owner Run authorization:

```bash
npm run codex:phase -- c14-tool-repair
```

Never append `--closeout`. After a source-bound P9 PASS, invoke P10 manually in a connected browser and use fresh disposable Git projects, never an owner's persistent game/project.

Historical reports under `c14-pi-work-tools`, `c14-tool-audit` and `c14-work-exploration-repair` retain their original qualifications; no new product claim follows from this authored stack.
