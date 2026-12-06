> **2026-12-05 GUIDED AGENT TASK DELIVERY — FORWARD CONTRACT:** [ADR 0064](decisions/0064-guided-agent-execution.md) and [GA1–GA8](planning/p15/guided-agent-contract.md) require one read-only Research & Planning phase with the complete sealed objective and accepted instructions exactly once, concise phase direction and starting paths, self-contained direct-evidence `plan_submit` steps, request-local elapsed/remaining time and **No limit** by default or a selected positive whole-minute deadline. If the complete prompt exceeds the existing context bound, stop explicitly before plan submission or Implementation; never truncate the accepted task to fit. Fresh Implementation contexts receive checked applicable instructions and only their exact active step once, plus a separate bounded, source-rechecked Research evidence sidecar of selected plan-linked reads. The sidecar is reference data, not a second task or authority; unselected archive bodies remain absent. Dope retains the original task for Verification and typed on-demand recall. Use the [forward live checklist](tasks/p15b/guided-implementation-verification-live-qualification.md); earlier attached no-archive-body criteria are historical. Preserve archive/recall, Inspector, grants and source checks. [GR1–GR4](tasks/p15b/recovery/README.md) and the prior compact-brief receipts remain historical, including [six NOT GREEN live attempts](tasks/p15b/qualification/live-meteor-dodge-01/research-phase-handoff-2026-12-03.md). P9 scoped PASS at 0.15.16 is not live qualification. No live retry, product version or Phase 15/Gate change follows from this documentation.

> **2026-12-01 PHASE 15 ROUTING:** [TDD](planning/p15/phase-15-plan.md) is OPEN. The accepted forward design is [Agent Change Locks](decisions/0062-agent-change-locks.md) with independent [AL1–AL8 qualification](planning/p15/agent-change-lock-qualification-contract.md), from current `0.15.7` source. [S2](tasks/p15/agent-change-locks/qualification/S2-agent-authority.md) is NOT GREEN; [S2-R1](tasks/p15/agent-change-locks/S2-R1-roadmap-origin-recovery.txt) is the next manual repair, and S3 requires S2 PASS. The old R2/R3/P7 route is superseded; [P7 NOT GREEN](tasks/p15/qualification/P7-integration.md) remains historical. Final closeout is feature-only: record exact-source evidence and stop, never close Phase 15, advance version by prompt authoring, or proceed automatically.

> **CURRENT SOURCE ROUTER (2026-11-28):** Read [current product state](CURRENT-STATE.md) before using the dated workflow banners below. Source now includes Direct Work, selected Pi Work tools, `/gen-stack`, and AI Center MCP wiring at package `0.14.0`. Older **docs only**, **not shipped**, version and next-prompt claims record their original date; current source plus exact-source qualification governs forward work.

> **2026-11-27 PI WORK TOOL REPLACEMENT STACK — RUNNER AUTHORING ONLY:** [c14-pi-work-tools](tasks/c14-pi-work-tools/README.md) now has P1–P7 runner-managed headless audit/implementation/T2 checkpoints and P8 as the sole independent manual browser/real-model closeout. Validate with `npm run codex:phase:validate -- c14-pi-work-tools`; a separate owner Run may invoke `npm run codex:phase -- c14-pi-work-tools` without `--closeout`. The runner must stop on any non-PASS prompt and before P8; a commit is not qualification. This rewrite does not run prompts, change product code/version or award Roadmap/Gate status. Preserve the failed run and existing Work authority.

> **2026-11-26 PI-NATIVE WORK TOOL DESIGN — OWNER-APPROVED DOCS ONLY:** [ADR 0060](decisions/0060-pi-native-work-tools-dope-controlled-operations.md) amends Pi Work integration: eligible Pi-maintained tool contracts and result behavior should execute through Dope-owned whole operations, with documented thin adapters where necessary. Preserve [tool selection](planning/p13/work-tool-selection-proposal.md), ADR 0059 mode boundaries and all existing safety authority. This `/docs-apply` changes documentation only; product code, prompts, Run, version, Roadmap and Gate status are unchanged.

> **2026-11-25 DIRECT WORK DEFAULT — OWNER-APPROVED DOCS ONLY:** The future **Prepare Work** execution-mode selector defaults to **Direct Work** (live authorized canonical file create/modify), with **Isolated Work** optional (existing held candidate + Accept/Reject). [ADR 0059](decisions/0059-direct-and-isolated-work-execution-modes.md) supersedes mandatory-isolation wording for **qualified Direct runs only**. One Start Work action seals exact selected tools and mode; Direct still needs a per-operation broker, write-ahead journal, source-safe restore and Dope-owned validation; no unrestricted model process write authority. No implementation, Run, version, Roadmap/Gate or historical status change by /docs-apply.

> **2026-11-11 DIRECT STACK FORWARD DESIGN / DOCS ONLY:** [ADR 0057](decisions/0057-direct-prompt-stack-generation.md) approves conversational planning followed by trusted /gen-stack <slug>, direct file staging, whole-stack validation and guarded owner Accept. [c13-gen-stack](tasks/c13-gen-stack/README.md) P1–P5 implementation/T2 and P6 manual GPT-OSS T3 are authored only. Mandatory /prompt-ass → /prompt-plan → /prompt-write is historical/transitional and must be retired only after successful real-model stacks, owner-approved publication, Work discovery and separate owner cleanup. Preserve historical c13-ass-fix P5-D3 NOT GREEN and unchanged 0.13.11; no product source/Run/Gate change.

> **2026-11-09/10 FORWARD PROMPT-AUTHORING RESPONSIBILITY ALIGNMENT — DOCUMENTATION ONLY:** `/prompt-ass` proposes the number, task boundaries and order of prompts in a reviewed wireframe; `/prompt-plan` creates the full source-grounded implementation sequence, T1/T2/T3 and efficiency plan; `/prompt-write` formats and validates the final executable files for guarded owner Accept. No historical P*.txt or failed qualification is rewritten; no product implementation, publication, Work or Gate change. Version remains `0.13.11`. See [named chain](planning/p13/named-prompt-authoring-chain-contract.md).

> **2026-11-08 OWNER-APPROVED NAMED PROMPT AUTHORING — DOCUMENTATION ONLY:** ADR 0056 and the [named authoring chain contract](planning/p13/named-prompt-authoring-chain-contract.md) approve a future single-task draft workflow: `/prompt-ass <name> <task details>` selects immutable task slug, then bound `/prompt-plan` and `/prompt-write` composer chips advance one source-backed draft and final Prompt Stack proposal. [c13-pfix](tasks/c13-pfix/README.md) contains the authored P1–P7 runner prompts and separate manual P8 connected Codex browser closeout. This is **not yet shipped** and does not alter current slash-command parser until implementation. P6/R2 NOT GREEN, historical R3B PARTIAL, and independent IG-R3 reported scoped PASS remain intact; IG-R4 and Phase 13 recovery stay on hold. Owner documentation approval does not implement product source, Run Work, award a Gate, or advance 0.13.11.

> **2026-11-08 EDITOR CORRECTION OWNER CLOSEOUT / BACK TO PHASE 13 RECOVERY:** The owner explicitly **CLOSED FOR PROGRESSION** both [c13-docs-view](tasks/c13-docs-view/qualification/owner-closeout-2026-11-08.md) and [c13-native-doc-editor](tasks/c13-native-doc-editor/qualification/owner-closeout-2026-11-08.md), accepting the real Theia .md/.txt editor UI and ending standalone editor corrections. Original P9/P5/R2 technical NOT GREEN, Prompt Stack BLOCKED and Docs Revise/other evidence gaps remain truthful, not PASS. [P13 recovery](tasks/p13/recovery/README.md) resumes now with **R3B**, after scoped R3A draft PASS. [Updated R3B](tasks/p13/recovery/R3B-prompt-proposal-publication.txt) must implement/qualify the native prompt-stack card, source-bound publisher and real Theia file-link/Open All integration, plus explicitly check remaining R2 negative/UX/revision cases; unverified cases remain named gaps for R4/appropriate independent qualification. Do not rerun old corrections, fabricate technical Green, start Work, award a Roadmap Gate or advance version by owner closure alone.

> **2026-11-07 c13-native-doc-editor ASSESSED / PLANNED / PROMPTS AUTHORED ONLY:** The owner-approved replacement [c13-native-doc-editor](tasks/c13-native-doc-editor/README.md) contains [assessment](tasks/c13-native-doc-editor/prompt-assessment.md), [plan](tasks/c13-native-doc-editor/implementation-plan.md) and **exactly P1–P5**, with P1–P4 implementation/integration runner prompts and **P5 manual Codex browser closeout ONLY**. No product code execution, tests, version increase, qualification or Work Run is authorized by this authoring. Prior local c13-docs-view execution is owner-reported but absent from GitHub main product source: inspect actual local HEAD/dirty changes, preserved P*.txt/qualification evidence and native R3B readiness before replacing old UI. Run validation later with `npm run codex:phase:validate -- c13-native-doc-editor`; never auto-run P5 or add an old Documents fallback.

> **2026-11-07 NATIVE DOCUMENT EDITOR REPLACEMENT APPROVED — DOCS ONLY:** [ADR 0054](decisions/0054-native-document-editor.md) and [native editor UI contract](ui/native-document-editor-contract.md) supersede c13-docs-view's standalone Documents center viewport/duplicate explorer; use real Theia/Monaco `.md`/`.txt` tabs, editor-bottom Source/Diff/Formatted for Markdown, Source/Diff for text, proposal Original/Proposed switch, direct filename hotlinks and **Open All Files** on BOTH Docs and Prompt Stack proposal cards. Keep existing exact Docs and distinct prompt-stack owners; proposal preview never writes, runs Work or marks a Gate Green. New correction route `c13-native-doc-editor` runs **after** inspection of actually executed local `c13-docs-view` source; preserve historical prompts/evidence, remove old presentation implementation only after replacement works, never retain hidden fallback. Documentation approval here does not authorize a source run, version bump or qualification.

> **2026-11-07 c13-docs-view CORRECTION PROMPTS AUTHORED (NOT RUN):** Following [ADR 0053](decisions/0053-documents-workspace-and-proposal-review.md), the owner selected [c13-docs-view](tasks/c13-docs-view/README.md), with [assessment](tasks/c13-docs-view/prompt-assessment.md), [plan](tasks/c13-docs-view/implementation-plan.md), P1–P8 bounded runner implementation/integration and final P9 **MANUAL connected Codex browser** closeout. GitHub authoring baseline `3dc25ff8abab`, product `0.13.11` unchanged. Verify actual local source/dirty state and native P13 R3B stack-publication readiness before execution; P7 must fail closed if unavailable. Current Docs publisher supports create/update only: no new delete authority. No source changes, runner start, GUI qualification, Work Run, version advance or Green by this authoring.

> **2026-11-07 UNIFIED DOCUMENTS WORKSPACE — OWNER-APPROVED DOCS DESIGN:** [ADR 0053](decisions/0053-documents-workspace-and-proposal-review.md) and [UI contract](ui/documents-workspace-contract.md) add an optional central Documents viewport for ordinary project Docs Explorer/editor, source-bound `/docs-review` Original/Proposed highlighted review, and distinct native prompt-stack draft review. Chat proposal cards remain short Open Review / Accept / Reject / Revise Proposal entry points. One existing guarded Docs owner and a different existing prompt-stack publisher handle actual application; viewing/approval never creates Work grants or automatic Run. Native user-facing `/docs-apply` remains retired; the repository authoring approval/application stages remain distinct. This commit approves documentation only; do not author P*.txt, implement product code, advance version or reclassify historical qualification.

> **2026-11-06 PHASE 13 OUTPUT-LIMIT DECISION / AUTHORING ONLY:** [ADR 0052](decisions/0052-chat-generation-limit-continuation.md) and [contract](planning/p13/chat-output-limit-continuation-contract.md) approve user-controlled pause/continue/stop at Chat generation limits, labeled durable incomplete text, Ask/Allow/Cancel per-Chat policies, safe Pi same-session continuation and concise-answer guidance. FireLaunch 0.13.8 / GPT-OSS 20B baseline remains **NOT GREEN, 10/100**, with `finishReason=length` and missing saved answer. [`c13-output-limit`](tasks/c13-output-limit/README.md) is a **docs/prompt-only** correction: runner headless implementations, one final **manual Codex browser** closeout, no automatic `--closeout`, no product change/version advance/Green by documentation approval, and no FireLaunch clone or source edits.

> **2026-11-05 PHASE 13 OWNER-APPROVED FORWARD WORKFLOW:** [ADR 0051](decisions/0051-roadmap-work-evidence-lifecycle.md) adds Roadmap-centered Finish Planning (coverage/locked revision) → existing Prepare Work/WorkItems → separately approved Run/candidate review → source-bound Criterion evidence → derived Gate qualification → separate owner Phase closeout. Roadmap is the primary progress monitor; neither task completion nor runner checkpoint makes Gate GREEN. `0.13.0` baseline is committed; `p13` prompt authoring is not implementation authorization. Earlier Phase 13 LSKM reservation is deferred unassigned.

> **2026-11-03 ENGINEERING QUALIFICATION STATES — APPROVED DESIGN, NOT RUN:** [ADR 0048](decisions/0048-engineering-qualification-ratings-and-progression.md) and the [qualification contract](planning/p12/engineering-qualification-contract.md) separate **implementation** (not started/in progress/partial/implemented), **verification** (qualified/scoped qualified/evidence gap/failed/blocked) and **progression** (continue/conditional/hold/stop). Failure attribution and exact source-bound evidence are mandatory; neither Git commit nor model-written GREEN alone proves qualification. Relevant verified prerequisites can support explicitly reviewed conditional progress, but no security/data-loss/source/approval bypass, fabricated proof or core missing interface may be waived. Earlier NOT GREEN reports and runner prefix history stay intact. [c12-qualification-reporting](tasks/c12-qualification-reporting/README.md) Q1–Q3 is a future runner correction; today's runner is **unchanged**, no status backfill, code, P10 execution, version bump or automatic closeout.

> **2026-11-02 C12 ROADMAP-SYNC EXECUTION ROUTE / AUTHORING ONLY:** [c12-roadmap-sync](tasks/c12-roadmap-sync/README.md) is the single owner-selected correction for ADR 0047 native typed Roadmap generation, granular transactions, canvas pencil editing, first-link automatic checked Markdown synchronization **plus ADR 0046 formal durable Undo/Redo and compared new-head restoration**. Its [assessment](tasks/c12-roadmap-sync/prompt-assessment.md) and [plan](tasks/c12-roadmap-sync/implementation-plan.md) authorize *prompt authoring*, NOT execution. Validate with `npm run codex:phase:validate -- c12-roadmap-sync`; P1–P9 run via `npm run codex:phase -- c12-roadmap-sync` only after an explicit owner Run; P10 is MANUAL in real connected Codex Chrome with up to three bounded repair/requal cycles. Never run separate c12-undo or design-only c12-roadmap-native-authoring concurrently; keep authored P*.txt histories and old qualification truthful. Baseline 0.12.7 unchanged; no product work or Green claimed.

> **2026-11-01 C12-UNDO OWNER DOCUMENTATION AND PROMPTS (AUTHORING ONLY):** [ADR 0046](decisions/0046-roadmap-revision-navigation-and-restore.md), [Roadmap revision contract](planning/p12/roadmap-revision-navigation-and-restore.md) and [c12-undo](tasks/c12-undo/README.md) define durable future revision capture, Undo/Redo read-only historical canvas, explicit reviewed restore as a new monotonic revision, linked source/evidence safeguards and independent Codex Chrome qualification. P1–P4 are authored as standalone manually initiated prompts, not executed; `c12-roadmap-publish-ux`, protected /roadmap and historical NOT GREEN remain separate. No /activate, automatic Run, version change or Green.

> **CURRENT 2026-11-01 ROADMAP UX/PUBLISH FOLLOW-ON (DOCS ONLY):** [ADR 0045](decisions/0045-roadmap-proposal-lifecycle-and-publication.md), [design contract](planning/p12/roadmap-proposal-lifecycle-and-publication.md) and [separate correction](tasks/c12-roadmap-publish-ux/README.md) approve persistent proposal cards, solid accepted-unpublished Phase outlines and an explicit reviewed schema-2 Publish & Link Markdown service shared by the setup dialog and protected Chat. Existing P3-A/B and H1–H3 prompts/evidence are unchanged; the Chat path depends on verified protected skill routing. No product implementation, qualification, native verification or version change.

> **CURRENT 2026-10-31 PI CHAT / CONTEXT DOC ALIGNMENT:** [ADR 0039](decisions/0039-bundled-pi-local-agent-runtime.md), [architecture](ARCHITECTURE.md) and [agentic permissions](planning/p12/agentic-chat-permissions.md) approve Pi-selected brokered source reading, without Dope automatically injecting source-file bodies, as a **NEXT IMPLEMENTATION TARGET (NOT YET IMPLEMENTED/QUALIFIED)**. Current `ChatProjectGrounder`/`ChatContextComposer` auto-source injection still exists; explicit user attachments/selections, typed context, non-Pi providers and brokered security are preserved. [Reasoning P1-P3](tasks/c12-reasoning-streaming/README.md) were implemented/committed; manual P4 is **NOT GREEN**. [Planning recovery P1 Qwen30](tasks/c12-planning-recovery/qualification/2026-10-31-p1-final-qwen30.md) is scoped **GREEN**, while [Qwen3.5-9B post-cancellation](tasks/c12-planning-recovery/qualification/2026-10-31-p1-r2-loop-context-isolation.md) remains **NOT GREEN**. Earlier authored-only banners below are historical snapshots. P2/P3 Planning, Docs workflow, native Electron and Phase 12 overall remain open; 0.12.7 unchanged.

> **CURRENT 2026-10-31 C12 REASONING STREAMING / COPY (DOCS ONLY):** [ADR 0042](decisions/0042-chat-reasoning-lifecycle-and-diagnostic-copy.md) and [c12-reasoning-streaming](tasks/c12-reasoning-streaming/README.md) add a forward design for typed activity/final Chat streaming and accessible right-click **Copy with Reasoning** while retaining clean left-click and next-turn context isolation. P1-P3 are short runner prompts; P4 is mandatory **MANUAL connected Codex browser closeout** after the runner stops, with separate owner-native Electron evidence. **ASSESSED / PLANNED / AUTHORED, NOT RUN OR QUALIFIED** at unchanged 0.12.7. Preserve C12 Planning and Docs work, Pi broker grants, saved Chat/Roadmap/Work ownership and historical failures. No /activate or self-commit by prompts.

> **2026-10-31 C12 PLANNING RECOVERY OWNER PIVOT (DOCS ONLY):** Retire the failed standalone implementation-plan/submit_plan product requirement and prioritize natural Pi Chat → existing schema-2 reviewed Roadmap edits → safe `/docs-review`/`/docs-apply`. [New c12-planning-recovery](tasks/c12-planning-recovery/README.md) contains assessment, scope and three **manual** Sol High/Ponytail prompts. This documentation is authored only; no code implementation, qualification, version change or retirement of historical failed results is asserted. Preserve C12 Pi permissions/Work, linked Roadmap writer, original 15-prompt Docs safety contract, and native-owner gaps. Earlier 2026-10-30 entries describe prior intent.

> **2026-10-30 P12 AGENTIC CHAT CORRECTION AUTHORING:** [Agentic Chat permissions](planning/p12/agentic-chat-permissions.md) and [c12-pi-agentic-chat](tasks/c12-pi-agentic-chat/README.md) are approved docs/assessment/plan/P1-P5 prompts, NOT RUN. P1-P4 via runner only after separate owner Run; P5 manual browser/native; 0.12.7 unchanged, no /activate. Preserve historical source, P12 qualification and safety.

> **CURRENT RUNNER PROMPT EDIT POLICY (2026-10-29):** By owner instruction, `codex:phase` no longer compares the current `P*.txt` content to its first Git-authored bytes. Valid edits before a run are accepted; the current parsed prompt snapshot is used. Grammar, version checks, completed history, dirty-tree approval and change-during-run checks remain. See [P12 owner entry authorization](planning/p12/owner-entry-authorization-2026-10-29.md). Earlier immutability/drift statements refer to historical policy, not the current runner behavior.

> **LATEST P12 OWNER RUN APPROVAL (2026-10-29):** The owner [cleared P1–P7 for the existing phase runner](planning/p12/owner-entry-authorization-2026-10-29.md) after the committed `0.12.0` baseline and narrowed Phase 11 closeout. P1's standalone Pi GREEN/second-approval entry blocker is removed by explicit request; benchmark NOT GREEN evidence remains truthful. P8 is separate manual GUI qualification and B1–B9 security and integration closeout are unchanged. No `/activate`. Dated earlier pre-entry notes below are historical.

> **CURRENT 2026-10-29 FINAL P11 STABILIZATION:** The [owner-approved final narrow exit](planning/p11/final-stabilization-scope-amendment-2026-10-29.md) supersedes the unfinished M2/M3/P14→P15–P17 sequence. Retain M1 visual Green, preserve M2/P14 NOT GREEN, defer M2 Chat authoring/M3 Edit toggle and older Bridge/Work/Hunts/G3 gaps. Stabilize the deterministic schema-2 Roadmap, run exact-source tests and real Chrome without local-model inference, and close only on passing evidence. `0.12.0` remains conditional and separate; Pi P1 stays unstarted.

> **CURRENT 2026-10-29 OWNER P11 ROADMAP-ONLY EXIT (DOCS/PROMPTS):** [Narrow scope](planning/p11/roadmap-only-exit-amendment-2026-10-29.md) finishes Phase11 only when qualified Phase/Gate/Criterion Roadmap visual/Chat typed editing/Inspector Edit/Markdown/evidence and dead-code cleanup pass M1–M3/P14, runner new P15/P16, independent P17 manual Chrome and explicit owner close. Old unexecuted P15–P23 Gate→Work/Prompt generation removed from active stack, still in Git history; integration deferred to post-Pi planning. Old Bridge/Hunts/G3 gaps are not Green. Existing P1–P14 and p12 Pi prompt bytes immutable. No code/version/phase change by docs.

> **CURRENT 2026-10-29 V2 RUNNER PREFLIGHT RESOLUTION:** The owner deliberately ran the new `c11-roadmap-redesign-v2` stack and encountered a prompt-only approval blockage; no code files changed and no P1 PASS commit exists. [The new owner-run authorization record](tasks/c11-roadmap-redesign-v2/qualification/2026-10-29-owner-run-authorization.md) satisfies the v2 execution/sequence decision that the immutable P1 prompt requested. Resume P1 after syncing docs, validate prompt grammar and require genuine implementation, focused tests and runner commit. No inherited G3 qualification, version bump or fake Green.

> **CURRENT 2026-10-29 GATE-FIRST ROADMAP EXECUTION REPLAN (DOCS ONLY):** Original `c11-roadmap-redesign` P1 stopped **NOT GREEN** after three cycles; only safe incompatible-schema rejection was retained. [c11-roadmap-redesign-v2](tasks/c11-roadmap-redesign-v2/README.md) supersedes the immutable prompt set: runner P1–P13, manual connected-Chrome P14 with exact-subject PASS commit, runner P15–P18, manual final P19. The old P1 sequencing exception is historical, not blanket v2 execution approval. No runtime code/test/qualification/version change by authoring.

**Latest G3 handoff (2026-10-29, d19833b4):** The originally failed zero-health request recognition has a scoped R3 code/Chrome repair and focused tests, but the **full G3 P4 Chrome matrix remains NOT GREEN / EVIDENCE GAP**, and owner-native Electron is unqualified. Do not rerun or duplicate the already-fixed R3 slice by default; finish remaining P4 gates and native disposition, or obtain a new explicit owner-approved sequencing exception, before c11-roadmap-redesign P1. This docs/prompt authoring does not implement the redesign or qualify Phase 11.

> **CURRENT 2026-10-29 ROADMAP GATE-FIRST AUTHORING (DOCS ONLY):** [ADR 0040](decisions/0040-phase-gate-roadmap-domain.md) locks the Roadmap domain **Phase -> Gate -> Criterion**, with source-backed qualification and explicit phase Gate-set coverage. [c11-roadmap-redesign](tasks/c11-roadmap-redesign/README.md) replaces its unexecuted presentation-only P1-P4 prompts with manual real-Chrome P1-P7; no legacy checkpoint/milestone Roadmap shims or dead code. This is docs/prompt authoring, not application implementation, qualification, activation or version bump. Latest [G3 P4](tasks/c11-g3-recovery/closeout.md) CHROME NOT GREEN on `68cdec71af73` because explicit zero-health loss was misclassified as absent. G3 Chrome repair/rerun and owner-native disposition (or new explicit owner exception) precede redesign implementation. Phase 11 OPEN/NOT QUALIFIED; 0.11.8 unchanged.

> **FORWARD 2026-10-29 PHASE 12 PI DOCS AND PROMPTS ONLY:** Owner-approved [ADR 0039](decisions/0039-bundled-pi-local-agent-runtime.md) bundles Pi into Dope as default eligible local engine with automatic AI Center wiring, no user Pi install/profile, Dope-owned no-tool Chat/Planning and grant-gated Work. [p12 P1–P8](tasks/p12/README.md) authored, not run; runner-compatible folder is `p12`, not `p12-pi-agent`. Entry requires separately closed/dispositioned Phase 11, verified standalone Pi qualification, and 0.12.0 version-only baseline. Phase 11 OPEN, p12 inactive, Living Software Knowledge Model preserved as Phase 13; no 0.11.8 source/version change. Older dated entries are history.
>
> **CURRENT 2026-10-17/18 c11-phase-focus P4 EVIDENCE RECOVERY:** [P4 NOT GREEN closeout](tasks/c11-phase-focus/closeout.md) preserves F1/F2/F7/browser F8 passing and F3/F6 failing; F5 missing exact failed-prompt proof. Owner approved [R1–R4 bounded evidence repair contract](tasks/c11-phase-focus/qualification/p4-evidence-repair/contract.md) **as documentation only**. Work/runner/Git provenance and verified qualification/correction evidence feed the existing Phase Focus; R4 manual browser validates. **Defer only F4 live un-authored Planning Bridge reorder to PB5 as Evidence Gap (not PASS)**. Do not rewrite prior P1–P4 prompt source or original closeout, auto-execute, grant new permissions, change 0.11.8, claim independent native parity or Phase 11 Green. [c11-brainstorm separate correction-scope GREEN](tasks/c11-brainstorm/qualification/final-closeout.md) remains intact. Later explicit owner Run required. Earlier status text retained, merge markers reconciled.

> **CURRENT 2026-10-17 c11-phase-focus DOCS AUTHORING:** Owner-approved [Phase Focus](tasks/c11-phase-focus/README.md) P1–P4 assessed/planned/authored against `270ade0362f365779843c2b76096f850e0fbc649`, unchanged `0.11.8`; **NOT RUN/QUALIFIED**. Only pre-authoring outline reorder allowed; authored P*.txt sequence fixed; completed prompt/run/history immutable with source-drift denial. Finish c11-brainstorm P8 security disposition and protect local dirty state before separate owner Run. Local `npm run codex:phase:validate -- c11-phase-focus`, runner P1–P3, P4 manual; no /activate, version bump or self-commit. Older notes below remain historical.
> **2026-10-17 `c11-brainstorm` final correction closeout:** [Source-bound security qualification](tasks/c11-brainstorm/qualification/final-closeout.md) is **GREEN FOR THE OWNER-APPROVED CORRECTION SCOPE** at committed product `270ade0` / unchanged `0.11.8`. Fresh local-Q4 browser approval retained F1/F2; S1–S10 passed bounded live/integration checks; the 759-test aggregate and Electron build apply to identical product bytes. The original P8 NOT GREEN and repair-loop EVIDENCE GAP remain historical. The owner accepted independent native Electron GUI as an explicit gap for this correction only; no browser-to-native parity claim. Phase 11 OPEN / NOT QUALIFIED; H02, Bridge and D1–D8 remain separate, Phase 12 inactive. Evidence updates await owner review/commit. Older banners below are historical.

> **2026-10-16 late Phase 11 authoring:** Owner-approved [`c11-brainstorm`](tasks/c11-brainstorm/README.md) assessment/plan/P1–P8 authored at unchanged `0.11.8` on eaaa910b1b73645c18aa55db209340c4c65581d5. **Docs only; no implementation, run, qualification or version bump.** Later explicit owner Run after local `npm run codex:phase:validate -- c11-brainstorm` (no /activate); P1–P7 headless runner, P8 separately manual real GUI. H02 independent/not run; Phase 11 OPEN/NOT QUALIFIED, scoped H1/H2/UX-003 and Phase 10 R6 outcomes preserved, Phase 12 inactive. Earlier banners historical.

# Repository Workflow

> **CURRENT PHASE 11 UX-003 RECOVERY QUALIFICATION (2026-10-16):** [M1 supplemental recovery](tasks/c11-guidance/manual/m1-recovery-qualification.md) is **SCOPED GREEN for browser/local-Q4 UX-003** at committed product `e69d7e5` / unchanged `0.11.8`. The original M1/P3/P8 NOT GREEN records are historical; native/hosted and wider usability remain open. Phase 11 is OPEN / NOT QUALIFIED; the first separate [manual Hunter](tasks/p11/usability-hunt-manual.md) is ready for History → exact continuation → Work status/review, but NOT RUN. No version bump, owner close or Phase 12 activation. Older dated routing below is historical.

> **CURRENT PHASE 11 MANUAL UX-003 RECOVERY CONTRACT (2026-10-16):** The owner approved a docs-only [single manual M1 verified-guidance repair contract](tasks/c11-guidance/manual/verified-guidance-repair-contract.md) after [c11-guidance P3 Not Green](tasks/c11-guidance/closeout.md). **The M1 executable prompt has NOT been authored or run**, and this docs change authorizes no product mutation. Future explicit `/prompt-write` may create the manually executed prompt, followed by a separate owner Run with real browser/local-Q4 evidence **outside `codex:phase`**. Preserve the original P8 and P3 Not Green records, version `0.11.8`, saved Chat/manual Roadmap source ownership, exact-source evidence and native/hosted gaps. Phase 11 remains OPEN/NOT QUALIFIED; separate Hunter still unrun. Older dated handoffs below are historical.

> **CURRENT PHASE 11 UX-003 CORRECTION AUTHORING (2026-10-16):** [c11-guidance](tasks/c11-guidance/README.md) is owner-approved: /docs-apply + /prompt-ass + /prompt-plan + /prompt-write **P1–P3 authored, NOT RUN**, correction stack at **unchanged `0.11.8`**. P1 deterministic capability-intent matching, P2 shared Chat help-mode/context routing and strict no-action safety, P3 manually operated real browser/local-Q4 scoped closeout. A deliberate later owner Run authorizes P1/P2; no /activate and **do not auto-run P3**. Historical [P11 P8](tasks/p11/known-issue-closeout.md) remains **NOT GREEN** despite later `266720b` committing its earlier uncommitted manifest/evidence (no fresh GUI replay). Phase 11 still OPEN / NOT QUALIFIED; native GUI, consent-dependent Codex parity and unrelated UX issues remain separately tracked. Continue manual [Hunter](tasks/p11/usability-hunt-manual.md) only as a separate discovery workflow. Historical status banners below are date-scoped, not instructions to rerun p11.

> **CURRENT PHASE 11 P8 RESULT (2026-10-16):** [P1–P7](tasks/p11/README.md) are committed through `8cad838` / `0.11.7`. [Manual P8](tasks/p11/known-issue-closeout.md) is **NOT GREEN** on the uncommitted `0.11.8` candidate despite a passing 738-test aggregate and bounded real browser Roadmap/Chat checks; the exact owner-reported Chat guidance request still fails. Native GUI and other evidence gaps remain. Phase 11 is **NOT QUALIFIED / OPEN**. Next use a separate bounded correction/retest for UX-003 and the separate manual Hunter/ledger for new discovery. No Phase 12 activation or relabeling of Phase 10 R6. Older "CURRENT" sections below are dated history.

> **CURRENT PHASE 11 PROMPT AUTHORING (2026-10-16):** [p11 P1–P8](tasks/p11/README.md) are **authored only, not run/qualified** for known Roadmap source replacement, Chat no-action prose and grounded Dope help. Deliberate future owner Run (no /activate) authorizes bounded implementation; P8 is a manual browser-required **scoped known-issue closeout**, not product Phase 11 Green. Continue later with the [manual Hunter](tasks/p11/usability-hunt-manual.md) and [issue ledger](planning/p11/usability-issue-ledger.md); the 0.11.0 version-only baseline and R6 boundaries remain intact. Older routing below is historical.

> **CURRENT VERSION HANDOFF / PHASE 11 ENTRY (2026-10-16):** [Version-only Phase 11 baseline](planning/p11/baseline.md) is **ESTABLISHED at `0.11.0` / `70c41e6`** from Phase 10 owner-close `7d461d9`: 13 manifests and 20 `@dope/*` pins, no product source, lockfile or tests. Phase 10's last qualified product stays `0.10.16` / `af2b0f0` with R6 Green for its approved scope; no fresh `0.11.0` qualification is implied. **Phase 11 remains design approved / NOT ACTIVATED / NOT QUALIFIED.** Do not run or infer a `p11` stack from this version-only transition. First verify live Dope registrations/GUI and usability needs; then `/prompt-ass -> /prompt-plan -> /prompt-write p11`. The explicit developer Run of a complete authored stack authorizes implementation per the current no-`/activate` execution rule; it may then advance to `0.11.1`. Historical Phase 10 Not Green records and network/model exclusions remain. Phase 12 is inactive.

> **CURRENT PHASE 10 OWNER CLOSEOUT (2026-10-16):** [Owner decision](planning/p10/phase-10-closeout.md) records **OWNER-CLOSED / GREEN / QUALIFIED FOR THE OWNER-APPROVED RECOVERY SCOPE** at independently committed product `af2b0f031c521d5992e3f3cd2125e80f3e6ad619`, version **`0.10.16` unchanged**, based on R6's 737/737 passing full check and source-applicable R1-R5 evidence. Native Electron **UI** is qualified under R3; R4 **network** evidence is limited to the identified Codex-browser Dope tab, backend and local LM Studio. Native/independent-browser/whole-host network negatives, Q4/64K, other providers/hosts and long-term reliability remain unqualified; original P14 and earlier failure records remain historical. The Phase 10 planning profile is explicit Q4_K_M/32,768, CPU-only/parallel 4, **not a global default**. **Phase 11 design approved but not activated; Phase 12 inactive; no `0.11.0` baseline or activation is implied.** Older dated "CURRENT" sections below are historical snapshots, not executable next-step routing.

> **CURRENT RECOVERY AFTER R2 (2026-10-15):** [c10-green-recovery R2](tasks/c10-green-recovery/qualification/r2-continuity/family-summary.md) ended NOT GREEN at `e7f46f1`, with saved Chat/Roadmap restart, reviewed revision-6 Q4/32768 freshness and historical-status pass. R3 UI proceeds next without unnecessary new inference. R4 must verify a supported same-owner RoadmapService call then a real accepted foreign-owner denial and complete traced Q4 egress. R5 must resolve actual Q4-generated greenfield proposal/approval/freshness before context benchmarking. R6 may not omit either outstanding gate. Manual gates remain outside phase runner; old R2/P14 and Phase 10 Not Green are preserved, product c8c41f9 / 0.10.16 unchanged.

> **CURRENT 2026-10-15 RECOVERY EXECUTION:** [c10-green-recovery](tasks/c10-green-recovery/README.md) R1 is **READY for instrumentation** at `194609f97f7a4f451e5fadb10f941eaef977f087` (native Electron and Chrome/restart pilots, socket-layer TCP/UDP calibrations). R2–R6 **manual T3** prompts are authored but not executed; they are outside `codex:phase` and require no `/activate`. Original P14 NOT GREEN and historical failures immutable, source `c8c41f9daf00936a212a4bbed18498c1cf44d57e`/version 0.10.16 unchanged; no actual whole-app no-egress or final phase qualification yet.

> **CURRENT 2026-10-15 QUALIFICATION ROUTE:** Completed c10-roadmap-qualify P14 is NOT GREEN at product c8c41f9 / unchanged 0.10.16 despite passing full check. Separately approved [c10-green-recovery](tasks/c10-green-recovery/README.md) is a supplemental manual campaign, **R1 instrumentation prompt authored but NOT RUN; R2–R6 planned**. Preserve original cycle evidence, mandatory native/whole-app egress standards, no phase-runner browser gates or implicit Phase 10 owner-close.

> **CURRENT 2026-10-14 Phase 10 sequencing:** Full Phase 10 qualification is ON HOLD until (1) `c10-horizontal-color` completes all visual/zoom-disclosure repairs and P11 scoped live proof, and (2) `c10-better-planning` P1–P5 implements and scope-closes the existing ChatPanel's compact structured activity, verified outcome/questions and low-cost progress. THEN rerun **every** manual `c10-roadmap-qualify/manual/P9`–`P13` family afresh and P14 sole final exact-source aggregate. Preserve historical manual P9 three-cycle NOT GREEN and original P16/P19 NOT GREEN; Phase 10 NOT OWNER-CLOSED, unchanged `0.10.16`. Never use a P9-only shortcut, /activate gate, CLI runner for browser/manual gates, or falsely infer Green. Older dated status notes below are historical.

Status: CURRENT WORKFLOW CONTRACT

Dope adopts the mature repository workflow pattern proven in George while using Dope-specific product and architecture contracts.

## Session bootstrap

Read BOOT.md, AGENTS.md, and the narrowest relevant current docs before substantial repository-aware work.

## Documentation workflow

**Current native Dope:** `/docs-review` investigates source and proposes concrete bounded diffs; its saved Chat card offers **Open Review / Accept / Reject / Revise Proposal**. Optional Open Review shows the exact candidate in the central Documents viewport, without writing. Card and viewport Accept share the same Dope-owned guarded approval/application service and applied-only History. There is no native user-facing `/docs-apply` command. Revisions re-enter `/docs-review` and preserve the earlier valid candidate until a checked replacement is available.

**Repository authoring:** `/docs-review -> explicit owner approval -> documentation application` (historically called external `/docs-apply`). Apply only the reviewed changes with source/authority guards, keeping relevant project authority documents mutually consistent. This human/connector stage is distinct from the retired native slash command.

Do not silently convert discussion into repository authority, promote prompt stacks, Run Work or award Gate GREEN.

### Product Planning documentation workflow — ADR 0041 (2026-10-30)

The owner approves the [Planning Documentation Workflow](planning/p12/documentation-workflow-contract.md) and authoring of [c12-docs-workflow](tasks/c12-docs-workflow/README.md). This is an approved product contract and executable prompt source, not product implementation, a Run, qualification, or a version change; `0.12.7` is unchanged.

In the existing saved ChatPanel, **Review documentation changes** / `/docs-review` prepares a bounded, source-backed proposal and concrete diffs. **Apply documentation changes** / `/docs-apply` authorizes that reviewed change set through its Dope-owned application owner. Ordinary conversation, a model tool call, or Commands Ask/Allow does not supply document-write authority. One reviewed coherent set needs one approval; a material content/scope/source change requires refreshed review, not repeated per-file confirmations. Eligible project documentation follows the project's established authority and path rules; an extension such as `.md` or `.txt` alone never establishes eligibility or permission.

Before application, check project/worktree identity, actual source versions and unrelated dirty edits. Repository documents remain authoritative written requirements; `.dope/` retains bounded proposal, application/recovery and historical-diff provenance. Linked Roadmap changes use its current Phase/Gate/Criterion source owner and reconciliation path. Application does not adopt Architecture, start Work, expand grants or award qualification.

**Only verified actual applied documentation changes create documentation-change entries in Project History.** Discussion, review, generated drafts, approval alone, rejection, cancellation without effects, no-op and failed-with-no-retained-change outcomes create none. The application owner records one stable identity with actual files, application time and applied diff; read-only History projects that record without a second event database or recovery-writing reads. Retry/restart does not duplicate it. Retained partial effects must be reconciled or recorded exactly with recovery status, never described as full success. Applied means project documentation bytes changed, independent of a later Git commit. Ordinary Chat/Work/Git History retains its existing meaning; external edits without an application record cannot be invented as Dope application events.

When documentation is applicable, offer a small reference set through the existing agent handoff: known project-relative paths/sections, roles and a short reason to consult them. Use existing explicit links and cheap metadata; do not scan/extract the corpus, preload document bodies or invoke a documentation selector/summarizer model before each prepare/start/turn. The selected agent decides which eligible sections to retrieve through its authorized tools and handles them through its existing context management. Add a reference notice once per applicable agent session/basis, or a small relevant delta at the next existing handoff/explicit steering; never push an unsolicited update into running Work; a genuinely fresh retry session may need the same references again only when they are absent from restored/replayed context. Do not append another notice merely because a Chat turn creates a fresh host. Normal native history replay is allowed and does not justify additional Dope reinjection. No applicable references means no feature-added documentation prompt material, forced/prefetched document-content reads, auxiliary model calls or approvals. Independently chosen native agent reads remain allowed.

Keep offered references, observed reads and demonstrated requirement-following separate; an offered pointer or read receipt alone does not adopt a requirement into the accepted task. Only a material change to that actual accepted task/WorkItem basis can require the guarded replacement preparation. Pointer/index revisions and unrelated edits introduce no documentation-specific blocking; existing Git/source checks remain. Preserve actual provider capabilities, safe bounded retrieval and compaction/retry guards; report unavailable source/read evidence honestly rather than falling back to bulk preloading or unrestricted resource discovery. Explicit documentation review still reads the sources needed for its exact proposal/diffs. Pending prompt content follows the current 2026-10-29 policy, while running/completed snapshots and executable authority remain protected. DW7/DW10/WC4 require actual retrieval/coding proof and measured context/call/response costs. A repeatable material responsiveness regression must be explained and resolved or left as a failed/gap result; no latency improvement is inferred from this design alone.

This product capability is implemented only by later authorized execution of its own stack. External repository `/docs-apply` performed during authoring does not claim that an unimplemented Dope History source recorded it. DW1-DW10 define focused plus source-bound GUI qualification. Broader continuous semantic alignment remains Phase 13.

## Alpha-stage cleanup and replacement contract (owner decision 2026-11-30)

Apply [the alpha clean-removal principle](PRINCIPLES.md) to all new implementation, correction, planning and closeout work. An internal tool/schema/format/route retired in alpha has no compatibility obligation. Replacing it means removing the old implementation, registration, parser branches, fallbacks, saved-preference migrations, obsolete tests and outdated current instructions. Do not add backwards-compatible aliases to work around failed upgrades. Unsupported saved development state fails visibly with safe reset/review instructions; no silent state deletion, auto-migration or misinterpretation. Preserve supported external interfaces and non-bypassable authority, journaling, isolation, consent, data-loss protections and qualification truth.

**Removal completion gate:** inspect current callers (including Chat, Work, prompts, UI, tests and provider registration); replace all active consumers; search the tracked active-source tree for retired identifiers and behavior; run focused replacement and security regressions. Distinguish historical evidence/documents from active code; do not rewrite old pass/fail results, but correct or remove superseded *current* design instructions. A nominally disabled, unregistered or hidden legacy implementation still fails this gate when executable code remains.

**Tool selection:** groups (including `All`) are horizontal *filters*, never a separate permission source. Individual selected tool identities, frozen at Start Work, remain the sole Work tool authorization choice. Favor Pi-maintained tool contracts; implement security under a Dope-controlled whole operation. Never enable native shell by bypassing existing effect and OS controls. See [Work tool selection](planning/p13/work-tool-selection-proposal.md) and [ADR 0060](decisions/0060-pi-native-work-tools-dope-controlled-operations.md).

The present `/docs-review` approval authorizes documentation application only; prompt-stack publication, runner implementation and T3 qualification remain distinct. A documentation-only commit is not a product qualification, version bump or Roadmap award.

**Guided Agent execution, forward design (2026-12-03):** [ADR 0064](decisions/0064-guided-agent-execution.md) and [GA1–GA8](planning/p15/guided-agent-contract.md) govern Standard Agent (default) and Guided Agent. Guided uses one read-only Research & Planning context, one source-grounded plan submission, isolated Implementation steps and existing Verification, with persistent phase archives, selective recall and permanent Work Inspector. Original [p15b](tasks/p15b/README.md) reached scoped P9 PASS at 0.15.16; six later live Research attempts are NOT GREEN. Do not rerun obsolete GR1–GR4 handoff prompts or change their evidence. The consolidation requires separately authored implementation and owner Run, focused checks and one real local-model Meteor Dodge combined-phase handoff check. Developer owns comparative benchmarking. No implementation, version, Gate or Phase 15 change by docs.

## Issue and feature registry workflow

Registry commands update the root issue/feature logs directly. They are bookkeeping commands, not substitutes for `/docs-review`, implementation planning, or qualification evidence.

### /issue <input>

Treat the supplied input as a reported product/repository problem and turn it into a complete new entry under **Open Issues** in `known-issues.md`.

- Generate a pseudo-random unique 4-character issue ID using the registry's restricted Base32 alphabet.
- Use the current date in the title: `### ID — YYYY-MM-DD — Issue title`.
- Write a complete entry from the available evidence and conversation context, normally including status, summary, observed behavior/context, expected behavior, relevant safety/authority boundaries, regression coverage, and user/developer impact when applicable.
- Preserve the user's report as the source of the problem statement. Distinguish observed facts from suspected causes or proposed fixes, and do not invent evidence.
- If the input is actually a product idea/general enhancement rather than a defect, route it to `/feature` instead of recording it as an issue.
- Apply the registry update directly, report the assigned ID, and include the complete final Markdown entry exactly as written to `known-issues.md` in the response as normal formatted Markdown text. Do not wrap the entry in a code block.

### /feature <input>

Treat the supplied input as a proposed product/repository capability and turn it into a complete new entry under **Proposed Ideas** in `feature-ideas.md`.

- Generate a pseudo-random unique 4-character feature ID using the registry's restricted Base32 alphabet and prefix it with `+`.
- Use the current date in the title: `### +ID — YYYY-MM-DD — Feature title`.
- Write a complete entry from the supplied idea and relevant context, normally including status, summary, description/behavior, constraints or boundaries, potential uses/value, and open questions when genuinely unresolved.
- Include enough detail that the entry can later feed `/docs-review` and implementation-prompt planning without pretending the idea is already approved architecture or implementation scope.
- Do not invent implementation evidence or silently promote the feature into roadmap authority.
- Apply the registry update directly, report the assigned `+ID`, and include the complete final Markdown entry exactly as written to `feature-ideas.md` in the response as normal formatted Markdown text. Do not wrap the entry in a code block.

### /resolve <ID>

Resolve the registry entry identified by its permanent ID. The ID determines which registry and lifecycle apply.

- Plain `ID`: locate the matching entry in `known-issues.md`, move it from **Open Issues** to **Resolved Issues**, set status to `Resolved YYYY-MM-DD`, and add/update a concise resolution summary plus the strongest available validation/evidence. Preserve the original ID, report date, and title.
- `+ID`: locate the matching entry in `feature-ideas.md`, move it from **Proposed Ideas** to **Shipped Ideas**, set status to `Shipped YYYY-MM-DD`, and add/update a concise shipped summary plus the strongest available validation/evidence. Preserve the original `+ID`, proposal date, and title.
- Use the current conversation and repository evidence to describe the resolution. Do not fabricate implementation or validation details merely to make the entry look complete.
- If the entry is already resolved/shipped, do not duplicate or reuse it; report its existing terminal state.
- If the ID does not exist, make no registry mutation and report that it was not found.
- `/resolve +ID` means the feature was completed/shipped. Deferred, rejected, superseded, or abandoned ideas require an explicit disposition rather than being falsely marked shipped.

## Prompt-stack execution — no separate activation

A deliberate owner/developer action to execute an authored prompt stack (for example, `npm run codex:phase -- <folder>`) is the implementation authorization for **that stack**. Do not require a preliminary `/activate` command, a second owner-activation approval, an `activation.md` record, or an activation-only STOP gate. This applies to corrections and future stacks alike. Authoring a stack with `/prompt-write` does **not** execute it; the explicit Run instruction does. Reconcile unexecuted legacy prompts against this current rule without rewriting historical activation or qualification evidence.

Before mutations, still validate the stack and reconcile local Git HEAD/ancestry, coherent version/manifest state, dependencies, the dirty worktree and applicable permission boundaries. Keep substantive T1/T2/T3, native/GUI, local-model, security and exact-source qualification gates; move late-stage qualification instrumentation to its proper qualification step rather than blocking ordinary implementation solely because of missing T3 tooling. Execution of one stack does not waive failed evidence, close a product phase, authorize a different phase/stack, or imply an unrelated version transition.

## Phase 11 — manual usability hunting

Phase 11 first repairs known reported Roadmap/Chat/help usability blockers, then runs iterative **manual GUI Hunt → Triage → bounded Repair → Verify** loops. The [plan](planning/p11/phase-11-plan.md), [Usability Hunter](tasks/p11/usability-hunt-manual.md), [issue ledger](planning/p11/usability-issue-ledger.md) and [coverage matrix](planning/p11/panel-usability-matrix.md) carry the method and persistent evidence. Browser/Electron discovery is **manual T3, not codex:phase**, and cannot itself edit application source or authorize an implementation. Triage deduplicates issues; repairs must be separately planned with small T1/T2 focused prompts and an explicit owner Run. Verify final-source real GUI/user-task regressions, not speculative code inspections. Broad coverage, no unresolved material blockers, two materially different clean hunts and owner acceptance govern exit; preserve all historical safety and provider limitations.

## Product Planning Bridge handoff (ADR 0038; design only)

**Owner-approved Phase 11 placement (2026-10-17):** Apply this handoff as `c11-planning-bridge` within **Phase 11 — Human-Centered Development Workflow**, after independently qualified `c11-brainstorm`. PB1–PB8 retains a separate scoped qualification; final Phase 11 requires the real D1–D8 Dope Builds Dope journey **plus** the original two distinct broad clean usability Hunts, applicable manual T3 and explicit owner closeout. `/prompt-ass -> /prompt-plan -> /prompt-write`, prompt efficiency, no-`/activate`, deliberate Run, owner/permission separation and manual/browser/Electron qualification routing remain unchanged. Docs only, no prompts or Run generated. [Phase 11 plan](planning/p11/phase-11-plan.md).


**For substantial new work:** Capture/brainstorm a linked Roadmap through the existing saved ChatPanel or manually -> explicitly approve Roadmap scope -> select **Prepare Work** on the checkpoint -> ground impact in Physical Map/source -> review/approve Planning Map PlannedTransformations -> accept bounded WorkItems/dependencies -> compose/review an existing-grammar Prompt Stack -> explicitly approve that stack -> separately issue a deliberate owner Run in existing Work -> validate, reconcile, qualify and owner-close from real evidence. The Bridge is orchestration, not new Chat, Planning, Work, runner, History or documentation authority.

Five product stages map to nine **derived** workflow states: Captured, Brainstorming, Roadmapped, Architecting, Prepared, Implementing, Validating, Qualified, Closed. Blocked/Stale/Needs Decision/Failed/Not Green are independent conditions, not surrogate progress or Green. Keep implementation, actual validation and final owner approval separate. Roadmap, physical/canonical evidence, PlanningMap/transformations/WorkItems, prompt source and AgentRuns keep their own owners/revisions; do not invent WorkItems for tiny fixes that genuinely need no architectural transformation. For small bugs/issues use a scoped fast lane into existing Work/Prompt Stack with the same authority/evidence checks.

**Three planning approvals** (Roadmap scope, target architecture, execution-ready stack) are distinct from Run, per-run grant, canonical adoption, candidate promotion and owner closeout. Stack drafting/approval/navigation never executes. No `/activate` gate. Run authorizes only its explicitly selected approved stack. Continue applying the existing `/prompt-ass -> /prompt-plan -> /prompt-write` and mandatory Prompt Efficiency Gate; Bridge-generated prompts must obey shared grammar, T1/T2/T3 and manual GUI requirements, without fixed prompt count. Future prompt authoring requires its own owner action; this docs change does not generate a stack or execute work.

Refer to [ADR 0038](decisions/0038-planning-bridge-and-idea-to-implementation-workflow.md) and [PB1–PB8 plan](planning/planning-bridge/plan.md). Phase 11 current scope/qualification and inactive Phase 12 stay unchanged.

> **2026-11-07 NATIVE DOPE FORWARD RECOVERY:** The /prompt-ass → /prompt-plan → /prompt-write authoring specification below also governs the proposed protected in-Dope Chat commands. Each stage retains saved Chat/project context; assessment and plan are reviewable drafts. /prompt-write creates an uncommitted stack proposal; the proposal card Accept / Reject / Revise proposal owns guarded exact publication or revision. There is no user-facing /prompt-apply and no automatic Work Run, grant, candidate acceptance or Roadmap GREEN. See [native authoring contract](planning/p13/native-prompt-stack-authoring-contract.md) and [Phase 13 recovery](tasks/p13/recovery/README.md). This is documentation/prompt authoring, not proof these features are shipped or qualified; historical manual/CLI prompt stacks remain intact.

## Implementation planning workflow — direct prompt stacks (ADR 0057)

**Implemented route, qualification pending:** Natural saved Chat discussion and optional reviewed outline → trusted **/gen-stack <owner-slug> <task details>** → direct bounded prompt-file staging → validated complete Prompt Stack Proposal → explicit owner Accept. The route exists in current Chat/worker source, alongside the older three-stage commands. [P6 real-model qualification](tasks/c13-gen-stack/qualification/p6-manual-live-direct-stack.md) was blocked before live cases; do not infer reliability or retire the older route. See [ADR 0057](decisions/0057-direct-prompt-stack-generation.md), [direct generation contract](planning/p13/direct-prompt-stack-generation-contract.md), [c13-gen-stack](tasks/c13-gen-stack/README.md), and [current product state](CURRENT-STATE.md).

The owner selects the immutable safe slug and retains original task/conversation context. The selected local model may inspect relevant project source with existing brokered read/search tools, then stage substantive prompt text one bounded file/chunk at a time. Dope assigns file numbers, paths, identity and hashes, retains noncanonical progress outside model context, and validates the **complete stack** with existing runner grammar, dependency/order, focused tests/builds, applicable Prompt Efficiency Gate and exactly one final independent manual closeout. Existing-source claims require actual evidence; future files/tests a prompt proposes creating need not exist. No giant final model JSON, mandatory sealed Assessment/Plan, fake supporting docs, or unrestricted write_file.

Progressively preview incomplete files in existing read-only native Theia tabs; Accept stays disabled until one complete verified proposal seals. Revise one selected draft file with a checked handle and copy-on-write state, preserving other valid files; revalidate whole-stack consistency before approval. Only the existing distinct guarded prompt publisher writes exact approved bytes under docs/tasks/<slug>/ and enables Work discovery. Never automatically Run/grant Work, apply Docs changes or award Roadmap progress.

**Parallel active routes pending qualification:** `/prompt-ass` → `/prompt-plan` → `/prompt-write` still functions in current source while `/gen-stack` lacks complete live qualification. Its continued existence is a currently supported capability, not a backward-compatibility requirement. Once the owner approves `/gen-stack` as its replacement after actual live proof, remove the retired route, commands, controllers, chips and tests completely; do not retain historical parsers or fallback execution. Previously saved unsupported drafts must fail clearly rather than be silently reinterpreted. Past test reports remain evidence. See [historical named-chain contract](planning/p13/named-prompt-authoring-chain-contract.md).

### Mandatory Prompt Efficiency Gate (before /prompt-write completion)

For direct /gen-stack authoring, Dope and the developer evaluate the completed prompt files against this audit at finish/review; do not force ten separate model tool calls. In the historical three-stage chain, Planning owned the detailed audit and Prompt Write verified it. The audit is not a new command, extra phase or a reason to rewrite completed work. Examine **every** newly written implementation, integration and closeout prompt together; revise an unexecuted draft stack until all checks pass or an exception is explicit.

1. **Single responsibility:** each ordinary implementation prompt has one coherent deliverable and the narrowest practical owner/boundary. Split overloaded combinations (e.g. unrelated data contracts, backend lifecycle, UI and qualification). Prefer small dependency-ordered slices, not arbitrary fixed prompt counts or splits that create unnecessary interfaces.
2. **Runtime feasibility:** estimate time for inspection, coding, necessary tests/build and reporting. Target <=8 minutes, retain the 10-minute soft ceiling and 15-minute hard limit. Mark and narrow unjustifiably large ordinary prompts before writing; dedicated T2 integration, T3 GUI/native/release and manual closeout gates may legitimately take longer. Estimated feasibility is **not** proof of measured execution time.
3. **Test precision:** identify the actual tests added/changed and directly affected existing behavior. Prefer one focused test invocation when sufficient; include additional safety/compatibility tests at the earliest gate required to avoid unsafe intermediate state. Do not repeat an entire already-passing test matrix in each prompt.
4. **Build precision:** identify whether tests import source or compiled outputs, and if `lib/` or declarations are required, compile **only changed package outputs** in dependency order, normally once. Do not use unconditional all-package builds/typechecks, browser/Electron packaging or full app builds when they are unrelated to the changed boundary. Never run tests against stale compiled code.
5. **Evidence distribution:** place bounded cross-package/adversarial/regression tests in an explicit T2 gate and final aggregate, restart, browser/native and real-world proof in the appropriate T3 gate. A T2 change crossing an existing security/authority boundary must still validate the critical invariant *before* unsafe work could advance.
6. **Command deduplication:** inspect nested scripts before prescribing them. If the final aggregate already runs typecheck, package builds and product tests, do not separately rerun those commands on the same unchanged candidate. Register new focused tests in the relevant aggregate when appropriate. If a subsequent repair invalidates previous evidence, rerun only affected checks, including the aggregate when genuinely invalidated.
7. **Model economy and deferral:** use the lowest suitable approved model effort (Sol Medium for ordinary narrow work; High for genuinely demanding architecture, authority, security, cross-boundary or debugging work; XHigh exceptionally). Explicitly defer unrelated functionality, tests and broad qualification without deferring mandatory correctness or authority checks.
8. **Runnable/traceable contract:** preserve task grammar, contiguous prompt/version rules, exactly one final closeout, Browser-required flags, stable provider/model recommendations, immutable historical evidence and honest Green/Not Green decisions. Confirm no prompt contradicts a preceding task, existing granted authority, or the stack's planned tests.
9. **UI Design Compliance (for UI-changing prompts):** follow the current ADR 0016 and applicable presentation ADRs, consume shared semantic theme tokens, reserve brand orange for intentional emphasis, keep ordinary controls neutral and user-theme overrides safe, and assign focused plus visual evidence at the appropriate T1/T3 gate. Do not mandate unrelated GUI evidence for a non-UI prompt.
10. **Human Usability (for UI-changing prompts):** follow ADR 0037: define the human goal, entry point, visible next action, feedback/error/recovery path and applicable keyboard/narrow behavior; use smallest focused regressions at T1/T2 and reserve actual human-driven task validation for warranted T3. The separate c9-theme-fix is palette-only, not the full usability phase.

The Plan should concisely record meaningful splits, narrow tests/builds, shared expensive gates and justified exceptions; Prompt Write checks that the final files comply. Do not impose the full audit at Assessment, require a second worksheet or exhaustive file inventory, invent tests, execute tests during authoring or add a separate audit prompt.

**Safety and truth override speed.** Do not delete tests, widen permissions, suppress errors, hide failed evidence, omit required validation, claim unrun checks or defer a safety gate needed before continuing merely to meet a runtime target.

### UI Design Compliance Gate (integrated with prompt planning/writing)

This is an **applicable ninth check of the existing Prompt Efficiency Gate**, not another product phase, test suite, or executable prompt.

- **Preflight:** For a task that creates/changes a Dope-owned panel, shell control, visualization UI, or theme, read current ADR 0016 (including the latest amendment), plus applicable UI-specific contracts such as ADR 0030. Historical prompts/qualification do not override current palette authority.
- **Design before coding:** Inspect existing theme tokens and comparable Dope controls. Describe intentional primary versus neutral utility actions, density, typography, boundaries, focus/selection, narrow-pane behavior and meaningful semantic colors only as relevant to the task.
- **Implementation contract:** Prefer `--theia-*` and centralized `--dope-*` semantic tokens. Put literal brand hex values in the central theme layer only; do not add local component palettes, broad global overrides, or a second theme system. Preserve keyboard-visible focus, readable contrast, non-color selection cues, independent Chat/map palettes and explicit compatible user-theme overrides.
- **Prompt-writing contract:** State the smallest applicable visual constraints in each UI-changing implementation prompt and require a concrete done condition. Reuse already-approved component patterns; no copy-pasted full palette into every prompt and no unnecessary UI refactor.
- **Evidence contract:** Use the smallest directly affected presentation/theme test(s) for T1; include `test/unit/dope-theme.test.ts` when central tokens or theme registration change, not for every unrelated panel. Reserve direct browser/Electron visual comparisons for the planned T3 gate when visible styling materially changes. Check normal and narrow layouts, focus/selection, primary vs secondary hierarchy and alternate-theme isolation as relevant. Unobserved GUI behavior is an evidence gap, never Green by assertion.
- **Forward-prompt conflicts:** Before executing an unrun UI prompt that hard-codes a superseded palette, reconcile that instruction with current ADR 0016 and document the bounded update; leave executed prompts and historical closeouts unchanged.


### Human Usability Gate (integrated with prompt planning/writing)

This is the applicable tenth check of the **existing** Prompt Efficiency Gate, not a new mandatory suite on every prompt.

- For material UI changes, inspect the developer's real task and how they discover its entry point and next action. Follow ADR 0037 plus relevant panel authority.
- State only the applicable requirements: information hierarchy, honest success/loading/blocked/error feedback, human recovery, focus/keyboard and narrow-pane behavior. Preserve domain owners, authorization and theme contracts.
- Include one bounded, task-specific acceptance criterion and smallest relevant regression. Plan direct human-driven GUI qualification for meaningful T3 gates; distinguish agent heuristic inspection from observed human use and never fabricate timings or tester sessions.
- **Scope:** c9-theme-fix qualifies restrained-orange tokens, contrast, scoped theme isolation and a limited representative visual sample. It does not audit/rebuild every panel. Non-UI implementation does not require human GUI validation.

## Repository implementation model routing

Forward-looking implementation-prompt baseline is GPT-6 Sol.

New executable prompts use:
- GPT-6 Sol Medium: default for ordinary implementation, focused refactors, tests, docs implementation, and ordinary closeout
- GPT-6 Sol High: architecture-sensitive work, broad behavior, difficult debugging, persistence/authority/security boundaries, framework integration, or work that materially benefits from deeper reasoning
- GPT-6 Sol XHigh: exceptional escalation for unusually ambiguous or failure-prone work

Do not use Terra for new Dope prompts.

Do not use XHigh as the routine default.

Historical/compatibility labels retained inside the ported runner keep their original meaning. New Dope prompts must not use them.

The runner maps GPT-6 Sol labels to gpt-6-sol and requires Codex CLI >= 0.155.0.

This section governs how the Dope repository is currently built.

It is not a product-runtime architecture decision.

Use of Codex/GPT-6 Sol in the development workflow must never be interpreted as requiring Dope itself to depend on OpenAI, Codex, one model family, or one provider. Product runtime provider independence is governed by ARCHITECTURE.md and ADR 0004.

## Planning philosophy

> Plan richly; prompt sparsely; validate rigorously.

## Execution-time and validation discipline

Routine implementation prompts target **<=8 minutes** wall time, have a **10-minute soft ceiling**, and a **15-minute hard execution budget**. The budget covers inspection, implementation, focused validation and final reporting.

Qualification, dedicated integration gates, browser/manual evidence gates, packaging qualification and closeout audits may exceed the ordinary implementation budget when their approved purpose genuinely requires it.

An implementation prompt approaching its budget must not start another expensive broad validation step merely for reassurance. Preserve completed work, run the smallest remaining validation necessary for the changed surface, and defer explicitly identified broader evidence to the designated integration/qualification gate.

Runtime limits must never be satisfied by weakening correctness, deleting required tests, concealing failures or claiming unexecuted evidence.

### Validation tiers

**T1 — Focused implementation validation** is the default for ordinary implementation prompts.

Run:
- tests added or changed by the prompt;
- focused tests covering directly affected behavior;
- affected-package/domain typecheck where applicable;
- an affected build only when compilation/output boundaries changed;
- cheap permanent architecture/regression guards applicable to the change;
- `git diff --check` and required repository/version coherence checks.

Do not run `npm test`, `npm run check`, all builds, packaging, restart or broad unrelated suites by default.

**T2 — Integration validation** is used only at an explicitly planned integration prompt or when the change crosses multiple existing subsystem/package boundaries.

Run T1 plus the affected multi-package/integration suites, appropriate aggregate product tests, and relevant build/restart evidence when the changed behavior requires it. T2 is not the default merely because a task is a correction.

**T3 — Qualification / release validation** is reserved for explicitly identified qualification, release, packaging, browser/native evidence and closeout gates.

This is where full aggregate validation belongs, including `npm test` / `npm run check` when applicable, browser/Electron builds, restart/process evidence, packaging/native launch, direct GUI evidence, broader matrices and final candidate qualification.

### Validation escalation

Start at the lowest sufficient tier.

Escalate only when:
- the approved prompt is explicitly an integration/qualification gate;
- focused evidence exposes a plausible cross-cutting regression;
- a changed public/shared contract materially affects broader consumers;
- the applicable stability contract requires integrated evidence for the specific claim being made.

Record why escalation occurred.

Passing broad validation earlier in the same prompt must not be rerun after an unrelated edit unless that edit could invalidate it. After a focused repair, rerun the smallest test capable of proving the repair, then repeat only broader evidence actually invalidated by the repair.

Permanent regression guards should normally be cheap and focused. A regression guard does not imply whole-product qualification on every prompt.

These rules apply prospectively to newly authored executable prompts. Completed/historical prompts remain unchanged. A not-yet-executed stack is revised under this policy only when explicitly reviewed/regenerated; do not silently rewrite an active execution contract.

## Phase runner

Dope ports the George/Petri phase runner into:
- scripts/codex-phase.mjs
- scripts/codex-phase-core.mjs
- scripts/validate-codex-phase.mjs

Validate:

npm run codex:phase:validate -- <folder>

Run implementation:

npm run codex:phase -- <folder>

Run implementation plus closeout:

npm run codex:phase -- <folder> --closeout

The runner owns prompt parsing, concrete model/reasoning routing, Codex compatibility checks, Git staging/commit boundaries, package-version verification, resume semantics, browser/manual handoff gates, and run artifacts.

Implementation agents must not create commits when invoked by the runner.

An unsliced phase whose actual entry is already at a nonzero patch may explicitly declare `Required entry project version` once in P1 only (not in correction or lettered continuation stacks). Use a bullet with the exact field label, a backticked semantic version, and a final period. The runner validates roadmap family/phase and uses that patch as the offset for contiguous targets; P1 targets entry + 1. The entry is not a completed prompt, and does not relax clean-start, version, Git-proven prefix or PASS-receipt checks. Without the field, existing unsliced grammar starts at patch zero. Phase 15 uses entry `0.15.1` and targets `0.15.2`–`0.15.9`; no manual P1 checkpoint.

## Phase 0

Dope explicitly supports p0 for Foundation Spike 0.

Package versions for p0 prompts are 0.0.<prompt-number>.

The repository starts at 0.0.0.

The final prompt in every phase stack is a closeout prompt.

Foundation Spike 0 is a Theia substrate qualification. It does not need implementation prompts for actual model/provider integration merely because the repository runner itself uses Codex.

## Phase 1

Product Phase 1 uses execution folder `p1`.

Its explicit activation baseline is package `0.1.0`. The phase runner therefore expects:
- no completed prompts -> `0.1.0`;
- P1 -> `0.1.1`;
- P2 -> `0.1.2`;
- and so on.

Phase 1 qualifies Dope as an Electron IDE through combined evidence: P4 proves packaging/native launch and P5 directly exercises the real Theia GUI on the Dope repository, using browser-hosted workbench or Electron. Headless/CDP-only evidence cannot substitute for P5 interaction.

## Phase 2 preparation and activation

The initial September 28, 2026 request approved Phase 2 documentation/planning. The subsequent explicit instruction "Proceed with Phase 2 despite Phase 1 being Not Qualified" supplies the separate sequencing waiver. `docs/planning/p2/activation.md` records the decision and coherent committed `0.2.0` source; the p2 stack is eligible for execution. Phase 1 failures and all Phase 2 qualification rules remain intact.

Before execution, verify the recorded waiver, reachable activation source `a7bf2cf4e5b6a7ce70dec8e5989ddee17dae4781`, coherent baseline/applicable predecessor version and clean intended tree. The documented qualification-or-waiver entry condition is satisfied; do not require Phase 1 Green as an additional prerequisite. Do not rely on version markers to prove qualification. P1 advances `0.2.0` to `0.2.1` only through successful implementation and checks.

After activation, p2 P1-P4 are runner-owned; P5 is the manual interactive GUI handoff; P6 is evidence-only closeout. Versions are `0.2.1` through `0.2.6`. A successful manual P5 is committed exactly as `0.2.5` before resuming closeout; an incomplete GUI run remains a checkpoint, not a success marker. The final P6 audit remained Not Qualified; the owner later accepted the retained gaps for sequencing and closed Phase 2 without relabeling them Green.

## Phase 3 activation

Product Phase 3 uses execution folder `p3` and coherent package baseline `0.3.0`. The owner explicitly closed Phase 2 for sequencing on September 28, 2026 while preserving its Not Qualified audit and evidence gaps. `docs/planning/p3/activation.md` records the Phase 3 authorization and activation source.

P3 versions are `0.3.1` through `0.3.6`. P1-P4 were runner-owned, P5 was the direct interactive Planning dogfood handoff, and P6 was evidence-only closeout. Phase 3's `0.3.6` applicable-scope audit remains Qualified in `docs/tasks/p3/closeout.md`, but its live Planning runtime was subsequently removed by completed correction `c3-remove-planning-instruments`. Historical Phase 1/2 Not Qualified evidence remains intact.

The Phase 3 product runtime contained no AI provider. ADR 0006 now applies to future Phase 7 AI Presence; it never authorized OpenAI/Codex/local-model integration in Phase 3.

## Phase 4 activation

Product Phase 4 uses execution folder `p4` and coherent package baseline `0.4.0`. The completed `c3-remove-planning-instruments` closeout is the entry gate; no additional Phase 3 compatibility work is required.

P4 versions are `0.4.1` through `0.4.6`. P1-P4 are runner-owned implementation/integration prompts, P5 is the direct interactive "Dope maps Dope" GUI handoff, and P6 is evidence-only closeout. P5 must inspect the real Dope repository through the actual Theia GUI and trace representative physical relationships/violations to source evidence; automated/headless checks do not replace its direct interaction evidence.

Phase 4 has no model/provider runtime and no Planning Map. It must preserve the distinction between developer-authored architecture declarations/constraints (canonical project state) and extracted physical graph/index data (rebuildable derived state). Phase 5 introduces Visual Software Planning; Phase 6 introduces provider-free Flow over the Physical Map; Phase 7 introduces AI Presence.

### September 29 sMap amendment and correction gate

ADR 0008 changes the canonical architecture-feature vocabulary to **Software Map (sMap)**, **Physical Map**, and **Planning Map**, and fixes the default workbench placement.

The already-running P5 direct GUI qualification is not restarted or rewritten solely for this decision. After successful P5, insert a bounded Phase 4 correction at the unchanged then-current package version (expected `0.4.5` after P5). The correction must rename live package/symbol/UI surfaces away from the legacy software-architecture `model` terminology, move the sMap inspector into its own left Activity Bar/primary-sidebar surface, preserve the right secondary sidebar for future Agent Mind/chat, and add permanent regression guards. It must not implement the Phase 5 visual map canvas.

P6 closeout runs only after that correction is Green.

## Prompt metadata

Every prompt contains exactly one canonical model recommendation:
- Recommended configuration: GPT-6 Sol Medium.
- Recommended configuration: GPT-6 Sol High.
- Recommended configuration: GPT-6 Sol XHigh.

Every prompt contains exactly one:
- Browser required: yes.
or
- Browser required: no.

Use yes only when direct browser/GUI execution or visual evidence is genuinely required and cannot be completed truthfully by the ordinary CLI runner.

Browser-required prompts are manual handoff points.

## Corrections

### Pre-1.0 slice naming

For a pre-1.0 phase split into lettered slices, an explicit **slice A** folder such as `p8a` may be used as the first execution slice from the coherent phase baseline. Slice A starts at patch 1 (`0.<phase>.1`).

Later slices (`p8b`, `p8c`, ...) are continuations and start at the actual next patch after prior work. This preserves one Phase identity while allowing the first slice to be named explicitly.

The first-slice alias does not create a second baseline or duplicate phase; `p8a` and a hypothetical `p8` stack must not both be treated as active execution authority for the same work.

Use c<phase>-<slug> for bounded repairs.

A correction keeps the current package version unchanged, repairs the defect, installs permanent executable regression coverage, proves the repair at its assigned validation tier, and preserves historical failure evidence. Broader affected-system qualification belongs in an explicit T2/T3 gate unless the repair itself crosses boundaries that require immediate integration evidence.

A later pass does not erase an unexplained earlier failure.

## Material-gate rule

Return Planning needed only when the approved plan no longer safely fits current source, a trust/authority/security boundary is unresolved, framework reality invalidates approved architecture, or proceeding would silently change approved scope.

Routine cleanup and bounded repository hygiene should normally be repaired and validated.

## Evidence

Evidence states:
- Green
- Not Green
- Evidence Gap

Evidence Gap is not a pass.

Implementation completion and qualification are separate claims.

Owner acceptance of a gap is a waiver, not retroactive Green evidence.

After a gate closes, use the [qualification evidence retention review](planning/evidence-retention/README.md) to index the authoritative result and assess large generated artifacts without changing historical dispositions.

## Stability questions

Every substantial task should answer:
1. What user-visible or aggregate behavior could accidentally change?
2. Which product/architecture boundaries must remain invariant?
3. What can only be proven through integrated framework/model/process/UI evidence?
4. What baseline is used?
5. What durable project knowledge should be updated?
6. Did UI/framework convenience accidentally become canonical product state?
7. Did implementation convenience accidentally create provider/model coupling?

### Dirty-tree start decision

A fresh phase-runner invocation inspects the working tree before Codex launch.

If the tree is dirty:
- in an interactive terminal, show the current `git status --porcelain` entries and ask whether to continue;
- default answer is **No**;
- warn that choosing Continue treats the existing changes as intentional partial work and they may be included in the next successful prompt checkpoint commit;
- if approved, Git history still determines the next incomplete prompt;
- for phase stacks, a dirty package version may match either the Git-proven previous version or the next pending prompt's target version, covering interrupted work that already bumped the version;
- inject an explicit continuation instruction telling Codex to inspect/preserve the existing changes and not reset/revert/discard them;
- record the dirty start and status in the run log;
- normal post-prompt validation and runner-owned commit rules still apply.

Non-interactive runs fail closed unless the caller explicitly supplies the dirty-tree decision through the runner API.

A dirty tree cannot be carried directly into an automatic closeout when no implementation prompt remains pending.

### Model-capacity retry

The phase runner treats a selected-model **at capacity** failure as transient only when the Codex error explicitly identifies model/service capacity.

For one prompt:
- preserve the existing dirty working tree exactly;
- wait 20 seconds with a visible terminal countdown;
- retry the same prompt with an explicit continuation instruction to inspect and continue partial uncommitted work;
- keep each retry's event/final-response artifacts distinct;
- allow at most three wait/retry cycles (four total attempts);
- commit only after a non-capacity successful attempt passes normal post-prompt validation;
- after the third retry also reports capacity, stop and leave the partial working tree untouched for developer recovery.

Do not apply this retry loop to arbitrary provider/process/test failures.

## Test-command truth

Current aggregate commands:

The existence of an aggregate command does not make it the default validation command for an implementation prompt. Use aggregate commands only when the assigned validation tier justifies them.
- `npm run test:runner` exercises the phase-runner regression suite.
- `npm run test:baseline` checks Theia/version/composition invariants.
- `npm run test:product` builds the Dope extension packages and runs current Project Mind/product unit suites.
- `npm run test:ide` runs the IDE discovery fixture.
- `npm test` composes runner, baseline, product and IDE suites.
- `npm run typecheck` builds current domain packages and typechecks the Theia extension.
- `npm run check` composes typecheck, all current tests, browser build and Electron build.
- `npm run test:restart` remains separate integrated restart/process evidence.

Phase 4 prompts must add software-map/code-analysis suites to the real aggregate commands as capabilities land. Do not treat unit/build success as direct GUI or packaged-native qualification.

## Documentation state reconciliation at qualification/repair closeout

This is a **mandatory part of the existing closeout workflow**, not a new command, an automatic product-source edit, a separate model evaluation, or another full test pass. It prevents qualification/repair loops from leaving the product's current documentation behind the actual source and evidence.

1. **Source and evidence identity:** collect the exact committed Git SHA, package version and recorded qualification disposition. If evidence/source is still in a dirty or uncommitted working tree, distinguish *verified committed*, *reported local/uncommitted*, and *not independently inspected*; do not publish an invented SHA or claim the local evidence exists remotely. Name the final aggregate outcome and which stages actually ran.
2. **Four separate states:** distinguish **planned/accepted contract**, **implemented code**, **directly observed/qualified behavior**, and **Not Green/unqualified requirements**. Completion of an implementation prompt, existence of an RPC/UI button or saved task, unit tests, browser build, or phase validator cannot substitute for required live end-to-end or final-aggregate evidence.
3. **Focused documentation comparison:** at terminal qualification and each final correction-loop disposition, compare the active phase row/top line in `docs/roadmap/mvp-roadmap.md`, the BOOT/AGENTS/README current-state routing, current `docs/project-overview.md`, active phase plan, stack README/closeout and only affected Product Model/Architecture/Stability/ADR contracts. An accepted ADR remains a design decision, not a runtime qualification claim.
4. **Historical records and edits:** preserve original closeout failures, repair-cycle evidence, commit IDs, prompt snapshots and previous qualified scopes. Update *current* status and add narrow dated applicability notes rather than rewriting historical facts or requalifying old candidates by documentation. A documentation-only change does not fix product behavior or upgrade Green status.
5. **Repair-loop cadence:** preserve detailed per-cycle evidence in its own work/closeout. Do **one bounded current-documentation reconciliation when the qualification/repair loop reaches its terminal Green/Not Green disposition**, not a full documentation sweep or update after every retry. A newly approved architectural contract change follows ordinary `/docs-review -> explicit approval -> /docs-apply`, rather than sneaking through qualification logs.
6. **Advancement rule:** do not promote a phase, change the qualified baseline, or activate a successor phase merely because focused repair tests passed when a required GUI, authority, security, restart or final aggregate gate is Not Green. An owner waiver must be explicit and recorded without relabeling the failed gate Green.
7. **Local preservation:** do not overwrite or silently stage/commit a developer's uncommitted implementation, evidence files, manifests or local closeout. If documenting remote committed code while local qualification remains dirty, mark that difference and provide a safe reconciliation handoff before asking the developer to sync. Keep edits documentation-only and scoped.
8. **Closure record:** identify remaining failed/unqualified gates and current repair entry point. Record whether docs are aligned, pending local evidence, or blocked on inaccessible files. Do not claim `/docs-apply` verified bytes unavailable to the current tooling.

Documentation reconciliation itself uses repository text/source inspection; it **does not rerun `npm run check`, full builds or GUI qualification** just to synchronize wording. The resulting current-state change should be concise and link the authoritative roadmap/closeout rather than copy lengthy qualification histories across multiple docs. Detailed implementation fixes belong to a separately approved prompt/correction workflow.

## Closeout truth

A closeout audits evidence and decides whether the bounded gate qualifies.

Foundation Spike 0 closeout decides whether Theia qualifies as the substrate.

It does not owner-close future product phases or qualify future model/provider integration.

## September 30, 2026 — synthesis coverage/review correction gate

The owner closes `c4-synth-improvements` early after P4 as **Not Qualified**. P4's real Gemini run and package/restart/native evidence remain valid evidence; P5 is cancelled and must not be treated as executed or Green.

The successor `c4-synth-coverage-review` implemented provider-attempt retention/retry handling, MODULES/README document authority, coverage diagnostics/recovery, typed zero-Component dispositions, and branch-local **Search Deeper**, then directly qualified the center review in P5. P6 was stopped at the developer's request and pushed as `c059f67a5fd85c81183ba09044e550462c9000a1`.

The owner closes `c4-synth-coverage-review` as **Not Qualified** after P6. P7 is unexecuted and remains historical. The owner accepts the implemented synthesis/review capability as the baseline for sequencing without converting missing evidence to Green. The final Adaptive SEO replay met the <=8-minute objective and produced materially more useful responsibility boundaries, while zero useful Components, unresolved coverage, incomplete Dope/small-fixture qualification and skipped aggregate/package/native checks remain explicit gaps.

The previously queued fresh Local/Gemini provider-comparison correction is **deferred off the pre-Phase-5 critical path**. It is not Green and is not executed by this sequencing decision. It may be reconsidered later when provider optimization or AI Presence requires controlled comparative evidence.

The mandatory current correction is `c4-smap-storage` at unchanged `0.4.6`.

Its streamlined sequence is:
1. persistence-boundary audit plus only necessary bounded repair/permanent regression guards;
2. short copy/reopen/restart portability qualification plus Dope dogfood initialization;
3. evidence-only closeout.

P2 should prove the storage invariant directly rather than repeating synthesis qualification: initialize a controlled repository, restart, copy/open it at a different root, discard machine-local state, rebuild derived Physical Map state, prove a copy without `.dope/` is uninitialized, prove project isolation/fail-closed corrupt state, and initialize Dope's existing canonical declaration through the real acceptance path. Do not run live provider comparison, multi-repository architecture scoring, AppImage/native packaging or broad browser qualification unless a P1 repair materially makes that evidence necessary.

If `c4-smap-storage` closes Green, route directly to a fresh Product Phase 5 `/docs-review`. Do not reopen closed synthesis corrections merely to improve scores before visual-map work.

## October 1, 2026 — Phase 5 activation

Product Phase 4 is owner-closed for sequencing and the bounded package-only closeout transition established `0.5.0` at `016bd8780e89081dfdb5746eae981183dc945baa`.

`c4-color-theme` is GREEN / QUALIFIED at unchanged `0.4.6`. The architecture-synthesis corrections retain their original Not Qualified evidence; the deferred Local/Gemini comparison remains off the Phase 5 critical path.

Product Phase 5 — Visual Software Planning is active. Documentation authority is `docs/planning/p5/activation.md`, `docs/planning/p5/phase-5-plan.md`, and ADR 0017. Implementation planning follows the ordinary `/prompt-ass -> /prompt-plan -> /prompt-write p5` workflow.

Phase 5 is intentionally provider-free. Prompt stacks must not pull general AI Presence, Agent Mind, ProposedAction, authority/delegation or Phase 3 Planning compatibility forward. T3 qualification must exercise the human-driven Physical Map -> Planning Map -> transformations -> WorkItems -> implementation -> re-analysis -> reconciliation loop.

## October 2, 2026 — Phase 5 owner closeout and Phase 6 baseline

The owner explicitly closed Product Phase 5 for sequencing from retained `0.5.11` source after P11 remained Not Green and P12 was not executed. `docs/tasks/p5/closeout.md` records the disposition. Owner acceptance of these gaps is a sequencing waiver, not retroactive Green evidence.

Closeout transition `710edb362f9881ab41215705db4f08d8daca6293` advances all live manifests/internal references and baseline assertions to coherent `0.6.0`.

Product Phase 6 — Flow is active under ADR 0020 as amended by ADR 0021 and `docs/planning/p6/activation.md`. Flow is provider-free and is a Physical Map projection over existing identities/evidence, not a fourth durable map.

Before implementation, use the ordinary documentation workflow:

`/docs-review -> /docs-apply -> /prompt-ass -> /prompt-plan -> /prompt-write p6`

Do not require Phase 5 P11/P12 Green as an additional sequencing prerequisite; the owner waiver is the entry disposition. Do not erase or rewrite Phase 5 evidence.

## October 2, 2026 — Phase 6 Flow plan applied

Phase 6 documentation review is approved/applied at coherent baseline `0.6.0`.

Authority:
- ADR 0020;
- `docs/planning/p6/activation.md`;
- `docs/planning/p6/phase-6-plan.md`.

The approved phase stack is:
- P1 `0.6.1`: physical flow domain/evidence contracts — T1 — GPT-6 Sol High;
- P2 `0.6.2`: generic TypeScript internal-call extraction — T1 — GPT-6 Sol High;
- P3 `0.6.3`: supported Express/PostgreSQL/external boundary vertical slice — T2 — GPT-6 Sol High;
- P4 `0.6.4`: Flow query/path aggregation and generation guards — T2 — GPT-6 Sol High;
- P5 `0.6.5`: directional projection + deterministic layered layout — T1 — GPT-6 Sol High;
- P6 `0.6.6`: Architecture/Flow UI + edge provenance/source navigation — T2 — GPT-6 Sol High;
- P7 `0.6.7`: Adaptive SEO direct browser/T3 qualification — GPT-6 Sol High — Browser required;
- P8 `0.6.8`: evidence-only closeout — GPT-6 Sol Medium.

Prompt files are not created by `/docs-apply`. Next workflow is `/prompt-ass -> /prompt-plan -> /prompt-write p6`.

Phase 6 truth rule: dependency/import/reference relationships alone cannot be emitted as Flow. Deterministically resolved invocation/boundary/state interactions are valid execution Flow; data annotations require separate evidence.

## October 2, 2026 — Phase 6 renamed from Data Flow to Flow

ADR 0021 amends ADR 0020. Product Phase 6 is now **Flow**.

Flow is an application-level behavioral/execution projection of the Physical Map, not a compiler CFG and not a fourth durable map. Deterministically resolved invocation, boundary, state and external-interaction facts form the base execution path. Data/payload/type/schema semantics are optional evidence-backed enrichment.

The existing P1-P8 version/decomposition remains valid with renamed/reframed scope. The ten Phase 6 Flow decisions are resolved/promoted, the temporary worksheet is retired, and the executable p6 stack is written. Validate it with `npm run codex:phase:validate -- p6` before execution.

## October 2, 2026 — Phase 6 P7 Not Green and overview-priority correction

Phase 6 P7 at `0.6.7` is Not Green and P8 is blocked. The accepted Adaptive SEO reference remains unchanged.

The analyzer produced valid source-backed GET opportunities Flow, but the real System/Subsystem Flow overview truncated before the route Input appeared. Deeper review found three coupled query/UI defects: raw implementation facts consumed budget before semantic reduction, shared endpoint anchoring leaked unrelated scope, and tracing was gated on overview survival.

Correction `c6-flow-overview-priority` is approved at unchanged `0.6.7`. It repairs semantic overview budgeting/prioritization, fact-relative endpoint scope, compatible overview collapse, trace independence from overview truncation, and bounded truncation presentation. It must preserve the original P7 Not Green evidence.

The correction stack is two prompts: P1 T2 implementation/regression repair; P2 browser/T3 qualification and correction closeout. P8 remains ineligible until the correction closes Green.

### c6-flow-overview-priority execution amendment

The previously planned two-prompt correction stack is replaced by one **manual GPT-6 Sol High** one-off prompt:

`docs/tasks/c6-flow-overview-priority/one-off-flow-overview-priority.txt`

Do not run this folder through `codex:phase`. The one-off combines the bounded implementation repair, permanent regressions, direct Adaptive SEO GUI replay, final T3 evidence and correction closeout at unchanged `0.6.7`.


## October 2, 2026 — Phase 6 map canvas priority correction

After the Flow overview-priority repair, a fresh P7 direct GUI requalification exposes the intended Adaptive SEO behavior but remains Not Green because the focused Subsystem canvas is not immediately readable and the packaged AppImage fails controlled shutdown.

The approved bounded UI correction is `c6-map-canvas-priority` at unchanged package version `0.6.7`.

The correction owns presentation only:
- one compact icon-first map toolbar;
- descriptive tooltips, accessible names, keyboard operation and non-color control state;
- maximum practical center-map canvas area;
- floating selected-object details with expanded/compact/minimized states;
- stable selection/focus/trace/source context while overlay state changes;
- no unnecessary graph re-layout from opening/minimizing details;
- immediate dark-theme and supported-theme map readability;
- preservation of the left sMap inspector as the deeper inspection/navigation surface.

It must not change Flow extraction, physical facts/endpoints, aggregation/query semantics, query budgets, canonical architecture, Flow persistence or Planning Map semantics.

Plan this correction as a small stack with implementation/regression work followed by direct GUI qualification. Do not advance the package version. After the correction, resume P7 qualification; P8 remains blocked until P7 is Green. The packaged controlled-shutdown failure remains a separate P7 blocker rather than scope for this UI correction.


## October 2, 2026 — Phase 6 Flow projection-contract correction

The map-canvas P3 replay at `0.6.7` is Not Green because the Flow query-result/presentation contract diverged: overview-visible relationships are in `aggregates`, while the canvas projector still begins from `facts`.

The approved bounded correction is `c6-flow-projection-contract` at unchanged `0.6.7`.

Use one manual **GPT-6 Sol High** one-off prompt:
`docs/tasks/c6-flow-projection-contract/one-off-flow-projection-contract.txt`

Do not run this correction through `codex:phase`.

The one-off may:
- repair `projectFlowMap()` to consume `aggregates` for System/SubSystem overview and raw `facts` for detail/trace;
- preserve aggregate provenance and trace-origin emphasis;
- correct the stale backend overview test assertion;
- add focused permanent regressions;
- run focused validation and `npm run check`;
- replay only the map-canvas P3 Flow areas blocked by the empty canvas.

It must not change Flow extraction, overview aggregation policy, hard budgets, canonical architecture, Planning semantics, map-shell architecture, persistence or package version.

Preserve the original map-canvas P3 Not Green closeout. A successful replay is supplemental evidence, not a rewrite of history. After Green, return to fresh Phase 6 P7 requalification. P8 remains blocked, and the packaged AppImage controlled-shutdown failure remains a separate P7 blocker.

## October 2, 2026 — Phase 6 sMap outline correction

Direct review of the left Software Map inspector found a presentation/navigation mismatch with its intended role: hierarchy nodes are currently rendered as filled primary-action buttons, architecture branches open too aggressively, and the inspector does not automatically reveal a shared selection made on the center map.

The approved bounded correction is `c6-smap-outline` at unchanged `0.6.7`.

Use the normal planning workflow:

`/prompt-ass -> /prompt-plan -> /prompt-write c6-smap-outline`

`/docs-apply` creates authority only; it does not create the executable prompt stack.

Locked behavior:
- render the architecture hierarchy as a compact text outline rather than orange button blocks;
- use type-first row labels such as `system - Adaptive SEO Service`, `subsystem - Content Collection`, `component - Collection Fetcher`, and `file - src/server/...`;
- keep important names/paths fully readable, wrapping rather than truncating;
- start all expandable architecture branches collapsed;
- keep disclosure separate from selection;
- continue using the existing shared Software Map selection identity rather than creating inspector-local architecture selection;
- when the center map selects a hierarchy node, expand the missing ancestor chain, scroll the selected row into view, and preserve unrelated branches the user manually expanded;
- selecting a sidebar row must continue to update the shared selection observed by the center map;
- use brand orange as a restrained selection/focus accent rather than the persistent background of every hierarchy row;
- top-level `Open Physical Map` / `Refresh Software Map` controls may be made compact;
- retain inspector diagnostics, relationships, evidence, source navigation, violations and unassigned implementation behavior.

The correction is presentation-only. It must not change canonical architecture, Software Map evidence/query truth, Flow extraction/query/aggregation, Planning semantics, synthesis/provider/runtime behavior, project persistence, or package version.

This correction is independent of `c6-branch-seam` and of the Flow projection truth repair. It does not relabel earlier P7/P3 evidence or unblock P8 by itself. Complete it before the next intended fresh P7 GUI candidate if its inspector behavior is to be part of that candidate.

## October 2, 2026 — Phase 6 Edit Architecture correction

ADR 0024 establishes **Architecture** as the canonical user-facing term for the System -> Subsystem -> Component structural organization and editor. Hierarchy remains valid for technical descriptions such as hierarchy-first synthesis, but it is not a competing product workspace, mode or action name.

The approved bounded correction is `c6-edit-architecture` at unchanged `0.6.7`.

Locked behavior:
- promote the one-time center Architecture Review into permanent **Edit Architecture**;
- reuse the same editor for initial synthesis acceptance and later accepted-map editing;
- expose **Edit Architecture** in the initialized left Software Map action row beside Open Physical Map and Refresh Software Map;
- keep Edit Architecture selection, expansion, scroll/focus, Search Deeper preview and unsaved draft state independent from Physical Map/Flow/left-outline presentation state;
- preserve the existing `c6-smap-outline` left-outline <-> center-map shared selection behavior;
- load accepted canonical architecture into an editable draft rather than mutating `.dope/architecture.json` as fields change;
- make **Save Architecture** the explicit validated/stale-guarded canonical write, followed by ordinary deterministic Software Map analysis/reconciliation rather than automatic full synthesis;
- extend branch-local preview-first **Search Deeper** to accepted Systems/Subsystems, operating from the current edited branch and changing only the draft until Save Architecture;
- keep ordinary Architecture editing provider-independent and require provider readiness only for Search Deeper;
- do not add architecture revision/history UX or durable accepted-map edit-session persistence.

Sequencing: finish/land `c6-smap-outline` first where both corrections touch the left action row, then use `/prompt-ass -> /prompt-plan -> /prompt-write c6-edit-architecture`. `c6-branch-seam` remains independent. This correction does not relabel retained P7 evidence or unblock P8 by itself.


## October 2, 2026 — Phase 6 map color grammar correction

The owner approved a bounded presentation correction for Software Map color readability at unchanged package version `0.6.7`.

The correction is `c6-map-color-grammar`.

Locked behavior:
- use one curated palette of no more than ten map-safe colors;
- show a visible swatch plus readable label for every color choice and expose `Automatic`;
- give Architecture/Physical Map Systems deterministic default colors from first render;
- inherit color down System -> Subsystem -> Component -> deeper mapped implementation, using the nearest explicit/default ancestor;
- let an explicit developer override become the inherited root for its branch; clearing it returns to Automatic;
- persist only explicit user color preferences under the existing project-scoped presentation boundary; deterministic defaults/inheritance remain derived presentation state;
- preserve Architecture color identity in Planning Map projections;
- allow Flow to depart from parent inheritance and use deterministic palette progression to reinforce evidenced source -> downstream direction;
- keep branches, joins, cycles and back-edges topology-first, with arrows/layout/labels/trace state and other non-color cues authoritative;
- keep Flow projection color separate from ordinary Architecture color preferences;
- qualify supported themes and color-vision-deficiency readability.

The correction is presentation-only. It must not change canonical architecture, Physical Map evidence/facts, Flow extraction/query/aggregation/truth, Planning Map semantics, synthesis/model/provider behavior, project-domain persistence, or package version.

Use one bounded manual **GPT-6 Sol High** one-off implementation prompt with focused permanent regressions and direct GUI qualification. Do not run this correction through `codex:phase`. Preserve all earlier P7 and map-canvas Not Green evidence; this correction does not relabel historical results or unblock P8 by itself.

## October 2, 2026 — Phase 6 sMap sidebar density correction

The Green `c6-smap-outline` corrected the inspector's hierarchy/navigation model. A follow-up direct review approved one more presentation-only density pass at unchanged `0.6.7`.

The correction is `c6-smap-sidebar-density`.

Use one manual **GPT-6 Sol High** one-off implementation prompt. Do not create a multi-prompt `codex:phase` stack for this correction.

Locked behavior:
- remove the redundant large body `Software Map` heading from the initialized inspector;
- use compact `SMAP CONTROLS`;
- render `OPEN` and `REFRESH` inline on the first row;
- establish the aligned second-row `EDIT ARCHITECTURE` seam without shipping an enabled no-op: style the real action if `c6-edit-architecture` is present, otherwise leave capability implementation to that approved correction;
- condense normal generation/completeness/node/violation state into one compact `SYNTHESIS` line while preserving separate actionable partial/error diagnostics;
- materially reduce nested indentation and disclosure/spacer gutter so more identity text fits horizontally without flattening hierarchy;
- keep full names/paths wrapping rather than truncating;
- visually distinguish System, Subsystem, Component and supported file/code kinds using stable kind-token/prefix color or an equally compact treatment;
- keep sidebar kind color independent from `c6-map-color-grammar` map node/branch hue, inheritance and explicit overrides;
- keep selection/focus and future warning/error/status markers as separate semantic channels;
- do not reserve empty width for future icons;
- preserve all Green `c6-smap-outline` shared-selection, reveal, collapse, wrapping, evidence/source and diagnostic behavior.

Validation is T2 plus targeted GUI evidence on the accepted Adaptive SEO reference. Do not package AppImage or rerun the full Phase 6 qualification matrix solely for this correction.

The correction must not change canonical architecture, Software Map evidence/query truth, Flow/Physical Map/Planning truth, Edit Architecture save/Search Deeper behavior, synthesis/provider/runtime behavior, project persistence, or package version.

`c6-smap-outline` remains Green historical evidence and is not reopened. `c6-edit-architecture` and `c6-branch-seam` remain independent follow-ons. This correction does not relabel P7 or unblock P8 by itself.



## October 3, 2026 — Phase 7 AI Center and role-routing amendment

ADR 0026 extends Product Phase 7 after the initial Chat/AI Presence implementation.

Locked sequencing:
- Phase 7A = the currently written P1-P12 Chat/AI Presence implementation and qualification;
- Phase 7B = global AI Center over the application Model Connections registry;
- Phase 7C = role policies/routing for Interactive, Deep Reasoning, Background, Software Map and Coding Agent;
- one new final integrated Phase 7 qualification/closeout follows 7B/7C.

The currently written P13 evidence-only closeout is superseded. Do not execute it and do not run the current `p7` folder with `--closeout`. After P12, use `/prompt-ass -> /prompt-plan -> /prompt-write p7` to regenerate the contiguous P13+ continuation and exactly one final closeout. This is normal forward Phase 7 capability and must not be disguised as a `c7-*` correction.

When regenerating `p7`, preserve the runner grammar: prompt numbering remains contiguous from P1, target versions remain `0.7.<prompt-number>`, and exactly one unambiguous final closeout must be last. Preserve already-executed P1-P12 prompt text/history if execution has begun; only the unexecuted continuation is replaced.

AI Center is the canonical global connection-management surface. It reuses the Phase 7A Model Connections registry, is opened from the bottom-left AI launcher, and moves account/profile management under Settings. Connection inventory/model discovery/role policy are user/application state; credentials remain secret runtime state and never enter `.dope/`, Chat persistence or ordinary plaintext preferences.

Role routing never weakens explicit authority: explicit per-message model choice does not silently fall back; Software Map preference does not grant repository-evidence egress consent; Phase 8 continuous Background work remains local-only with hosted fallback forbidden.


## October 3, 2026 — Phase 7B/7C worksheet promotion

The ten-question Phase 7B AI Center worksheet and ten-question Phase 7C AI Roles & Routing worksheet are fully resolved and promoted into ADR 0026, the Phase 7 plan, Architecture, Product Model, Stability and roadmap authority.

Promoted implementation laws include:
- one logical machine-local/application-global revisioned connection/role registry across projects/windows/processes rather than project-local state;
- immutable Dope connection identity and connection-scoped model identity;
- Environment / Session-only / OS secure-storage credentials with no plaintext fallback;
- one shared Add Connection shell with bounded provider-specific setup adapters;
- bounded model discovery/readiness plus synthetic zero-project-data Test Connection semantics;
- AI Center as the sole global connection owner while feature execution consent/strategy remains feature-owned;
- five fixed roles with deterministic preferred + ordered fallback routing;
- typed hard constraints vs soft preferences, with feature constraints only narrowing role policy;
- role policy may restrict project-data egress but never grants it;
- existing 7A Chat exact defaults remain exact while new 7C Chats default to Follow Interactive;
- explicit selected-model execution never silently falls back;
- bounded conservative role fallback and immutable routing provenance with Why this model? explanation;
- unresolved removed role targets retain only bounded non-secret descriptors for repair/explanation.

The currently written P1-P12 remain unchanged Phase 7A execution authority. Do not edit/regenerate the executable continuation until P12 completes and the actual 7A implementation can be inspected. The current P13 remains superseded. After P12, run `/prompt-ass -> /prompt-plan -> /prompt-write p7` to regenerate P13+ using the promoted 7B/7C authority and current source/tests.

## October 3, 2026 — Phase 7 Chat conversation UX correction

The Phase 7 P13 `0.7.13` evidence-only closeout remains **Not Qualified** and is preserved as historical evidence. After that transition, direct review of ChatPanel identified a bounded presentation/organization defect class: the transcript reads like a utility/log surface, composer controls are visually detached, persistent header/composer regions are missing, model output lacks first-class formatted document rendering, and Chat identity lacks a lightweight visual organization cue.

Approved correction: **`c7-chat-conversation-ux`** at unchanged `0.7.13`.

Locked behavior: fixed top bar, independently scrolling transcript, fixed unified bottom composer; right-aligned developer bubbles; neutral safe-Markdown assistant output; compact secondary status/provenance/context metadata; stream auto-follow only while at/near bottom; durable per-Chat color from blue/cyan/teal/green/yellow/orange/red/pink/purple/indigo; deterministic assignment/migration; selector color indicator; developer bubbles reuse the Chat color with readable contrast; visual ten-color picker in Chat settings; color survives rename/move/restart and carries no built-in semantics.

Preserve explicit per-turn model authority, no silent provider/model fallback, Chat ownership/restoration, durable execution/context provenance, read-only Phase 7A tool boundaries and provider independence. Do not rewrite historical P9 prompt text, P12 evidence or P13 closeout evidence.

Routing:
`/docs-apply -> /prompt-ass -> /prompt-plan -> /prompt-write c7-chat-conversation-ux`

After this correction is qualified, continue bounded Phase 7B AI Center and Phase 7C role-routing work, integrated qualification and a later final closeout.


## October 9, 2026 — Historical Phase 8D activation (later qualified)

`c8-chat-work-ui` and `c8-work-mode` closed Green at unchanged `0.8.20`. The owner independently activated **Phase 8D — General Scoped Delegation** on 2026-10-09. Current authority: ADR 0031, `docs/planning/p8/phase-8d-plan.md`, the current Phase 8 roadmap and stability contract. Use `/prompt-ass -> /prompt-plan -> /prompt-write p8d`; continue the Phase 8 patch family from `0.8.21`, with a browser/manual final closeout. Earlier c8-work-mode Not Green attempts remain historical. Keep direct Work/Prompt Stacks, separate Chat and Work modules, fixed grants, candidate validation and existing checkpoint semantics unchanged. Local coding-model parity, Development Sessions and continuous map alignment remain later phases.

**Later qualification and forward routing (2026-10-09):** Phase 8D qualified GREEN via `docs/tasks/c8-fix/closeout.md` cycle 2 on committed `0.8.33` / `8748cb4`; the original `docs/tasks/p8d/closeout.md` P13 remains Not Green history. Phase 8E design was accepted under ADR 0032 and P1–P14 prompts authored. The owner subsequently activated 8E on 2026-10-10 under `docs/planning/p8/phase-8e-activation.md`. This activation does not itself change manifest versions: P1 advances `0.8.33` to `0.8.34` during implementation, later prompts to `0.8.46`, and manual P14 qualifies `0.8.47`. The earlier P1 preflight stopped without source edits or a checkpoint.

**Current terminal routing (2026-10-10):** Phase 8E P14 qualified Green at committed `0.8.47` source `bcc5cb8` with real local GUI/OS containment/Dope validation and passing exact-source aggregate. The owner subsequently **CLOSED Product Phase 8 / GREEN for its approved 8A–8E scope** by `/closeout phase 8`; see `docs/planning/p8/phase-8-closeout.md` and `docs/tasks/p8e/closeout.md`. Phase 9 Development Sessions remains **NEXT / NOT ACTIVATED** and requires separate owner authorization and version decision. Earlier 8D and original P13 dispositions remain historical; no automatic `0.9.0` transition.

**Phase 9 planning update (2026-10-10):** ADR 0033 and `docs/planning/p9/phase-9-plan.md` establish optional Development Sessions over existing Chat/Planning/Work identities. The approved design is **not** activation or implementation. Keep Phase 8 `0.8.47` Green evidence and Phase 5 P11 Not Green/P12 unexecuted evidence intact. A separate owner decision must activate Phase 9, approve `0.9.0` or another version policy, and authorize an optimized prompt stack; do not infer that a docs-only change advances source or creates sessions.

**Phase 9 baseline update (2026-10-10):** The owner separately requested a clean `0.9.0` version baseline. Commit `e250a07c9b4b7ec29fd178a22036094307237b23` advances exactly 13 root/app/package manifests and all pinned internal `@dope/*` references from `0.8.47` to `0.9.0` without product-source, lockfile or test changes. See `docs/planning/p9/baseline.md`. This version-only transition does **not** activate Phase 9 implementation or qualify a new product candidate. `p9a` P1–P6 prompts are authored; a separate explicit owner activation is still required before P1. The last qualified Phase 8 product source remains `0.8.47` / `bcc5cb8`.

**Phase 9A owner activation (2026-10-10):** Following a `p9a` P1 preflight stop with zero file changes and no checkpoint (runner expected `0.9.1`, observed baseline `0.9.0`), the owner explicitly approved Phase 9 and 9A P1–P6 execution. `docs/planning/p9/activation.md` records the separate authorization; it supersedes earlier 'not activated' planning snapshots without rewriting the original version-only baseline event. The 13 manifests and 20 pinned internal `@dope/*` references remain at `0.9.0` until P1 advances them to `0.9.1` during implementation. 9B–9E and Phase 10 remain inactive. No full builds/tests or product qualification were performed by this documentation activation.

**Phase 9B planning update (2026-10-10):** Phase 9A closed bounded Green at `0.9.6` source `6b51ee96` with evidence-only closeout `bb266b3`. The owner requested `/docs-apply + /prompt-ass + /prompt-plan + /prompt-write p9b`; `docs/planning/p9/phase-9b-plan.md` defines v2 typed links, read-only resolution, revision-safe membership and a real targeted Planning-to-Work replay. This authorizes docs/prompt authoring only, **not 9B implementation activation or a `0.9.7` manifest advance**. Phase 9 overall remains Not Qualified; Phase 5 P11 Not Green/P12 unexecuted and Phase 8 Green remain historical.


**Phase 9 design supersession (2026-10-11, America/Chicago):** Owner-approved `/docs-review` + `/docs-apply` replaced Development Sessions with **Developer Continuity** and a **History button in the right toolbar**. ADR 0034 and `docs/planning/p9/phase-9-plan.md` are current authority. Original 9A/9B scoped Green remains historical; original 9C P1–P9 committed through `0.9.22` / `0752415`, but P10 GUI closeout was not executed. **STOP old `p9c` stack, do not auto-bump to `0.9.23`, do not delete legacy `.dope/development-sessions.json`, and do not claim Phase 9 Green.** Separate prompt assessment, plan, written task stack and explicit owner activation are required for the replacement implementation. Older chronological workflow notes above remain historical; this latest entry controls subsequent routing. Phase 10 remains inactive.

**Phase 10 P16 terminal qualification (2026-10-12, America/Chicago):** The separately owner-activated P1–P15 implementation reached `0.10.15`; manual P16 committed coherent `0.10.16` source `27ab84e2aaf424b17e1d90ccc5016f8af858661f` before qualification. Its final exact-source `npm run check` passed, but direct GUI qualification is **NOT GREEN**. Roadmap import/create is not exposed in the UI, selected-checkpoint Chat context is disabled with no setting to enable it, and required model/authority/Electron GUI gates remain unqualified. `docs/tasks/p10/closeout.md` records the per-gate evidence. Phase 10 is not owner-closed; Phase 11/12 remain inactive. Historical p9d and c9 decisions/evidence are unchanged.


## October 13, 2026 — Phase 10 prequalification presentation correction

Owner-approved `/docs-apply + /prompt-ass + /prompt-plan + /prompt-write c10-horizontal-color` authors a bounded unchanged-`0.10.16` correction for horizontal Roadmap progression and status-derived completion colors, after `c10-roadmap-qualify` P1–P8 and **before** the separate manually executed browser qualification P9–P14. The new stack has two narrow implementation prompts plus one implementation-only closeout; starting the stack is authorization, not a requirement for `/activate`. It may not quietly make Green status, alter synced Markdown/structured approvals, create a second Chat or loosen security. Once implemented, manual P12/P13 must qualify changed UI/authority behavior on the final source and manual P14 alone owns the single final exact-source aggregate and correction closeout. Historical P16/P19 Not Green remains immutable; Phase 10 stays not owner-closed.

**2026-10-13 owner-approved extension to c10-horizontal-color (current routing):** Prior note's two implementation prompts + P3 closeout is superseded by **five bounded implementation prompts plus P6 implementation-only closeout**. P3 full-editor Roadmap stage/compact toolbar/floating Ideas-Issues, P4 linked Markdown/import/creation/reconciliation overlays, P5 in-canvas inspector with one `RoadmapInspectorModel` and unweakened approval/undo. Reuse Physical Map overlay UI patterns, not a new controller/runtime. All six retain unchanged `0.10.16`, no /activate. Before renumbered P3 is run, confirm no local old P3 checkpoint. Manual P9–P14 browser loop families and P14 final source/aggregate remain separate, intact and required.

## 2026-10-14 Phase 10 post-correction qualification handoff

All authored P10 correction prompts remain implementation/documentation artifacts until started. The operator must complete outstanding horizontal/color/semantic-zoom work and P11 scoped browser/native check, then run c10-better-planning P1–P5 (P5 manual/browser-native gate). The original p10/c10-roadmap-create-sync and c10-roadmap-qualify P1–P8 implementation stacks must NOT be replayed. New complete manual P9–P13 five-family campaign (no sixth family; up to three bounded repair cycles per family) starts only after both corrections meet their scoped gates; save append-only evidence at `docs/tasks/c10-roadmap-qualify/qualification/post-correction-rerun-1/`. P14 alone verifies one coherent exact product SHA, runs the full final aggregate and records correction Green/Not Green. All historical NOT GREEN evidence stays immutable; a correction implementation/checkmark does not qualify Phase 10 or owner-close it.
> **CURRENT 2026-10-29 PHASE 11 OWNER CLOSE:** [Final source-bound closeout](planning/p11/phase-11-final-closeout-2026-10-29.md) owner-closes the narrowed Roadmap scope on passing tests/builds and bounded real-Chrome evidence, with remaining interaction checks and a stale card label explicitly accepted as nonblocking, not PASS. Broader Bridge/Work/Hunts/G3 and M2/P14 failures retain their historical status. The separate [version-only `0.12.0` baseline](planning/p12/baseline.md) is established; Pi P1 is unstarted.


## Forward Work UX design — 2026-11-24 (docs/prompt authoring only)

The owner approved [persistent conversational Work sessions](ui/work-conversational-session-contract.md) and the [c14-work-redesign targeted four-prompt stack](tasks/c14-work-redesign/README.md). The [2026-11-24 P1-R2 scope amendment](tasks/c14-work-redesign/scope-amendment-2026-11-24.md) defers Interrupt/Pause/Resume; the [P2-R1 amendment](tasks/c14-work-redesign/scope-amendment-2026-11-24-p2-r1.md) scopes this correction's persistent conversation to embedded local Pi New Work and WorkItem runs while keeping hosted Work visibly one-shot. Local Pi setup transforms into a dockable live transcript with sealed model/tool/sandbox configuration; running messages persist Queued and deliver FIFO after the current Pi turn and brokered operations settle, becoming Delivered only on exact acknowledgment. Finish freezes and validates for guarded review; Stop terminates with evidence. Reopening a run restores available full history. This supersedes only ADR 0030's separate center transcript presentation, not Work/Chat identity, ExecutionGrant, candidate review, source-bound evidence or Roadmap authority. P1 is checkpointed; two P2 runner attempts remain PARTIAL. [P2-R1 manual recovery](tasks/c14-work-redesign/manual/P2-R1-local-pi-recovery.txt) passed its scoped [source-bound qualification](tasks/c14-work-redesign/qualification/2026-11-24-p2-r1-manual-recovery.md). P3 remains separate runner integration; P4 remains independent manual connected-browser closeout. Neither checkpoint changes product version, qualifies a Gate or auto-runs P4.


## Forward Work conversation segments — 2026-11-25 (documentation design)

The owner-selected [Work UI amendment](ui/work-conversational-session-contract.md) and [ADR 0030 amendment](decisions/0030-chat-work-ui-and-agentrun-transcript-presentation.md) define a Dope Work conversation with multiple ordered local Pi/AgentRun segments. The active composer queues to the running Pi session; after a terminal result it starts a fresh Pi session directly below the preserved prior transcript, tool details and final answer. Saved segments use one continuous Chat-style transcript without a segment divider; run provenance remains in Run Details below the composer. No separate Fork or recovery flow is required after an ordinary verified no-effect failure. A fresh Pi session receives bounded saved context, not exact in-memory Pi/model continuity. Changed model/grants and source/candidate decisions stay inline; genuinely uncertain crash effects require verified reconciliation and no replay. Fork remains optional for a separate Work conversation. The segment/session path now exists in source; [the independent P2 retry](tasks/c14-work-segments/qualification/2026-11-25-p2-independent-browser-retry.md) was NOT GREEN on its recorded source. Current hosted Work remains one-shot. Implementation does not itself award Roadmap Gate status or technical qualification.
