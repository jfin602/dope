# Prompt assessment — c15-voice-chat (condensed)

**Owner-approved revision 2026-12-08:** Nine-prompt sequence supersedes the unexecuted sixteen-prompt draft at [54bcfec](https://github.com/jfin602/dope/commit/54bcfec896b79002566f716ba6e799c7aad53080). Original prompt bytes remain in Git history, not active runner files. Do not run the old stack. No remote implementation checkpoints/evidence were present; local execution state is not accessible from this review. If any old prompt ran locally, stop and reconcile before using the replacement. No scope/contract reduction, version change or qualification.

Reviewed source baseline 54bcfec / 0.15.16; product source unchanged from earlier ADR 0065 review. VC1–VC10 retained. Source evidence: VoiceService/voice-recording/voice-backend provide bounded completed WAV only; AI Center and Chat already own local setup and draft dictation. Chat service/controller/backend own runTurn, leases, draft, permissions and activity. backend-module binds PiRuntimeFactory and PiModelBridge singleton; worker.mjs wraps chat/completions and observes headers, not full stream settlement. PiModelBridge.completeAutocomplete calls a separate generation inside ask_quill_for_code; one-slot session-level admission can deadlock. Direct local provider/probes, Codex/Gemini and synthesis routes require shared admission too. ConversationEvent has distinct thinking/provisional/answer classification; only verified answer speech allowed. Existing tests consume compiled lib; root product aggregate omitted voice and reasoning-autocomplete tests at reviewed baseline.

## Consolidation decision

The owner approved reducing 16 to 9 prompts rather than deleting requirements. Old responsibilities map to new as follows:

| New prompt | Previous prompts | Contract |
| --- | --- | --- |
| P1 | 1–2 | VC5, VC9, VC10 |
| P2 | 3–4 | VC5, VC7, VC9 |
| P3 | 5–6 | VC5, VC7, VC9, VC10 |
| P4 | 7–8 | VC3, VC4, VC8, VC10 |
| P5 | 9–11 | VC1, VC2, VC3, VC4, VC7, VC9, VC10 |
| P6 | 12–13 | VC6, VC7, VC8, VC9, VC10 |
| P7 | 14 | VC1, VC2, VC3, VC4, VC5, VC8, VC9, VC10 |
| P8 | 15 | VC1–VC10 |
| P9 | 16 | VC1–VC10 |

All use GPT-6 Sol High due to architecture/security, integration or combined scope; P7 previously Medium but owner-approved condensed table assigns High. Seven implementation slices, one headless T2 and one manual T3. P1–P6 are deliberate time-budget exceptions (see plan); P7 ordinary. No new provider, extra LLM, duplicate Chat, always-on mic, wake words, cloud fallback or automatic approval. Real local incremental API/TTS deployment, cancellation settlement and dual-slot/latency capability remain unverified. P1 confirms actual protocol and source seams; P9 proves actual behavior. If critical seam cannot be resolved safely, stop; no invented capabilities or fallback.
