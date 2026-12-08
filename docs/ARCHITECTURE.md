> **2026-12-08 UNIFIED VOICE CHAT — FORWARD DESIGN:** [ADR 0065](decisions/0065-unified-voice-chat.md) and [VC1–VC10](planning/p15/voice-chat-contract.md) extend the existing Chat composer and AI Center Voice/VoiceService; one Chat/context/lease/model/permission owner, transient local capture and synthesis, classified answer streaming and exact-turn cancellation. Shared Dope-managed LLM admission across Interactive (Text/Voice), Work, planning and auxiliary calls (including Quill) is capped at one or two, default one until dual-slot qualification. Prefer independent contexts in one resident model when supported; no mandatory additional LLM, duplicate weights, third inference, unrelated Work cancellation or nested-call deadlock. Queue safely, preserve all grants and existing model routing; no silent substitution or cloud speech fallback. Existing background and Work authority boundaries remain. Docs only, no product or qualification change.

> **2026-12-01 PHASE 15 FORWARD DESIGN:** [ADR 0061](decisions/0061-file-folder-change-locks.md) extends existing authority with one developer-owned persistent project change-lock policy spanning Explorer/editor, Work and other applicable mutation owners. Preserve read/test access as authorized, OS containment and existing approvals; fail closed for unprovable effects. No auto-locking or separate TDD runtime. Planned only, not implementation or qualification.

> **Current-source navigation (2026-11-28):** Use [current product state](CURRENT-STATE.md) and current source for implemented behavior. Dated forward-design and **not shipped** banners below record their original decisions; Direct Work, Pi Work tools, `/gen-stack`, and MCP wiring have since entered source. This does not convert partial or blocked qualification into PASS.

> **2026-11-07 NATIVE DOC EDITOR REPLACEMENT / FORWARD DESIGN ONLY:** [ADR 0054](decisions/0054-native-document-editor.md) and [UI contract](ui/native-document-editor-contract.md) supersede ADR 0053's extra Documents center widget/explorer. Use the **existing Theia/Monaco editor tabs and diff editor** with a scoped bottom Source/Diff/Formatted toolbar (`.md`) or Source/Diff (`.txt`) and read-only proposal-scoped resource identities. Proposal cards link files individually or via Open All into the ordinary tab strip; no parallel document editor, file selector, canonical source owner, History writer or prompt publisher. On migration remove redundant old viewport implementation (no hidden fallback) while protecting history and existing Docs, Prompt Stack, Roadmap and Work authorities. GitHub documentation does not prove or change local post-c13-docs-view source, version or qualification.

> **2026-11-07 UNIFIED DOCUMENTS VIEWPORT — FORWARD DESIGN ONLY:** [ADR 0053](decisions/0053-documents-workspace-and-proposal-review.md) / [UI contract](ui/documents-workspace-contract.md) add one optional Theia-backed central Documents presentation/editor adapter with compact real `.md`/`.txt` tree and safe Markdown/source rendering. Explorer mode reads/saves through ordinary authorized editor/filesystem APIs; Docs Proposal mode displays complete Original/Proposed candidates with exact highlights/source diff over the **existing documentation application owner**; Prompt Stack mode projects `/prompt-write` drafts over its **separate** guarded publisher. Chat's card and viewport share proposal identity/actions; neither preview may canonically write or run Work. This is UI architecture, not a new domain/store/writer/History/agent or shipped source, with existing Roadmap/Work authority and Phase 13 technical gaps preserved.

> **2026-11-05 PHASE 13 FORWARD DESIGN:** [ADR 0051](decisions/0051-roadmap-work-evidence-lifecycle.md) and [lifecycle contract](planning/p13/roadmap-work-lifecycle-contract.md) make Roadmap the main project command/monitoring surface while preserving canonical schema-2 RoadmapStore/Service, distinct Planning Bridge WorkItems, Dope-authorized AgentRuns, source-bound Criterion evidence owner and History. Only checked, immutable Work/evidence associations feed Gate/Phase qualification; no second progress owner, automatic execution on Finish Planning or inferred GREEN. Baseline `0.13.0` committed; design/prompt-only.

> **2026-11-02 ROADMAP OWNER DESIGN / DOCS ONLY:** [ADR 0047](decisions/0047-native-roadmap-authoring-and-automatic-sync.md) / [native authoring contract](planning/p12/native-roadmap-authoring-contract.md) preserve one schema-2 RoadmapStore/Service authoritative writer while moving AI mutations to versioned typed Pi-brokered staging and explicit granular backend decisions. The canvas and saved Chat card share validated projections; manual pencil edits hit the same owner. Initial Markdown path is confirmed once, then a durable source-owned background synchronizer projects committed structured revisions with conflict checks. Append-only history/reviewed restore and protected qualification are independent; no second Roadmap owner, provider-specific state or model-generated filesystem authority. Forward architecture only, not implemented/qualified here.

> **2026-10-31 DOPE SKILLS FORWARD DESIGN / DOCS ONLY:** [Minimal Dope Skills framework](planning/p12/skills-framework-contract.md) adds small slash-invoked built-in/custom instructions within the existing ChatPanel, Pi and context-ownership boundary. Qualify the generic framework before the first default Docs review/apply skills. Skill text never expands model, shell, canonical file-write, Work or Roadmap authority. This design is not implementation or qualification.

# Dope Architecture

Status: INITIAL ARCHITECTURE CONTRACT

## Objective

Build a native-feeling GUI development environment while keeping Dope's differentiated product state independent from both the GUI framework and the model/provider ecosystem.

Two foundational constraints:

> GUI-first must not become GUI-coupled.

> AI-native must not become provider-coupled.

## Top-level layering

Dope Desktop App
  |
Theia Workbench / IDE substrate
  |
Dope presentation adapters and widgets
  |
Application / orchestration
  |
Project Intelligence / Software Map / Visual Software Planning / Flow / Chat + Context / later Living Software Knowledge Model / Agent Runtime
  |
Persistence / Model / Tool / Authority / Execution adapters

Dependencies point inward.

Product/domain packages must not import Theia or provider-native SDK/domain types.

## Theia boundary

Theia supplies commodity IDE capabilities:
- Monaco
- filesystem/workspaces
- explorer
- terminal
- SCM/Git
- debugger
- search
- commands
- preferences/keybindings
- LSP
- TextMate grammars
- VS Code extension compatibility
- Open VSX
- workbench/layout
- Electron desktop shell

Dope owns:
- Project Mind / Project Intelligence
- the Physical Map
- the future Visual Software Planning/work model
- Agent Mind
- Developer Continuity / History projection (not a new Session owner)
- ownership/delegation
- steering
- Ideas/Questions/Decisions/Research
- conceptual ChangeSets
- Validation
- living software map
- project search semantics
- authority policy

Theia may render or host these concepts. It does not define them.

## Qualified substrate findings and Phase 1 product shell

Foundation Spike 0 qualified Theia 1.75.0 as the initial substrate without a framework fork or broad private/internal coupling.

Accepted presentation techniques, in preference order:
1. standard Theia contribution points;
2. custom Dope widgets/services;
3. service rebinding/replacement;
4. bounded shell-level customization where justified;
5. source fork only as a last resort.

The highest-risk qualified seams are shell-area behavior, navigator widget IDs, status-bar CSS, and the window-title service lifecycle. Keep these localized to Theia presentation adapters and do not spread them into product/domain packages.

For Product Phase 1:
- the Electron application is the primary user-facing Dope product shell;
- the browser application remains a development, debugging, and qualification surface;
- the default workbench prioritizes ordinary IDE work rather than unfinished Project Mind or Planning spike surfaces;
- direct interactive Theia dogfooding on the Dope repository is required, using browser-hosted workbench or Electron; P4 separately establishes packaged Electron/native-launch evidence. Headless/CDP-only work does not satisfy the interactive gate.

Presentation preferences such as theme, keybindings, panel layout, editor preferences, sMap viewport/semantic LOD/focus, relationship visibility and explicit developer-selected node colors may persist for the user or project, but they are not canonical project-domain state. Map presentation persistence must remain outside deterministic analysis/evidence identity and Planning Map semantic basis. A deleted/reset presentation preference may change only how the same architecture is displayed.

Map color uses a curated palette of no more than ten map-safe colors. Architecture/Physical Map Systems receive deterministic automatic defaults from that palette, and descendants inherit the nearest resolved ancestor color. An explicit developer override becomes the inherited color root for that branch until a deeper explicit override is encountered; clearing an override returns the node to Automatic. Automatic default assignment and inheritance are derived presentation state and must remain stable for the same project and stable map identities across restart, refresh and re-analysis. Only explicit developer choices need persistence; automatic color resolution must not become canonical architecture, Physical Map evidence or Planning Map semantic state. Color selectors expose Automatic plus the available palette choices, with a visible swatch and readable label for every choice.

For sMap readability, hierarchy and containment are the default visual grammar. Geometric zoom/focus may progressively disclose deeper implementation detail and relevant relationship neighborhoods, but they do not create graph facts. If a map identity label is rendered at the active LOD, the complete source value must remain available in the rendered node; ellipsis or clipping must not substitute for architectural identity. Color is reinforcement only and must not override meaning-bearing realization/drift/planning states. Alternate themes and color-vision-deficiency use cases must retain sufficient non-color cues.

Dope is dark-first: first-run/default presentation uses the Dope-owned **Dope Dark** theme. **The October 12 restrained-orange amendment to ADR 0016 is the current design authority**, superseding the October 8 blue-primary allocation without rewriting that earlier history. The palette is `#1F1F1F` workbench anchor; orange `#FF7A1A` for intentional primary actions/emphasis, `#FFB15C` for highlights and `#C75100` for deeper pressed emphasis; neutral `#303030` secondary/utility controls and `#484848` borders/separators. Orange is not a default fill/border for every widget, input, panel, selection or status item. Keep the status bar dark with only the bounded Git segment permitted a persistent filled accent; keep focus visible but subdued and preserve semantic diagnostics/syntax/SCM, Chat and map organizational colors. Central theme-scoped Theia/Dope tokens own brand values and derived states; Dope-owned widgets consume those semantic tokens, not duplicated hex values. AI Center's compact neutral visual grammar remains the design reference for Chat/Work and other surfaces (ADR 0030). Explicit user theme selection persists and deactivates Dope-specific overrides. **This current design approval does not by itself implement or qualify the orange restoration**; `c9-theme-fix` provides that evidence.

## Dope Colors / project window accent — ADR 0043 (forward design only)

[ADR 0043](decisions/0043-dope-colors-project-identity.md) defines curated per-user and per-project **Dope Dark-only** accents. The existing registered `dope-dark` theme is the sole eligible host. While a different light, dark, custom or high-contrast theme is selected, color selections are saved but dormant, its Dope Colors controls are unavailable, and no Dope Colors CSS variables or window indicators may leak into that theme. Do not force a theme switch.

Preserve the single Theia theme and centralized Dope interaction-token seam; resolve effective accent from user-global default (orange `#FF7A1A`) and an optional validated stable-project override **per open window**. Preferences are presentation metadata, not Project Mind/Architecture/Roadmap canonical state; project overrides are user-local and must not be written into canonical `.dope/project-mind.json`. Use existing project identity, safe root attachment and normal window/theme lifecycle; do not derive ownership from a potentially reused path alone. Project switching/deactivation must clear stale overrides. Do not add another settings owner, model call, backend authority or work execution path.

Generated accent/hover/pressed/foreground/focus/selection tokens must retain accessible contrast and Dope's restrained charcoal visual grammar. **Semantic Roadmap planning/Gate qualification colors must be divorced from customizable `--dope-highlight` / `--dope-deep` color inheritance**; diagnostics, source-control semantics, success/error/warnings, syntax, map/Flow node colors and Chat organizational colors remain independent. This is an **accepted design proposal, not source implementation, testing, product version movement or Green**.

## Human-centered UI boundary (ADR 0037)

Every Dope-owned UI surface must offer a discoverable purpose and entry point, comprehensible primary action, truthful state/feedback, recoverable failure and practical keyboard/narrow-pane operation where applicable. Human task completion is a separate quality gate from technical correctness and visual consistency. The developer remains the protagonist; one consistent theme does not by itself make a panel easy to operate.

The comprehensive inventory and real human-task GUI qualification belong to design-approved, inactive **Phase 11 Human-Centered UI**, after Phase 10 Roadmap. The separate `c9-theme-fix` remains palette-only. Bundled Pi local agent runtime and manual real-use qualification are planned for **Phase 12** under ADR 0039, subject to Phase 11 owner closeout; no Pi integration is implemented by this decision. Living Software Knowledge Model background alignment moves intact to inactive **Phase 13**, retaining ADR 0023 controls. Theia owns ordinary editor behavior; improve Dope integration without a broad Theia fork or changing product-domain authority.

## Bundled local agent runtime boundary (ADR 0039; current forward scope)

**2026-10-31 Pi source-context separation:** Current `ChatBackend` invokes automatic `ChatProjectGrounder.ground`; `ChatContextComposer` injects `[Auto ...]` file bodies, which are not Pi reads. The new **forward target (not yet implemented or qualified)** for Pi-backed Chat passes compact project/workspace and active-path metadata when available, intentional typed Roadmap/Planning context, attachments and selections, and verified completed history while requiring Pi to request source bodies through Dope-brokered read/list/search. Keep non-Pi context behavior unchanged. Enforce the existing Dope permissions, path boundaries, source freshness, tool provenance and no hosted fallback; distinguish file hashes from real tool traces. The [Qwen30 recovery P1](tasks/c12-planning-recovery/qualification/2026-10-31-p1-final-qwen30.md) is scoped GREEN; historical Qwen3.5-9B output-limit failure remains NOT GREEN. See [Pi-only source contract](planning/p12/agentic-chat-permissions.md#pi-only-source-context--2026-10-31-approved-forward-contract).

Dope remains the provider-independent domain/authority owner. Pi is the bundled eligible local engine behind **AI Center** and the existing Chat/Planning/Work paths. The 2026-10-30 [agentic Chat design](planning/p12/agentic-chat-permissions.md) supersedes the initial no-tools Chat/Planning target: brokered project read/list/search and OS-sandboxed investigation use the existing permission boundary. Work retains Dope-mediated, ExecutionGrant-checked tools and candidate review/promotion. Pi session summaries/compaction remain transport context, not canonical Chat/Work/History/Roadmap state. Preserve project isolation, exact provider/model choice and no silent hosted egress. This forward design and the documentation workflow below are not implementation or qualification claims; existing Pi evidence retains its own recorded scope. [Phase 12 plan](planning/p12/phase-12-plan.md).

## Planning documentation application and Work context — ADR 0041

**2026-10-30: OWNER-APPROVED DESIGN / AUTHORING ONLY; NOT IMPLEMENTED OR QUALIFIED.** [ADR 0041](decisions/0041-planning-documentation-workflow-and-applied-history.md), the [documentation contract](planning/p12/documentation-workflow-contract.md), and [`c12-docs-workflow`](tasks/c12-docs-workflow/README.md) define the bounded implementation scope at unchanged `0.12.7`.

The existing Chat/Planning pipeline may investigate and prepare a typed documentation proposal. One Dope-owned application boundary validates the exact approved changes, project/worktree identity, eligible paths and current source versions, then performs the reviewed document effects. Models propose; Dope validates and writes. Neither ordinary Pi file/shell tools nor Commands Ask/Allow receives canonical documentation authority. Do not introduce another Chat domain, provider loop, generic unrestricted file writer or implicit coding Work run.

| State or effect | Owner and boundary |
| --- | --- |
| Current written requirements | The actual repository documents; existing project structure is respected. |
| Proposal, approved basis and recovery evidence | A versioned project-local documentation owner beneath `.dope/`; no competing writable requirements copy. |
| General documentation application | The Dope-owned documentation application service, scoped to the reviewed set and current source. |
| Linked Roadmap definition/publication | Existing Roadmap source adapter and authoritative owner; coordinate Phase/Gate/Criterion edits without a second writer. |
| Applied-change provenance and retained diff | The documentation application owner, identified by a stable project-scoped application ID. |
| Documentation History entry | Read-only bounded projection of verified application-owner records; no History journal or recovery-writing read. |
| Relevant documentation references and observed reads | Existing task/run owners retain small reference/provenance metadata; the agent uses authorized tools and its supported native context management. |

Application must preserve unrelated dirty content and deny stale, foreign, unsupported or unsafe targets. Related file/owner changes need recoverable coordination, not a claim of cross-file/store atomicity. Durable recovery evidence must distinguish unchanged, actually applied, restored and unresolved effects. Recovery establishes an exact verified result before that result is projected into History; an interrupted application with retained partial changes must identify that subset and recovery status without claiming full success. Opening History cannot execute recovery, apply a proposal or start Work.

Only actual applied canonical documentation effects make an application eligible for a documentation-change History entry. Drafts, reviews, approvals alone, rejected/cancelled attempts without effects, no-ops and failed-with-no-change operations are excluded. Deduplicate by stable application identity, not filename or display title; multiple separate updates to one document remain separate applications. Keep original application time and before/after diff evidence across restart and later source edits. Do not infer application or authorship from Chat timestamps, file mtimes or current Git dirty snapshots. Existing non-documentation History behavior remains independent.

Offer optional compact documentation references only when cheap existing links/metadata establish applicability: project-relative path, known section, role, short reason and truthful known/unknown version. Do not pre-extract a documentation corpus or copy bodies/digests into task metadata as automatic prompt payload. The agent requests bounded reads through existing project/candidate authority and owns supported context retention/digestion/compaction. Deduplicate logical notices against restored/replayed context; offer relevant deltas at the next existing relevant handoff or explicit steering, never unsolicited into active runs. Native history replay is not reinjection; a new session does not license another represented notice. No-reference work adds no document prompt bytes, feature-initiated prefetch/forced reads or extra Dope model calls. Independent native reads remain permitted and separately attributed.

Preserve Pi resource-loader isolation, exact provider/model and actual adapter capabilities. The assessed Pi Work host is fresh/in-memory per start or capacity retry; its current compaction hook is exact deduplication, not a general summarizer, and overflow retry remains cancelled. A fresh retry may receive compact references once only if absent from restored/replayed context, without assumed persistent memory. This scope adds no new digest loop, persistent-session or compaction platform. Repair the Work reader's prefix restriction and `safe(..., 1024)` output limit narrowly with authorized ranges/sections/continuations, or prove an equivalent, so late sections are reachable without bulk prefill. Preserve Codex native sandboxed reads; absent precise receipts remain unknown, not a new provider blocker.

Record references offered separately from content actually read and requirements followed; observed source versions belong to existing owner provenance, with unknowns explicit. Only material change to an actually accepted task/WorkItem requirement or source basis invokes guarded refreshed preparation. Pointer/index/read observations alone do not adopt requirements or invalidate grants. Preserve task/sequence/grant invariants, original active/completed snapshots, independent Git/source checks and current pending-prompt policy. Documentation application, Architecture adoption, Work Run, candidate promotion and qualification remain separate effects. DW7/WC4 require actual agent-requested late-section reading and correct coding. DW10/WC4 retain structural overhead limits and matched measurements; a repeatable material regression unexplained by deliberate retrieval or measured model/run variability remains FAIL/EVIDENCE GAP until resolved/dispositioned, without an invented SLO.

## Workbench placement contract

Dope's default workbench placement is part of the product architecture, while individual user layout customization remains presentation state.

Default placement:
- **Left primary sidebar / Activity Bar:** project-navigation surfaces, including a dedicated **sMap** button and Software Map inspector. The inspector owns hierarchy, dependency, violation, evidence and source-navigation views for the Physical Map. The persistent bottom-left account/profile action is replaced in Phase 7B by an **AI** launcher; account/profile management moves under Settings.
- **Center workspace:** editors and ordinary working surfaces. Product Phase 5 adds the large visual **Physical Map** and **Planning Map** canvases here as editor-like tabs/workspaces. Product Phase 6 adds **Flow** as a directional Physical Map projection in the same center-workspace model. **Edit Architecture** is the permanent center-workspace editor for System -> Subsystem -> Component architecture, reused for initial proposal acceptance and later accepted-map edits. Phase 7B adds the dedicated **AI Center** as a center-workspace management tab over the application Model Connections registry. Map tabs are canvas-first: the diagram consumes the maximum practical center area, map-global controls are consolidated into one compact icon-first toolbar with tooltips/accessibility semantics, and immediate selection/details UI is a floating overlay rather than a persistent top pane. The overlay may expand, compact or minimize without becoming canonical state or forcing graph re-layout. The left sMap inspector remains the authoritative deep inspection/navigation surface.
- **Right secondary sidebar:** reserved by default for **ChatPanel / Agent Mind / AI interaction**. The Software Map inspector must not claim this area as its default home, and ChatPanels remain movable to any supported shell area.
- **Bottom panel:** terminal, Problems, tests, runtime and similar execution/diagnostic surfaces.

This is a default product-layout contract, not canonical project state and not a ban on user rearrangement.

The September 29, 2026 ADR 0008 decision lands while Phase 4 P5 is already exercising the pre-decision implementation. P5 may finish without mid-run churn. A bounded post-P5 Phase 4 correction must rename the live software-architecture package/symbol/UI vocabulary and move the inspector to the left-side sMap surface before P6 closeout. The correction must not implement the Phase 5 visual canvas.

## sMap initialization contract

Opening a project does not implicitly authorize Software Map construction.

For a project whose sMap has never been initialized, Dope offers an explicit Analyze Project choice. Declining leaves the sMap uninitialized and does not create canonical architecture or derived map state. The sMap view remains available with an Analyze Project action so initialization can be started later.

The Software Map application/domain layer distinguishes at least `uninitialized -> analyzing -> review_required -> initialized`. Initialization state is not equivalent to the existence of `.dope/architecture.json`.

For an existing project, accepted initialization follows: bootstrap-document detection/choice -> deterministic evidence collection (including eligible repository-document claims) -> provider/runtime readiness -> deterministic evidence planning/global skeleton + responsibility signals + selected bootstrap/orientation context -> System Discovery -> System Challenge -> per-System Subsystem Discovery -> Subsystem Challenge -> per-Subsystem Component Discovery -> reconciliation/targeted verification -> validated ArchitectureProposal -> **Edit Architecture** review/correction -> explicit acceptance -> canonical architecture. Before acceptance, generated structure is proposal state only.

Provider/runtime readiness includes a synthetic structured-output capability probe when configuring a model and an explicit warm-up immediately before the first real synthesis request that may submit project evidence. Probe and warm-up requests contain no project evidence. If warm-up fails, the ArchitectureEvidencePacket is not submitted.

For an uninitialized project, root `MODULES.md` is the preferred optional architecture seed. When present, it is supplied as strong **Documented** architecture intent beside deterministic repository evidence; root `README.md`, when present, remains secondary project-orientation context. If `MODULES.md` is absent but `README.md` exists, Dope recommends creating `MODULES.md` but offers **Continue with README**. If neither exists, Dope recommends creating `MODULES.md` but still offers **Analyze repository anyway**. No documentation file is required.

Broader eligible documentation is represented through deterministic provenance-bearing document evidence. Documentation claims guide discovery but do not independently prove implemented architecture; review preserves **Observed**, **Documented** and **Inferred** distinctions. Historical task/qualification/expected-answer material is excluded from synthesis by default.

`MODULES.md` is bootstrap input, not a second canonical store. After explicit acceptance, `.dope/architecture.json` remains canonical. Routine refresh must not silently re-import later `MODULES.md` edits into canonical architecture; any future import/export reconciliation is explicit developer-reviewed work.

A greenfield project may instead initialize through developer-authored architecture before code exists. Cancellation or failure before acceptance returns to uninitialized unless a future resumable-draft contract is deliberately introduced.

## sMap persistence boundary

Durable Software Map state is project-local.

The repository's `.dope/` directory is the required persistence boundary:
- `.dope/architecture.json` contains canonical developer-owned architecture;
- `.dope/smap.json` contains durable sMap initialization/version/state metadata;
- any future persisted sMap evidence, graph snapshot, fingerprint, proposal draft or index must remain beneath `.dope/` in an explicitly versioned Dope-owned format.

Repository + `.dope/` must be sufficient to recover durable sMap state. Theia workspace storage, application preferences, provider sessions, LM Studio state, global Dope databases and machine-local caches may improve UX or performance but cannot be required to reconstruct project truth or determine initialization.

Provider endpoint/model selection remains user/application state, not project state. Provider credentials are secret application/runtime state and must never be written into `.dope/`, derived sMap evidence/proposals, progress events, cache identities or ordinary preference storage. External caches are allowed only when fully disposable and reconstructible from repository evidence plus project-local `.dope/`.

The active `c4-smap-synth` P6-P8 prompts remain frozen while they execute. This persistence rule does not retroactively alter those prompts. A bounded post-c4 storage correction at unchanged `0.4.6` must reconcile the implementation to this boundary before Product Phase 5 activation.

## Visual Software Planning boundary

Product Phase 5 adds a Dope-owned planning domain above the Software Map and below Theia presentation.

```text
Physical Map / Canonical Architecture
-> PlanningMap
-> PlannedTransformation
-> WorkItem
-> ordinary implementation surfaces
-> fresh Physical Map analysis
-> Reconciliation
```

The domain remains presentation-independent. A diagram/canvas is a projection of PlanningMap and Physical Map state; visualization-library types, node coordinates, viewport, selection, open tabs, collapsed groups and panel layout cannot define architecture or target semantics.

PlanningMap references canonical/physical IDs rather than cloning current architecture. Planned new architecture nodes may carry intended future canonical IDs but remain target intent until explicit developer adoption.

Editing a PlanningMap does not mutate canonical architecture. **Adopt Target** is an explicit application/domain operation through the existing architecture authority boundary. Adoption may intentionally create declared-only architecture before code exists. WorkItem status never implies adoption or physical realization.

Every PlanningMap records the canonical architecture revision/fingerprint and Physical Map input fingerprint/generation it branched from. If either basis changes, the PlanningMap is stale. Rebase is explicit, conflict-aware and never silently reinterprets target intent.

Durable Phase 5 planning state is project-local in versioned `.dope/planning-maps.json`. Do not reuse or migrate historical Phase 3 `.dope/planning.json`. Repository + `.dope/` must be sufficient to recover Planning Maps and WorkItems. Machine-local planning caches are disposable.

Phase 5 is provider-free. No model is required to create/edit/adopt/rebase/reconcile a PlanningMap. General AI Presence, Agent Mind, ProposedAction, authority/delegation and mutation-capable tool execution remain Phase 7+ concerns.

### Visual projection and tab identity

The center-workspace visual layer is a projection boundary.

Project-level maps and focused System / Subsystem / Component / branch tabs all consume the same underlying Software Map / PlanningMap identity. Opening a focused map must not fork, clone or snapshot canonical/planning state. Multiple tabs may observe/edit the same PlanningMap through typed application operations and must converge through the same revision/conflict rules.

React/graph-library node and edge objects are presentation adapters only. They never become persisted PlanningMap or canonical architecture types.

The primary PlanningMap canvas is an overlay/diff projection over physical/canonical state. Current-only, target-only and diff modes change presentation, not state.

Direct visual gestures must compile into typed PlannedTransformation operations before durable mutation. Raw node coordinates, drag positions or library edge objects never mutate architecture semantics directly.

Focus / Up / Fit Architecture and geometric pan/zoom are presentation navigation. Stable architecture/planning IDs survive tab changes, zoom/focus changes and source round-trips.

## Flow projection boundary

Product Phase 6 extends the Physical Map with a provider-free directional **Flow** projection of application-level execution/behavior.

### Snapshot ownership

Flow is first-class rebuildable Physical Map state. `PhysicalMapSnapshot` owns `PhysicalFlowFact[]` plus derived Flow endpoint records alongside graph nodes, structural relationships, evidence and violations.

Static Flow publishes atomically with the same project identity, analysis generation and source/config/canonical input fingerprint as the rest of the Physical Map. Phase 6 does not introduce a second Flow generation counter, independent durable Flow database or separate mandatory Flow index.

Future recorded-runtime observations reuse the same Flow fact/evidence boundary with explicit observation identity. They do not silently redefine the static source/config/canonical fingerprint.

### Flow facts and endpoint identity

A physical Flow fact is one evidence-backed application execution interaction. Initial semantics are `receives`, `invokes`, `reads`, `writes`, `calls-external`, `publishes`, `consumes` and `responds`.

A deterministically resolved project-code call is sufficient evidence for `invokes` even when argument/return lineage is unknown.

Derived non-architectural Flow endpoints are separate from `GraphNode`. Examples include inbound/outbound HTTP boundaries, datastores, queues/topics/jobs, external services/APIs, file/blob storage and clients where evidenced.

Endpoint identity is deterministic and conservative: normalize only evidenced protocol/method/path/service/store/queue properties. Multiple observations collapse to one endpoint only when equivalence is proven. Otherwise retain narrower source- or connection-scoped identities. Every endpoint keeps source/evidence anchors for architectural context without becoming canonical System / Subsystem / Component / CodeEntity state.

### Truth and enrichment

Permanent negative rule:

```text
import != invocation
reference != invocation
dependency != execution flow
```

Structural dependency facts may guide discovery but cannot independently become Flow.

Optional argument/return type, HTTP method/path, request/response schema, event/topic/schema and directly evidenced persistence entity/table information may enrich Flow. Broad/unhelpful types and unsupported payload details stay absent/unknown. Phase 6 does not require field-level lineage, alias/property tracking, taint propagation or inferred DTO transformations.

Serialization/deserialization is normally Processing metadata unless it corresponds to a distinct meaningful execution component.

### Query, stitching and aggregation

Flow queries operate provider-independently over the published snapshot and remain project/generation guarded.

Static execution paths stitch only proven Flow facts. Upstream/downstream traversal supports deterministically resolved ordinary calls, async/await continuations, callbacks/promises with proven callback targets, and producer/consumer continuation only when event/queue identity is established.

Static Flow means **possible evidence-backed execution**, not proof that one concrete runtime request took every reachable branch. Reserve Observed Flow for future runtime-observed paths.

System/Subsystem aggregation is path-preserving. An aggregate Flow edge may exist only when lower-level facts form a continuous evidenced origin path and it retains `originFlowFactIds`/provenance. Gaps remain gaps. Repeated equivalent facts may collapse visually, but materially different interaction kinds or data annotations must not be merged into invented semantics.

Branches/fan-out and joins/fan-in are graph topology, not new base interaction kinds. Ordinary async is interaction metadata; real queue/topic/job/event handoffs use explicit derived endpoints. Cycles remain explicit back-edges. Retries and optional/error paths appear only when deterministic evidence proves them.

### Presentation boundary

The existing center Physical Map state owner hosts complementary `Architecture` and `Flow` modes. Switching preserves workspace/project, focused architecture identity, selection and source-navigation context.

The initial Flow view is System-first and overview-first: major Inputs, Outputs, participating architectural scopes, Stores, External endpoints and high-level connections. Selecting an Input or participant highlights relevant Static Flow while unrelated Flow stays subdued for orientation. Explicit upstream/downstream tracing deepens exploration. Code-level invocation detail appears through progressive focus rather than in the initial System overview.

Flow roles such as Input, Boundary, Processing, Store, External and Output are projection semantics, never canonical architecture node kinds.

Directional layout is disposable presentation state and may optimize input -> processing -> output comprehension while still representing branches, joins, cycles and asynchronous/external boundaries.

Flow may apply a projection-specific automatic color treatment that intentionally departs from Architecture parent-color inheritance to reinforce evidenced source -> downstream direction. The visible directional layers may be mapped deterministically into the same bounded palette, with nearby layers sharing colors when necessary. Branches at the same approximate downstream stage may share a treatment, joins progress into the later-stage treatment, and cycles/back-edges retain explicit arrow direction rather than being forced into a misleading linear color sequence. Node/edge tinting may reinforce that progression, but layout, arrowheads, routing, labels, selection/trace state and other non-color cues remain authoritative for direction. Flow coloring must not imply an execution fact, ordering or runtime observation that the underlying evidence does not establish. Architecture color preferences remain separate; a Flow-specific override, if later supported, must not silently rewrite the node's normal Architecture color preference.

React Flow/browser presentation does not own Flow discovery, aggregation, evidence or truth.

Phase 6 requires no model provider, AI Presence, mutation authority, mandatory live tracing, Planning Map Flow editing or new durable Flow store.


## Phase 9 — Developer Continuity / History boundary (ADR 0034)

**The product replacement is design-approved, not implemented/qualified.** Original Session source remains at `0.9.22` / `0752415`, with 9A/9B bounded historical Green and 9C P10 unexecuted/superseded.

History is a **bounded, project-root-scoped, read-only projection** of authoritative Chat activity, AgentTask/AgentRun/sequences, PlanningMap/WorkItems, Project Mind, Git evidence and observed workbench focus. The approved ADR 0041 extension adds only verified applied-documentation records owned by the documentation application service. Do not build another canonical event ledger, Session-like grouping/attachments or copied owner records. History itself persists only a minimal last-meaningful-focus reference if necessary; application/recovery provenance remains with its owner. Use safe non-recovering metadata reads, distinguish current Git working-tree snapshots from historical events, and keep WorkItem completion, AgentRun terminal status, Dope validation and promotion distinct.

The **History** launcher belongs to the **right activity toolbar** beside Chat and Work and reveals one existing **right-side** panel. Show **Continue Where You Left Off** first, a bounded Recent Activity list and explicit **Understand Recent Work**. Continue prefers a verified project-local last meaningful focus; otherwise label the suggested most recent relevant activity. Open exact original Chat/Work/Planning/editor views under existing single-owner and independent-map navigation. Reject stale/missing/foreign identities and late project-switch responses without silent fallback or running agents.

Understanding is user-initiated, using a bounded preview of source-backed evidence and eligible local-first model policy. No ambient AI inference, automatic hosted egress/fallback, code mutation, decision writing or broader authority. History works without AI; Phase 10 remains separately responsible for continuous background software knowledge alignment.

Legacy Session UI/backend/domain/RPC/store must be removed only after tracing consumers and retaining independently useful read-only metadata/navigation adapters. Preserve existing `.dope/development-sessions.json` v1/v2 bytes and provide optional read-only export/recovery of developer-authored notes; no auto-delete, implicit migration or model injection. Historical p9a/p9b evidence remains true, old p9c P10 must not execute or auto-advance to `0.9.23`, and Phase 9 cannot be Green without a separately authorized new stack and exact-candidate real GUI/aggregate evidence. See ADR 0034 and `docs/planning/p9/phase-9-plan.md`.

## Planned Phase 10 — Roadmap/shared planning actions (ADR 0036)

**2026-10-15 qualification applicability:** The Phase 10 Roadmap corrections are implemented, while manual P14 closed `c10-roadmap-qualify` **Not Green** at `c8c41f9` / `0.10.16`; see `docs/tasks/c10-roadmap-qualify/closeout.md`. Earlier “design only” labels in this section record approval-time state. Native Electron GUI and whole-app egress are unqualified, the context default is deferred, and Phase 10 is not owner-closed. Phase 11/12 remain inactive.

**P1–P15 implemented; P16 remains NOT GREEN at committed `0.10.16`.** Roadmap is a center checkpoint/path map and typed projection of real project phase/issue/idea/Planning Map records. Checkpoint details/editing use the Software Map-style **left inspector**, not a new center page; a real reusable ChatPanel can remain to the right. Stable IDs and semantic edges are domain state; layout, transient selections, viewport and colors are presentation state.

One provider-neutral `ProjectPlanningActions` interface serves manual gestures and future Dope-owned AI planning proposals. It provides bounded selected-object reads, deterministic previews and owner-delegated typed mutations. Project-bound opaque handles, expected owner revisions/PlanningMap basis, stable IDs, lifecycle/graph/permission checks, clear partial multi-owner outcomes and small affected-identity notifications prevent lost manual/AI edits. In-flight model proposals are checked/rejected if stale, with current owner context read before the next step. Do not clone Markdown, PlanningMap targets, Architecture, Project Mind or History into a second source of truth.

Models interpret a compact selected checkpoint/neighborhood and emit strict validated structured actions; native provider tool calling is optional, with a constrained JSON-output fallback. A real local small-context (4,096 total tokens when supported) and no-model workflow are required. Ordinary Chat has no shell/filesystem/MCP/AgentTask authority. ADR 0035 Codex Chat transport remains tool-free and all hosted project data egress requires explicit consent, never silent local fallback. Phase 12 Background scheduler remains inactive. UI uses current restrained-orange ADR 0016 semantic theme tokens, narrow-pane/focus accessibility and alternate-theme isolation. See `docs/planning/p10/phase-10-plan.md`.

### Phase 10 Chat extension and workbench placement — no second Chat system (ADR 0036)

Extend **only the existing** `ChatPanelWidget` / `ChatPanelController` presentation and Dope `ChatService` / `ChatRepository` / `ChatBackend` / `ChatContextComposer` conversational pipeline with bounded Roadmap/checkpoint and Planning Map context plus a Dope-owned planning-proposal/action adapter. `ProjectPlanningActions` is a separate provider-independent **planning-domain authority**, not a parallel chat domain, new message store, specialized Roadmap Chat widget, forced mode switch or tool-capable Codex agent transport. Retain existing `.dope/chats/` identities, streaming, saved models/folders/colors/settings, ChatOpenOwners and backend leases.

Chat placement remains user-owned and functionally equivalent across left/right/center/bottom Theia areas. Opening/focusing an editor, Roadmap or Planning Map must not automatically create, reposition, reset, replace, select a different Chat or steal focus from it. Inspector defaults left without reserving that area; accommodate a user-placed left Chat through normal workbench layout. The center Chat tab must allow the developer to keep a map/editor visible with ordinary supported splits; qualify the real shell behavior. The model's context/action permission depends on the attached project, current typed artifact references and feature authorization, **not** where its panel is docked.

Provide visible, optional follow-current-selection and explicit pin-artifact context semantics; keep a pin stable across tab changes, validate project/revision identity again on each turn/action, and reject stale in-flight proposals without silently retargeting. Keep selected-object context packing in the current Chat context/grounding pipeline rather than canvas widget code. Phase 10 direct GUI/local-model tests must cover one saved Chat from all four placements, restore/move, simultaneous editor visibility, single ownership, and correct no-hosted-fallback/approval behavior. Phase 11's broader Human-Centered UI audit does not defer these Phase 10 gates.

### Linked Roadmap document adapter and initialization (ADR 0036 amendment; design only)

A new empty-state entry exposes file import, ordinary saved-Chat planning and zero-model manual creation. Deterministic Markdown parsing/discovery creates a noncanonical preview with source fingerprints, stable section-to-checkpoint mapping, unsupported/ambiguous sections and provenance-backed status. Only user acceptance establishes an active linked Roadmap. Greenfield acceptance creates a new Markdown file at an approved unused in-root path; no import step or Chat response can silently overwrite project files.

A project-scoped document adapter, behind `ProjectPlanningActions`, coordinates mapped Markdown title/objective/order/prose edits with the versioned `.dope/` Roadmap. The document owns supported prose and the structured state owns IDs, dependencies and links: do not create two independently writable field owners. The link persists canonical source path, section mapping, source fingerprint and synchronized Roadmap revision. All edits validate project-root/opaque handle, symlink and escape guards, expected source fingerprint and owner revision; no direct Chat filesystem/shell/Git grant. Proposals are previewed/approved through the existing normal Chat pipeline and Dope-owned action executor.

Bounded file monitoring plus recheck at edit/focus/refresh/restart deterministically reconciles source changes. Diff against the last accepted basis; perform minimal source-aware writes preserving unrelated Markdown, user prose and line endings only for nonconflicting approved changes. On concurrent edits, unsafe or unsupported mappings, moved/missing source, partial failure or crash, surface a diff/relink/pending-sync state and fail closed. Each owner may write atomically, but cross-store writes cannot be claimed as one transaction. Do not use AI for ordinary syncing; optional local section interpretation is user-invoked, small-context and explicitly approved. Existing status/closeout evidence remains the authority for Green, even if source checklists differ.

This Phase 10 correction must also repair existing Chat's disabled `roadmap-checkpoint` context and historical Phase 6/7 display, and qualify real local-model planning with 4,096 total tokens, safe document round-trip/recovery, model/authority/egress, saved Chat in all four docks, browser and direct Electron UI. P16 source `27ab84e` remains NOT GREEN; Phase 11 and Phase 12 stay inactive.

### Phase 10 runner-aware source projection and interactive map (ADR 0036 amendment; design only)

Reuse the existing Dope phase runner grammar (`scripts/codex-phase-core.mjs` `parsePrompt`/`buildPlan`) and the already-present Work Prompt Stack discovery conventions in a **read-only project-scoped task discovery adapter**; where shared extraction is necessary, move pure grammar into one backend/domain-safe module used by both rather than importing Node runner scripts into Theia browser code or duplicating a looser parser. Recognize phase families `p<number>`, `p<number><slice>`, `p1-<phase>`, `p2-<phase>`, correction `c<phase>-<slug>` and prompts `P<number>-<slug>.txt`, with strict TASK matching, contiguous numbering, version compatibility and closeout classification. Distinguish validated runner stacks from malformed, historical, one-off and superseded sources. Preserve stable project/stack/prompt IDs, path containment/fingerprints and refresh invalidation. Attach correction to a phase by folder grammar; attach to an exact failed prompt only through explicit source evidence, not heuristic status guessing. Project no derived Green/Work/AgentTask/Markdown write.

Replace the Roadmap widget's scrollable HTML `<ol>` with a center `@xyflow/react` canvas, drawing from the existing `projectRoadmap` and inspector/selection boundary without changing `RoadmapStore` or `ProjectPlanningActions`. Reuse the Physical/Planning Map navigation grammar: background drag/one-finger touch to pan, wheel/trackpad/pinch zoom around pointer, compact Zoom/Fit/Focus controls, accessible keyboard traversal. Node dragging is disabled for ordinary navigation and requires an explicit **Arrange** presentation-only mode for custom coordinates; no gesture silently edits dependencies or phase order. Keep per-project viewport/layout/expansion separate from semantic Roadmap revisions and linked Markdown file syncing; preserve selection and viewport across refresh, resize, restart and split without repeated forced fit.

Implement bounded **world / phase / checkpoint** semantic detail over one stable graph, reusing map viewport/fit primitives and project identity where appropriate. World hides individual prompt geometry behind phase/milestone nodes and major correction routes; phase reveals continuation slices/stack groups; checkpoint reveals individual prompt IDs, complete titles, qualified text status, relations and source navigation. Respect explicit expand/focus and user placements; stable deterministic side-branch lanes, detached pools and no synthetic visual rejoin/Green. Bound rendering cost in large source trees. Use Dope theme tokens (restrained dark orange, neutral controls, dark/light isolation) and non-color, readable, touch/keyboard-accessible status and focus.

Route single-click to Roadmap selection and existing left inspector. Double-click an individual prompt must call ordinary Theia editor navigation for the verified `.txt` source; keyboard Enter and inspector Open Prompt provide equivalent entry. Missing/moved/outside-root/symlink paths fail safely with relink feedback. These UI actions may not invoke any runner, Work execution, agent grant or file mutation. Leave the existing saved ChatPanel movable across left/right/center/bottom; map/viewport/inspector must not seize its dock or focus.

Qualify exact grammar parity, correction/slice layout, malformed/one-off/superseded/source-change cases, safe navigation with no execution, geometric/semantic zoom, pan/touch/pinch/focus/fit, Arrange-only drag, viewport persistence, performance and true status evidence with real browser/Electron and center Chat split. This is part of the separately authorized Phase 10 correction and does **not** activate Phase 12 or rewrite P16 historical NOT GREEN evidence.

### Phase 10 final Roadmap qualification seam (ADR 0036; 2026-10-13)

**Correction owner:** `c10-roadmap-qualify` (nine prompts authored, not owner-activated or implemented); keep unchanged `0.10.16` and preserve both earlier Not Green closeouts.

**Design-only correction after P19 NOT GREEN.** Retain the `RoadmapStore`, linked-document writer/recovery, `ProjectPlanningActions`, `ChatContextComposer`/`ChatBackend`, saved ChatPanel and React Flow canvas. Define a small provider-independent **planning-intent decoder** before the existing action service: enumerate allowed operations and editable mapped fields from current root/project/checkpoint/version and linked-source capabilities, supply a compact single-operation output schema to local inference, reject unsupported values and strict-parse nested structure before bounded retries. The Dope authority layer—not the model—fills exact IDs, owner revision, linked source hash and `document-edit` type; human approval is still required. A model's arbitrary prose, wrong intent or malformed JSON cannot be silently normalized into an authorized mutation, and provider capability never broadens permissions.

**Source capabilities must precede proposals.** `planRoadmapDocumentPatch` requires explicit supported mapped fields (e.g. a unique `Objective:`, `Order:` or `Prose:` line) in the accepted Markdown source. Dope's narrative historic roadmap chapters are *not* automatically editable through those fields. Advertise support only after deterministic source-aware check and show a review/unsupported result otherwise. Optional structural conversion is previewed and approved separately under hash/revision/path safeguards, without general rewrite or inferred status promotion. The linked document retains its single-writer role for mapped text; `.dope` holds typed IDs/edges/basis/sync state. Changes between capability discovery and approval fail closed.

**Recovery remains owner-backed.** A moved-file relink must verify project root, symlink/path containment, section identity and accepted source hash/revision with a user-reviewed preview. External overlaps and crash partial writes must use the already implemented pending-sync/reconciliation protocol, preserving both representations and original bytes. No automatic model sync, no new parallel document truth. The existing Chat lease needs only a reproducible lifecycle repair. The React Flow map/normal Theia file-opening path is presentation; pointer/zoom/Arrange changes are noncanonical.

**Instrument before T3.** Establish a direct native Electron window input/capture path and whole relevant browser/renderer/backend/Electron process-tree/network observation before the corrective run. If unavailable, state the evidence gap and do not substitute successful builds or browser-only screenshots. Actual local 4,096-token inference must yield a valid approved action and durable linked document/graph update followed by refreshed next model step. Tests should include negative action/owner/revision/source/Planning Map basis paths and entire user-controlled Chat placement/gesture matrix. This amendment authorizes only a bounded follow-on correction design, not Phase 10 owner-close or Phase 11/12 activation.

## Forward Planning Bridge orchestration — ADR 0038 (accepted design, docs only)

**2026-10-17 Phase 11 sequencing amendment:** This unchanged orchestration design is the separate `c11-planning-bridge` workstream of **Phase 11 — Human-Centered Development Workflow**, following qualified `c11-brainstorm` output and preceding final integrated D1–D8 qualification. The original usability/Hunt gates remain additionally mandatory. There is no new task/Chat/architecture owner, implicit Run, version shift or Phase 12 activation. See [Phase 11 plan](planning/p11/phase-11-plan.md) and ADR 0037/0038.


An approved Roadmap checkpoint transitions through a **Planning Bridge** without moving ownership: **Prepare Work** -> source-backed Physical/Canonical Map impact -> existing PlanningMap target/PlannedTransformations -> bounded WorkItem decomposition -> shared grammar Prompt Stack draft -> human-approved stack -> separate deliberate existing Work/runner execution -> exact-source validation/reconciliation and owner closeout. Architectural target and physical evidence stay separate. No duplicate Plan/Task/Chat/runner/Session domain, independent Markdown writer or cross-owner distributed atomicity.

The Bridge projects **Captured -> Brainstorming -> Roadmapped -> Architecting -> Prepared -> Implementing -> Validating -> Qualified -> Closed**, grouped into five stages (Idea & Brainstorm; Approved Roadmap; Planning Bridge; Implementation; Qualification & Reconciliation). Conditions Blocked/Stale/Needs Decision/Failed/Not Green remain orthogonal. The projection reads authoritative Roadmap, PlanningMap, Work/AgentRun, validation and closeout facts; it cannot substitute a new status owner, imply Green or treat an AgentRun finish as qualification.

Each action binds stable project-scoped checkpoint/map/transformation/WorkItem/stack/run identities and relevant owner revisions, selected source/fingerprint and Git/architecture/physical basis. A Bridge coordinator may store minimal project-local approval/provenance links with one writer, but it does not duplicate architectural intent, doc prose, current source state or agent results. Foreign/stale/conflicted changes require re-resolution and explicit human approval. **Three planning approvals** (Roadmap scope, Planning target, execution stack) do not grant **Run**, ExecutionGrant, Adopt Target, CandidateDelta promotion or owner closeout. Reuse ADR 0028–0032 authority and `docs/workflow.md` prompt/T1–T3 gates.

The Roadmap remains the center spatial overview with in-canvas selection inspector and honest correction branches. Enter the **existing** center Planning Map for current/target/diff, then preview WorkItems and prompt stack through existing work views; keep the same ChatPanel freely dockable. The UI shows the next actually supported action and honest stale/error recovery. Manual use requires no AI, while local-model interpretation receives bounded source-backed evidence packets and produces only fully validated proposals through existing project owner APIs; no shell/hosted-fallback privilege in ordinary Chat. Small issues use a fast lane with explicit architecture N/A when appropriate rather than fake transformations.

After implementation, reanalyze affected physical branches, reconcile transformation outcomes (as planned/differently/not implemented/unexpected) and, where required, branch a source-linked correction rather than silently turning the roadmap Green. Preserve source-scoped qualification/closeout truth. Implement separately as PB1–PB8 under [the owner-approved plan](planning/planning-bridge/plan.md). Current Phase 11 and historical Phase 10 claims are unchanged; Phase 12 remains inactive. See [ADR 0038](decisions/0038-planning-bridge-and-idea-to-implementation-workflow.md).

## Model and provider boundary

Dope must not depend architecturally on one model, model family, provider, API, hosted service, local runtime, or provider-native chat/session ontology.

First-class compatibility requirements include:
- OpenAI / ChatGPT / Codex capabilities and workflows
- local models and local inference runtimes
- future providers through replaceable adapters

The durable boundary is Dope's Model Runtime and capability contract.

Provider adapters translate provider-specific requests, streaming, tool formats, response identifiers, reasoning controls, context handles, token-usage metadata and errors into Dope-owned contracts.

For sMap synthesis specifically, providers are explicit user-selected execution adapters beneath a Dope-owned synthesis-strategy boundary. Provider selection must never alter canonical Software Map semantics, and failure must never silently route repository evidence to another provider.

Do not spread provider-name conditionals through product/domain code.

### sMap synthesis strategy / Model Runtime seam

ADR 0022 separates Software Map authority, sMap synthesis strategy and general model execution.

The Software Map domain owns deterministic evidence/provenance, architecture semantics, final ArchitectureProposal validation, review and developer acceptance. The sMap synthesis layer owns architecture-analysis instructions, hierarchy choreography, evidence/view selection and model-class-specific context/decomposition strategy. Model Runtime owns discovery/selection, capabilities, structured generation, readiness/probe, optional warm-up, cancellation and normalized provider usage/failures. Concrete LM Studio/Gemini/OpenAI transports remain adapters beneath that runtime.

Local and hosted synthesis must converge on the same evidence authority, architecture ontology, final proposal contract, validation and developer acceptance semantics, but they do not need identical prompts, stage counts, context packing or call topology. Model-specific synthesis strategy may differ only behind the synthesis boundary and must never weaken provenance or create provider-specific canonical state.

The pre-Phase-7 correction `c6-branch-seam` may establish the minimal reusable Model Runtime/session seam required by existing sMap synthesis at unchanged `0.6.7`. It does not authorize Agent Mind, general chat/Ask/Explain behavior, tool calling, mutation authority or delegation before Phase 7. Supporting Local synthesis must remain lazy/provider-scoped so a hosted path never requires LM Studio setup and a Local path never requires cloud configuration.

## Capability-based model runtime

Provider independence must not become lowest-common-denominator abstraction.

The Model Runtime should expose durable common operations plus explicit capability discovery.

Capabilities may include:
- streaming
- tool calling
- parallel tool calls
- structured output
- vision
- long-context support
- reasoning controls
- native code execution
- provider-managed state
- cancellation

Dope chooses behavior based on capabilities.

A provider may expose richer features without forcing every provider to emulate them.

Canonical product state must remain valid when the active provider changes.

## AI Center and role-routing boundary

ADR 0026 extends the Phase 7 Model Runtime with one user-global AI control plane while preserving provider independence and feature authority.

### External MCP Servers — ADR 0058 (approved design; not implemented)

[ADR 0058](decisions/0058-optional-external-mcp-integration.md) and the [external MCP contract](planning/p13/external-mcp-compat-contract.md) add **MCP Servers as a section within the existing AI Center**, not a standalone workspace or specialized Godot editor. Installed/registered MCP servers belong to one revisioned, machine-local, application-global tool-server registry: install and configure once, discover from every project, and manage credentials through secure application secret handling. This registry is a separate tool-connection concern from the existing AI model/provider connection registry, not a new model authority.

Each project has an independent machine-local enabled/disabled preference for each globally installed MCP server, keyed to stable validated project identity. New project/server combinations default off. Toggle state survives restart and does not enter repository-owned `.dope/` canonical knowledge. Enabling grants only potential availability, not tool authority. Disabling/uninstalling revokes affected sessions/calls without altering unrelated projects or installing duplicates.

Bundle Pi remains the sole eligible local agent worker behind existing Chat/Planning/Work tool owners. MCP tool inventory is validated against Dope-owned per-project, per-operation permission and tool identity limits. The existing fixed built-in Pi tool attestation must not be bypassed by dynamic manifests, arbitrary Pi extensions, model/tool text, or server descriptions. All invocations use Dope-brokered authority, output limits, provenance, cancellation and fail-closed handling. External socket/process transport must be independently contained without weakening existing sandbox network denials; **direct live Godot scene/resource writes are deferred** until a separately approved Dope-authoritative direct-effect contract exists.

Godot's external MCP bridge is the first qualification fixture, not a product dependency. GDScript, shaders, text scenes and resources use existing Theia editor/language extension mechanisms where possible. Godot keeps its own visual editor and files; Dope stays fully functional with no Godot/MCP server installed or connected. This is forward documentation only, not implementation, Work, server installation, or qualification.

### Logical application-global registry

The Model Connections/AI policy registry is **machine-local and application-global for one OS user/Dope installation**. It is one logical authority, not a requirement that every Dope window literally share one backend process. The implementation must preserve one revisioned state across the actual Electron/Theia process topology, including cross-process mutation exclusion where more than one backend can write and live update propagation to other open windows.

Project-local `.dope/` never owns connection/model/role configuration.

AI Center is the singleton center-workspace presentation over this registry, not a second provider store. The bottom-left AI launcher reveals/focuses it; account/profile management belongs under Settings.

### Connection/model ownership

`AIConnection` has immutable Dope-owned identity independent from provider type, endpoint, alias, credentials, model inventory and readiness. Multiple connections of one provider/runtime type are valid.

`AIModel` identity is connection-scoped: immutable connection ID + provider/runtime model key. Display names, availability and capability metadata may change without changing identity.

Provider adapters customize setup/discovery/transport; they do not own global identity, persistence, lifecycle or AI Center navigation.

OpenAI and OpenAI-compatible are distinct runtime types.

Connection/model inventory uses bounded lifecycle refresh rather than continuous polling. Known-but-unavailable models may remain addressable for provenance/policy repair while ordinary consumers receive only usable/enabled targets.

### Secret boundary

Credential sources may be Environment, Session-only or OS secure storage. Persistent secret entry is unavailable when secure storage is unavailable; there is no plaintext fallback.

Secrets never enter `.dope/`, Chat persistence, routing provenance, ordinary preferences, logs, telemetry, caches or raw user-visible errors.

### Health and testing

Connection health and model usability are separate projections. Connection status normalizes Unknown, Checking, Ready, Degraded, Needs Authentication, Unavailable, Invalid Configuration and Disabled. Model status normalizes Unknown, Ready, Unavailable and Disabled.

Local load/warm residency is separate from usability.

**Test Connection** sends one tiny synthetic zero-project-data conversational request to prove the minimum general execution path. It does not prove Software Map structured-output readiness, feature warm-up, large-context behavior, tools or durable warm residency.

### Role-ready eligibility layer

Phase 7B exposes normalized role-eligibility metadata:
- enabled/usable/readiness;
- explicit local/hosted classification;
- capabilities;
- known limits and metadata source/quality.

It also exposes a provider-neutral eligibility query over hard constraints. This layer reports eligible models but does not choose/rank them.

### Deterministic role-policy layer

Phase 7C adds five fixed roles: Interactive, Deep Reasoning, Background, Software Map and Coding Agent.

Role policies are application execution policy, not canonical project truth. They reference immutable connection/model IDs and contain one preferred target plus ordered fallbacks. An entry may be an exact target or a bounded constraint target.

Routing is deterministic; no hidden cost/latency/benchmark scoring changes target selection.

Hard constraints and soft preferences are distinct. Locality uses one normalized typed value such as any / local-only / hosted-only rather than contradictory booleans. Unknown capability metadata never satisfies a hard requirement.

Feature/request constraints may only narrow/intersect global role policy. **Role policy may restrict egress but cannot grant project-data egress authority.** Hosted project-data transfer must already be authorized by the initiating feature/user flow.

Resolution precedence is:

```text
explicit per-turn / explicit feature exact model
    -> persistent Chat model policy
    -> feature-requested role + stronger constraints
    -> global role policy
```

Existing Phase 7A Chats preserve exact defaults. New Phase 7C Chats default to **Follow Interactive role**. A broken/unconfigured Interactive role does not prevent explicit exact-model selection for a turn.

Automatic role fallback is bounded to role-routed requests, before meaningful output, under already-authorized constraints. Explicit model selection, cancellation, auth/config errors, new egress authority, meaningful partial output and feature-semantic failures do not trigger generic fallback.

### Removed-target descriptors and provenance

Historical executions persist enough non-secret provider/model descriptors to remain understandable after connection/model removal.

Live role policies may retain unresolved removed target IDs. To render/repair them without recreating active configuration, keep a bounded last-known non-secret descriptor/tombstone: stable IDs, provider/runtime type, connection alias and provider model key/model label where useful. It contains no credentials or executable connection configuration.

Every routed execution records compact routing provenance: role/resolution source, relevant hard constraints, policy revision, preferred target, actual target and bounded fallback attempts. The UI may expose **Why this model?** without exposing secrets or chain-of-thought.

### Feature authority remains separate

Software Map consumes centralized connections and the Software Map role as default-target policy, but Analyze Project/Search Deeper still own exact run-level target consent/disclosure, probe/readiness, warm-up and synthesis strategy under ADR 0022.

Phase 11 (formerly Phase 10) requests Background with hard local-only/no-hosted-fallback constraints under ADR 0023.

Coding Agent may be configured before Product Phase 8 but has no mutation-capable consumer in Phase 7.



### Codex agent-runtime connection

ADR 0026 as amended for Phase 8 allows AI Center to own a first-class Codex connection distinct from generic OpenAI API.

```text
AI Center / global registry
    -> Codex connection + secure ChatGPT-plan auth
        -> CodexAgentAdapter
            -> codex app-server (local child process)
                -> hosted OpenAI inference

Agent Runtime
    -> AgentTask / AgentRun / AgentTaskSequence
    -> Coding Agent role resolution
    -> Authority / ExecutionGrant
    -> CodexAgentAdapter or future local AgentExecutionAdapter
```

The Codex connection is **hosted** for egress/locality constraints even though App Server and repository tools run locally.

Authentication/session lifecycle is adapter state. Access/refresh/ID tokens remain protected secrets outside AI registry/project state. Non-secret account/issued-client/host identity and health may be projected through AI Center. Token refresh is serialized for one account/session across processes.

Codex models expose an agent-execution capability for Coding Agent role eligibility. They are not automatically generic Chat/Software Map models.

The adapter lazily manages App Server process lifecycle, translates provider events into provider-neutral AgentRun activity, and may retain provider-native thread IDs solely as recovery metadata. Provider-native thread identity never replaces AgentTask/AgentRun identity.

A ChatGPT-plan Codex connection never silently falls back to an API-key OpenAI connection or another billing path. Role fallback requires an independently configured eligible target and all normal feature authority.

## Living Software Knowledge Model and background alignment boundary

Product Phase 11 (formerly Phase 10) adds a knowledge-alignment layer over existing Software Map identities after Scoped Delegation and Developer Continuity, using real task/run and source-change provenance while remaining observation-first.

The durable conceptual layering is:

```text
source / runtime / docs / ADRs / contracts / schemas
                     |
             evidence + provenance
                     |
               Software Map
                     |
       Living Software Knowledge Model
                     |
          alignment / impact engine
                     |
       background analysis scheduler
                     |
                Model Runtime
                     |
          local / hosted adapters
```

The Living Software Knowledge Model is not a second canonical architecture database. Canonical architecture remains developer-owned, Physical Map facts remain deterministically evidenced or recorded observations, and documentation/contracts remain separately attributable representations. The alignment layer links those representations through stable Software Map identity and preserves disagreement rather than forcing synchronization.

Background alignment is event-driven and impact-scoped. Repository/workspace changes first update deterministic fingerprints and evidence dependencies. Only assertions whose supporting basis changed are invalidated. Unaffected assertions must not be sent back through a model merely because unrelated files changed.

Deterministic-first is a hard rule:
- use source analysis, fingerprints, schema/API checks, ownership, identity and contract validation wherever the result can be established mechanically;
- invoke semantic inference only when interpretation is actually required;
- never ask a model to replace a cheaper deterministic check.

Local-first is a hard rule for continuous semantic maintenance:
- normal background semantic checks use a configured local runtime through the provider-independent Model Runtime;
- requests are compact, structured micro-inference over the smallest sufficient evidence package;
- local uncertainty produces a finding/needs-review state rather than silent provider escalation;
- hosted/frontier inference requires explicit developer-controlled escalation and must never be triggered merely because a background local check is uncertain;
- no background path silently incurs hosted-provider cost or sends project evidence off-device.

The background scheduler owns debounce, deduplication, impact batching, queue priority, cancellation and resource arbitration. It is execution/application state, not canonical knowledge. Foreground editor interaction, explicit AI work, builds/tests and other developer-directed work have priority over background inference. Resource pressure, battery-sensitive operation or provider/model contention may pause or reduce background work without changing knowledge truth.

Alignment results are derived findings. They may identify source/map drift, source/documentation drift, source/contract disagreement, contract/map disagreement, orphaned evidence or unrepresented implementation. Model output may classify or explain a finding but cannot silently mutate source, documentation, contracts, canonical architecture or Physical Map truth.

General-purpose ambient intelligence remains deferred. Phase 12 authorizes bounded ambient/background behavior only for maintaining the Living Software Knowledge Model.

## Theia AI boundary

Theia AI may be reused selectively through an adapter for qualified infrastructure such as model registry/provider plumbing, OpenAI-compatible provider support, local-provider integrations, model tools, context variables, MCP, prompt services, confirmation infrastructure, structured output, or session plumbing.

Do not make Theia AI's agent/chat/session ontology Dope's product ontology.

Theia AI is optional infrastructure.

General Theia AI reuse is qualified when AI Presence is implemented, not during Foundation Spike 0. ADR 0010 permits the narrower pre-Phase-7 architecture-synthesis capability required for initial sMap generation; that capability must still use Dope-owned contracts and replaceable provider adapters.

## Local-first sMap synthesis bootstrap

ADR 0011 chooses a local LM Studio server with Qwen3-Coder-30B-A3B-Instruct as the first reference implementation for the narrow architecture-synthesis capability.

That is an adapter/bootstrap choice, not a Software Map dependency. The domain continues to depend only on provider-independent synthesis contracts.

The reference setup path should remain inside the Analyze Project workflow: detect or configure a local LM Studio-compatible endpoint, discover/select an available model where supported, run a synthetic structured-output capability probe, then continue into analysis.

Immediately before the first real synthesis request, the provider/runtime layer must ensure the selected model is warm using a tiny synthetic request that contains no repository evidence. Warm-up absorbs model loading/cold inference before the ArchitectureEvidencePacket is submitted. A successful earlier probe may incidentally warm the model but does not guarantee indefinite residency.

Warm state belongs to the provider/runtime/application layer and may be tracked per connection/model. Runtime restart/reconnection, model change or known unload invalidates that state. Warm-up failure blocks real synthesis.

AI connection details such as endpoint, model selection, optional authentication, quantization and local runtime settings are user/application state by default, not canonical project state.

## Target repository structure

Create boundaries when real code exists; do not create empty package ceremony.

Likely shape:

/
  apps/
    desktop/

  packages/
    project-intelligence/
    software-map/
    code-analysis/
    code-analysis-typescript/
    architecture-rules/
    persistence/

    agent-state/
    agent-core/
    agent-runtime/
    model-runtime/
    tool-runtime/
    authority/

    theia-shell/
    theia-project-mind/
    theia-software-map/
    theia-agent-mind/
    theia-runtime/

  docs/
  scripts/
  test/

Early phases should create only the packages they need.

## Pre-stability architecture rule

Dope is still pre-stability. Internal implementations from earlier product phases do not receive automatic compatibility guarantees.

Prefer clean replacement when preserving an older internal schema, API, persistence format or UI would require adapters, dual state, synchronization or migration machinery that does not serve a concrete user/external commitment.

Historical qualification remains evidence of what worked at that version; it does not require the implementation to survive. Correction `c3-remove-planning-instruments` is the completed pre-Phase-4 application of this rule: it removed the Phase 3 Planning subsystem before the software-map implementation begins.

### Software Map

Owns the language-independent architecture representation: canonical architecture, detected architecture, Physical Map realization, System, Subsystem, Component, CodeEntity, typed relationships, provenance/evidence and graph queries.

The primary architecture hierarchy is System -> Subsystem -> Component -> Code. Subsystems are explicit modular architecture objects rather than aliases for directories.

Canonical architecture is developer-owned project state. It may be created before implementation and owns stable architectural identity, purpose, intended boundaries, contracts and constraints. The developer is the final source of truth for architecture and must be able to correct detected structure.

Architecture evidence and proposals are rebuildable derived state. Deterministic analysis produces source-backed architecture evidence and signals; it does not itself establish the initial System / Subsystem / Component proposal for an uninitialized brownfield project. Bounded architecture synthesis interprets that evidence into proposed boundaries. Neither deterministic evidence nor synthesized proposals silently mutate canonical architecture. When canonical structure and implementation disagree, the Software Map preserves the canonical decision and surfaces the disagreement as drift/detected-only/unassigned implementation rather than hiding either side.

The Physical Map is the evidence-backed current implementation mapped against that canonical architecture. Visualization/layout is presentation state.

Physical source relationships must come from deterministic analyzers or be labeled with a different evidence class. Runtime relationships come from recorded observations. Architecture discovery and inferred semantics remain explicitly derived. AI may explain, classify and propose architecture but cannot silently establish physical or canonical truth.

Every proposed architecture node and every physical relationship that affects architectural interpretation must be traceable to deterministic or recorded evidence.

### Architecture Discovery

Owns architecture-scale interpretation above language/framework source facts.

Deterministic analyzers produce the ArchitectureEvidencePacket from repository, build/configuration, semantic, framework and later runtime inputs. Evidence may include:
- application/deployable/runtime entrypoints, process boundaries, workspace topology and framework bootstraps;
- dependency cohesion/direction, package/workspace boundaries, public contracts/exports, framework registration and runtime boundaries;
- finer cohesive implementation groups and explicit framework/service structure.

No single signal, especially folder layout, client/server separation, framework layer, runtime process or package topology, automatically defines architecture. Architecture boundaries should express enduring software responsibilities. Evidence remains inspectable without AI.

The synthesis layer consumes deterministic bounded views of that packet and ultimately produces a strict Dope-owned ArchitectureProposal. AI interprets evidence; it does not create evidence.

ADR 0010 amends the initial discovery path for uninitialized brownfield projects. ADR 0012 further requires hierarchy-first orchestration because architecture-scale quality—especially System discovery—cannot be treated as a side effect of one large synthesis call.

The forward flow first builds a compact repository-global skeleton plus deterministic responsibility signals, performs repository-global System Discovery, explicitly challenges candidate Systems for merge/split/rejection, then establishes Subsystems inside each System, challenges those Subsystem boundaries, and only then descends into Components before cross-hierarchy reconciliation and targeted uncertainty verification. The complete ArchitectureEvidencePacket remains the deterministic evidence authority; responsibility signals and model-facing slices are rebuildable planning metadata that preserve parent evidence IDs/provenance and remain bounded by provider/model capability.

The LLM output is a proposal/candidate class, never physical fact or canonical architecture. Intermediate provider stages use strict compact Dope-owned JSON rather than free-form prose: temporary candidate identity, kind/name/parent, short bounded responsibility, evidence/ownership refs, confidence, typed ambiguity or unresolved codes, typed candidate relationships and unresolved items. Provider-generated rationale essays, sibling-distinction prose, free-form uncertainty and reconciliation messages do not belong in the cross-stage protocol. Local and Gemini consume and produce the same schemas.

Final review remains human-readable without making prose part of the provider data bus. Assembly/presentation may derive concise explanations from typed findings and deterministic evidence; a separate narrative model call is not required. Every final proposal node still uses a temporary `proposalKey`, numeric 0..1 `confidence` and machine-verifiable `evidenceRefs` into the complete parent packet. Human-readable explanation cannot substitute for evidenceRefs, and proposal keys cannot silently become canonical IDs. The developer may correct the proposal and explicitly accepts the canonical architecture.

Architecture proposals are edited in the center-workspace **Edit Architecture** surface rather than a stacked form. During initial synthesis it presents an indented System -> Subsystem -> Component structure with focused node details/evidence and developer correction controls before explicit acceptance. After initialization the same product surface edits a draft derived from accepted canonical architecture and requires explicit Save Architecture. The left sMap sidebar owns setup/progress/status/navigation and the initialized Open / Refresh / Edit Architecture entry actions. Edit Architecture is distinct from the visual Physical Map/Planning Map canvas.

Manual/greenfield architecture remains available with no model configured. A developer may define canonical architecture before code exists, after which deterministic analysis realizes or reports drift against it.

Architecture synthesis orchestration emits provider-independent progress events for user-visible stages such as evidence collection, architecture skeleton preparation, System Discovery, System Challenge, per-System Subsystem Discovery, reconciliation and targeted verification. The UI shows current stage/call purpose, applicable subject, selected provider/model, known unit counts, elapsed time and failures/retries; it does not expose hidden chain-of-thought or fabricate precise completion percentages when remaining work is unknown.

An initialization analysis is a durable, project-local run pinned to its complete repository evidence packet. Validated stage outputs are checkpointed before dependent work starts, with run/stage/branch identity, effective input and upstream fingerprints, contract version, provider/model and attempt provenance. A failed model or validation stage leaves the run resumable, retaining successful ancestors and independent siblings; downstream work stays pending. **Retry failed stage** resumes that run at its smallest failed unit and continues its dependents. **Restart analysis** explicitly starts a fresh run and collects new evidence. Checkpoint reuse is determined by stage inputs and dependencies, not by the current selected model; a different explicitly selected compatible model may produce the replacement stage. Search Deeper uses the same branch-local dependency principle while remaining an explicit review refinement. Malformed outputs are never successful checkpoints. Reopening the project must preserve a failed run and its pinned evidence, and qualification must prove earlier provider calls were skipped, including after process restart.

The same orchestration records comparable per-stage telemetry independent of provider: wall-clock duration, request/output bytes, cache reuse and input/output/total token usage when available, with an explicit measurement source such as provider-reported, tokenizer, estimated or unavailable. Provider adapters may report usage but do not own timing semantics. Estimated Local usage must not be presented as exact merely to match Gemini telemetry.

The current local Qwen qualification setup uses a 65,536-token loaded context as headroom. Context capacity is a provider capability, not a Software Map constant or request-size target. Gemini 3.8 Flash is introduced as an explicit cloud comparison/provider path through the Gemini Developer API using AI Studio API keys, without replacing Local or changing Software Map contracts. Before Local-specific chunking/compression heuristics are added, both providers are compared against the same compact shared hierarchy pipeline so remaining bottlenecks can be attributed rather than guessed. The initial Dope-on-Dope analysis has an eight-minute end-to-end qualification objective. Eight minutes is not a runtime timeout: slower runs continue to completion for quality/timing evidence but are Not Green on performance.

### Code Analysis

Owns repository/workspace discovery, analyzer orchestration, incremental indexing and language/framework adapters.

The normalized software graph is language-independent. Semantic analyzers are language-specific.

The existing TypeScript/JavaScript adapter remains the lower-level semantic evidence engine and should prefer TypeScript compiler/project/type-checker semantics where they provide authoritative symbol resolution. Architecture discovery sits above those facts; it does not replace them.

Parser/framework extractors may be added behind adapters as required. Framework extractors may produce deterministic concepts such as routes, jobs, schemas, DI/service registration or frontend/backend boundaries when explicit recognition rules support them.

Phase 4 and its architecture-discovery correction remain independent from `@dope/planning`, `.dope/planning.json`, the Phase 3 Planning RPC/UI and Plan/PlanStep/Task semantics. Do not add compatibility layers between them merely because Phase 3 shipped first.

### Project Intelligence

Owns ProjectArtifact identity/relationships, persistence contracts, provenance, schema versioning, and Project Mind query/navigation semantics.

No Theia or provider dependency.

### Phase 3 Planning — historical implementation removed

At `0.3.6`, the implemented Planning subsystem owns Plan, PlanStep, Task, status transitions, ordering, relationships to Project Mind/files, document and per-Plan revisions, and planning history.

Those contracts describe the qualified Phase 3 implementation only. Correction `c3-remove-planning-instruments` has removed the live domain, contracts, persistence, RPC, presentation, PLAN mode, dedicated tests and repository Planning state. Product Phase 4 starts without that subsystem present.

### Persistence

Backend adapters implement durable state.

Do not let the Foundation Spike backend dictate the domain model.

### Phase 2 implementation boundary

Phase 2 is activated by the explicit owner sequencing waiver in `docs/planning/p2/activation.md`; Phase 1 remains Not Qualified. Reuse `@dope/contracts` for framework-independent artifact and transport DTOs. Introduce one real `@dope/project-intelligence` package for artifact operations, transitions and queries, with a separate Node storage module inside that package. Do not create standalone persistence or per-view packages. The domain modules import neither Theia/provider code nor the Node adapter; the adapter depends inward on domain/contracts. Existing `@dope/theia-extension` hosts typed RPC, root attachment and Project Mind presentation.

Start with one local folder per Project Mind and a readable `.dope/project-mind.json` collection. Stable project identity lives in the document, not in an absolute path or Theia workspace/widget identifier. Explicitly reject unsupported multi-root/remote contexts. Only canonical project knowledge goes into this store; drafts, selection, layout, theme and search results are presentation state.

Validate project attachment and subsequent handles on the backend; reject requests for a different attached project. Normalize local roots and enforce storage containment, including symlinks. This is local project isolation, not an OS sandbox or future tool-authority system.

Use one exclusive filesystem mutation lock per project across backend processes and expected document revisions for stale edits. Hold the lock while reading, validating, changing and replacing the snapshot; reject contention/conflicts visibly. Preserve unsaved drafts. Do not automatically steal a lock after a timeout. Document recovery of an abandoned lock after all writers are stopped. External file edits require stopped writers.

Migrate the spike Note explicitly, preserve its ID/content/provenance and original file, and do not invent historical timestamps. Failed migration/corrupt/unsupported data must remain untouched. Exact storage/migration/UI rules live in the Phase 2 plan; no database, service, collaboration or synchronization layer is needed for this scope.

### Phase 3 implementation boundary

Phase 3 is activated by the owner disposition in `docs/planning/p3/activation.md` from coherent package baseline `0.3.0`. Phase 2's P6 audit remains Not Qualified; its accepted gaps remain historical evidence and are not silently repaired or relabeled by Phase 3.

Add one real `@dope/planning` package. `@dope/contracts` owns framework-independent Planning DTOs and typed service/event contracts. `@dope/planning` owns pure Plan/PlanStep/Task validation, transitions, ordering, queries, revision/history semantics and a separate Node `planning.json` storage adapter. Pure Planning modules import neither Theia/provider code nor Node filesystem code. Existing `@dope/theia-extension` owns RPC attachment and Planning presentation.

Persist Planning separately at readable `.dope/planning.json` with its own schema version, document revision and exclusive `planning.lock`. Reuse the Phase 2 atomic-replace, stale-revision, path-containment and stopped-writer recovery discipline without creating a generic persistence framework. Do not merge Planning into `.dope/project-mind.json` and do not introduce a database.

Planning uses the existing Project Mind `projectId` as the canonical project identity. The backend resolves/validates that identity through Project Mind before creating Planning state; a missing Project Mind identity is a visible prerequisite, not permission to allocate an unrelated Planning identity. If both stores exist and identities differ, fail closed and require inspection/recovery. This phase intentionally avoids a cross-store transaction: Planning owns references to Project Mind artifact IDs, and creating a Plan from a Decision writes Planning state only after validating the referenced artifact.

Planning mutations use expected document revision plus a project-bound handle. Every successful mutation advances the document revision. Mutations scoped to a Plan also advance that Plan's visible revision and append a concise developer-authored history record. History is not raw UI input, chat history or generalized event sourcing.

The real Planning UI should live in focused presentation/controller files rather than substantially growing `dope-workbench.ts`. Preserve the existing Project Mind draft/race lessons: dirty Planning drafts must survive navigation/workspace/event races, late responses must be generation/project guarded, and save status must reflect backend acknowledgement. BUILD/PLAN mode may foreground Planning or coding surfaces but remains presentation state.

No model/provider SDK, Theia AI ontology, Codex/OpenAI runtime, local-model runtime, Agent Mind, ProposedAction, authority or tool execution belongs in Phase 3. ADR 0006 selects Codex/OpenAI only as the first Phase 7 reference integration.

### Agent State

Introduced with AI Presence.

Owns AgentWorkingState, objective/current-step state, assumptions/questions/risks, ownership projection, pending actions, validation projection, and steering transitions.

No provider or UI dependency.

### Separate Chat and Work panel boundary

Chat and Work are separately launched workbench modules with no Chat | Work toggle. Chat remains Select Chat / Chat over ChatService, ChatRepository and Chat ownership. Work provides Select Work / Work detail over AgentTask/AgentRun/AgentTaskSequence, with Running, History and Prompt Stack discovery. They reuse panel mechanics, not storage, model roles or authority.

Presentation adapters should share a small semantic visual/token and safe-Markdown message rendering seam. AI Center supplies the visual control/selection reference; Select Chat and Select Work use matching compact row grammar while keeping distinct data models. The read-only AgentRun center transcript reuses the centered assistant-message document layout from Chat without user bubbles, rather than copying Chat conversation state or creating another transcript store. Command/event rows are semantic Work evidence and must remain separately recognizable and expandable. Preserve keyboard/focus accessibility, supported alternative themes and project/renderer isolation. ADR 0030 governs this bounded UI correction; it introduces no new provider, RPC, domain or execution-approval authority.

Each module remembers its own selection. Same-project same-Work opening reveals/focuses the current owning Work panel instead of creating a duplicate; distinct Work items can occupy different panels. Close/relocate/restoration changes only presentation ownership, not active runs, snapshots or permission grants. Backend execution concurrency, Git checkpoint and developer approval checks remain independent.

Work panel detail owns execution controls, ordered Prompt Stack progress, validation, candidate changes, authority, checkpoint and current activity. An explicit Open Transcript action opens a read-only AgentRun center editor tab with safe Markdown, scrolling, jump to latest and minimized/collapsible commands. Work titles resolve from the stable Prompt Stack entry snapshot or direct AgentTask objective, never mutable sequence position. Selecting Work in a sidebar does not activate or replace a center editor or visualization.

Left/right toolbar Chat and Work launchers open their corresponding module; legacy Agent Run/Phase Stack commands may delegate via aliases. Prompt Stack lists default to `docs/tasks/` and do not introduce a manual import lifecycle. A New Work composer may initiate a direct task only through Coding Agent, CompletionPolicy and ExecutionGrant, never Chat Interactive model authority or unapproved mid-run steering. Work state is stored under `.dope/agent/`, while Chat remains `.dope/chats/`.

### Phase 11 Work Experience presentation refinement (owner-approved design, 2026-10-18)

The existing separate Chat/Work ownership and ADR 0030 Work/AgentRun transcript boundary above remain authoritative. The [Phase 11 Work Experience contract](planning/p11/work-experience-contract.md) proposes a restrained, human-centered Work detail and read-only transcript presentation **without** another Work/Chat owner, renderer state store, agent runner or approval path. Display stable title and accurate Prompt Stack progress; independently sourced run, validation, checkpoint, candidate review and qualification states; and a single contextual **authorized** primary action with machine diagnostics progressively disclosed. Dirty-tree drift, unavailable validation, failed validation and pending candidate review remain visibly distinct; source/grant/promotion requirements must never be bypassed or cosmetically marked Pass.

AgentRun sanitized user-visible prose should reuse the **existing** Chat safe-Markdown rendering seam for full formatted document text (headings, lists, tables, fenced code, links and readable line spacing). Semantic tool/command events remain distinct, muted, expandable and fully auditable; source-backed raw logs, structured outcomes and durable `transcript.jsonl` still own the facts. Enforce HTML/image/network/secret/hidden-reasoning restrictions before DOM creation and preserve existing scrolled-away/latest, keyboard, narrow-viewport, project isolation and theme contracts. This design is **documentation only**; future implementation/qualification is separately approved, Phase 11 OPEN/NOT QUALIFIED and prior Planning Bridge Not Green evidence unchanged.

### Agent Runtime

Introduced with Scoped Delegation.

Consumes Dope-owned AgentTask / AgentTaskSequence plus project/session context, resolves the Coding Agent role, coordinates execution under Authority, updates AgentRun/working state, emits observable events, and preserves cancellation/recovery semantics.

Phase 8B's first consumer is one direct bounded AgentTask against a clean project. Sequential prompt-stack orchestration is deliberately deferred to 8C. A later PhaseStackAdapter may parse/reuse pure prompt grammar, but the external `codex-phase.mjs` process remains development tooling and is not the product runtime.

Agent Runtime owns orchestration, not provider intelligence. Provider-specific coding harnesses sit behind **AgentExecutionAdapter** contracts. The first reference adapter is Codex App Server; later local-agent adapters must consume the same AgentTask/AgentRun/authority contracts.

AgentExecutionAdapter exposes only provider-visible/sanitized agent messages and normalized command/file/status observations. Agent Runtime converts those observations into Dope-owned durable AgentRun transcript and command history. The UI must not depend on a live provider-native thread to reconstruct prior execution, and provider-internal reasoning is never part of the transcript contract.

Mutation-capable adapters execute against an isolated **ExecutionWorkspace** derived from an accepted starting project basis. Provider writes/processes produce candidate work there; they do not write the developer's authoritative project root. Dope deterministically derives a **CandidateDelta** and promotes only authorized effects through Authority + ToolExecutor.

AgentTask/AgentRun persistence is project-local and presentation-independent:

```text
.dope/agent/
  tasks/<task-id>.json
  runs/<run-id>/run.json
  runs/<run-id>/events.jsonl
  runs/<run-id>/transcript.jsonl
```

`events.jsonl` remains bounded normalized operational evidence. `transcript.jsonl` is the ordered presentation-grade execution transcript used to reconstruct the developer-visible Agent Run across restart. AgentExecutionAdapter observations may supply sanitized provider-visible messages and command lifecycle data, but Agent Runtime owns the provider-independent transcript projection and persistence. Work renders this Dope-owned history in the shared panel shell without rewriting run truth.

Visible agent messages are durable user-facing execution output, not canonical project truth. Hidden reasoning, raw provider payloads, arbitrary environment state and secrets remain forbidden. Structured command entries correlate start/completion into one logical command record with bounded output evidence; they remain distinct from ADR 0029 CandidateValidation.
Phase 8C adds durable sequence orchestration:

```text
.dope/agent/
  sequences/<sequence-id>.json
```

PhaseStackAdapter imports a normalized immutable stack snapshot/fingerprint and never shells out to the external phase runner as product runtime.

Sequence progression is jointly constrained by durable AgentTaskSequence state and authoritative Git/version/worktree truth. Git proves checkpoint commits; sequence state explains imported intent/current gate. If they disagree or the source stack drifts, automatic resume blocks.

The 8C checkpoint path is a Dope-owned authority boundary layered after successful ADR 0028 promotion and required validation. ADR 0029 makes required candidate validation a separate Dope-owned process boundary: provider command activity is evidence, not completion authority. Dope freezes candidate identity, validates an isolated ValidationWorkspace derived from that candidate, re-verifies the frozen candidate, then permits ADR 0028 Authority/ToolExecutor promotion only after required validation passes. The provider never stages or commits. Checkpoint scope is verified before staging and excludes ordinary `.dope/agent/**` runtime state. Restart cannot duplicate an already verified checkpoint.

This is Dope work state and is excluded from generic Physical Map input just like other `.dope/` work state. Provider tokens, hidden reasoning and arbitrary environment dumps are forbidden.

No direct Theia dependency.

### Phase 8D — WorkItem delegation and review integration

Visual Planning continues owning PlanningMap/WorkItem identity, state and revision beneath `.dope/planning-maps.json`. Agent Runtime owns AgentTask, AgentRun, review, steering and consequential action records beneath `.dope/agent/`. A thin typed application orchestration boundary links stable project/map/WorkItem/task/run IDs without copying canonical WorkItems into Agent Runtime or assuming an atomic cross-store transaction. Idempotent link reconciliation and optimistic map/project revision checks prevent orphaned, duplicate, stale or cross-project execution.

For WorkItem-origin **review-required** tasks, add a persisted hold after ADR 0029 frozen-candidate validation and before ADR 0028 authoritative promotion. Show exact classified CandidateDelta, bounded diff/provenance and required validation. Developer accept rechecks the frozen candidate, authoritative Git/path basis, scope/grant and validation before only Dope-owned promotion. Reject applies no authoritative effects and does not silently reset existing independent developer changes. Existing direct Work and Prompt Stack workflows retain their qualified already-granted effects, Dope-owned checkpoints and manual gates.

HUMAN / SHARED ownership is assignment rather than permission. Human-reserved paths and any out-of-delegation effects must be rejected at task derivation and promotion, even when a coarse provider sandbox or standing project grant would permit the write. ProposedAction may make an unsafe request visible, but cannot turn a denied class into an executable grant merely by changing its review state. No provider/repository text controls enforcement.

Steering is a typed persisted request/acknowledgement at a safe runtime boundary. Do not assume Codex or future agents can alter a live turn: if unsupported, display pending/unsupported and require an explicit stop/restart/new-task handoff. Do not silently mutate a frozen candidate, grant, or historical event. Applied candidate provenance and changed-path evidence can create bounded affected Software Map identity and staleness links, with uncertainty explicit. Targeted re-analysis requires developer action; Phase 10 background alignment and canonical architecture rewrites are out of scope.

See ADR 0031 and `docs/planning/p8/phase-8d-plan.md`. No Theia, graph-renderer, provider-native or Codex types belong in these domain contracts.

### Phase 8E — Local agent execution and tool mediation (owner-activated; not qualified)

The existing AI Center supports Local LM Studio connections and context-aware conversational/synthesis providers. That does **not** mean Local Coding Agent execution works: in the `0.8.33` reference source `AgentExecutionRuntime.select()` and `backend-module.ts` register/authorize only a Codex App Server `AgentExecutionAdapter`, and local models lack a proved `agentExecution` capability.

8E adds a narrow local model-transport/agent-loop adapter behind the **existing AgentExecutionAdapter** abstraction. The transport makes bounded requests to a configured Local endpoint; a Dope-owned harness manages tool-call/result turns, usable loaded-context capacity, output reserve, tool/turn count, timeouts and cancellation. Only sanitized provider-neutral observations become AgentRun/transcript evidence. Provider message/tool IDs remain adapter state, never canonical Project Mind, AgentTask, AgentRun, WorkItem or grant identity.

A **Dope-owned Tool Broker** mediates every untrusted model-requested file/process tool. It checks task, project, accepted ExecutionGrant, current candidate root, path/symlink/cwd containment, command/environment restrictions and bounded results. Tools operate inside the isolated **ExecutionWorkspace**, never directly on the authoritative Git checkout; model output cannot grant itself shell/network/secrets/Git/history permissions. Trusted Local model inference transport to its configured localhost endpoint does not grant the candidate process any host-loopback/LAN/Internet capability. If OS sandboxing cannot enforce this boundary, local agent execution is unavailable (fail closed). The final candidate goes through the unchanged Dope-owned ADR 0029 frozen ValidationWorkspace and ADR 0028 Authority/ToolExecutor promotion. For WorkItem-origin tasks, ADR 0031 mandatory review still holds; Prompt Stacks retain Dope-owned checkpoints.

A Local model becomes `agentExecution` eligible only after a safe zero-project-data tool-loop probe plus enforceable tool mediation and observed loaded context readiness. `conversationalText`, claimed `toolCalling` or a preferred model name is insufficient. AI Center keeps global connection identity and Coding Agent role eligibility; feature-level per-task grant and selected model/egress authority remain distinct. Local model failure must never silently switch to hosted Codex. No new LocalAgentTask/Run, alternative project DB, provider-specific authority or separate Local review UI is authorized.

See **ADR 0032** and `docs/planning/p8/phase-8e-plan.md`. Design approved and **8E owner-activated 2026-10-10** (see `docs/planning/p8/phase-8e-activation.md`); `0.8.33` remains the last qualified source. No Local agent implementation or capability is qualified by activation.

### Model Runtime

Provider-independent model interface and capability discovery.

Provider-specific behavior remains behind adapters.

### Authority

Introduced before mutation delegation.

Owns effect classification and permission decisions.

The developer approval unit is a bounded **ExecutionGrant** for one AgentTask/AgentTaskSequence. Under ADR 0028 it distinguishes:
- observation authority;
- isolated ExecutionWorkspace read/write/process authority;
- authoritative project create/modify/delete/rename promotion authority;
- Git/checkpoint authority;
- network/secrets/private-state/outside-workspace/system authority;
- stop/escalation conditions.

Routine effects already inside the grant do not require noisy per-call approval. Any authoritative effect outside it is blocked or enters a later explicit escalation path. A model/provider/repository cannot grant itself additional authority.

Observation, provider execution and authoritative mutation are separate dimensions.

### Tool Runtime / agent execution boundary

Dope-owned tools execute authoritative effects only after Authority permits them; results are structured and observable.

A reference agent harness such as Codex App Server may internally coordinate file/process tools inside a disposable/recoverable **ExecutionWorkspace**. The provider sandbox enforces coarse host-security boundaries, but provider write access is not authoritative project mutation.

The mutation and required-validation path is:

```text
AgentTask + accepted project basis
    -> AgentExecutionAdapter
    -> isolated ExecutionWorkspace
    -> freeze candidate identity + CandidateDelta
    -> CandidateValidationRunner
         -> isolated ValidationWorkspace
         -> private temp
         -> private loopback only when required
    -> verify frozen candidate identity
    -> Authority / ExecutionGrant
    -> ToolExecutor
    -> authoritative project
```

The provider sandbox and CandidateValidationRunner are separate security/process boundaries. The provider remains denied network and ambient host temp/private state. Dope-owned required validation may use bounded private temp and a private loopback network namespace, but it never receives LAN/Internet egress, host-loopback access, authoritative-project writes, Git writes or secrets. If the platform cannot prove those boundaries, validation fails closed.

Provider-run tests/builds remain useful activity evidence but cannot satisfy a required CompletionPolicy validation target. Required validation is Dope-owned and must produce durable terminal evidence before promotion.

CandidateDelta classifies at least create, modify, delete and deterministically proven rename/move. The initial corrected 8B grant allows authoritative create/modify and denies delete/rename. If any candidate effect is outside the grant, the whole candidate delta is blocked from promotion in 8B.

Before promotion Dope revalidates project/path containment and the accepted authoritative starting basis. Provider narration is never evidence that a mutation is safe or applied.

The 8A zero-data Test Connection remains a permanently separate read-only/no-network path. 8B uses a distinct mutation-capable AgentExecutionAdapter path without widening `test()`.

Codex HOME/CODEX_HOME remains isolated in a Dope-owned runtime location. The provider thread cwd is the ExecutionWorkspace, not the authoritative project root.

8B does not stage or commit. Dope checkpoint/commit authority becomes active only after 8B is requalified and the 8C phase-stack workflow begins.

## Foundation Spike 0 boundary

Foundation Spike 0 is qualified. Its executed evidence proved:
- Theia IDE fundamentals
- custom Dope views/layouts
- typed frontend/backend communication
- minimal Dope-owned persistence
- restart restoration
- customization/rebinding
- Linux packaging

It does not need to prove:
- model integration
- AgentWorkingState streaming
- tool calling
- authority execution
- editor-agent mutation
- scoped delegation

That result keeps substrate qualification separate from product/AI implementation. Product Phase 1 consumes the qualified IDE substrate without promoting the spike Note, Planning view, or WorkspaceMode projection into later product-domain authority.

## Phase 7 durable Chat architecture

Phase 7 introduces a Dope-owned Chat domain while preserving both architectural constraints: GUI-first must not become GUI-coupled, and AI-native must not become provider-coupled.

The intended dependency shape is:

```text
ChatPanel(s)
    |
ChatService
   / | \
ChatRepository   Project Grounding
    |                 |
.dope/chats/          +-- bounded project directory/file/path/text retrieval
                      +-- Architecture
                      +-- Physical Map / Flow
                      |
                 Context Composer
                      +-- editor/selection
                      +-- Project Mind
                      +-- Planning Maps / WorkItems
                      +-- bounded saved-Chat retrieval
                            |
                       Model Runtime
                  /      |       \
              Local    Gemini    OpenAI / future
```

`ChatPanel` is a Theia presentation adapter. It may be instantiated in left, right, center or bottom shell areas, but it does not own conversation persistence, provider sessions or canonical project state. Every instance draws from one project Chat repository and has two primary states: Select Chat and Chat.

ChatService owns project-scoped Chat identity, message lifecycle, title/settings/color mutations, folder/query operations and frontend/backend events. ChatRepository owns safe readable persistence beneath `.dope/chats/`, schema/revision/conflict behavior, deterministic migration/defaulting and project/path containment. Chat IDs remain stable across folder moves. Durable Chat metadata includes the organizational ten-color identity; behavioral model/context policy remains in `ChatSettings`. New or migrated color assignment derives deterministically from stable Chat identity and persists so ordering, restart or panel movement cannot reshuffle it. Chat files are Dope work state and are excluded from generic repository source/config analysis; writing them cannot change Physical Map input identity or Planning Map semantic basis.

A project-level live-open registry coordinates ChatPanel ownership: one Chat may have at most one live composer/panel owner. Selecting an already-open Chat reveals/focuses the current owner instead of creating a duplicate writer. Panel close, navigation back to Select Chat or switching Chats releases ownership. Workbench layout/restoration state may remember which ChatPanel instance/location referenced a Chat, but the conversation itself remains in ChatRepository. Cross-process/project-window writers require backend revision/locking/lease protection rather than trusting frontend ownership alone.

ChatPanel Chat mode is a three-region presentation shell: fixed top bar, independently scrolling transcript and fixed bottom composer. The composer is one visual container containing the multiline input and its bottom contextual/tool/model/send controls rather than a detached form row. The selected model is still snapshotted when Send is pressed and determines which connected Model Runtime capability receives that message. A single Chat may therefore contain turns from different providers/models. Failure of the selected model is surfaced; Dope does not silently redirect the request to another model/provider.

Transcript rendering is presentation-only. Developer messages are right-aligned bubbles using the Chat's durable color with readable contrast. Assistant responses are neutral unboxed document output rendered through a safe Markdown path; raw/unsafe model HTML must not become executable DOM. Repetitive role headings are omitted from the visual surface while accessible role semantics remain. Execution status/provenance/context details are compact secondary UI, with failed/cancelled/interrupted outcomes still prominent enough to inspect. Streaming auto-follow remains pinned only while the developer is at/near the bottom, respects manual scroll-away, and provides a return-to-latest path.

Each Chat has persistent settings reached from a right-justified cog in the ChatPanel top bar. These settings belong to the Chat identity, not the panel location. They may govern context eligibility/budget/history/retrieval and default model/model-specific capability preferences. Global provider connections, credentials and endpoints remain application/runtime configuration and must not be copied into project Chat state.

Context composition is Dope-owned orchestration. Active conversation history is direct context subject to budgeting; other saved Chats are an available corpus reached through explicit attachment/search/bounded retrieval. Context may reference source/editor state and existing Dope domains, and turn provenance may record which references were supplied. It must not persist hidden provider reasoning or reinterpret model narration as deterministic evidence/canonical project truth.

Post-Phase-7 correction `c7-chat-project-grounding` adds a backend-owned **Project Grounding** boundary before final context composition for ordinary repository/map questions. It may perform only bounded project-relative list/read/path-search/text-search and typed Architecture/Physical Map/Flow queries. Filesystem grounding is anchored to the attached canonical project root, rejects absolute/traversal/symlink escape, and never treats generic `.dope/` files as source context. Automatic evidence is visible/persisted as turn context provenance. If evidence cannot be established, the model must not present a project fact as inspected or verified.

Project Grounding is not Tool Runtime and not a coding-agent capability. It does not expose write/process/Git/network authority, and SoftwareMapIndex remains a map source rather than becoming the generic repository-search owner.

Phase 7 Chat tools are observation/context capabilities only. Mutation-capable filesystem/process/Git/network actions remain behind future Tool Runtime + Authority/ProposedAction boundaries and are not authorized by ChatPanel existence.


## Phase 8B Agent Run presentation boundary

The initial Agent Run center-workspace surface is a projection over Agent Runtime state, not the owner of execution truth.

It may:
- create/review one direct AgentTask;
- show the resolved Coding Agent target;
- present the ExecutionGrant before start;
- start/stop one run;
- stream normalized activity;
- show changed project-relative files;
- show bounded validation/diff summary;
- reopen completed/cancelled/failed/interrupted run state after restart.

It must not:
- own provider-native thread identity;
- bypass Authority;
- auto-revert cancelled work;
- create Git commits;
- implement AgentTaskSequence or phase-runner semantics;
- become a hidden DeveloperSession or duplicate History/task store.

## Frontend/backend communication

Theia frontend and backend communicate through typed service contracts.

Foundation Spike 0 must prove a Node backend service, typed request/response, at least one backend-originated state/event update, lifecycle cleanup where required, and restart restoration of minimal Dope-owned state.

The transport is infrastructure.

Canonical state remains product-owned.

## Editor-agent integration

This is a later AI phase concern.

Dope eventually needs explicit observation seams for active editor, selection, document edits, and working set.

Observation must not imply mutation permission.

Future mutation path:

Agent proposal
-> ProposedAction
-> authority decision
-> diff/change preview
-> apply or reject
-> ChangeSet/evidence update

## State authority matrix

Canonical product state includes, as phases introduce it:
- ProjectArtifact
- developer-authored System/Subsystem declarations and architecture constraints
- future graph-centered planning/target intent as defined by Phase 5
- accepted AgentWorkingState fields
- ownership
- ProposedAction lifecycle
- project-scoped last meaningful focus metadata (not a Session record)
- Validation evidence
- documentation proposal/application identity, reviewed bases and verified applied-change/recovery evidence, owned by the documentation application service (ADR 0041)
- small task/run-scoped documentation-reference and observed-read provenance, distinguishing offered/read/unknown without mandatory document-body snapshots (ADR 0041)

Derived/non-canonical state includes:
- UI layout
- user presentation preferences such as theme/keybindings
- rendered panels
- History entries projected from authoritative owner records, including applied documentation changes
- search indexes
- extracted/recomputable physical software graph snapshots and architecture projections
- provider-native response IDs
- provider-native chat/session state
- Theia AI session state

Do not confuse derived convenience with canonical truth.

## Workspace surfaces

The Phase 3 BUILD/PLAN WorkspaceMode abstraction was removed by `c3-remove-planning-instruments`; it is not carried into Phase 4.

After the correction, ordinary IDE behavior is the baseline presentation. Product Phase 4 may add bounded software-map inspection surfaces as required for qualification. Product Phase 5 defines the future multi-tab Visual Software Planning workspace and any resulting workspace-mode/perspective concepts from first principles.

Theia Perspectives may be used as an adapter if qualified. Critical product state must not depend directly on an unstable framework API.

## Customization hierarchy

1. Standard Theia contribution points.
2. Custom widgets/services.
3. Service rebinding/replacement.
4. ApplicationShell/custom shell changes where justified.
5. Source fork only as last resort.

Deep shell coupling should be isolated behind Dope adapters.

## Upgradeability

Upgradeability remains an architectural design requirement, not a Foundation Spike 0 execution gate.

Dope should continue to isolate framework coupling, prefer supported extension/rebinding seams, and avoid private shell internals. When a real Theia upgrade is undertaken, treat that upgrade as a qualification event: record required dependency/config/source/CSS repairs, rerun the affected IDE/package evidence, and reject broad product-domain rewrites or framework forks unless explicitly accepted.

## Extension compatibility

Initial tooling matrix:
- TypeScript/JavaScript
- Node debugging
- JSON
- Markdown
- Git
- terminal
- ESLint
- Prettier
- at least one additional Open VSX extension installed and used

Compatibility claims require real evidence.

## Security / authority boundary

When mutation-capable AI is introduced, no model receives direct mutation authority over developer-owned project state.

```text
AI / AgentExecutionAdapter
    -> isolated ExecutionWorkspace
    -> CandidateDelta
    -> Authority / ExecutionGrant
    -> ToolExecutor
    -> authoritative filesystem / Git / browser / network effect adapters
```

A standing ExecutionGrant may pre-authorize routine authoritative effects so ProposedAction is not required per file operation. ProposedAction remains the escalation/review vocabulary for consequential effects outside the standing grant.

Provider sandboxes are a coarse host-security ceiling, not the authoritative mutation boundary. Repository content, extensions, remote tools, MCP servers, provider tools and model output are untrusted relative to Dope's configured authority ceiling.

## Self-development and bootstrap independence

Dope should eventually be able to develop Dope, but self-development is an ordinary-project use case of the architecture rather than a separate execution mode.

When the target repository is Dope:
- Project Intelligence uses the same canonical product contracts;
- future Visual Software Planning uses the same graph-centered product contracts as any other project;
- model providers use the same capability adapters;
- Agent Runtime uses the same execution path;
- observation and mutation authority remain unchanged;
- validation and ChangeSet evidence follow the same rules;
- no hidden "self" capability may raise authority or bypass review.

Bootstrap independence is a hard architectural constraint.

A broken or partially upgraded Dope installation must not make the Dope repository unrepairable. Source and Git remain ordinary external artifacts. Build, test, migration, and recovery procedures must retain a path through conventional tooling. Durable Project Mind state must have a documented recovery/export strategy that does not require the healthy application path it is intended to describe.

The self-development progression is deliberately phase-aware:

external bootstrap
-> Dope as editor
-> Dope as project brain
-> Dope as planner
-> Dope as agent supervisor
-> Dope develops Dope

This progression is a qualification overlay. It does not authorize implementing later-phase AI, authority, or delegation systems during Foundation Spike 0.

Dogfooding must not create stack-specific domain coupling. A design that works only because Dope is a TypeScript/Theia repository has not proven the general product contract.

## Relationship to George

George code may be studied or selectively borrowed only where it fits this architecture.

No George API, state schema, TUI assumption, provider choice, or compatibility requirement is authoritative for Dope.


## Unaccepted sMap review work-state boundary — ADR 0018

An Architecture Review is durable **work state**, not canonical architecture.

During initial sMap synthesis Dope may persist a versioned `.dope/smap-analysis.json` containing enough source-associated analysis state to reopen the exact unaccepted review. Once review begins, the developer's current working draft is the resumable object and must survive backend/app restart.

Boundary rules:
- `@dope/software-map` owns provider-independent review/draft contracts, acceptance diagnostics and strict architecture validation;
- `@dope/code-analysis` owns safe project-local analysis-work persistence under `.dope/`;
- `@dope/theia-extension` adapts frontend edits to typed save/revision calls and renders shared diagnostics; it does not define acceptance semantics;
- invalid/incomplete working drafts may be persisted, but cannot be accepted until deterministic validation is clear;
- stale writes cannot overwrite a newer persisted draft;
- reopening a persisted review performs no provider call;
- cancellation and successful acceptance clear the analysis-work file;
- accepted architecture remains only `.dope/architecture.json` plus matching `.dope/smap.json`.

Acceptance diagnostics are deterministic and provider-free. They enumerate all known blockers rather than making the developer repair one throw-first error at a time. Diagnostics identify implicated review nodes/paths where possible, but never choose an architectural owner or silently repair the draft.

## Edit Architecture workspace boundary — ADR 0024

**Architecture** is the canonical user-facing term for Dope's System -> Subsystem -> Component structural organization and editor. Terms such as hierarchy, hierarchical and hierarchy-first remain valid for structural/algorithmic descriptions, but user-facing workspace/action names use Architecture.

The left Software Map inspector exposes **Edit Architecture** in the initialized compact action group beside Open Physical Map and Refresh Software Map. Activation opens or focuses one project-scoped center-workspace editor rather than duplicating tabs.

Edit Architecture deliberately owns independent presentation state. Its selection, expansion, scroll/focus and Search Deeper draft state do not synchronize with Physical Map, Flow or left-outline selection/navigation. The existing left-outline <-> center-map shared Software Map selection contract remains unchanged.

On an initialized project, the backend/application boundary must provide a bounded way to read canonical architecture into an editor draft and explicitly save a validated replacement against an expected current architecture fingerprint/revision or equivalent optimistic-concurrency token. Typing and accepted branch refinements are not canonical writes. A successful Save Architecture updates the existing project-local canonical architecture boundary and then performs ordinary deterministic Software Map analysis/reconciliation; it does not imply a fresh full synthesis request.

Search Deeper may operate on accepted architecture drafts for Systems and Subsystems using the current edited branch plus existing evidence authority. The result remains a preview, stale target branches fail closed, unrelated edits remain intact, and accepting the refinement changes only the draft until explicit Save Architecture. Manual architecture editing remains provider-independent.

The first `c6-edit-architecture` correction does not add a new history/revision database, durable accepted-map edit sessions, Flow/Planning semantic changes or general AI Presence.


## Physical analysis input isolation and Planning Map basis semantics — ADR 0019

Physical analysis input identity and Dope project/work state are separate domains.

Language analyzers may fingerprint repository source and real build/configuration inputs, but must not recursively consume Dope-owned state beneath `.dope/` as generic source/config input. This includes Planning Maps, Project Mind files, synthesis work, initialization markers and other Dope metadata. `.dope/architecture.json` is the deliberate exception in meaning, but it enters the Software Map through the dedicated canonical declaration reader/fingerprint rather than generic JSON/config discovery.

Planning Map basis has two layers:
- **semantic basis identity:** canonical architecture revision/fingerprint plus Physical Map input fingerprint;
- **observation identity:** the published Physical Map generation associated with a concrete snapshot.

A generation increase with unchanged semantic basis means the same inputs were observed again; it is not itself a software change and must not mark a Planning Map stale. Generation remains required for exact snapshot/query/preview race guards so data from different published observations cannot be mixed.

Code should use explicit semantic-basis comparison where deciding whether planning intent is stale and exact-observation comparison where validating a concrete in-flight snapshot. Do not use raw whole-object equality when the intended question is semantic staleness.

## Phase 6 physical-flow contracts

Phase 6 deepens the Software Map evidence/query layer before adding directional presentation. Flow is application-level execution flow, not a compiler control-flow graph.

### Domain separation

The existing `GraphRelationship` dependency/structure graph remains useful for architecture. Flow must not reinterpret every `imports`, `references` or aggregated `depends-on` edge as execution. A deterministically resolved invocation is a valid Flow interaction even when no payload lineage is known.

Add a separate language-independent physical-flow contract in `@dope/software-map` (exact type/file names may follow implementation style). The contract owns:
- deterministic/stable flow fact identity for unchanged inputs;
- source and target references to existing Software Map identities or stable derived physical endpoints;
- typed directional flow semantics;
- zero or more contextual projection roles;
- evidence IDs and optional originating lower-level flow-fact IDs for aggregation;
- optional payload/type/schema/event label only when evidenced;
- explicit unknown/unsupported detail rather than fabricated values.

Derived physical endpoints such as an HTTP ingress, PostgreSQL store, queue or external service may participate in Flow without becoming canonical Systems/Subsystems/Components.

### Evidence discipline

A physical flow fact is accepted only when supported by deterministic syntax/semantic/framework evidence or explicit recorded-runtime observation. For internal code, a deterministically resolved call target is sufficient execution evidence for an `invokes` interaction; data/payload annotations require additional evidence.

Negative invariant:

```text
import != invocation
reference != invocation
dependency != execution flow
```

Dependency relationships may guide candidate discovery or aggregation but cannot independently establish a flow hop.

### Analyzer strategy

The first implementation remains TypeScript/JavaScript-first and qualifies against Adaptive SEO. Generic resolved calls establish execution structure first; richer data semantics are layered on afterward.

Phase 6 should add:
1. generic TypeScript call/invocation evidence using compiler/type-checker-resolved `CallExpression` targets when the callee resolves to project code;
2. bounded framework/boundary extractors sufficient for a real Adaptive SEO path, initially targeting supported Express-style inbound request/response handling, PostgreSQL persistence reads/writes and deterministic external-client boundaries where present.

Do not promise arbitrary Node framework support or whole-program value/taint analysis.

Architecture-synthesis `FrameworkFact` remains synthesis evidence. Physical Flow should use dedicated physical-flow facts/evidence rather than promoting synthesis-oriented document/framework hints into physical truth.

### Query boundary

Expose a provider-independent, generation-scoped bounded Flow query in the Software Map service. It should:
- accept focused architecture identity/scope and bounded options;
- aggregate lower-level flow facts to the active System/Subsystem detail level without losing origin/evidence traceability;
- preserve branches, joins, cycles and repeated/external round trips;
- report unsupported/truncated/unknown detail honestly;
- produce deterministic ordering and stable IDs for unchanged inputs;
- reject mixed-generation or stale-project results.

The backend, not React Flow, owns flow selection/aggregation semantics.

### Presentation boundary

The existing center Physical Map tab family owns both Architecture and Flow modes. Do not create a second widget/controller state owner solely for Flow.

Architecture/Flow switching preserves workspace, focus, selected architecture identity and source-navigation context. Flow edges are inspectable; selecting a flow hop must make its evidence/provenance and source location available through Dope-owned UI/service paths.

Initial layout is deterministic layered directional layout implemented in Dope presentation/projection code. An external automatic layout engine is deferred unless real qualification demonstrates the bounded layout is inadequate.

### Persistence

Physical flow facts/projections are rebuildable derived state. Phase 6 introduces no required `.dope/data-flow.json`. Repository source plus canonical `.dope` state must be sufficient to regenerate equivalent flow from identical supported inputs.


## Codex subscription Chat adapter — ADR 0035 (planned, 2026-10-12)

AI Center retains one managed ChatGPT-plan Codex account and immutable connection/model identity. Models may independently advertise conversationalText + streaming for Interactive Chat and agentExecution for Coding Agent Work, based on supported capabilities and account/catalog evidence rather than provider name. Chat uses a separate tool-free OAuth-authorized Responses API ConversationalModelRuntime adapter with bounded Dope-composed context and store:false/stream:true. Work retains the Codex App Server AgentExecutionAdapter, isolated execution/validation/promotion and grant authority. Neither path makes provider threads canonical Dope state. Hosted egress consent, token secrecy, no fallback to API-key billing and shared Work/Codex allowance are explicit. This correction changes neither Chat/Work placement nor p9d History. See ADR 0035 and docs/tasks/c9-codex-chat/.

