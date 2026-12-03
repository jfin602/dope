# Guided Research handoff — Meteor Dodge Prompt 01

**Status:** owner-stopped investigation, **NOT GREEN**. This report covers the six real local-model attempts made on 2026-12-03. None crossed from Research into Planning. It records observed behavior and saved evidence so the Research protocol can be redesigned before another run. It does not qualify implementation, recall, or final validation.

## Evidence locations and how to read them

Each attempt is an independent clean clone at `/home/jfin/dev/llm-zone/littlejs-dope-guided-live-01-attempt-NN/`. Its run files are under `.dope/agent/runs/<run ID>/`:

| Attempt | Run ID | Terminal state |
| --- | --- | --- |
| 01 | `9fefb347-da50-4ce7-952a-6220ded656a1` | Failed, authority denied |
| 02 | `71d4323e-1c00-47a9-b033-cdaf6df65834` | Failed, provider error |
| 03 | `ba0f80b3-7994-4338-a085-87e2a5928998` | Failed, authority denied |
| 04 | `aa72ee94-6f27-4c5b-b81f-ccf65d710fce` | Failed, authority denied |
| 05 | `0a9b6985-4b95-4ed3-9ae4-3b87d5679cb3` | Host crash; persisted state remains `running` |
| 06 | `591fa414-cddd-4ea2-bb92-8a4cc79986a1` | Owner stopped; recorded `cancelled` |

`run.json` records task/grant/source/model identity, selected tools, outcome and validation state. `transcript.jsonl` records model reasoning text, tool requests and broker outcomes, context composition observations and provider-reported token usage. `events.jsonl` records run status and Pi tool/turn lifecycle. `phase-archive.jsonl` is a separate bounded, durable evidence store. The original prompt and the still-Research segment are in `.dope/agent/tasks/<task ID>.json` and `.dope/agent/work-sessions/<run ID>/session.json`; `.dope/agent/direct-journals/<journal ID>.json` records applied direct changes. All six journals have `changes: []` and all six game workspaces remained clean.

This is **not** a complete provider-payload recording. Context observations retain request byte counts and component counts, not the whole outgoing request. The `reasoning` entries are streamed chunks; text described below as a “plan” is model text inside Research, not a sealed Dope plan. `phase-archive.jsonl` excerpts are the retained read responses and may contain a bounded page of a larger file. The archive has no accepted Research finding or Planning plan in any attempt. The live Work/Inspector observations were made in the Dope browser; no separate screenshot file was retained, so the durable run files are the primary reproducible evidence.

## Cross-attempt measurements

All six attempts used the original Prompt 01 body and one Research inference context per run. Dope persisted the Work task at 2,263 characters: it equals `docs/tasks/01.md` **after removal of the source file's final newline** (2,264 characters), with no other text difference. This is a UI/persistence fidelity limit, so the actual submitted task was not byte identical to the file despite pasting the trailing newline. Attempts 1–5 used LM Studio `google/gemma-4-26b-a4b-qat`; attempt 6 used the owner-loaded lighter Gemma 4 `gemma-4-a4b-98e-v7-coderx-it` with a loaded 65,536-token context and Reasoning Off. The source/head and repair history are in [the interim stop record](interim-stop-2026-12-03.md).

| # | Observed time | Tool requests | Research archive records | Provider-reported input / output tokens | Furthest point |
| --- | ---: | --- | ---: | ---: | --- |
| 01 | 5m42s | 3 `ls`, 6 `read`, 1 submission | 7 tool results | 41,774 / 2,600 over 9 requests | Submission rejected: invented IDs |
| 02 | 6m41s | 6 `ls`, 8 `read` | 12 tool results | 78,073 / 3,319 over 15 requests | Empty terminal answer, no submission |
| 03 | 2m08s | 2 `ls` | 1 failure | 3,449 / 474 over 1 completed request | `ls "/"` denied after root-listing trouble |
| 04 | 4m24s | 3 `ls`, 5 `read`, 1 submission | 5 tool results | 34,008 / 1,638 over 8 requests | Submission rejected: four inexact quotes |
| 05 | At least 3m24s to last saved event | 4 `ls`, 7 `read` | 8 tool results | 54,621 / 1,257 over 11 requests | Host crash during Research |
| 06 | 8m32s | 4 `ls`, 14 `read` | 14 tool results | 146,144 / 2,187 over 18 completed requests | Owner cancelled during an unfinished 19th request |

The token numbers are **sums across requests that repeatedly include history**, not unique context size or comparable model efficiency. Attempt 6's latest observed request was 59,978 bytes, up from 13,879 bytes initially; its history component grew from 10,289 to 56,352 bytes. The latest completed request reported 15,889 input tokens, below the configured 65,536-token window. Thus the observed Research stall was not a demonstrated context-window exhaustion. Attempt 6's Inspector showed 14 Research records (33,808 retained excerpt bytes), no Planning/implementation records, no carried knowledge, no card, and no recall.

## What Research saved

- **Actual source results:** completed `read` responses were saved as `research-tool-N` archive records with `path`, `sourceHash` (source identity), context ID, broker provenance, timestamp and a JSON excerpt containing the delivered text plus read-page metadata. The read response also contains a separate `contentHash` for the file content; `sourceHash` differs across clean clones and must not be mistaken for that content hash. The saved source reads were 6, 8, 0, 5, 7 and 14 in attempts 1–6 respectively. No archive record was marked `omitted`.
- **Read-page limits:** default reads delivered at most 50 lines. In attempt 6, `AGENTS.md`, `getting-started/initialization.md`, `rendering/drawing.md`, `rendering/sprites.md` and `rendering/display-settings.md` had `truncated: true` and a `nextOffset`; the model did not request a continuation page. The gameplay, asset guide, route README, `index.html` and `game/game.js` reads were complete. The archived excerpts reflect what the model was given, not the entire contents of truncated files.
- **Directory listings:** successful `ls` outputs and paths are present in `transcript.jsonl` broker-completion entries. The early root listings are **absent from `phase-archive.jsonl`** in every attempt, including attempt 6 after the root-path archive repair. Attempt 3 has an archived failure for its later `ls "/"`. This is a storage/visibility discrepancy to investigate; the trace alone does not establish which layer caused it.
- **Model behavior and phase state:** streamed reasoning text, tool calls, context request sizes and provider-reported usage were saved in the transcript. The session segments stayed `guided.phase: research`, `phaseIndex: 0`, `planRevision: 0`, `contextIndex: 0`; no accepted findings, sealed plan, Work Steps, implementation archive or recall request were saved.
- **Terminal evidence:** ended attempts saved status/outcome and a verification record showing validation not started or cancelled. Attempt 5 lacks a terminal record because the host crashed. Attempt 6's direct journal has no applied changes, and `run.json` records zero changed files and cancelled validation.

No model `write`, `edit`, `run_validation`, or `plan_submit` call was observed in these Research traces. The live runs therefore show the Research tool restriction in use, but do not supply a negative test of an attempted mutation being denied.

### Attempt 6 source sequence

The 14 retained reads, in order, were `AGENTS.md`, `docs/gameplay.md`, `assets/README.md`, `docs/littlejs-docs/README.md`, `getting-started/README.md`, `getting-started/initialization.md`, `rendering/README.md`, `rendering/drawing.md`, `rendering/textures-and-fonts.md`, `rendering/sprites.md`, `rendering/camera-settings.md`, `rendering/display-settings.md`, `index.html`, and `game/game.js` (the latter LittleJS routes all under `docs/littlejs-docs/`). These are real broker reads, not inferred from the model's prose. All 14 have source hashes and retained excerpts.

## Repeated behavior and exact handoff failures

### 1. Root-listing loop and conflicting feedback

Every attempt began with `ls "."`. In attempts 1, 2, 4, 5 and 6 the model also tried the temporary `/tmp/dope-execution-.../work` path; the broker normalized it to the project root and reported a completed listing. Yet the model repeatedly described the root listing as an authority rejection and retried `ls`, sometimes with no arguments. Attempt 6 used four root listings in its first 77 seconds, all marked `completed` with the same directory output in the saved broker trace; the model then said “The `ls` call is being rejected.” It moved to direct file reads at 89 seconds. Attempt 3 instead tried `ls "/"`, which was genuinely denied as an invalid file path.

The saved transcript establishes the broker result and the model's later statement, but it does not retain the whole provider request/response payload. Investigate the model-visible tool result and post-broker archive callback before attributing this entirely to model confusion. The missing root `ls` archive records may be related. A focused test should compare broker completion, callback return, model-visible result, archive record and the next provider request for `ls "."`.

### 2. Replanning inside Research

The model repeatedly restated the user objective and wrote task checklists in Research reasoning. These were not `plan_submit` calls and did not change phase:

| Attempt | Model text written while Research remained active | What followed |
| --- | --- | --- |
| 01 | Initial `Plan:` at about 1m01s; a revised “The plan is” at 2m49s; another `Plan:` at 3m38s | More reads; invalid `research_submit` at 5m42s |
| 02 | `Plan:` at 2m51s and a fuller Phase 01 `Plan:` at 5m54s | More routed reads; empty terminal answer at 6m41s |
| 03 | `Plan:` at 1m03s | Root-path denial at 2m08s, before source reads |
| 04 | No distinct implementation plan in retained reasoning | Submitted findings at 4m23s, rejected |
| 05 | Initial `Plan:` at 1m08s; “I have gathered” recap at 3m07s | Read `index.html` and `game/game.js`; host crashed after the 3m24s last saved event |
| 06 | “I have enough information. Plan:” at 6m32s, concrete `game/game.js` edit list at 7m14s, then a code-block draft/refinement from about 7m29s through cancellation | Stayed in Research; no submission or plan capture |

In attempt 6, “I have enough information” came **before** its reads of `index.html` and `game/game.js` at 6m38s and 6m48s. After those reads it made an implementation plan and drafted JavaScript in reasoning, despite Research exposing no edit tool. The owner stopped at 8m32s, so the trace does not prove the model would never have submitted later. It does prove that a model-declared plan is not a phase handoff and can consume substantial Research time without a `research_submit` call.

### 3. Submission protocol friction

Attempt 1 called `research_submit` at 5m42s with four invented observation IDs such as `gameplay_spec_01`; none matched an archive record. The first repair made citable IDs visible after durable reads. Attempt 4 then used five real, distinct IDs, but only the first quote was an exact substring of its archived read text. The other four rephrased table text, added route text not present verbatim, or copied literal JSON escape characters. The validator rejected the whole call with `Research findings need distinct completed source observations`; exact matching was retained and a narrower quote-copy instruction was added. Attempts 2, 5 and 6 made no submission; attempt 3 was denied before reading source.

The transcript labels both submission calls as tool `unknown` even though their arguments and rejection show they were `research_submit`. This is an observability issue in the saved tool name, separate from the rejection itself. Attempt 2's empty terminal answer produced no model final-answer entry and failed Research without findings. A one-time empty-answer continuation was added after that run; it was not exercised in attempt 6 before cancellation.

## Pattern and direction for the redesign

The strongest observed pattern is **research activity without an attainable handoff for these live models**: real source reads accumulate; the model starts planning or drafting code in Research text; only a specialized call with copied IDs and byte-exact quotes can advance. The original implementation task is included in the Research prompt, while implementation tools are unavailable. That combination plausibly encourages the model to solve the task in prose. This is an inference from the prompt and traces, not proof of the model's internal cause.

The next work should focus on two narrow questions before another benchmark retry:

1. **Repair/measure root-listing feedback:** determine why successful root `ls` calls are absent from the phase archive and why the model reports rejection. Capture the exact callback result and model-visible result, without relaxing project-root safety.
2. **Make Research completion explicit and bounded:** keep read-only authority and source provenance, but let Dope attach verified observation IDs and exact excerpts from completed reads while the model supplies concise findings and relevance. Require a clear completion or blocked outcome after a bounded prompt/continuation; do not auto-promote a prose “Plan:” into an accepted plan. Test with the real local model and check that Research and Planning share context only after a valid handoff.

No source repair, prompt rewrite, new run, or version change is claimed by this report. Preserve the six run directories and their failure states as historical evidence.
