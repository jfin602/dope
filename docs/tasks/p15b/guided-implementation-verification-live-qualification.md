# Guided Agent — forward live Implementation and Verification qualification

**Owner-accepted 2026-12-05 forward contract for the bounded Research evidence handoff.** Use this checklist for a separately authorized live qualification. The selected, source-rechecked Research evidence sidecar is allowed in a fresh Implementation request before `archive_recall`; the earlier attached checklist's blanket exclusion of archived file contents is superseded for forward runs. Earlier checklists, attempt-29, attempt-32 and preflight receipts remain historical evidence; this document does not change their verdicts or authorize a Work run by itself.

## Objective

Qualify the complete Guided Agent Implementation and Verification phases using real local model inference.

Research & Planning has passed the previous live qualification. Allow the model to naturally repeat that phase using the original Meteor Dodge LittleJS Prompt 01, then concentrate on how effectively the agent follows its submitted implementation plan, completes individual Work Steps and reaches successful final verification.

This is an observational qualification, not an automated repair campaign.

If an error occurs or the agent performs improper work, stop the run safely, preserve the evidence and produce a detailed failure report.

## 1. Preflight

Read:

- BOOT.md.
- AGENTS.md.
- docs/workflow.md.
- ADR 0064.
- Guided Agent contract GA1–GA8.
- Latest successful Research & Planning qualification receipt.
- [Archive-path and accepted-task recall source/mock receipt](qualification/2026-12-05-guided-archive-path-task-recall-source-mock.md).
- [Attempt-29 live receipt](qualification/2026-12-05-guided-implementation-live-attempt-29.md) and [blocked preflight receipt](qualification/2026-12-05-guided-implementation-preflight-blocked.md).
- Latest Implementation and Verification source and focused tests.

Record the actual HEAD, product version, dirty and untracked paths.

Verify that the running Dope application and Pi runtime contain the latest qualified changes. If the browser backend is unavailable, restore and identify the served build before a live run; an unavailable service is a separate preflight block, not evidence of a Guided context defect.

Preserve existing owner work and all previous qualification evidence.

Do not introduce preemptive source changes.

## 2. Live test configuration

Create a fresh Meteor Dodge LittleJS workspace from the same clean benchmark baseline used in the successful Research & Planning qualification.

Use the normal Dope Work UI with:

- Original, unchanged Meteor Dodge Prompt 01.
- Guided Agent.
- Direct Work.
- Research & Planning time limit: No limit.
- Model: gemma-4-a4b-98e-v7-coderx-it.
- Context window: 65,536 tokens.
- Reasoning: Off.
- Same approved tool selection and validation target as the previous successful qualification.

Verify the actual loaded model and settings before starting.

Do not modify the benchmark prompt, acceptance tests, model settings or tool authority.

Do not manually steer the agent.

## 3. Research & Planning

Allow Research & Planning to execute naturally.

Do not inject a prewritten plan, restore a previously accepted plan or bypass the phase.

Confirm that:

- The model investigates relevant source.
- The simplified plan_submit tool is available.
- The model submits an ordered list of implementation steps.
- Dope automatically associates actual research observations with the plan.
- The plan is validated and durably sealed.
- Implementation begins automatically.

Record the submitted plan exactly as received.

Review its practical suitability against the original task and repository.

The submitted plan becomes the reference for evaluating Implementation behavior throughout this qualification.

Do not revise the plan on behalf of the model.

## 4. Qualify Implementation context initialization

Inspect the first actual Implementation provider request.

Confirm that the new inference context contains:

- Applicable checked AGENTS.md instructions.
- The exact current active Work Step once as its sole task.
- Approved implementation tools.
- Concise `archive_recall` guidance and a bounded historical path list.
- One separate non-authoritative Research evidence message immediately before the active step, containing whole, retained, broker-verified, plan-linked read excerpts whose source identities were rechecked at the step boundary. Each excerpt names its path, archived ID, source identity and freshness status. Record omitted paths/counts and unavailable states.

Confirm that:

- Research & Planning context is archived rather than replayed.
- The original task, future steps, full plan, previous context and unselected archive bodies are absent before a specific recall request, except for the narrow same-step overgeneration recovery below.
- Listed paths come from successful, retained, broker-verified Research reads or earlier Implementation file operations in this authorized Work/continuation; duplicate, protected, omitted, failed, foreign and pathless records are not presented as available files. Named step paths are preferred, and a capped list reports omissions.
- The first active Work Step matches the first sealed plan step.
- Obsolete instructions and administrative submission requirements are absent.
- The provider successfully processes the new context.
- Inspector attributes the actual serialized sidecar to `carriedKnowledge`, with no duplicate in the next within-step request and a replaced sidecar after the next step reset. Stale or unavailable excerpts stay out of provider input; their paths remain historical pointers.
- The agent begins actual implementation work.

Record initial Implementation context composition and size.

If an Implementation generation hits the overgeneration guard, inspect the actual next provider request before any edit. It may carry only completed prior messages and brokered calls/results from this step plus the interrupted draft labeled `OLD CONTEXT — previous attempt for this step`; the draft is unfinished and non-authoritative. The current checked instructions and exact active step appear once outside OLD CONTEXT. A selected `edit`, relevant current brokered read and settled effects must be verified first; otherwise expect a specific retained blocker. With those checks passing, the separate current instruction requires `edit` as the next model-initiated broker call. Check that a different call, answer, second guard, stale or oversized context cannot advance the step, that no effect is replayed, and that only an effective successful edit receives protected lint. Inspector must attribute only sent OLD CONTEXT bytes to `oldContext`, not `originalTask`. This exception never carries prior-step, foreign-run or unselected archive bodies and is source/mock evidence until separately qualified live.

## 5. Qualify step-following behavior

Observe every implementation step from initialization through completion.

For each step, establish:

- What the sealed plan instructs the agent to accomplish.
- What files the agent investigates.
- What files it creates or modifies.
- What implementation work it performs.
- Whether its actions remain relevant to the active step.
- Whether the resulting changes actually accomplish the step's intended responsibility.

The agent must execute the active step rather than independently attempting the entire original task during every context.

Watch specifically for:

- Repeating work completed by earlier steps.
- Recreating or overwriting existing implementation unnecessarily.
- Implementing future steps prematurely.
- Introducing contradictory code.
- Losing awareness of existing project state.
- Ignoring applicable project instructions.
- Modifying protected tests.
- Inventing files, APIs or tool outcomes.
- Reporting completion before required work is performed.
- Excessive investigation or repeated ineffective tool calls.

Distinguish necessary supporting work and legitimate dependencies from actual scope violations.

Do not treat ordinary productive investigation as a failure merely because it takes time.

## 6. Qualify context resets and progression

At every step transition, confirm that:

- The current step's actual work has settled.
- Useful execution context and tool evidence are durably retained.
- Dope records the completed step accurately.
- The next step receives a fresh inference context.
- The exact next step, applicable checked AGENTS.md, refreshed historical path hint and rechecked bounded Research evidence sidecar are delivered; the full original task remains in the saved Work task and is not automatically injected.
- The active Work Step advances in the original sealed order.
- Previous Work Cards are not accumulated.
- Previous inference history is not automatically replayed.
- Existing workspace changes remain available to subsequent steps.

Inspect whether context consumption decreases appropriately following each reset.

Confirm that the step and project instructions do not accumulate duplicate copies across provider requests within a step. If the model requested the accepted task, its exact response belongs only to that active context; a later fresh step does not inherit it automatically.

A context reset must not create another Work run, grant, candidate or validation lifecycle.

Do not infer successful implementation solely from a step-completion marker.

## 7. Qualify archive recall

Observe how the agent uses the sidecar, path hint, current-source tools and recall to obtain information from earlier Research & Planning and Implementation contexts. If required API detail was never read in Research, observe whether it discovers current source through its selected approved `ls`/`read`/`find` tools.

If the agent uses ordinary `archive_recall` for archived source, confirm that:

- The recalled information belongs to the correct Work run.
- Returned information is relevant to the current step.
- Actual recalled content reaches the model.
- Source identity and provenance remain available.
- Archived information does not override current source or execution authority.
- Stale, incomplete or unknown-freshness evidence leads to an authorized current-source recheck before reliance.

If the agent needs the original task to clarify a step and calls `archive_recall` with only `{ "request": "accepted-task" }`, confirm that the next provider request receives the complete exact saved objective and accepted instructions, task identity/hash and `complete: true`, without the ordinary source-excerpt prefix limit. Confirm that retrieval remains read-only, bound to the current authorized Work/continuation, and gives no new grant. The durable archive receipt and telemetry may retain the task hash and delivered-byte count, but must not persist a second full task body. If full delivery cannot fit the supported request/context budget, expect an explicit failure before any partial task reaches the model; record the resulting qualification gap.

Determine whether recall helps the agent avoid unnecessary repeated investigation.

Do not force the agent to use either recall form solely to satisfy a qualification requirement. The source/mock receipt covers the typed task path and safety checks; this live qualification observes natural use and actual outcome.

If recall is not used naturally, record it as unobserved.

## 8. Qualify implementation quality

Inspect actual workspace changes throughout execution.

Evaluate the developing implementation against:

- The original Prompt 01 requirements.
- The sealed implementation plan.
- Existing repository structure.
- Applicable project instructions.
- Existing benchmark acceptance criteria.

Ensure that the agent builds upon previous work rather than treating every fresh context as a fresh project.

Record whether implementation responsibilities are being divided effectively between steps.

Identify architectural weaknesses, incomplete responsibilities, duplicate code, incompatible interfaces or incorrect assumptions as they emerge.

Do not perform implementation work, repair game code or provide corrective steering on behalf of the local model.

## 9. Qualify Verification

After the final implementation step completes, allow Dope to enter its normal Verification phase.

Confirm that:

- Every required implementation step has settled.
- Verification begins automatically.
- Dope executes the existing approved validation target.
- Validation runs against the actual resulting workspace.
- The original Prompt 01 acceptance tests remain unchanged.
- Actual validation output and exit status are retained.
- Work status accurately reflects the validation outcome.
- Verification does not create unnecessary additional model activity.

Inspect the final deliverables independently.

Where required by the original Prompt 01 acceptance criteria, verify actual runtime behavior rather than relying exclusively on source inspection.

A successful model response is not evidence of successful verification.

## 10. Stop conditions

Immediately stop the qualification upon observing a material failure, including:

- Provider or runtime error.
- Invalid phase or step transition.
- Incorrect active Work Step.
- Unauthorized tool effect.
- Material deviation from the sealed plan.
- Improper, destructive or contradictory implementation work.
- Loss of required context.
- Partial accepted-task delivery or unauthorized archive/task disclosure.
- False completion reporting.
- Repeated ineffective agent behavior.
- Failed archive persistence.
- Failed final validation.
- Failure to satisfy the original Prompt 01 acceptance requirements.

Use the normal Work cancellation path when execution remains active.

Preserve actual applied changes and all available evidence. Do not automatically revert, delete or repair the workspace.

Do not initiate another attempt.

Do not allow subsequent implementation steps to obscure an already identified material failure.

## 11. Failure report

If qualification fails, produce a detailed report identifying:

- Exact phase and Work Step.
- Active step text.
- Original applicable task requirements.
- What the model was actually given.
- What the model attempted.
- Actual tool calls and returned results.
- Resulting source changes.
- Expected behavior.
- Observed incorrect behavior.
- Relevant context resets and recall activity.
- Whether any requested accepted-task response was exact and complete, or failed explicitly before delivery.
- Whether Dope incorrectly advanced execution.
- Verified root cause, if established.
- Remaining uncertainty.
- Recommended targeted correction.

Distinguish between:

- Model behavior failure.
- Poor implementation plan.
- Insufficient step context.
- Context isolation or carryover failure.
- Incorrect orchestration.
- Tool or broker failure.
- Provider failure.
- Verification failure.

Do not assume that incorrect model behavior necessarily means the model lacks sufficient coding capability.

Investigate whether Dope supplied appropriate instructions, context and tools before assigning failure responsibility.

Do not implement the recommended correction during this qualification.

## 12. Performance measurements

Record actual measurements for Research & Planning, each Implementation step and Verification.

Include:

- Elapsed duration.
- Provider request count.
- Input and output tokens.
- Peak active context consumption.
- Initial context size after each reset.
- Tool-call count.
- Repeated source reads.
- Recall activity.
- Recalled accepted-task bytes and task hash when requested, without copying its body into the receipt.
- Files changed.
- Step outcome.
- Validation outcome.

Distinguish provider-reported measurements from estimated component token counts.

Evaluate whether isolated Work Steps meaningfully control context growth without introducing excessive repeated investigation or duplicated work.

## 13. Qualification receipt

Save a new dated qualification receipt under:

docs/tasks/p15b/qualification/

Include:

- Exact source and build identity.
- Benchmark workspace and model configuration.
- Original task identity.
- Submitted implementation plan.
- Per-step execution evidence.
- Actual context reset evidence.
- Inspector observations.
- Archive and recall evidence.
- Final source changes.
- Verification results.
- Performance measurements.
- Failure report, if applicable.
- Remaining evidence gaps.

Preserve the benchmark workspace, Work transcript, phase archives, direct journal and runtime diagnostics.

Do not overwrite previous qualification evidence.

## Completion criteria

PASS requires one uninterrupted real local-model run that:

1. Naturally completes Research & Planning.
2. Submits and seals a valid implementation plan.
3. Automatically enters Implementation.
4. Correctly follows the sealed implementation steps.
5. Preserves useful execution knowledge across context resets.
6. Produces the complete required Prompt 01 deliverables.
7. Automatically enters Verification.
8. Passes the existing approved acceptance tests.
9. Accurately reports the final Work outcome.

Natural use of `archive_recall` is observational, not a separate mandatory call count. A PASS still requires the implementation and final validation to satisfy the unchanged Prompt 01 requirements; the source/mock recall result alone cannot qualify the live model.

Any material failure must produce NOT GREEN or BLOCKED with supporting evidence.

Do not repair source, retry the benchmark, proceed to Prompt 02, commit changes, advance the product version, run the phase runner or close Phase 15.

End with exactly one PHASE_VERDICT line using PASS, NOT GREEN or BLOCKED.
