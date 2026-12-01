# P4 — Other project mutation routes

**Result: owner-scoped PASS for P4 progression.** Entry HEAD was `4a97b3d6a73321e5390618c16bea674763e59b0c` (`0.15.4`) with a clean tree. P1–P3 have scoped PASS reports. The first P4 attempt reported NOT GREEN and left uncommitted `0.15.5` work. The repair found a reproducible locked Note save bypass and a combined-suite fixture cleanup race. Both are fixed and the focused suite passes on the checkpoint source. This is a progression result under the owner's explicit narrowed gate, not whole-feature FL1–FL9 qualification.

## Implementation

- Root/product manifests and the Pi runtime lock metadata are aligned at `0.15.5` without new dependencies or a root lockfile.
- Docs application and reconciliation hold one change-lock mutation lease across target files, side files, and the journal. Mixed locked/unlocked proposals are denied before writes.
- Both Prompt Stack publication paths hold one lease across destination files, metadata, and publication lock. A locked task folder is denied before creation.
- The contained external MCP launcher denies launch whenever the project has a lock. A process-view lease requests termination of an active session before a lock revision is published.
- `RoadmapStore.locked` now preflights its current index, revision archive, sync journal, linked document, pending document, and backup under a change-lock mutation lease. Reviewed publication and greenfield creation add their proposed destination paths. This covers tested publication paths, but is not yet proof for every Roadmap transition and recovery path.
- The Theia disk file provider and upload service have guarded subclasses for create/write, update/search-replace, delete, rename, copy, and upload. A write-handle lease now spans open, truncation, writes, and close so a lock cannot be published between those effects. Direct negative and in-flight lock tests pass. The provider still needs a full application-level proof that the replacement binding owns all native effects.
- Legacy `NoteStore.save` now holds a mutation lease before its Project Mind side lock or any Note bytes are changed. The locked Note negative verifies unchanged bytes and directory contents; unlock restores ordinary save.

## Owner progression decision

After reviewing the first NOT GREEN report, the owner designated two hard blockers for this P4 checkpoint: the observed `NoteStore.save` bypass and the combined focused test failure. The owner accepted broader direct-writer inventory and Roadmap transition coverage as follow-up scope, did not require active external MCP session lock-change proof, and took responsibility for native application confirmation. Those unproven areas remain visible below and must not be described as technically qualified by this checkpoint. The lock controls remain unpublished for P5/P6.

## Route inventory and outstanding boundary

| Route | Disposition |
| --- | --- |
| Pi write/edit, Direct journal/revert, Isolated candidate operation and promotion | P2 scoped PASS; unchanged in P4. |
| Bash test/build and independent validation processes | P3 scoped PASS; unchanged in P4. |
| Docs application/recovery and Prompt Stack publication | Guarded here; focused negative and ordinary unlocked tests pass. |
| Roadmap publication, linked document sync, archive/recovery | Guard added at `RoadmapStore.locked`; tested publication denial passes, but full transition and recovery effect inventory is not complete. |
| Native file provider and upload service | Guarded subclasses added; direct filesystem and open/write serialization tests pass, but assembled-app binding proof remains. |
| Opaque external MCP | Denied before launch while a lock exists; full MCP launch suite passes on this host. Active-session lock-change was not independently exercised. |
| Other registered project stores | The observed `NoteStore.save` bypass is fixed and negatively tested. `PlanningStore`, `ProjectMindStore`, Planning Bridge approvals, History Focus, and possibly further backend writers use direct Node filesystem calls; their full boundaries remain unproven and are owner-accepted follow-up scope. |
| Native terminal, task/debug process, SCM and VS Code plugin host | The browser/electron manifests include these modules. Theia terminal and plugin host launch child processes outside the disk file provider. Model tool registration has no apparent direct Theia terminal command, but an end-to-end reachability/containment proof is still missing. Developer-run external OS processes are outside Dope's controlled mutation guarantee; this does not establish that app-initiated process routes are safe. |
| Generic agent access to registry/setter | No direct model-callable lock setter was added. Full registered-tool proof remains outstanding. |

This is an observed inventory, not a completeness claim.

## Verification on the repair tree

- `@dope/agent-core`, `@dope/project-intelligence`, and `@dope/theia-extension` builds passed; the Theia extension was rebuilt after the final Note guard.
- The focused eight-file suite passed **74/74** on the repaired source: authority, native filesystem, Docs application, Prompt Stack, Roadmap publication, MCP authority, MCP contained launch, and Note persistence. It includes the previously failing Chat backend approval test and a new locked Note save negative with unlock positive.
- The earlier combined run's `ENOTEMPTY` cleanup came from disposing `ChatBackend` while it still held an asynchronously released lease. The test now awaits the explicit release before disposal. The earlier host socket `EPERM` did not recur.
- The original disposable Note probe changed locked bytes; the same route is now covered by the passing negative test. No real owner project or live Work run was used.
- `git diff --check` passed.

The unproven direct stores, Roadmap transitions, app-initiated process/SCM/plugin routes, native runtime binding, and active-session behavior remain outside this owner-scoped P4 progression result. P7/P8 must assess the feature as a whole; this checkpoint does not award whole-feature or Phase 15 GREEN.
