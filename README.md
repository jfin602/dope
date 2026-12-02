> **Phase 15 direction (2026-12-01):** [Test-Driven Development](docs/planning/p15/phase-15-plan.md) is OPEN. The forward milestone is [Agent Change Locks](docs/decisions/0062-agent-change-locks.md), qualified against [AL1–AL8](docs/planning/p15/agent-change-lock-qualification-contract.md). [S2](docs/tasks/p15/agent-change-locks/qualification/S2-agent-authority.md) is NOT GREEN on uncommitted `0.15.7`; [S2-R1](docs/tasks/p15/agent-change-locks/S2-R1-roadmap-origin-recovery.txt) is the next manual repair. S3 waits for S2 PASS. [P7 remains NOT GREEN](docs/tasks/p15/qualification/P7-integration.md) under the original contract. Qualify this feature and stop; further TDD work is unassigned.

> **Current product status (2026-11-28):** See [the source-backed status and qualification limits](docs/CURRENT-STATE.md). The package is `0.14.0`; Direct Work, selected Pi Work tools, `/gen-stack`, and AI Center MCP wiring exist in source. The dated approval and gate notices below describe their original source epochs, even where they say **current**, **not implemented**, or name older versions.

> **2026-11-05 OWNER-APPROVED PHASE 13 ROADMAP→WORK:** [ADR 0051](docs/decisions/0051-roadmap-work-evidence-lifecycle.md), [contract](docs/planning/p13/roadmap-work-lifecycle-contract.md), [Phase 13 plan](docs/planning/p13/phase-13-plan.md) and [p13 prompt stack](docs/tasks/p13/README.md) establish the Roadmap as project entry/control center and source-bound Work evidence as the only Gate qualification input. Owner-approved coherent `0.13.0` version-only baseline: `f908c447` (13 manifests/20 internal pins, no code/lockfile/test changes). Former Phase 13 LSKM scope is deferred unassigned. Architecture/prompt authoring only; no implementation, Run, GREEN or Phase 12 retroactive closeout.

> **2026-11-04 ROADMAP/CHAT POLISH FORWARD DOCS (NOT RUN):** [ADR 0050](docs/decisions/0050-roadmap-chat-polish-and-review-controls.md) and [c12-rm-orch-polish](docs/tasks/c12-rm-orch-polish/README.md) preserve the successful Qwen3.5-9B continuous Pi Roadmap flow while stabilizing source-drift tests, adding ordinary owner Apply History, replacing review text buttons with protruding icon-only top-right tabs, removing duplicate Chat tool-call disclosure, and enforcing footer-last Chat layout. P1–P3 source corrections run first via the existing runner; P4 is manual closeout, with M1–M3 UI/browser prompts separately executed **after** runner work. Historical P3 NOT GREEN remains unchanged. Documentation/prompt authoring only, no product code or qualification change.

> **2026-11-03 CURRENT ROADMAP GENERATION ARCHITECTURE (DOCS ONLY):** [ADR 0049](docs/decisions/0049-roadmap-phase-orchestration.md) and the [c12-rm-orch runner stack](docs/tasks/c12-rm-orch/README.md) supersede prior greenfield monolithic text/JSON, RM1 marker, two-pass conversion and model-controlled multi-batch generation strategies. Future implementation is one Dope-owned serial Phase/Gate controller with validated provisional canvas staging and explicit owner Apply; all old generation paths are to be **removed**, not kept as fallback. Existing typed proposal/approval, schema-2, linked Markdown, History and qualification protections survive. This is documentation/prompt authoring only: no product code, runner execution, version or GREEN. Historical prompts and NOT GREEN remain immutable; reconcile dirty D2 local files before running.

> **2026-11-03 ENGINEERING QUALIFICATION POLICY (DOCS ONLY):** [ADR 0048](docs/decisions/0048-engineering-qualification-ratings-and-progression.md) and its [contract](docs/planning/p12/engineering-qualification-contract.md) separate implementation, verified qualification, and safe progression. Matching commits are not proof of GREEN; retain strict final source-bound evidence and historical reports. Future runner work is tracked in [c12-qualification-reporting](docs/tasks/c12-qualification-reporting/README.md); no product code or runner behavior changed.

> **2026-11-02 ROADMAP RUNNER PROMPTS AUTHORED (NOT EXECUTED):** [c12-roadmap-sync](docs/tasks/c12-roadmap-sync/README.md) includes assessment, plan, P1–P9 runner implementation prompts and P10 manual Codex Chrome three-cycle closeout. Formal ADR 0046 durable historical Undo/Redo and reviewed restoration are included alongside ADR 0047 native typed Roadmap generation, granular decisions, inline canvas editing and automatic Markdown synchronization. The older design-only c12-roadmap-native-authoring and standalone c12-undo prompts are preserved but not parallel run routes. No product code/qualifying result/version change by authoring.

> **2026-11-02 APPROVED ROADMAP FORWARD ARCHITECTURE (DOCS ONLY):** [ADR 0047](docs/decisions/0047-native-roadmap-authoring-and-automatic-sync.md) · [full contract](docs/planning/p12/native-roadmap-authoring-contract.md) · [proposed R1–R5 correction](docs/tasks/c12-roadmap-native-authoring/README.md). Replace response-parsed Roadmap mutation with typed native Pi tools, review individual/Phase-group/selected/bulk changes on the canvas, edit fields with pencils, select/confirm a Markdown path once and synchronize the file automatically after accepted edits. Preserve schema-2 owner, source conflicts, /roadmap permissions, revision history and evidence-backed qualification. This is **not implemented/run/qualified** by the docs update; older dated implementation/gate statements below remain historical.

# Dope

> **2026-10-29 forward Phase 12 decision (DOCS/AUTHORING ONLY):** After Phase 11 has independently met its G3/owner-native and broader exit/owner-disposition gates, Phase 12 will bundle Pi Coding Agent inside Dope as the **default local agent runtime** with automatic AI Center model selection, retained Dope Chat/Work/tool authority and no separate Pi installation. The first runner-compatible stack `docs/tasks/p12/` is authored (descriptive workstream `p12-pi-agent`), NOT RUN. Real PixiJS tower-defense manual use/repair follows; the former Phase 12 Living Software Knowledge Model is preserved as **Phase 13**. Phase 11 remains OPEN / NOT QUALIFIED, Phase 12 NOT ACTIVATED, package version stays `0.11.8`, no Pi integration or `0.12.0` baseline is claimed. [ADR 0039](docs/decisions/0039-bundled-pi-local-agent-runtime.md) · [Phase plan](docs/planning/p12/phase-12-plan.md) · [Prompts](docs/tasks/p12/README.md). Older status blocks below are dated history.

Dope is an AI-native software development environment designed to keep the developer at the center of the engineering process.

The goal is not maximum autonomous code generation. The goal is maximum leverage while preserving understanding, authorship, skill, control, and the satisfaction of building software yourself.

> At the end of a four-hour session, the developer should understand the software better than they did when they started, while accomplishing dramatically more than they could alone.

The understanding must survive the session as durable project knowledge.

Dope is a fresh project. It is not George v2 and has no compatibility requirement with George. George is process and implementation prior art only.

## Historical gate snapshots

**`c11-brainstorm` P8 repair (2026-10-17):** [Dated report](docs/tasks/c11-brainstorm/qualification/p8-repair-loop/2026-10-17.md) records browser fixes for automatic canonical Roadmap refresh and correction phase membership on local uncommitted `0.11.8` source. Full check passed; security negatives and native Electron GUI remain evidence gaps. The original P8 NOT GREEN record is preserved. Phase 11 remains OPEN / NOT QUALIFIED.

**Phase 11 remains OPEN / NOT QUALIFIED at `0.11.8`.** The [M1 supplemental recovery](docs/tasks/c11-guidance/manual/m1-recovery-qualification.md) is **SCOPED GREEN for UX-003 in browser/local Q4** at committed product `e69d7e5`; original M1/P3/P8 failures remain historical. Native/hosted and wider usability evidence remain open. The separate manual Hunter is ready but not run. The older Phase 10 gate notes below are historical.

**Correction `c10-roadmap-create-sync` P19 is NOT GREEN at unchanged `0.10.16` source `71d91ef`.** The full check passed 671/671 and the browser directly showed linked import, external edit reconciliation and prompt source navigation. Valid local-model approval/persistence, greenfield/conflict recovery, full authority/egress and direct Electron GUI remain unqualified; see [correction closeout](docs/tasks/c10-roadmap-create-sync/closeout.md). The original P16 result below remains historical. Phase 10 is not owner-closed; Phases 11/12 remain inactive.

**Phase 10 P16 is NOT GREEN at committed `0.10.16` source `27ab84e`.** The exact-source aggregate passes, but direct Roadmap import and local Chat planning are blocked in the real UI; see [P16 closeout](docs/tasks/p10/closeout.md). P1–P15 implementation is retained. Phase 10 awaits a separate repair and owner decision; Phase 11 and Phase 12 remain inactive. The baseline and activation account below describes the earlier entry state.

Foundation Spike 0 qualified Eclipse Theia 1.75.0 as Dope's initial IDE substrate at package `0.0.6`.

**Phase 9 Developer Continuity / History is OWNER-CLOSED / GREEN / QUALIFIED** at committed `0.9.35` source `af3447c` ([final qualification](docs/tasks/p9d/final-qualification.md), [owner closeout](docs/planning/p9/phase-9-closeout.md)). The repo now has coherent **`0.10.0` as a version baseline only** ([baseline](docs/planning/p10/baseline.md)). Phase 10 Unified Roadmap & Local-First AI Planning is design-approved under ADR 0036 but **OWNER-ACTIVATED for P1–P16 (2026-10-12), not yet implemented or qualified**; Phase 11 Human-Centered UI and Phase 12 Living Software Knowledge Model are inactive. Original P13/repair Not Green evidence remains historical.

Dope prefers a dark default presentation while preserving persistent user theme choice.

The Phase 1 IDE composition includes Theia's Test Explorer and a bundled Node.js/Jest/Vitest test provider. Test discovery is enabled by default; user settings can disable `jestrunner.enableTestExplorer`. Run the deterministic Node test fixture with `npm run test:ide`. Native GUI testing evidence belongs to P5.

Run `npm run test:restart` on Linux with Xvfb and `zip` to exercise Electron workspace, editor, layout, theme, preference, keymap, and user-extension restoration. It uses an isolated temporary profile and a fixture VSIX; the source-tree `plugins/` directory supplies built-ins only.

Read BOOT.md before substantial repository-aware work.

## Local Linux installation

On Linux Mint, run `npm run install:local` from this repository. It packages the current Electron source, copies the AppImage into `~/.local/opt/dope/releases/<build-id>/`, and atomically points `~/.local/opt/dope/current` at it. The source checkout stays separate. Restart Dope to use the new build.

The menu launcher is `~/.local/share/applications/dope.desktop`; search for **Dope** in the Mint menu, then right-click it and choose **Add to panel** (or **Add to favorites**). Its command always uses `current/Dope.AppImage`, so it needs no update when builds change. Its icon path includes an image hash so Mint does not reuse an old cached icon. Run `node scripts/local-install.mjs refresh-launcher` to refresh an existing launcher without deploying another build.

- `npm run list-builds` shows the active build and deployment history.
- `npm run rollback:local -- <build-id>` activates a retained release. Restart Dope afterward.
- `node scripts/local-install.mjs install --artifact /path/to/Dope.AppImage --note "reason"` installs an already packaged artifact without rebuilding. Use the normal command for a fresh build.

Each build retains `build.json` beside its AppImage. `~/.local/opt/dope/history.jsonl` is append-only and records version, UTC time, Git commit, branch, clean/dirty state, source and installed artifact paths, activation result, and optional notes. `BUILD-HISTORY.md` in the same directory is the readable summary. A failed activation leaves `current` pointing at the previous build. Previous releases remain available for rollback.

## Forward roadmap design (documentation only)

[ADR 0036](docs/decisions/0036-unified-roadmap-and-local-first-ai-planning.md) and [Phase 10 plan](docs/planning/p10/phase-10-plan.md) approve a future collaborative Roadmap with checkpoints, detached Ideas/Issues, in-place inspector and shared validated human/local-AI planning. Manual zero-model use and real short-context local inference are release gates. Former Living Software Knowledge Model is now Phase 12; Phase 11 is the Human-Centered UI audit. Phase 9 is owner-closed with an established `0.10.0` baseline; this Roadmap design is now separately owner-activated for implementation under [Phase 10 activation](docs/planning/p10/activation.md), but remains unimplemented and unqualified.

## Core docs

- docs/VISION.md
- docs/PRINCIPLES.md
- docs/PRODUCT-MODEL.md
- docs/ARCHITECTURE.md
- docs/THEIA-SPIKE.md
- docs/project-overview.md
- docs/workflow.md
- docs/stability-contract.md
- docs/roadmap/mvp-roadmap.md
