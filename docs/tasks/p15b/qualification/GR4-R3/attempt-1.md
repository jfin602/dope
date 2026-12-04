# GR4-R3 attempt 1 — retained live failure

**Workspace:** `/home/jfin/dev/llm-zone/littlejs-dope-guided-live-01-gr4-r3-attempt-14`  
**Run:** `8f3582a5-1daa-48f2-8432-6a92ba844ce3`  
**Terminal:** failed / `provider-error`; no applied or uncertain files.

The [dated handoff](2026-12-03-handoff.md) records the entry configuration and source identity: Dope HEAD `2e46b7d5`, version `0.15.16`, uncommitted source diff hash `fa24089a`; frozen benchmark HEAD `0229ad9f`, original Prompt 01 SHA-256 `7a51161dbe90e0a9b69faf55cc26dff64889473fff21898e0543e5421da8c814`. Work used Guided Agent, Direct Work, No limit, Reasoning Off, Gemma `gemma-4-a4b-98e-v7-coderx-it` at 65,536 loaded context, selected `read`, `ls`, `write`, `edit`, `run_validation`, and required `node tests/run-phase.mjs 01`. The original prompt and tests remain unchanged.

The durable `run.json` and its sibling `transcript.jsonl`, `events.jsonl`, and `phase-archive.jsonl` remain in `/home/jfin/dev/llm-zone/littlejs-dope-guided-live-01-gr4-r3-attempt-14/.dope/agent/runs/8f3582a5-1daa-48f2-8432-6a92ba844ce3/`. The first captured request was 5,722 bytes and exposed `read`, `ls`, `plan_submit`; it omitted the full task and AGENTS body. Twelve completed brokered source observations were archived. The model then produced a prose research summary and implementation plan, but the transcript has no `plan_submit` call. The archive ends with `research-planning-incomplete`: typed plan or provider settlement unavailable. It ran about 7m44s without a phase deadline. No plan sealed, Implementation did not start, and final validation did not run. The two execution warnings and final provider status are retained in the run events; their exact provider cause is not established by the available durable records.

This attempt justified testing the existing uncommitted, bounded same-context reminder guard and clearer Research instruction. Source/mock regression tests establish that the guard may issue at most three reminders and cannot promote prose. Those checks are separate from live evidence.
