# DATA_TEST6 (Azure Predictive Maintenance) — CHARACTERIZATION

**Status:** CHARACTERIZED · Layer A/B only · **no Layer-C content read** · no adapter · no PENOCH run
**Contract lifecycle:** MAPPED → **CHARACTERIZED**
**Source data:** `PdM_machines.csv`, `PdM_telemetry.csv`, `PdM_errors.csv` only — `PdM_maint.csv`/`PdM_failures.csv` were **not opened** by the analysis script (`tools/_characterize_data_test6.py`; verified by grep — the two filenames appear only in the script's own docstring, never in an open call).
**Machine-readable companion:** `artifacts/azure-pdm-characterization.json`
**Raw computed output:** scratchpad `data_test6_characterize.json` / `..._per_machine_full.json` (numeric source for every figure below)

Prior INGEST/MAP structural facts (row counts, key overlaps, duplicate-key counts) are referenced below only as already-known context; **none of them, and no new inspection of the two sealed tables, influenced any parameter or recommendation in this document.**

---

## 1. Structural verification (precondition check)

| Check | Result |
|---|---|
| Telemetry blocks machine-major, each 8,761 rows | **confirmed** |
| Spacing exactly 3,600 s within every machine's block | **confirmed** |
| All 100 machines share the **identical** hourly time grid (2015-01-01 06:00 → 2016-01-01 06:00) | **confirmed** |
| Model distribution | model1=16, model2=17, model3=35, model4=32 |

---

## 2. Descriptive statistics (pooled, N=876,100)

| Channel | mean | std | p05 | p50 | p95 | skew | kurtosis |
|---|---|---|---|---|---|---|---|
| volt | 170.78 | 15.51 | 145.61 | 170.61 | 196.55 | 0.087 | 0.115 |
| rotate | 446.61 | 52.67 | 358.60 | 447.56 | 531.33 | −0.142 | 0.203 |
| pressure | 100.86 | 11.05 | 83.70 | 100.43 | 119.45 | 0.403 | 0.876 |
| vibration | 40.39 | 5.37 | 31.86 | 40.24 | 49.38 | 0.249 | 0.465 |

All four channels are close to symmetric, single-mode, moderate-tailed distributions — no gross outlier contamination or truncation artifacts found. Per-machine distributions (sampled and fully computed; see `..._per_machine_full.json`) closely resemble the pooled shape for every machine — **within-machine variability dominates the overall spread** (see §3).

---

## 3. Unit / population heterogeneity

### 3.1 Between-machine heterogeneity (ICC-style decomposition)

| Channel | between-machine variance of means | mean within-machine variance | ICC (between / total) | machine-mean range |
|---|---|---|---|---|
| volt | 0.036 | 240.50 | **0.00015** | 170.34 – 171.27 |
| rotate | 0.663 | 2773.88 | **0.00024** | 444.77 – 448.56 |
| pressure | 0.095 | 121.98 | **0.00078** | 100.42 – 101.71 |
| vibration | 0.015 | 28.83 | **0.00053** | 40.14 – 40.69 |

**Finding:** between-machine variance in the mean level is negligible for all four channels (ICC ≈ 0.0002–0.0008). Machines are, at the level of raw distributional shape, effectively statistically interchangeable — nearly all variance is within-machine, hour-to-hour noise, not machine-to-machine idiosyncrasy.

### 3.2 Model-level heterogeneity (one-way ANOVA on per-machine means, grouped by `model`)

| Channel | model-group means (model1/2/3/4) | F | p |
|---|---|---|---|
| volt | 170.78 / 170.72 / 170.81 / 170.77 | 0.72 | 0.542 (n.s.) |
| rotate | 446.37 / 446.81 / 446.51 / 446.71 | 1.13 | 0.341 (n.s.) |
| **pressure** | **101.27 / 101.22 / 100.67 / 100.67** | **106.93** | **1.7×10⁻³⁰** |
| vibration | 40.44 / 40.39 / 40.40 / 40.34 | 2.31 | 0.082 (n.s., borderline) |

**Finding:** `model` has **no** detectable effect on volt/rotate/vibration fleet-average level, but a statistically overwhelming effect on **pressure** — model1/model2 machines run ≈0.5–0.6 units higher than model3/model4 (against a pooled std of 11.0, i.e. a small but highly consistent effect, not noise). This is a genuine, empirically supported model-level stratification, isolated to one channel.

---

## 4. Temporal characteristics

### 4.1 Stability / non-stationarity

| Channel | mean slope/hour | implied change over the year | first-half vs second-half paired t | p |
|---|---|---|---|---|
| volt | −1.5×10⁻⁵ | −0.13 | 1.13 | 0.262 (n.s.) |
| rotate | −2.8×10⁻⁵ | −0.24 | 0.25 | 0.802 (n.s.) |
| pressure | +1.9×10⁻⁵ | +0.16 | −1.49 | 0.138 (n.s.) |
| vibration | +7×10⁻⁸ | +0.0006 | 0.09 | 0.931 (n.s.) |

**Finding:** no channel shows a statistically detectable fleet-average drift over the one-year window. This is a materially important negative result: **the four raw telemetry channels carry no observable slow degradation trend at the fleet level** — any usable time-varying signal, if present, would have to come from something other than a simple long-horizon drift in these four channels' central tendency (e.g., from the sparse error stream, or from transient/local deviations rather than sustained trend).

### 4.2 Autocorrelation / persistence

| Channel | ACF(1h) | ACF(6h) | ACF(24h) | ACF(168h) |
|---|---|---|---|---|
| volt | 0.063 | 0.057 | 0.031 | 0.0002 |
| rotate | 0.093 | 0.084 | 0.047 | −0.0007 |
| pressure | 0.174 | 0.155 | 0.089 | −0.0028 |
| vibration | 0.127 | 0.114 | 0.065 | −0.0013 |

**Finding:** all four channels are weakly autocorrelated even at 1-hour lag (0.06–0.17) and are indistinguishable from white noise by 1 week. There is **no evidence of multi-hour persistent regimes or states** in the raw telemetry — consecutive hourly readings are close to independent draws around a stable per-machine mean.

---

## 5. Channel dependence (cross-channel relationships)

| | volt | rotate | pressure | vibration |
|---|---|---|---|---|
| **volt** | 1.000 | −0.0015 | 0.0017 | 0.0024 |
| **rotate** | −0.0015 | 1.000 | −0.0007 | −0.0031 |
| **pressure** | 0.0017 | −0.0007 | 1.000 | 0.0014 |
| **vibration** | 0.0024 | −0.0031 | 0.0014 | 1.000 |

(pooled correlation; per-machine-averaged correlation is numerically identical to 3 decimal places)

**Finding:** the four telemetry channels are **statistically independent of one another** — no redundancy risk among them. This is a materially different structure from MetroPT3 (where several analogue channels tracked each other closely, e.g. `Reservoirs`≈`TP3`). Each of volt/rotate/pressure/vibration is a genuinely separate observable, not a re-expression of another.

---

## 6. Observable regime structure

Pooled 60-bin histograms for all four channels show **exactly one prominence-qualifying peak** each (no bimodality/multimodality detected). Combined with the near-zero autocorrelation beyond a few hours (§4.2), there is **no empirical evidence of discrete operating regimes** in volt/rotate/pressure/vibration — unlike MetroPT3's explicit binary regime bits, this dataset's four continuous channels behave as single-mode, weakly-persistent noise around a stable per-machine level. No REGIME-conditioning variable is supported by the telemetry itself.

---

## 7. Error-stream characterization (`errorID`)

### 7.1 Vocabulary and sparsity

| Code | Count | Rate / machine-hour |
|---|---|---|
| error1 | 1,010 | 0.00115 |
| error2 | 988 | 0.00113 |
| error3 | 838 | 0.00096 |
| error4 | 727 | 0.00083 |
| error5 | 356 | 0.00041 |

Overall rate: 0.00447 / machine-hour (≈ 1 error every 224 machine-hours). errorID is sparse relative to the dense telemetry grid, consistent with an intermittent event log, not a continuous measurement.

### 7.2 Recurrence and per-machine distribution

- **No machine reports zero errors** (min 22, max 60 per machine over the year; mean 39.2, std 6.8).
- error1–error4 are reported by **all 100 machines**; error5 by 93/100.
- Recurrence is broad and fleet-wide, not concentrated in a small subset of machines — the error process looks like routine, widely-distributed intermittent events rather than a rare precursor confined to a few units.

### 7.3 Persistence / burst structure

- Median inter-arrival gap (same machine, consecutive errors of any code): **150 hours** (≈6.25 days).
- Only 8.3% of inter-arrival gaps are ≤1 hour; only 17.2% are ≤24 hours.
- **Finding:** errors are mostly well-separated in time; true tight "bursts" (multiple errors within an hour or a day) are a minority pattern, not the norm.

### 7.4 Co-occurrence (same machine, same hour)

| | error1 | error2 | error3 | error4 | error5 |
|---|---|---|---|---|---|
| error1 | — | 12 | 12 | 4 | 7 |
| error2 | 12 | — | **256** | 4 | 14 |
| error3 | 12 | 256 | — | 5 | 14 |
| error4 | 4 | 4 | 5 | — | 4 |
| error5 | 7 | 14 | 14 | 4 | — |

**Finding:** `error2` and `error3` co-occur at the exact same `(machineID, datetime)` **256 times** — an order of magnitude more than any other pair (≤14). This is a strong, specific, empirically-grounded signal that error2 and error3 frequently represent the **same underlying event**, not two independent occurrences.

### 7.5 Relationship to admissible telemetry (Layer A/B only — no Layer-C used)

For every error occurrence, the machine's own telemetry value at that exact hour was converted to a per-machine z-score (using that machine's own mean/std for the channel) and tested against zero (one-sample t-test). All 3,919 error rows matched an exact telemetry row (100% match, confirming the shared grid).

| Code | n | Channel(s) with |mean z| significant (p<0.01) | Direction |
|---|---|---|---|
| error1 | 1,010 | **volt** (z=+0.25, p=1.4×10⁻¹¹) | volt elevated |
| error2 | 988 | **rotate** (z=−0.33, p=4.6×10⁻¹⁷) | rotate depressed |
| error3 | 838 | **rotate** (z=−0.47, p=1.3×10⁻²⁹) | rotate depressed (stronger than error2) |
| error4 | 727 | **pressure** (z=+0.35, p=5.6×10⁻¹³) | pressure elevated |
| error5 | 356 | **rotate** (z=−0.16, p=0.0034) and **vibration** (z=+0.88, p=5.0×10⁻³⁰) | rotate depressed, vibration strongly elevated |

No other channel/code combination reached significance at p<0.01 (volt for error3 was borderline, p=0.058, not significant at the stated threshold).

**Finding:** each error code corresponds to a reproducible, statistically robust, channel-specific telemetry deviation — this is a genuine Layer-A/B-only structural relationship, not an assumption. **This is not evidence that any error code predicts failure** — no failure/maintenance information was consulted to reach this conclusion, and none of these z-shifts were compared against, or justified by, Layer-C outcomes. It only establishes that the *observable error label* is not arbitrary noise: it co-occurs with a specific, measurable telemetry signature.

### 7.6 errorID role resolution

**Resolved as: admissible evidence**, with two explicit caveats:

1. **error2 and error3 must not be treated as independent** (§7.4, §7.5 — both show the same rotate-depression signature and co-occur far more than chance). Any future evidence design must de-duplicate or merge this pair rather than letting both cast an independent vote.
2. The channel-specific footprints (§7.5) mean an error code's evidentiary content substantially **overlaps with its associated telemetry channel's own deviation** — see §8 (anti-stacking).

This resolution is based entirely on the error stream's internal structure and its measured relationship to Layer A/B telemetry. It does **not** rest on, and was not checked against, any failure or maintenance outcome.

---

## 8. Independence / anti-stacking register (for PREREGISTER)

| Candidate pair / group | Evidence of shared underlying phenomenon | Risk if not handled |
|---|---|---|
| `error2` ↔ `error3` | 256 same-timestamp co-occurrences (vs ≤14 for any other pair); both show a rotate-depression telemetry signature of matching direction | Counting both as independent promotion votes double-counts one underlying condition |
| `error2`/`error3` ↔ `rotate` deviation | Both error codes show a significant, sizeable rotate z-shift | An evidence family built on "rotate deviation" and a family built on "error2/error3 occurred" would substantially overlap, not add independent information |
| `error1` ↔ `volt` deviation | error1 shows a significant volt z-shift | Same overlap risk as above, smaller effect size |
| `error4` ↔ `pressure` deviation | error4 shows a significant pressure z-shift | Same overlap risk |
| `error5` ↔ `rotate` and `vibration` deviation | error5 shows shifts in **two** channels simultaneously | error5 alone could masquerade as two-family agreement if rotate-family and vibration-family both fire from the same error5 occurrence — must not be counted as independent multi-family corroboration |
| `age` ↔ `vibration` | §9 — age is highly correlated with per-machine vibration mean *and* std | A vibration-based evidence family's baseline must not silently encode age |
| `model` ↔ `pressure` | §3.2 — model explains a small but highly significant share of per-machine pressure mean | A pressure-based evidence family's baseline must not silently encode model identity |

No pairwise redundancy was found among the four raw telemetry channels themselves (§5) — the anti-stacking risk here is specifically between the **error stream and its associated telemetry channel**, and within the error vocabulary (`error2`/`error3`), not among volt/rotate/pressure/vibration.

---

## 9. Confounders

| Id | Kind | Note |
|---|---|---|
| age-vibration-correlation | confounder / anti-cheat risk | Pearson r=0.754 (p=1.3×10⁻¹⁹) between machine `age` and per-machine vibration mean; r=0.705 (p=2.8×10⁻¹⁶) between age and per-machine vibration std. Statistically overwhelming, though the absolute magnitude of the age-driven difference is small relative to within-machine noise (§3.1). Any vibration-based evidence family **must** be checked against the protocol's §3.16 Age-only anti-cheat baseline before being credited as a real structural signal. |
| model-pressure-stratification | confounder | §3.2 — model explains pressure mean differences (F=106.9, p≈1.7×10⁻³⁰); volt/rotate/vibration show no such model effect. |
| error2-error3-collinearity | correlated-evidence | §7.4/§7.5/§8 — near-duplicate error codes sharing a rotate-depression signature. |
| error-channel-overlap | correlated-evidence | §7.5/§8 — each error code's evidentiary content overlaps with a specific telemetry channel's own deviation. |
| telemetry-no-drift | domain limitation (not a confounder, but load-bearing for PREREGISTER) | §4.1 — no fleet-average slow drift found in any of the four channels over the full year; a design assuming gradual degradation visible directly in raw telemetry level is not supported by this empirical finding. |
| age-model-independence (checked implicitly) | none found | Age shows no significant relationship to volt/rotate/pressure means (§9's own age table; only vibration is significant), and model shows no significant relationship to vibration/volt/rotate — the two static covariates appear to drive largely disjoint channels, not confound each other. |

---

## 10. Unresolved semantics

- Whether `comp1..comp4` (Layer-C vocabulary, known only structurally from INGEST) maps onto any interpretable telemetry/error grouping — **not explored**, would require Layer-C content inspection, explicitly out of scope.
- Physical meaning of `volt`/`rotate`/`pressure`/`vibration` beyond generic sensor-channel naming (e.g., which shaft, which stage) — no local documentation exists (per MAP §1); treated as domain-expertise assumption from the well-known public dataset's convention, not verified locally.
- Whether `errorID`'s five codes correspond to distinct physical subsystems or fault modes — the channel-signature groupings in §7.5/§8 are an empirical pattern, not a confirmed mechanistic explanation.
- Checkpoint grain and gap/sparse-event alignment policy — informed by §4.2 and §7.3 findings but **not decided** here (PREREGISTER responsibility).

---

## 11. Evidence capability matrix

| Item | Directly measured | Deterministically derivable | Statistical inference | Domain-expertise assumption | Unsupported |
|---|---|---|---|---|---|
| Raw volt/rotate/pressure/vibration values | **✓** | | | | |
| Per-machine / global z-scores, deviations | | **✓** (given raw + baseline choice) | | | |
| Channels are mutually independent (§5) | | | **✓** | | |
| No fleet-average drift over the year (§4.1) | | | **✓** | | |
| No multi-hour regime persistence (§4.2, §6) | | | **✓** | | |
| Model stratifies pressure baseline (§3.2) | | | **✓** | | |
| Age stratifies vibration baseline (§9) | | | **✓** | | |
| error2/error3 represent the same underlying condition | | | **✓** (co-occurrence + matching signature) | | |
| errorID channel-signatures (§7.5) | | | **✓** | | |
| Physical/sensor identity of channel names | | | | **✓** (public dataset convention, undocumented locally) | |
| `comp1..comp4` relevance to evidence design | | | | | **✓** (would require Layer-C read) |
| Any error code "predicts" failure | | | | | **✓** (explicitly not assessed; Layer C sealed) |
| Optimal checkpoint grain (exact value) | | | | | **✓** (mechanism-level direction only — see §12) |

---

## 12. Recommendations for PREREGISTER (mechanism-level only — no numbers assigned)

1. **Normalization:** the near-zero between-machine ICC (§3.1) does not empirically justify per-machine normalization as a correction for genuine machine-to-machine differences — machines are close to statistically interchangeable in raw level. However, the two identified confounders (age→vibration, model→pressure) argue for **per-machine deviation-based tracking** as a conservative choice that neutralizes both small-but-real effects without needing to model them explicitly, rather than pure global absolute-level thresholds.
2. **Checkpoint grain:** the weak, fast-decaying autocorrelation (§4.2) suggests hourly readings are close to independent noise draws; a coarser aggregation window (e.g., a daily statistic) would reduce noise variance substantially while sacrificing little genuine persistent signal. This is a direction, not a frozen value.
3. **Regime conditioning:** no regime-conditioning variable is supported by the telemetry itself (§6); any future family design should not invent one, and should not assume load/operating-state switching explains channel variation.
4. **Channel independence:** volt/rotate/pressure/vibration can be treated as four genuinely separate evidence sources (§5) — no de-duplication needed among them.
5. **errorID:** admissible as evidence (§7.6), but `error2`/`error3` should be merged or de-duplicated rather than counted as two independent votes (§8), and each error code's evidentiary weight should account for its overlap with its associated telemetry channel rather than being stacked on top of that channel's own deviation vote.
6. **Anti-cheat baselines to carry into PREREGISTER:** Age-only (motivated concretely by the vibration-age correlation, §9) and a model-stratification check for any pressure-based family (§3.2) — both are now empirically motivated, not generic boilerplate.
7. **Domain-limitation flag:** the absence of any fleet-average drift in raw telemetry (§4.1) means a design that expects to see gradual degradation directly in channel *level* is not supported by this dataset's Layer A/B behavior; if a structural-decline mechanism is wanted, it will likely need to lean on the error stream (§7) rather than on telemetry drift alone. This is reported as an honest empirical limitation, not resolved here.

---

## Lifecycle

| | |
|---|---|
| Before | **MAPPED** |
| After | **CHARACTERIZED** |
| canRunPENOCH | false |
| Adapter | none |

## READY FOR EVIDENCE PREREGISTRATION: **YES**

**Not done (by design):** Layer-C inspection of any kind, failure/maintenance-outcome analysis, evidence family finalization, thresholds/z-cuts, weights/deltas, promotion/recovery numerics, adapter/domain code, `src/penoch/**` changes, preregistration, PENOCH run.

**STOP.** Does not continue automatically into PREREGISTER.
