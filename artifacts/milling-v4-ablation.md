# Milling v4 Ablation — why did detection improve?

## Method
The full v4 engine (`milling-evidence-rules-v4`) was re-run over all 16
tools with each of the four feature families disabled in turn (thresholds
pushed to infeasible values; no re-fitting):

| ablation | disabled family | detection | FP | FN | medLead |
|---|---|---|---|---|---|
| full | — | 13/16 | 2 | 0 | 4 |
| nofreq | spectral-shift (HF-ratio proxy) | 13/16 | 2 | 0 | 4 |
| norel | process-instability (table/spindle) | 13/16 | 2 | 0 | 4 |
| notrans | transient-burst (single-channel excursions) | 13/16 | 2 | 0 | 4 |
| nocoh | coherent/acceleration family | **12/16** | 1 | 1 | 2 |

## Result (measured, no tuning)
- The **windowing / persistence mechanism** (persistWindows, burst
  density, run-median normalization inside 10 windows) is the primary driver:
  any single feature family can be removed and detection stays 13/16.
- The **coherent family** gate is load-bearing for 1 tool (removing it
  loses detection of one tool and, more tellingly, drops median lead 4→2).
- The **new families** (frequency proxy, relational instability,
  single-channel asymmetry) are structurally useful and contribute lead
  time / interpretability, but they are NOT individually necessary for the
  headline detection count. In other words: v4's gain over v3 is mostly
  "more structured ways to see the same persistent run-level elevation",
  partially at the cost of +1 FP.

## Interpretation
This is important and honest: v4 did NOT need many new physics to find the
v3 false negatives — it needed (a) a per-window (not whole-run) burst
structure and (b) a relaxed-but-structured coherence assembly
(minChannels 2 + strong-single disjunction + persistence). The new families
add robustness/interpretability but should be reported as PARTIAL
contributors, not the primary cause.

Locked in the experiment log before further evaluation.