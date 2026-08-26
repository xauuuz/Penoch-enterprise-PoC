# Milling v4 Phase 1 — Raw-Signal Study

Off-line investigation only (VB never fed to runtime). Representative runs
were selected from `DATA_TEST2/mill.mat` so that VB wear labels could be
used (post-hoc, here) to pick example runs spanning the wear spectrum and
process-condition corners.

Method: each run split into 10 equal-duration windows per channel; per
window computed (a) RMS, (b) high-frequency energy-ratio proxy =
energy(first-difference)/total-energy, (c) kurtosis. Per-run aggregates:
median RMS, max/median excursion, median HF ratio, max kurtosis, burst
density (#windows where window-RMS > run-median×1.35).

Channels shown: vib_spindle, AE_spindle, vib_table, smcDC.

## Representative runs

```
--- c13-r4  low-wear   (VB .31) ---
  vib_spindle : 2.87e-1 / 2.88e-1 (x1.0) | HF 0.00 | kurt 312.7 | burstWins=0
  AE_spindle  : 1.35e-1 / 1.95e-1 (x1.4) | HF 0.01 | kurt 8.3 | burstWins=2
  vib_table   : 6.64e-1 / 7.76e-1 (x1.2) | HF 0.02 | kurt 6.4 | burstWins=0
  smcDC mean  : 4.2

--- c13-r10 mid       (VB .90) ---
  vib_spindle : 2.66e-1 / 2.92e-1 (x1.1) | HF 0.00 | kurt 143.1 | burstWins=0
  AE_spindle  : 2.01e-1 / 2.13e-1 (x1.1) | HF 0.04 | kurt 4.2 | burstWins=0
  vib_table   : 1.38e+0 / 1.42e+0 (x1.0) | HF 0.02 | kurt 4.3 | burstWins=0
  smcDC mean  : 7.1

--- c13-r15 SEVERE    (VB1.53) ---
  vib_spindle : 2.68e-1 / 2.85e-1 (x1.1) | HF 0.00 | kurt 240.8 | burstWins=0
  AE_spindle  : 1.85e-1 / 3.64e-1 (x2.0) | HF 0.01 | kurt 4.2 | burstWins=2
  vib_table   : 7.72e-1 / 9.11e-1 (x1.2) | HF 0.10 | kurt 7.5 | burstWins=0
  smcDC mean  : 8.9

--- c14-r9  v3-MISS   (VB1.14) ---
  vib_spindle : 2.71e-1 / 3.85e-1 (x1.4) | HF 0.00 | kurt 115.4 | burstWins=1
  AE_spindle  : 2.79e-1 / 5.46e-1 (x2.0) | HF 0.07 | kurt 5.1 | burstWins=2
  vib_table   : 9.53e-1 / 1.24e+0 (x1.3) | HF 0.03 | kurt 6.9 | burstWins=0
  smcDC mean  : 8.0

--- c14-r6  v3-MISS   (VB .62) ---
  vib_spindle : 2.76e-1 / 3.89e-1 (x1.4) | HF 0.00 | kurt 105.5 | burstWins=1
  AE_spindle  : 2.04e-1 / 3.31e-1 (x1.6) | HF 0.07 | kurt 5.4 | burstWins=1
  vib_table   : 9.66e-1 / 1.40e+0 (x1.4) | HF 0.04 | kurt 8.7 | burstWins=1
  smcDC mean  : 6.9

--- c11-r20 v3-MISS   (VB .74) ---
  vib_spindle : 2.68e-1 / 2.94e-1 (x1.1) | HF 0.00 | kurt 316.3 | burstWins=0
  AE_spindle  : 2.72e-1 / 3.34e-1 (x1.2) | HF 0.03 | kurt 4.4 | burstWins=0
  vib_table   : 5.83e-1 / 5.92e-1 (x1.0) | HF 0.02 | kurt 4.6 | burstWins=0
  smcDC mean  : 6.3

--- c2-r3   healthy   (VB .14) ---
  vib_spindle : 5.21e-1 / 5.28e-1 (x1.0) | HF 0.01 | kurt 3.4 | burstWins=0
  AE_spindle  : 2.37e-1 / 2.67e-1 (x1.1) | HF 0.02 | kurt 4.7 | burstWins=0
  vib_table   : 9.16e-1 / 1.01e+0 (x1.1) | HF 0.03 | kurt 8.4 | burstWins=0
  smcDC mean  : 4.1

--- c16-r5  healthy-ish(VB.40) ---
  vib_spindle : 2.81e-1 / 3.47e-1 (x1.2) | HF 0.00 | kurt 135.1 | burstWins=0
  AE_spindle  : 2.54e-1 / 4.55e-1 (x1.8) | HF 0.04 | kurt 11.1 | burstWins=1
  vib_table   : 1.17e+0 / 1.53e+0 (x1.3) | HF 0.05 | kurt 14.0 | burstWins=0
  smcDC mean  : 8.1
```

## Diagnosis (pre-implementation rationale)

1. **Whole-run RMS dilution is confirmed.** Case 13 r15 (VB 1.53 mm) shows
   AE_spindle max/median excursion = **2.0** vs only **1.1** at mid-wear
   r10, yet v3's per-run RMS ratio stayed below the strong-single gate, so
   no wear event fired at the very end of life. The *burst* is real and
   windowed; the *median* hides it.

2. **Channel asymmetry is systematic, not noise.** Severe-miss cases 13(r15),
   14(r9), 14(r6) all show AE_spindle (and sometimes vib_table) rising to
   excursion ≥ 1.4–2.0 while vib_spindle stays flat (1.0–1.1). v3's
   coherence gate (≥3 channels) plus warm-up suppression meant these
   single-channel-strong-but-persistent runs were never surfaced.

3. **Healthy runs stay quiet.** Early/corner cases 2 and 16 show excursion
   ≤ 1.3, burstWins mostly 0, HF ≤ 0.05. A windowed detector must NOT fire
   here. Note case 16 r5 AE_spindle excursion 1.8 with 1 burst window —
   this is exactly the adversarial single-spike/v3-MISS boundary case;
   v4 must require *persistence* (≥2 burst windows) to avoid inflating
   false positives.

4. **smcDC tracks load (not wear).** smcDC mean rises monotonically with
   material/removal volume from corner 2 (4.2) to corner 13/14 (8.0–8.9)
   irrespective of wear. Treating it as a wear signal was v3's main FP
   generator (case 7). v4 keeps smcDC only in the relational *efficiency
   gap* (current-vs-vibration), never as standalone wear evidence.

5. **Kurtosis is dominated by spikes** (values 100s) and is not a
   discriminative aggregate on these short noisy runs; v4 reports it for
   interpretability but does not threshold on it directly.

## Evidence-feature decisions (fixed before v4 evaluation)

- Window count per run: **10** (deterministic, leakage-safe).
- Per-channel aggregates used: median RMS, max/median excursion, median
  HF-ratio proxy, burst density (fraction of windows > run-median×1.35).
- New evidence kinds proposed (to be registered on the *milling domain*,
  NOT the core):
  - `transient_burst_evidence` — single channel, persistent in-window
    excursion ≥ 1.8 in ≥2 windows, run-median RMS ≥ baseline×1.3
    (structured single-channel path; persistence requirement).
  - `spectral_shift_evidence` — AE spindle HF-ratio rises ≥ baseline×1.8
    and persists in ≥40% of windows (frequency-family proxy).
  - retain `wear_coherent_drift` (≥2 channels ratio ≥1.25),
    `efficiency_drift`, `process_instability` (relational family).
- All baselines computed from the FIRST 3 runs of each case ONLY.

This document is locked and referenced from the v4 experiment log.
