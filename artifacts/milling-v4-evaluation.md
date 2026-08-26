# Milling v4 Final Evaluation (Phase 20)

Reference: `artifacts/milling-v3-v4-comparison.md`, `milling-v4-ablation.md`,
`milling-v4-signal-study.md`, `milling-v4-experiment-log.md`,
`penoch-value-after-v4.md`.

## Answers

1. **Did v4 materially outperform v3?** Detection 5/16→13/16 adverse-DoT
   (TP 4→13, FN 9→0 at the ≥0.50mm post-hoc VB threshold), median lead 1→4
   runs. Yes, on recall. But FP went 1→2 (cases 7 and 2), and CRITICAL
   events 0→10 — v4 is substantially more sensitive AND more alarm-happy.
   So: materially better recall, not unambiguously better precision.

2. **Did false positives increase?** Yes, +1 (case 7 @ r5, case 2 @ r12).
   Both are genuine borderline tools (VB 0.46 / 0.43 mm) just under the
   0.50 mm serviceability line — i.e. they are near-true, not cosmetic, but
   by the fixed a-priori rule they are FP.

3. **Did process-condition robustness survive?** Yes. The Phase-5
   regression (healthy gate run silent across all 16 tools) still passes.

4. **Which feature family mattered most?** The per-window persistence /
   burst mechanism itself. Ablation: removing any one family leaves 13/16;
   only disabling the coherent family drops to 12/16 with lead 4→2. The
   windowing, not the individual new families, is the main driver.

5. **Did relational evidence matter?** PARTIALLY. process-instability helps
   interpretability but is not individually load-bearing (norel=13/16).

6. **Did asymmetric evidence solve important false negatives?** Yes for
   the aggregate. Case 14 (VB 1.14, a v3 FN) and cases 2,3,9,12,15,16 were
   recovered; case 14 flags at r6 with a spectral-shift + burst. But
   ablation shows most recoveries come from windowing + relaxed coherence,
   not asymmetric evidence alone (notrans=13/16).

7. **Did windowing solve RMS dilution?** YES/PARTIAL. The hypothesis is
   confirmed: late-life case 13 r15 bursts (excursion ~2.0, persistWindows
   10) that v3 hid are now surfaced in-window. Precision cost: the same
   persistence machinery can over-alarm near-border tools (FP cases 2, 7).

8. **Did PENOCH add meaningful value after the richer adapter?** Yes —
   MODERATE-to-HIGH. It turned a raw event list into an auditably changing
   state (signal + direction + phase + change + decision), provenPG in
   demoV4. It does not do detection; it structures it.

9. **Is the adapter becoming too intelligent/heavy?** Yes, a real concern.
   v4 added ~250 lines and 4 interlocking threshold families. This is
   trending toward a bespoke wear detector, which must be checked against
   the "test the architecture, not win a benchmark" stop condition.

10. **Does the evidence/core separation still make architectural sense?**
   YES — strongly. The entire v4 complexity (windowing, persistence,
   asymmetry) is adapter-local; the core was modified ZERO lines. v4 proves
   the boundary: richer intelligence, unchanged generic structure.

11. **Did we observe recovery/reversion PENOCH represents poorly?** YES.
   Case 7 (r5 flagged, then stable as bursts fell) and case 2 (advisory at
   r12 then receding) are concrete transient-deterioration-that-resolves
   examples. Accumulated wear index cannot recede without counter-events;
   reinforces `core-change-proposal.md` (no core change made).

12. **What transfers to a different domain?** (a) Whole-run summaries can
   hide localized, channel-asymmetric events — sub-run structure matters
   and is cheap; (b) sensitivity gains come mostly from *persistence of
   short-lived structure* rather than adding physics; (c) the generic core
   absorbed an arbitrarily richer adapter with zero changes — that is the
   portable result, independent of wear/physics.

## Gate checklist (substantiated)
typecheck PASS · core 38/38 byte-identical (re-verified below) ·
original 50/50 · C-MAPSS 15/15 · Milling v3 13/13 · v4 14/14 ·
v3 baseline preserved (`milling-v3-baseline.md`) · v3-v4 comparison done ·
ablation done · adversarial v4 tests done · no VB leakage · deterministic
replay PASS · condition safety PASS · PENOCH-value assessed · README/PASSDOWN
updated.