# S2 — Agent change-lock authority entry

**Verdict: BLOCKED (2026-12-01).** The required `/docs-review` acceptance of a coherent Agent Change Locks replacement is absent. S2's entry instruction requires stopping before product code in this state.

## Exact source and entry state

- HEAD: `0fbc4684`; root and internal package manifests report `0.15.7`.
- Pre-report tracked `git diff --binary` SHA-256: `af5aba6dd64ab059feb454b5477cc9bfceb7ab672484ac33e076440b222d8d68`.
- Existing dirty state: modified `docs/tasks/p15/README.md`; seven deleted files under `docs/tasks/p15/recovery/`; untracked `docs/tasks/p15/agent-change-locks/`. The deletions and historical reports were preserved.
- `docs/decisions/0061-file-folder-change-locks.md` remains owner-approved. `docs/planning/p15/change-lock-qualification-contract.md` still declares FL1–FL9 approved. The new stack README says **NOT APPROVED OR RUN**, and `contract-proposal.md` says **NOT YET AUTHORITATIVE**. The Phase 15 README explicitly says the old contract remains authoritative until an accepted `/docs-review` replacement.
- Current backend bindings still register `ChangeLockAuthority` and the Explorer RPC, and still rebind the native filesystem provider and upload service. `withAbsoluteMutation` and its native-provider callers remain present for S3; no bindings were changed.

## Checks and route disposition

Read `BOOT.md`, `AGENTS.md`, `docs/workflow.md`, the current ADR and FL contract, the proposed AL contract, stack README, S1 audit, original P7 NOT GREEN report, and current lock references/bindings. Checked HEAD, manifest versions, working-tree state and tracked diff fingerprint. No product code, registry, disposable project or source test was changed or run. No build was run because the entry gate prohibits implementation.

| Route | S2 result |
| --- | --- |
| Agent write/edit, Direct journal/revert, Isolated operation | Not exercised; blocked before product work. |
| Candidate preflight/promotion and Codex/alternate provider | Not exercised; blocked before product work. |
| Bash, validation, protected inputs, process containment, MCP observation | Not exercised; blocked before product work. |
| Docs, Prompt Stack and Roadmap external effects | Not changed or exercised. |
| Internal `.dope` stores and developer-originated writes | Not changed or exercised. |
| Path/ancestor/alias races, restart/recovery, denial receipts, bytes/metadata | Evidence gap pending an accepted contract and S2 execution. |

The original P7 NOT GREEN report remains historical evidence. This BLOCKED entry supplies no AL or FL qualification, no feature Green, and no basis to start S3.

---

# S2 manual retry — 2026-12-01

**Verdict: NOT GREEN.** The owner subsequently applied the documentation review in `docs-review-2026-12-01.md`. ADR 0062 and AL1–AL8 are now accepted forward requirements, so the earlier BLOCKED entry above remains historical and this retry proceeded. A Roadmap origin gap and one failing focused test prevent S2 PASS. Stop before S3.

## Source and diff

- Entry and exit HEAD: `0fbc4684e21e913f78a7fc2df14c0dda8d8d2e4e`; root and package versions remain `0.15.7`. No commit, runner, old R2/R3/P7/P8, version advance, or native binding removal.
- Product/test tracked diff SHA-256 (`git diff --binary -- packages test | sha256sum`): `e1eaf9c4b56f10a334c4a3581a41d95108995a3740c47ced179bda9cc2d1b5f5`. Full tracked diff SHA-256, including the accepted owner documentation and preserved recovery deletions: `0ebf637945e6f52acaae06b44e096af87132c6e001f510b52225310ab2970b3a`. Untracked accepted ADR/contract/stack documents and this report are outside those Git diff hashes. `git diff --check` passed.
- Entry review: `BOOT.md`, `AGENTS.md`, `docs/workflow.md`, ADR 0061/FL1–FL9 historical contract, accepted ADR 0062/AL1–AL8, stack README, S1 audit, P7 NOT GREEN report, current source and bindings. The owner's seven recovery-document deletions and every historical report were left intact. Registry and test projects were disposable.
- Changed product files: `agent-core` execution, Work session/store, candidate validation, Bash broker and authority; Theia execution runtime, Docs/Prompt publication, MCP contained launch and internal stores; Chat, Project Mind, Roadmap, Planning and Software Map stores; package manifests. Changed tests are the corresponding unit suites. No `withAbsoluteMutation` or native-provider caller was removed; S3 owns them together.

## Implementation and route evidence

| Route | S2 result and limit |
| --- | --- |
| Authority and Explorer | One project-scoped registry and Explorer RPC remain. `ChangeLockAuthority` keeps revision, recursive path/ancestor/alias checks, exclusive developer setter, and short guards around real effects. The Work policy freezes project identity, revision, explicit locks and protected-input metadata hash at Start Work. The setter rejects active process views, active/unresolved Work and pending candidate review. Runtime holds the process lease through settlement; source drift is checked at validation, promotion and completion. Restarted sessions retain the policy. |
| Agent write/edit, Direct/Isolated | Existing Pi file broker, Direct journal/revert, Isolated file operations and whole-delta promotion still call `withMutation` at actual effects. Focused Direct/Isolated/workspace/Pi suites passed 67/67; authority and store suite passed within 69/69. Candidate decisions do not rely on adapter final prose. |
| Processes and tools | Bash and required validation retain contained writable views, protected-input comparison and source checks. MCP observation's pre-existing read-only `/work` mount and reviewed zero-argument tool contract were verified; its extra Phase 15 process lease was removed. Existing tool grants, sandbox, private path masks, journals and provider isolation remain. Opaque filesystem-capable tools were not added. Focused MCP/Bash/validation suite passed 42/43; the one failure is below. |
| Internal `.dope` stores | Removed broad Phase 15 wrappers from Agent, Chat, Project Mind, Planning, Notes, History, Bridge and Software Map persistence. Positive lock-held persistence tests for Agent, Chat, Project Mind, Planning, Notes and Software Map passed. Removed resulting direct package dependencies. |
| Docs and Prompt Stack | Guards now cover actual external destinations, staging/backup effects and recovery rather than internal journals. Approval, source, lease and atomicity checks remain. Focused publication suite passed 51/51, including locked-target denial, stale source and symlink cases. |
| Roadmap | Removed the `.dope` internal-state target from its general guard, retaining a narrow guard for linked/pending publication paths and linked backup. This blocks AI-originated protected external writes but also blocks some developer-originated linked-file operations; see blocker below. |
| Runtime/recovery | Targeted runtime tests passed 3/3: Direct slot/Stop, denied candidate deletion with no promotion, and fresh-backend orphan reconciliation. Work-session runtime/finish-race tests passed 10/10. The full runtime suite was not completed; an initial broad run was interrupted after prolonged execution, and a 35-second bounded run passed its first three tests before timeout. Those interruptions are not PASS evidence. |

## Commands and outcomes

- `corepack yarn workspace @dope/agent-core build`, then `@dope/chat`, `@dope/project-intelligence`, `@dope/visual-planning`, `@dope/theia-extension` builds: all passed in dependency order after the final source edits.
- `node --test test/unit/agent-store.test.ts test/unit/change-lock-authority.test.ts test/unit/chat-repository.test.ts test/unit/project-mind-storage.test.ts test/unit/visual-planning-storage.test.ts test/unit/note-persistence.test.ts`: 69/69 passed.
- `node --test test/unit/isolated-file-operations.test.ts test/unit/direct-work-journal.test.ts test/unit/agent-execution-workspace.test.ts test/unit/pi-work-execution.test.ts`: 67/67 passed.
- `node --test test/unit/roadmap-publication.test.ts test/unit/documentation-application.test.ts test/unit/planning-stack-publication.test.ts`: 51/51 passed.
- `node --test test/unit/software-map-initialization.test.ts test/unit/mcp-contained-launch.test.ts test/unit/candidate-validation.test.ts test/unit/local-tool-broker-bash.test.ts`: 42/43 passed. Repeating the failing `private temp, hard-coded /tmp, loopback and candidate copy are isolated` test alone reproduced `OSError: [Errno 101] Network is unreachable` on `socket.create_connection(('127.0.0.1', ...))` at candidate-validation test line 65. This environment failure leaves the loopback containment case unqualified; no source behavior is inferred from it.
- Targeted `agent-execution-runtime.test.ts` pattern `one denied candidate deletion|fresh backend attach|direct execution holds`: 3/3 passed. `work-session-runtime.test.ts` and `work-session-finish-race.test.ts`: 10/10 passed.
- `git diff --check`: passed.

## NOT GREEN blockers and remaining qualification

1. **Roadmap external-effect origin is ambiguous.** `RoadmapStore.locked` currently guards linked/pending external targets regardless of caller. `withAutoSyncIntent` writes a durable `syncIntent` containing revision, path and hashes, but no developer/AI origin; restart recovery cannot reconstruct it. Removing the target guard would create an AI bypass. Keeping it is the safe narrow check, but a developer-originated Roadmap linked-file sync on a locked target is denied, contrary to AL7. The route requires durable origin propagation through publication, automatic sync and recovery, with actual-effect tests for both origins. No bypass is knowingly opened on this route; its developer allowance is unqualified.
2. **Loopback containment test failed** because this environment cannot connect to its own loopback socket. The affected candidate-validation case is not passing evidence.
3. Full runtime suite, connected Explorer/GUI, real local-agent AL8 and integrated S4 regression were not run in this S2 retry. S3 still owns native-provider and `withAbsoluteMutation` removal. S2 cannot claim all required effect/race/metadata/recovery checks or a feature gate from the focused suites alone.

These failures preserve the original P7 NOT GREEN and the earlier S2 BLOCKED result. No AL1–AL8 or Phase 15 GREEN, Roadmap Gate award or S3 authorization follows.
