# P1 strategy consolidation — partial implementation

**Source basis:** pre-task HEAD `8798dfdfe8f75be532ea9e14941d042a62e6bb97`; clean working tree before this task. This report describes uncommitted working-tree changes on 2026-12-03. It does not qualify P1, Guided execution, Phase 15, or a product Gate.

## Changed source

- Advanced all 14 root/app/package manifests, pinned internal `@dope/*` references and existing Pi runtime lock root metadata from coherent `0.15.7` to `0.15.8`. No root lockfile was created.
- Narrowed strategy identities in task/run/session/history contracts to `standard` and `guided`. The UI defaults to Standard and displays Guided as unavailable. UI and backend Start reject Guided; the Pi adapter rejects Guided before opening a session. Old `off`, `sequential` and `isolated-steps` task/run/session identities are rejected rather than mapped into a new run.
- Removed manual Work Step drafting, editing and review RPCs, store writers, parser/export, and current preparation/Inspector controls. Existing owner bytes in `work-step-drafts` were not deleted. Standard Pi Work sends no Work Card and retains its ordinary continuous host session. Direct/Isolated modes, grants, selected tools, source controls, candidate review, hosted selection and final validation remain in their existing owners.
- Added bounded, run-local Guided phase identity and parser for Research, Planning, Implementation and Verification, with monotonic phase/context/step transition checks in the existing Work session store. This is an internal foundation; normal Guided Start remains unavailable until P8.

## Removal inventory and retained historical references

The live four-choice UI, manual draft action, draft RPC and store mutation route, frozen Standard rule-card composer, old strategy enum and old executable strategy parsing have been removed. `composeWorkStepCard`, Pi context replacement and worker card injection remain as reusable internal primitives for later Guided integration; they are not an enabled strategy. ADR 0063, `c15-step-injection` records, Agent Change Locks reports, older qualification evidence, and saved owner data remain historical. The current Work UI contract labels the December 2 mode description as historical.

## Validation

- `npm run build --workspace=@dope/agent-core`, then `@dope/contracts`, then `@dope/theia-extension`: PASS after final source edits.
- `node test/unit/agent-core.test.ts`: 9/9 PASS, including old identity rejection and Guided phase-state checks.
- `node test/unit/agent-store.test.ts`: 13/13 PASS.
- `node test/unit/agent-run-ui.test.ts`: 12/12 PASS, including Standard default, Guided unavailable, and hosted/grant behavior.
- Focused Pi adapter tests for Standard no card and old/Guided rejection: PASS with a mock host.
- Full `pi-work-execution.test.ts`: 19/27 PASS; eight tool/Bash/validation fixtures returned denied or unavailable results. The cause was not established here. These material authority checks cannot be waived.
- `work-session-runtime.test.ts` and `work-inspector.test.mjs` mock-provider cases: blocked by `listen EPERM: operation not permitted 127.0.0.1` in this environment. Exact Standard outgoing payload and continuous-context acceptance remain unverified at that tier.
- `git diff --check`: PASS. Version inventory: 14/14 manifests at `0.15.8`, zero stale pinned internal references, Pi lock root and package version both `0.15.8`.

## Remaining for P1 qualification

Resolve or attribute the eight Pi tool fixture failures and run the mock-provider Work session/Inspector cases where loopback listeners are permitted. Check saved old-run History behavior under the strict new parser: unsupported executable state stops explicitly, but historical list/inspection behavior has not been qualified. The Guided phase transition foundation has no normal executable caller yet by design. No runner staging or commit was performed.

**Verdict: PARTIAL.**

## P1-R1 recovery — 2026-12-03

**Basis:** same pre-task HEAD `8798dfdfe8f75be532ea9e14941d042a62e6bb97` and uncommitted P1 source. The original PARTIAL result above remains the truthful result of its first attempt. The [bounded recovery prompt](../recovery/P1-R1-historical-inspection.txt) and this section record subsequent evidence before the owner-authorized P1 checkpoint.

Saved retired-strategy tasks and runs still fail the execution parsers on direct read. A bounded read-only discriminator in `AgentStore` lets active lists omit only unsupported old tasks and terminal old runs, so current Work remains selectable. An old run that is still pending or active makes active run listing fail closed; change-lock checks cannot silently overlook it. History displays same-project old records as unavailable opaque references, retains later current task/run entries, and omits foreign-project records. No saved owner bytes are changed and no old execution reader, alias or migration is restored.

**Fresh validation after recovery:**

- `npm run build --workspace=@dope/agent-core` and `npm run build --workspace=@dope/theia-extension`: PASS after final source edits. The original `@dope/contracts` build remains PASS; its source did not change in recovery.
- `node --test test/unit/agent-core.test.ts test/unit/agent-run-ui.test.ts test/unit/work-session-runtime.test.ts test/unit/work-inspector.test.mjs test/unit/pi-work-execution.test.ts test/unit/mcp-work-worker.test.ts`: **55/55 PASS**, including Pi broker/tool/Direct/Isolated authority cases, old and Guided refusal, Standard zero-card outgoing request and continuous context, Inspector request composition and worker checks.
- `node --test test/unit/history-work-git.test.ts test/unit/agent-store.test.ts test/unit/work-selection.test.ts`: **44/44 PASS**. The historical fixture verifies direct old-state rejection, old terminal listing isolation, current records after old records, foreign project exclusion, owner-byte preservation and active old-run fail-closed behavior. The final History-only rerun after the project-isolation refinement passed **9/9**.
- Version inventory: **14/14 manifests** and pinned internal references at `0.15.8`; Pi lock package and root metadata at `0.15.8`; no root lockfile. `git diff --check`: PASS.

The first attempt's eight Pi fixture failures and loopback `EPERM` remain **unattributed**, not reclassified as a known code or environment cause. They did not reproduce in the fresh focused run. Historical old-state references are intentionally unavailable for execution and show only safe metadata; full old task/run contents require preserved original evidence. Guided normal Start remains unavailable until P8. No live model, native Electron or benchmark claim follows from this P1 check.

**Final P1 verdict after R1: PASS for the assigned P1 foundation and focused source gates.** This is not Guided integration, Phase 15 or product Gate qualification. P2–P9 were not run here.
