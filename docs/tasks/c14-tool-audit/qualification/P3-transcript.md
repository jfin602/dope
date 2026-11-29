# P3 Work transcript append and recovery — 2026-11-29

**Verdict: PASS for this focused implementation.** Pre-task and final pre-commit HEAD: `865bb8949387c57316bbba41e6515ebced339a4a`. The working tree was clean at entry; the three P3 source/test changes and this report remain uncommitted for the phase runner. Root and package manifests remain `0.14.0`; pinned Pi Coding Agent remains `1.4.0`.

P1's same-source recovery report records PASS, and its final runtime/worker source hashes match this checkout. P2's PASS report names three changed source/test hashes; all three match this checkout. Neither report is a product or live Work qualification. ADR 0060's 2026-11-27 local Pi transcript amendment governs the exact captured local arguments, results, reasoning and final text here.

## Change and recovery contract

`AgentStore.appendTranscript` now appends one JSONL record and syncs the file instead of writing a new whole-log temporary file for every observation. First creation uses `0600`, exclusive creation, no-follow open and a synced parent directory. Existing per-run locking, record validation, command start/finish joining, pagination, sequence order and 2,000-record/64-MiB limits remain. Existing `transcript.jsonl` files are read and extended in place; no migration or historical byte rewrite occurs. The cache holds byte count instead of a second growing copy of transcript text.

If a write stops mid-record, a fresh reader exposes the complete prefix and a synthetic final `transcript-incomplete` marker, including when the tail ends in an incomplete UTF-8 code point. Further writes refuse the incomplete stream. A failure before any bytes are written leaves the previous complete prefix. A write or sync failure after writing starts reports an uncertain outcome and requires re-reading before retry. A complete line can be visible after a sync error, so the caller must treat that error as uncertain. Work presentation now describes the incomplete marker as either a recording limit or interrupted write. A missing terminal Work receipt is not promoted into a completed or applied effect.

Source SHA-256 after implementation: `agent-store.ts` `b349e494845d0090fe881d92befa23767b388e292b49fee2610fbbcffc9f3ef0`; `work-conversation-presentation.ts` `2a267fb2748173b0d97ea96684acedacc609dd28105801ce8b011757f8e9e9ed`; `agent-transcript-store.test.ts` `7112201db94d4bdd686856c20bb1a70c804771b45142797b646d21bb79e9138e`. `transcript.ts` remains unchanged at `c6791306c9c8d026b5519c3392d46f8004ff26f0cf88e3000aa5ef79840f0985`.

## Validation

- `corepack yarn workspace @dope/agent-core build`: PASS, once before tests importing `lib/`.
- `node --test --test-isolation=none test/unit/agent-transcript-store.test.ts test/unit/agent-runtime-transcript.test.ts test/unit/work-transcript-presentation.test.ts test/unit/work-no-effect-recovery.test.ts`: **23/23 PASS** on final source. This covers 1,000 mixed exact local Pi records, pages, restart, command joins, old-format JSONL reload, the 2,000-record and 64-MiB incomplete markers, pre-write failure, partial final receipt, torn UTF-8, symlink/path negatives and Work display/recovery. The first run before the torn UTF-8 test was added passed 22/22; the final run is authoritative.
- `git diff --check`: PASS. No browser, live model, full aggregate, Work Run, version or Gate change.

## Bounded fixture measurement

On Linux x64, AMD Ryzen AI 9 465, a disposable `/tmp` run appended the same 1,000 synthetic 160-character Work details through actual `AgentStore.appendTranscript`. The baseline class was transpiled from pre-task `HEAD:packages/agent-core/src/node/agent-store.ts`; the changed class was the compiled P3 class. Each run had its own fresh task/run store. A wrapper counted bytes passed to the transcript write method; elapsed wall time includes store validation, locking, file writes and sync, but excludes task/run setup. Counts exclude lock and temporary metadata. These are one-run fixture observations, not a general speed guarantee.

| Records | Baseline cumulative transcript bytes / elapsed | P3 cumulative transcript bytes / elapsed |
| ---: | ---: | ---: |
| 250 | 9,901,649 / 807 ms | 79,034 / 570 ms |
| 500 | 39,606,024 / 1,658 ms | 158,284 / 1,154 ms |
| 1,000 | 158,452,276 / 3,599 ms | 316,786 / 2,340 ms |

The byte count grows with each record under P3; the baseline rewrites every prior byte. The first attempt to generate the baseline from a Node child process met `spawnSync git EPERM` in this environment; a read-only shell `git show` supplied the same HEAD source for the successful run. No benchmark artifact remains in the repository.

## Remaining boundary

The failure tests inject partial writes and fresh-process reloads; they do not simulate physical power loss or a filesystem that acknowledges `fsync` before durable media commit. A complete line after a sync error remains an uncertain result for the caller. P4 owns the later worker/model-facing receipt integration and P5 owns final live qualification. This P3 PASS does not award either gate.
