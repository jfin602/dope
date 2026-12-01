# Phase 15 — Test-Driven Development (TDD)

**Owner-approved scope, 2026-12-01. Status: OPEN; initial milestone planned, not implemented or qualified.**

The objective is dependable agent implementation against developer-approved acceptance requirements. Determine the rest of the phase through actual use after the initial milestone; do not predefine the complete TDD architecture.

## Entry and version

Preserve the historical [0.15.0 baseline](baseline.md) and Phase 14 owner disposition. The inspected GitHub main at review was `981c5e376b0da45dc131cfbd0be513aa9279313b`, root version `0.15.1`, already introduced by `1a5c1586239d265734ca6e28d4067a14abfe30b9` (Explorer row alignment and inline creation), followed by Chat/tool fixes. Start locking work from the existing 0.15.1 source; never overwrite, regress or relabel that checkpoint. Verify actual local HEAD, dirty state and coherent manifests before implementation; subsequent version targets must follow current runner grammar.

## Initial milestone — File & Folder Change Locks

Implement only [ADR 0061](../../decisions/0061-file-folder-change-locks.md), independently qualify it against [FL1–FL9](change-lock-qualification-contract.md), and stop. A developer manually locks tests, fixtures or configuration via the existing Explorer. Existing authorized read/search and test execution remain possible; agent mutation is denied through the existing Dope authority and containment boundaries. This is a general-purpose feature, not a testing subsystem.

Use a bounded dependency-ordered prompt stack, current workflow and focused checks followed by one independent manual qualification closeout. A deliberate owner Run is separate from docs and prompt authoring. No auto-run or phase advancement.

## Mandatory stop

Upon terminal locking qualification, record exact source, version, test results, live observations and gaps. Stop execution and return control to the developer. A successful result qualifies only locking. Phase 15 remains OPEN; no full TDD Green, no phase closeout, no next milestone or Phase 16 activation, even on success. A failed security or behavior gate stops progression; preserve actual evidence.

## Deferred / unassigned

No auto-locking, dedicated test-authoring agent, TDD orchestration controller, automatic repair loops, new testing framework, Pi Sitter integration or PlayCanvas development in this campaign. Subsequent testing and scope decisions belong to the owner. Living Software Knowledge Model remains unassigned future work. Historical Phase 14 and earlier technical gaps remain intact.
