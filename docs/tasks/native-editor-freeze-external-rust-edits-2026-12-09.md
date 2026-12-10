# Open issue: native editor freeze during external Rust edits

Status: **OPEN — cause not established**. Recorded 2026-12-09; investigated 2026-12-09/10. This issue does not change product code, version, Phase 15, or any historical qualification verdict.

## Incident evidence

- At approximately 18:26–18:45 CST, Codex edited files in `/home/jfin/dev/dope-agent` while `src/ipc.rs` was open in native Dope. The [18:28 screenshot](/home/jfin/Pictures/errors.png) shows red editor marks in `ipc.rs` and a terminal result of 11 passing tests. That screenshot does not identify the diagnostic provider or establish that external edits caused the later freeze.
- The incident handoff reports fresh `cargo check --all-targets` and `cargo clippy --all-targets -- -D warnings` passing in dope-agent. The configured standalone rust-analyzer `diagnostics .` reported only inactive `#[cfg(test)]` weak warnings, with no code errors. These checks are stronger evidence for source validity than the screenshot's marks, but do not prove why the editor displayed them.
- The user reported the whole IDE froze. A process sample near 18:44:56 showed the native Electron renderer at roughly 5 GB RSS with sustained CPU. About 6.3 GB system memory was available, memory PSI was zero, and the root filesystem had about 1.6 GB free (99% used). None of these readings identifies the allocation or hot code path.
- The user reported that Dope exited on its own. `coredumpctl info 309547` records a SIGBUS at 18:45:10 in a Dope **zygote**. The trace has no symbolic renderer root cause. After the installed AppImage was reopened, the user confirmed that the marks disappeared and the editor responded; renderer RSS later stabilized near 450 MB while idle.

## Source and build boundary

- Saved checkout: `main` at `8b9027764c9571e5dec9b73814e4801ec81685a2`, manifests `0.15.16`, with unrelated owner edits already present. No owner file was reset or changed for this investigation.
- Installed artifact: `dist/linux/Dope-0.15.7.AppImage`, dated 2026-12-02 18:01 CST, SHA-256 `f82b95263f3216f21a6cad8b9c57194106566a460e057b7521c6b986e0e0994e`. The embedded `Dope.desktop` reports `X-AppImage-Version=0.15.7`. That identity differs from current source `0.15.16`; the native result cannot qualify or blame current source.
- For ordinary external file edits, Theia's `FileResource` watches the file and forwards a changed-content event to `MonacoEditorModel.sync()` (`node_modules/@theia/filesystem/lib/browser/file-resource.js`, `node_modules/@theia/monaco/lib/browser/monaco-editor-model.js`). Dope's `refreshDirectEditor` in `packages/theia-extension/src/browser/agent-runtime-connection.ts` is called from Direct Work, not from an arbitrary external edit. A search of current Dope browser/node source found no additional Rust file-change listener.

## Disposable native reproduction

The installed AppImage ran under Xvfb `:92` with isolated `HOME`, `XDG_CONFIG_HOME`, `THEIA_CONFIG_DIR`, user data, and a disposable workspace at `/tmp/dope-freeze-repro-QOGXjw`. The restored user window and live Dope Agent were not touched. The disposable workspace contained a copy of dope-agent's `Cargo.toml`, `Cargo.lock`, `src`, and `examples`, without its `target` tree. `ipc.rs` was open in the native Electron renderer. The isolated profile loaded the same deployed Rust Analyzer extension with its standalone server path and the Spell Checker extension; it did not reproduce every installed user extension or the user's session state.

After restarting this isolated app with the copied Rust project, 30 external writes changed a comment at the top of the open 18 KB `ipc.rs`: 15 direct writes, then 15 write-and-rename replacements, spaced 100 ms apart. The displayed marker matched all six sampled write numbers and ended at `external edit 30`. The six renderer protocol reads took 3–10 ms. Renderer RSS rose from 410,144 to 455,516 KiB during the burst and was 448,004 KiB at a later idle sample; it did not approach the incident's roughly 5 GB. The editor remained responsive. An earlier isolated 120-write burst against a 1,000-line Rust fixture also refreshed without a stall (sampled protocol reads at most 9 ms). This is a bounded negative reproduction, not a sustained native qualification.

A deliberately invalid write and a subsequent valid write both appeared in the editor, but the isolated fixture showed no error squiggles during that check. Therefore this run does **not** qualify diagnostic generation or clearing. Preserving an older modification time with `cp -a` once left the displayed file stale until a new-timestamp write; Theia's `FileResource.isInSync()` uses the modification time. That condition differs from the reported Codex edits and has not been linked to the freeze.

The isolated AppImage logged `file-search: Failed to search ... Error: spawn ENOTDIR` twice on startup, before the edit bursts. It also appeared in earlier native package evidence. Track this as a separate packaged file-search problem unless a future trace connects it to the renderer stall.

## Remaining attribution and next evidence

| Candidate | Current finding |
| --- | --- |
| File watching / Monaco refresh | Basic external update path worked in the disposable native app, including direct and atomic writes. A long-session or rare-event failure remains possible. |
| Diagnostics / extensions | Rust Analyzer and Spell Checker ran, but the fixture did not reproduce the incident marks. Provider identity, Fingerbuddy activity, and full user extension state remain unknown. |
| Packaging | The incident artifact is older than source. Packaged file-search `ENOTDIR` is reproducible but preceded edits and did not stall the renderer in this run. |
| Resource pressure | The incident renderer's high RSS/CPU is real evidence of a renderer problem, but available memory and zero PSI do not show a system-wide memory shortage; the zygote core does not locate the renderer fault. |

On the next reproducible stall, capture the exact renderer PID and time series of RSS/CPU, a bounded renderer CPU profile and V8 heap usage through its debugging endpoint if responsive, the active diagnostic provider and extension-host/Rust Analyzer logs, and the exact file-write sequence. Preserve the first failed run. Compare an equivalent disposable run on the affected package and on a current-source build only after their build identities are recorded. Use the 99%-full filesystem as a reason to avoid an unbounded heap dump. Make a source fix only after one path or extension is implicated; keep the `ENOTDIR` packaging issue separate.
