# P6 — Native editor read-only and save protection

**Result: PASS for the P6 runner scope.** Phase 15 remains open; FL1–FL9 integrated and live qualification remain for P7/P8.

- Entry HEAD: `9358e011ec467b1cfa2777e40bd450bc29625d23`; clean working tree; coherent `0.15.6` manifests. P5's owner-scoped PASS is recorded in `P5-explorer.md`; its earlier blocked attempt and P4 inventory limits remain historical evidence.
- Candidate version: `0.15.7` in root/product manifests, internal pins and Pi runtime lock metadata. Dependencies unchanged; no root lockfile. All implementation remains uncommitted for the runner.
- The native Theia `FileResourceResolver` now decorates project file resources with current backend lock state. The existing Monaco editor consumes its read-only event, displays the native tab padlock and a message directing the developer to unlock the file or ancestor in Explorer. It keeps existing resource read-only state, dirty content and proposal tab restrictions. It refreshes open resources after Explorer lock changes, workspace changes and window focus, and checks backend state before every resource save. A locked or unavailable state blocks saves without reporting the dirty buffer saved; unlock permits the existing native save path.
- The existing backend `ChangeLockFileSystemProvider` still holds `ChangeLockAuthority.withAbsoluteMutation` across actual write, update, create, delete, copy and both rename endpoints. Frontend state is advisory; stale or forged client saves still reach this guard. The P5 backend activation gate is enabled only with this P6 editor guard wired.

## Focused validation

- `corepack yarn workspace @dope/theia-extension build` — PASS on candidate source.
- `node --test test/unit/change-lock-editor.test.ts test/unit/change-lock-explorer.test.ts test/unit/native-doc-editor-modes.test.ts test/unit/native-doc-editor-proposal.test.ts test/unit/change-lock-native-filesystem.test.ts` — PASS, 5 files. Disposable fixture checks retained dirty content, manual/autosave denial, inherited folder protection, forged write/update/replace/move denial, unlock and ordinary save. Existing proposal and native mode checks pass.
- `git diff --check` — PASS. Product version scan finds no `0.15.6` references in manifests or runtime lock metadata; root `package-lock.json` absent.

Browser/native GUI and local-model behavior are not claimed by this runner prompt; P8 owns independent connected qualification. P4's owner-scoped route-inventory limits remain for P7/P8 and are not silently upgraded by this editor result.
