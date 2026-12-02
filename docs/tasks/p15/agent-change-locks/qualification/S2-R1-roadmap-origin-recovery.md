# S2-R1 — Roadmap origin recovery and S2 qualification

**2026-12-01 verdict: S2 PASS on the uncommitted source identified below.** This repairs the two blockers in the earlier manual S2 NOT GREEN retry. The earlier BLOCKED entry, NOT GREEN retry, and original P7 NOT GREEN report remain unchanged. S2 PASS clears S3's entry prerequisite; it does not run S3, qualify AL1–AL8 as an integrated feature, award a Roadmap Gate, or close Phase 15.

## Source and preservation

- HEAD: `0fbc4684e21e913f78a7fc2df14c0dda8d8d2e4e`. Root and the five built internal package manifests remain `0.15.7`. No runner, commit, version advance, reset, stash, clean, old R2/R3/P7/P8, or S3 source work occurred.
- Full tracked binary diff SHA-256: `375169d5607832bd61ca700199144cc325b520df339e08e53f8d04963450a9b0`. Product/test tracked binary diff SHA-256 (`packages` and `test`): `85c42e285bc7ccf4aae5445f0d9b84ea1e7236259ab2d342ef88688dd409f0de`.
- Before this report was added, `git ls-files --others --exclude-standard -z | xargs -0 -r sha256sum | sha256sum` yielded `99c630169d4e95f81a3060f0d112c92b5be509894c447fd04d6555d39c278956`. Its 12 untracked inputs were ADR 0062, the AL contract, and `docs/tasks/p15/agent-change-locks/{README.md,S1-audit-basis.md,S2-R1-roadmap-origin-recovery.txt,S2-agent-authority.txt,S3-explorer-editor-work.txt,S4-integrated-regression.txt,S5-manual-qualification.txt,contract-proposal.md,docs-review-2026-12-01.md,qualification/S2-agent-authority.md}`. This new report is excluded from its own pre-report digest.
- The owner's seven deleted `docs/tasks/p15/recovery/` paths, accepted documents, other uncommitted S2 work and tests, and every historical verdict remain in the working tree. The original `qualification/S2-agent-authority.md` was not edited. Disposable projects and lock registries supplied the tests.
- S2-R1 changed `roadmap-store.ts`, `roadmap-auto-sync.ts`, `roadmap-gate-domain.ts`, `roadmap-document-patch.ts`, `project-planning-actions.ts`, `roadmap-action-runtime.ts`, `backend-module.ts`, the candidate-validation test, and the Roadmap publication, Gate document, restore, Chat publication, native stage, and Planning action tests. The full tracked diff also contains the pre-existing uncommitted S2 changes listed by `git status`; the two hashes above identify that combined source exactly.

## Roadmap external-effect routes

| Route | Trusted origin and effect result |
| --- | --- |
| Direct developer Roadmap and Explorer controls | The Roadmap service binding selects `developer` in the backend for direct Planning actions, publication, Gate patch, restore and phase amendment. The RPC has no caller-supplied origin. Linked writes retain the checked publisher, source hashes and approval checks, and succeed under an agent change lock. |
| Chat and native AI proposals | The Chat runtime, Chat publication and `RoadmapNativeStageOwner` retain `agent` origin even after human review/acceptance. An agent-locked linked target denies the actual external effect. A model argument cannot choose `developer`. |
| Typed Planning actions and undo | The backend constructs separate trusted action runtimes; `ProjectPlanningActions` carries their origin through preview, Apply and Undo to the store. The direct developer path succeeds on a locked linked file; the Chat path leaves its Roadmap index revision but cannot write the locked file. |
| Publication and interrupted publication | Before a new pending marker, publication checks the target and staging path. The pending marker durably records origin. After restart, settlement rechecks target, backup and staging effects at the actual writer. Agent recovery denies a locked destination with no new destination bytes; developer recovery completes the checked publication. Missing origin stops for review. |
| Automatic linked sync and reconciliation | Each canonical sync intent durably records origin before asynchronous work. The side journal validates the same origin. Reconciliation retains that intent; a later developer revision cannot upgrade an unresolved agent intent. Recovery checks target, backup and generated staging paths, including ancestors and hard-link aliases, at the actual effect. Agent denial leaves source bytes and metadata unchanged with a failed sync receipt; developer recovery completes under the same lock. Missing or malformed intent/journal origin stops before an external effect. |
| Gate document patch and backup recovery | A patch checks its external target/staging paths before its pending marker, records origin in that marker, and rechecks at publication. Restart recovery uses the durable origin while settling target and backup. Agent denial leaves the pending state and external bytes intact; developer recovery completes. |
| Restore and other revisions | Linked restore uses the trusted origin in its durable sync intent and the common checked writer. Evidence and routine `.dope` Roadmap state remain internal. Retired schema-1 write routes fail before effects. |

`RoadmapStore.locked` now only serializes Roadmap state; it no longer applies an agent file lock to routine `.dope` persistence. The narrow external-effect wrapper rejects an unknown origin and invokes `ChangeLockAuthority.withMutation` for agent effects against the target, `.dope-pending-backup`, and any staging/abandoned paths. The existing authority checks recursive ancestors and aliases. Developer effects still execute the same source, approval and atomic file writer checks. The guard is re-entered at the real effect after preview and after restart; a preflight check prevents known lock denial from creating a new pending marker.

Tests exercise locked AI denial with unchanged index/bytes/mtime/inode where applicable, developer success on the same locked path, both origins after restart with durable publication/sync/Gate intents and journals, reconciliation, backup recovery, an agent hard-link alias, parent symlink substitution, source drift and stale review, and ordinary unlocked operation. Internal `.dope` Roadmap persistence succeeds while `.dope` is agent locked. No unclassified Roadmap project-file write route was found in the inspected store, auto-sync, Gate domain, backend, Chat, native stage and caller paths.

## Validation network disposition

`CandidateValidationRunner` creates a separate `unshare --net` validation namespace and a disposable candidate copy. Its contract excludes host network access; it does not require the namespace loopback interface to be configured. The test now permits an unavailable in-namespace local connection while keeping the host loopback listener as a required negative probe. It also probes external and private network addresses, checks private host temp and authoritative paths are invisible in the sandbox, and verifies authoritative candidate bytes and host temp bytes remain unchanged. This does not assert that local-only loopback is always usable for validation commands. The test still runs and passes; no containment filter was relaxed.

## Final-source verification

All results below are on the final product/test source identified above, after building `agent-core`, `chat`, `project-intelligence`, `visual-planning`, and `theia-extension` in dependency order with `npm run build -w @dope/<package>`; all five builds passed.

| Command scope | Result |
| --- | --- |
| Roadmap publication, Gate document, restore, native stage, Chat publication and Planning action unit files | 80/80 PASS |
| Agent, Chat, Project Mind, Planning, Notes and Software Map internal-store files | 90/90 PASS |
| Candidate validation, Bash broker, MCP contained launch and change-lock authority files, run serially | 22/22 PASS |
| Direct journal, isolated file operations, execution workspace, Pi Work, Docs application and Prompt Stack publisher files, run serially | 86/86 PASS |
| Codex execution, Direct runtime, Explorer lock and Roadmap Work evidence files | 35/35 PASS |
| Full agent execution runtime, Work-session runtime and finish-race files | 52/52 PASS |
| `git diff --check` | PASS |

The first concurrent Direct/publisher attempt was 85/86 because a Pi callback did not arrive within its 12-second test wait; that case passed alone and in the final serial 86/86 run. The first concurrent containment attempt had an MCP startup-lifetime timing failure and was interrupted; its MCP file passed alone 5/5 and the final serial containment run passed 22/22. The earlier runtime run interrupted by the final preview-origin edit was not counted; the final full runtime run completed 52/52. These attempts remain reported rather than relabeled as passes.

## Scope limit and progression

S2's agent authority boundary and the previously unrun material runtime, route, race and recovery checks have passing source/test evidence here. No live connected Explorer or native Electron qualification was performed. S3 owns native provider and `withAbsoluteMutation` cleanup; S4 owns integrated AL1–AL7 regression; S5 owns GUI and real-model AL8 qualification. The original P7 NOT GREEN and Phase 15 OPEN statuses remain in force. Changes remain uncommitted at `0.15.7`.
