# Report-linked evidence cleanup — 2026-11-28

This is a retention decision, not a new product qualification. The [manifest](2026-11-28-report-batch-cleanup-manifest.json) records the exact removed paths, SHA-256 hashes and allocated bytes. Git history still contains the original records. Current summaries keep each tested source, verdict and material limitation.

| Retired report and exclusive captures | Why the batch is no longer needed in the live tree | Retained record |
| --- | --- | --- |
| `c10-horizontal-color` P11 failed committed-source browser replay, eight PNGs | Its 2026-10-14 count mismatch was fixed in cycle 2 and verified on committed source `a06cf33`. The earlier failed verdict, `bbf662a` source, stored-dependency and keyboard/layout observations remain summarized; later R3 requalified the interface on newer source. | [P11 repair summary](../../tasks/c10-horizontal-color/qualification/p11-repair-loop/summary.md), [committed-source replay](../../tasks/c10-horizontal-color/qualification/p11-repair-loop/final-committed-source-replay.md), [R3 final](../../tasks/c10-green-recovery/qualification/r3-interface/final-qualification.md) |
| `c13-docs-view` P9 standalone Documents viewport run, six PNGs | The owner superseded that viewport with the native Theia editor. The P9 NOT GREEN result and A/B/D evidence gaps, R3B blocker and tested source remain in the owner closeout; the replacement was independently tested in R2 and remains technically NOT GREEN in its recorded scope. | [Docs view owner closeout](../../tasks/c13-docs-view/qualification/owner-closeout-2026-11-08.md), [native editor R2](../../tasks/c13-native-doc-editor/qualification/r2-native-editor-requalification.md) |
| `c10-green-recovery` R3 preliminary cycle 1, its screenshot inventory/hash list and twenty PNGs | The first 2026-10-15 browser/native cycle was NOT GREEN because saved Chat, keyboard/focus, relationships, recovery, navigation and completion checks remained open. Four subsequent repair cycles qualified those groups and the final R3 result on source `687721e`. The initial source, verdict, observed basic import/prompt/reload and outstanding cases remain in the family summary. | [R3 family summary](../../tasks/c10-green-recovery/qualification/r3-interface/family-summary.md), [R3 final](../../tasks/c10-green-recovery/qualification/r3-interface/final-qualification.md) |

The three batches comprised three reports, two batch-specific manifest/index files and thirty-four exclusive images. They reclaimed **3,981,312 allocated bytes** (about 3.8 MiB). No retained Markdown page linked to a removed path when deletion began; the historical P9 prompt still names its original output path as a record of what it requested, and the retention manifest now accounts for that retired output. Each removed file was a tracked, unchanged regular file, with no open handle reported by `lsof`. No product source, original prompt, current qualification verdict or Roadmap Gate status changed.

## Largest remaining report-linked groups

| Group | Allocated space | Why retained |
| --- | ---: | --- |
| Active c14 Work P4-R1 evidence, including two native XWD captures | 20,725,760 bytes | The current owner-dirty closeout names and hashes these files; its repair/qualification is still active. |
| c10 R3 browser/native interface after preliminary-cycle removal | 17,760,256 bytes | The final R3 and R6 acceptance matrix inherit specific PASS checks from repair cycles 1–4, including keyboard, themes, relationships, recovery and native continuity. |
| c13 native editor qualification | 3,686,400 bytes | R2 is the independent current-editor observation and still has explicit technical gaps. |
| c10 P9 linked-Markdown family and requalification | 3,203,072 bytes | The later scoped Green relies on the actual Codex ↔ Dope exchange and source safety observations. |
| c14 Work P4 browser screenshots | 1,740,800 bytes | This is the scoped PASS evidence for the current Work flow; no later equivalent report replaces it. |

After this cleanup, `docs/` contains **340 visual files** totaling **58,203,909 logical bytes**. The first visual-only pass removed seven additional uncited PNGs under its separate manifest. Review the retained groups only after their evidence dependencies are separately consolidated.
