# Correction 14 / P8 — owner-directed inspection retirement

**Date:** 2026-11-30. **HEAD:** `ce915653407e62bfc2041c1ec509e364dc27175a`. This is an uncommitted correction to the stopped P8 working tree, not a runner checkpoint or a new P8 PASS. The original [P8 PARTIAL report](P8-functional-parity.md) remains the evidence for that earlier source. Product version remains `0.14.13` and pinned Pi remains `1.4.0`.

The owner directed removal of `inspect_repository` after P8 retained it. Its model-facing catalog entry, worker schema/description, host name, adapter/parser/handler, chooser text, prompt text, old implementation, stale generated library files and operation-specific tests were removed. Work catalog revision is 10; saved revision-9 selections require a fresh review and old tool calls fail closed. `run_validation` remains an exact approved in-turn target and independent Dope final validation remains unchanged.

Dope still derives source-bound Work deltas, Direct journal effects, Isolated review diffs and candidate snapshots through its existing Work owners. The model can inspect known files with `read`, discover paths with `ls`/`find`, and search contents through separately selected confined `bash`; no read-only selection acquires process authority implicitly. The model no longer receives an in-turn Git-like status/diff tool or read-grant-only literal content search. This is a deliberate capability reduction under the owner's removal instruction, so full model-facing functional parity with retired `inspect_repository` is **not established**. Private Git control stays masked from Bash.

## Verification on this working tree

- Agent core and Theia extension builds: PASS.
- Pi 1.4.0 integrity check: PASS.
- Work selection and absolute-path tests: 16/16 PASS.
- Targeted Pi worker registration/host tests: 2/2 PASS, including rejection of the retired tool name.
- Targeted Pi Work Direct/Isolated, validation and forged-call tests: 4/4 PASS.
- Active `packages` source search: no `inspect_repository`, `repository-inspection` or parser reference remains.
- `git diff --check`: PASS.
- Combined Pi runtime/Work run: 84/100 PASS. Fifteen failures in `pi-runtime.test.mjs` include old Chat/Planning `read_file`/`list_files` expectations and related broker cases; one Work test assertion was corrected and passes in the targeted rerun. The original P8 candidate-validation and legacy Direct-journal gaps were not resolved by this removal.

**Status: PARTIAL.** P9 and P10 remain unexecuted. No model, connected browser, owner-project Work run, full final-source security qualification, Roadmap Gate award or commit is claimed.
