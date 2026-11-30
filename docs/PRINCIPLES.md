# Dope Principles

Status: FOUNDATIONAL PRODUCT PRINCIPLES

These principles are product decision tests. A feature that improves agent throughput while materially weakening these principles may be a regression.

## 1. Developer as protagonist

The developer remains the primary operator. Code, architecture, design decisions, and direct manipulation remain visible and accessible.

Dope should make the developer more capable, not turn them into a product manager for a codebase they no longer understand.

## 2. Visible agent cognition

Do not expose raw hidden chain-of-thought.

Expose structured useful working state: objective, plan, current step, assumptions, decisions, questions, uncertainties, risks, working set, ownership, pending actions, and validation state.

The developer must be able to inspect and, where appropriate, change this state.

## 3. Continuous steering

Do not make the default interaction prompt -> disappear -> result -> correction prompt.

The developer should be able to redirect work while preserving shared state.

A mid-session correction should update the task/plan rather than mentally restarting the work.

## 4. Ambient intelligence

Autocomplete is not the center of the product.

Dope should often watch the developer's back while they type.

Ambient observations should be low-friction and non-interruptive unless severity warrants interruption.

## 5. Scoped delegation

Automation is a dial, not a global mode.

Ownership may be HUMAN, AI, or SHARED and may vary within one task.

Observation permission and mutation permission are separate.

AI may inspect human-owned work and warn about problems without automatically mutating it.

## 6. Conceptual observability

Raw diffs are necessary but insufficient.

Dope should first expose changes at the level people reason about systems: architecture, behavior, invariants, unchanged boundaries, and validation.

Then allow drill-down:

concept -> subsystem -> file -> diff -> line

## 7. Passive discovery and Ideas

Useful unrelated observations should not derail the current task.

Capture them into an Ideas bin with enough provenance to revisit later.

Ideas can later become notes, research, decisions, plans, or tasks.

## 8. Living Software Map and modularity by construction

Maintain an explorable **Software Map (sMap)** as the architectural backbone of the environment.

The primary hierarchy is System -> Subsystem -> Component -> Code. Systems and subsystems are first-class modular objects with explicit purpose, contracts, dependencies and owned implementation; they are not merely inferred folders.

Physical software facts must derive from deterministic source analysis or recorded runtime observation and retain provenance. Clearly distinguish deterministic structure, runtime observation, inferred semantics, developer-authored declarations, target architecture and proposals.

Planning diagrams reference the Physical Map and express transformations against it rather than becoming disconnected drawings. After implementation, Dope should re-analyze the software and reconcile the planned target with physical reality.

Dope should help developers preserve modular boundaries. Declared subsystem dependency rules and forbidden relationships should become machine-checkable architecture constraints as the software map matures.

## 9. Persistent developer context

Agents have memory; the developer needs memory too.

Reopening a project should restore enough context to resume thinking quickly: prior objective, current state, unresolved work, recent decisions, failing validation, and captured ideas.

## 10. Remove friction, not skill

Aggressively remove boilerplate, repetitive edits, documentation lookup, search/tracing, mechanical refactors, test scaffolding, validation plumbing, and repetitive debugging.

Preserve engineering thinking that produces understanding.

## 11. Integrated thinking environment

Planning and note-taking are first-class.

Dope should be the home of ideas, notes, questions, research, architecture exploration, decisions, plans, tasks, implementation, validation, and project history.

## 12. Build Dope with Dope, repair Dope without Dope

Dope should progressively become useful enough to understand, plan, build, validate, and eventually develop its own repository.

Self-development must use the same product and authority paths as ordinary projects. There is no privileged "self mode."

At the same time, Dope must remain repairable without Dope. Source, Git history, build/test workflows, and durable project knowledge must not become trapped behind a healthy Dope runtime.

Dogfooding is a qualification strategy, not permission to specialize the product around Dope's own stack.

## Cross-cutting principles

The twelve pillars above remain the product pillars.

Cross-cutting architecture and execution laws:
- Session over prompt.
- Authority is explicit: models propose; Dope authorizes and executes.
- Framework independence: Theia is a substrate.
- Model/provider independence: no provider, model family, hosted service, or local runtime owns Dope's product/intelligence model.
- OpenAI/ChatGPT/Codex compatibility and local-model compatibility are first-class requirements.
- Capability-based adapters should preserve provider-specific strengths rather than collapsing everything to a lowest common denominator.
- Self-development without self-dependence: Dope may build Dope, but Dope must not require a healthy Dope runtime to repair Dope.
- **Alpha clean-removal rule:** Until an explicit owner-approved stability milestone, no backward-compatibility obligation exists for retired internal alpha implementations, schemas, persisted formats, APIs, tool identities, UI, or workflows. Replacements must delete obsolete registrations, parsers, aliases, migration branches, fallback implementations, inactive owners, tests and active documentation instead of hiding or preserving them. Reject unsupported old internal state clearly or offer an explicitly reviewed development-state reset; never silently reinterpret or delete owner data. Git history can recover prior implementations. Check active source for remaining references before qualification. External standards and currently supported provider/extension protocols remain first-class; security, verification, evidence truth and non-destructive owner-data handling are not optional. Any temporary dual path requires explicit owner approval and a bounded removal gate. Historical qualification records are evidence, not executable compatibility requirements.
- Dark-first, user-controlled presentation: Dope should default to a dark visual experience and design Dope-owned surfaces dark-first, while preserving persistent user choice of light or compatible custom themes.
- Mastery over spectacle.

The target feeling is not "the AI did a lot."

The target feeling is:

> I built that. I understand it. I got somewhere today.
