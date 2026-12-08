> **2026-12-08 VOICE CHAT OWNER PROGRESSION-FIRST REVISION:** [c15-voice-chat](docs/tasks/c15-voice-chat/README.md) P1–P8 implementation-only/minimal checks, P9 sole full integration/regression/native/local-Gemma qualification. [Revision](docs/tasks/c15-voice-chat/progression-revision-2026-12-08.md) preserves owner-reported P1 PARTIAL and dirty work; retry P1 in place, not skip or retroactively pass. No PARTIAL/NOT GREEN ratings for implementation; scoped PASS advances, BLOCKED only for genuine current missing/unsafe dependency. Named later evidence explicitly deferred to P9. VC1–VC10, 0.15.16 and historical receipts unchanged; no runner/code/Run/Gate changes by authoring. Validate stack and separate owner Run; stop before P9, no --closeout.

> **2026-12-08 UNIFIED VOICE CHAT CONDENSED PROMPT STACK — AUTHORED ONLY:** Owner-approved [c15-voice-chat](docs/tasks/c15-voice-chat/README.md) replaces the unexecuted 16-prompt draft at `54bcfec` with P1–P8 runner-managed headless and P9 sole independent manual native/browser/local Gemma T3. [ADR 0065](docs/decisions/0065-unified-voice-chat.md) / [VC1–VC10](docs/planning/p15/voice-chat-contract.md) unchanged, product `0.15.16`. Validate `npm run codex:phase:validate -- c15-voice-chat`; separate owner Run `npm run codex:phase -- c15-voice-chat`; stop before P9, no --closeout. Old prompt bytes preserved in Git history; verify no old local execution before Run. Condensed P1–P6 exceed normal eight-minute target; 15m ordinary hard stop, never waive safety. No code, version, Run, qualification or Phase/Gate change from authoring.

> **2026-12-08 OWNER-APPROVED UNIFIED VOICE CHAT — DOCS ONLY:** [ADR 0065](docs/decisions/0065-unified-voice-chat.md) and [VC1–VC10](docs/planning/p15/voice-chat-contract.md) define a Text / Voice toggle within the existing Chat composer, shared history/model/context/permissions, hold-hotkey/release-to-send/press-to-interrupt, microphone off outside holds, local recognition/synthesis and classified answer audio. One or two Dope-managed LLM inference slots maximum, default one until qualified; include Work and Quill, no third inference, duplicate model requirement or unrelated Work cancellation. Current pushed dictation at `69c5059692b84ddbbf6e586fe8b357ff985aae26` / `0.15.16` submits completed WAV and appends draft text; incremental recognition, conversation and synthesis remain forward work. Standalone feature; no new Phase 15 exit requirement. Separate assessment, prompt authoring, owner Run and qualification required; no product implementation, version or Gate award. Preserve all existing qualification/owner routing below.

> **CURRENT GUIDED LIVE QUALIFICATION (2026-12-05):** The [forward Implementation and Verification checklist](docs/tasks/p15b/guided-implementation-verification-live-qualification.md) follows the step-only context and on-demand accepted-task `archive_recall` contract. Each fresh Implementation step also receives one bounded, source-rechecked Research evidence sidecar of selected plan-linked reads as a non-authoritative reference; the path hint is historical guidance. No full task, unselected archive body or prior context is automatically replayed. The earlier attached no-archive-body checklist, attempt-29 result and blocked preflight retain their recorded verdicts; use the forward checklist for later separately authorized runs. The [source/mock receipt](docs/tasks/p15b/qualification/2026-12-05-guided-archive-path-task-recall-source-mock.md) is not live qualification. No Work run or Phase 15/Gate advancement follows from this documentation.

> **CURRENT GUIDED AGENT CONSOLIDATION (2026-12-04, plan_submit SOURCE/MOCK):** [ADR 0064](docs/decisions/0064-guided-agent-execution.md) / [GA1–GA8](docs/planning/p15/guided-agent-contract.md) require Research & Planning → Implementation → Verification. Research & Planning receives the complete accepted task in one read-only context and submits self-contained string steps through `plan_submit`, with Dope-owned research links and request-local timing. Prepare Work defaults to **No limit** or seals positive whole minutes; there is no universal five-minute cutoff. Every fresh Implementation context receives checked applicable instructions and only the exact current step once; Dope retains the original task for final Verification. Retain one Work owner, isolated steps, archive/recall, Inspector and final validation. [GR1–GR4](docs/tasks/p15b/recovery/README.md) are superseded for forward execution; preserve historical prompts, four-phase evidence and [six NOT GREEN live runs](docs/tasks/p15b/qualification/live-meteor-dodge-01/research-phase-handoff-2026-12-03.md). GR4-R2A and the plan_submit simplification have scoped source/mock PASS receipts; separate live qualification remains outstanding at unchanged 0.15.16. P9 scoped PASS remains historical; no live PASS, Gate award or Phase 15 closeout follows.

> **CURRENT PHASE 15 ROUTER (2026-12-01):** [Phase 15 — TDD](docs/planning/p15/phase-15-plan.md) is OPEN. [ADR 0062 — Agent Change Locks](docs/decisions/0062-agent-change-locks.md) and [AL1–AL8](docs/planning/p15/agent-change-lock-qualification-contract.md) are accepted forward docs. [S2](docs/tasks/p15/agent-change-locks/qualification/S2-agent-authority.md) is NOT GREEN on uncommitted `0.15.7`; [S2-R1](docs/tasks/p15/agent-change-locks/S2-R1-roadmap-origin-recovery.txt) is authored for a separate manual Run. S3 requires a fresh S2 PASS. Preserve original [ADR 0061](docs/decisions/0061-file-folder-change-locks.md)/[FL1–FL9](docs/planning/p15/change-lock-qualification-contract.md), [P7 NOT GREEN](docs/tasks/p15/qualification/P7-integration.md) and owner dirty work. Stop after feature-only qualification; no automatic Run, Phase 15 closeout, version change or Gate award.

> **CURRENT PHASE ROUTER (2026-11-30):** Phase 14 is [owner-closed for progression on accepted Work/tool scope](docs/planning/p14/phase-14-owner-closeout-2026-11-30.md), with historical and broader NOT GREEN evidence preserved. The [Phase 15 baseline](docs/planning/p15/baseline.md) is coherent `0.15.0`; Phase 15 scope and implementation are not yet authored or qualified. No product Roadmap Gate or whole-phase technical GREEN follows from the owner closeout or version marker. Recheck current HEAD, dirty files and exact-source evidence. Earlier dated `0.14.x` and “docs only” statements below describe their recorded sources.

> **CURRENT OWNER ROUTER (2026-11-30):** Alpha clean-removal policy is authoritative: no obsolete internal compatibility readers, tools, schemas, aliases, migration/fallback paths or dormant implementation after replacement; see [PRINCIPLES](docs/PRINCIPLES.md) and [workflow](docs/workflow.md). The owner approved source-grounded documentation for a Pi-native tooling/secure Bash/tool-filter correction; [ADR 0060](docs/decisions/0060-pi-native-work-tools-dope-controlled-operations.md) and [Work tool selection](docs/planning/p13/work-tool-selection-proposal.md) are current. The source and correction stack are separate: no Work run, product implementation, qualification or Roadmap award by docs application. GitHub main at review: `d2ee9a34`, manifests `0.14.13`; verify new HEAD and owner-dirty local work before any later execution. Dated lower banners are historical source snapshots when conflicting.

> **CURRENT SOURCE ROUTER (2026-11-28):** Read [the inspected product state](docs/CURRENT-STATE.md), then check local HEAD, dirty files, and relevant source/evidence. Product manifests are `0.14.0`; dated **CURRENT**, **docs only**, version and next-step statements below are snapshots, not present-day implementation truth. Preserve historical qualification and owner decisions.

> **2026-11-26 PI-NATIVE WORK TOOL DESIGN — DOCS ONLY:** [ADR 0060](docs/decisions/0060-pi-native-work-tools-dope-controlled-operations.md) and [Work tool selection](docs/planning/p13/work-tool-selection-proposal.md) target Pi-maintained eligible tool behavior through Dope-controlled whole operations. Preserve grant/source/OS safety, exact selected tools, bounded commands, Direct journals and Isolated candidate review. No product implementation, Work Run, version or qualification follows from this docs approval.

> **2026-11-25 OWNER-APPROVED DIRECT WORK DEFAULT — FORWARD DESIGN / DOCS ONLY:** New eligible Prepare Work setups shall default to **Direct Work** (live, broker-authorized edits to the open project); **Isolated Work** remains selectable with candidate review. Direct requires strict per-write broker checks, a pre-write journal, source-aware selective revert and Dope-owned validation; never point the old clone/sandbox at the canonical root. [ADR 0059](docs/decisions/0059-direct-and-isolated-work-execution-modes.md) is authoritative for future mode-specific behavior. This approval does **not** implement product code, enable Direct Work now, change version, run Work, qualify a provider or award Roadmap progress. Preserve historical isolated-work evidence.

> **2026-11-25 OWNER-APPROVED UNIFIED WORK TOOL AUTHORIZATION — DOCUMENTATION ONLY:** [Work tool selection contract](docs/planning/p13/work-tool-selection-proposal.md) now makes **Tools for this Work** the sole user-facing Pi Work tool authorization chooser. One explicit **Start Work** approval creates the existing internal `ExecutionGrant`; remove the duplicate effect-matrix review and grant-acceptance checkbox in future implementation, not by docs alone. Discover all safely Dope-brokerable Pi tools, display ineligible registered tools honestly, reject unselected calls, and preserve fixed denied effects, sandbox, approved command allowlist, per-call MCP consent, hosted-data consent and candidate review. ADR 0027/0028 receive forward clarifications without rewriting historical evidence. **No code, Run, qualification, version or Roadmap change from `/docs-apply`.**

> **2026-11-17 GLOBAL MCP / GODOT COMPATIBILITY — OWNER-APPROVED DOCS ONLY:** [ADR 0058](docs/decisions/0058-optional-external-mcp-integration.md) and [external MCP contract](docs/planning/p13/external-mcp-compat-contract.md) approve **MCP Servers as a section of existing AI Center**. Install/configure once in an application-global registry; toggle availability independently per project (off by default); separately authorize Pi tool actions through existing Dope broker, grants and review. Reuse the existing Godot MCP bridge as a first qualification target and ordinary Theia language extensions for GDScript/resources; Godot stays a separate application and Dope stays general-purpose. [c13-mcp runner stack](docs/tasks/c13-mcp/README.md) assessment/plan/P1–P10 are AUTHORED ONLY / NOT RUN: P1–P9 are runner-managed after separate owner Run; P10 remains independently MANUAL/browser-required. Validate before Run; no `--closeout` shortcut. No source changes, MCP installation, live scene mutation, Work grants, Roadmap GREEN or version change; preserve current Phase 13 recovery/NOT GREEN evidence and `0.13.11`.

> **2026-11-11 OWNER-APPROVED DIRECT PROMPT STACK GENERATION / DOCS ONLY:** [ADR 0057](docs/decisions/0057-direct-prompt-stack-generation.md) and [direct generation contract](docs/planning/p13/direct-prompt-stack-generation-contract.md) replace the **future default** mandatory /prompt-ass → /prompt-plan → /prompt-write chain with trusted /gen-stack <slug> and file-oriented noncanonical drafting. [c13-gen-stack](docs/tasks/c13-gen-stack/README.md) P1–P5 are authored runner work; P6 is separately manual real GPT-OSS browser qualification. **Retire legacy active commands only after successful complete real-model stacks, guarded owner-approved publication, Work discovery and a separate explicit owner cleanup decision.** Historical c13-ass-fix P5-D3 remains NOT GREEN. Docs/prompt authoring does not implement source, Run Work, award Gates or change 0.13.11.

> **2026-11-03 ENGINEERING QUALIFICATION FORWARD CONTRACT / DOCS ONLY:** [ADR 0048](docs/decisions/0048-engineering-qualification-ratings-and-progression.md) and [contract](docs/planning/p12/engineering-qualification-contract.md) separate implementation progress, actual verified qualification, and safe dependency progression; classify failures with baseline evidence and preserve hard security/data-loss/source/approval stops. Commit prefix does not equal GREEN. [c12-qualification-reporting](docs/tasks/c12-qualification-reporting/README.md) Q1–Q3 is a follow-on runner correction, not implemented by /docs-apply. Historical NOT GREEN and executed P*.txt remain unchanged, and neither c12-roadmap-sync P10 nor product code was run.

> **2026-11-02 C12 ROADMAP-SYNC RUNNER AUTHORING ONLY:** The owner selected [c12-roadmap-sync](docs/tasks/c12-roadmap-sync/README.md): P1–P9 runner prompts, P10 **manual connected Codex Chrome** up to 3 targeted repair/qualification cycles, combining ADR 0047 native Roadmap tooling, granular canvas Apply/Reject, inline pencils, one-time Markdown link + automatic safe sync, and full ADR 0046 immutable revision archive / Undo-Redo / reviewed restore. Older c12-roadmap-native-authoring and c12-undo prompts are not parallel runner work; preserve original source and evidence. Product 0.12.7 remains unchanged. No implementation/Run/Green by docs.

> **CURRENT 2026-10-31 C12 REASONING STREAMING / COPY (DOCS ONLY):** [ADR 0042](docs/decisions/0042-chat-reasoning-lifecycle-and-diagnostic-copy.md) and [c12-reasoning-streaming](docs/tasks/c12-reasoning-streaming/README.md) approve live visible/collapsible reasoning or provisional activity separate from committed final Chat answers and future prompt context; any Dope-owned Chat Copy control retains normal left-click and offers right-click **Copy with Reasoning** when actually captured. P1-P3 runner-compatible prompts and P4 manual Codex browser closeout are **AUTHORED ONLY / NOT RUN / NOT QUALIFIED**; 0.12.7 unchanged. Preserve one ChatPanel, Pi tools, redaction/limits, C12 planning-recovery work, Roadmap/Work authorities, past failed evidence and native gaps. Separate owner Run required, no /activate or automatic P4.

> **CURRENT 2026-10-31 C12 PLANNING RECOVERY (DOCS ONLY):** [c12-planning-recovery](docs/tasks/c12-planning-recovery/README.md) supersedes rigid implementation-plan/submit_plan as a product prerequisite. Three manual Sol High/Ponytail prompts target narrow cleanup, existing conversational schema-2 Roadmap editing qualification, then core Docs review/apply entry. Historic C12 Planning NOT GREEN evidence and native gaps remain; no code/Run/Green/version effect from documentation authoring. Earlier 2026-10-30 Planning descriptions below are historical.

> **2026-10-30 PLANNING DOCUMENTATION WORKFLOW — APPROVED / AUTHORED ONLY:** [ADR 0041](docs/decisions/0041-planning-documentation-workflow-and-applied-history.md) and the [documentation contract](docs/planning/p12/documentation-workflow-contract.md) establish reviewed project-doc application, **only actual applied changes in Project History**, and small applicable documentation references for agent-managed reading. Do not preload document bodies or add per-call document scanning/summarization; preserve the agent's existing context management and measure retrieval/response costs. [c12-docs-workflow](docs/tasks/c12-docs-workflow/README.md) is assessed/planned/authored at unchanged `0.12.7`, **NOT RUN / NOT IMPLEMENTED / NOT QUALIFIED**. It follows the relevant project-aware Planning capability from `c12-pi-agentic-chat`; verify actual source/evidence before integrating. A deliberate owner Run authorizes this stack without `/activate`. Keep one ChatPanel, Dope-owned application receipts/read-only History, existing Roadmap owner, independent Work/grants and all prior qualification gaps. Earlier dated routing remains history.

> **2026-10-30 P12 AGENTIC CHAT FORWARD DESIGN:** [Full Pi project-aware Chat/Planning](docs/planning/p12/agentic-chat-permissions.md) and composer Commands Ask/Allow are owner-approved; [c12-pi-agentic-chat](docs/tasks/c12-pi-agentic-chat/README.md) P1–P5 authored, NOT RUN/QUALIFIED, 0.12.7 unchanged. Earlier no-tools Chat description and prior P12 evidence remain historical. No host shell or permission bypass.

> **LATEST P12 OWNER RUN APPROVAL (2026-10-29):** The owner [cleared P1–P7 for the existing phase runner](docs/planning/p12/owner-entry-authorization-2026-10-29.md) after the committed `0.12.0` baseline and narrowed Phase 11 closeout. P1's standalone Pi GREEN/second-approval entry blocker is removed by explicit request; benchmark NOT GREEN evidence remains truthful. P8 is separate manual GUI qualification and B1–B9 security and integration closeout are unchanged. No `/activate`. Dated earlier pre-entry notes below are historical.

**CURRENT FORWARD 2026-10-29 FINAL PHASE11 STABILIZATION:** [Owner-approved final narrow exit](docs/planning/p11/final-stabilization-scope-amendment-2026-10-29.md) retains M1 visual Green, defers M2 Chat authoring and M3 Edit toggle, and supersedes the unfinished M2/M3/P14→P15–P17 execution sequence. Stabilize schema-2 Roadmap and qualify it on exact final source in real Chrome without local-model inference; preserve M2/P14 NOT GREEN, Bridge/Work/Hunts/G3 gaps and P*.txt bytes. Only a passing closeout permits a separate version-only `0.12.0` baseline. Phase 12 Pi remains unstarted pending separate standalone qualification and owner Run.

# Dope Boot Document

**CURRENT FORWARD 2026-10-29 PHASE11 ROADMAP-ONLY EXIT (DOCS/PROMPTS ONLY):** Owner narrowed P11 to independently qualified Gate-first Roadmap, large readable colored Phase UI, Chat-first source-safe typed edit of Phase/Gate/Criterion/relations, optional selected Inspector Edit, Markdown/evidence truth and unused Roadmap cleanup. [Scope](docs/planning/p11/roadmap-only-exit-amendment-2026-10-29.md); complete manual M1–M3/P14 before runner P15 cleanup and P16 integration, then final manual P17 Chrome and owner close. Gate→WorkItem→generated prompt→agent Run postponed until separate post-Pi assessment; preserve standalone Planning/Work/History and historical failures. Product 0.11.8/Phase11 OPEN/Phase12 NOT ACTIVATED. No product Run/qualification asserted by docs.

**CURRENT FORWARD 2026-10-29 V2 OWNER-RUN AUTHORIZATION:** The owner started `c11-roadmap-redesign-v2` using the runner; P1 exited preflight with no code changes. [Recorded distinct v2 execution decision](docs/tasks/c11-roadmap-redesign-v2/qualification/2026-10-29-owner-run-authorization.md) resolves the redundant written-approval blocker, not the technical P1 Gate-domain work or pending G3 Chrome evidence. Synchronize docs, validate runner stack and retry P1 without modifying authored prompt bytes. Version 0.11.8, Phase 11 OPEN; no code implementation Green claimed.

**CURRENT FORWARD 2026-10-29 GATE REDESIGN EXECUTION REPLAN (DOCS ONLY):** Original `c11-roadmap-redesign` P1 remained **NOT GREEN** after three Chrome repair cycles; the only retained runtime improvement is safe incompatible-schema no-write guidance. The owner requests smaller runner-friendly replacement [c11-roadmap-redesign-v2](docs/tasks/c11-roadmap-redesign-v2/README.md): P1–P13 runner, P14 manual Chrome, P15–P18 runner, P19 independent manual Chrome. Original authored prompts and failed evidence remain immutable; the original P1 exception does not authorize v2 execution. ADR 0040 remains canonical Phase/Gate/Criterion model; no implementation, version bump or Phase 11 Green by docs authoring.

**CURRENT LOCAL G3 P4 OWNER DECISION / 2026-10-29:** [R3 recovery and owner follow-up](docs/tasks/c11-g3-recovery/qualification/2026-10-29-r3-recovery.md) record **P4 OWNER-ACCEPTED GREEN for the native-priority result** after clean native copy outputs, owner-reported persistent statuses and an explicit owner Green direction. The `0.11.8` classifier repair passed 19/19 focused tests and the exact Chrome replay. The complete P4 **Chrome subgate remains NOT GREEN / EVIDENCE GAP**; original [P4 failure](docs/tasks/c11-g3-recovery/closeout.md) is preserved. No `npm run check`, independently verified native source/no-write proof, G3/Phase 11 close, Phase 12 activation, version change or self-commit is claimed. The forward Phase 12 docs-only decision below remains conditional on independent Phase 11 disposition.

**CURRENT FORWARD HANDOFF / 2026-10-29 — PHASE 12 BUNDLED PI (DOCS ONLY):** [ADR 0039](docs/decisions/0039-bundled-pi-local-agent-runtime.md) and [p12 plan](docs/planning/p12/phase-12-plan.md) approve bundled Pi as Dope's default eligible local agent engine, auto-wired through existing AI Center, without a separate user Pi installation; Work tools stay Dope-grant-brokered and ordinary Chat/Planning no-tools. [First p12 stack](docs/tasks/p12/README.md) P1–P8 assessed/planned/authored, **NOT EXECUTED**. Entry needs standalone Pi qualification, Phase 11 G3 P1–P4 Chrome plus owner-native and broader exit owner-disposition, and a coherent 0.12.0 version-only baseline; NO Phase 11 Green/owner close, Phase 12 activation, model default, dependency installation, implementation or version change asserted. The original Phase 12 Living Software Knowledge Model is preserved as Phase 13 under ADR 0023. Preserve historical P11/Bridge/Work evidence. Earlier handoffs below retain their original dates.

**CURRENT 2026-10-19 PLANNING BRIDGE HANDOFF — R1–R5 DESIGN ONLY:** [Latest verified source-bound D6 Work recovery](docs/tasks/c11-bridge-execution-recovery/qualification/2026-10-19-dirty-basis-final.md) proves real phase-stack candidate reject/accept, two-file promotion and Git checkpoint `c2bce6b` in disposable browser, with **56/56 focused** and **772/772 full** tests plus builds on source subsequently committed at `9be993c`. Bridge **NOT GREEN**: live History stuck Loading History (backend direct read returned 10 entries), Phase Focus P1 implementation Unknown despite checkpoint, structural `SeveritySelector` NOT IMPLEMENTED after correct Physical Map reconciliation, generation-sensitive Roadmap relink and native/manual gaps. D6 PASS in fixture; D5/D7 partial; D8 FAIL. Use approved [`c11-bridge-final-evidence` R1–R5 campaign contract](docs/tasks/c11-bridge-final-evidence/campaign-contract.md) to plan targeted existing-owner History, Phase Focus, reviewed target/relink, security/UX/native and final source-bound qualification. **Docs only / no P*.txt authored or Work started.** Preserve historical P15, recovery records, started prompts, original checkpoints, `0.11.8`, Phase 11 OPEN/NOT QUALIFIED and Phase 12 inactivity. Earlier status text below is dated history.


**CURRENT 2026-10-18/19 BRIDGE EXECUTION RECOVERY HANDOFF (DOCS ONLY):** Latest [dated stack-authoring/Work P1/P2 record](docs/tasks/c11-planning-bridge/qualification/2026-10-18-stack-authoring-execution.md) is **NOT GREEN** despite real P1 validated checkpoint and **772/772** source-bound final check. Blocking issues: generated executable P2 misreads draft/no-Run language despite explicit Work grant; phase-stack P1 bypassed separate candidate accept/reject; Phase 1 fixture vs `c11-*` Phase Focus mismatch; structural reconciliation and History incomplete; native GUI unobserved. Approved [`c11-bridge-execution-recovery` E1–E5](docs/tasks/c11-bridge-execution-recovery/recovery-contract.md) is the next **design-only** bounded scope. Secure candidate review before promotion, then future composer text, new phase-matched stack, real Work/reconciliation and final manual proof. Preserve immutable original P1–P15 and started fixture files/runs/commits, previous NOT GREEN reports, local dirty work and unrelated `c11-work-experience` UX scope. Version `0.11.8`, Phase 11 OPEN/NOT QUALIFIED, Phase 12 inactive. Do not auto-run or write executable prompts from docs-apply.


**CURRENT RECOVERY ROUTE (2026-10-18, owner-reported local P15 / DOCS ONLY):** `c11-planning-bridge` original P15 is **NOT GREEN** at locally reported `11e1f76` / `0.11.8`: Prepare Work cross-owner identity browser failure, 623 tests passed and two failed, browser/Electron builds passed, native GUI unobserved. Original P15 closeout/evidence are uncommitted and not on GitHub main. [`c11-bridge-repair`](docs/tasks/c11-bridge-repair/README.md) is a separate P1–P5 **MANUAL** loop/final qualification stack; do not auto-run, rewrite P1–P15 or touch original evidence. Local checkout+two exact failed assertions require source inspection. Phase 11 OPEN/NOT QUALIFIED; Phase 12 inactive.


**CURRENT `c11-brainstorm` FINAL CORRECTION CLOSEOUT (2026-10-17):** [Final security qualification](docs/tasks/c11-brainstorm/qualification/final-closeout.md) is **GREEN FOR THE OWNER-APPROVED CORRECTION SCOPE** at committed product `270ade0` / unchanged `0.11.8`. Fresh local-Q4 browser approval kept F1/F2 fixed; S1–S10 passed bounded live/integration checks; the 759-test aggregate and Electron build apply to identical product bytes. Original P8 NOT GREEN and repair-loop EVIDENCE GAP remain dated history. Independent native Electron GUI remains an explicit owner-accepted gap with no parity claim. Evidence updates are uncommitted pending owner review; Phase 11 OPEN / NOT QUALIFIED, H02 and Bridge/D1–D8 separate, Phase 12 inactive. Older banners below are historical.

**CURRENT FORWARD PHASE 11 SCOPE (2026-10-17, DOCS ONLY):** Owner-approved **Human-Centered Development Workflow** now comprises existing usability/Hunts, `c11-brainstorm` (P1–P7 committed at `3787c6c`; manual P8 not qualified), planned separate `c11-planning-bridge` (PB1–PB8), and final D1–D8 real Dope Builds Dope plus the original two-clean-Hunt usability exit. Use [Phase 11 plan](docs/planning/p11/phase-11-plan.md) and [ADR 0038](docs/decisions/0038-planning-bridge-and-idea-to-implementation-workflow.md). No new prompt, Run, code, version, phase Green or Phase 12 activation; Phase 11 OPEN/NOT QUALIFIED, `0.11.8` unchanged. Earlier banners are historical.

**CURRENT `c11-brainstorm` P8 REPAIR (2026-10-17):** [Repair-loop report](docs/tasks/c11-brainstorm/qualification/p8-repair-loop/2026-10-17.md) records local uncommitted source on `3787c6c` / unchanged `0.11.8`. F1 automatic canonical canvas refresh and F2 explicit correction phase membership passed bounded browser replay; final `npm run check` passed 759 tests. Mandatory security negatives and independent Electron GUI are incomplete, so disposition is **EVIDENCE GAP**. Original [P8 NOT GREEN](docs/tasks/c11-brainstorm/closeout.md) remains historical and untouched. Phase 11 OPEN / NOT QUALIFIED; H02 unrun; Phase 12 inactive. No self-commit or version bump.

**CURRENT PHASE 11 UX-003 RECOVERY QUALIFICATION (2026-10-16):** [M1 supplemental recovery](docs/tasks/c11-guidance/manual/m1-recovery-qualification.md) is **SCOPED GREEN for browser/local-Q4 UX-003** at committed product `e69d7e5` / unchanged `0.11.8`: two selected exact-wording turns and adjacent unselected, synced-state, Planning Map, saved Chat and no-write gates passed on fresh disposable fixtures. The original M1, P3 and P8 NOT GREEN records remain historical. Native Electron GUI, hosted/Codex parity and broader usability remain unqualified; Phase 11 is OPEN / NOT QUALIFIED, Phase 12 inactive. The first separate [manual Hunter](docs/tasks/p11/usability-hunt-manual.md) is ready, beginning with History → exact continuation → Work status/review, but has not run. No version bump or self-commit; earlier dated status blocks below are historical.

**CURRENT PHASE 11 UX-003 MANUAL RECOVERY DECISION (2026-10-16):** Owner-approved [single M1 verified-guidance manual repair contract](docs/tasks/c11-guidance/manual/verified-guidance-repair-contract.md), following [c11-guidance P3 NOT GREEN](docs/tasks/c11-guidance/closeout.md). **Contract/documentation only; M1 executable prompt NOT WRITTEN OR RUN; no implementation or new qualification.** It will address missing preview/confirm/old-file preservation instructions, false synced-conflict claims and unrelated Planning Map guidance in one bounded manually tested workflow; a later explicit `/prompt-write` and separate owner manual Run are required, **not `codex:phase`**. Version stays `0.11.8`; original P8/P3 Not Green, native/hosted evidence gaps, Phase 11 OPEN/NOT QUALIFIED, first separate Hunter unrun and Phase 12 inactive. Earlier status below is historical.

**CURRENT PHASE 11 UX-003 P3 RESULT (2026-10-16):** `c11-guidance` P1/P2 are committed through `3acbb6e` at unchanged coherent `0.11.8`; [manual P3 browser/local-Q4 closeout](docs/tasks/c11-guidance/closeout.md) is **NOT GREEN**. Four exact-wording turns reached the real change-file control but omitted preview/confirmation/old-file preservation; an unrelated Planning Map link turn gave misleading validated advice. The saved Chat, strict no-action/no-write behavior and old source bytes survived, but this does not qualify UX-003 or Phase 11. Preserve the earlier P8 NOT GREEN record, native/hosted evidence gaps, Phase 10 R6's limited scope, first separate [manual Hunter](docs/tasks/p11/usability-hunt-manual.md) NOT RUN and Phase 12 inactivity. P3 documentation/evidence is uncommitted; do not self-commit, bump the version or auto-run a new correction. The prior handoff below is dated history.

**CURRENT PHASE 11 UX-003 CORRECTION HANDOFF (2026-10-16):** Owner-approved [c11-guidance correction stack](docs/tasks/c11-guidance/README.md) has P1–P3 **ASSESSED, PLANNED, AUTHORED ONLY — NOT RUN / NOT QUALIFIED** at coherent unchanged `0.11.8`. P1 fixes deterministic Roadmap source-change intent matching, P2 verifies ChatBackend/ChatContextComposer help-mode/no-action routing, P3 is a **MANUAL browser/local Q4 closeout** and cannot be auto-run by the headless runner. Separate deliberate owner Run starts the implementation after `npm run codex:phase:validate -- c11-guidance`; no /activate, no version bump, no automatic hosted fallback or new Chat permissions. The [P8 Not Green](docs/tasks/p11/known-issue-closeout.md) UX-003 evidence remains historical after `266720b` committed its earlier uncommitted `0.11.8` manifest/evidence (no new GUI replay). Phase 11 stays OPEN/NOT QUALIFIED, first separate [manual Hunter](docs/tasks/p11/usability-hunt-manual.md) still NOT RUN, native GUI/hosted parity evidence gaps remain; Phase 12 inactive. Older dated routing below is history.

**CURRENT PHASE 11 P8 RESULT (2026-10-16):** P1–P7 are committed through `8cad838` / `0.11.7`. [Manual initial-tranche P8](docs/tasks/p11/known-issue-closeout.md) advanced all 13 manifests/20 pins to uncommitted `0.11.8`, passed one 738-test aggregate, and directly exercised browser Roadmap/Chat with local Q4. **INITIAL U1–U9 TRANCHE NOT GREEN:** the exact owner-reported “I linked the wrong Roadmap, how do I change it?” still misses grounded Dope help. Native GUI and other stated gaps remain; Phase 11 product is **NOT QUALIFIED / OPEN**. Next: preserve this failure, use a separately assessed owner-run bounded correction for UX-003, then fresh source-bound GUI retest; the separate [manual Hunter](docs/tasks/p11/usability-hunt-manual.md) and [ledger](docs/planning/p11/usability-issue-ledger.md) remain open. No self-commit, global model/provider/permission expansion, Phase 10 R6 relabeling or Phase 12 activation. Older "CURRENT" sections below are dated history.

**CURRENT PHASE 11 PROMPT AUTHORING (2026-10-16):** [Initial p11 known-issue stack](docs/tasks/p11/README.md) has been assessed, planned and written as P1–P8. **NOT RUN / NOT IMPLEMENTED / NOT QUALIFIED.** P1–P7 are bounded repair/integration tasks, P8 is the manual browser-required **initial-tranche** closeout, NOT Phase 11 product Green. A future explicit owner Run, without separate /activate, is required before implementation; version remains 0.11.0 until then. The [manual recurring Hunter](docs/tasks/p11/usability-hunt-manual.md) and [persistent issue ledger](docs/planning/p11/usability-issue-ledger.md) remain the open-ended discovery/repair path after this tranche. No model/provider/permission expansion or Phase 12 activation. Older entry notes below are dated history.

**CURRENT PHASE 11 VERSION HANDOFF (2026-10-16):** [Phase 11 `0.11.0` version-only baseline](docs/planning/p11/baseline.md) is committed at `70c41e617980b3d5a7f512c5a351e0b2a3e92ead` after [Phase 10 owner closeout](docs/planning/p10/phase-10-closeout.md). All 13 package manifests and 20 `@dope/*` pins changed from `0.10.16` to `0.11.0`; no product logic, tests or lockfiles changed. **The last tested and qualified product remains `0.10.16` / `af2b0f0` with R6 737/737**; the new baseline is not freshly qualified. Phase 11 ADR 0037 design is approved, **implementation not activated**; the registered panel/GUI inventory has not received Phase 11 human usability qualification. Next: inspect live registrations/GUI, then `/prompt-ass -> /prompt-plan -> /prompt-write p11`; a later explicit owner Run on an authored stack authorizes execution, without preliminary `/activate`. Preserve single saved Chat/Work, Phase 10 R4 browser-only network scope, Q4/32K explicit planning profile without global defaults, historical failures and Phase 12 inactivity. Older 'CURRENT' paragraphs below are dated history.

**CURRENT PHASE 10 OWNER CLOSEOUT (2026-10-16):** [Owner decision](docs/planning/p10/phase-10-closeout.md) records **OWNER-CLOSED / GREEN / QUALIFIED FOR THE OWNER-APPROVED RECOVERY SCOPE** at independently committed product `af2b0f031c521d5992e3f3cd2125e80f3e6ad619`, version **`0.10.16` unchanged**, based on R6's 737/737 passing full check and source-applicable R1-R5 evidence. Native Electron **UI** is qualified under R3; R4 **network** evidence is limited to the identified Codex-browser Dope tab, backend and local LM Studio. Native/independent-browser/whole-host network negatives, Q4/64K, other providers/hosts and long-term reliability remain unqualified; original P14 and earlier failure records remain historical. The Phase 10 planning profile is explicit Q4_K_M/32,768, CPU-only/parallel 4, **not a global default**. **Phase 11 design approved but not activated; Phase 12 inactive; no `0.11.0` baseline or activation is implied.** Older dated "CURRENT" sections below are historical snapshots, not executable next-step routing.


**CURRENT R6 RECOVERY CLOSEOUT (2026-10-16):** [R6 closeout](docs/tasks/c10-green-recovery/closeout.md) qualifies the independently committed `0.10.16` product tree `af2b0f031c521d5992e3f3cd2125e80f3e6ad619` (byte-equivalent local replay `4c15298`) **GREEN FOR THE OWNER-APPROVED RECOVERY SCOPE** after the final-source aggregate and assertion audit. R5 evidence `f0374f8` is byte-equivalent to its local replay. R2 continuity, R3 browser/native **UI**, R4 authority and **Codex-browser/backend/local-model** network, and R5 Q4 planning retain their stated scopes; native/independent-browser/whole-host egress remain unqualified. Exact local Q4_K_M at loaded 32768, CPU-only/parallel 4, is the scoped Phase 10 planning operating profile, not a global default; Q4/64K was not required or qualified. Historical failures and the unclassified browser crash remain. Original P14 remains Not Green. **Phase 10 still awaits a separate owner-close decision; Phases 11/12 remain inactive.** Older routing below is dated history.


**CURRENT R5 GROUP 2 RESULT (2026-10-16):** [Targeted qualification](docs/tasks/c10-green-recovery/qualification/r5-context/group-2/cycle-1.md) at final product `968780c23b4e2d9be78f02bb03d7b6b338819baa`, version `0.10.16`, is **C7 NOT GREEN / C8 GREEN for the bounded final-source browser/backend/local Q4_K_M/32768 repeat pair; Group 2 NOT GREEN**. The same saved Chat approved two source-aware linked Objective edits, but full-brief revision truth remained unreliable: the final-source heavy answer omitted supplied owner revision 9. A Codex in-app browser tab crashed during one heavy turn; cancellation/no-write is recorded, with cause unclassified. Two independent fixture snapshots passed all six final-source fixed A/B/C repeats with strict JSON, accurate facts and explicit rejected-proposal no-write. Three narrow product repairs and focused tests/builds are recorded separately from evidence; no full `npm run check` ran. Do not begin R5 Group 3 or R6, select a context default, owner-close Phase 10, or activate Phases 11/12. Older routing below is historical.

**POST-R4 REGRESSION INVESTIGATION (2026-10-16):** [Focused result](docs/tasks/c10-green-recovery/qualification/post-r4-regression.md) at product `715066e436dc1767463ce45ac6edf95588f960b5`, version `0.10.16`, classified the recorded Work transcript failure as an old incomplete test fixture and passed 64 focused/adjacent tests after correction. The R4 document-wide image CSP had excessive scope; a shared Chat/AgentRun renderer repair omits image tokens before DOM creation, with final browser Chat/Work observation and a live local receiver showing no model-image request. R2/R3 Green and R4 Green **for the owner-approved browser scope** remain source-applicable at the repaired seam; their historical source-bound evidence is unchanged. Native/independent Chrome and whole-host egress remain excluded. R5/R6 are unstarted; Phase 10 remains NOT GREEN / NOT OWNER-CLOSED, Phases 11/12 inactive. Full `npm run check` was not run. Older routing below is historical.

**CURRENT R4 BROWSER-SCOPE RESULT (2026-10-16):** [R4 final browser qualification](docs/tasks/c10-green-recovery/qualification/r4-authority-egress/final-browser-qualification.md) is **R4 GREEN / QUALIFIED FOR BROWSER SCOPE** at product source `9186110998f3ae1a24229b76f36ffe000c6b0486`, version `0.10.16`. The owner-approved eight-assertion contract passed for the Dope Codex-browser tab, actual backend and local Q4_K_M/32768. An untrusted Markdown image egress defect was fixed in `9186110`, rebuilt and retested. Independent Chrome/native Electron, unrelated shared-browser and whole-host no-egress remain excluded; old Group 2 cycle 1 and supplemental Not Green observations remain historical. R1 READY, R2/R3 Green in their recorded scopes, R4 Group 1 Green; R5/R6 not begun. Phase 10 remains NOT GREEN / NOT OWNER-CLOSED; Phases 11/12 inactive. No global model default changed. Older routing below is historical.

**R4 BROWSER SCOPE AMENDMENT BEFORE QUALIFICATION (2026-10-16; historical routing):** [R4 Group 2 browser-scope contract](docs/tasks/c10-green-recovery/qualification/r4-authority-egress/group-2/browser-scope-contract.md) now targets Dope in the Codex browser plus its actual backend and local Q4_K_M/32768 model. Qualify eight explicit assertions with legitimate tab/service attribution; reuse source-applicable direct evidence and collect only gaps. Independent Chrome and native Electron replay, unrelated shared Codex browser traffic and whole-host no-egress are outside this supported decision. The older Group 2 cycle remains historically **NOT GREEN** under its original boundary. R4 overall remains pending until all browser assertions pass; then the permitted verdict is **R4 GREEN / QUALIFIED FOR BROWSER SCOPE**, with desktop/network exclusions. Do not start R5 before that verdict, move to R6, change global model settings, owner-close Phase 10 or alter `0.10.16`. Older routing below is dated history.

**CURRENT RECOVERY AFTER R4 REPAIR GROUP 2 CYCLE 1 (2026-10-16):** [Owner-monitored Group 2 cycle 1](docs/tasks/c10-green-recovery/qualification/r4-authority-egress/group-2/cycle-1.md) is **NOT GREEN** at unchanged product source `00121646f6b5f3d66e06e3cd320935a76dc73353`, version `0.10.16`. A real explicitly selected local Q4_K_M/32768 saved-Chat linked Objective proposal, preview, approval, revision-4 write, fresh no-action retry, cancellation and backend restart were observed with owner-run network tracing. Chrome made external sends in both Dope and blank-page profiles; Electron made an unclassified external connection attempt. Shared in-app-browser traffic, native Q4 UI coverage and trace-loss/destinationless-path limits remain unresolved. R4 Group 1 remains Green in its recorded scope; overall R4 NOT GREEN. R5/R6 must not begin. R1 READY, R2/R3 Green in recorded scopes; Phase 10 NOT GREEN / NOT OWNER-CLOSED; Phases 11/12 inactive. Older routing below is historical.

**CURRENT RECOVERY AFTER R4 REPAIR GROUP 1 (2026-10-16):** [R4 Group 1](docs/tasks/c10-green-recovery/qualification/r4-authority-egress/cycle-1.md) is **GREEN / QUALIFIED for integrated authority only** at product `00121646f6b5f3d66e06e3cd320935a76dc73353`, version `0.10.16`. Live Theia RPC and disposable projects proved owner/approval/source boundaries, Planning Map adoption isolation and pending-sync recovery; a confirmed linked Markdown publication race was repaired and retested. R2/R3 remain Green for their source-applicable recorded scopes. **R4 overall is NOT GREEN; Group 2 monitored local Q4 egress remains unrun and must not start automatically.** R5/R6 unrun, context default undecided, Phase 10 NOT GREEN / NOT OWNER-CLOSED, Phases 11/12 inactive. Older paragraphs below are dated history.

**CURRENT RECOVERY AFTER R2 (2026-10-15):** `c10-green-recovery` R1 is READY for scoped R4 instrumentation (commit `194609f`). [R2](docs/tasks/c10-green-recovery/qualification/r2-continuity/family-summary.md) completed **NOT GREEN** at documentation HEAD `e7f46f1a18640184c3ae98197e0497936c745856`: browser-visible saved Roadmap/Chat restart, explicit external Markdown reconciliation and correct fresh local Q4_K_M/32768 revision-6 answer, plus Phase 5/6/7/9/10 historical statuses, all PASSED. An accepted foreign-owner application write denial was **not delivered** (RoadmapService Socket.IO transport unacknowledged); a new model-generated greenfield attempt returned **`Local generation failed` before proposal**. R3 native/browser UI is next and independent; **R4 owns the live foreign-owner RPC/denial and monitored Q4 egress**, and **R5 owns actual Q4-generated greenfield approval/freshness before context comparison**. R6 must audit both independently. Product source `c8c41f9` / version `0.10.16` unchanged; original R2/P10/P14 and Phase 10 NOT GREEN; no owner-close or successor phase activation.

**CURRENT 2026-10-15 RECOVERY ROUTE (post-R1):** `c10-green-recovery` [R1 cycle-1](docs/tasks/c10-green-recovery/qualification/r1-infrastructure/cycle-1.md) is **READY for R4 instrumentation** at evidence commit `194609f97f7a4f451e5fadb10f941eaef977f087`, with directly operated native Electron, independent Chrome/backend restart, and owner-run IPv4/IPv6 TCP/UDP connected-socket and `sendmmsg` monitor calibration. This is not actual whole-app no-egress or full GUI qualification; Chrome/Electron external startup connects remain unclassified. **Manual R2–R6 prompts are now authored but NOT RUN**: R2 continuity → R3 browser/native UI → R4 authority/egress using owner-run `network-r1-v2.bt` → R5 Q4 context → R6 new final supplemental closeout. Original `c10-roadmap-qualify` P14 remains NOT GREEN on unchanged product `c8c41f9daf00936a212a4bbed18498c1cf44d57e` / `0.10.16`, Q4_K_M/32768 provisional, Phase 10 NOT OWNER-CLOSED, Phases 11/12 inactive; older routing below is dated history.

**CURRENT PHASE 10 RECOVERY (2026-10-15):** Prior c10-roadmap-qualify manual P14 is **NOT GREEN / NOT QUALIFIED** at retained product source c8c41f9daf00936a212a4bbed18498c1cf44d57e, version 0.10.16, despite a passing exact-source full aggregate. Separately approved [c10-green-recovery](docs/tasks/c10-green-recovery/README.md) is **PLANNED / NOT EXECUTED**; only manual **R1 native GUI and all-process egress instrumentation preflight is authored**, R2–R6 are planned. P9 later Green and old P10–P14, P16/P19 Not Green are unchanged; do not rerun exhausted cycles. Q4_K_M/32768 is provisional, default undecided. Phase 10 NOT OWNER-CLOSED, Phases 11/12 inactive.

**CURRENT 2026-10-15 P14 DISPOSITION:** `c10-roadmap-qualify` is **CORRECTION NOT GREEN** on exact committed product source `c8c41f9daf00936a212a4bbed18498c1cf44d57e`, package `0.10.16`; see `docs/tasks/c10-roadmap-qualify/closeout.md`. P9's separate later Green carries through a final-source applicability audit; P10–P13 remain Not Green. Q4_K_M/32768 is provisionally usable only when explicitly selected; the context default is undecided. Native Electron GUI, whole-app egress and remaining live gates are open. P14 is complete; Phase 10 is not owner-closed, Phase 11/12 inactive. Earlier P14 handoff below is historical.

**CURRENT 2026-10-15 HANDOFF:** Manual P13 has one source-bound **NOT GREEN** cycle after P12 at product source `c8c41f9daf00936a212a4bbed18498c1cf44d57e`. Q4_K_M was actually loaded at 32768 for an approved local saved-Chat edit and recovery/restart negatives; whole-app egress and native Electron coverage remain unproved. See `docs/tasks/c10-roadmap-qualify/qualification/post-correction-rerun-1/loop-5-authority/`. **P14 is next** for exact-source reconciliation, one final aggregate and the sole correction disposition. P10–P13 remain independently Not Green, context default UNDECIDED, Phase 10 NOT GREEN / not owner-closed, `0.10.16`, Phase 11/12 inactive. Earlier P12→P13 execution-priority text below is historical.

**CURRENT PHASE 10 MODEL/QUALIFICATION ROUTE (2026-10-15):** Manual P11 has TERMINATED **NOT GREEN after three cycles** at product source `cf8a07eb53fe764deadd2cbe70319a052714b339`; evidence/closeout is committed on main as `ebfac0a`. Its cycle 3 used **Q3_K_L** (CPU-only, parallel 4) and independently loaded 16,384 / 32,768 / 65,536. All three completed the observed no-action/heavy-brief Chat turns; the 43,270-byte brief was fully included only at 64K, with **no material response-quality gain shown by that single request**. Completion times were 24.723 / 61.582 / 94.175 seconds, **not** comparable Q4 performance or a reliability benchmark. Required approved edits/next-turn per-profile, longer sessions, negatives, first-token and repeat timing are unqualified; final context default **UNDECIDED**. **Owner now explicitly designates local `qwen3-coder-30b-a3b-instruct@q4_k_m` at loaded context `32768` as the *provisional P12/P13 test configuration*, NOT a P11-proven winner or global application default.** Run P12 then P13 with this model actually loaded and selected, record real Q4 functional/restart/security evidence, then P14 reconcile on final source and qualify or defer the default. Do NOT restart P11's exhausted cycles; do not replace historical Q3 evidence, silently switch saved Chat/AI Center roles, assume 64K Q4 works, invent new live proof, or weaken independent P10/P12/P13/P14 gates. Phase 10 remains NOT GREEN; version `0.10.16`; Phase 11/12 inactive.

**Current execution priority:** Manual P12 browser/native Roadmap and saved Chat using explicitly selected Q4_K_M loaded at 32768, then P13 authority/egress on that same configuration; P14 reconciles. Do not run P11 again.

> **LATEST 2026-10-15 P11 SELECTION ROUTE:** **Current 2026-10-15 fast P11 owner routing:** Q4_K_M is the explicit local planning reference, 32K is the provisional starting point, and P11 is a **15-25 minute target / 30-minute hard-stop** short 16K/32K matched comparison with actual 64K feasibility attempt. P11 selects a **provisional** winner, not a qualified production default. P12 must collect longer real Chat/Roadmap/restart evidence for that exact model/context; P13 must collect selected-model security, authority, cancellation, locality, resource and process-egress evidence; P14 alone reconciles the result on the final source and confirms or defers the context default. Do not demand the former repetitive full workload matrix at all three profiles. Q3 P11 cycles 1-2 remain truthful and the only remaining authorized P11 cycle is 3; P10 remains NOT GREEN, version stays `0.10.16`, no silent default/provider/role change or Phase 10 owner-close. Consult current manual P11, P12, P13 and P14 instructions rather than historical repeated-matrix language.

**Owner-selected local-planning reference (2026-10-15):** Use `qwen3-coder-30b-a3b-instruct@q4_k_m` from local LM Studio for Dope's manual P11 benchmarking, with **32,768 total tokens as the provisional starting reference**, not a qualified final context default. Compare genuine 16,384 / 32,768 / 65,536 loaded configurations on this same Q4_K_M model; choose the smallest reliable context or record the default as undecided. George's Q4/32K and 12/12 synthetic context-ladder records are historical feasibility evidence, NOT Dope's P11 qualification or proof of 64K. Q3_K_L P10 evidence and P11 diagnostic cycles 1-2 remain historical and distinct. This is a documentation-level *preferred reference*, not an automatic global runtime setting: never override an explicit selected/saved Chat model, AI Center role, or hosted/Codex provider configuration. Version `0.10.16`, manual approval, local-only controls and Phase 10 NOT GREEN remain unchanged.

**Current source reality:** P10 completed three Q3_K_L manual cycles and remains Not Green. P11 contains two Q3_K_L diagnostic cycles and later committed context fixes; do not reset its repair cycle accounting silently, and use Q4_K_M only for new explicitly verified profile results.

> **CURRENT 2026-10-14 PHASE 10 QUALIFICATION ROUTE:** Current accepted qualification route (2026-10-14): c10-better-planning P5 is SCOPED GREEN / OWNER-ACCEPTED at 824eaa1, and c10-horizontal-color P11 is SCOPED GREEN / QUALIFIED at a06cf33 with its committed-source replay, now documented through 5197029. Manual P9 already has a distinct GREEN source-bound requalification in qualification/loop-1-markdown/requalification-1/ (commits 8f66078 and c7711fd); preserve original three-cycle NOT GREEN. Do NOT rerun all P9 checks by default. First perform a concise source/seam/fixture applicability review comparing P9's qualified source to the current candidate and log it under qualification/post-correction-rerun-1/loop-1-markdown/source-applicability.md. Carry forward directly observed unchanged-seam proofs with explicit citations and source hashes; replay only P9 gates invalidated by later source changes, or unresolved evidence gaps. An inherited P9 GREEN result is conditional on passing that review, not a claim of new live execution at this SHA. Run fresh P10, P11, P12 and P13 manual family qualification and P14 sole final exact-source aggregate. No /activate, no runner execution of manual gates, no Phase 10 Green/owner-close or Phase 11/12 activation.

This is the session router for repository-aware work in jfin602/dope.

Before substantial repository-aware planning, implementation, review, architecture work, roadmap work, or documentation changes:

1. Read this file.
2. Read AGENTS.md.
3. Read the narrowest relevant current docs.
4. Inspect current source and tests before making implementation claims.

## Current state

**2026-10-13 Phase 10 qualification routing (latest, after horizontal correction):** `c10-roadmap-qualify` P1–P8 completed implementation through `bcf2b628f`, followed by `c10-horizontal-color` P1–P6 committed through `ddbac418` (P1–P5 product implementation `f5b705691`) at unchanged `0.10.16`. The horizontal six-status/full-editor/overlay correction is **implemented, not live qualified**. Actual browser-tool qualification is five manually run families `docs/tasks/c10-roadmap-qualify/manual/P9`–`manual/P13` (Codex/Markdown; local-model/greenfield; 16K/32K/64K contexts; browser/native/Chat UI; authority/whole-app egress), up to three focused repair cycles each, and manual P14 the **sole exact-source aggregate/final disposition**. Root P9 remains a runner-compatible handoff only. Do not rerun a completed implementation stack or require `/activate`; share safe evidence/fixtures and recheck changed UI seams. Historical P16/P19 remain NOT GREEN, Phase 10 not owner-closed, Phase 11/12 inactive.

**2026-10-13 correction P19 closeout:** `c10-roadmap-create-sync` P1–P18 was independently committed, and P19 qualified exact final product source `71d91efb3668e57816bb031f82ab309acea17cfc` at unchanged `0.10.16`. The full check passed 671/671 with browser/Electron builds, but manual P19 is **NOT GREEN**: valid local-model approval/persistence, full linked conflict/recovery, greenfield, whole-app egress and direct native Electron GUI evidence remain open. See `docs/tasks/c10-roadmap-create-sync/closeout.md`. Historical P16 stays NOT GREEN; Phase 10 is not owner-closed and Phases 11/12 remain inactive. The activation-only paragraph below records the earlier entry state.

**2026-10-13 Phase 10 correction activation:** The owner authorized `c10-roadmap-create-sync` P1–P18 for implementation with P19 as sole manual T3, under `docs/planning/p10/c10-roadmap-create-sync-activation.md`. This is the **unchanged-version `0.10.16` correction**, not a second `p10` run, and it has **NOT been executed or qualified**. Confirm actual local HEAD/worktree and run `npm run codex:phase:validate -- c10-roadmap-create-sync` before execution; protect all existing user files/deletions. Historical Phase 10 P16 remains **NOT GREEN / NOT OWNER-CLOSED**, and Phase 11/12 remain inactive. Earlier activation-only descriptions below are historical.

**2026-10-12 Phase 10 P16 qualification update:** P1–P15 implementation reached committed `0.10.15`; P16 established exact committed `0.10.16` source `27ab84e2aaf424b17e1d90ccc5016f8af858661f`. The final aggregate passed, but direct qualification is **NOT GREEN**: the Roadmap has no UI import/create entry for existing Markdown, and ordinary Chat rejects selected checkpoint context before the ready local model can act. See `docs/tasks/p10/closeout.md` for the observed passes and remaining gates. Phase 10 is not owner-closed; Phase 11/12 remain inactive. Earlier activation-only descriptions below are historical routing snapshots.

**CURRENT STATE (2026-10-12) — Phase 9 Developer Continuity / right-toolbar History is GREEN / QUALIFIED at exact source `af3447ccc419cc9c06051dbd4046a9145d7bf0ae`, package `0.9.35`; now OWNER-CLOSED / GREEN / QUALIFIED by explicit owner decision on 2026-10-12. The coherent successor version baseline is `0.10.0`; Phase 10 was separately OWNER-ACTIVATED on 2026-10-12 without implementation or qualification.** The bounded final loop proved a real authorized WorkItem AgentRun through Dope validation, explicit review and promotion; truthful History navigation and restart; two repeatable grounded local Qwen explanations; OS-observed loopback-only inference with no automatic model invocation; and one full 556/556 aggregate with browser/Electron builds. See `docs/tasks/p9d/final-qualification.md`. Original P13 and five-cycle repair-loop Not Green evidence remain historical and unchanged.

**2026-10-12 Phase 10 implementation routing (ADR 0036):** Phase 10 Unified Roadmap & Local-First AI Planning is documentation-approved only: checkpoints, correction branches, Ideas/Issues, in-place left inspector, real Chat co-editing through shared revision-safe planning actions and local-small-model/no-model qualification. The newly approved Phase 11 Human-Centered UI audit follows Phase 10 under ADR 0037; former Living Software Knowledge Model becomes inactive Phase 12, ADR 0023 safety unchanged. **Phase 10 P1–P16 is OWNER-ACTIVATED** by `/activate p10` with a separate authorization in `docs/planning/p10/activation.md`; this does not implement or qualify the Roadmap, and P16 remains manual. Phase 9 is owner-closed. No automatic agent run, source change or phase-version bump is implied.

**2026-10-12 theme correction routing:** `c9-theme-fix` has been retargeted from its original `0.9.23` draft to unchanged qualified `0.9.35` for execution. It is strictly palette/contrast/theme-isolation work, NOT Phase 11's all-panel usability audit; inspect the live checkout and do not run concurrent mutating stacks. No theme source implementation or qualification is claimed here. Existing correction version targets are not automatically rebased onto `0.10.0`; reconcile against the checkout before running.

**2026-10-12 correction:** ADR 0035 accepts Codex as an ordinary Chat provider using the same secure ChatGPT-plan connection and a distinct no-tools Responses adapter. Correction `c9-codex-chat` remains documentation/prompt-authoring only at its separately defined unchanged correction version, NOT IMPLEMENTED or Green. Keep correction scope and evidence separate from qualified `p9d`; do not run superseded p9c P10. See `docs/decisions/0035-codex-conversational-chat.md` and `docs/tasks/c9-codex-chat/`.

**Product Phase 5 — Visual Software Planning is OWNER-CLOSED FOR SEQUENCING.** The retained Phase 5 source at `0.5.11` remained Not Green because P11 never completed one clean end-to-end A-I qualification replay and P12 was not executed. The owner explicitly accepted those gaps for sequencing on 2026-10-02; no failed or missing evidence is relabeled Green. The closeout transition commit `710edb362f9881ab41215705db4f08d8daca6293` established the coherent `0.6.0` successor baseline.

**Product Phase 6 — Flow is OWNER-CLOSED FOR SEQUENCING at `0.6.8`; P8 remains Not Qualified.** P7 reached a bounded Green result at `0.6.7`, while its earlier Not Green records remain historical. The owner accepted P8 G/H exact-candidate evidence gaps for sequencing only on October 3, 2026. See `docs/tasks/p6/closeout.md`. Phase 5 P11 Not Green/P12 unexecuted truth remains unchanged. **Product Phase 7 is OWNER APPROVED / QUALIFIED / CLOSED at the actual `0.7.31` source. Product Phase 8 is OWNER-ACTIVATED at coherent `0.8.0` despite the retained Not Green `c7-chat-project-grounding` closeout.** Phase 7B AI Center is Qualified/Closed and Phase 7C integrated qualification/final audit completed. The planned `0.7.32` version transition did not materialize, so no `0.7.32` artifact is claimed. The bounded post-closeout correction `c7-chat-project-grounding` executed at unchanged `0.7.31` and closed **Not Green**. On 2026-10-05 the owner explicitly accepted those retained grounding qualification gaps for sequencing into Phase 8; they are not relabeled Green. Its activation commit is `59c7f72` at `0.7.0`. P1-P12 plus the bounded P12 blocker correction implement/exercise the 7A path; P13 records the evidence without qualifying missing 7B/7C scope. ADR 0025 also approves bounded correction `c7-chat-conversation-ux` at unchanged `0.7.13`: fixed Chat header + scrolling transcript + fixed unified composer, safe formatted assistant output, compact metadata, respectful stream-follow behavior and durable per-Chat ten-color organizational identity. That correction is **GREEN / QUALIFIED**; Phase 7B and Phase 7C are complete. ADR 0026 remains the AI Center/role-routing authority, and ADR 0027 owns the approved Phase 8 coding-agent direction; ADR 0028 owns isolated candidate execution and authoritative promotion; ADR 0029 owns the separate Dope-owned required candidate-validation boundary. See `docs/tasks/p7/closeout.md` and `docs/tasks/p7c/P8-roles-routing-qualification-evidence.md`. Mutation/delegation **was deferred in Phase 7**; 8B–8D implementation followed, with Phase 8D now qualified by `c8-fix` P6.

`c5-smap-readability` and the other Phase 5 corrections remain retained implementation/history. Their commit subjects or partial browser observations do not create a standalone Green claim beyond recorded evidence.

Foundation Spike 0 is qualified and owner-closed at commit `425b89d222e1542815af9e38aaa21a4e5a472cb7`, package `0.0.6`, on Eclipse Theia 1.75.0. The exact qualification and retained Evidence Gaps remain in `docs/tasks/p0/closeout.md`.

**Product Phase 5 — Visual Software Planning is owner-closed for sequencing.** Product Phase 4 — Physical Map remains Qualified/Green for its approved core scope at committed `0.4.6` (`fac88712bb55176d3d6d54fbe6034de8b0f801ff`). The architecture-discovery follow-ons remain truthful history: `c4-smap-synth`, `c4-smap-gemini-provider`, `c4-synth-improvements`, and `c4-synth-coverage-review` are owner-closed **Not Qualified** with useful implementation retained. `c4-smap-storage` and `c4-color-theme` are **GREEN / QUALIFIED** at unchanged `0.4.6`. Product Phase 6 — Flow used the coherent `0.6.0` baseline established by Phase 5 owner closeout and is now owner-closed at `0.6.8`.

**ADR 0008 remains the naming/workbench-placement authority; ADR 0009 establishes architecture-discovery/developer authority; ADR 0010 governs sMap initialization and AI-assisted synthesis; ADR 0011 governs the local-first bootstrap; ADR 0012 governs hierarchy-first synthesis/progress/performance; ADR 0013 governs compact shared provider contracts as amended by ADR 0022; ADR 0014 governs responsibility-oriented decomposition/review and its owner sequencing amendments; ADR 0015 governs optional root `MODULES.md` bootstrap intent; ADR 0016 governs Dope Dark visual identity and theme boundaries; ADR 0017 governs Phase 5 Planning Maps, transformations, WorkItems, target adoption, staleness/rebase and reconciliation; ADR 0018 governs resumable unaccepted sMap review work; ADR 0019 amends Planning Map basis semantics and Physical Map input isolation; ADR 0020 inserts the provider-free directional projection before AI Presence; ADR 0021 amends its scope and product term to **Flow**, with execution/control relationships first and data semantics as optional evidence-backed enrichment; ADR 0022 separates sMap synthesis strategy from the reusable Model Runtime/provider lifecycle and authorizes the bounded pre-Phase-7 `c6-branch-seam` correction; ADR 0023 establishes Product Phase 10 as the Living Software Knowledge Model with deterministic-first, local-first background alignment, explicit hosted escalation, and no silent canonical mutation; ADR 0024 establishes **Architecture** as the canonical user-facing structural term and a permanent **Edit Architecture** workspace without changing Software Map/Physical Map/Flow/Planning Map meanings; ADR 0025 establishes Dope-owned durable Chats and reusable ChatPanels as the Phase 7A conversational/AI Presence boundary; ADR 0026 establishes the application-global AI Center, immutable connection/model identity, secure connection management, deterministic role policy, constrained fallback and routing provenance for Phase 7B/7C.** Canonical product terms remain **Software Map (sMap)**, **Physical Map**, and **Planning Map**; **Architecture** names the structural System -> Subsystem -> Component view/editor, while **Flow** is a Physical Map behavioral/execution projection, not a fourth durable map. AI interprets deterministic evidence; it does not create evidence. The developer owns canonical System / Subsystem / Component identity. Phase 7 read-only AI Presence is complete. Mutation/tool authority remains deferred until Phase 8 activation under ADR 0027.

Phase 2's P6 `0.2.6` evidence-only audit remains **Not Qualified**. The owner subsequently explicitly closed Phase 2 for sequencing and authorized Phase 3 from a coherent `0.3.0` baseline. This owner disposition does not relabel the P6 audit Green or erase its evidence gaps. The retained Phase 2 gaps are the initially hidden legacy-migration entry, unproved dirty same-renderer workspace switch, lack of exact `0.2.6` native artifact launch/direct native visual Project Mind use, and inherited Phase 1 gaps where applicable. See `docs/tasks/p2/closeout.md` and `docs/planning/p3/activation.md`.

The September 28, 2026 Phase 1 P6 closeout also remains **Not Qualified** at `dac6e57275134fc610d8c0c6e2620a90d7d58c2f` (`0.1.6`). Its historical failures are preserved. Neither the Phase 2 sequencing waiver nor the Phase 3 owner-close changes that evidence.

Phase 3 added human-first live Planning on top of Project Mind and qualified it at `0.3.6`. Correction `c3-remove-planning-instruments` then removed that complete live subsystem before Phase 4 while preserving its historical plans/evidence. Phase 4 started clean at `0.4.0` with no Phase 3 Planning compatibility obligation. ADR 0010/0011 authorize only the narrow pre-Phase-7 sMap synthesis provider needed by c4. **Phase 5 visual planning and Phase 6 Flow are retained as owner-closed implementation; Phase 7 is Qualified/Closed at the actual `0.7.31` source under ADR 0025/0026.** Historical P12/P13 and `c7-chat-project-grounding` Not Green evidence remain unchanged. Phase 8 is activated at `0.8.0` under ADR 0027; Phase 8A's historical scope was Codex-in-AI-Center only; Phase 8B subsequently introduced isolated mutation-capable agent execution under ADR 0028.

The qualified substrate remains:

**Foundation Spike 0 — Theia substrate qualification**

Qualified spike baseline:
- Eclipse Theia 1.75.0;
- desktop target: Electron;
- Node 24 major;
- Linux AppImage packaging;
- typed frontend/backend seams;
- bounded presentation customization without broad private/internal coupling.

Historical planning source:
- docs/foundation-context.md

If the historical source conflicts with a later current contract, the current contract wins and the conflict should be resolved explicitly.

Current authority:
- docs/VISION.md
- docs/PRINCIPLES.md
- docs/PRODUCT-MODEL.md
- docs/ARCHITECTURE.md
- docs/THEIA-SPIKE.md
- docs/project-overview.md
- docs/workflow.md
- docs/stability-contract.md
- docs/roadmap/mvp-roadmap.md
- docs/planning/foundation-spike-0/decision-record.md
- docs/planning/foundation-spike-0/qualification-plan.md
- docs/planning/p1/phase-1-plan.md
- docs/planning/p2/phase-2-plan.md
- docs/planning/p2/activation.md
- docs/planning/p3/phase-3-plan.md
- docs/planning/p3/activation.md
- docs/planning/p4/phase-4-plan.md
- docs/planning/p4/activation.md
- docs/planning/p5/phase-5-plan.md
- docs/planning/p5/activation.md
- docs/planning/p6/activation.md
- docs/planning/p6/phase-6-plan.md
- docs/decisions/0004-model-provider-independence.md
- docs/decisions/0005-progressive-self-development.md
- docs/decisions/0006-codex-reference-ai-bootstrap.md
- docs/decisions/0007-software-model-centered-product-architecture.md
- docs/decisions/0008-software-map-terminology-and-workbench-placement.md
- docs/decisions/0009-architecture-discovery-and-developer-authority.md
- docs/decisions/0010-smap-initialization-and-ai-assisted-architecture-synthesis.md
- docs/decisions/0011-local-first-smap-synthesis-bootstrap.md
- docs/decisions/0012-hierarchical-smap-synthesis-and-analysis-progress.md
- docs/decisions/0013-compact-smap-stage-contracts-and-local-gemini-providers.md
- docs/decisions/0014-responsibility-oriented-smap-decomposition-and-review.md
- docs/decisions/0015-modules-bootstrap-architecture-seed.md
- docs/decisions/0016-dope-dark-visual-identity.md
- docs/decisions/0017-visual-planning-map-and-work-model.md
- docs/decisions/0018-resumable-smap-review-work-state.md
- docs/decisions/0019-planning-basis-semantic-identity.md
- docs/decisions/0020-data-flow-physical-map-projection.md
- docs/decisions/0021-flow-physical-map-behavioral-projection.md
- docs/decisions/0022-smap-synthesis-model-runtime-seam.md
- docs/decisions/0023-living-software-knowledge-model-and-local-first-background-alignment.md
- docs/decisions/0024-persistent-architecture-editing-and-canonical-architecture-terminology.md
- docs/decisions/0025-durable-project-chat-and-chatpanel-ai-presence.md
- docs/decisions/0026-ai-center-and-role-based-model-routing.md
- docs/decisions/0027-phase-8-coding-agent-execution-and-codex-reference-runtime.md
- docs/decisions/0033-optional-development-sessions-and-linked-work.md
- docs/planning/p8/phase-8-plan.md
- docs/planning/p7/phase-7-plan.md
- docs/planning/p9/phase-9-plan.md
- docs/planning/p9/phase-9b-plan.md
- docs/decisions/0034-developer-continuity-and-right-toolbar-history.md
- docs/decisions/0036-unified-roadmap-and-local-first-ai-planning.md
- docs/planning/p10/phase-10-plan.md

## Product premise

Dope is an AI-native software development environment in which the programmer remains the protagonist and AI amplifies the programmer's existing abilities.

> At the end of a four-hour session, the developer should understand the software better than they did when they started, while accomplishing dramatically more than they could alone.

> The environment should ensure that the understanding survives the session.

Dope should feel like an exoskeleton for programming, not a replacement programmer.

The fundamental experience is the developer's sustained work and understanding, not a prompt or mandatory Development Session record.

## Initial roadmap

The initial sequence is intentionally small:

Foundation Spike 0 — qualify Theia
-> Phase 1 — IDE Alive
-> Phase 2 — Project Mind
-> Phase 3 — Planning Foundation
-> correction c3 — remove Planning instruments
-> Phase 4 — Physical Map
-> correction c4 — architecture discovery + developer authority
-> correction c4-hierarchical — hierarchy-first sMap synthesis + visible progress
-> correction c4-coverage — coverage diagnostics + iterative branch review
-> correction c4-storage — project-local sMap persistence
-> visual identity alignment — match app palette to Dope logo
-> Phase 5 — Visual Software Planning (owner-closed for sequencing)
-> Phase 6 — Flow (owner-closed for sequencing)
-> correction c6-smap-outline — compact left Architecture outline + shared selection reveal
-> correction c6-smap-sidebar-density — compact controls/status + dense kind-coded outline
-> correction c6-edit-architecture — permanent Edit Architecture workspace
-> correction c6-branch-seam — synthesis strategy / Model Runtime seam
-> Phase 7 — AI Presence
-> Phase 8 — Scoped Delegation / Coding Agent
-> Phase 9 — Developer Continuity / right-toolbar History
-> Phase 10 — Unified Roadmap & Local-First AI Planning (ADR 0036; design only)
-> Phase 11 — Human-Centered UI / Usability Qualification (ADR 0037; design only)
-> Phase 12 — Living Software Knowledge Model (ADR 0023; inactive)

Do not pull later-phase concepts forward merely because they already exist in the long-term product model.


## Product shape

BUILD includes editor, terminal, debugger, tests, source control, runtime, agent execution when delegated, and code review.

THINK includes notes, ideas, questions, research, decisions, plans, architecture, and exploration.

These are different views into the same project state.

The software project is the center of gravity. Dope's core architecture hierarchy is Project -> System -> Subsystem -> Component -> Code. Deterministic analysis produces independently verifiable architecture evidence and signals. Hierarchy-first bounded synthesis builds a global skeleton, discovers and challenges Systems, then descends per System into Subsystems/Components before reconciliation and targeted verification; the developer owns canonical architecture. The Physical Map shows how implementation realizes or diverges from that authority; Visual Software Planning references the resulting identities and derives the future work model from graph transformations before reconciliation after implementation.

The intended knowledge lifecycle is:

Observation -> Idea -> Explore/Research -> Decision -> Plan -> Task -> Implementation -> Validation -> Project Knowledge

## Locked architecture direction

Theia is the initial IDE/workbench substrate.

The product architecture is not "Theia IDE + plugins."

Current layers:

Dope desktop / Theia workbench
-> Dope presentation adapters and widgets
-> Application / orchestration
-> Project Intelligence / Software Map / Visual Software Planning / Flow
-> Code-analysis and persistence adapters

Later AI layers:

Agent Runtime
-> Model Runtime / Tool Runtime / Authority
-> provider and execution adapters

Project Intelligence, Planning, and later Agent Runtime remain presentation-independent.

General Theia AI reuse may be introduced selectively behind an adapter when AI Presence is implemented. ADR 0011 separately permits the narrow local synthesis adapter/runtime plumbing required by c4. Theia AI agent/chat abstractions do not define Dope's product domain.

## Project Mind

Project Mind is the developer-facing durable project memory.

Project Intelligence is the internal domain/service boundary that implements it.

Initial Project Mind scope begins with:
- Note
- Idea
- Question
- Decision

Phase 3 added Plan/PlanStep/Task as an internal planning model; correction `c3-remove-planning-instruments` has removed that live implementation. Phase 4 now adds the Physical Map from the clean `0.4.0` baseline; Phase 5 designs the forward Visual Software Planning/work model from scratch. Later phases add Agent Mind, Developer Continuity, ChangeSet, Validation and Research; DeveloperSession is a superseded historical product implementation.

Chat is one interface for manipulating project state. Chat history is not canonical product state.

## Model and provider independence

Dope is not married to any model, model family, provider, hosted service, local runtime, or provider-native chat/session format.

First-class compatibility targets include:
- OpenAI / ChatGPT / Codex
- local models and local inference runtimes
- future providers through replaceable capability-based adapters

No provider owns Project Mind, Planning, Agent Mind, Sessions, Authority, Decisions, or Validation.

The current GPT-6 Sol/Codex repository workflow is a development-tooling choice, not Dope's runtime architecture. ADR 0011 selects LM Studio + Qwen3-Coder-30B-A3B-Instruct as the first reference implementation only for c4 sMap synthesis. ADR 0006 separately keeps Codex/OpenAI as the first reference AI implementation for general Phase 7 qualification. Neither bootstrap choice weakens provider independence.

## Progressive self-development

Dope should progressively become capable of developing its own repository:

external bootstrap
-> Dope as editor
-> Dope as project brain
-> Dope as planner
-> Dope maps Dope
-> Dope visually designs Dope
-> Dope as agent supervisor
-> Dope develops Dope

This is a qualification overlay across the existing roadmap, not a new early phase.

There is no privileged self-development mode. The Dope repository uses the same product, provider, authority, execution, validation, and session contracts as any other project.

Dope must remain repairable without Dope through conventional source, Git, build, test, and recovery tooling.

## Authority

When mutation-capable AI is introduced, models do not receive direct filesystem/process mutation authority.

AI -> ProposedAction -> Authority/Permission Layer -> ToolExecutor -> effect

Observation and mutation permissions are distinct.

Human, AI, and shared ownership may differ across portions of one task.

This is a future product invariant, not a Foundation Spike 0 implementation requirement.

## Relationship to George

Dope is not George v2.

There is no compatibility requirement with George.

George is useful prior art for repository workflow, the prompt/task runner, local model integration, tools, approvals, permissions, observability, context/recovery, validation, and benchmarking.

Do not inherit George's TUI-first or agent-first product architecture.

## Workflow

Documentation:

/docs-review -> explicit approval -> /docs-apply

Implementation:

/prompt-ass -> /prompt-plan -> /prompt-write <folder>

> Plan richly; prompt sparsely; validate rigorously.

Before declaring `/prompt-write` complete, apply the **mandatory Prompt Efficiency Gate** in `docs/workflow.md`: one coherent responsibility per ordinary implementation prompt, <=8-minute target including focused checks, minimal changed-package builds/tests, expensive evidence concentrated in justified T2/T3 gates, no duplicated aggregate commands, and no safety shortcuts. This is part of the existing workflow, not a new command.

New implementation prompts use GPT-6 Sol Medium by default, GPT-6 Sol High for materially harder/riskier work, and GPT-6 Sol XHigh only exceptionally.

Foundation Spike 0 uses task folder p0 and package versions 0.0.x. The ported runner has explicit Phase 0 support.

## Current routing

**Historical routing (2026-10-11):** ADR 0034 replaced Phase 9 with **Developer Continuity + right-toolbar History** while implementation was not yet activated. Old 9A/9B bounded Green remains preserved; Session 9C P1–P9 reached `0.9.22` / `0752415`, and P10 remains unexecuted/superseded. Phase 9 subsequently qualified Green at `0.9.35` / `af3447ccc419cc9c06051dbd4046a9145d7bf0ae`; owner closeout is recorded in `docs/planning/p9/phase-9-closeout.md`; the coherent `0.10.0` baseline is established and Phase 10 remains inactive. Protect legacy Session files; do not run old p9c.


**2026-10-13 prequalification visualization routing:** `c10-horizontal-color` is an owner-approved docs/assessment/plan/prompt-authored presentation correction, NOT an implemented/qualified source change. Before the existing manual `c10-roadmap-qualify/manual/P9`–`P14` browser matrix, its P1/P2 implementation changes Roadmap to a left-to-right phase path with vertical correction/support branches and truthful six-status theme colors; P3 is implementation handoff only. Keep `0.10.16` unchanged, preserve linked Markdown / `.dope` ownership, existing Chat/Work gates and prior P16/P19 NOT GREEN. No `/activate`. Native/browser status/layout proof belongs to manual P12, authority to P13, and final aggregate/disposition to manual P14. Phase 10 not owner-closed; Phase 11/12 inactive.

**2026-10-13 later c10-horizontal-color amendment:** The original P1 layout/P2 status colors remain; the previously unexecuted P3 closeout is superseded by P3 canvas-first editor/floating Ideas-Issues, P4 linked Markdown/import/greenfield/recovery overlays, P5 single-model Roadmap inspector overlay, and P6 implementation-only closeout. Verify local unpublished runner checkpoints before changing old P3; do not erase work. Keep actual manual browser `c10-roadmap-qualify/manual/P9`–`P14` separate. No /activate or implied Phase 10 Green; version `0.10.16` unchanged, historical P16/P19 NOT GREEN.
**CURRENT FORWARD 2026-10-29 PHASE 11 OWNER CLOSE:** The [source-bound final closeout](docs/planning/p11/phase-11-final-closeout-2026-10-29.md) owner-closes the narrowed Roadmap scope with 807/807 tests, builds and bounded Chrome evidence. Its unobserved browser/native cases and stale accepted-draft label are recorded as nonblocking by owner decision, not called PASS. M2/M3 and broad historical gaps remain deferred/unqualified. The separate [version-only `0.12.0` baseline](docs/planning/p12/baseline.md) is established; Phase 12 Pi remains unstarted.
