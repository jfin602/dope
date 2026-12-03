# Prompt assessment — p15b

Owner approved ADR 0064 and requested runner continuation from 0.15.7. GitHub basis 3aa33dd814eb8c4b05f727b233a5e6a96ccc3568; inspected root and 13 app/package manifests and internal pins, all 0.15.7, Pi runtime package-lock root metadata 0.15.7. No existing p15b stack. The runner core accepts pre-1.0 lettered folders and derives offset from P1 assigned version (0.15.8 → offset 7); contiguous P1–P9 and one final closeout, matching TASK phase 15. The old p15 entry-version field is forbidden for lettered continuations. No runner code changes necessary.

## Source assessment
- agent-core contracts/execution/work-session/node/agent-store own strategy, reviewed step identity and durable progression; browser agent-run-controller/chat-panel-widget expose old selector and manual list. Old Off is Standard baseline; remove oversized frozen card and continuous sequential branch, preserve M2 reset primitive.
- pi-work-execution.ts, worker.mjs, pi-runtime-host.ts and agent-execution-runtime.ts own existing provider/turn/reset/broker and final validation seam. M2 report proves fresh SDK context in same run with mock payloads, not real-model quality.
- worker.mjs already contains Chat planning tool patterns; use only minimal appropriate typed submission seam, not a new planner or legacy Chat stack workflow. Research read-only enforcement must cover indirect effects, not just tools named read.
- agent-core transcript and store persist bounded events; M2-I request-observation records actual outgoing composition but caps detail at 64 requests and does not duplicate full read/tool results. Durable phase archive requires additional capture/references with explicit budgets, distinct from UI telemetry.
- work-inspector-widget/binding and frontend-module already own bottom-dock observability. Extend rather than replace.

## Wireframe
Nine prompts: eight implementation/integration plus independent quick manual closeout. Separate strategy/domain, durable archive, read-only Research, same-context Planning, isolated Implementation/Verification, recall, Inspector, integrated enablement and closeout. This avoids combining authority, persistence, model lifecycle and UI in one prompt. P1/P3/P5/P8 cross seams and may exceed an ordinary T1 target; dedicated T2 scope and stop on blockers. No extra supervisor, vector store, automatic replan or benchmark.

GA1–GA8 coverage in stack table; original Phase 15 TDD and lock evidence stay separate. No execution or measured runtime/qualification claim by this assessment.
