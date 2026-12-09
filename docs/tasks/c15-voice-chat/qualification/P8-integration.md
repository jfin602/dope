# P8 integration handoff to P9

**Source candidate:** pre-task HEAD `518426092f4bbcd8e8e4833c45d18ca39b202057` (P7 runner checkpoint) plus the uncommitted P8 test registration, fixture and receipts. All root/package manifests remain `0.15.16`. P1–P7 progression receipts are present. This is implementation assembly, not product qualification.

## Production route map

`backend-module.ts` binds one singleton `InferenceAdmission`. It passes that owner to the Pi runtime factory, direct model registry, Quill bridge, capability probe, Codex routes and Software Map. The same module exposes `VoiceBackend` through `voiceServicePath`; its capacity setting changes that singleton. `frontend-module.ts` proxies `VoiceService` to the existing Chat widget and AI Center. `ChatPanelController` submits Voice through ordinary `ChatBackend`/ChatRepository and the selected model route, retaining the existing source, command, approval and consent owners. The new `voice-integration.test.ts` checks these registrations and a shared-capacity fixture. No production rewiring was needed on this source.

## P9 exact-source test checklist

Run `npm run test:product` once on the P8 checkpoint; it builds the extension and now includes `test/unit/voice-integration.test.ts`, `voice.test.ts`, `chat-grounded-turn.test.ts`, `inference-admission.test.ts`, `model-registry-inference-admission.test.ts`, `pi-inference-admission.test.mjs`, `quill-inference-admission.test.ts`, and `reasoning-autocomplete.test.ts`. It also retains the Chat, Work, Docs, Roadmap, MCP, model and broker suites already registered. Then run `npm run test:restart` for restart behavior and `npm run check:pi-runtime` if the final source affects Pi runtime. Do not infer that registration is a passing aggregate.

| VC | Deferred P9 fixture and observation |
| --- | --- |
| VC1–2 | `chat-panel.test.ts`, `chat-grounded-turn.test.ts`, `voice.test.ts`: mixed Text/Voice saved history, draft retention, one send, reconnect/project switch, toggle, focus, narrow layout, accessibility. |
| VC3–4 | `voice.test.ts`: hold repeat, early release, focus loss, late permission, bounded capture, stale/empty transcript, loopback/redirect limits, transient WAV, local final-only STT and separately configured Piper TTS. Verify real service capability in native UI. |
| VC5 | `voice-integration.test.ts`, `inference-admission.test.ts`, `pi-inference-admission.test.mjs`, `model-registry-inference-admission.test.ts`, `quill-inference-admission.test.ts`, `reasoning-autocomplete.test.ts`, `work-session-runtime.test.ts`: mixed Chat/Voice/Guided/Standard/Quill/direct/probe routes at one/two slots, no third or nested deadlock, same-Chat isolation, queue priority, cancel settlement/quarantine, stale release and unrelated Work survival. Trace actual provider requests, not only leases. |
| VC6–7 | `chat-grounded-turn.test.ts`, `chat-command-broker.test.ts`, `documentation-application.test.ts`, `roadmap-chat-publication.test.ts`, `mcp-chat-worker-integration.test.ts`, `reasoning-autocomplete.test.ts`: exact model/context, hosted consent, source boundary, protected slash commands, Docs/Roadmap/MCP review and Work grant negatives. Exercise these through spoken input in P9. |
| VC8–10 | `voice.test.ts`, `chat-panel.test.ts`, `chat-grounded-turn.test.ts`: classified answer-only speech, reasoning/provisional exclusion, completed text survival, TTS failure, interruption, late events, microphone/audio cleanup, restart with no automatic capture or replay. Verify native audio and timing. |

P9 owns all broad T2 mock execution, browser/native/manual checks, local Gemma 4 and speech service evidence, exact backend/model/settings, real one/two-slot capacity and resource use, and cold/warm latency samples. Current recognition reports **final-only**; incremental Voice Lab transport is unverified. Two slots are explicit controlled-test only and reset to one on restart. The admission limit covers Dope-managed requests, not external model-server clients. Do not claim cache isolation/reuse or latency from these headless fixtures. Preserve historical failed receipts and report actual P9 gaps by VC.
