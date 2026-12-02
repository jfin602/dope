# Implementation plan — Phase 15 File & Folder Change Locks

**HISTORICAL ORIGINAL STACK:** P1–P7 ran against ADR 0061/FL1–FL9; [P7 is NOT GREEN](qualification/P7-integration.md). Forward work uses [ADR 0062](../../decisions/0062-agent-change-locks.md), [AL1–AL8](../../planning/p15/agent-change-lock-qualification-contract.md) and the [manual S2–S5 stack](agent-change-locks/README.md). The original plan and prompts below are retained as their authoring record, not a current Run route.

**Authoring basis:** `71ce02d10587a1b617b8aa78171ef963a305f50c`, root 0.15.1. This plan covers only ADR 0061 and FL1–FL9. [Assessment](prompt-assessment.md) and [entry routing](README.md). Local source/dirty/manifest coherence not verified. No implementation or testing performed during authoring.

## Source seams and ordering

P1 establishes shared policy/registry and synchronization, with no exposed effective controls. P2 wires actual Direct/Isolated mutation and promotion. P3 extends real process containment and validation. P4 audits/guards other mutation owners. P5 builds Explorer presentation with activation held until P6. P6 closes native save authority and enables only fully protected feature. P7 integrates/regresses all effect paths. P8 is independent feature-only manual proof. All are sequential for runner receipts.

| Prompt | Primary inspected seam / intended tests | Tier / estimated minutes | Gate |
| --- | --- | --- | --- |
| P1 | agent-core node state / new change-lock-authority.test.ts | T1 / 8–12 | FL2, FL3, FL5 policy |
| P2 | direct-work-journal, isolated-file-operations, execution-workspace, pi-work-execution, agent-execution-runtime / matching tests | T2 / 10–15 | FL3–FL6 |
| P3 | local-tool-broker, local-tool-sandbox, candidate-validation / matching Bash/sandbox/validation tests | T2 / 10–15 | FL5–FL7 |
| P4 | documentation-application, planning-stack-publication, roadmap-publication, MCP authorities and actual native filesystem routes / matching publisher/MCP tests | T2 / 10–15 | FL5, FL8 |
| P5 | explorer-search-widget, explorer-inline-new-file, frontend-module, dope.css / new change-lock-explorer.test.ts | T1 / 6–8 | FL1–FL3, FL7 |
| P6 | actual native editor/file save owners, native-doc-editor-widget and mode/proposal helpers / new change-lock-editor.test.ts and relevant existing tests | T2 / 8–12 | FL1, FL6–FL8 |
| P7 | all affected interfaces / integrated deterministic security/regression plus aggregate registration | T2 / dedicated gate | FL1–FL8 |
| P8 | connected workbench/local Pi + independent final validation | T3 / manual | FL1–FL9 |

Actual paths beyond inspected seams are deliberately not asserted; implementer discovers real effect owners rather than relying on speculative names. Named new tests are proposed files, not existing source. P4 inventory must cover every reachable project mutation path or fail closed; no hidden bypass. P1/P2 protect state transitions and current policy through actual effect. P3 must establish real OS containment on protected snapshot inputs, not just post-hoc hash checks or shell parsing. Preserve ordinary read/search/test execution under existing permission rules and no unreviewed writes. P5/P6 consume one backend state; dirty editors and active processes must be reconciled before effective lock. No user-facing protection until guards exist.

## Prompt Efficiency Gate

1. Single responsibility: eight reviewed slices, with P2/P3/P4/P6 explicitly cross-boundary T2; P7 dedicated integrated gate, P8 independent manual.
2. Feasibility: ordinary P5 <=8 min; P1 architecture and P2/P3/P4/P6 T2 carry justified upper estimates as listed. Stop and report at hard ordinary budget rather than defer security. P7/P8 dedicated exceptions. Estimates not measured.
3. Precision: named focused new/affected tests per file; test real effects before next gate, no aggregate in ordinary prompts.
4. Build precision: inspect test imports, compile changed outputs in dependency order only where needed. No stale lib use.
5. Evidence: early security negatives mandatory; P7 cross-boundary integration, P8 real browser/model/restart and final aggregate.
6. Deduplication: inspected root check invokes typecheck, test, browser and Electron builds; test:product already invokes build:extension. Avoid rerunning constituent commands after same-candidate aggregate; P7 adds applicable new tests to explicit aggregate; P8 run check once and only genuinely missing checks.
7. Model economy: GPT-6 Sol Medium P5, High for authority, persistence, real containment, native save cross-boundary and qualification. No XHigh.
8. Traceability: P1–P8 contiguous, one final closeout, targets 0.15.2–0.15.9 from explicit P1 entry 0.15.1; P1–P7 runner-managed, P8 Browser required yes. No automatic closeout. Prior phase evidence unchanged.
9. UI: ADR 0016/0037 existing semantic theme, right-aligned icons, keyboard/narrow, explicit/inherited distinction, actual error/blocked recovery; no local hardcoded palette. P5/P6 focused checks, P8 visual.
10. Usability: developer can manually lock/unlock without ambiguous state, see inherited reason, protect dirty buffer and restore allowed editing; real task at P8. Distinguish observed browser and native evidence.

## Qualification and stop

P8 record exact source, coherent candidate version, observed actual local model/GUI, independent validation of original protected inputs, hashes, actual command/receipts and FL1–FL9 disposition. Record gaps as such, no fabricated Green. Reconcile current docs only. Stop after terminal locking result regardless of outcome; Phase 15 OPEN, further TDD unassigned. Do not execute or author a new milestone. 
