# P9 live resume — 2026-12-09

**Feature verdict: NOT GREEN.** This is a second, explicitly owner-authorized P9 attempt. The earlier [P9 stopped closeout](P9-final-closeout.md) remains unchanged. Live testing stopped at the first material finding: after one completed local Gemma Chat turn, Dope continued to report its sole inference slot occupied while LM Studio was idle and had no established connection on port 1234. No second request was sent.

## Basis and preflight

- Product source remained `8b9027764c9571e5dec9b73814e4801ec81685a2`, version `0.15.16`. The only source-tree edits are uncommitted test-fixture corrections and qualification receipts; no product code or version was changed. `git diff --check` passed.
- The original full `npm run test:product` failure remains as recorded in the first closeout: 1,141/1,267 passed, 126 failed before the separate Software Map suite. After the P2/P3 mock corrections, the focused Voice/Chat/admission suite passed 88/88, restart passed 3/3, Pi integrity passed, and Software Map initialization passed 29/29. Three unrelated aggregate assertion failures remain unresolved.
- The previously timed-out Guided mock providers never sent a terminal SSE marker. Their fixture streams now end with `[DONE]` in the same completed response, so the recovery tests have provider-terminal proof without weakening admission. On this final test-fixture source, Guided Research passed 33/33 and Guided Implementation passed 62/62, including the overgeneration and after-edit recovery cases. The original timeouts are retained in the first closeout. No full aggregate rerun was made because product source did not drift.
- The owner had authorized microphone, speakers, and local Gemma. LM Studio showed `gemma-4-a4b-98e-v7-coderx-it`, 14.43 GB, Q4_K_M file, 45,056 context, parallel 1, local device. Its launch requested maximum Vulkan GPU layers; actual placement was not measured. Dope's capacity stayed at its default one slot. Voice Lab Balanced loaded Moonshine English Small Streaming and Pocket TTS locally; Dope was configured for its exact `/api/transcribe` endpoint in a disposable XDG profile. Dope's selected synthesis adapter is Piper `/synthesize`; no Piper service was available or substituted.
- Disposable project/profile: `/tmp/dope-p9-voice-E3v9RasO`. The exact-source Electron and browser builds both completed. Native Electron started, but the available computer control exposed no native windows, and Electron rejected direct browser access to its token-protected frontend. Only the separately built browser app was interactively tested; this is browser evidence, not native mic/hotkey/audio proof.

## Live observation

At approximately 14:28 UTC, the disposable browser Chat selected the loaded Gemma explicitly and sent one text request: “Reply in one short sentence: what does a microphone do?” Dope showed one user message, a `Working` state, and then one final answer: “A microphone converts sound waves into an electrical signal for recording or transmission.” The UI reported `Finished 26s`; response info showed `Status: complete`, exact explicit-turn routing, and `Actual: local/gemma-4-a4b-98e-v7-coderx-it`. This confirms one real local Chat response, not Voice Chat or a latency target pass.

After the answer, AI Center reported **1 slot, 1 occupied, 0 queued**. Switching away from and back to Voice refreshed the view and still showed 1 occupied. More than a minute after send, LM Studio reported the model `IDLE`, and `ss` found no established connection to port 1234. The UI does not expose whether the occupied lease is active or uncertain, so the precise cause and owning request remain unproven. An automatic title request may have followed the answer; attribution requires a bounded request/settlement trace. Treat this as a capacity-release failure until independently diagnosed. No queued second turn, forced slot release, resize, server setting change, or retry followed.

## Scope at stop

| P9 area | Result |
| --- | --- |
| Exact-source native/browser build and loaded local model recognition | PASS for build and browser model selection; native interaction GAP. |
| One real Gemma text Chat turn | PASS for one visible answer and exact route; 26-second UI turn, with no first-token or first-phrase timing trace. |
| One-slot admission after settlement | **FAIL / material:** Dope still showed occupied while the provider was idle and disconnected. |
| Voice Lab profile | Configured and model loaded; actual microphone capture/transcription NOT RUN. |
| Piper audio, Text→Voice→Text, interrupt, hotkeys, themes, restart | NOT RUN. No Piper service and no native control. |
| Work, Quill, two-slot concurrency, cold/warm five-turn timing | NOT RUN. One-slot failure stopped further provider traffic. |

No microphone audio was recorded, no speech played, and no owner project or cloud service was used. Cold/warm timing counts remain 0/0 for Voice. The disposable Dope browser, native Electron, and Voice Lab processes were stopped; the owner's loaded Gemma was left unchanged. This attempt does not award a feature, Phase 15, Roadmap Gate, or version GREEN and makes no commit.
