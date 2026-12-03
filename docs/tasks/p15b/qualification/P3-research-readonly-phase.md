# P3 Research read-only phase — NOT GREEN

**Source basis:** pre-task HEAD `fc808a79b452804a952cd28287f06614e1e17e0f`, clean working tree, coherent `0.15.9`. P1's R1 checkpoint and P2's owner-adjudicated archive-foundation checkpoint both record scoped PASS; P2's original runner PARTIAL remains preserved. This report describes uncommitted P3 working-tree changes on 2026-12-03. No implementation commit or later prompt was run.

## Implemented

- Added an internal `startGuidedResearch` adapter entry that checks the saved Guided task, run, grant and exact accepted task before opening Pi. Ordinary `start` still rejects Guided. Research sends the accepted objective and instructions plus broker-checked applicable AGENTS instructions, with no reviewed-step card or prior segment prompt.
- Offered only selected `read`, `ls`, `find` and the internal typed `research_submit` control. A selected `read` is required to establish file evidence. The broker callback rejects write, edit, Bash, validation, unselected and unknown calls before their effects, while preserving the existing grant, source, nested AGENTS and MCP checks. The only optional MCP route remains the reviewed server-info observation.
- Captured terminal broker results and denials in P2's durable phase archive, with run/context/tool IDs, safe bounded excerpts and the broker's verified file source hash for successful reads. The typed findings submission requires distinct IDs of completed, retained file reads and bounded nonempty summaries. A settled, nonempty, nontruncated turn, unchanged source fingerprint and durable finding records are required before Research completes. The Pi host and context remain open for P4 Planning; no plan, reset, implementation, Finish or authority promotion occurs here.
- Advanced 14 root/app/package manifests and pinned internal references from `0.15.9` to `0.15.10`, including both Pi runtime lock root fields. No root lockfile was created and unrelated lock entries were not changed. Registered the new focused Research test in `test:product`.

## Verified

- `npm run build --workspace=@dope/agent-core` and `npm run build --workspace=@dope/theia-extension`: PASS after source changes.
- `node test/unit/guided-research.test.ts`: 2/2 PASS after final source edits. Disposable fixtures prove accepted task and AGENTS routing, an actual brokered README read archived with its source identity, a typed findings receipt, and the same unreleased Pi context for Planning. Mutating write, shell command, validation, unselected edit, stale/empty/duplicate findings, truncated answer and empty answer cannot progress; fixture project and candidate bytes remain unchanged.
- `node test/unit/mcp-work-worker.test.ts`: 3/3 PASS. The mock provider receives only the selected read and typed submission tool in the Research request and returns correlated calls; existing MCP worker fixtures pass.
- Focused combined run: change-lock authority, change-lock native functionality and MCP observation authority passed. `git diff --check`: PASS. Final inventory: 14/14 manifests at `0.15.10`, no stale pinned internal `0.15.9` reference, Pi lock root/package both `0.15.10`, no root package lock.

## Unresolved required regressions

- `node test/unit/pi-work-execution.test.ts`: 20/28 PASS. Eight existing tool/Bash/Direct-write/validation fixtures failed with denied or unavailable results. Their cause was not established; similar failures appeared in P1's original attempt and did not reproduce in its later R1 check, but that history does not reclassify this P3 result.
- `node test/unit/local-tool-broker-bash.test.ts`: 0/1, `BASH_UNAVAILABLE` where the fixture expected completion.
- `node test/unit/pi-runtime.test.mjs`: 62/63 PASS; one bundled worker initialization case exited with `worker_exit`.
- The Research fixture uses an actual broker callback and a separate mock-provider worker payload. It does not yet exercise a full provider-to-host-to-broker chain in one test, or a Research-specific cancellation fixture. No live model, browser, native Electron, integrated Guided lifecycle, plan seal, context reset or Phase 15 qualification is claimed.

**Verdict: NOT GREEN.** The internal P3 path and focused positive/negative fixtures pass, but required adjacent regressions failed or remain unverified. The runner must stop before staging or committing this working tree.

## P3-R1 manual recovery — 2026-12-03

**Basis:** HEAD remained `fc808a79b452804a952cd28287f06614e1e17e0f` with the original uncommitted P3 implementation, this recovery prompt and its README link. The original runner verdict above remains NOT GREEN for that attempt. This section reports the repaired `0.15.10` source before the owner-authorized checkpoint; it does not retroactively change the failed run.

The three failed adjacent checks passed on the existing P3 tree before repair: `node test/unit/pi-work-execution.test.ts` **28/28**, `node test/unit/local-tool-broker-bash.test.ts` **1/1**, and `node test/unit/pi-runtime.test.mjs` **63/63**. The original eight denials, `BASH_UNAVAILABLE` and `worker_exit` were not reproduced or causally attributed. No broker permission, sandbox, validation or lock rule was relaxed.

The new real mock-provider → child Pi worker → `PiRuntimeHost` → Work broker → durable archive fixture initially failed with `worker_protocol` after the first read. It exposed a concrete P3 integration defect: host lifecycle-event validation omitted the internal `research_submit` tool even though its call schema was registered. The host now accepts that exact internal event name while retaining its selected-tool, schema-hash and Work-session checks. The fixture proves the provider sees only `read` and typed `research_submit`, receives the exact accepted task and AGENTS instruction, observes the brokered read before submission, persists a verified read identity and linked finding, and returns the same unreleased SDK context to Planning. Project and candidate bytes stay unchanged.

Findings now carry an exact quote checked against the **retained brokered read text**, in addition to a distinct completed observation ID and bounded explanation. Unsupported quotes, including text from an unrelated source, cannot cite that read. This is deterministic provenance/structural grounding, not semantic proof that a summary fully addresses the task. A source hash is archived only for a verified successful read; failed and non-file observations do not mislabel output hashes as source identities. Added cancellation after a completed read and injected essential finding-archive failure fixtures: neither settles Research, stores a finding or retains a Planning context. Existing direct write, Bash, validation, unselected edit, stale/empty/duplicate submission, truncated/empty final and unchanged-byte negatives remain in the focused Research tests.

**Final-source verification:**

- `npm run build --workspace=@dope/agent-core` and `npm run build --workspace=@dope/theia-extension`: PASS after source changes; the extension build was repeated after the host and archive refinements.
- `node test/unit/guided-research.test.ts`: **4/4 PASS** after the final test/source edits.
- `node test/unit/mcp-work-worker.test.ts`: **3/3 PASS** with the new pinned submission schema.
- `node test/unit/pi-work-execution.test.ts`: **28/28 PASS** after the host/source repair.
- `node test/unit/local-tool-broker-bash.test.ts`: **1/1 PASS** after repair.
- `node test/unit/pi-runtime.test.mjs`: **63/63 PASS** after repair.
- `node --test --test-concurrency=1 test/unit/mcp-work-observation-authority.test.ts test/unit/change-lock-authority.test.ts test/unit/change-lock-native-functionality.test.ts`: **12/12 PASS**.
- `node test/unit/phase-archive-store.test.ts`: **6/6 PASS**.
- `npm run codex:phase:validate -- p15b` and `git diff --check`: PASS. Version inventory: **14/14 manifests** at `0.15.10`, no stale pinned internal `0.15.9` references, Pi runtime lock root/package metadata both `0.15.10`, and no root package lockfile.

**Final P3-R1 verdict: PASS for the assigned internal Guided Research/GA2 gate.** It proves a brokered, archived, settled Research boundary and same-context handoff for P4 on this source. It does not seal a plan, reset context, implement, enable ordinary Guided Start, qualify the complete lifecycle, run a live model or native UI, close Phase 15, or award a product Gate. The original intermittent adjacent failures remain unattributed.
