# P8 progression — integrated test assembly

**Source basis:** pre-task HEAD `518426092f4bbcd8e8e4833c45d18ca39b202057` (P7 runner checkpoint), clean worktree at entry, P7 scoped implementation PASS receipt and coherent `0.15.16` manifests. P8 changes remain uncommitted for the runner. Earlier receipts are unchanged.

Production registrations already connect Chat, Voice controller/service, and shared inference admission. P8 adds `test/unit/voice-integration.test.ts` for the production registration map and one combined Voice/Guided Work/Quill capacity, same-Chat, uncertain-settlement and draft/one-send fixture. `test:product` now registers that fixture and existing Voice, admission, Pi, Quill, reasoning-autocomplete and grounded Chat tests. No production code or version change was needed.

**Final-source focused checks:** `npm run build:extension` passed. `node test/unit/voice-integration.test.ts` passed 2/2. `node --test-name-pattern='Voice P5 saves one ordinary utterance identity' test/unit/chat-grounded-turn.test.ts` passed 1/1. `node --test-name-pattern='Quill waits for settled Gemma' test/unit/quill-inference-admission.test.ts` passed 1/1. `git diff --check` passed; all manifests are `0.15.16`. Full `test:product` and live checks were deliberately deferred to P9.

**Next interface:** P9 can use the registered aggregate and fixture map in `P8-integration.md` against the runner's P8 checkpoint. P9 owns the full integrated T2 matrix, restart/Pi checks, native/browser/local speech and Gemma evidence, performance/resource measurements and VC1–VC10 feature-only verdict. Final-only recognition, unverified backend cache behavior and optional two-slot capacity remain explicit limitations, not P8 qualification claims.
