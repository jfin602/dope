# P2 phase archive persistence — partial

**Source basis:** pre-task HEAD `4bfa64c3e7dd0621e350b2997653b31160afca03`, clean working tree, coherent `0.15.8`. P1's final R1 receipt records a focused PASS. This P2 work remains uncommitted for the phase runner. Historical c15-step-injection, Agent Change Locks and Phase 15 evidence were not changed.

## Implemented

- Added a run-owned `phase-archive.jsonl` under the existing `.dope/agent/runs/<run>/` owner. Records carry project/root fingerprint, task/run/phase/step/context/event and record IDs, ordered sequence, evidence kind/provenance, optional path and source revision/hash or effect ID, excerpt, explicit omission and essential flag. Research records can be referenced in Planning without copying bodies.
- Added bounded append and lookup with 512 records, 8 MiB per archive, 16 KiB per record, 8 KiB per excerpt and 50 results per query. The existing transcript and Inspector limits are independent. Records are redacted before persistence; essential records fail when clipping, redaction or omission would make the evidence incomplete. No eviction occurs. Reads fail on torn, corrupt, oversized or foreign-owner bytes. Query freshness is `unknown` unless a current source revision is supplied.
- Reused the run directory lock and synced append. Resolved append returns `committed: true`; duplicate record IDs are idempotent only for identical content. A failed or uncertain append is not acknowledged. The caller must await the result before any context reset.
- Advanced all 14 manifests, pinned internal `@dope/*` references and both Pi lock root version fields to `0.15.9`. Registered the new focused test in `test:product`; no root lockfile was created.

## Validation

- `npm run build --workspace=@dope/agent-core`: PASS after final store changes.
- `npm run build --workspace=@dope/contracts`: PASS; contracts source unchanged.
- `node --test test/unit/phase-archive-store.test.ts test/unit/agent-transcript-store.test.ts`: PASS. Focused fixtures cover restart, shared Research/Planning reference, idempotence/conflict, exact project/task/run owner, concurrent sequence, redaction, essential failure, stale/unknown freshness, missing/torn/corrupt/oversized records, injected pre-write and partial-write failures, preserved task bytes and ordinary transcript retention. The final project-ID refinement passed `node --test test/unit/phase-archive-store.test.ts`.
- Version inventory: 14/14 manifests and internal pins at `0.15.9`; Pi lock root/package both `0.15.9`; no root lock. `git diff --check`: PASS.

## Remaining

The primitives are not yet called by the Guided Research/Planning/Implementation/Verification lifecycle. Guided Start is still unavailable after P1, and P3–P5 are assigned to establish phase production and transitions. Therefore no actual brokered result, visible finding, plan or failure was archived by a live Work run in this prompt, and no reset path awaits this durable acknowledgment yet. The store tests prove the persistence seam, not end-to-end phase capture. No aggregate suite, browser, native Electron or live model was run.

**Verdict: PARTIAL.** The storage foundation and focused checks passed, but the prompt's actual capture and pre-reset use remain unverified and unwired.

## P2 foundation checkpoint adjudication — 2026-12-03

The original runner attempt above remains **PARTIAL as reported**. The owner clarified the staged gate: P2 is the [GA5 archive foundation](../implementation-plan.md); P3 captures brokered Research observations, P4 seals Planning evidence, P5 awaits archive commits before reset and records Verification, and P8 qualifies GA5 across the integrated lifecycle. P2's broad “Capture useful authorized read/results” wording was interpreted as requiring those later producers before they existed. This adjudication does not claim they ran.

**Fresh source and verification:** HEAD before checkpoint remains `4bfa64c3e7dd0621e350b2997653b31160afca03`, with only uncommitted P2 work and clarifications to unexecuted P3–P9 gates. `npm run build --workspace=@dope/agent-core` and `npm run build --workspace=@dope/contracts` passed. `node --test test/unit/phase-archive-store.test.ts test/unit/agent-transcript-store.test.ts` passed **20/20**, covering durable append/read after restart, owner scope, shared Research/Planning reference, ordering/idempotence, redaction, corrupt/torn/oversized records and uncertain writes alongside transcript retention. `npm run codex:phase:validate -- p15b` passed prompt grammar. The version inventory found **14/14 product manifests** and **20 pinned internal references** at `0.15.9`, both Pi lock root version fields at `0.15.9`, and no root package lock. `git diff --check` passed before checkpoint.

**Final P2 verdict after owner scope clarification: PASS for the assigned durable archive foundation and focused source gates.** Actual Guided producer capture and pre-reset acknowledgment remain P3–P5 obligations; P8 retains the integrated GA5 gate. This is not a live Work, browser, native, model, Phase 15, or product Gate qualification.
