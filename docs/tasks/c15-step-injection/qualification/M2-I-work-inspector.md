# C15 M2-I — Work Inspector and context composition

**Date:** 2026-12-02/03. **Verdict:** PASS for focused source, mock-provider payload, and Work authority checks. This is not connected-browser, native Electron, real-model, comparative benchmark, M3, or Phase 15 qualification.

## Source and scope

- Entry and final HEAD: `1975326cb7984bf7770ca6d4e0d736a591ff3532`. The worktree was clean at entry. Root, agent-core, contracts, Pi runtime and Theia extension remain `0.15.7`. M1 and M2 have separate scoped PASS reports on their recorded sources.
- No runner, Work execution against the owner project, commit, version advance, M3, strategy cleanup, or Phase 15 Gate action occurred. All changes below remain uncommitted.
- Tracked changes: `packages/agent-core/src/execution.ts`, `packages/agent-core/src/transcript.ts`, `packages/pi-runtime/worker.mjs`, `packages/theia-extension/package.json`, `packages/theia-extension/src/browser/frontend-module.ts`, `packages/theia-extension/src/node/agent-execution-runtime.ts`, `packages/theia-extension/src/node/pi-runtime-host.ts`, and `packages/theia-extension/src/node/pi-work-execution.ts`.
- New implementation/test files: `packages/pi-runtime/request-observation.mjs`, `packages/theia-extension/src/browser/work-inspector-binding.ts`, `packages/theia-extension/src/browser/work-inspector-widget.ts`, `packages/theia-extension/src/browser/work-inspector.css`, and `test/unit/work-inspector.test.mjs`. This report is the sole qualification file added.

## Result

The standard Work Inspector view opens in the bottom dock on a fresh Theia layout. Its normal view command reopens it; Theia owns docking and saved layout restoration. The default tab is created only by `initializeLayout`, which Theia invokes when no layout is restored. The view uses the selected Work panel's exact project handle and run ID, then checks the saved Work session contains that run. Selection changes discard prior entries and reject late reads. It has no controls that mutate Work. The view shows reviewed steps with **model-reported** progress, the redacted card actually present in a selected request, card sources, carried knowledge, configured context window, observed transition/reset/compaction markers, and an event log. Historical request selection remains selected as new entries arrive; Return to live follows the latest retained request.

The existing Pi worker fetch boundary observes the outgoing provider JSON after the request-local context hook. It assigns each message or tool definition to exactly one byte category: system/project instructions, tool definitions, ordinary history, carried knowledge, injected card, or JSON framing/unattributed. It captures a card only when the final outgoing user message equals the checked active card. Native compaction's separate summary request is observed without attributing a configured-but-absent card, and its usage is correlated independently from the following Work turn. The worker emits only bounded, redacted observations; the existing Work transcript stores them under the same run. Raw requests, protected tool arguments, and full duplicate conversation bodies are never saved by this path. Unsafe detail becomes an explicit omission marker rather than a saved card.

The graph uses **actual request bytes**, not inferred component tokens. Provider input totals are displayed only when reported; pending and unavailable remain distinct. No tokenizer at this boundary supplies component token counts, so they remain unavailable. The absent Off card is deterministically zero bytes and zero tokens. Peak and cumulative totals are labeled as sums of known provider-reported inputs; after an omission marker, current usage and utilization are unavailable. Configured context-window utilization is shown when input usage exists; the effective window is unavailable.

## Verification and evidence tier

- `corepack yarn workspace @dope/agent-core build` — PASS.
- `corepack yarn workspace @dope/theia-extension build` — PASS, including copying the Inspector stylesheet.
- Before the final compaction correlation correction, the seven-suite focused Work run (`work-inspector`, `pi-runtime`, `pi-work-execution`, `work-session-runtime`, `work-session-finish-race`, `agent-run-ui`, `history-work-git`) — **128/128 PASS**. This covered existing grant, tool, step settlement, Finish, transcript, and History paths on that intermediate source.
- On the final worker/request source, `node --test test/unit/pi-runtime.test.mjs test/unit/work-inspector.test.mjs` — **66/66 PASS**. `node --check` on the Pi worker and observer and `git diff --check` — PASS. The last correction only changed compaction request correlation and its focused fixtures; the broader seven-suite run was not repeated.
- The new test drives a real Pi worker process and host through a local mock HTTP provider. Off produced one observed request with zero card bytes and unavailable provider usage. A produced one request with its original card and reported 40 input tokens. B produced step 0 and 1 requests in the same Pi context; C produced step 0 and 1 requests in different Pi contexts with carried context in the second. All four modes preserved the expected provider payload count and final answer. A separate native-compaction fixture produced a summary request with zero card bytes; each observed request index had its own settled usage record. These are fixture tokens, not measurements of a real model.
- Pure record checks reconcile component byte counts to the exact outgoing JSON byte length, reject unredacted card detail, and verify credential/protected-path redaction before record creation. Binding tests check exact project handle/run selection, ambiguous focus and stale handles. Source checks cover fresh-layout registration, command binding, keyboard focus, responsive layout and semantic theme tokens. They are source-level UI checks, not visual or native interaction evidence.
- The mock-provider observation code recorded **1–3 ms per request across six Off/A/B/C requests**. That is bounded fixture overhead at this source, not a production latency or throughput claim.

## Limits and M3 handoff

At most 64 provider requests are detailed per Pi Work session; later requests receive an omission marker. A card is redacted and capped at 32 KiB, carried text at 2 KiB, and source labels at 32 items of 600 bytes. The existing transcript retains at most 2,000 records and 64 MiB per run. Missing or truncated detail is labeled in the view. Component token counts, effective context-window size, and provider usage that was not reported are unavailable. No request bodies or full tool results are duplicated for the Inspector.

M3 still needs the brief connected-browser smoke for real default/reopen/saved dock behavior, actual Work panel binding and live refresh, keyboard and narrow layout, alternate theme contrast, and one historical request selection while events arrive. Native Electron and real local-model comparative behavior remain unobserved here; the developer owns the four-mode benchmark.

PHASE_VERDICT: PASS
