# Milling v4 Experiment Log

Every meaningful evidence-model change is recorded here in the order made,
with rationale written BEFORE evaluation. Ground truth (VB) may be consulted
for evaluation only after each change is implemented — never to design it.

---

## ENTRY 0 — Control established
- HYPOTHESIS: n/a (control).
- CHANGE: none. v3 rule (`milling-evidence-rules-v3`) frozen as baseline.
- RATIONALE: Milestone-3 final state preserved as-is.
- RESULT (measured): detection 5/16; TP 4 + late 1; FP 1 (case 7);
  FN 9 (incl. severe 14@1.14mm); changes 1 tool; decisions 1 tool;
  CRITICAL 0; confounding failures 0.
- KEEP: baseline recorded in `artifacts/milling-v3-baseline.md`.

---

## ENTRY 1 (planned scope of v4, fixed before implementation)
- HYPOTHESIS: sub-run windowing exposes transient/channel-asymmetric wear
  signatures that whole-run RMS dilutes; structured asymmetric evidence
  (persistence + magnitude + relational support) can separate such
  signatures from noise without a bare 1-of-N threshold.
- CHANGE (intended feature families, all deterministic):
  1. equal-length windows (10) per run/channel;
  2. per-window RMS + high-frequency energy-ratio proxy (first-difference
     energy / total energy) + kurtosis;
  3. per-run aggregates: median, max/median excursion, burst density
     (fraction of windows above run-median), persistence count;
  4. relational features carried over from v3 (efficiency gap,
     table-vs-spindle divergence).
  New evidence kinds under consideration: `transient_burst_evidence`,
  `spectral_shift_evidence` (names provisional, domain file decides).
- RATIONALE BEFORE EVALUATION: Milestone-3 false negatives concentrated on
  tools whose late-life VB grew while whole-run medians stayed near baseline;
  physically plausible mechanism is short bursts localized in time and/or
  concentrated in one channel/frequency region.
- RESULT (measured after v4 implementation, BEFORE head-to-head):
  - Transient burst path calibrated against signals: case 13 r12/r15 show
    AE_spindle persistent bursts (maxExcursion 1.93/1.97, persistWindows 10),
    rms ratio ~1.46–1.62. With burstExcursionRatio 1.8 (>=2 channels at r6
    already fire spectral/coherent, so early firing on healthy must stay
    gated by the Phase-5 safety test).
  - Added dedicated `burstExcursionRatio` (0.1.8) for the asymmetric path,
    decoupling persistence/excursion logic from the v3-style coherent gate
    (strongSingleRatio kept at 2.2). No further tuning performed.
- KEEP: v4 feature set as implemented; thresholds locked.


(Further entries appended below as changes are made.)
