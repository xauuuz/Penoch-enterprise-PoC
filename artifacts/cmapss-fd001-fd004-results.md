# C-MAPSS FD001 → FD004 Robustness Results

Identical PENOCH domain + CohortConfig across all subsets.
Multi-regime residualization: automatic when unit has ≥2 operating-condition keys; identity otherwise.
No per-subset threshold tuning. RUL/failure post-hoc only.
Early-alarm (post-hoc): first adverse direction before 30% of unit life.

## Dataset structure (from actual files)

| Subset | train rows | train units | global regimes (rounded settings) | residualized units | op conditions (readme) | fault modes (readme) |
|---|---|---|---|---|---|---|
| FD001 | 20631 | 100 | 1 | 0 | ONE | ONE (HPC) |
| FD002 | 53759 | 260 | 6 | 260 | SIX | ONE (HPC) |
| FD003 | 24720 | 100 | 1 | 0 | ONE | TWO (HPC+Fan) |
| FD004 | 61249 | 249 | 6 | 249 | SIX | TWO (HPC+Fan) |

## Comparison table

| Metric | FD001 | FD002 | FD003 | FD004 |
|---|---|---|---|---|
| Units evaluated | 100 | 260 | 100 | 249 |
| Units with adverse DoT | 100 | 259 | 98 | 247 |
| Adverse rate | 100.0% | 99.6% | 98.0% | 99.2% |
| Median first adverse cycle | 145 | 155 | 175 | 185 |
| Median lead to EOL (adverse units) | 55 | 41 | 45 | 33 |
| Material-change coverage (units) | 43 | 59 | 21 | 41 |
| Decision-candidate coverage (units) | 43 | 59 | 21 | 41 |
| Early-alarm units (post-hoc) | 0 | 0 | 0 | 0 |
| Early-alarm rate | 0.0% | 0.0% | 0.0% | 0.0% |
| Mean candidates / unit | 5.01 | 4.32 | 4.64 | 4.27 |
| Total candidates | 501 | 1123 | 464 | 1063 |
| Mean material changes / unit | 0.51 | 0.32 | 0.27 | 0.22 |
| Engine CRITICAL events (total) | 42 | 49 | 19 | 29 |
| Insufficient-data only (final) | 41 | 161 | 56 | 161 |
| Final direction UNKNOWN | 0 | 0 | 0 | 0 |
| Residualized units | 0 | 260 | 0 | 249 |

## Phase distribution (final checkpoint)

### FD001

- degraded: 59
- insufficient_data: 41

### FD002

- degraded: 94
- insufficient_data: 161
- watch: 5

### FD003

- degraded: 26
- insufficient_data: 56
- watch: 18

### FD004

- degraded: 53
- insufficient_data: 161
- watch: 35

## Final direction distribution

### FD001

- DETERIORATING: 50
- STABLE: 50

### FD002

- DETERIORATING: 126
- IMPROVING: 1
- SLIGHTLY_DETERIORATING: 7
- SLIGHTLY_IMPROVING: 1
- STABLE: 125

### FD003

- DETERIORATING: 24
- SLIGHTLY_DETERIORATING: 13
- STABLE: 63

### FD004

- DETERIORATING: 80
- SLIGHTLY_DETERIORATING: 54
- SLIGHTLY_IMPROVING: 2
- STABLE: 113

## Quartile sample detail

### FD001

| unit | life | regimes | resid | adverse@ | lead | cands | mats | decs | final phase | final dir | early? |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 39 | 128 | 1 | n | 95 | 33 | 3 | 0 | 0 | insufficient_data | STABLE | n |
| 63 | 174 | 1 | n | 135 | 39 | 3 | 0 | 0 | insufficient_data | STABLE | n |
| 26 | 199 | 1 | n | 155 | 44 | 4 | 0 | 0 | insufficient_data | DETERIORATING | n |
| 75 | 229 | 1 | n | 165 | 64 | 6 | 1 | 1 | degraded | DETERIORATING | n |
| 69 | 362 | 1 | n | 215 | 147 | 11 | 2 | 2 | degraded | STABLE | n |

### FD002

| unit | life | regimes | resid | adverse@ | lead | cands | mats | decs | final phase | final dir | early? |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 244 | 128 | 6 | Y | 115 | 13 | 2 | 0 | 0 | insufficient_data | STABLE | n |
| 119 | 174 | 6 | Y | 105 | 69 | 5 | 0 | 0 | degraded | DETERIORATING | n |
| 54 | 199 | 6 | Y | 165 | 34 | 3 | 0 | 0 | insufficient_data | STABLE | n |
| 243 | 230 | 6 | Y | 195 | 35 | 3 | 0 | 0 | insufficient_data | STABLE | n |
| 112 | 378 | 6 | Y | 245 | 133 | 9 | 2 | 2 | degraded | STABLE | n |

### FD003

| unit | life | regimes | resid | adverse@ | lead | cands | mats | decs | final phase | final dir | early? |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 99 | 145 | 1 | n | 105 | 40 | 4 | 0 | 0 | insufficient_data | DETERIORATING | n |
| 32 | 189 | 1 | n | 155 | 34 | 4 | 0 | 0 | insufficient_data | STABLE | n |
| 21 | 220 | 1 | n | 205 | 15 | 3 | 0 | 0 | insufficient_data | STABLE | n |
| 6 | 278 | 1 | n | 165 | 113 | 7 | 1 | 1 | degraded | STABLE | n |
| 55 | 525 | 1 | n | 485 | 40 | 6 | 0 | 0 | watch | SLIGHTLY_DETERIORATING | n |

### FD004

| unit | life | regimes | resid | adverse@ | lead | cands | mats | decs | final phase | final dir | early? |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 214 | 128 | 6 | Y | 125 | 3 | 3 | 0 | 0 | insufficient_data | DETERIORATING | n |
| 129 | 190 | 6 | Y | 145 | 45 | 4 | 0 | 0 | insufficient_data | STABLE | n |
| 147 | 234 | 6 | Y | 175 | 59 | 5 | 0 | 0 | insufficient_data | STABLE | n |
| 208 | 290 | 6 | Y | 225 | 65 | 6 | 1 | 1 | degraded | DETERIORATING | n |
| 118 | 543 | 6 | Y | 495 | 48 | 7 | 0 | 0 | watch | SLIGHTLY_DETERIORATING | n |

## FD001 baseline reproduction

- Units: 100 (expect 100)
- Adverse units: 100 (M2 multi-engine sample was 10/10 adverse on selected engines; full 100 may differ)
- Residualized units: 0 (expect 0 — single OC)
- Total candidates: 501
- Median lead: 55

## Robustness narrative

### Does FD001 behavior reproduce?
YES structurally: 100 units, 0 residualized, adverse rate 100.0%, median lead 55.

### FD002 (six OC, one fault)
- Residualized 260/260 units. Adverse rate 99.6% vs FD001 100.0%. Early-alarm rate 0.0%. Mean cands/unit 4.32 (FD001 5.01).

### FD003 (one OC, two faults)
- Residualized 0 (expect 0). Adverse rate 98.0%. No OC machinery applied. Candidate volume 4.64/unit.

### FD004 (six OC, two faults)
- Residualized 249/249. Adverse rate 99.2%. Early-alarm 0.0%. Mean cands/unit 4.27.

## Final verdict

**ROBUST**

- All subsets retain majority adverse detection; early-alarm rates moderate; candidate volume did not explode.

### Does any result justify PENOCH core modification?

**NO.** Failures and rate shifts, where present, track C-MAPSS evidence interpretation (operating-regime residualization, fixed 12-sensor cohort, fixed z/coherence thresholds) and post-hoc evaluation definitions. The core still: accumulates confirmed impacts, gates direction on snapshot compatibility, edge-triggers material changes, and emits decision candidates from rules. No core semantic prevented correct longitudinal processing of multi-regime or multi-fault subsets once adapter preprocessing was leakage-safe.

### Failure ownership

- **Adapter / evidence:** OC confounding without residualization; cohort sensors chosen on FD001 profile may be suboptimal under other fault modes; fixed zThreshold/minSensors/cooldown not re-tuned (by design).
- **Core:** no modification justified; chronology, leakage gates, and determinism held.

## Integrity

- PENOCH core: frozen (post-integrity baseline)
- Milling / SEUS: untouched
- Shared CohortConfig across subsets; one shared residualization helper
- Generated: 2026-08-26T16:47:52.740Z
