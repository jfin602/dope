# P7 — Integrated change lock security and regression gate

**Result: NOT GREEN.** A protected Planning collection was changed through a feature-enabled backend route. This is a material FL5/FL8 authority failure, so P7 stopped before version advance, aggregate registration, builds, or the consolidated test run. P8 must not start from this result. Phase 15 remains open.

## Source and preflight

- Pre-task HEAD: `e17aaf2383ad675233f378b0ef3cacae4300448b`; clean working tree. Product manifests, internal pins, and Pi runtime lock metadata are coherent at `0.15.7`; no root `package-lock.json`.
- P6 records an actual scoped PASS in `P6-editor.md`. P4's owner-scoped PASS explicitly retained direct project stores, Roadmap transitions, app-initiated processes, and native assembled-app effects as unproven. P5/P6 did not close those gaps.
- Current backend binds `PlanningStore` as a singleton and exposes it through `VisualPlanningBackend.mutate`. `PlanningStore.mutate` writes `.dope/planning-maps.json` without `ChangeLockAuthority.withMutation`. The active Explorer lock controls therefore coexist with a reachable writer outside the common authority.

## Disposable security probe

Ran a Node 24 fixture using the built `PlanningStore` and `ChangeLockAuthority` APIs. The fixture created a temporary project and separate temporary lock registry, wrote planning revision 1, set an explicit lock on `.dope/planning-maps.json` at lock revision 1, then requested planning revision 2. It removed the entire fixture afterward; no owner project was touched.

| Observation | Result |
| --- | --- |
| Lock state | `explicit: true`, revision `1` |
| Protected file SHA-256 before | `627f7d0117ff1da6be3c31c85ff47b277d72ca0304aab487dcc23f45c0cc4b7e` |
| Planning mutation receipt | **FULFILLED**, revision `2`; no `CHANGE_LOCKED` denial |
| Protected file SHA-256 after | `96da2f8afd190df915347b0465866ac414c827fb9eaec0d27a4824ba78e4e7de` |
| Protected bytes | Changed while the lock was effective |

## FL1–FL8 coverage at this stop

| Contract | Current evidence |
| --- | --- |
| FL1 Explorer/editor | P5/P6 scoped tests passed on prior checkpoints; integrated GUI deferred to P8. |
| FL2 Persistence | P1 scoped restart/corruption tests passed previously; not rerun on P7 source. |
| FL3 Inheritance | P1/P2 scoped tests passed previously; not rerun on P7 source. |
| FL4 Agent writes | P2 scoped Pi and candidate tests passed previously; not rerun on P7 source. |
| FL5 Bypass resistance | **FAILED:** locked Planning collection changed through an unguarded backend writer. |
| FL6 Work lifecycle | P2/P3 scoped tests passed previously; integrated transitions not run. |
| FL7 Normal operation | Previous focused positive cases exist; integrated suite not run. |
| FL8 Other mutation routes | **FAILED:** Planning mutation bypass. P4 inventory gaps also remain unresolved. |

The requested P7 affected-package builds and consolidated `node --test` invocation were **not run** after this security failure; P7 test count is **0**. No prior security negatives were upgraded to final-source PASS. No `0.15.8` files or product code were changed. The bypass needs a guarded mutation lease covering the actual Planning effect and a failing-then-passing backend regression. The other P4 direct-writer and app process gaps need inventory and proof before the full P7 gate can be repeated. Real GUI/model qualification remains P8-only after P7 passes.

## Repair continuation on the same P7 task

**Latest result: NOT GREEN.** The initial observations above remain the original stop evidence. This continuation changed source, then found another reachable protected-write bypass. Entry HEAD remains `e17aaf2383ad675233f378b0ef3cacae4300448b`; current work is uncommitted on `0.15.7`. The tracked diff fingerprint is SHA-256 `386c0ceed3e54c2b602c75f9b94902c5ee911462943b55aa04f72c83f98953ec` (`git diff --binary`); the report is untracked. No root lockfile or external dependency package was added. The `0.15.8` version advance is withheld because the mandatory security gate fails.

Planning mutation, rebase and adoption now hold `ChangeLockAuthority.withMutation` through their effects. Adoption includes the Planning collection and architecture/marker outputs in one lease. Project Mind mutation/migration, Chat repository transactions and activity logs, Bridge approvals and History focus writes now use the same authority. Chat conservatively guards its whole internal Chats subtree because a transaction can create, replace or remove multiple files. The new Planning, Project Mind and Chat negative tests assert unchanged protected bytes, attributable `CHANGE_LOCKED` denials and unlocked recovery. The root explicit `test:product` aggregate now includes the four existing change-lock suites and Bridge approval regression; it has 113 unique test references. This is partial repair evidence, not proof of all feature routes.

### Disposable exact-effect probes

Both probes used temporary project and registry directories removed after the command; no owner project was changed. The actual built store APIs and lock authority were used.

| Route with effective explicit lock | Protected fingerprint before | After | Receipt |
| --- | --- | --- | --- |
| `.dope/planning-maps.json` via `PlanningStore.mutate` | SHA-256 `6bcaa9ef0d71ccf49e14bc9b91cb766da055c9ce2f85c32b7b61eb65d3a20f27` | Same | `CHANGE_LOCKED: .dope/planning-maps.json` |
| `.dope/agent/tasks` via `AgentStore.createTask` | SHA-256 of sorted directory entries `ef1d403baed622836650d4e731337195e8be693d0c4521788baffed053a37c5b` | `ee556ac1b32f5d5e07a208bae4884ee99ee4cb0af112ca98651da20669a7aedd` | **Fulfilled; `two.json` created** |

An earlier disposable Chat probe also observed a locked `.dope/chats/index.json` change (SHA-256 `7827581b3f72ffb50e94d781ebe42d50d59d72849b40416a51ed93df7216aa2d` to `5514f6b5958f914afe48328bb4dfdce909b1e93f2afac98c4ab66d8577db27b4`). The new Chat test denies this path and checks byte equality. The remaining Agent Store result is a material FL5/FL8 failure. Its folder and file creation occurs outside the common mutation lease; the record is reachable from Work creation. The other unproven direct stores and app process paths in P4 still need their own inventory and effects proof.

### Checks performed on the repair tree

| Check | Outcome |
| --- | --- |
| `corepack yarn workspace @dope/visual-planning build` | PASS (rebuilt after final Planning edit) |
| `corepack yarn workspace @dope/project-intelligence build` | PASS |
| `corepack yarn workspace @dope/chat build` | PASS |
| `corepack yarn workspace @dope/theia-extension build` | PASS (rebuilt after History fix) |
| `node --test test/unit/visual-planning-storage.test.ts` | 7/7 PASS |
| `node --test test/unit/project-mind-storage.test.ts` | 9/9 PASS |
| `node --test test/unit/chat-repository.test.ts` | 27/27 PASS |
| `node --test test/unit/planning-bridge-approvals.test.ts test/unit/history-focus.test.ts` | 10/10 PASS after a validation-order repair; the first run was 9/10 |
| `git diff --check` | PASS |

These are 53 passing targeted tests across four invocations, including the new negatives. The required single consolidated P7 suite across Work, process, publisher, editor, Explorer and lock tests was not run after the Agent Store bypass. Full `npm run check`, GUI and local-model proof remain P8 responsibilities only after P7 passes. No environment limitation was used to excuse the failed authority effect.

| Contract | Latest disposition |
| --- | --- |
| FL1 | P5/P6 prior scoped PASS; final integrated Explorer/editor suite pending. |
| FL2 | P1 prior scoped PASS; final restart/project-switch integration pending. |
| FL3 | P1/P2 prior scoped PASS; final alias/ancestor integration pending. |
| FL4 | P2 prior scoped PASS; final real broker negative rerun pending. |
| FL5 | **FAIL:** locked Agent Store task folder accepted a new task file; process/TOCTOU integration pending. |
| FL6 | P2/P3 prior scoped PASS; Direct/Isolated lifecycle and active-process transitions pending. |
| FL7 | New Planning, Project Mind and Chat unlocked recovery tests pass; full normal-operation suite pending. |
| FL8 | **FAIL:** Agent Store is an unguarded project writer; Bridge/History changes have only existing positive suites, and further direct stores, publisher/MCP and app routes remain unqualified. |

P7 cannot pass or produce a `0.15.8` checkpoint from this tree. Repair the Agent Store effect boundary, complete the remaining route inventory, then run the consolidated final-source gate before considering P8. Phase 15 remains open; no feature Green or next prompt is claimed.

## Second repair and route audit (2026-12-01)

**Result remains NOT GREEN.** The Agent Store bypass above is historical failure evidence from the earlier source. This continuation repaired it and found a separate app process authority gap. Entry HEAD is still `e17aaf2383ad675233f378b0ef3cacae4300448b`; all work is uncommitted at product version `0.15.7`. The current tracked `git diff --binary` SHA-256 is `d0fea9e105a91c79157a8a6734e34b0d9b7f35ce0dc01b95e79b567ac5e98be8`. This report remains untracked. No owner project was mutated, no dependency was changed, and no root package lockfile was created.

`AgentStore` now holds the common `ChangeLockAuthority.withMutation` lease across directory creation, task/run/work-session/sequence/action records, candidate snapshots and partials, transcripts, events, steering and map impact writes. The public mutation wrappers cover the filesystem effect and cleanup without nested authority leases. The new disposable regression failed before the repair (`Missing expected rejection`) and passes afterward. It checks direct and inherited task-folder locks, byte and directory-metadata preservation, unlock recovery, and a concurrent lock change waiting for an in-flight effect. The built store's exact-effect probe produced `CHANGE_LOCKED: .dope/agent/tasks`; `one.json` SHA-256 stayed `1c554cc4023af79275506f9b12772488f6d0beeafc48859c6ea5b7c7525360ba`, directory `mtimeMs` stayed `1796168543494.8894`, and entries remained `["one.json"]`. This timestamp describes only the disposable fixture and is not an owner-project value.

The Software Map backend had another reachable project writer: synthesis recovery/checkpoints/review drafts and architecture initialization/replacement called code-analysis file writers without a lock lease. Its backend effect calls now guard `.dope/smap-analysis.json`, `.dope/architecture.json` and `.dope/smap.json` as applicable. Planning adoption already holds one outer lease over architecture/marker writes, so the new backend guard does not nest inside that adoption path. The new disposable backend regression denies initialization and synthesis under a `.dope` folder lock, checks unchanged directory entries and `mtimeMs`, then succeeds after unlock. This is source-level regression evidence, not assembled-app qualification.

| Check on this continuation | Result |
| --- | --- |
| `corepack yarn workspace @dope/agent-core build` | PASS |
| `corepack yarn workspace @dope/theia-extension build` | PASS |
| `node --test test/unit/agent-store.test.ts` | 12/12 PASS |
| `node --test test/unit/software-map-initialization.test.ts` | 29/29 PASS; a later focused rerun of the expanded lock test also passed |
| `git diff --check` | PASS |
| Explicit `test:product` aggregate | 113 unique test-file references, zero duplicates; both new regressions are already registered once |

**Blocking route:** The assembled browser and Electron manifests enable `@theia/terminal`, `@theia/process`, `@theia/debug` and `@theia/scm`. The actual backend module rebinds `DiskFileSystemProvider` and upload service for locks, but does not bind a lock-aware terminal, task, debug or process owner. Theia's `ShellTerminalServer.create` constructs a shell process from client options; it does not use `ChangeLockAuthority`, a protected filesystem view or lock-change process reconciliation. An app-launched shell can therefore act outside the native filesystem provider boundary. Task, debug, SCM and plugin effects have likewise not been proven to pass through a lock-aware owner. This is an FL5/FL8 authority blocker; the current evidence cannot establish that an active lock stops all Dope-controlled app process writes. No protected-write claim from a live assembled terminal is made here. The remaining registry access via selected tools and process-route containment require exact-effect proof before P7 can pass.

| Contract | Disposition on this source |
| --- | --- |
| FL1–FL3 | Earlier scoped authority/Explorer/editor evidence; no final consolidated run. |
| FL4 | Earlier Pi negatives remain executable, but not rerun in the P7 consolidated command. |
| FL5 | Agent Store regression repaired; app-launched process and remaining alias/TOCTOU route proof incomplete. **NOT GREEN.** |
| FL6 | In-flight Agent Store transition passes; Direct/Isolated and active process transition matrix remains unrun. |
| FL7 | Agent Store and Software Map unlock recovery pass; full normal-operation matrix remains unrun. |
| FL8 | Software Map backend and Agent Store repaired; terminal/task/debug/SCM/plugin effects remain unguarded or unproven. **NOT GREEN.** |

Because FL5/FL8 remains a mandatory authority blocker, the required single consolidated P7 `node --test` invocation across lock, Work, process, publisher, editor and Explorer suites was not run. The 41 passing tests above are focused repair evidence only. Coherent version advance to `0.15.8` is withheld; full `npm run check` and connected GUI/model proof remain P8-only after a passing P7. P7 has not earned integrated implementation PASS or feature Green, and P8 was not run.
