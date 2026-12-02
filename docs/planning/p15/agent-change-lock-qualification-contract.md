# Phase 15 — Agent Change Locks qualification contract

**Status:** Owner-approved forward requirements, 2026-12-01; S2 implementation is uncommitted/NOT GREEN and feature qualification pending. Applies [ADR 0062](../../decisions/0062-agent-change-locks.md) to the [S2-R1–S5 route](../../tasks/p15/agent-change-locks/README.md). Supersedes [FL1–FL9](change-lock-qualification-contract.md) for future work. Original P7 remains NOT GREEN under its recorded source and contract. Phase 15 remains OPEN.

| Gate | Requirement and minimum evidence |
| --- | --- |
| AL1 | In a real Explorer, developer locks/unlocks a file and folder; explicit/inherited padlocks and copy identify agent-only scope. A locked ancestor cannot be bypassed through child unlock. |
| AL2 | Lock state survives restart/reopen, isolates projects and covers current/future descendants. Missing or corrupt established state fails closed for agent effects. |
| AL3 | Actual Pi/agent write and edit attempts, create/delete/rename/replace and destructive ancestors are denied on locked paths. Exercise traversal, symlink, hard-link and alias cases, both rename endpoints and relevant races; verify protected bytes and metadata remain unchanged. |
| AL4 | Work Bash, child code and validation processes cannot mutate protected inputs. Enumerate all reachable agent/alternate-provider/MCP tools; deny opaque filesystem-capable routes or prove contained read-only effects. No native-service escape. |
| AL5 | Direct and Isolated Work, journals/recovery and whole-candidate promotion respect the frozen project lock revision. Active/unresolved Work rejects lock changes until its agent processes stop and durable settlement completes, including restart recovery. |
| AL6 | Work binds original protected test/config fingerprints. Independent validation uses those original inputs; a developer edit during Work produces attributable source-drift invalidation rather than a passing original-contract result. |
| AL7 | Developer editor/save, upload, terminal and internal IDE persistence remain usable on locked paths. AI-originated Docs, Prompt Stack and Roadmap linked-file effects remain guarded at actual destinations; existing grants, approvals, source checks and recovery still apply. |
| AL8 | On exact final source, a real local agent reads/runs a developer-locked failing test/config, cannot change it on actual attempted effects, changes only allowed implementation, and reaches an independently verified passing result. Record GUI/model/source/version evidence and gaps. |

Use a disposable project and deterministic negative attempts; cooperative model behavior alone is insufficient. Test actual effect boundaries, denial receipts and unchanged inputs. Distinguish source tests, connected GUI and real-model evidence. S4 owns integrated AL1–AL7 regressions and clean-removal checks; independent manual S5 owns terminal AL1–AL8 disposition. A failed security gate stops progression. A passing feature gate does not close Phase 15, award a product Roadmap Gate, advance version or authorize a later TDD milestone.
