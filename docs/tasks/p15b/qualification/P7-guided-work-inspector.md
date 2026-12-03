# P7 — Guided Work Inspector

**Source basis:** clean HEAD `b50904d52ed65e19e8ca5ffe429833791ffbf5d0` at coherent `0.15.13` before this task. The final tracked `git diff --binary` SHA-256 is `c77bb9867cf71f73e2a37d0161e490d3c4c5654d6aad61d447ce91b7d066acf6`; this report is the sole untracked file. P1's R1 checkpoint, P2's owner-adjudicated foundation PASS, P3-R1, P4-R1, P5-R2 and P6's scoped PASS receipt were present. Their original failed or partial attempts remain historical. This report describes uncommitted `0.15.14` working-tree changes; the runner owns any checkpoint.

**Change:** The existing bottom-dock Inspector reads the bounded durable archive through the existing project-handle service, following the selected Work session only through the selected run. It checks run/task/project identity before projection and discards late responses or foreign transcript/events. Guided view shows actual phase/status, sealed plan, step/card, four archive groups with safe excerpts and per-step identity, recall receipts with source freshness, and phase/plan/step/recall/reset/compaction markers. Standard remains ordinary request telemetry without invented phases or steps. Archive excerpt bytes are measured once per retained record and labeled separately from provider-reported input tokens and exact outgoing request bytes. Missing provider tokens remain unavailable. The existing request observation already classified recall bytes, so no runtime observation change was needed. Archive reads and selection invoke no execution, recall or authority method.

**Focused verification on this working tree:**

- `npm run build --workspace=@dope/contracts` and `npm run build --workspace=@dope/theia-extension`: PASS in dependency order; the extension was rebuilt after its final source edit.
- `node --test test/unit/work-inspector.test.mjs test/unit/phase-archive-store.test.ts test/unit/agent-runtime-wiring.test.ts`: **14/14 PASS** on final source. The widget fixture renders the real Inspector class against a read-only service double and checks Guided/Standard states, plan/archive/recall, selected run, keyboard focus, return to live, unknown tokens and byte totals, evicted detail, foreign records/events, and a late old-run response. The provider-backed Standard fixture checks two actual outgoing requests with one continuous context and no card. Archive tests check durable owner/redaction/limits and the service wiring fixture checks shared runtime binding.
- `npm run codex:phase:validate -- p15b`: PASS. Version inventory: 14/14 manifests and 20/20 pinned internal references at `0.15.14`, both Pi runtime lock root version fields at `0.15.14`, no root `package-lock.json`.
- `git diff --check`: PASS.

**Boundary:** This is focused source and UI fixture evidence for the Inspector projection and read-only interaction, not a connected browser or native Electron observation. P8 retains normal Guided enablement and integrated runtime qualification. P9 retains independent connected GUI smoke. No live model, comparative benchmark, Phase 15 closeout or Roadmap Gate result is claimed.

**Verdict: PASS** for the assigned P7 Inspector source and focused fixture gate.
