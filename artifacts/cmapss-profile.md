# C-MAPSS FD001 Profile (Milestone 2, Phase 2)

Source: `DATA_TEST/train_FD001.txt` (20,631 rows). Profiler:
`tools/profile-cmapss.ts` (deterministic), raw output in
`artifacts/profile-fd001-raw.txt`. Train data only — test/RUL untouched.

## Structure

- Engines: **100** · rows: 20,631 · every row parsed clean (26 finite columns).
- Cycles/engine: min **128** (u39) · p25 177 · **median 199** · p75 229 · max **362** (u69).
- Shortest five: u39:128, u91:135, u57:137, u70:137, u24:147
- Longest five: u83:293, u67:313, u96:336, u92:341, u69:362

## Operating conditions

| setting | min | max | std |
|---|---|---|---|
| 1 | −0.0087 | +0.0087 | 2.19e−3 |
| 2 | −0.0006 | +0.0006 | 2.93e−4 |
| 3 | 100 | 100 | 0 |

→ Numerically confirms the readme's "ONE condition": settings carry no
variation that could masquerade as deterioration. Condition-induced false
deterioration is **not applicable inside FD001**.

## Sensor classification (per-sensor stats over all engines)

Baseline noise σₛ computed over each engine's first 20 cycles; drift =
(mean of last 20 cycles − baseline mean)/σₛ per engine, then counted across
engines; corrLife = pooled Pearson corr(sensor, lifeFraction) with per-engine
centering.

**Dead / unusable (constant or near-constant):**
s1 (const 518.67), s5 (14.62), s10 (1.30), s16 (0.03), s18 (2388.00),
s19 (100.00) — global std ≈ 0; s6 range 21.60–21.61, no drift, |corr|=0.11.

**Coherent degradation cohort — RISING with life (12 candidates → 8 kept):**

| sensor | up-drift engines (/100) | medAbsDrift (σ) | baseNoiseMed | corrLife |
|---|---|---|---|---|
| s4 | 100 | 5.82 | 3.84 | +0.769 |
| s11 | 100 | 6.91 | 0.095 | +0.794 |
| s12* | 100↓ | 6.34 | 0.288 | −0.770 |
| s15 | 100 | 4.60 | 0.020 | +0.717 |
| s7* | 100↓ | 5.44 | 0.384 | −0.748 |
| s17 | 100 | 3.88 | 0.889 | +0.665 |
| s13 | 100 | 5.14 | 0.028 | +0.662 |
| s8 | 97 | 4.69 | 0.030 | +0.660 |
| s2 | 100 | 3.86 | 0.288 | +0.665 |
| s3 | 100 | 3.54 | 3.83 | +0.640 |
| s20* | 100↓ | 4.33 | 0.096 | −0.705 |
| s21* | 100↓ | 4.27 | 0.058 | −0.708 |

(* = falling sensors; deterioration sign flipped so positive deviation always
means degradation.)

**Excluded as inconsistent:** s9 (66↑/25↓, corr 0.48), s14 (56↑/35↓, 0.39) —
drift direction disagrees across engines; unsuitable for a coherent-cohort
rule.

## Consequences for the ontology

1. A **12-sensor cohort** {s2,s3,s4,s7,s8,s11,s12,s13,s15,s17,s20,s21} shows a
   median full-life excursion of 3.5–7 baseline-noise σ, consistently in one
   direction, in essentially every engine. This is the strongest defensible
   structural evidence in FD001.
2. Because sensors are physically independent measurements (temps, pressures,
   speeds, flows), requiring **k-of-12 simultaneous deviation** is a
   multi-sensor coherence requirement — qualitatively stronger than any single
   threshold alarm.
3. Baseline window = first 20 cycles: ≈15% of even the shortest life (128);
   available at every evaluation cycle N ≥ 20 using only past data.
4. No scaling beyond per-engine baseline z-scores is needed (single condition).

## Leakage policy implemented downstream

Per-engine baselines use only cycles ≤ 20 of that engine; every derived feature
at cycle N uses only cycles ≤ N. The adapter has no code path to test_*/RUL_*
files; train-engine failure cycle (= last train cycle) is used ONLY in the
Phase 15 post-hoc evaluation tool.
