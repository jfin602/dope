# Correction 14 / P3 — Work tool filters

**Date:** 2026-11-30. **Pre-task HEAD:** `6ff9586c8be07239d42d68f324e523e5bc68b3b5`. Entry working tree was clean. This report describes the uncommitted P3 working tree; the phase runner owns the checkpoint. Product manifests remain `0.14.13`; Pi remains pinned at `1.4.0`.

## Source result

- `work-tool-selection.ts` now resolves only individually selected tool IDs. Group and allow/deny expansion is removed from the active Work choice contract. Availability and dependency denials remain; the final selection still freezes exact IDs and schema hashes inside the existing grant.
- `work-tool-preferences.ts` stores revision 4 `{ selected: string[] }` choices with the same safe initial IDs (`read`, `ls`, `write`, `edit`). Revision 3 group choices are unsupported, preserved byte-for-byte, and block Work until reviewed/reset. Custom groups remain stored only as display metadata.
- `chat-panel-widget.ts` and `dope.css` render an All-first horizontally scrolling filter toolbar, individual tool checkboxes, a selected/effective summary, and consolidated unavailable details. Switching a filter only hides rows and updates `aria-pressed`; it does not write preferences or touch grant state. Arrow keys and Home/End move between filter buttons. The same picker now renders New Work, WorkItem, phase stack, retry/resume and follow-up; follow-up updates its own exact selected IDs. Narrow pane CSS scrolls the filter strip horizontally, and all styling uses theme tokens.
- `agent-run-ui.test.ts`, `work-selection.test.ts`, and `work-tool-selection.test.ts` use the explicit choice model and cover direct/WorkItem selection, follow-up frozen grants, category/All/custom filters, unavailable tools, and unsupported saved revisions. Widget keyboard and narrow-strip checks are source/CSS assertions; live visual and assistive-technology proof remains P10.

## Verification

- `corepack yarn workspace @dope/agent-core build` — PASS.
- `corepack yarn workspace @dope/theia-extension build` — PASS on final source.
- `node --test test/unit/work-tool-selection.test.ts test/unit/work-selection.test.ts test/unit/agent-run-ui.test.ts test/unit/chat-panel.test.ts test/unit/phase-stack-ui.test.ts test/unit/phase-stack-composer.test.ts test/unit/agent-sequence.test.ts` — 7/7 files PASS on final source.
- `npm run check:pi-runtime` — PASS; pinned Pi `1.4.0`.
- Active package search for `choice.groups`, `choice.allow`, `choice.deny`, and obsolete resolver calls — no group-as-grant branch. `git diff --check` — PASS.

No browser, live owner-project Work, broad aggregate, version change or Git commit was performed. This is a focused P3 implementation result, not P10 visual qualification or product Gate Green.

PHASE_VERDICT: PASS
