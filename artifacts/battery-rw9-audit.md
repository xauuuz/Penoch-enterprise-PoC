# Battery RW9 First-Pass Audit & Experiment Design

**Status:** AUDIT / TEST DESIGN ONLY — no adapter, domain, observations, signals, metrics, thresholds, deltas, or core changes.
**File:** `D:\Orsyn_POC\DATA_TEST4\RW9_steps.csv` (step-level CSV prepared from NASA battery dataset; Visual Lab untouched)
**Full-file scan:** every row processed (not a sample).
**Companion file present:** `DATA_TEST4/RW9_measurements.csv.gz` (raw measurement traces — NOT required for this audit; step table carries step aggregates).

---

## 1. Direct verification of RW9_steps.csv

### 1.1 Shape and columns

| Property | Value |
|---|---|
| Data rows | **113,578** (+1 header) |
| Columns | **25** |
| Types | `step_index`(num/int), `type`(`C`/`D`/`R` str), `comment`(str), `date`(str `%d-%b-%Y %H:%M:%S`; one date-only cell), start/end/duration_seconds(num), sample_count(int), voltage_min/max/mean/start/end(num), current_min/max/mean/start/end(num), temperature_min/max/mean/start/end(num), approx_abs_ah, approx_signed_ah(num) |

### 1.2 Chronology integrity

| Check | Result |
|---|---|
| `step_index` range | **1 … 113,578**, complete |
| Non-integer / duplicates | **0 / 0** |
| Strictly increasing as read | **YES** |
| Gaps vs `+1` | **0** |
| Duplicate full rows | **0** |
| `end − start == duration_seconds` | matches on **all** rows (0 mismatches >1% dev) |
| Date strings parseable | **113,577 / 113,578** — step_index **38676** (`R`, date-only `"09-Mar-2014"`, no time-of-day). Neighbors si 38675/38676/38677 bracket it via `start_seconds` (5325416.5 → 5325716.5 → 5325716.8) so chronology remains unambiguous |
| Calendar ordering monotonic | **YES** (0 non-monotonic dates by parsed timestamp where parseable) |
| Wall-clock span | **≈146.83 days** (06-Jan-2014 → 02-Jun-2014) |
| Rest between consecutive steps | no negative and no >7-day gap after any previous end (**0**) |

**Chronology verdict:** dual representation exists — ordinal `step_index` AND absolute calendar time via `date`; internal seconds confirm `duration`. Ordering is unambiguous and reconstruction-safe. The single partial date cell is handled by neighbor/seconds context without interpolation.

### 1.3 Type distribution (`type`)

| type | count | share |
|---|---|---|
| C (charge) | 28,313 | 24.93% |
| D (discharge) | 28,487 | 25.08% |
| R (rest) | 56,778 | 49.99% |

Dominant comment triplets: `RDR` (28,444), `RCR` (28,242) — the protocol interleaves rests around nearly every micro-step. Longer distinctive regimes:

| Comment family | n |
|---|---|
| charge (random walk) | 28,119 |
| discharge (random walk) | 28,221 |
| rest (random walk) | 56,342 |
| pulsed load (discharge/rest) | 184 / 184 |
| pulsed charge (charge/rest) | 114 / 114 |
| **reference charge** | **80** |
| **reference discharge** | **80** |
| rest post reference C/D | 54 / 54 |
| low current discharge @0.04A | 2 |

**Experiment shape:** 80 periodic **reference cycles** embedded in a long random-walk stress sequence; references repeat every ≈3,020–3,030 steps (head gaps: 2, 3028, 2, 3024, 2, 3028 …). This is a single battery driven through an aggressive duty cycle with periodic identically-controlled calibration tests.

### 1.4 Missingness, zeros, degenerate rows

| Item | Result |
|---|---|
| Numeric missing cells | none beyond blank-text conversion (all numeric fields populated on all rows) |
| **Zero-duration steps** | **10,315** (C 5,685, D 4,629, R 1) — one-row micro steps in the random walk (median C/D duration ≈72–75 s anyway) |
| Zero-current steps | R by construction (all current stats exactly 0); rare zero-current D steps belong to pulse tails |
| `approx_*_ah == 0` steps | most micro steps move tiny charge (median |Ah| ≈0.063 per step) |

### 1.5 Voltage / Current / Temperature ranges & anomalies

| Statistic | C | D | R |
|---|---|---|---|
| v_mean min→max | 3.566→4.663 | 2.793→4.078 | 3.226→4.217 |
| i_mean range | −4.618…−0.024 A | +0.040…+4.797 A | exactly 0 A |
| t_mean range | 21.09→45.10 °C | 22.02→46.15 °C | 20.07→46.59 °C |
| t_max peak | 46.59 °C | 46.15 °C | 46.59 °C |

Anomalies / notable behavior (measured, not assumed):
- **1 extreme over-voltage step**: si **79975** (`charge (random walk)`) `voltage_max=4.663 V` (nominal Li-ion ceiling here is 4.2 V). Isolated excursions >4.25 V occur on 3,061 C steps total (most mild 4.2–4.3 class; worth defensive handling rather than silent inclusion).
- **No under-voltage below 2.5 V** anywhere (floor 2.793 V).
- **Thermal excursions >45 °C**: 24 steps, e.g., first cluster si≈17918–17920 (46.59 °C), later clusters si≈92–98k. Late-life rest-block means rise ≈35→39.9 °C across the timeline (ambient/heat soak context, rising trend observable causally).
- Two very long **0.04 A slow discharges** (127 ks / 158 ks ≈ 35–44 h) at si≈37.6k and 92.4k.
- Latest reference charges take progressively **longer** (25.6 ks → 31.1 ks, si 101.5k→113.6k): slower full-charges late in life — measurable, causal, plausibly aging-linked but that link must stay interpretive (Layer B).

### 1.6 Ah-related fields — meaning supportable from data

| Field | Supportable meaning |
|---|---|
| `approx_abs_ah` | absolute per-step charge throughput magnitude from integrated current×time (positive always) |
| `approx_signed_ah` | **signed** per-step throughput: **negative on C**, **positive on D** (charge stored / delivered), ≈0 on R. Max magnitudes ±2.098–2.099 Ah align exactly with early reference cycle capacity ⇒ integration is credible at step level |
| Limits | no direct SoH field, no internal-resistance column, no impedance spectroscopy, no explicit EOL flag exist in this CSV |

Cross-checks validating Ah semantics: max positive D value equals max |negative C| value (≈2.10) and appears on the **first reference discharge** (2.0977389); 0.04 A × long durations produce plausible large Ah delivery; rest steps are zero by construction.

---

## 2. Experiment chronology reconstruction

- Primary longitudinal index: **`step_index`** (1…113,578). Every row is one protocol micro-step OR a long special test (reference/pulse/slow-discharge).
- **Longitudinal history = strictly ordered alternating C/D/R micro-phases** with **periodically inserted identical reference cycles** (C_ref, R, D_ref, R) every ≈3k steps.
- Secondary chronology confirmed useful: `date` gives wall-clock days since 2014-01-06 (Δ≈147 d); `start_seconds`/`end_seconds` give elapsed protocol time (max end ≈12.71 Ms ≈147.1 d) and agree with `date` differences on every ordered pair checked; `duration_seconds == end−start` everywhere. `sample_count` correlates with duration but is the *measurement-count* attribute, not a second clock.

### Leakage-safe rule (design contract — not implemented)

> At checkpoint step t (or checkpoint day T): state/evidence may use ONLY rows with `step_index <= t` (equivalently steps fully ended before clock T: `end_seconds <= T`). Reference-discharge results AFTER the checkpoint may never inform earlier states. No centered smoothing crossing t; no global-per-run statistics (e.g., lifetime z-scores); no EOL flags; no future reference capacities; no look-ahead aggregation over the next random-walk window.

Checkpoint recommendation for a future adapter: **per completed special step** (ref cycle boundaries as anchor checkpoints) plus optional daily stride for ambient context; both satisfy the rule. Native timestamps kept; staleness carried explicitly (random-walk sits between refs).

---

## 3. Behavior characterization (objective, no degradation assumption)

Measured longitudinal patterns (from full-data block means, ~21 equal blocks per type):

| Observable | Trajectory observed |
|---|---|
| D voltage_mean blocks | **persistent decrease** 3.411 → ≈3.27 (with wiggles; last block rebound 3.343 mixes final short reference) |
| C voltage_mean blocks | persistent **increase** 4.027 → ≈4.168 |
| Reference-charge duration | strong increase late (25.6→31.1 ks) — regime persistence is real |
| Current levels (D) | multi-level random walk: dominant 1.50/2.25/0.75/3.00/3.75/4.50 A classes ⇒ **repeated operating regimes inside one unit** |
| Rest voltage_mean | non-monotone drift 3.711→3.738 peak →回落 3.70 late (reversal then change) |
| Temperature | stable-ish mid-run, later blocks rise to ≈39.9 °C; isolated spikes >45 °C (thermal excursions detectable separately) |
| Step-delivered Ah (D) | wide-range random throughput; early high-throughput deliveries shrink with time on equal-current steps ⇒ causal hint (interpretive layer decides) |
| Stability vs reversal | rest-voltage reversal visible; D-mean voltage dips then partially recovers within blocks — **transient reversals exist and must not be auto-labeled “healing”** |
| Regime differences C/D/R | clean separation: C i<0 & higher V; D i>0 & lower V; R i==0 (structural classifier available causally from row itself, no learning needed) |

Explicitly **not** inferred here: that voltage/Ah drift equals “battery degradation”. The measured facts stop at persistent directional changes + reversals + thermal events + protocol regimes.

---

## 4. Candidate causal evidence table

| Candidate evidence | Source fields | Observable at t? | Future data required? | Evaluation leakage risk | Support |
|---|---|---|---|---|---|
| Discharge voltage level shift on same-current steps | voltage_mean/min/end, current_mean | YES (rows ≤ t) | NO | Low (if currents matched within-window only) | Strong (block trend) |
| Charge voltage rise / slowed full-charge | voltage_max/mean, duration on C | YES | NO | Low | Strong |
| Reference charge duration growth | duration_seconds, comment=`reference charge` | YES (after that ref completes) | NO — but using NEXT ref to define “growth” would leak | Medium if user compares to future refs | Strong |
| Delivered Ah shrinkage at fixed current | approx_signed_ah ∩ current-class | YES | NO | Low | Moderate-strong |
| Throughput accumulation (duty stress) | Σ approx_abs_ah ≤ t | YES | NO | None (monotone bookkeeping) | Strong |
| Thermal excursion | temperature_max > hysteresis class | YES | NO | None | Strong (but context, not biology-equivalent) |
| Rest-voltage reversal | voltage_start/end on R | YES | NO | Low | Moderate |
| Protocol regime identity | type/comment | YES (row itself) | NO | None (classifier input) | Trivially strong |
| Full-charge tail elongation | (end_time_of_C − reach_vmaxproxy) needs ref internals ⇒ step-level only via duration | PARTIAL (step aggregates only) | Some definitions need measurement trace | Medium | Weak-moderate at step level |
| Capacity of a reference cycle | approx_signed_ah on D-ref | YES **after that D completes** | NO for its own step | HIGH if used as evidence AND GT — see §5 | Exact numeric |

No PENOCH deltas or thresholds assigned here (deliberate).

---

## 5. Ground truth & leakage partitioning

**The defensible independent ground truth: the reference-discharge capacity trajectory.**
- 80 identical protocol tests (comment=`reference discharge`) yield per-test delivered Ah: first ≈**2.0977 Ah → last ≈0.7502 Ah** (100%→35.8% of initial). Crossings: <90% at ref #9, <80% #15, <70% #21, <60% #35, <50% #61, <40% #73. Path shows wiggles/temporary plateaus (e.g., ref13–14 near-flat 81.7%, small upticks like 83.8→84.3 between adjacent early refs? measured), and late slope shallowing — genuine material for testing “temporary recovery vs real health recovery”.
- Why it qualifies: produced by a distinct, controlled sub-protocol (low-rate full discharge), numerically self-consistent (first value equals step-Ah ceiling of all C/D), and semantically external to random-walk operational behavior an adapter would read.
- Residual caveat kept honest: `approx_signed_ah` integrates the same current channel used operationally; independence is by **protocol isolation**, not by different instrumentation. Also it is still a derived quantity from measurements, so “genuinely independent” is conditional (state plainly: it is the best available GT, not a certificate).
- **EOL:** no authoritative flag exists. Common threshold constructs (e.g., 70%/80% fade lines) are **retrospective labels we can derive**, evaluation-only.

Partition for any future implementation:

| Layer | Contents |
|---|---|
| **A. Adapter evidence (allowed)** | random-walk + pulse C/D/R aggregates (V/I/T/Ah/duration/sample_count), regime labels, throughput sums, thermal excursions, ref-cycle *completion events* and their duration/voltage/timing metadata up to t |
| **B. Context/regime info** | current-level classes, rest interleaving position, step position in ref gap, ambient temperature trend |
| **C. Evaluation-only** | `approx_signed_ah` of `reference discharge` steps (the 80-point capacity curve), percentage-fade curves, threshold-crossing ref indices (90/80/70…%), EOL-style retrospective marks |
| **D. Retrospective labels derivable** | per-ref fade %, first-cross indices, EOL indicator at chosen cut (evaluation-time construction) |

**Non-circularity constraint:** a future adapter MAY read reference-cycle *timing/context* metadata (when/how long charges took) but MUST NOT consume a reference-discharge's own delivered-Ah as PENOCH evidence if the same quantity is the scoring target. If designers prefer capacity-based evidence too, then evaluation must move to held-out alternative metrics (e.g., late-ref voltage signature comparison) — but the simple honest design is: evidence = operational behavior; GT = ref capacity.

---

## 6. Does RW9 add new information vs existing domains?

| New-testing property | C-MAPSS FD001–04 | Milling | Algae | **RW9** |
|---|---|---|---|---|
| Many systems | 100–260 engines | 16 tools | 3 raceways | **1 system (N=1!)** |
| Long-horizon deterioration with quasi-GT | yes (RUL) | yes (VB labels) | **NO GT** | **yes (capacity curve)** |
| Repeated regimes within one unit | partial (OC mixed across units) | fixed cutting regimes per run | daily env shared | **YES — strongest here** (multi-current random walk, repeated thousands of times) |
| Alternating 3-phase operating grammar (C/D/R) | no | no | partial (day/night env) | **YES native** |
| Regime-conditioned evidence (same-system contrasts) | weak | weak | weak | **YES** |
| Temporary recovery vs true recovery disambiguation | RUL degrades monotonically | wear monotonic | unlabelled (weak) | **YES — capacity wiggle + reversal cases** |
| Thermal excursion as separate context axis | temp channels exist | yes | yes (env) | **yes + specific >45° events** |
| Bidirectional Direction semantics novelty | already tested via algae | — | already tested | extends it into technical-health domain |

Genuinely new capability unlocked by RW9: **single-system, regime-aware, long-horizon structural tracking with an embedded quasi-independent calibration truth**, i.e., testing whether PENOCH can track ONE asset faithfully across many repeated regimes instead of borrowing statistical strength from fleets.
Main trade-off: N=1 engine ⇒ no fleet variability; every pattern lives or dies on within-unit methodology.

---

## 7. Smallest honest PENOCH battery experiment (proposal — nothing implemented)

### System identity
- **One** systemId: `battery-rw9` (N=1 acknowledged as limitation).

### Checkpoints
- Primary: **per completed reference charge** (80 anchors) — durable, uniform spacing; optionally secondary weekly clock stride for context. All evidence gated by `step_index <= t` / `end_seconds <= t`.

### Baseline strategy
- First k completed reference cycles only (experimental flag k) to set expectations for V-levels per current-class and charge duration; frozen thereafter; no running-window re-baselining (leakage hygiene).

### Candidate observation families (evidence families kept separate)
1. **Electrical-behavior deviation** (regime-conditioned): same-current-class discharge voltage departures from baseline envelope (family `electrical`).
2. **Energy-delivery behavior**: delivered Ah shrinkage at matched current classes (family `throughput`) — aggregate level, NOT the ref-discharge Ah itself (non-circularity §5).
3. **Charge-mechanics change**: reference-charge duration growth / voltage-rise pattern shifts (family `charging`).
4. **Thermal-context events**: temperature excursions beyond class envelope (family `thermal`); context-weighted, potentially non-structural.
5. **Protocol-position context**: which regime/ref-gap segment a step belongs to (pure context tagging, zero impact like algae env notice).

### Possible signals (conceptual only)
- `signal_technical_health_tendency` (bidirectional, integrates family 1–3 evidence both polarities)
- `signal_thermal_context_flag` (quasi-non-structural, mirrors algae env pattern) — all parameters `experimental: true`

### Possible metrics
- Single composite (e.g., culture-analogous “asset standing”) mixing the above (weights experimental) — orientation POSITIVE so deterioration lowers it.

### Phase semantics (proposed ids, thresholds unassigned/experimental)
- `healthy_reference` / `aging` / `degraded_late` / default `establishing` — matching RW9’s actual fade (crossings at refs 9/15/21/…) once GT validated externally; **no claim** these map automatically.

### Direction of Travel interpretation
- Bidirectional supported inherently; expected reading: mostly deterioration drift with **small upward episodes** — evaluates whether PENOCH flags them as **contextual rebounds vs structural recovery** correctly (honesty check pre-registered).

### Material-change semantics
- Edge-triggered on composite breaches + phase transitions; thermal family at most INFO/WARNING, never drives structural CRITICAL alone (mirror algae-shared-env discipline).

### Evaluation methodology (process + GT-lite, no accuracy theater)
1. Process metrics (mandatory): chronology integrity tests; no-future-leakage tests; UNKNOWN rates; determinism; asymmetry between electrical vs thermal attribution.
2. GT-lite comparisons (post-hoc only): rank-correlation style narrative between composite trend and 80-pt capacity fade curve; cross-check direction epochs against known fade phases (<90/<80/<70/<60/<50/%). Because evidence may legitimately include ref-completion timing (layer B), but never ref-capacity (layer C), correlation≠circularity.
3. Raceway-analog checks N/A (N=1): instead, **regime-conditioned replication** replaces cross-system validation (same patterns must hold within several distinct current classes — an internal consistency substitute).

### Strict layers maintained
- measured evidence (step CSV fields, protocol position) → battery-domain interpretation (families/signals/metrics/phases) → generic PENOCH logic (untouched).

### Parameters needing `experimental: true` at implementation time
Everything numeric: baseline k, current-class envelopes, Δ-thresholds, cooldown lengths, weights, phase cuts, thermal hysteresis, direction thresholds. **None assigned here.**

---

## 8. Pre-registered failure criteria (before any implementation)

### SUCCESS
- Chronology/leakage tests pass with shuffled-input rejection;\n- Evidence families fire bidirectionally with fatigue-consistent asymmetry (mostly negative drift, occasional positive);
- Composite track correlates narratively with capacity fade milestones WITHOUT ever consuming ref-Ah as evidence;
- Thermal events flagged as context, NOT structural;
- Regime-conditioned consistency holds in ≥3 current classes;
- Core hashes unchanged (38/38).

### PARTIALLY INFORMATIVE
- Operational signals fire but only faint alignment with capacity phases;
- Thermal/electrical separation imperfect but auditable;
- Charge-duration family adds little beyond electrical family.

### INCONCLUSIVE
- Signals dominated by protocol randomness (same-class noise overwhelms trend) at chosen granularity, and the failure doesn't resolve under a *pre-declared* coarsening rule — cannot diagnose regime confounding confidently either way.

### FAILED
- **Circularity**: adapter consumes `reference discharge` capacity (or quantities mathematically equivalent to it) while claiming capacity-curve validation;
- **Regime confounding**: apparent change replicates equally well as pure protocol mix-shift (e.g., more high-current steps later) and no regime-conditioned control separates them;
- **Chronology leakage**: any future reference result influences prior state, or centered windows appear;
- **Evidence merely tracks C/D/R identity** (a fancy re-encoding of the classifier available from `type`) rather than within-regime behavioral drift;
- **Insufficient independent GT acknowledged late**: discovering mid-experiment that no usable capacity signal exists without becoming evidence itself — abort rather than rationalize.

---

## Appendix A — Key numbers reproduced

- Rows 113,578 · cols 25 · types C/D/R = 28,313/28,487/56,778
- refs = 80 pairs, gaps ≈3,020–3,030 steps apart
- capacity first 2.0977 → last 0.7502 Ah (35.8%) · crossings ref#: 9(<90%), 15(<80%), 21(<70%), 35(<60%), 61(<50%), 73(<40%)
- overvoltage step si 79975 (4.663 V) · 3,061 C steps with vmax>4.25 V
- thermal >45 °C steps: 24 (first cluster ~si 17.9k, last cluster ~si 98.5k)
- zero-duration rows 10,315 (C 5,685, D 4,629, R 1)
- 1 malformed date (si 38676 "09-Mar-2014", sandwiched cleanly by neighbors)

## Appendix B — Audit working files

- `tools/_rw9_audit.py`, `artifacts/_rw9_audit.log`, `artifacts/_rw9_audit_full.json`
- `tools/_rw9_followup.py`, `artifacts/_rw9_audit_followup.json`

## Appendix C — Integrity

- PENOCH core untouched; Milling/C-MAPSS/Algae/SEUS untouched
- No adapter/domain code written for battery
- No tuning loop executed
