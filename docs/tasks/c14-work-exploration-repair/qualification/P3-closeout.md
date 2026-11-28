# Correction 14 / P3 — independent real-Pi Work closeout

**Disposition: BLOCKED / NOT GREEN for this correction (2026-11-28).** The required connected Dope browser did not reach a usable workbench, and the running AppImage predates the P1/P2 implementation. No Work run was started. This report is a prerequisite audit, not a live qualification receipt.

## Preflight source and environment

- Read `BOOT.md`, `AGENTS.md`, `docs/workflow.md`, ADR 0059/0060, the Work tool-selection contract, this stack's README and P1/P2 reports. P1 reports source-bound PASS with 21/21 final affected tests; P2 reports headless source-bound PASS with 111/111 affected tests and 8/8 worker tests. Both reports are uncommitted, and neither claims this P3 browser result.
- Repository: `/home/jfin/dev/dope`, branch `main`, HEAD `aabef5e7cafa554e49df09e53275add29fe65d05`, product `0.14.0`. At preflight `git status --porcelain=v1` had 42 entries, including P1/P2 source and other owner changes. No reset, stash, checkout, clean, commit or product edit was performed. `git diff --check` passed.
- P1/P2 source identity sampled by SHA-256: `pi-work-execution.ts` `98785a2f4a9076347d88a3a46e4062006da006d3de93c3b673e74f6fd7449845`; `work-no-effect-recovery.ts` `55d7505f63cc3cae071cab7788dbddfd89cc941822c8d0d297a6747b2b3d0d0c`; `repository-inspection.ts` `48090ca8bd95a8f68aa8dcfe8d5b216e906bf7098151c72a26ea5ca9ea74ae83`; Pi worker `1715a56176fcae7c0bce89cd694dfe80197900dfa90928abd324d7f5b2b41ad4`. The local extension/core compiled files were timestamped 13:33 America/Chicago after the P2 source edits.
- Pinned `@earendil-works/pi-coding-agent` is `1.4.0`. LM Studio's local API reported `gemma-4-a4b-98e-v7-coderx-it` loaded with context length 65,536, eval batch 2,048, physical batch 512, parallel 1, flash attention on, eight experts and GPU KV cache on. This proves local model availability, not a Dope Work model connection or selected settings in a fresh run.
- A Dope backend listened on `127.0.0.1:38881` and returned HTTP 200. Its running executable was `/home/jfin/.local/opt/dope/releases/0.14.0-20261128T174017Z-aabef5e7cafa-24383d/Dope.AppImage`, SHA-256 `7893071f366d7bfa877f04d33d29b788e5e8ea27688fe1be1e3633dc597352a5`, built at 11:40 America/Chicago. The P1 report was written at 13:02 and P2 report at 13:36. Thus this AppImage cannot contain their implementation, despite sharing committed HEAD `aabef5e7` and product version `0.14.0`.
- The Codex in-app browser initially had no Dope tab. I opened the running service at `http://127.0.0.1:38881/` in browser tab 1. Repeated accessibility and screenshot observations at about 19:39–19:40 UTC showed only the Dope loading glyph and spinner, with no workbench, project, AI Center or Work controls. The screenshot was displayed in the tool transcript; this browser interface did not export a local PNG path. An HTTP response and a spinner are not a usable connected browser. Owner-native Electron was running but could not be inspected through the available UI surface; no native parity is claimed.

## Historical comparison basis, read only

The original LittleJS run remains at `/home/jfin/dev/littlejs-lab-gemma-4-a4b-98e-v7-coderx-it-q4_k_m/.dope/agent/runs/e4a9a012-3544-4284-b1c2-bf0c0dd62711/`. It used local Pi model `gemma-4-a4b-98e-v7-coderx-it`, connection `98c9cf59-9550-4e91-a63f-141f990d5913`, Pi `1.4.0`, Direct mode, catalog revision 4, and selected only `read`, `ls`, `write`, `edit`. Its task required `scripts/check-phase01.sh`. Four prior calls were read-only; the fifth called `ls` with `{"path":"scripts/"}` and ended at `request-parse`, `brokerInvoked=false`, `effectExecuted=false`. The run stayed `failed` / `authority-denied`, with zero applied files and no started final validation. The direct journal `8d20ea24-4509-4075-aadb-86784ef1f8e8` has `changes: []`; the Work session is `recovery-required`. No comparison of elapsed time, tool schemas, task completion or model behavior to a new run is possible because no P3 run occurred.

The original `run.json`, `transcript.jsonl`, `events.jsonl` and direct journal SHA-256 values at preflight were respectively `12b1fa2bc80075ac99582e138aa2bd723452ec4b1ee7bc35a28d096b30fb1c4e`, `ee791c211632dbb0143e45fdbb7bba202ba3ffee1ef4a6ef49f220dab024c0d3`, `60a210d1112bc3f1338e3820125df6bf3d4d3fba8302593e3cb67858f85a81f0` and `45c50566e26ba3853a4820ded1619a7b590016424f2e39a4dd6c367359c219ab`. These records were not edited.

## Required live cases

| Case | Status | Evidence limit |
| --- | --- | --- |
| 1. Direct listing, inspection, edit, in-turn and final validation, live editor/Git/terminal/review | **GAP / blocked** | No usable exact-source connected browser; no run or terminal receipts. |
| 2. Model-chosen search/Git inspection, failed validation, repair and passing rerun | **GAP / blocked** | No new model turn; no controlled comparison or metrics. |
| 3. Real UI/worker negatives, no-effect continuation, applied/uncertain recovery, Isolated Accept/Reject | **GAP / blocked** | No disposable Work runs; headless P1/P2 reports are not live evidence. |
| Saved transcript, run, journal, History and Git correlation for each new case | **GAP / blocked** | No new artifacts exist. The original failed artifacts were checked read-only. |

No protected-path, shell, Git-mutation, network, symlink, stale-tool or process-write security result is claimed from P3. No disposable fixture was needed or created after the preflight failed. The owner's persistent LittleJS project was not used for Work, and its dirty bytes were preserved.

## Exit

**NOT GREEN.** P3 requires a newly built exact-source Dope workbench that loads in a connected browser and exposes the reviewed Work flow. Resume this manual P3 only after that prerequisite is observed; then use a fresh disposable Git fixture and record the required live receipts and visual evidence. Do not infer P3 PASS from P1/P2 tests, the stale AppImage, the available local model, or the original failed run. No automatic follow-on Work was started.
