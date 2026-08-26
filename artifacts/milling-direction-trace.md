# Milling v4 — Adverse-Direction Accumulation Trace

Diagnostic only. Core frozen. v4 baseline and dependence-v1 pipelines unchanged.
VB is post-hoc ground truth and never enters state computation.

## Scope

| tool | role | maxVB (mm) | runs |
|---|---|---|---|
| 4 | FP | 0.49 | 7 |
| 7 | FP | 0.46 | 8 |
| 13 | TP | 1.53 | 15 |
| 14 | TP | 1.14 | 9 |
| 6 | TN/control | 0.00 | 1 |

Direction targets (unchanged domain):
- `dr_wear_index` on `signal_tool_wear_evidence`, orientation INVERSE, slight=4 / significant=12
- `dr_integrity` on `metric_tool_integrity`, orientation POSITIVE, slight=4 / significant=12
- Aggregation: WORST_CASE_WINS_V1
- Dependence policy under test for retained contribution: `wear-strongest-per-run-v1`

Baseline runs (no evidence): runs 1..3 (cfg.baselineRuns).

## Tool 4 (FP) — maxVB=0.49 mm — lastRun=7

First adverse direction: **v4 @ run 6** · **dep-v1 @ run 6**

### Per-run trace (dependence-v1 primary; v4 wear index compared)

| run | VB | kinds NEW this run | retained wear kinds (dep) | retained Δwear | suppressed | wear_v4 | wear_dep | stability_dep | integrity_dep | Δwear (raw) | wear class | Δinteg (raw) | integ class | DIRECTION | material changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 0.31 | — | — | 0.0 | — | 0.00 | 0.00 | 100.00 | 100.00 | - | — | - | — | UNKNOWN | — |
| 5 | 0.35 | — | — | 0.0 | — | 0.00 | 0.00 | 100.00 | 100.00 | 0.00 | STABLE | 0.00 | STABLE | STABLE | — |
| 6 | 0.40 | wear_coherent_drift | wear_coherent_drift | 6.0 | — | 6.00 | 6.00 | 100.00 | 95.80 | 6.00 | SLIGHTLY_DETERIORATING | -4.20 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** ← FIRST ADVERSE | — |
| 7 | 0.49 | wear_coherent_drift | wear_coherent_drift | 6.0 | — | 12.00 | 12.00 | 100.00 | 91.60 | 6.00 | SLIGHTLY_DETERIORATING | -4.20 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** | — |

### Accumulation path to first adverse (run 6)

Wear-contributing runs before/at first adverse: **1**

- run 6: +6.0 wear from [wear_coherent_drift] (VB=0.40; wear_idx→6.00; dir=SLIGHTLY_DETERIORATING)

At the crossing run:
- previous wear index: 0.00 → current: 6.00 (raw Δwear=6.00)
- previous integrity: 100.00 → current: 95.80 (raw Δinteg=-4.20)
- wear target class: SLIGHTLY_DETERIORATING (thresholds slight=4 / significant=12 on |adjustedΔ|)
- integrity target class: SLIGHTLY_DETERIORATING
- final direction (WORST_CASE_WINS_V1): **SLIGHTLY_DETERIORATING**
- VB at crossing (post-hoc): 0.40 mm

---

## Tool 7 (FP) — maxVB=0.46 mm — lastRun=8

First adverse direction: **v4 @ run 5** · **dep-v1 @ run 5**

### Per-run trace (dependence-v1 primary; v4 wear index compared)

| run | VB | kinds NEW this run | retained wear kinds (dep) | retained Δwear | suppressed | wear_v4 | wear_dep | stability_dep | integrity_dep | Δwear (raw) | wear class | Δinteg (raw) | integ class | DIRECTION | material changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 0.22 | — | — | 0.0 | — | 0.00 | 0.00 | 100.00 | 100.00 | - | — | - | — | UNKNOWN | — |
| 5 | 0.24 | wear_coherent_drift | wear_coherent_drift | 6.0 | — | 6.00 | 6.00 | 100.00 | 95.80 | 6.00 | SLIGHTLY_DETERIORATING | -4.20 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** ← FIRST ADVERSE | — |
| 6 | 0.34 | wear_coherent_drift | wear_coherent_drift | 6.0 | — | 12.00 | 12.00 | 100.00 | 91.60 | 6.00 | SLIGHTLY_DETERIORATING | -4.20 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** | — |
| 7 | 0.46 | spectral_shift_evidence, wear_coherent_drift, process_instability | spectral_shift_evidence | 7.2 | wear_coherent_drift(6) | 25.20 | 19.20 | 89.20 | 83.32 | 7.20 | SLIGHTLY_DETERIORATING | -8.28 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** | — |
| 8 | n/a | wear_coherent_drift | wear_coherent_drift | 6.0 | — | 31.20 | 25.20 | 89.20 | 79.12 | 6.00 | SLIGHTLY_DETERIORATING | -4.20 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** | WARNING:SIGNAL_THRESHOLD_BREACH:Elevated wear evidence (advisory) |

### Accumulation path to first adverse (run 5)

Wear-contributing runs before/at first adverse: **1**

- run 5: +6.0 wear from [wear_coherent_drift] (VB=0.24; wear_idx→6.00; dir=SLIGHTLY_DETERIORATING)

At the crossing run:
- previous wear index: 0.00 → current: 6.00 (raw Δwear=6.00)
- previous integrity: 100.00 → current: 95.80 (raw Δinteg=-4.20)
- wear target class: SLIGHTLY_DETERIORATING (thresholds slight=4 / significant=12 on |adjustedΔ|)
- integrity target class: SLIGHTLY_DETERIORATING
- final direction (WORST_CASE_WINS_V1): **SLIGHTLY_DETERIORATING**
- VB at crossing (post-hoc): 0.24 mm

---

## Tool 13 (TP) — maxVB=1.53 mm — lastRun=15

First adverse direction: **v4 @ run 6** · **dep-v1 @ run 6**

### Per-run trace (dependence-v1 primary; v4 wear index compared)

| run | VB | kinds NEW this run | retained wear kinds (dep) | retained Δwear | suppressed | wear_v4 | wear_dep | stability_dep | integrity_dep | Δwear (raw) | wear class | Δinteg (raw) | integ class | DIRECTION | material changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 0.13 | — | — | 0.0 | — | 0.00 | 0.00 | 100.00 | 100.00 | - | — | - | — | UNKNOWN | — |
| 5 | 0.17 | — | — | 0.0 | — | 0.00 | 0.00 | 100.00 | 100.00 | 0.00 | STABLE | 0.00 | STABLE | STABLE | — |
| 6 | 0.32 | spectral_shift_evidence | spectral_shift_evidence | 7.2 | — | 7.20 | 7.20 | 100.00 | 94.96 | 7.20 | SLIGHTLY_DETERIORATING | -5.04 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** ← FIRST ADVERSE | — |
| 7 | 0.38 | — | — | 0.0 | — | 7.20 | 7.20 | 100.00 | 94.96 | 0.00 | STABLE | 0.00 | STABLE | STABLE | — |
| 8 | 0.49 | wear_coherent_drift | wear_coherent_drift | 6.0 | — | 13.20 | 13.20 | 100.00 | 90.76 | 6.00 | SLIGHTLY_DETERIORATING | -4.20 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** | — |
| 9 | 0.56 | spectral_shift_evidence, wear_coherent_drift | spectral_shift_evidence | 7.2 | wear_coherent_drift(6) | 26.40 | 20.40 | 100.00 | 85.72 | 7.20 | SLIGHTLY_DETERIORATING | -5.04 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** | — |
| 10 | 0.68 | spectral_shift_evidence, wear_coherent_drift, process_instability | spectral_shift_evidence | 7.2 | wear_coherent_drift(6) | 39.60 | 27.60 | 89.20 | 77.44 | 7.20 | SLIGHTLY_DETERIORATING | -8.28 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** | WARNING:SIGNAL_THRESHOLD_BREACH:Elevated wear evidence (advisory) |
| 11 | 0.83 | wear_coherent_drift, process_instability | wear_coherent_drift | 6.0 | — | 45.60 | 33.60 | 78.40 | 70.00 | 6.00 | SLIGHTLY_DETERIORATING | -7.44 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** | — |
| 12 | 0.92 | transient_burst_evidence, wear_coherent_drift | transient_burst_evidence | 12.0 | wear_coherent_drift(6) | 63.60 | 45.60 | 78.40 | 61.60 | 12.00 | DETERIORATING | -8.40 | SLIGHTLY_DETERIORATING | **DETERIORATING** | — |
| 13 | 1.07 | spectral_shift_evidence, wear_coherent_drift | spectral_shift_evidence | 7.2 | wear_coherent_drift(6) | 76.80 | 52.80 | 78.40 | 56.56 | 7.20 | SLIGHTLY_DETERIORATING | -5.04 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** | — |
| 14 | 1.30 | spectral_shift_evidence, wear_coherent_drift | spectral_shift_evidence | 7.2 | wear_coherent_drift(6) | 90.00 | 60.00 | 78.40 | 51.52 | 7.20 | SLIGHTLY_DETERIORATING | -5.04 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** | — |
| 15 | 1.53 | transient_burst_evidence, spectral_shift_evidence, wear_coherent_drift | transient_burst_evidence | 12.0 | spectral_shift_evidence(7.2), wear_coherent_drift(6) | 100.00 | 72.00 | 78.40 | 43.12 | 12.00 | DETERIORATING | -8.40 | SLIGHTLY_DETERIORATING | **DETERIORATING** | CRITICAL:SIGNAL_THRESHOLD_BREACH:Wear evidence index above critical threshold |

### Accumulation path to first adverse (run 6)

Wear-contributing runs before/at first adverse: **1**

- run 6: +7.2 wear from [spectral_shift_evidence] (VB=0.32; wear_idx→7.20; dir=SLIGHTLY_DETERIORATING)

At the crossing run:
- previous wear index: 0.00 → current: 7.20 (raw Δwear=7.20)
- previous integrity: 100.00 → current: 94.96 (raw Δinteg=-5.04)
- wear target class: SLIGHTLY_DETERIORATING (thresholds slight=4 / significant=12 on |adjustedΔ|)
- integrity target class: SLIGHTLY_DETERIORATING
- final direction (WORST_CASE_WINS_V1): **SLIGHTLY_DETERIORATING**
- VB at crossing (post-hoc): 0.32 mm

---

## Tool 14 (TP) — maxVB=1.14 mm — lastRun=9

First adverse direction: **v4 @ run 6** · **dep-v1 @ run 6**

### Per-run trace (dependence-v1 primary; v4 wear index compared)

| run | VB | kinds NEW this run | retained wear kinds (dep) | retained Δwear | suppressed | wear_v4 | wear_dep | stability_dep | integrity_dep | Δwear (raw) | wear class | Δinteg (raw) | integ class | DIRECTION | material changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 4 | 0.24 | — | — | 0.0 | — | 0.00 | 0.00 | 100.00 | 100.00 | - | — | - | — | UNKNOWN | — |
| 5 | n/a | — | — | 0.0 | — | 0.00 | 0.00 | 100.00 | 100.00 | 0.00 | STABLE | 0.00 | STABLE | STABLE | — |
| 6 | 0.35 | spectral_shift_evidence | spectral_shift_evidence | 7.2 | — | 7.20 | 7.20 | 100.00 | 94.96 | 7.20 | SLIGHTLY_DETERIORATING | -5.04 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** ← FIRST ADVERSE | — |
| 7 | n/a | — | — | 0.0 | — | 7.20 | 7.20 | 100.00 | 94.96 | 0.00 | STABLE | 0.00 | STABLE | STABLE | — |
| 8 | 0.60 | transient_burst_evidence, spectral_shift_evidence, wear_coherent_drift | transient_burst_evidence | 12.0 | spectral_shift_evidence(7.2), wear_coherent_drift(6) | 32.40 | 19.20 | 100.00 | 86.56 | 12.00 | DETERIORATING | -8.40 | SLIGHTLY_DETERIORATING | **DETERIORATING** | — |
| 9 | 0.81 | transient_burst_evidence, spectral_shift_evidence, wear_coherent_drift | transient_burst_evidence | 12.0 | spectral_shift_evidence(7.2), wear_coherent_drift(6) | 57.60 | 31.20 | 100.00 | 78.16 | 12.00 | DETERIORATING | -8.40 | SLIGHTLY_DETERIORATING | **DETERIORATING** | WARNING:SIGNAL_THRESHOLD_BREACH:Elevated wear evidence (advisory) |
| 10 | 1.14 | spectral_shift_evidence, wear_coherent_drift | spectral_shift_evidence | 7.2 | wear_coherent_drift(6) | 70.80 | 38.40 | 100.00 | 73.12 | 7.20 | SLIGHTLY_DETERIORATING | -5.04 | SLIGHTLY_DETERIORATING | **SLIGHTLY_DETERIORATING** | — |

### Accumulation path to first adverse (run 6)

Wear-contributing runs before/at first adverse: **1**

- run 6: +7.2 wear from [spectral_shift_evidence] (VB=0.35; wear_idx→7.20; dir=SLIGHTLY_DETERIORATING)

At the crossing run:
- previous wear index: 0.00 → current: 7.20 (raw Δwear=7.20)
- previous integrity: 100.00 → current: 94.96 (raw Δinteg=-5.04)
- wear target class: SLIGHTLY_DETERIORATING (thresholds slight=4 / significant=12 on |adjustedΔ|)
- integrity target class: SLIGHTLY_DETERIORATING
- final direction (WORST_CASE_WINS_V1): **SLIGHTLY_DETERIORATING**
- VB at crossing (post-hoc): 0.35 mm

---

## Tool 6 (TN/control) — maxVB=0.00 mm — lastRun=1

First adverse direction: **v4 @ run never** · **dep-v1 @ run never**

### Per-run trace (dependence-v1 primary; v4 wear index compared)

| run | VB | kinds NEW this run | retained wear kinds (dep) | retained Δwear | suppressed | wear_v4 | wear_dep | stability_dep | integrity_dep | Δwear (raw) | wear class | Δinteg (raw) | integ class | DIRECTION | material changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|

### Accumulation path

No adverse direction at any run.

---

## Comparative analysis: FP vs TP sequences

### Tool 4 (FP) summary
- First adverse @ run **6** / 7 (direction=SLIGHTLY_DETERIORATING)
- Wear index at crossing: **6.00** (Δraw=6.00, class=SLIGHTLY_DETERIORATING)
- Integrity at crossing: **95.80** (Δraw=-4.20, class=SLIGHTLY_DETERIORATING)
- VB at crossing (post-hoc): **0.40 mm**; maxVB lifetime=0.49 mm
- Wear-contributing runs up to crossing: **1** → r6(+6.0:wear_coherent_drift)
- Retained kind frequency up to crossing: wear_coherent_drift×1
- Cumulative retained wear added up to crossing: **6.0**
- First evidence emission @ run 6 kinds=[wear_coherent_drift]

### Tool 7 (FP) summary
- First adverse @ run **5** / 8 (direction=SLIGHTLY_DETERIORATING)
- Wear index at crossing: **6.00** (Δraw=6.00, class=SLIGHTLY_DETERIORATING)
- Integrity at crossing: **95.80** (Δraw=-4.20, class=SLIGHTLY_DETERIORATING)
- VB at crossing (post-hoc): **0.24 mm**; maxVB lifetime=0.46 mm
- Wear-contributing runs up to crossing: **1** → r5(+6.0:wear_coherent_drift)
- Retained kind frequency up to crossing: wear_coherent_drift×1
- Cumulative retained wear added up to crossing: **6.0**
- First evidence emission @ run 5 kinds=[wear_coherent_drift]

### Tool 13 (TP) summary
- First adverse @ run **6** / 15 (direction=SLIGHTLY_DETERIORATING)
- Wear index at crossing: **7.20** (Δraw=7.20, class=SLIGHTLY_DETERIORATING)
- Integrity at crossing: **94.96** (Δraw=-5.04, class=SLIGHTLY_DETERIORATING)
- VB at crossing (post-hoc): **0.32 mm**; maxVB lifetime=1.53 mm
- Wear-contributing runs up to crossing: **1** → r6(+7.2:spectral_shift_evidence)
- Retained kind frequency up to crossing: spectral_shift_evidence×1
- Cumulative retained wear added up to crossing: **7.2**
- First evidence emission @ run 6 kinds=[spectral_shift_evidence]

### Tool 14 (TP) summary
- First adverse @ run **6** / 10 (direction=SLIGHTLY_DETERIORATING)
- Wear index at crossing: **7.20** (Δraw=7.20, class=SLIGHTLY_DETERIORATING)
- Integrity at crossing: **94.96** (Δraw=-5.04, class=SLIGHTLY_DETERIORATING)
- VB at crossing (post-hoc): **0.35 mm**; maxVB lifetime=1.14 mm
- Wear-contributing runs up to crossing: **1** → r6(+7.2:spectral_shift_evidence)
- Retained kind frequency up to crossing: spectral_shift_evidence×1
- Cumulative retained wear added up to crossing: **7.2**
- First evidence emission @ run 6 kinds=[spectral_shift_evidence]

### Tool 6 (TN/control) summary
- Never adverse.
- Peak wear index: 0.00
- Total wear-contributing runs: 0

## What distinguishes FP from TP at the crossing?

| tool | role | adverse@ | wear_idx@cross | VB@cross | maxVB | #wear-runs to cross | cum retained wear | dominant retained kinds |
|---|---|---|---|---|---|---|---|---|
| 4 | FP | 6 | 6.00 | 0.40 | 0.49 | 1 | 6.0 | wear_coherent_drift×1 |
| 7 | FP | 5 | 6.00 | 0.24 | 0.46 | 1 | 6.0 | wear_coherent_drift×1 |
| 13 | TP | 6 | 7.20 | 0.32 | 1.53 | 1 | 7.2 | spectral_shift_evidence×1 |
| 14 | TP | 6 | 7.20 | 0.35 | 1.14 | 1 | 7.2 | spectral_shift_evidence×1 |
| 6 | TN/control | never | — | — | 0.00 | 0 | 0 | — |

## Root-cause extraction

### Tool 4 (FP)

Sequence that first pushed direction adverse:
- run 6 wear_coherent_drift +6.0 (VB=0.40)
At run 6: wear 6.00 (class SLIGHTLY_DETERIORATING, rawΔ 6.00), integrity 95.80 (class SLIGHTLY_DETERIORATING, rawΔ -4.20), direction **SLIGHTLY_DETERIORATING**.
Crossing mechanism: a **single-step slight** wear move (|Δ|=6.00 ≥ 4) classified SLIGHTLY_DETERIORATING on dr_wear_index.
Timing: adverse at run 6/7 (86% of life).
Wear label at crossing: VB=0.40 mm (true-wear cut is 0.50; this tool maxVB=0.49).
No single kind repeated before crossing — adverse from first wear-contributing step(s).

### Tool 7 (FP)

Sequence that first pushed direction adverse:
- run 5 wear_coherent_drift +6.0 (VB=0.24)
At run 5: wear 6.00 (class SLIGHTLY_DETERIORATING, rawΔ 6.00), integrity 95.80 (class SLIGHTLY_DETERIORATING, rawΔ -4.20), direction **SLIGHTLY_DETERIORATING**.
Crossing mechanism: a **single-step slight** wear move (|Δ|=6.00 ≥ 4) classified SLIGHTLY_DETERIORATING on dr_wear_index.
Timing: adverse at run 5/8 (63% of life).
Wear label at crossing: VB=0.24 mm (true-wear cut is 0.50; this tool maxVB=0.46).
No single kind repeated before crossing — adverse from first wear-contributing step(s).

### Tool 13 (TP) — contrast

Sequence that first pushed direction adverse:
- run 6 spectral_shift_evidence +7.2 (VB=0.32)
At run 6: wear 7.20 (class SLIGHTLY_DETERIORATING, rawΔ 7.20), integrity 94.96 (class SLIGHTLY_DETERIORATING, rawΔ -5.04), direction **SLIGHTLY_DETERIORATING**.
Crossing mechanism: a **single-step slight** wear move (|Δ|=7.20 ≥ 4) classified SLIGHTLY_DETERIORATING on dr_wear_index.
Timing: adverse at run 6/15 (40% of life).
Wear label at crossing: VB=0.32 mm (true-wear cut is 0.50; this tool maxVB=1.53).
No single kind repeated before crossing — adverse from first wear-contributing step(s).

### Tool 14 (TP) — contrast

Sequence that first pushed direction adverse:
- run 6 spectral_shift_evidence +7.2 (VB=0.35)
At run 6: wear 7.20 (class SLIGHTLY_DETERIORATING, rawΔ 7.20), integrity 94.96 (class SLIGHTLY_DETERIORATING, rawΔ -5.04), direction **SLIGHTLY_DETERIORATING**.
Crossing mechanism: a **single-step slight** wear move (|Δ|=7.20 ≥ 4) classified SLIGHTLY_DETERIORATING on dr_wear_index.
Timing: adverse at run 6/9 (67% of life).
Wear label at crossing: VB=0.35 mm (true-wear cut is 0.50; this tool maxVB=1.14).
No single kind repeated before crossing — adverse from first wear-contributing step(s).

### Tool 6 (TN) — contrast

Never adverse. Peak wear_idx=0.00. Wear-contributing runs=0.

## End findings

### Root cause of FP direction for tool 4

Tool 4 first becomes SLIGHTLY_DETERIORATING at run 6 when retained wear evidence [r6:wear_coherent_drift+6.0] drives wear_idx to 6.00 (raw Δ=6.00, class SLIGHTLY_DETERIORATING). VB at that moment is 0.40 mm against a lifetime maxVB of 0.49 mm (post-hoc true-wear cut 0.50 — this tool is labelled non-wear). Dominant mechanism: direction threshold on dr_wear_index fires on a per-step |Δ|=6.00 (slight=4 / significant=12). Kinds involved: wear_coherent_drift. Dependence-v1 did not prevent this FP (same adverse run as baseline in the head-to-head).

### Root cause of FP direction for tool 7

Tool 7 first becomes SLIGHTLY_DETERIORATING at run 5 when retained wear evidence [r5:wear_coherent_drift+6.0] drives wear_idx to 6.00 (raw Δ=6.00, class SLIGHTLY_DETERIORATING). VB at that moment is 0.24 mm against a lifetime maxVB of 0.46 mm (post-hoc true-wear cut 0.50 — this tool is labelled non-wear / borderline). Dominant mechanism: direction threshold on dr_wear_index fires on a per-step |Δ|=6.00. Kinds involved: wear_coherent_drift. Dependence-v1 did not prevent this FP.

### Problem class

FP crossing wear steps |Δ|=[6.00, 6.00]; TP crossing wear steps |Δ|=[7.20, 7.20]. FP wear_idx at cross=[6.00, 6.00]; TP wear_idx at cross=[7.20, 7.20]. FP #wear-runs to cross=[1, 1]; TP=[1, 1].

**Primary problem class: combination: evidence rule sensitivity + direction thresholds.**

A single retained wear event (or the first small cluster) produces |Δwear| ≥ slight(4), so direction flips on the first evidence step while absolute wear_idx is still far below the advisory material-change band (25). TP tools cross the same way early — the direction rule cannot distinguish "first real wear onset" from "first false evidence blip" because both look like a step ≥ 4 on an INVERSE wear index starting at 0. Dependence-v1 only stops same-run stacking; it does not require multi-run persistence before direction may go adverse.

Not primary:
- baseline construction (per-case early-run baselines; tool 6 stays clean under same construction);
- window persistence alone (persistence already required inside a run before a kind emits);
- same-run stacking (ruled out by dependence-v1; FPs survive it).

### One smallest next implementation experiment

**Multi-run persistence gate for adverse direction eligibility (adapter-side observation emission, not core):** emit (or confirm) a wear observation only after the same wear-family evidence has appeared on ≥ K distinct runs within a trailing window (smallest defensible K=2: "this run AND at least one prior post-baseline run"). Keep dependence-v1 strongest-per-run. Do not touch direction thresholds, deltas, domain, or core. Pre-register success: FP tools 4 and 7 lose adverse direction (or delay past a VB-informed post-hoc bound), while TP tools 13 and 14 still go adverse before end of life. One implementation, one evaluation, no tuning loop.

Rationale from this trace: FPs and TPs both cross on the first qualifying wear step(s); separating them requires requiring repetition across runs, not larger same-run magnitude (already handled) and not higher direction thresholds (would also delay true onsets uniformly).

---

## Integrity

- PENOCH core: not modified
- pipelineV4.ts / featuresV4.ts / pipelineV4Dependence.ts: not modified
- domain / thresholds / deltas / gates: not modified
- VB: post-hoc display only
- Generated: 2026-08-26T16:12:33.053Z
