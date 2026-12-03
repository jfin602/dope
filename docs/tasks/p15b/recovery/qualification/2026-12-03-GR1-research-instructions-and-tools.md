# GR1 — Research instruction and visible-tool boundary

**Verdict: PASS (scoped source/mock-provider evidence).** This receipt covers GR1 only. It does not claim a real-model handoff, the GR2 submission redesign, a five-minute outcome, GR4 live closeout, Phase 15 qualification, or a product Gate award.

## Source and preflight

- Pre-edit HEAD `b2f8181cf8faf97444eaf85a5a54ec1e648304c3`, clean tracked/untracked tree, coherent `0.15.16` in root and package manifests. This differs from the `2f6ecd4c` dirty authoring basis; no owner-dirty paths remained in this checkout. Version stayed `0.15.16`.
- Read BOOT.md, AGENTS.md, docs/workflow.md, ADR 0064, the Guided Agent GA2/GA3 and authority contract, original p15b P3/P4 prompts and receipts, and the six-attempt handoff. Inspected the Work adapter, Pi host/worker, focused fixtures and attempt-06 persisted task/run evidence before editing.
- Attempt 06's saved task retains the 2,263-character Prompt 01 instructions (the source file's final newline is absent). It names `docs/gameplay.md`, `assets/README.md`, routed LittleJS docs, `index.html`, `game/game.js`, and later edit/validation actions. The prior assembled Research prompt placed this implementation task and checked AGENTS text before a trailing Research instruction. The prior mock-provider fixture advertised `read`, `research_submit`, and `plan_submit` together throughout Research and Planning.

## Change

- The first provider request now leads with a Research-only objective and explicit `research_submit` handoff. It directs named-path tasks to start at those paths, defers edit, validation, code drafting and implementation planning, and then presents checked AGENTS instructions and the complete accepted task inside an `ACCEPTED TASK` boundary. The exact task remains in the Work owner and visible prompt; the phase instruction grants nothing new. Planning can still read for missing API details.
- The existing Pi SDK session registers the selected read-only tools and both phase submission schemas once. Before the first Research request, the host/worker use Pi's supported active-tool switch to expose selected read-only tools plus `research_submit`; after settled Research, the same context exposes `read` plus `plan_submit`. The switch checks context identity, idle/pending effects, selected registration, pinned schemas and the resulting SDK loadout. A selected reviewed read-only MCP observation remains available in Research. Existing broker, grant, source and root-path checks remain in place.
- Safe Work observations now name `research_submit` rather than `unknown`; protected arguments remain under the existing observation redaction and event order.

## Verification

- `npm run build --workspace=@dope/theia-extension` — PASS after final source edits.
- `node test/unit/guided-research.test.ts` — 5/5 PASS after final edits. The real mock-provider → worker → host → broker fixture checks the phase-first prompt, complete synthetic accepted task with later edit/validation directions, checked AGENTS text, Research-only and Planning-only provider tool lists, the same context ID, named submission observation, archived read, and unchanged project/candidate bytes. Internal fixtures deny forged premature `plan_submit`, selected/unselected mutations, Bash and validation before effect.
- `node test/unit/mcp-work-worker.test.ts` — 3/3 PASS after final edits. Its mock provider sees `read`/`research_submit` in Research and `read`/`plan_submit` after an in-context switch; an unselected write-tool activation is refused.
- `node test/unit/pi-work-execution.test.ts` — 28/28 PASS after final edits, including source/path containment and forged unselected edit denial.
- `node test/unit/pi-runtime.test.mjs` — 63/63 PASS after final edits, including Pi host/worker correlation and selected-tool checks.
- `git diff --check` — PASS. No runner, live benchmark, commit, version change or historical receipt rewrite.

## Root-listing evidence and limits

Attempt 06's transcript records completed broker `ls "."` results, while its phase archive starts at later read records and contains no early root-listing records. The saved trace has no full provider request/result payload; the model-visible result in that live attempt remains unknown. The current internal fixture receives a completed root listing from the broker callback and archives it, so it does not reproduce the historical gap. A separate correlated live/fixture trace of broker result, archive callback, model-visible result and next request is still needed; GR1 did not alter root path checks or claim a root-feedback repair.

This task ran in the active Codex session; its model could not be switched to the requested GPT-6 Sol High from inside the turn. All claims above are source and mock-provider evidence only.
