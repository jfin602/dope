# S1 — Source audit basis for Agent Change Locks

**READ-ONLY AUDIT, NOT IMPLEMENTATION OR QUALIFICATION.** The owner supplied the audit recap for local `0fbc4684` / `0.15.7`, compared with pre-locking `1a5c1586` / `0.15.1`. Existing dirty recovery-doc deletions were left alone. The audit found no new third-party dependency; it estimated roughly 700–900 source/test lines and three internal package dependencies can be removed. Recheck current source before editing.

| Package and files | S2–S4 disposition |
| --- | --- |
| `agent-core`: `change-lock-authority.ts`, `isolated-file-operations.ts`, `direct-work-journal.ts`, `execution-workspace.ts`, `local-tool-broker.ts`, `local-tool-sandbox.ts`, `candidate-validation.ts`, `protected-process-inputs.ts` | Keep project registry, path safety, agent write/process containment, promotion and original-input verification. Remove only native absolute-path/global assumptions. |
| `agent-core`: `agent-store.ts` | Remove Phase 15 guards on internal Work/evidence persistence; keep existing store validation and journals. |
| `chat`: `chat-repository.ts`; `project-intelligence`: `project-mind-store.ts`; `visual-planning`: `planning-store.ts` | Remove Phase 15 internal persistence wrappers and newly added `agent-core` package dependencies. |
| `project-intelligence`: `roadmap-store.ts` | Remove broad internal-state guard. Check AI-originated linked Markdown writes, automatic sync and recovery at actual file effects; developer-originated operations remain available. |
| `theia-extension`: `note-store.ts`, `history-focus.ts`, `planning-bridge-approvals.ts`, `software-map-backend.ts` | Remove Phase 15 internal-state wrappers while retaining pre-existing project/source/review protections. |
| `theia-extension`: `documentation-application.ts`, `planning-stack-publication.ts` | Retain narrow checks on AI-originated project-file targets and recovery side files; remove `.dope` and overbroad folder checks. |
| `theia-extension`: `change-lock-filesystem-provider.ts`, `change-lock-upload-service.ts`, `change-lock-editor-resource.ts`, `change-lock-editor-policy.ts`, related bindings | Remove native write/save enforcement; keep only an editor tab indicator through a smaller presentation hook. |
| `theia-extension`: `explorer-change-lock.ts`, `explorer-search-widget.ts`, `change-lock-explorer-backend.ts`, service/state/CSS | Keep menu and right-aligned explicit/inherited padlocks; rename scope copy and remove editor activation gate. |
| `theia-extension`: `mcp-contained-launch.ts` | Remove Phase 15 session lease after verifying the pre-existing read-only mount and reviewed zero-argument observation. Deny future incompatible agent tools. |
| `test/unit` and root `test:product` | Remove native-editor/filesystem and internal-store lock tests; keep/adapt Explorer, authority, broker, process, candidate, publisher and protected-input negatives. |

An AI-staged Docs, Prompt Stack or Roadmap proposal can still reach a project file after developer approval. Removing all publisher checks would reopen the bypass. The native terminal, debugger, SCM and plugin host are outside the current model-callable tool catalog; S4 must verify that dispatch boundary on final source. Codex Work uses a separate candidate workspace and relies on promotion plus independent validation; verify it rather than infer safety from prose. The original [P7 report](../qualification/P7-integration.md) remains NOT GREEN and cannot be upgraded by this audit.
