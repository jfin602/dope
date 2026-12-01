# P15 P7 recovery — native process authority

**AUTHORED ONLY / NOT RUN — 2026-12-01.** Reviewed GitHub source `5595ca280b41113b95d1dcba9026c8040f4b4df2` / 0.15.7. [Original P7 NOT GREEN](../qualification/P7-integration.md) is preserved; focused Agent Store and Software Map repairs do not establish integrated PASS.

Owner requested the three targeted manual recovery prompts. The approved direction is conservative fail-closed protection for uncontained Dope-controlled processes when a lock exists, not a trusted-terminal exception or a new sandbox project. Reuse the existing lock authority. Keep normal unlocked operation and contained Work/test execution; deny opaque effects rather than allow a bypass.

| Prompt | Responsibility | Version |
| --- | --- | --- |
| [R1](R1-process-authority-inventory.txt) | Assembled process/effect inventory and concrete enforcement plan | 0.15.7 unchanged |
| [R2](R2-process-boundary-enforcement.txt) | Implement and test the common native process boundary | 0.15.7 unchanged |
| [R3](R3-p7-integrated-requalification.txt) | Complete actual P7 integrated gate and prepare reviewed checkpoint | 0.15.7 until gate passes; 0.15.8 on successful P7 |

Execute **manually**, GPT-6 Sol High, in order. R1 PASS means the inventory/plan is complete, not that locks are qualified. R2/R3 must stop on any mandatory unresolved effect. No additional owner approval solely to start a selected prompt; never auto-start the next. These files are deliberately in a nested folder outside the runner's root P*.txt grammar; do not invoke the phase runner on recovery.

R3 owns the consolidated P7 evidence, not a second feature closeout. After actual R3/P7 PASS and coherent version update, the owner may review and commit the intended changes with exact subject `0.15.8` and the actual terminal P7 PASS receipt in the body, following existing runner checkpoint semantics. No synthetic receipt or marker. If preferred, leave version/checkpoint to the original runner P7 only after restoring a coherent pre-P7 entry; that is a separate deliberate owner execution, not an automatic R3 action. Never rerun completed P1–P6 or start P8 on NOT GREEN.

After genuine P7 PASS and reviewed checkpoint, separately execute the existing [P8 manual qualification](../P8-change-lock-qualification-closeout.txt). P8 alone owns final aggregate and live local-model/GUI feature qualification. Stop after locking qualification; Phase 15 remains OPEN, later TDD milestones unassigned.
