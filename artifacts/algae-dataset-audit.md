# Algae Dataset Audit — PENOCH fourth-domain candidacy

**Status:** AUDIT ONLY — no adapter, ontology, thresholds, deltas, or core changes.  
**Primary file:** `D:\Orsyn_POC\DATA_TEST3\algae.mat` (12,877,769 bytes)  
**Companion doc:** `D:\Orsyn_POC\DATA_TEST3\Readme.pdf` (Goebel et al., NASA Ames raceway study)  
**Audit date:** 2026-08-26  
**Method:** Load `.mat` with scipy; statistics computed from arrays. Documentation used only to interpret fields, units, and experimental context — never as a substitute for measured structure.

---

## 1. Dataset structure (from the file)

### 1.1 File format

| Property | Value |
|---|---|
| MATLAB format | **Level 5** (`MATLAB 5.0 MAT-file`) |
| Size | 12,877,769 bytes |
| Loader | `scipy.io.loadmat` (v5) |

### 1.2 Top-level keys

| Key | Shape / type | Role |
|---|---|---|
| `num_raceways` | scalar `uint8` = **3** | Declared system count |
| `i` | scalar `uint8` = 3 | Workspace loop residue (ignore) |
| **`algae`** | `1×3` cell of structs | **Primary raw measurements** (per raceway) |
| `algae_ts` | `1×3` cell of structs | **Preprocessed / resampled / derived** series |
| `algae_kg` | `1×3` cell of structs | Alternate packaging (subset of fields; no chloride ratios) |
| `ans` | struct `{time, txt, time_num}` | Loose date/annotation cells (not a raceway) |

**Systems:** exactly **3 raceways** (`algae[0..2]`). Confirmed by `num_raceways` and cell length.

### 1.3 Per-raceway fields in `algae` (raw)

Each raceway struct contains:

| Field | Subfields | Role |
|---|---|---|
| `irradiance` | `data`, `time`, `time_num` | Environmental |
| `temperature` | `data`, `time`, `time_num` | Environmental |
| `pH` | same | Culture chemistry |
| `oxygen` | same | Culture chemistry |
| `DIC`, `DICVsChloride` | same | Inorganic carbon (partial span) |
| `nitrate`, `NitrateVsChloride` | same | Nutrient |
| `phosphate`, `PhosphateVsChloride` | same | Nutrient |
| `chlorophyll_a` | same | Pigment / biomass-related |
| `density` | same | Optical density @750 nm (biomass proxy) |
| `salinity` | same | Culture chemistry |
| `PAM0`, `PAM8`, `PAM16` | same | Photosynthetic yield at 0 / 8 / 16 cm depth |
| `comments` | `time`, `txt`, `time_num` | Sparse operator notes |

**Units (from Readme, not embedded in `.mat`):**

| Variable | Unit (doc) |
|---|---|
| temperature | °C |
| irradiance | W/m² |
| density | OD₇₅₀ (absorbance; dilution-corrected) |
| pH | pH units |
| oxygen | (concentration; instrument not fully unit-tagged in mat) |
| nitrate / phosphate | ion chromatography (mg/L-class nutrient assays) |
| chlorophyll_a | pigment assay |
| DIC | mM |
| PAM* | dimensionless Fv/Fm-style yield |
| salinity | (salinity units as recorded) |
| `time` | absolute calendar strings |
| `time_num` | **days since experiment baseline 2010-02-02** |

No unit strings are stored inside the numeric arrays themselves.

### 1.4 Sample counts, intervals, spans (`algae`, all three raceways)

Absolute times parse as US calendar strings (`M/D/YYYY` or `M/D/YYYY H:MM:SS AM/PM`).

| Variable | n (typ.) | Median Δt | Span (approx.) | Notes |
|---|---|---|---|---|
| irradiance | 76,135 | **5 min** | 2010-01-15 → 2010-10-15 | High-rate logger |
| temperature | 77,427 | **5 min** | 2010-01-19 → ~Oct 2010 | High-rate logger |
| pH | 123 | **48 h** | 2010-02-02 → 2010-10-19 | Manual |
| oxygen | 114 | 48 h | same era | Manual |
| nitrate (+ vs Cl⁻) | 123 | 48 h | same | Manual |
| phosphate (+ vs Cl⁻) | 89 | 48 h | same | Manual; fewer points |
| chlorophyll_a | 115 | 48 h | same | Manual; few NaNs |
| density | **122** | 48 h | **2010-02-02 → 2010-10-19** (~260 d) | Core biomass proxy |
| salinity | 119 | 48 h | same | Manual |
| PAM0/8/16 | **99** (shared timestamps) | 48 h | from **2010-02-22** | Starts ~20 d after density |
| DIC (+ vs Cl⁻) | 79 | **24 h** | first ~126 days only | Then stops (doc confirms) |

**Comments:** one entry per raceway — `2010-02-08` / `time_num=7` / `"DI H20 added"`.

### 1.5 Missingness, duplicates, chronology hygiene (`algae`)

| Check | Result |
|---|---|
| Missing values | Very low on core series. Notable: `chlorophyll_a` ~0.9% NaN (RW0/RW2); chloride-normalized nutrients ≤1.1% NaN; irradiance ≪0.01% |
| Duplicate timestamps | Not material on manual series after finite filter |
| Non-monotonic absolute time | **No** — sorting by parsed time is consistent; `time_num` increases with calendar time |
| Gaps | Manual series: multi-day gaps expected (median 2 d). High-rate env: occasional larger gaps (logger download cadence) |
| Constant / near-constant | **None** of the primary biological series are near-constant over the full span |
| Outliers (IQR×3) | Irradiance shows day/night extremes (expected). Manual series: essentially no IQR×3 outliers except rare PAM16 glitch on RW2 |

### 1.6 Cross-raceway identity of environment

| Series | RW0 vs RW1 identical? |
|---|---|
| irradiance `data` + `time` | **YES** |
| temperature `data` + `time` | **YES** |
| density, nitrate, pH, PAM0 | **NO** (independent biology) |

**Implication:** the three raceways are **not** three fully independent outdoor environments. They share (or were stored as sharing) the same irradiance/temperature traces. Biological variables diverge — usable as **3 culture trajectories under a common environment**, not as 3 independent climate×biology systems.

### 1.7 `algae_ts` and `algae_kg` (do not treat as raw evidence)

**`algae_ts`** (per raceway) adds / replaces structure:

- Subfields often **`data` + `time_num` only** (no absolute `time` strings).
- High-rate env regridded (~106k points; median step ≈ 0.00347 d ≈ **5 min**).
- Lab variables regridded to **daily** grids (n≈354, `time_num` 1…354).
- **Derived:** `delta_pH`, `delta_nitrate`, `delta_phosphate`, `delta_density`, `irradiance_amount`, `*_smooth`, `temperature_mean_day/night`, `time_day`.

Readme explicitly states resampling to daily and filtering for display. Daily density/nitrate/PAM on `algae_ts` are therefore **interpolated / processed**, not native sample times.

**`algae_kg`:** same family of variables as `algae` without chloride ratios; audit did not find a usable independent absolute-time grid under the same extractor (treat as secondary packaging, not a third independent experiment).

**`ans`:** 24 date cells + `time_num` integers — annotation scratch, not longitudinal evidence.

---

## 2. Chronology contract

### 2.1 Findings

| Question | Answer |
|---|---|
| Absolute or normalized time? | **Both.** `time` = absolute wall-clock strings; `time_num` = days from **2010-02-02** (Readme; consistent with data: density `time_num=1` on 2/2/2010; irradiance `time_num≈-16.4` on 1/15/2010). |
| Own sampling times per variable? | **YES.** At least **11 distinct time grids** per raceway in raw `algae`. |
| Asynchronous? | **YES, strongly.** 5-minute environment vs ~every-other-day wet chemistry / OD / PAM. |
| Unambiguous chronological order? | **YES** within each series after parsing absolute timestamps (or sorting by `time_num`). Cross-variable order is well-defined on the real timeline. |
| Interpolation required for a common grid? | **Required only if** the experiment forces a single synchronous feature vector. **Not required** if evidence is event-based on native sample times. |
| What is knowable at time t? | All `(variable, timestamp ≤ t)` samples from that raceway (and shared env). Future manual samples, future logger points, and any `algae_ts` point whose construction used later raw samples are **not** knowable. |

### 2.2 Leakage-safe rule (design only — not implemented)

```
State(raceway r, time t) may use only measurements m where
  m.raceway = r (or m is declared shared-env)
  AND m.timestamp <= t
  AND m comes from raw container `algae` (or an equivalent lossless extract)
  AND m is not a derived series that was computed using any sample with timestamp > t.

Forbidden as causal inputs:
  - algae_ts daily interpolants and delta_*/smooth_* fields unless recomputed causally
  - any statistic that needs the full trajectory (global z-score, full-span min/max scaling)
  - retrospective phase labels built from peak density time or end-of-run outcomes
  - RUL-like “days until harvest/crash” constructed from the future
```

**Checkpoint recommendation:** advance `t` along the **union of native sample timestamps** (or a fixed daily clock that only *reads* last-observation-carried-forward without fabricating biological values). Prefer **as-of joins** over interpolating biomass.

---

## 3. Longitudinal behavior (from measurements)

### 3.1 Design expectation vs data support

| Concept | Expected by experimental design (Readme / growth-cycle figure) | Objectively supportable from measurements |
|---|---|---|
| Lag → exponential → stationary → death | Discussed as general microbial cycle; figure in doc | **Not labeled** in data. Density shows long rise + late peak + mild end decline — **not** a clean four-phase segmentation without retrospective cutpoints |
| Sustained biomass increase | Intended cultivation | **YES** — density and chl_a rise strongly over months |
| Nutrient drawdown | Expected with growth | **YES** — nitrate (and phosphate) fall over the run |
| Population crash | Motivating NASA use-case in internship reports | **Weak / partial** — late density pullback exists but is modest vs peak; not a sharp synchronized crash label |
| Physiological stress (PAM) | Monitored | **Ambiguous** — PAM0 often ends higher than start; not a monotone stress decline |
| Environmental forcing | Outdoor irradiance / temp | **YES** — strong diurnal irradiance; seasonal temp drift |

### 3.2 Density (biomass proxy) — all raceways

| RW | n | Start (2/2) | Peak | Peak date (`time_num`) | End (10/19) | Peak frac along series | Pattern |
|---|---|---|---|---|---|---|---|
| 0 | 122 | 0.007 | **2.01** | 2010-08-16 (d196) | 1.41 | 0.89 | Long rise, late peak, **partial decline** |
| 1 | 122 | 0.005 | **2.13** | 2010-10-05 (d246) | 1.89 | 0.98 | Rise almost to end; **small** terminal drop |
| 2 | 122 | 0.005 | **2.46** | 2010-08-13 (d193) | 1.47 | 0.88 | Strongest peak; clearer post-peak decline |

Thirds means increase across the run (growth-dominated). Drawdown-from-peak and recovery-from-trough are both nonzero → **reversals exist** but growth dominates.

### 3.3 Nutrients

Nitrate (all RW): high at start (~35–39) → lower late (~22–27), with mid-run minima. **Sustained net decrease** with wiggles — depletion signal is real and **not identical** to density (nutrients fall while density still rises for long stretches).

Phosphate: net decrease with more missing/shorter series.

### 3.4 PAM (photosynthetic yield)

- PAM0/8/16 share one time grid (n=99), starting **2010-02-22** (later than density start).
- Trajectories differ by raceway and depth; **not** a single “health collapse” story.
- Usable as **physiological context**, weak as sole deterioration label.

### 3.5 Environment vs biology

- Irradiance: large diurnal swings (not structural biology).
- Temperature: slow seasonal + weather variation.
- Risk: naive thresholds on raw irradiance will fire every day/night — must be treated as **context**, not as structural phase evidence without aggregation (e.g., daylight dose) and causal windows.

### 3.6 Divergence across raceways

Biological series diverge (different peaks, different nitrate paths). Environment does **not**. So the dataset supports **between-culture variation under shared forcing**, not independent multi-site weather.

### 3.7 Interventions

Only documented comment: deionized water added 2010-02-08 (day 7) on all three — early, minor relative to multi-month growth.

---

## 4. Candidate evidence (honest, no deltas)

| Candidate evidence | Source variable(s) | Observable causally at t? | Requires future data? | Requires interpolation? | Support |
|---|---|---|---|---|---|
| Sustained biomass growth | `density` (OD), optionally `chlorophyll_a` | YES — trailing window on samples ≤ t | NO | NO if eventized on sample times | **Strong** — clear multi-month rise on all 3 RW |
| Growth deceleration before peak | `density` slope / successive differences | YES with care (short causal windows) | NO for detection; peak itself is not needed | NO | **Moderate** — visible late; easy to overfit if peak-aligned |
| Post-peak biomass decline | `density` after local high | YES only with causal peak definition (e.g., confirmed drop over k samples) | NO if peak is online | NO | **Moderate** — RW2 clearer than RW1 |
| Nutrient depletion | `nitrate`, `phosphate` (+ optional vs Cl⁻) | YES | NO | NO | **Strong** — independent of density series |
| Physiological change via PAM | `PAM0/8/16` | YES after 2010-02-22 | NO | NO | **Weak–moderate** — noisy, not monotone stress |
| O₂ / pH regime shift | `oxygen`, `pH` | YES | NO | NO | **Moderate** as chemistry context |
| DIC availability (early) | `DIC` | YES while measured | NO | NO | **Limited span** (~first 126 d) |
| Environmental excursion (light/temp) | `irradiance`, `temperature` | YES | NO | Optional aggregation | **Strong as context**; weak alone as “structural biology” |
| Recovery after setback | `density` or PAM upswing after downswing | YES if setback defined causally | NO | NO | **Present but mild** |
| Shared-env vs culture-specific change | env + biology | YES | NO | NO | **Useful contrast** — env shared, biology not |
| Daily interpolant growth from `algae_ts` | `algae_ts.density` etc. | **Not without recompute** | Often **YES** (global resample/smooth) | YES | **Reject as causal evidence** unless rebuilt leakage-safe |
| Smooth/delta features in `algae_ts` | `delta_*`, `*_smooth` | NO as shipped | Likely | YES | **Reject** for causal PENOCH inputs |

**Do not invent impact deltas in this audit.** Any future ontology magnitudes must be marked `experimental: true` and justified separately.

---

## 5. Ground truth and evaluation limits

### 5.1 What objective ground truth exists in the file?

| Claimed GT | Present? |
|---|---|
| Authoritative phase labels (lag/log/stationary/death) | **NO** |
| Failure / crash timestamps | **NO** |
| Harvest / end-of-run flags | **NO** (series simply end ~2010-10-19) |
| Intervention log | **Minimal** (one water-add comment) |
| Measured outcomes usable post-hoc | Density, nutrients, PAM, O₂, pH, chl_a time series themselves |

### 5.2 Layers (must not be mixed)

| Layer | Examples |
|---|---|
| **Measured outcomes** | OD density, nitrate, PAM, … |
| **Documentation expectations** | Classical growth curve; “predict population crashes” motivation in cited intern reports |
| **Retrospective labels we could construct** | Peak-density day; first day density exceeds X; nutrient below Y; hand-drawn phases |
| **Leakage if used as adapter input** | Anything built with full-series peak time, end value, future density, or `algae_ts` interpolants that see the future |

### 5.3 Circularity hazard (critical)

If PENOCH evidence = “density rising” and evaluation GT = “growth phase from density,” the experiment is **circular**.

**Non-circular evaluation patterns (recommended if implemented later):**

1. **Cross-signal prediction / lead-lag (post-hoc only):** e.g., does nutrient-depletion evidence precede density deceleration? Evidence family A scored against later behavior of family B.
2. **Held-out raceway qualitative replication:** fit interpretation narrative on RW0/RW1, check RW2 without retuning (still N=3 — weak statistically).
3. **Process audit metrics (primary for PENOCH):** directional coherence, material-change selectivity, UNKNOWN/insufficient rates, no future leakage, deterministic replay — **not** classification accuracy against fabricated phases.
4. **Intervention response (limited):** water-add day is too early/minor to carry an experiment.

**Forbidden:** training thresholds on full-run density peaks then claiming phase detection skill.

---

## 6. Is this genuinely different from degradation domains?

| PENOCH-relevant property | Supported by algae data? | Already shown by C-MAPSS / Milling? |
|---|---|---|
| Positive structural development (growth) | **YES — core strength** | No (both prior domains are wear/failure-oriented) |
| Stability / plateau | Partial (late life more stable on some RW) | Partial elsewhere |
| Deterioration / decline | **Partial** (late density drop; nutrient stress story incomplete) | Yes (strong in both) |
| Reversal / recovery | **YES, mild but real** | Weak/rare in C-MAPSS RTF; milling mostly monotone wear |
| Asynchronous multi-rate evidence | **YES — defining trait** | C-MAPSS mostly synchronous cycles; milling run-indexed |
| Environmental / context channels | **YES** (shared light/temp) | C-MAPSS OC settings; milling process conditions |
| Phase transitions | **Only if carefully defined**; no native labels | Domain-defined phases exist in prior ontologies |
| Many independent longitudinal systems | **NO — only 3 cultures** | C-MAPSS 100–260; milling 16 tools |
| Sharp failure ground truth | **NO** | C-MAPSS EOL; milling VB |

**Bottom line:** the *informational* novelty is **growth + reversal + async multi-modal evidence**, not “another degradation curve with a green aesthetic.”

---

## 7. Fourth-domain experiment design (proposal only)

### 7.1 Suitability gate

Proceed only as a **small structural pilot**, not a specificity benchmark.

### 7.2 Smallest honest experiment

| Element | Proposal |
|---|---|
| **System identity** | One PENOCH system per raceway: `algae-rw0`, `algae-rw1`, `algae-rw2` |
| **Chronological unit** | Real timestamps from raw `algae`; checkpoints at each new lab sample time and/or end-of-day clock |
| **Baseline** | Per-raceway early window on **native samples ≤ t₀** (e.g., first N density/nutrient points after inoculation) — no full-run stats |
| **Candidate observation families** | (1) biomass-growth windows, (2) biomass-deceleration/decline windows, (3) nutrient-depletion windows, (4) optional PAM-shift windows, (5) environmental-context notices (non-structural or low impact) |
| **Signals (conceptual)** | e.g. `signal_biomass_development`, `signal_nutrient_stress`, optional `signal_photo_physiology` — all experimental |
| **Metrics** | e.g. inverse or composite “culture structural standing” — experimental; must not clone density |
| **Phase semantics** | Prefer **data-driven coarse states** (insufficient_data / developing / stressed_or_declining) **without** claiming classical lag/log/death unless separately validated |
| **Direction of Travel** | Must allow **IMPROVING / developing** as first-class (growth), not only deterioration |
| **Material changes** | Edge-triggered on sustained family shifts — experimental thresholds |
| **Evaluation** | (A) leakage tests; (B) process metrics; (C) cross-signal lead-lag post-hoc; (D) qualitative 3-RW consistency — **no accuracy theater** |

### 7.3 Strict layers

| Layer | Contents |
|---|---|
| **A. Measurable evidence** | Parsed `(t, value)` from raw `algae` only |
| **B. Domain interpretation** | What a growth window *means* for culture structure |
| **C. PENOCH generic logic** | Confirmation boundary, impacts → signals, direction compatibility, material-change edge triggers — **unchanged core** |

### 7.4 Parameters requiring `experimental: true` initially

Every numeric choice: baseline length, z/slope thresholds, min run-lengths, cooldowns, impact deltas, phase boundaries, PAM weights, env aggregation windows, polarity mapping for growth vs depletion.

**No numeric deltas or thresholds are assigned in this audit.**

### 7.5 Explicit non-goals

- Not a classifier for textbook algal phases.  
- Not a crash predictor with ROC claims on N=3.  
- Not a reuse of C-MAPSS cohort z-logic on OD.  
- Not an excuse to modify PENOCH core.

---

## 8. Pre-registered failure criteria

### Successful
- Causal chronology holds under adversarial timestamp shuffle tests.  
- Growth-family evidence appears on all 3 RW **without** using future peaks.  
- At least one **non-density** family (nutrients or PAM) contributes coherent, non-redundant observations.  
- Direction can express **development** and, where present, **late softening** without forced degradation ontology.  
- Material changes remain selective (not daily env spam).  
- Core hashes unchanged; no SEUS/milling edits.

### Partially informative
- Growth works but decline/recovery cannot be defended causally.  
- Env context cannot be separated cleanly from biology (material-change spam).  
- Only density family survives — limited novelty vs “one more monotone series.”

### Inconclusive
- Results depend on arbitrary experimental thresholds with no robustness across the 3 RW.  
- Async sparsity leaves most checkpoints in `insufficient_data` without a clear design flaw vs data limit.

### Failed
- Chronology cannot be reconstructed reliably (should **not** happen given current parse).  
- Evidence and evaluation target are circular (density explains density).  
- Implementation silently uses `algae_ts` interpolants or full-run normalization.  
- Apparent phases require future peak/end labels.  
- Sampling sparsity makes any phase claim indefensible.  
- Temporary env variation cannot be distinguished from structural biological change after honest design attempts.  
- N=3 is treated as a large-N performance benchmark.

---

## 9. Informational value vs C-MAPSS and Milling

| Already demonstrated | Not awarded again just for “new domain name” |
|---|---|
| Longitudinal confirmation → signals → direction → material changes | C-MAPSS FD001–004, Milling v4 |
| Leakage-safe cutoffs | Both |
| Multi-condition residualization | C-MAPSS FD002/4 |
| Process-condition confounding | Milling |

| Genuinely new if algae pilot succeeds |
|---|
| **Positive development as first-class Direction/evidence** (not inverse of failure) |
| **Reversal/recovery** under the same ontology |
| **Native asynchronous, multi-rate evidence fusion** without pretending samples are synchronous |
| **Shared environment vs divergent biology** as a structural context test |
| Stress-test of phase semantics **without** authoritative labels (discipline, not accuracy) |

| What algae will **not** beat prior domains at |
|---|
| Statistical robustness (N=3 vs 100s of engines / 16 tools) |
| Labeled failure lead-time benchmarks |
| Specificity under heavy false-positive pressure (milling’s hard problem) |

---

## 10. Risks checklist

1. **N=3** — anecdote-grade external validity.  
2. **Shared env storage** — independence overstated if ignored.  
3. **`algae_ts` footgun** — looks cleaner, breaks causality.  
4. **Circularity** via OD density.  
5. **Diurnal irradiance** mistaken for structural change.  
6. **Sparse PAM/DIC** — incomplete coverage.  
7. **No crash GT** despite narrative motivation in companion reports.  
8. **Temptation to import milling/C-MAPSS degradation ontology** — forbidden by design brief.

---

## 11. Final audit verdict

| Item | Verdict |
|---|---|
| **Dataset suitable** | **PARTIAL** |
| **Strongest reason to use it** | Only available POC corpus that can test **positive structural development + reversal + async multi-modal evidence** under PENOCH without forcing a failure label |
| **Strongest limitation** | **N=3 raceways**, shared environment traces, **no authoritative phase/crash labels**, sparse biological sampling (~2-day OD) |
| **Chronology verdict** | **Reconstructible and unambiguous** on raw `algae` absolute times + `time_num`; **highly asynchronous**; leakage-safe rule is clear; **`algae_ts` is not causal as shipped** |
| **Ground-truth verdict** | **No phase/crash GT in file**; only measured series + minimal comments; evaluation must be process/cross-signal oriented or it becomes circular |
| **Genuinely new PENOCH property** | **Growth-oriented Direction of Travel and evidence polarity** (development vs deterioration) under asynchronous observations |
| **Recommended experiment** | Minimal 3-raceway pilot: raw `algae` only; growth + nutrient families; experimental ontology; process + cross-signal eval; no core changes |
| **IMPLEMENT NEXT** | **NO** — audit complete; implementation requires explicit human go-ahead after accepting PARTIAL limitations |

---

## Appendix A — Density trajectory snapshot (raw)

```
RW0: 0.007 @2010-02-02 → peak 2.01 @2010-08-16 → 1.41 @2010-10-19
RW1: 0.005 @2010-02-02 → peak 2.13 @2010-10-05 → 1.89 @2010-10-19
RW2: 0.005 @2010-02-02 → peak 2.46 @2010-08-13 → 1.47 @2010-10-19
```

## Appendix B — Containers summary

| Container | Use in any future adapter |
|---|---|
| `algae` | **Allowed raw source** |
| `algae_ts` | Documentation/display / optional causal recompute target — **not** drop-in evidence |
| `algae_kg` | Secondary; verify before use |
| `ans` | Ignore for state |
| `num_raceways` | Metadata only |

## Appendix C — Integrity

- PENOCH core: not modified in this task.  
- Milling / C-MAPSS / SEUS: not modified.  
- No adapter code shipped.  
- Working notes under `artifacts/_algae_*` and `tools/_algae_*` are audit scaffolding only.

---

*End of audit.*
