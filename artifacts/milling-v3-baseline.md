# Milling v3 Baseline (CONTROL — frozen before v4 work began)

This file was written BEFORE any v4 implementation existed. The FP/FN
definitions below are fixed now and MUST NOT be redefined after v4 results
are known.

## A-priori ground-truth criterion (fixed)

A tool is a **true-wear case** iff its maximum measured VB ≥ **0.50 mm**
(a conventional flank-wear serviceability limit for this class of inserts).
Tool-level outcomes:

| outcome | definition |
|---|---|
| TRUE POSITIVE | true-wear tool with adverse Direction of Travel at any run ≤ last run |
| LATE POSITIVE | true-wear tool first flagged at its final run (lead ≤ 0) |
| FALSE NEGATIVE | true-wear tool never flagged |
| FALSE POSITIVE | non-true-wear tool (< 0.50 mm) flagged |

True-wear set under this rule (13 tools):
1, 2, 3, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16
Non-true-wear set (3 tools): 4 (0.49), 7 (0.46), 6 (0.00)

## V3 control metrics (measured, Milestone 3 rule v2→v3 final state)

- Tools evaluated: **16** (167 runs)
- Adverse Direction of Travel fired: **5/16** → tools {1, 7, 10, 11, 13}
- Classification (left INSUFFICIENT_DATA): tools {1, 7, 10, 13}
- **TRUE POSITIVES: 4** → tools {10, 11, 13} + late-positive {1}
- **LATE POSITIVE: 1** → tool 1 (flagged at its final run, lead −1)
- **FALSE POSITIVE: 1** → tool 7 (maxVB 0.46 < 0.50)
- **FALSE NEGATIVES: 9** → tools {2, 3, 5, 8, 9, 12, 14, 15, 16}
  (severe misses include **14 @ 1.14 mm**, **9 @ 0.81 mm**, **15 @ 0.70 mm**)
- Detection coverage: 5/16 = 31%; coverage of true-wear tools: 4/13 ≈ 31%
- First adverse movement per detected tool:
  {1: r16, 7: r5, 10: r10, 11: r23(final), 13: r6}
- Material changes: **1 tool covered** (case 13, advisory WARNING @ r11);
  total change events 1
- Decision candidates: **1 tool covered** (case 13 @ r14); total 1 candidate
- CRITICAL-band events: **0** (correctly never forced)
- Process-condition confounding: NONE observed (adversarial #x7 green:
  healthy early windows silent across all 8 condition corners)
- Relational evidence events: fired (efficiency_drift late-life case 13;
  process_instability episodes case 13 r10–r11 region); fleet instability
  direction-flap count: 18
- INSUFFICIENT_DATA-dominated lives: 12/16 tools never classified
- Deterministic replay: PASS (byte-identical demo double-run)

## Interpretation frozen at control time

v3's whole-run RMS aggregation + moderate-coherence gate yields very high
specificity on short/noisy lives but ~69% false-negative rate on true-wear
tools, with suspected dilution of transient/channel-asymmetric signatures.
The v4 hypothesis (sub-run windowing + asymmetric-but-structured evidence +
frequency-family proxies) targets exactly these misses; success requires
improving FN without breaking the FP=1 / condition-safety result above.
