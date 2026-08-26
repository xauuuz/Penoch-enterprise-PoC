# Algae Dataset Audit — PENOCH Fourth-Domain Experiment Design

**Scope:** audit only. No adapter, ontology, thresholds, signal deltas, or PENOCH code changes were implemented.

## Executive verdict

**Dataset suitable: PARTIAL (high-value, but not as a supervised phase-classification benchmark).**

The dataset is a strong candidate for a fourth-domain PENOCH experiment because it is a genuinely different longitudinal system: three biological raceways with asynchronous environmental, chemical, biomass, and physiological measurements over roughly 260 days. It contains positive growth, plateau/decline, reversals, exogenous interventions, and heterogeneous sampling. It is therefore well suited to testing chronology, asynchronous evidence, bidirectional Direction of Travel, phase-transition semantics, and recovery/reversion.

Its strongest limitation is equally important: there are only three raceways and there are no authoritative per-timepoint biological phase labels. Any experiment claiming exact lag/exponential/stationary/death classification would be retrospective and vulnerable to circularity. The honest experiment is therefore structural/longitudinal, not supervised phase-accuracy scoring.

---

## 1. Dataset verification from `algae.mat`

### Top-level MATLAB structure

The file contains these top-level variables:

- `algae`: 1x3 struct array — the raw raceway measurements and the primary object suitable for audit.
- `algae_ts`: 1x3 struct array — transformed/derived time-series fields, including deltas, daily irradiance amount, smoothed irradiance, daily temperature summaries, etc. These are **not** treated as raw evidence in this audit because they embed preprocessing decisions.
- `algae_kg`: 1x3 struct array — another processed representation. It is not used as the primary evidence source in this audit.
- `num_raceways = 3`
- incidental workspace variables (`ans`, `i`).

Each element of raw `algae` is one raceway. Raw raceway fields are:

`irradiance, temperature, pH, oxygen, DIC, DICVsChloride, nitrate, NitrateVsChloride, phosphate, PhosphateVsChloride, chlorophyll_a, density, salinity, PAM0, PAM8, PAM16, comments`.

Every measurement variable has `{data, time, time_num}`. `comments` has `{time, txt, time_num}`.

### Chronology representation

`time_num` is numeric time in **days relative to the experiment baseline (2/2/2010)**. The raw arrays are monotonically ordered for all audited variables, with one duplicate timestamp in the temperature series. Irradiance and temperature begin before day 0 (approximately -16 and -12 days respectively), while most manual variables begin around day 0/1. PAM begins around day 21.

### Sampling structure

Raw sampling is strongly asynchronous:

- irradiance: ~76,134 points per raceway, median spacing ~0.0035 d (~5 min), span about -16.4 to 256.5 d;
- temperature: ~77,427 points per raceway, median spacing ~0.0035 d, span about -12.4 to 256.6 d;
- pH: 123 points, median spacing 2 d, to day 260;
- oxygen: 114 points, median spacing 2 d, to day 260, with gaps as large as 21 d;
- DIC: 79 points, median spacing 1 d, **ends at day 126**;
- nitrate: 123 points, median spacing 2 d, to day 253;
- phosphate: 89 points, median spacing 2 d, to day 253;
- chlorophyll-a: 114–115 points, median spacing 2 d, to day 253;
- density: 122 points, median spacing 2 d, to day 260;
- salinity: 119 points, median spacing 2 d, to day 260;
- PAM0/PAM8/PAM16: 99 points each, median spacing 2 d, day 21–260.

Manual-series gaps are irregular and can reach ~11 days (and 21 days for oxygen). No common native sampling grid exists.

### Cross-raceway independence caveat

The raw irradiance and temperature arrays are byte/number-for-number identical across the three raceways in the loaded file, consistent with shared greenhouse/environmental measurement rather than independent raceway sensors. They must therefore be treated as **shared context**, not three independent pieces of corroborating evidence.

### Obvious anomalies / data-quality caveats

- Raceway 3 `PAM16` contains an extreme value of approximately **457 at day 184**, while almost all PAM values are around 0.1–0.7. This is an obvious sensor/data-entry anomaly and must be handled explicitly rather than allowed to dominate structural state.
- Irradiance has small negative values (~ -0.46), plausibly nighttime sensor noise/offset.
- One duplicate timestamp exists in the temperature series.
- The documentation states that chlorophyll measurements were degraded toward the end of the experiment; late chlorophyll evidence therefore requires a quality warning rather than blind trust.
- DIC stops at day 126, so absence after that point means **not measured**, not “normal” or “zero”.
- Intervention comments include water additions and a greenhouse-heater failure. These are important exogenous-context events and cannot be silently interpreted as biological structural change.

---

## 2. Chronology contract

### Verdict: chronology is reconstructable and should be first-class

Chronology is unambiguous at the raw-variable level because each variable carries its own normalized numeric timestamp. The data are asynchronous, so chronology must be event-time based rather than array-index based.

The correct contract is:

> At checkpoint time `t`, state may use only raw measurements with `time_num <= t`. No interpolation may use future points. No centered smoothing window may cross `t`.

### Recommended checkpoint model

Use a **daily causal checkpoint** because the biological/manual measurements are typically daily-to-multi-day while environmental series are 5-minute. For a checkpoint at day `t`:

- continuous context (temperature/irradiance): summarize only the interval ending at `t` (for example previous 24 h), never future values;
- manual variables: use only the most recently observed value/trend evidence whose timestamp is <= `t`, carrying explicit age/staleness;
- no symmetric interpolation between a past and future manual measurement;
- missing/stale evidence remains missing/stale rather than imputed as truth.

Resampling is therefore **not required for correctness**. It may be used for visualization, but causal evidence generation should retain native timestamps and explicit staleness.

### Chronology risks that the implementation must later test

- shuffled input must not alter the resulting chronological trajectory;
- duplicate timestamps need deterministic handling;
- pre-day-0 environmental context must not become post-inoculation biological evidence;
- late-arriving older measurements must not silently rewrite a later snapshot without an explicit backfill/recompute policy.

---

## 3. Longitudinal behavior observed in the raw data

The raw data support substantially more than monotonic degradation.

### Biomass / growth proxies

`density` rises strongly in all three raceways (Spearman rho about +0.91 to +0.92 over the full record), then declines from its peak in all three by the final sample:

- Raceway 1: peak ~2.01 at day 196 -> ~1.41 at day 260;
- Raceway 2: peak ~2.13 at day 246 -> ~1.89 at day 260;
- Raceway 3: peak ~2.46 at day 193 -> ~1.47 at day 260.

`chlorophyll_a` also rises strongly (rho ~+0.85 to +0.87) and then falls markedly from its peak to the final measurement in all raceways. This supports positive development followed by decline, though the README warns that late chlorophyll measurements degraded in quality.

### Nutrients

Nitrate falls strongly over time in all raceways (rho roughly -0.65 to -0.68). Phosphate also trends downward overall (rho roughly -0.56 to -0.73) but shows non-monotonic behavior/recovery after minima in the documented plots. These variables can provide independent resource-state evidence, but causal claims such as “nutrient depletion caused decline” are not established by this observational dataset.

### Physiology / stress proxies

PAM measurements are non-monotonic and raceway-dependent. Raceway 1 ends with comparatively high PAM values, while Raceway 2 shows sustained decline particularly at deeper measurements; Raceway 3 includes the extreme PAM16 anomaly. The README describes PAM/photosynthetic yield as a sensitive indicator of physiological condition/stress, so PAM can support a physiological-state signal if anomaly handling and depth semantics are explicit.

### pH / oxygen / environment

pH and oxygen both exhibit rises, peaks, and later declines rather than a one-way trajectory. Temperature and irradiance exhibit strong diurnal/environmental cycles and are shared across raceways. They are therefore best treated as **context/exogenous forcing**, not direct evidence that the biological system itself improved or deteriorated.

### Interventions / exogenous events

Comments record interventions such as water additions (days 7, 25, 39, 60, 64, 67) and a greenhouse-heater failure around day 38. These are unusually valuable for PENOCH because they create known contextual perturbations against which recovery/reversion and false attribution can be tested.

### What is objectively supportable vs merely expected

The documentation says the experiment expected to observe lag, exponential, stationary and death phases. The measurements do support broad regimes of early growth, strong growth, later plateau/decline, and substantial late changes, but the raw file does **not** contain authoritative phase labels or transition dates. Exact biological phase naming must therefore remain interpretation, not ground truth.

---

## 4. Evidence that can be derived honestly

| Candidate evidence | Source variable(s) | Observable causally at t? | Requires future data? | Requires interpolation? | Support |
|---|---|---:|---:|---:|---|
| sustained biomass increase | density; optionally chlorophyll as corroboration | YES | NO | NO | Strong |
| biomass growth deceleration | causal trailing slope of density | YES | NO | NO | Strong if minimum-history rule is explicit |
| biomass decline | causal trailing slope / consecutive lower density observations | YES | NO | NO | Strong |
| nutrient depletion | nitrate, phosphate | YES | NO | NO | Strong |
| nutrient recovery/reversal | phosphate/nitrate trailing direction | YES | NO | NO | Moderate/strong where observed |
| physiological stress/change | PAM0/8/16 | YES | NO | NO | Moderate; anomaly and depth handling required |
| oxygen/pH regime shift | oxygen, pH | YES | NO | NO | Moderate; biological interpretation is contextual |
| environmental forcing | temperature, irradiance | YES | NO | NO | Strong as shared context |
| post-intervention recovery | comments + subsequent measured trajectory | YES, prospectively after event | NO | NO | Strong for describing response, weak for causal attribution |
| divergence among raceways | same variable at matched/as-of times | YES | NO | Optional for display, not required | Moderate; only 3 systems |
| exact lag/exponential/stationary/death phase | multiple | NO as authoritative label | YES/retrospective | Often | Unsupported as ground truth |

A crucial design rule is that **environmental variables should not be counted as independent corroboration three times** because temperature/irradiance are shared across raceways.

---

## 5. Ground truth and evaluation limits

### Ground-truth verdict: no authoritative phase labels

There is no equivalent of Milling VB or C-MAPSS RUL. The dataset contains measured physical/biological quantities and intervention/context records, but no canonical per-day phase or “health” label.

Therefore:

**Measured outcomes:** density, chlorophyll, nutrients, PAM, oxygen, pH, salinity, DIC, environmental variables.

**Documentation-derived expectations:** lag, exponential, stationary and death phases; PAM as stress-sensitive; experiment context and measurement methods.

**Possible retrospective labels:** peak density, sustained density decline, nutrient minima, late chlorophyll decline, etc. These are useful for post-hoc evaluation but are not independent ground truth if the same variables generated PENOCH evidence.

### Circularity rule

If density is used to generate “biomass decline” evidence, a retrospective label defined as “density declined” cannot be presented as independent validation of PENOCH. It can only test chronology/timing consistency.

The strongest non-circular evaluations available are therefore:

1. **cross-variable convergence:** whether independent measurement families (e.g. biomass vs physiology vs nutrients) produce temporally coherent structural state without being collapsed into one label;
2. **raceway divergence:** whether PENOCH differentiates raceways when biological measurements diverge despite shared environmental forcing;
3. **intervention response:** whether direction can reverse/recover after known contextual events without treating history as irreversible degradation;
4. **blind human review:** later Visual Lab review can judge whether evidence bundles and material changes are plausible before revealing retrospective trajectories.

---

## 6. Is this genuinely different from degradation?

| Property | Supported? | Why |
|---|---|---|
| positive structural development | YES | density/chlorophyll growth is strong and sustained |
| stability / plateau | PARTIAL | plateau-like periods exist, but no authoritative plateau labels |
| deterioration | YES | late density/chlorophyll/oxygen/pH declines are observable |
| reversal / recovery | YES | phosphate/PAM/environmental-response trajectories are non-monotonic; direction need not be one-way |
| asynchronous evidence | YES, strongly | 5-minute environmental data vs 1–2+ day manual data with gaps |
| environmental/context change | YES | shared irradiance/temperature plus intervention comments |
| phase transitions | PARTIAL | regime changes are visible, but exact named biological phases are not ground truth |

This is materially different from C-MAPSS/Milling because the desired state is not “less degradation”. The system can improve, stabilize, deteriorate, and partially recover while external conditions vary.

---

## 7. Smallest honest fourth-domain experiment

### System identity

Each raceway is one independent biological system: `algae-raceway-1`, `-2`, `-3`.

Shared environmental measurements remain shared context, not independent system evidence.

### Chronological checkpoint

Daily causal checkpoints (`day` as adapter chronology unit), with native-timestamp evidence included only when `time_num <= checkpoint`.

### Baseline construction

Do not define a single “healthy baseline” analogous to machinery. For a growing biological system that would encode the wrong semantics. Use a short initial history only to establish measurement scale/variance and trend readiness; do not define “zero change” as an ideal biological state.

### Candidate observation families (conceptual only)

- biomass growth / growth deceleration / biomass decline — from density;
- photosynthetic/physiological improvement or stress — PAM, with depth-aware evidence;
- nutrient depletion / replenishment — nitrate/phosphate;
- chemical-environment shift — pH/oxygen/DIC/salinity where supported;
- environmental stress/context — temperature/irradiance, explicitly contextual;
- intervention event — comments as contextual facts, not outcome evidence.

No numerical thresholds or impact magnitudes are justified by this audit.

### Signals (semantic candidates, not implemented)

A minimal ontology could eventually separate:

1. **biomass trajectory** — positive and negative movement allowed;
2. **physiological condition** — PAM-based, quality-controlled;
3. **resource availability** — nutrient state;
4. **environmental stress/context** — exogenous/shared context, possibly not part of the same health metric.

Keeping context separate is important: high irradiance should not mechanically mean biological deterioration.

### Metric

If a metric is used, it should express a broad **culture structural condition / viability** rather than “health = inverse degradation”. Its weighting would initially be `experimental: true` and should not be treated as biologically validated.

### Phase semantics

Do **not** initially hard-code `lag/exponential/stationary/death`. A safer POC phase vocabulary would describe observable structural regimes such as:

- insufficient evidence;
- developing/growing;
- stable/plateau-like;
- stressed/declining;
- recovering.

Even these semantics require experimental rules and should be tested against traces rather than claimed as ground truth.

### Direction of Travel

This is the highest-value part of the experiment. Direction should be genuinely bidirectional: improving/growing, stable, deteriorating/declining, and recovery after adverse movement must all be reachable without inventing counter-events solely to undo historical accumulation.

### Material changes

Candidate material changes should represent **regime transitions or sustained cross-family divergence**, not raw threshold crossings on a single variable. Examples: sustained biomass-growth deceleration with independent physiological stress; recovery from a prior stressed regime; divergence between biomass growth and photosynthetic condition.

### Evaluation methodology

Primary evaluation should be structural rather than classification accuracy:

- chronological correctness / no future leakage;
- raceway-specific trajectories despite shared environment;
- direction reversals where independent measurements support them;
- selective material changes rather than continuous alerting;
- evidence-family dependence accounting;
- stability under asynchronous/missing data;
- comparison of PENOCH state to withheld measurement families where possible;
- blinded human review in the future Visual Lab.

Every ontology numeric parameter introduced during implementation (trend window length, minimum observations, deltas, metric weights, phase conditions, direction thresholds, material-change conditions, staleness limits) must be marked `experimental: true` with explicit basis and model version.

---

## 8. Pre-registered outcome criteria

### Successful

- chronology is enforced causally;
- the frozen core supports positive, stable, adverse, and recovery trajectories without domain-specific core edits;
- the three raceways can diverge structurally despite shared environmental context;
- material changes are selective and explainable;
- asynchronous/missing variables do not get silently imputed into certainty;
- no result depends on future data or retrospective phase labels.

### Partially informative

- direction/regime behavior is useful but exact phase semantics cannot be defended;
- only some evidence families are sufficiently reliable;
- small n=3 prevents generalization but architecture behavior is still falsifiable.

### Inconclusive

- sampling sparsity makes causal trend evidence unstable;
- anomaly/missingness dominates meaningful signal;
- phase interpretation requires retrospective smoothing/future points;
- only circular evaluation is possible.

### Failed

- chronology cannot be reconstructed;
- PENOCH requires core changes merely to represent bidirectional biological state;
- temporary environmental perturbations are systematically misread as persistent biological structural change;
- the adapter must use future observations or outcome labels to produce apparently meaningful phases.

---

## 9. Informational value beyond C-MAPSS and Milling

C-MAPSS FD001–FD004 has already tested frozen-core robustness across operating conditions and fault-mode complexity in monotonic run-to-failure systems. Milling tested richer sensor evidence, transient/asymmetric signatures, evidence dependence, specificity, and adapter calibration failure.

The algae dataset adds genuinely new architectural pressure:

1. **bidirectional state semantics** — growth and recovery are first-class, not merely less degradation;
2. **asynchronous evidence fusion** — variables arrive on very different schedules;
3. **shared context vs system-local evidence** — environmental measurements are common to all raceways;
4. **known exogenous interventions** — water additions/heater failure provide contextual events;
5. **non-authoritative phases** — tests whether PENOCH can remain honest when no convenient benchmark label exists;
6. **biological divergence** — the same external environment can coexist with different physiological/biomass trajectories.

That is meaningful new information, not simply a new subject domain.

---

# Final decision

**Dataset suitable:** PARTIAL — suitable and high-value for a structural longitudinal experiment, unsuitable as a conventional labelled phase-classification benchmark.

**Strongest reason to use it:** it forces PENOCH to represent growth, stability, decline, reversal/recovery and asynchronous multi-family evidence under shared environmental forcing — behaviors not demonstrated by the mechanical degradation datasets.

**Strongest limitation:** only three raceways and no authoritative phase labels; exact biological phase accuracy cannot be honestly measured.

**Chronology verdict:** PASS WITH EXPLICIT CONTRACT. Native `time_num` makes chronology reconstructable; implementation must be event-time causal and staleness-aware, not array-order or future-interpolated.

**Ground-truth verdict:** LIMITED. Measurements are objective, but named growth phases are expectations/interpretations rather than supplied labels. Circular evaluation must be explicitly avoided.

**Genuinely new PENOCH property it can test:** bidirectional structural intelligence under asynchronous evidence — especially whether PENOCH can distinguish growth/stability/decline/recovery while separating shared environmental context from raceway-local biological evidence.

**Recommended experiment:** a three-raceway, daily-causal longitudinal run with separate biomass, physiology, resource and environmental-context evidence families; frozen PENOCH core; no authoritative phase labels; evaluate direction reversals, selective material changes, raceway divergence, asynchronous evidence handling, and blind human interpretability.

**IMPLEMENT NEXT:** YES — but only as a deliberately structural experiment, not a supervised algae-phase classifier.
