# P5 — Native Explorer change-lock controls

**Result: BLOCKED at preflight.** No Explorer controls were activated or advertised, and no product source or version was changed.

- Pre-task HEAD: `08bd9c205368df222907b241f34579b46583a2ff`; working tree was clean. Product manifests are at `0.15.5`.
- P4 has an owner-scoped PASS for progression, but its route inventory explicitly leaves direct project stores, Roadmap transitions and recovery, app-initiated process/SCM/plugin paths, native assembled-app binding, and active-session behavior unproven. The P4 report says this is not an inventory-completeness claim and that lock controls remain unpublished for P5/P6.
- P5's stop condition says to block rather than advertise protection if the P4 inventory has an unresolved route. Publishing usable Lock Changes / Unlock Changes commands now would present effective protection before those mutation routes are established. P6 native save work alone would not close every listed route.
- No tests or build were run because implementation stopped at the security/evidence preflight. The requested Explorer test and direct GUI qualification remain pending; GUI qualification belongs to P8.

Resume P5 only after the unresolved reachable mutation routes are guarded or proven unreachable, with a source-bound update to the inventory. Then implement the native controls against backend authority, keep activation gated through P6, and run the requested focused tests and package build. This report does not award FL1–FL9 or Phase 15 qualification.

## Owner-scoped recovery on the same P4 checkpoint

The owner had already narrowed P4's progression blockers to the observed Note save bypass and the combined focused-test failure. Both were repaired and committed in `08bd9c20` with a PASS receipt. The direct writer, Roadmap, active MCP session, and owner-native items in that report remain follow-up qualification scope. This P5 recovery applies that owner decision to progression only; it does not erase the blocked attempt above or assert that the route inventory is complete.

The Explorer now has Lock Changes and Unlock Changes commands registered on the native navigator modification menu. Its selected project file or folder is resolved from the native tree selection; root rows, non-file URIs, and selections outside the navigator are ineligible. Explicit and inherited states have separate right-edge padlock presentation and tooltips. An inherited-only Unlock explains the ancestor path without changing the registry. The controller reads backend state, uses its revision for a change, updates only after the backend returns, invalidates child and older in-flight reads after a folder change, and clears state on workspace switch. Failed reads or mutations show an error and disable further change until refresh. The row layout retains the native icon, inline creation row, search, and narrow filename truncation.

The backend RPC delegates reads and writes to the existing `ChangeLockAuthority`. **Activation remains off in the backend** until P6 completes native editor/save protection; the frontend hides its menu and indicators while the backend reports unavailable, and a direct setter call is rejected. P6 must deliberately enable that single backend gate after its required protection is verified. No live lock control or whole-feature protection is claimed by P5.

Root/product manifests, internal pins, and Pi runtime lock metadata are coherent at `0.15.6`; no dependency was added. The changed Theia package builds. `change-lock-explorer`, `explorer-roadmap-navigation`, `theia-baseline`, `dope-theme`, and `native-doc-editor-modes` focused tests pass **23/23**; the final controller revision and backend gate check were rerun before the checkpoint. No separate inline-row test existed in `test/unit`; the existing native Explorer navigation assertions and Theia build cover the preserved row integration. `git diff --check` passes. Direct GUI, native editor/save behavior, and FL1–FL9 integrated qualification remain for P6–P8.

**P5 recovery result: owner-scoped PASS for runner progression to P6, with activation held.**
