# Live Meteor Dodge Prompt 01 — owner-stopped interim record

**Verdict: NOT GREEN.** The owner stopped the sixth live attempt during Research to reconsider the phase design. No attempt reached Planning, implementation, or final validation. This is a checkpoint, not a Guided Agent qualification or Phase 15 closeout.

## Source and setup

- Dope source HEAD: `2f6ecd4cccc7c6f38a7125b9347af15e640db6bb`; package version `0.15.16` at start and stop. The Research repairs below remain uncommitted in `pi-work-execution.ts` and `guided-research.test.ts`.
- Benchmark basis for each attempt: clean clone of `/home/jfin/dev/llm-zone/littlejs-dope-tdd` at `0229ad9f32d3b91949924eedf95aaa94475c4c7e`. Original `docs/tasks/01.md` SHA-256: `7a51161dbe90e0a9b69faf55cc26dff64889473fff21898e0543e5421da8c814`. Dope persisted the pasted task without the file's final newline (2,263 versus 2,264 characters); all other text matched. No game code was carried between attempts.
- Work interface: Guided Agent, Direct Work selection, Reasoning Off, exact selected tools `read`, `ls`, `write`, `edit`, `run_validation`; approved validation `node tests/run-phase.mjs 01` as `validation-1`. Research exposed only read-only tools and its submission tool.
- Attempts 1–5 used LM Studio `google/gemma-4-26b-a4b-qat`. After a host crash, the owner loaded the lighter Gemma 4 `gemma-4-a4b-98e-v7-coderx-it`; attempt 6 selected it explicitly. LM Studio reported a loaded 65,536-token context, eval batch 2,048, physical batch 512, one parallel request, eight experts, flash attention and GPU KV offload. Dope's Coding Agent tool probe passed for attempt 6.

## Live attempts

| # | Workspace suffix | Run ID | Result | Research evidence and failure |
| --- | --- | --- | --- | --- |
| 1 | `attempt-01` | `9fefb347-da50-4ce7-952a-6220ded656a1` | Authority denied | Research read source, but the model invented observation IDs because Dope archived citable IDs without showing them to the model. |
| 2 | `attempt-02` | `71d4323e-1c00-47a9-b033-cdaf6df65834` | Provider error | Fourteen tool calls; the model settled an empty terminal answer without `research_submit`. |
| 3 | `attempt-03` | `ba0f80b3-7994-4338-a085-87e2a5928998` | Authority denied | Successful root `ls "."` could not be archived because `PhaseArchiveRecord.path` rejected `"."`; later `ls "/"` was correctly denied. |
| 4 | `attempt-04` | `aa72ee94-6f27-4c5b-b81f-ccf65d710fce` | Authority denied | The model submitted five real distinct IDs, but four quotes were not exact substrings of the archived read text. The validator correctly rejected the submission. |
| 5 | `attempt-05` | `0a9b6985-4b95-4ed3-9ae4-3b87d5679cb3` | Host crash; persisted status still `running` | Interrupted in Research. Transcript and eight Research archive records retained. It was not resumed after the crash. |
| 6 | `attempt-06` | `591fa414-cddd-4ea2-bb92-8a4cc79986a1` | Owner cancelled | Fresh lighter-model run. Four `ls` and 14 `read` calls, 14 Research records, no `research_submit`. The model read the project and routed LittleJS docs, then drafted implementation and code in Research text. Stopped through the Work UI after 8m32s. Dope recorded zero applied files and cancelled validation. |

Attempt 6's Inspector showed Research active in context 1, no sealed plan or Work Steps, no injected card, 14 Research records (33,808 retained excerpt bytes), and no Planning/implementation records. Its 18 completed provider requests reported cumulative 146,144 input and 2,187 output tokens; request 19 was pending at cancellation. These are cumulative request totals, not a single-context token count. Its model text claimed some successful root listings had failed; the saved broker results show those listings succeeded. The workspace Git tree remained clean.

## Repairs made before the owner stop

1. Show `Research observation ID: research-tool-N` to the model after a completed, durably archived, citable `read`.
2. Allow one bounded same-context continuation when Research returns an empty terminal answer after citable reads, with source fingerprint unchanged.
3. Archive root `ls "."` without a `path` field, preserving the successful listing.
4. Clarify that a submitted quote must be a short, single-line substring of the read result's `text` value, without JSON escapes or combined spans. Exact quote validation was retained.

The affected extension built, five focused `guided-research.test.ts` tests passed, and `git diff --check` passed after these repairs. The sixth live run used that source. No version change or commit was made.

## Design boundary exposed

The live model could investigate source, but Research advances only after an explicit `research_submit` with distinct archived read IDs and byte-exact quotes, followed by a nonempty settled answer and source checks. The accepted task is included in the Research prompt while implementation tools are unavailable; in attempt 6 the model began solving the task in its text instead of submitting findings. Earlier runs showed ID visibility, archive handling, empty-answer, and quote-copy friction at this same gate. A valid submission is possible in the focused test; the live evidence does not prove the phase is logically impossible. It does show that this interface has not produced a Research-to-Planning transition with either local Gemma 4 configuration in six attempts.

**Next decision:** redesign the Research completion protocol before another live retry. Preserve source-grounding and read-only authority, but make the handoff bounded and easy for a local model to satisfy, with a clear diagnostic outcome when it cannot. Do not infer Planning, implementation, recall, or final validation behavior from this campaign.
