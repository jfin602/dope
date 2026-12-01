# Prompt assessment — Phase 15 locking milestone

Status: assessed/owner-requested authoring; not implemented. Source `71ce02d10587a1b617b8aa78171ef963a305f50c`. Retain the reviewed eight responsibilities (P1–P7 implementation/integration, P8 manual feature-only closeout); scope from ADR 0061/FL1–FL9. Backend first; expose effective lock controls only once authority and editor protection are complete. No new TDD subsystem.

Owner explicitly selected `p15`, replacing proposed `p15a`. Unsliced runner targets 0.15.<prompt-number>. Existing 0.15.1 is prior Explorer repair, not a P1 completion. Manual real P1 at 0.15.1, then owner-reviewed actual PASS checkpoint with exact subject and receipt, allows existing runner to resume P2 without rewriting runner or history. See README. P2–P7 runner; P8 manual. Versions 0.15.1–0.15.8. This changes execution routing/version numbering, not approved responsibilities. P6 High/T2 rather than Medium/T1 due actual save authority cross-boundary.

- P1: Persistent change lock authority (T1; FL2, FL3, FL5 (policy)).
- P2: Enforce change locks across Work mutations (T2; FL3–FL6).
- P3: Enforce locks across Bash and validation processes (T2; FL5–FL7).
- P4: Guard other project mutation routes (T2; FL5, FL8).
- P5: Native Explorer change-lock controls (T1; FL1–FL3, FL7).
- P6: Native editor read-only and save protection (T2; FL1, FL6–FL8).
- P7: Integrated change lock security and regression gate (T2; FL1–FL8 integrated).
- P8: Independent change lock qualification closeout (T3; FL1–FL9).

Risks: canonical/isolated path aliases, synchronization/active processes, trusted registry missing/corrupt state, opaque MCP and alternate publishers, native editor save. Fail closed; no arbitrary OS protection claim. Local checkout not inspected; execution preflight remains mandatory.
