# P9 — Voice Chat qualification closeout (2026-12-09)

**Feature verdict: NOT GREEN.** This is a stopped P9 attempt, not a Phase 15, Roadmap Gate, or version decision. The headless gate exposed unresolved Guided recovery timeouts after its stale fixtures were corrected. Native microphone, speech, Gemma, and performance checks were therefore not started. Preserve this failure and the earlier P1 PARTIAL audit.

## Exact basis and scope

- Entry: clean local `main` at `8b9027764c9571e5dec9b73814e4801ec81685a2` (P8 checkpoint), eight commits ahead of `origin/main`; P1–P8 receipts present. Root and package manifests read `0.15.16`.
- Final candidate: the same product source and version. Only test fixtures and this receipt are uncommitted. Mock Pi hosts now expose the P2 `bindInference` interface; the offline Work fixture supplies a real admission owner; Guided fixture grants name their existing `guided` strategy. No product code, model binding, saved Voice setting, provider, or owner project was changed.
- Operator explicitly authorized disposable microphone, speaker, and local Gemma tests. No such capture, playback, model load, or Work run occurred because the headless gate did not clear. `lms ps` reported no loaded models; that read woke the LM Studio API service, which was stopped again after confirming no active clients. No Dope native window, Voice Lab server, or Piper service was running at preflight. The installed Voice Lab assets were inspected but not substituted for Dope's Piper synthesis adapter.

## Headless evidence

| Check | Observed result |
| --- | --- |
| `npm run test:product` on P8 HEAD | Extension build PASS; 1,267 tests: 1,141 PASS, 126 FAIL. The command stopped before its separately chained Software Map initialization suite. This initial failure is retained, not relabeled. |
| P2/P3 fixture correction | Affected Pi Work, Quill, MCP, model-routing and Work Inspector recheck: 56/57 PASS; the second MCP mock host still lacked `bindInference`. After correcting it, MCP 1/1 PASS. Model connections then passed 6/6. No product bypass or optional inference binding was added. |
| Focused final-source Voice/Chat/admission suite | 88/88 PASS across Voice, Voice integration, Chat panel/grounded turn, core and registry admission, Pi admission and Quill admission. These are mock/source results, not native or real-model proof. |
| Guided fixture correction | Two representative cases PASS after the reviewed strategy was set to `guided`. The broader recheck was stopped after repeated timeouts: 78 PASS, 8 CANCELLED at stop. `guard-overgeneration` and `guard-after-edit` each hit 40 seconds; four Research repeated-stream/overgeneration cases each hit 30 seconds. The test-file wrapper cancellations follow the interrupted run. No result is asserted for uncompleted cases. |
| `npm run test:restart` | 3/3 PASS, including Electron state, Project Mind, and Software Map restart fixtures. |
| `npm run check:pi-runtime` | PASS: Pi 1.4.0 integrity and 121 locked packages. |
| Software Map initialization suite, run separately | 29/29 PASS. |
| `git diff --check` | PASS for test-fixture edits. |

The original aggregate also reported three distinct pre-existing contract/assertion failures outside the changed Voice source: the four-phase Guided transition assertion in `agent-core.test.ts`, a Work renderer source-pattern assertion in `message-code-copy.test.ts`, and a WorkItem launch error assertion in `workitem-delegation.test.ts`. They were not repaired or counted as Voice PASS. The aggregate's other failures were predominantly the stale Guided strategy and Pi host fixtures above.

The new timeouts are material for VC5/VC9. Current `PiRuntimeHost` marks an admitted request uncertain on unverified settlement, and `InferenceAdmission` keeps uncertain capacity occupied pending explicit reconciliation. The stalled recovery cases may reflect that interaction, but this attempt captured no provider-terminal trace proving the exact cause. Releasing a slot merely to make a test pass would weaken the no-third-request guarantee. The safe next diagnosis is a bounded provider-request/settlement trace for one failed recovery case, followed by a narrow correction and affected/full recheck.

## VC1–VC10 disposition

| Contract | P9 evidence and gap |
| --- | --- |
| VC1–VC2 unified Chat and composer | Mock one-send, draft retention, same-Chat ownership, microphone-off construction PASS. Native toggle, focus, narrow layout, theme, keyboard and saved mixed history NOT RUN. |
| VC3–VC4 capture and local speech | Mock hold/release, stale/late permission, bounded final transcription, local endpoint guards and Piper WAV validation PASS. Real microphone, Voice Lab capability, final/incremental transport and Piper playback NOT RUN; no Piper service was available. |
| VC5 shared admission | Core one/two-slot, queue, same-Chat, no-third, Pi/Quill and uncertain-settlement fixtures PASS. Guided recovery timeouts leave cancellation/continued Work behavior unresolved. Actual Gemma concurrency, RAM/GPU and external-client boundary NOT RUN. Two slots remain controlled-test only. |
| VC6–VC7 profile and authority | Focused Chat/Voice request and protected spoken-command fixtures PASS. Full aggregate failed; real selected-model context, approved investigation, consent/source negatives through spoken input and live Work survival NOT RUN. |
| VC8–VC10 speech, interruption, recovery | Mock classified answer-only queue, TTS failure, cancellation and restart fixtures PASS. Audible native playback/stop, mic release, provider settlement after interrupt, project switch, restart no-replay and error recovery NOT RUN. |

Cold/warm timing samples: **0/0**. Release-to-transcript, queue, first token/phrase/audio, end-to-end speech, stop latency, CPU/RAM/GPU and throughput are **unmeasured**; neither the 3-second warm nor 150-ms stop target was evaluated. No cache isolation/reuse or incremental recognition claim is made. The full feature cannot be GREEN from source/mock passes or a browser-only check.

**Stop:** No native/model exposure, unrelated repair, self-commit, version change, automatic Work run, Phase closeout or Gate award followed this result.
