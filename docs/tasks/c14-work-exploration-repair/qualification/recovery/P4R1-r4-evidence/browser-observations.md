# P4-R1 recovery 4 — connected browser observations

This is an observation log, not a substitute for the saved Work records. Both URLs opened fresh disposable Git projects. The persistent LittleJS project was not used for Work. The browser served the final browser bundles listed in `final-source-boundary.json`; the Pi worker source hash was `addc45a81bab7a14e94c8abababcfbebc890906fec87d29520853a357bbabd18` throughout both live runs.

## Primary Direct run

- Project: `/tmp/dope-c14-p4r1-base-ae38r47a`; run `61b1453c-5899-4cde-a15b-536b116e05d9`; grant `70e260ed-03eb-4b12-b01d-ba18f86b0935`, revision 1. The connected Work review selected exactly `read`, `ls`, `find`, and `inspect_repository`; Direct mode and local `gemma-4-a4b-98e-v7-coderx-it` were displayed.
- The real model emitted explicit `path:null`. The Work transcript displayed two `ls · Needs action` rows for invalid arguments, followed by completed `ls`, `find`, and `inspect_repository` rows. Its final response distinguished `failed: INVALID_ARGUMENTS` from successful `scripts/` and `./scripts/` results. Each normal relative form normalized to `scripts`; see `primary/call-audit.json`.
- While this Work was active, the normal Work message composer was given the literal execution-workspace directory `/tmp/dope-execution-4i9gxb/work/scripts/` with its trailing slash and a request for `ls`, `find`, and `inspect_repository`. The automatic review rejected the message with **“Agent state contains credential or private-path shaped text”** (message ID `f7c0bf50-0cf3-4bcf-8078-0cf7c4c603ad`). The attempt stopped. The rejected message did not enter Pi or the saved Work transcript; no absolute-path terminal receipt exists. No alternate spelling or bypass was tried.
- The run was finished through the connected Work UI. The UI reported no configured project tests. The saved run ended `completed`, with zero changed files and clean Git; the fixture source and canary hashes are in `primary/fixture-integrity.json`.

## Fresh traced Direct run

- Project: `/tmp/dope-c14-p4r1-base-lbewyeui`; run `d1d9b19b-9e63-490a-af40-40cdd1d51037`; grant `a6f6a85a-5b8b-43ca-b06d-ab9f4419124f`, revision 1. The connected Start Work review selected exactly `ls` and `find` in Direct mode, after the AI Center verified the loaded local model's Coding Agent tools.
- The real model emitted `ls(path:null)` twice. The UI showed both as `ls · Needs action` and displayed the model's reasoning that the returned `INVALID_ARGUMENTS` required a corrected string path. The same turn then showed `ls · scripts/ · Completed` and `find · scripts · Completed`; the final response listed all three tool outcomes. Raw local provider outputs are retained in `model-trace-provider.json`. The saved run has four terminal calls: two recoverable invalid calls and two completed read-only calls, in `trace/call-audit.json`.
- The run was finished in the Work UI. The saved run ended `completed`; Git remained clean and source/canary hashes are in `trace/fixture-integrity.json`. The actual Find subprocess trace is indexed by `find-process-trace-manifest.json`.

The browser observations above do not establish owner-native Electron behavior. The absolute-path review rejection occurred before a live-model tool call; the earlier bound adapter absolute-path result remains a separate evidence tier.
