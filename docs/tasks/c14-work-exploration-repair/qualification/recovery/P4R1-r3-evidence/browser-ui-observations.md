# Recovery 3 connected-browser UI observations

All observations below used the connected Codex in-app browser at `http://localhost:3000` against the recorded browser build and the selected LM Studio Pi model. They are accessibility-tree observations, not a substitute for saved run records. Fixture paths and run/grant IDs are in `model-grants-and-schema.json` and `fixture-audit.json`.

## Direct path, edit, and render

- On `/tmp/dope-c14-r3-direct-path`, the reviewed Direct selection was `read, ls, find, edit, inspect_repository, run_validation`, with only `scripts/check-phase01.sh` for validation. The tool transcript showed equal `ls`, `find`, and repository inspection results for `scripts/` and `./scripts/`; the saved receipts normalize both to `scripts`.
- The model read and edited `./src/game.js`. In-turn validation failed before the edit and passed afterward; Dope's separate final validation passed after **Finish Work**. Review Changes showed `src/game.js · applied`; History after refresh showed `AgentTask (direct)` and `Direct Work: completed · 1 applied · 0 reverted · 0 revert conflicts · validation passed`.
- The preview before the edit showed the red point high above the green ring. The corrected preview showed the red point centered in the ring. The canonical diff contains only the Y mapping correction. This fixture was cloned without the ignored canary, so no canary claim is made for this run.

## Literal bound absolute path

- On a separate fresh Direct fixture, the first real Pi turn completed `ls("scripts/")`. Its active execution workspace was `/tmp/dope-execution-OOJx3A/work`.
- In the connected browser's Work message composer, an exact request for `ls`, `find`, and `inspect_repository` on `/tmp/dope-execution-OOJx3A/work/scripts/` (one trailing slash) was submitted through **Queue message**. The UI returned **“Agent state contains credential or private-path shaped text”**. The text stayed unconfirmed; no absolute-path tool call appeared in the saved transcript. The live path attempt stopped there. The earlier R2 bound-adapter result and the new R3 bound-adapter audit are separate injected evidence.
- **Stop Work** cancelled that no-effect run. A new reviewed Direct segment used a fresh Pi session and grant, completed `ls("./scripts/")`, and retained the earlier canceled conversation. After backend restart, Work listed both the canceled and completed items, and History showed both `AgentTask (direct)` entries and the corresponding Direct run statuses. The two saved grants differ.

## Real-model malformed `ls`

- On `/tmp/dope-c14-r3-direct-malformed`, only `ls` was selected. The prompt requested `{"path":null}` followed by `{"path":"scripts/"}`. The browser transcript showed `ls · . · Completed` and `ls · scripts/ · Completed`.
- The raw provider trace contains `{"path":null}` for the first generated call. The saved selected-tool request contains `{}` and a completed root listing. The second selected call contains `{"path":"scripts/"}` and completed. No live `INVALID_ARGUMENTS` terminal occurred. The model's final prose distinguished its intended null from the actual root listing. See `malformed-call-audit.json`.

## Isolated decisions and mode truth

- Isolated Reject on `/tmp/dope-c14-r3-isolated-reject`: the locked Work card after restart showed `Mode: isolated · Isolated Work`, model `gemma-4-a4b-98e-v7-coderx-it`, tools `read, edit, run_validation`, grant `82974a95-ffe1-4a4f-a868-8d33000875f2` revision 1. The candidate review said `Candidate held for developer review. No changes applied`, one changed path `src/game.js`, and Dope validation passed. After **Reject candidate**, it said `Rejected · candidate not applied`; canonical Git stayed clean. History after refresh and backend restart showed `AgentTask (isolated)` and `Isolated Work: cancelled · validation passed · promotion not-applied`.
- Isolated Accept on `/tmp/dope-c14-r3-isolated-accept-retry`: the locked Work card after restart showed `Mode: isolated · Isolated Work`, the same selected model and tools, grant `523afc18-f6a3-4d63-a2f2-8039d6724628` revision 1. The candidate was held while canonical Git stayed clean; Dope validation passed. After **Accept candidate**, review said `Accepted · completed · candidate applied`; canonical Git showed only `src/game.js` modified. History after refresh and backend restart showed `AgentTask (isolated)` and `Isolated Work: completed · validation passed · promotion applied`.
- The earlier `/tmp/dope-c14-r3-isolated-accept` attempt is retained as a failed run. The model made one candidate edit but a later read was denied with `Local Work model changed during execution`; required validation was not started. It is not credited as an Accept pass.

## Guarded Direct owner change

- On `/tmp/dope-c14-r3-recovery-conflict`, the model's Direct edit completed, then **Stop Work** cancelled the run before **Finish Work**. Review Changes said `Validation is missing, failed or no longer applies to the current source`; saved required validation status was `cancelled`.
- An external fixture edit appended `// owner-after-stop: keep this external fixture change.` to `src/game.js`. **Revert Agent Changes** reported `src/game.js · conflict`. The marker and corrected Y mapping both remained; no false validation success appeared.

## Native boundary

- The Electron target built. The connected computer inventory returned `apps: []` even though an older Electron process from earlier work was present. No current owner-native Work window could be observed through the connected computer surface. Native Work parity remains GAP.
