# P1 progression — shared inference admission

**Basis:** pre-task HEAD `fd3211dd38ac7689f69e51f01b4e665f95ffa092`, descended from the original P1 basis `54596d7c`. The preserved dirty tree contained `inference-admission.ts`, its focused test, and [P1-audit.md](P1-audit.md). The first nine-prompt attempt ended PARTIAL without a checkpoint, as recorded in [the owner revision](../progression-revision-2026-12-08.md); its original audit remains unchanged. No older sequence checkpoint or other dirty owner file appeared in `git status --short`. No local runner log was available to inspect.

## Scoped implementation

The existing backend-only `InferenceAdmission` is the P1 deliverable. It admits individual provider requests with backend-supplied owner, request, exact connection/model, priority and optional scoped Chat identity. It defaults to one slot, permits at most two, bounds the queue, gives Interactive priority for free capacity and FIFO within a priority, excludes simultaneous requests for the same mutable Chat, and handles queued abort and safe resize. Opaque leases reject duplicate or stale settlement. A verified terminal result releases a slot; uncertain completion quarantines it until explicit, independently justified reconciliation. Disposal rejects queued and future requests. Logical Chat/Work sessions have no lease: a broker tool wait must occur between provider requests. The class has no browser RPC or production route attachment yet, so it cannot claim to enforce the limit until P2/P3 wire it.

## Next integration seams

| Owner | Request and terminal obligation |
| --- | --- |
| P2 Pi host/worker | Share one backend singleton across `PiRuntimeFactory` hosts. Admit each worker SDK `/chat/completions` fetch, including Chat, Work, Guided, continuation and compaction. The current wrapper observes response headers only. Add body-terminal/cancellation acknowledgement; treat abort, timeout and worker exit as uncertain until upstream settlement is established. Release before tool waits and nested Quill requests. |
| P3 registry/providers | Admit direct local and compatible streaming generation, OpenAI Responses, Gemini, probes and synthesis/background model calls at their actual producer request. Use each protocol's verified finish, never headers or iterator abandonment alone. Hosted Codex turns require matching `turn/completed`; interruption/process exit is not positive terminal proof. Health/discovery GETs and tool effects are outside inference admission. |
| P3 Quill | Admit `PiModelBridge.completeAutocomplete` separately at its bound exact local model, after the parent provider request settles; full response validation is its success seam, transport abort is uncertain. |
| P4–P9 speech/Chat | Existing Voice sends completed WAV for local final transcription; deployed incremental STT and TTS capability are unverified (P4/P9). `runTurn`/`cancelTurn` retain Chat lease ownership; answer classification and interruption/audio behavior belong to P5/P6/P9. Configurable shortcut and editor/system conflicts belong to P5/P9. |

The complete source route map and original validation gap are in the unchanged [P1-audit.md](P1-audit.md). P2/P3 must mint identity from trusted backend selections and enforce one shared instance; they must not expose `acquire`, `settle` or `reconcile` to untrusted callers. P9 owns broad route, model, audio, native, performance and dual-slot qualification.

## Checks on this continuation

- `npm run build --workspace @dope/theia-extension` — PASS, compiled the preserved P1 source.
- `node test/unit/inference-admission.test.ts` — PASS, 6/6 cases: default/limit/priority/FIFO, queue cancellation, resize/stale denial, same-Chat exclusion, nested request progression and uncertain quarantine/disposal. `node --test test/unit/inference-admission.test.ts` also exited 0 but reported the file as one subtest; the direct command confirms the six cases executed.
- `git diff --check` — PASS. Root and all package manifests remain `0.15.16`.

No provider, browser, native UI, microphone or real model was exercised. The original audit's full Pi runtime test failure was not rerun; P9 owns broad regression evidence.
