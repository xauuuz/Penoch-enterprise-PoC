# Wear-evidence quality study (VB-blind features)

Adapter-available features only. VB is post-hoc label, never used for gating decisions.
Config gates (unchanged): ratioThreshold=1.25, minChannels=2, strongSingleRatio=2.2, accelerationRatio=1.8, windowRatioThreshold=1.3, burstExcursionRatio=1.8, hfShiftRatio=1.8

## Per-event dump

| tool | role | run | kind | channel | medianRatio | worstRatio | kChannels | persistWin | hfRatio | maxExcursion | conf | effWear | VB(posthoc) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 4 | FP | 6 | wear_coherent_drift | AE_table | 1.437 | 1.570 | 2 | - | - | - | MEDIUM | 6.0 | 0.40 |
| 4 | FP | 7 | wear_coherent_drift | AE_table | 1.423 | 1.571 | 2 | - | - | - | MEDIUM | 6.0 | 0.49 |
| 7 | FP | 5 | wear_coherent_drift | vib_table | 1.271 | 1.642 | 2 | - | - | - | MEDIUM | 6.0 | 0.24 |
| 7 | FP | 6 | wear_coherent_drift | vib_table | 1.308 | 1.685 | 3 | - | - | - | MEDIUM | 6.0 | 0.34 |
| 7 | FP | 7 | spectral_shift_evidence | AE_spindle | 1.401 | 1.401 | 3 | 8 | 2.129 | - | MEDIUM | 7.2 | 0.46 |
| 7 | FP | 7 | wear_coherent_drift | vib_table | 1.401 | 2.020 | 3 | - | - | - | MEDIUM | 6.0 | 0.46 |
| 7 | FP | 8 | wear_coherent_drift | vib_table | 1.322 | 1.629 | 3 | - | - | - | MEDIUM | 6.0 | n/a |
| 8 | TP-single-run-FN-under-K2 | 6 | spectral_shift_evidence | AE_spindle | 1.302 | 1.302 | 2 | 10 | 2.713 | - | MEDIUM | 7.2 | 0.62 |
| 8 | TP-single-run-FN-under-K2 | 6 | wear_coherent_drift | vib_table | 1.302 | 1.669 | 2 | - | - | - | MEDIUM | 6.0 | 0.62 |
| 13 | TP | 6 | spectral_shift_evidence | AE_spindle | 1.208 | 1.208 | 1 | 6 | 1.892 | - | MEDIUM | 7.2 | 0.32 |
| 13 | TP | 8 | wear_coherent_drift | vib_table | 1.327 | 1.680 | 3 | - | - | - | MEDIUM | 6.0 | 0.49 |
| 13 | TP | 9 | spectral_shift_evidence | AE_spindle | 1.397 | 1.397 | 3 | 8 | 2.801 | - | MEDIUM | 7.2 | 0.56 |
| 13 | TP | 9 | wear_coherent_drift | vib_table | 1.397 | 1.584 | 3 | - | - | - | MEDIUM | 6.0 | 0.56 |
| 13 | TP | 10 | spectral_shift_evidence | AE_spindle | 1.585 | 1.585 | 3 | 8 | 2.830 | - | MEDIUM | 7.2 | 0.68 |
| 13 | TP | 10 | wear_coherent_drift | vib_table | 1.585 | 2.179 | 3 | - | - | - | MEDIUM | 6.0 | 0.68 |
| 13 | TP | 11 | wear_coherent_drift | vib_table | 1.487 | 1.928 | 3 | - | - | - | MEDIUM | 6.0 | 0.83 |
| 13 | TP | 12 | transient_burst_evidence | AE_spindle | 1.467 | 1.467 | 3 | 10 | - | 1.931 | HIGH | 12.0 | 0.92 |
| 13 | TP | 12 | wear_coherent_drift | vib_table | 1.523 | 1.723 | 3 | - | - | - | MEDIUM | 6.0 | 0.92 |
| 13 | TP | 13 | spectral_shift_evidence | AE_spindle | 1.567 | 1.567 | 3 | 9 | 2.851 | - | MEDIUM | 7.2 | 1.07 |
| 13 | TP | 13 | wear_coherent_drift | AE_spindle | 1.567 | 1.620 | 3 | - | - | - | MEDIUM | 6.0 | 1.07 |
| 13 | TP | 14 | spectral_shift_evidence | AE_table | 1.670 | 1.670 | 3 | 8 | 1.878 | - | MEDIUM | 7.2 | 1.30 |
| 13 | TP | 14 | wear_coherent_drift | vib_table | 1.670 | 1.768 | 3 | - | - | - | MEDIUM | 6.0 | 1.30 |
| 13 | TP | 15 | transient_burst_evidence | AE_spindle | 1.460 | 1.460 | 2 | 10 | - | 1.969 | HIGH | 12.0 | 1.53 |
| 13 | TP | 15 | spectral_shift_evidence | vib_table | 1.460 | 1.460 | 2 | 10 | 3.305 | - | MEDIUM | 7.2 | 1.53 |
| 13 | TP | 15 | wear_coherent_drift | AE_table | 1.460 | 1.622 | 2 | - | - | - | MEDIUM | 6.0 | 1.53 |
| 14 | TP | 6 | spectral_shift_evidence | AE_spindle | 1.217 | 1.217 | 1 | 9 | 2.278 | - | MEDIUM | 7.2 | 0.35 |
| 14 | TP | 8 | transient_burst_evidence | AE_spindle | 1.735 | 1.735 | 3 | 10 | - | 2.185 | HIGH | 12.0 | 0.60 |
| 14 | TP | 8 | spectral_shift_evidence | AE_spindle | 1.405 | 1.405 | 3 | 8 | 2.218 | - | MEDIUM | 7.2 | 0.60 |
| 14 | TP | 8 | wear_coherent_drift | AE_spindle | 1.405 | 1.735 | 3 | - | - | - | MEDIUM | 6.0 | 0.60 |
| 14 | TP | 9 | transient_burst_evidence | AE_spindle | 1.817 | 1.817 | 2 | 10 | - | 1.957 | HIGH | 12.0 | 0.81 |
| 14 | TP | 9 | spectral_shift_evidence | AE_spindle | 1.387 | 1.387 | 2 | 7 | 2.344 | - | MEDIUM | 7.2 | 0.81 |
| 14 | TP | 9 | wear_coherent_drift | AE_spindle | 1.387 | 1.817 | 2 | - | - | - | MEDIUM | 6.0 | 0.81 |
| 14 | TP | 10 | spectral_shift_evidence | AE_spindle | 1.411 | 1.411 | 3 | 6 | 1.879 | - | MEDIUM | 7.2 | 1.14 |
| 14 | TP | 10 | wear_coherent_drift | AE_spindle | 1.411 | 1.660 | 3 | - | - | - | MEDIUM | 6.0 | 1.14 |

## Aggregate (all wear emissions)

FP tools 4+7 (n=7): medianRatio med=1.401 min=1.271 max=1.437; worstRatio med=1.629 min=1.401 max=2.020; kChannels med=3 min=2 max=3; kinds={wear_coherent_drift:6, spectral_shift_evidence:1}
TP tools 8+13+14 (n=27): medianRatio med=1.460 min=1.208 max=1.817; worstRatio med=1.620 min=1.208 max=2.179; kChannels med=3 min=1 max=3; kinds={spectral_shift_evidence:11, wear_coherent_drift:12, transient_burst_evidence:4}

## First two wear emissions per tool (K=2 release drivers)

### Tool 4 (maxVB=0.49)
- run 6 wear_coherent_drift ch=AE_table medR=1.437 worstR=1.570 k=2 persist=- hf=- exc=- conf=MEDIUM eff=6.0
- run 7 wear_coherent_drift ch=AE_table medR=1.423 worstR=1.571 k=2 persist=- hf=- exc=- conf=MEDIUM eff=6.0

### Tool 7 (maxVB=0.46)
- run 5 wear_coherent_drift ch=vib_table medR=1.271 worstR=1.642 k=2 persist=- hf=- exc=- conf=MEDIUM eff=6.0
- run 6 wear_coherent_drift ch=vib_table medR=1.308 worstR=1.685 k=3 persist=- hf=- exc=- conf=MEDIUM eff=6.0

### Tool 8 (maxVB=0.62)
- run 6 spectral_shift_evidence ch=AE_spindle medR=1.302 worstR=1.302 k=2 persist=10 hf=2.713 exc=- conf=MEDIUM eff=7.2
- run 6 wear_coherent_drift ch=vib_table medR=1.302 worstR=1.669 k=2 persist=- hf=- exc=- conf=MEDIUM eff=6.0

### Tool 13 (maxVB=1.53)
- run 6 spectral_shift_evidence ch=AE_spindle medR=1.208 worstR=1.208 k=1 persist=6 hf=1.892 exc=- conf=MEDIUM eff=7.2
- run 8 wear_coherent_drift ch=vib_table medR=1.327 worstR=1.680 k=3 persist=- hf=- exc=- conf=MEDIUM eff=6.0

### Tool 14 (maxVB=1.14)
- run 6 spectral_shift_evidence ch=AE_spindle medR=1.217 worstR=1.217 k=1 persist=9 hf=2.278 exc=- conf=MEDIUM eff=7.2
- run 8 transient_burst_evidence ch=AE_spindle medR=1.735 worstR=1.735 k=3 persist=10 hf=- exc=2.185 conf=HIGH eff=12.0

## Separation analysis — FIRST wear emission per tool (VB-blind)

| tool | role | kind | medianRatio | worstRatio | kChannels |
|---|---|---|---|---|---|
| 4 | FP | wear_coherent_drift | 1.437 | 1.570 | 2 |
| 7 | FP | wear_coherent_drift | 1.271 | 1.642 | 2 |
| 8 | TP-single-run-FN-under-K2 | spectral_shift_evidence | 1.302 | 1.302 | 2 |
| 13 | TP | spectral_shift_evidence | 1.208 | 1.208 | 1 |
| 14 | TP | spectral_shift_evidence | 1.217 | 1.217 | 1 |

### Candidate separators (pre-existing features only)

- medianRatio: FP range [1.271, 1.437]  TP range [1.208, 1.302]
-   NO clean separation — ranges overlap.
-   all-events: FP [1.271, 1.437] TP [1.208, 1.817] OVERLAP
- worstRatio: FP range [1.570, 1.642]  TP range [1.208, 1.302]
-   NO clean separation — ranges overlap.
-   all-events: FP [1.401, 2.020] TP [1.208, 2.179] OVERLAP
- kChannels: FP range [2.000, 2.000]  TP range [1.000, 2.000]
-   NO clean separation — ranges overlap.
-   all-events: FP [2.000, 3.000] TP [1.000, 3.000] OVERLAP
- effectiveWear: FP range [6.000, 6.000]  TP range [7.200, 7.200]
-   CLEAN SEPARATION: gap (6.000, 7.200) — any threshold in between separates FP first-events from TP first-events.
-   all-events: FP [6.000, 7.200] TP [6.000, 12.000] OVERLAP

FP kinds only: wear_coherent_drift, spectral_shift_evidence
TP kinds: spectral_shift_evidence, wear_coherent_drift, transient_burst_evidence
Kinds exclusive to FP: none
Kinds exclusive to TP: transient_burst_evidence

### Coherent-family only
FP coherent firsts: t4@r6 medR=1.437 k=2 worst=1.570; t7@r5 medR=1.271 k=2 worst=1.642
TP coherent firsts: none
FP all coherent medR: 1.437, 1.423, 1.271, 1.308, 1.401, 1.322
TP all coherent medR: 1.302, 1.327, 1.397, 1.585, 1.487, 1.523, 1.567, 1.670, 1.460, 1.405, 1.387, 1.411

## Separation verdict (computed)

CLEAN VB-blind separator found: **effectiveWear** with gap (6.0000, 7.2000).
Midpoint threshold (not fitted to VB — geometric mid of observed gap): 6.6000
Direction: reject wear events with effectiveWear < threshold.
RECOMMENDATION: implement quality gate on effectiveWear.