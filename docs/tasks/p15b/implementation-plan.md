# Implementation plan — Phase 15B

Authority: ADR 0064 / guided-agent-contract GA1–GA8. Entry 0.15.7, authoring SHA 3aa33dd814eb8c4b05f727b233a5e6a96ccc3568. New owner-selected p15b route replaces c15-guided-agent correction name; not Phase 15 closeout. Read actual source and prior receipts at each execution.

| [P1](P1-strategy-consolidation.txt) | 0.15.8 | Standard/Guided contracts, removal of A/B and manual input; Guided unavailable until integrated | GA1 foundation | T2 | Sol High | no |
| [P2](P2-phase-archive-persistence.txt) | 0.15.9 | Existing transcript/evidence owner, bounded archive and restart | GA5 foundation | T2 | Sol High | no |
| [P3](P3-research-readonly-phase.txt) | 0.15.10 | Read-only Research and explicit settled findings boundary | GA2 | T2 | Sol High | no |
| [P4](P4-informed-plan-capture.txt) | 0.15.11 | Typed plan submission in same Research context and checked durable seal | GA3 | T2 | Sol High | no |
| [P5](P5-isolated-implementation-verification.txt) | 0.15.12 | Checked phase transitions, reused reset and final validation | GA4 and GA8 core | T2 | Sol High | no |
| [P6](P6-selective-context-recall.txt) | 0.15.13 | Deterministic retrieval and actual model injection only on request | GA6 | T2 | Sol High | no |
| [P7](P7-guided-work-inspector.txt) | 0.15.14 | Existing bottom-dock UI and phase/recall telemetry | GA7 | T1/T2 | Sol Medium | no |
| [P8](P8-guided-integration-enable.txt) | 0.15.15 | Full integrated mock/broker lifecycle, clean removal and safe enablement | GA1–GA8 integrated | T2 | Sol High | no |
| [P9](P9-quick-closeout.txt) | 0.15.16 | Brief independent connected UI and exact-source readiness check | GA1–GA8 scoped closeout | Manual T3 | Sol Medium | yes |

## Dependencies and intermediate safety
P1 establishes two strategy identities and removes obsolete behavior; Guided is visibly unavailable at normal Start until P8 (internal focused harness may exercise staged seams). P2 provides durable archive records before research evidence or reset can depend on them. P3 establishes real read-only investigation and settled boundary; P4 submits and seals plan in same context, P5 uses it for isolated execution and existing verification. P6 adds bounded recall; P7 projects actual state; P8 enables Guided only after integrated gates. No partially implemented Guided run, fallback, or dual execution owner. Preserve exact task and approved authority throughout. P9 independently verifies readiness and stops. If actual local source invalidates an assumption or a gate fails, report material blocker instead of inventing compatibility or bypass.

## Efficiency and evidence
Sol High on authority/persistence/runtime integration; Medium on UI projection and quick closeout. Aim <=8 minutes for ordinary prompt; T2 may legitimately take longer, especially P1/P3/P5/P8; estimates not measured. Narrow checks by actual changed owner and imported compiled output; no unconditional aggregate per prompt, no browser/Electron packaging or live inference before manual final gate. Each gate writes exact source/version and focused results under qualification; P8 consolidates GA matrix and tests actual mock provider payloads/effects, not just UI assertions. P9 reuses evidence and brief connected GUI smoke; no repeat full suite or comparative benchmark, only narrowly necessary invalidated checks. Owner runs benchmarks. UI uses ADR 0016/0037 shared tokens, existing dock/keyboard/narrow/focus, no new state owner.

## Version and runner
Actual parser in scripts/codex-phase-core.mjs recognizes p15b as historical continuation, P1 target 0.15.8, offset 7. P1–P8 target 0.15.8–0.15.15, P9 target 0.15.16. No Required entry project version metadata (unsliced only). Exactly one TASK/model/browser/version per file and final closeout filename/title. Preserve 14 manifests/internal pins and existing Pi lock root metadata at each patch; no unrelated dependencies or root lockfile. Runner commits implementation checkpoints only on actual PASS and stops before manual P9. Validate on local checkout before deliberate Run; no --closeout. No version changes or tests executed by authoring; no phase-wide Green.
