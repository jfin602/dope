# P4 informed Work Plan capture — NOT GREEN

**Current status (2026-12-03): P4-R1 PASS for the assigned internal Planning gate; original runner attempt NOT GREEN.** The recovery evidence is recorded below. The original result remains unchanged.

**Source basis:** pre-task HEAD `5c4570f643b1ce94f32cb846192afc32c9291c3e`, clean working tree, coherent `0.15.10`. P1-R1, P2 owner adjudication, and P3-R1 record scoped PASS checkpoints at 0.15.8, 0.15.9, and 0.15.10. Their original failed/partial reports remain unchanged. This report describes uncommitted P4 changes on 2026-12-03; the runner owns any commit. No Guided normal Start or later prompt was run.

## Change

- Added an internal `plan_submit` adapter to the existing Pi Work session. Research retains its SDK host and context; a single claimed Planning turn uses that exact context and the same selected read-only Work broker. Ordinary Guided Start remains disabled.
- Checked a bounded typed plan against archived Research findings and broker read receipts, applicable AGENTS source identities, the accepted task's original objective/instruction lines, unique step IDs and positions, grant-scoped observed/proposed file claims, and current source hashes. Structural requirement coverage is not semantic proof.
- Sealed the checked plan, requirement mapping and SHA-256 in one essential planning archive record only after a settled terminal turn and source recheck. A failed archive append cannot return a plan receipt. Planning reads are archived. No implementation or candidate write is enabled.
- Advanced all 14 manifests, 20 pinned internal references and both Pi lock root version fields to `0.15.11`. No root lockfile was created.

## Verification

- `npm run build --workspace=@dope/agent-core`: PASS.
- `npm run build --workspace=@dope/theia-extension`: PASS after final source edits.
- `node test/unit/guided-research.test.ts`: internal broker/host fixture passes the same-context Research → Planning typed submit, one durable seal, duplicate refusal, invalid/foreign/oversized/partial file and requirement cases, and unchanged project/candidate bytes. The localhost mock-provider case fails before requests: `listen EPERM: operation not permitted 127.0.0.1` in this execution sandbox. It therefore cannot prove actual provider payload continuity here.
- `node --test test/unit/mcp-work-worker.test.ts test/unit/phase-archive-store.test.ts`: PASS in the focused combined run.
- `node --test test/unit/pi-work-execution.test.ts test/unit/pi-runtime.test.mjs test/unit/phase-archive-store.test.ts test/unit/mcp-work-worker.test.ts`: 2 files passed, 2 failed. The direct `node test/unit/pi-runtime.test.mjs` rerun passed 62/63; the bounded session initialization case exited with `worker_exit`, the same unattributed class recorded in the original P3 attempt. The combined `pi-work-execution` file failed; its aggregate runner output did not identify individual cases. No cause is asserted.
- `git diff --check`: PASS. Version inventory: 14/14 manifests at `0.15.11`, no stale internal pins, Pi lock root/package at `0.15.11`, no root `package-lock.json`.

## Limits and verdict

The mandatory mock-provider payload test is blocked by localhost socket permission. A P4-specific persistence-failure, cancellation, and live source-drift capture fixture was not completed; P2/P3 archive and Research tests do not substitute for those checks. The adjacent Pi runtime and Work execution regressions are not green. The new path is internal and uncommitted. **NOT GREEN**: do not stage or commit this P4 work or advance to P5 under the runner contract.

## P4-R1 manual recovery — 2026-12-03

**Basis:** HEAD remained `5c4570f643b1ce94f32cb846192afc32c9291c3e`, with only the inspected uncommitted P4 implementation and version files before recovery. The original runner report above remains NOT GREEN for that attempt. This section records the recovered `0.15.11` source and the owner-authorized manual checkpoint gate.

The localhost mock provider ran in this environment. Its real provider → Pi worker → retained host → Work broker → archive fixture first failed with `worker_protocol` after `research_submit`. The host's lifecycle-event validator recognized `research_submit` but omitted the newly registered `plan_submit`. Adding that exact internal event name repaired the provider-backed Research → Planning path; the fixture captures five provider requests, an actual brokered read and finding, the unchanged SDK context and source-bearing Planning request, then one typed plan submission and durable seal. No broader tool authority was added.

Planning now treats every failed tool callback as a sticky denial for that turn. A model cannot attempt a forbidden write, Bash or validation call, receive a denial, then submit an otherwise valid plan and seal it. New disposable boundary cases prove failed plan archive append, cancellation after submission but before settlement, candidate source drift before seal, denied effects, invalid or duplicate submission, and partial or truncated turns produce no plan record. Existing and expanded structural checks reject forged, foreign, stale or duplicate evidence; missing or unknown requirements; malformed or oversized steps; missing or false rule identities; and unsupported observed/proposed file claims. A reopened archive's plan ID, SHA-256 and exact requirement mapping agree with an independent checked-plan recomputation. These are structural and provenance checks, not semantic proof of plan quality.

**Final-source verification:**

- `npm run build --workspace=@dope/agent-core`: PASS.
- `npm run build --workspace=@dope/theia-extension`: PASS after final source edits.
- `node test/unit/guided-research.test.ts`: **5/5 PASS**, including the provider-backed Research → Planning fixture and a Planning case that exercises ten failure scenarios with unchanged project bytes; its deliberate source-drift scenario changes only the disposable candidate as the test stimulus.
- `node --test test/unit/mcp-work-worker.test.ts test/unit/phase-archive-store.test.ts`: **9/9 PASS**.
- `node test/unit/pi-work-execution.test.ts`: **28/28 PASS** on the final source.
- `node test/unit/pi-runtime.test.mjs`: **63/63 PASS** on the final source.
- `npm run codex:phase:validate -- p15b`: PASS. `git diff --check`: PASS. The final inventory found all 14 manifests and 20 pinned internal references at `0.15.11`, both Pi runtime lock root version fields at `0.15.11`, and no root package-lock.json.

The original adjacent Pi Work/runtime failures did not reproduce; their cause remains unattributed. The source is an internal P4 Planning path only. No live model, native UI, ordinary Guided Start, implementation transition, full Guided lifecycle, Phase 15 closeout or product Gate is claimed. **Final P4-R1 verdict: PASS for the assigned GA3 Planning gate and checkpoint progression to P5.**
