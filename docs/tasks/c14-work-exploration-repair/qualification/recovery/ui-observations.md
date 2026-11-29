# P4-R1 recovery 1 — connected browser observations

Observed 2026-11-28 local / 2026-11-29 UTC in the Codex connected in-app browser at `http://127.0.0.1:3000`, served from the rebuilt checkout recorded in [exact-source-hashes.txt](exact-source-hashes.txt). These are visible UI observations, separate from the saved owner records in `accept/` and `reject/`.

| Stage | Fresh Accept project `/tmp/dope-c14-p4r1-base-_6grbyrl` | Fresh Reject project `/tmp/dope-c14-p4r1-base-wb6b748t` |
| --- | --- | --- |
| Prepare Work | `Isolated Work`; exact local `gemma-4-a4b-98e-v7-coderx-it`; `read`, `edit`, `run_validation`; `scripts/check-phase01.sh` | Same separately reviewed choices |
| Locked Work configuration | `Mode: isolated · Isolated Work`; grant `916cefb7-84f7-4a17-8880-b1fff6cef61e` revision 1; selected tools and denied effect ceiling displayed | `Mode: isolated · Isolated Work`; grant `608fa178-2656-4bfb-8c52-927dad027fcb` revision 1; same selected tools and effect ceiling |
| Work conversation | Saved Work transcript showed completed `read`, `edit`, and `run_validation` calls. Candidate review said `Candidate held for developer review. No changes applied. Isolated Work candidate`, `src/game.js`, and Dope validation passed. Exact one-line candidate diff was inspected. | Same transcript/tool/review state, independently on the Reject project. |
| Decision | `Accepted · completed · candidate applied`; Run Details said `Candidate accepted; 1 file applied` and required validation passed. | `Rejected · candidate not applied`; Run Details said `Candidate rejected; no changes applied`, required validation passed, and outcome `Developer rejected candidate`. |
| History after Refresh History | Task `ce3b71e6-3910-4cc0-9cc0-64e7fcc40020`: `AgentTask (isolated)`. Run `16da0122-1b94-4ecd-91a3-0669b549ffc4`: `Isolated Work: completed · validation passed · promotion applied`. | Task `7bb6f108-d86a-44b4-91f0-3ffe41899a02`: `AgentTask (isolated)`. Run `3661185b-fcb8-4552-a3a2-7d74c8f2d8c1`: `Isolated Work: cancelled · validation passed · promotion not-applied`. |
| After browser backend restart and page reload | The same task and run History labels appeared. Opening the saved run showed `Accepted · completed · candidate applied`, the saved transcript, and passed validation. | The same task and run History labels appeared. Opening the saved run showed `Rejected · candidate not applied`, the saved transcript, and passed validation. |

The accepted fixture had only `M src/game.js` after promotion. The rejected fixture remained Git clean. The persisted records and independent audit are in [live-summary.json](live-summary.json), [live-audit.json](live-audit.json), `accept/`, and `reject/`.
