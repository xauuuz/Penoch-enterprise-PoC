# MetroPT3 — Evidence Preregistration (frozen before implementation)

**Status:** PREREGISTRATION FROZEN · no adapter · no PENOCH run · no Layer-C reveal  
**Dataset:** `metropt3-aircompressor`  
**Prior:** CHARACTERIZED (`artifacts/metropt3-characterization.md`)  
**Contract after:** EVIDENCE_PROPOSED  
**Actor:** `metropt3-preregistration-v1`  
**Machine copy:** `artifacts/metropt3-preregistration.json`

**Standing constraints:** PENOCH core, prior adapters/domains, frozen experiment artifacts, and historical results are untouched. No failure/maintenance chronology was read or used to set any rule or numeric below.

---

## 0. Experimental question (frozen)

Can frozen PENOCH generic logic, fed only ordinary APU telemetry under preregistered regime conditioning, express:

**normal operating cycles → persistent abnormal behavior → structural deterioration → genuine post-intervention stabilization/recovery**

without knowing when failures or maintenance occurred?

Success is **not** "an alert near a failure." Success requires beyond-age, beyond-regime, beyond-temperature information and disciplined recovery semantics.

---

## 1. Chronology / checkpoints (frozen)

### Selected policy: **Load-stable wall-clock buckets (5 min) with causal close**

| Element | Rule |
|---|---|
| Time base | `timestamp` absolute; row order must sort ascending; `row_index` **FORBIDDEN** as evidence |
| Checkpoint grid | Non-overlapping **5-minute** wall-clock buckets on `timestamp` |
| Bucket close | A checkpoint at bucket end time T may use only rows with `timestamp ≤ T` |
| Load class inside bucket | Classify each sample: `under_load` if `DV_eletric≥0.5`; else `off_or_offload` if `COMP≥0.5`; else `other` |
| Eligible analogue aggregate | For load-sensitive families, aggregate **only samples in the family's required load class** within the bucket; if class sample count &lt; `minSamplesInClass` → family silent (not zero) |
| Why not every 10 s row | Row-level noise and thermal lag would flood evidence; 5 min matches multi-sample persistence without being pure calendar age |
| Why not load-edge only | Edges alone miss sustained under-load delivery faults; pure edges also risk regime-transition false structure |
| Why 5 min (not 1 or 10) | ~30 samples/bucket at 10 s median Δt; long enough for within-bucket stability, short enough for multi-hour event texture; **chosen from sampling structure only**, not from any failure table |

**New information vs age:** A checkpoint carries regime-conditioned residuals relative to an early baseline **in the same load class**, not "day number" or step count. Two checkpoints with similar age but different load-class residuals are not equivalent.

### Gap handling (frozen)

| Gap size (Δt between consecutive rows) | Behavior |
|---|---|
| Δt ≤ 60 s | Normal; include in bucket |
| 60 s &lt; Δt ≤ 30 min | Soft gap: do not interpolate; bucket may still close if enough post-gap samples; mark provenance `soft_gap` |
| Δt &gt; 30 min | **Hard gap:** freeze open family episodes at last pre-gap checkpoint; emit **no new evidence** spanning the gap; post-gap buckets restart eligibility without carrying pre-gap z as continuous; provenance `hard_gap_break` |
| Interpolation | **Forbidden** across any gap |
| Empty bucket | No checkpoint / insufficient_data — never fabricate |

### Thermal lag (frozen interaction with checkpoints)

Oil-temperature family uses a **post-load exclusion**: samples within `thermalSettleBuckets` after a transition into under_load are ineligible for oil thermal **improvement or deterioration** promotion (context only). This is physical lag, not outcome tuning.

### Duplicate timestamps

If equal timestamps appear: keep last row in sort order; log count. (Profile saw none.)

---

## 2. Regime conditioning (frozen)

### Primary load class

| Class | Rule | Use |
|---|---|---|
| `under_load` | `DV_eletric ≥ 0.5` | Required for F1 (load pressure), F3 (motor under load), parts of F5 |
| `off_or_offload` | `COMP ≥ 0.5` and not under_load | Motor offload band; **not** a deterioration signal by itself |
| `other` | neither | Exclude from load-conditioned families |

**MPG:** Do **not** use as a separate conditioner or independent family input. Doc + data: MPG≈COMP (~99.6%). Using both is double-counting.

**Ordinary COMP/DV_eletric transitions:** Never emit structural evidence **because** the bit flipped. Transitions only change which baseline cell is active.

### Secondary conditioner

| Field | Role |
|---|---|
| `Towers` | Dryer sub-regime for F5 (separator/dryer) when enough samples per tower state |

### Forbidden as health labels

Load bits, LPS, Oil_level, Pressure_switch, Caudal_impulses must **not** alone create DETERIORATING / IMPROVING structural direction.

---

## 3. Evidence families (frozen)

All families: `signalDeltaAssigned: false` at preregistration. Structural impact text is interpretive intent only — **no numeric PENOCH deltas until adapter implementation commits experimental parameters once.**

### F1 — `load-pressure-delivery`

| Layer | Content |
|---|---|
| Raw | `TP2` (primary); `DV_pressure` optional support only if not double-promoted with F5 |
| Conditioning | **under_load only** |
| Measurable deviation | Bucket mean TP2 residual vs under_load baseline (early-window under_load distribution): z or robust z |
| Persistence | Adverse residual for ≥ `persistBuckets` consecutive **eligible** under_load buckets |
| Recovery semantics | See §5 — needs sustained return within band under under_load |
| Interpretation | Impaired compressor discharge delivery under commanded load |
| Independence | Primary pneumatic delivery family |

### F2 — `panel-reservoir-tracking`

| Layer | Content |
|---|---|
| Raw | `Reservoirs − TP3` (derived at t from allowed measurements only) |
| Conditioning | All load classes (doc: should track regardless); still no gap interpolation |
| Measurable deviation | \|Res−TP3\| excess vs baseline tight distribution (char: median ~0, p95 ~0.004 bar) |
| Persistence | ≥ `persistBuckets` eligible buckets |
| Interpretation | Panel/reservoir pneumatic disagreement |
| Independence | **Orthogonal** to F1 load-bimodal TP2 level; agreement metric not load delivery level |

### F3 — `motor-load-current`

| Layer | Content |
|---|---|
| Raw | `Motor_current` |
| Conditioning | Separate baselines for `under_load` and `off_or_offload` |
| Measurable deviation | Residual vs class band (doc ~7A load / ~4A offload; telemetry means ~5.7 / ~1.3 — use **empirical class baseline**, not doc constants as hard cuts) |
| Persistence | ≥ `persistBuckets` in-class |
| Interpretation | Electrical effort mismatch for commanded mechanical state |
| Independence | Electrical family; may **co-promote** with F1 but counts as one electrical vote |

### F4 — `oil-thermal`

| Layer | Content |
|---|---|
| Raw | `Oil_temperature` |
| Conditioning | Load class + **thermal settle exclusion** after load-on |
| Measurable deviation | In-class residual vs baseline; slow drift |
| Persistence | ≥ `persistBucketsThermal` (longer than F1 — thermal inertia) |
| Interpretation | Thermal stress beyond load-explained heat |
| Independence | Thermal vote; **temperature-only baseline** must not equal full PENOCH if F1/F2/F3 silent |

### F5 — `separator-dryer-path`

| Layer | Content |
|---|---|
| Raw | `H1`, `DV_pressure` |
| Conditioning | Load class + `Towers` when countable |
| Measurable deviation | In-cell residual of H1 and/or DV_pressure |
| Persistence | ≥ `persistBuckets` |
| Interpretation | Separator/dryer path abnormal pressure behavior |
| Dependence | Shares pneumatic plant with F1; **F5 + F1 same-bucket adverse counts as one pneumatic cluster** for promotion unless H1/DV pattern diverges from TP2 delivery story (provenance must mark `pneumatic_cluster`) |

### F6 — `protection-context` (context family, **non-structural alone**)

| Layer | Content |
|---|---|
| Raw | `LPS` (primary); `Oil_level`, `Pressure_switch`, `Caudal_impulses` secondary |
| Conditioning | Rate within wall-clock windows; **no** SoH label |
| Measurable deviation | LPS active rate above baseline rarity; Oil_level **not** used as deterioration trigger given ~90% active anomaly |
| Persistence | Elevated LPS rate over ≥ `persistBuckets` |
| Interpretation | **Context only** — may support promotion confidence, **delta contribution 0** unless later human approval changes this after separate review |
| Oil_level | **Unresolved semantics preserved:** doc "below expected" vs ~90% active → **cannot** drive structural evidence |
| Caudal_impulses | Binary in CSV; flow-presence context only; no rate reconstruction without clearer encoding |
| Pressure_switch | Near-constant active (~99%); **ignore** for promotion |

### Correlated / non-independent pairs (do not double-count)

| Pair | Rule |
|---|---|
| COMP ↔ MPG | MPG unused in evidence inputs |
| COMP ↔ DV_eletric | Conditioners only, not evidence sources |
| F1 TP2 ↔ F5 DV_pressure/H1 | Pneumatic cluster = single cluster vote |
| F4 alone | Insufficient for structural DETERIORATING without second non-thermal family |
| F6 alone | Never structural |

---

## 4. Cross-family structural promotion (frozen)

### Ordinary deviation → family episode

Eligible bucket residual exceeds `zEnter` (adverse direction) for the family-specific metric, with min samples, not in settle exclusion, not gap-broken mid-episode without reset rules.

### Episode → **structural** candidate (Y-style promotion)

Promote **structural deterioration** only if **all** hold:

1. **Multi-family:** ≥ `yMinFamilies` **independent** family votes adverse within a span of `ySpanBuckets` consecutive checkpoints (independent = not the same pneumatic cluster double-count; F6 does not count).  
2. **Persistence:** Each voting family met its persist rule.  
3. **Thermal veto:** F4-only or temperature-dominated sets cannot promote if non-thermal votes &lt; `yMinFamilies − 0` → explicitly: need ≥1 non-thermal independent family when F4 is a vote; if only F4, **no promote**.  
4. **Regime veto:** Promotion window must not be composed solely of buckets whose only change is load-class flip without residual magnitude.  
5. **Gap veto:** No promotion that requires bridging a hard gap.  

### Material / new evidence vs persistence

| Concept | Rule |
|---|---|
| Persistent condition | Same promoted block continues; **cooldown** `cooldownBuckets` before another promote from same cluster |
| New material evidence | Requires rearm after `rearmQuietBuckets` without adverse promote, **or** a new independent family joining, **or** hard-gap break then fresh multi-family meet |
| Stacking ban | Multiple daily/bucket checkpoints must **not** mint unbounded independent structural events from one unbroken condition (adapter-level; core untouched) |

### Isolated pressure excursions / spikes

Single-bucket spike: family may note excursion; **no** promote without persistence. Winsorize or cap extreme single-sample influence inside bucket aggregate (`spikeCapZ`).

---

## 5. Recovery semantics (frozen) — central MetroPT3 test

### Does **NOT** count as structural recovery / IMPROVING

- Compressor off or offload period alone  
- Oil cooling after load-off alone  
- Single bucket back in band  
- Hard/soft gap then resume  
- Regime flip without in-class normalization  
- LPS clear alone  
- Thermal settle period looking "better"  

### Temporary normalization

In-class residuals return inside `zExit` for &lt; `recoverPersistBuckets` or only one family — log `temporary_normalization`, **no** structural IMPROVING promote.

### Stabilization

≥ `recoverPersistBuckets` eligible buckets with **no** adverse family episode and no open promoted deterioration block — phase may move toward stable **without** claiming "repair," if prior structural adverse existed and faded under the multi-family clear rule below.

### Genuine structural improvement / recovery (strict)

Promote structural **IMPROVING** / recovery only if:

1. A prior structural deterioration block was open (or recently open within `recoverLookbackBuckets`); **and**  
2. ≥ `yMinFamilies` independent families that participated in deterioration now show in-class residuals inside band for ≥ `recoverPersistBuckets` consecutive **comparable** load-class buckets; **and**  
3. F4 not the sole "improvement" signal while F1/F2/F3 still adverse; **and**  
4. Not explained solely by offload/cooling (must include under_load-comparable evidence if deterioration was load-conditioned); **and**  
5. No hard-gap cheating (post-gap improvement requires full persist after gap, not credit for missing adverse data).

This definition is **telemetry-only** and does not reference maintenance dates. After reveal, evaluation asks whether such recovery aligns with maintenance — it must not be tuned to them now.

---

## 6. Context fields (frozen)

| Field | Use |
|---|---|
| LPS | Context rate only; rare; may annotate confidence, not solo SoH |
| Pressure_switch | Ignore for promotion (~99% active) |
| Oil_level | **Uncertainty preserved** — no structural trigger; optional descriptive context only |
| Caudal_impulses | Flow-presence context; no structural trigger |

---

## 7. Baselines / anti-cheat (pre-reveal)

After frozen run + Layer C reveal only:

| Baseline | Definition | PENOCH must beat to claim non-triviality |
|---|---|---|
| Age-only | Monotone function of elapsed time / checkpoint index | Adverse timing and integrity trajectory more aligned with later-revealed events than pure age ordering |
| Regime-only | Alerts on COMP/DV_eletric transition rate or class sojourn | Near-zero correlation of structural promotes with mere switch counts |
| Temperature-only | Oil_temperature residual threshold alone | Full multi-family run not reducible to F4 |
| Single-family | Best of F1..F5 alone | Cross-family promotion adds precision/recall discipline vs single-family spam |

---

## 8. Evaluation firewall

| Layer | Content | Adapter? | Eval? |
|---|---|---|---|
| **A** | Ordinary telemetry (analogue + digital + timestamp) | YES | YES |
| **B** | This preregistration / domain interpretation | YES (as rules) | YES |
| **C** | Failure + maintenance chronology (PDF table / reports) | **NO** | YES post-hash only |

- Layer C must not set thresholds, families, checkpoints, persistence, weights, or phase cuts.  
- Eval tooling consuming C is a **separate** post-freeze path (pattern: battery RW9 freeze-then-eval).  
- Runtime assert: no failure-table strings/dates in adapter inputs.

---

## 9. Evaluation questions (pre-reveal)

1. Does adverse structural Direction appear **before** documented failures (when C revealed)?  
2. Does adverse state **persist** under comparable load rather than only at regime switches?  
3. Beyond **age-only**?  
4. Beyond **temperature-only**?  
5. Beyond **regime-only**?  
6. Are material/structural promotes meaningfully associated with later-revealed events without being defined by them?  
7. After documented maintenance, does PENOCH show **genuine recovery** only where §5 telemetry rules fire?  
8. Does it **avoid** recovery from ordinary offload/cooling?  
9. Where data permits, distinguish successful intervention vs recurrence (adverse returns under load after §5 clear)?  
10. Any evidence of Layer C leakage into the frozen run?

---

## 10. Outcome classes (predefined)

### SUCCESS
Structural adverse beyond age/regime/temperature; persists under load conditioning; recovery only under §5; no leakage; no post-reveal tuning; N=1 APU limitation stated.

### PARTIALLY INFORMATIVE
Some beyond-trivial adverse detection but weak recovery discrimination, or pneumatic-cluster dependence limits independence, or sparse under_load samples reduce power.

### INCONCLUSIVE
Outputs track age or regime, or cannot separate thermal from multi-family structure, or too few promotes for judgment.

### FAILED (mandatory triggers)
- Outcome leakage into adapter/run  
- Post-reveal tuning  
- Direction dominated by age  
- Direction dominated by regime switching  
- Temperature alone explains result  
- False recovery from offload/cooling/gaps  
- Unbounded evidence stacking of one condition  
- Core modification demanded to "pass" MetroPT3  

---

## 11. Experimental parameter table (frozen pre-reveal)

Every parameter: `experimental: true`. Basis = sampling/physics/docs/characterization **without** Layer C.

| Parameter | Value | Purpose | Pre-reveal basis |
|---|---|---|---|
| checkpointBucketSec | 300 | Wall-clock bucket length | ~30 samples at 10 s median; thermal/load texture |
| minSamplesInClass | 5 | Min in-class samples/bucket | Avoid tiny-bucket noise (~50 s minimum mass) |
| baselineBuckets | 2016 | Early baseline length (~7 days of 5 min buckets) | Long enough for load-class stats; short vs full span |
| zEnter | 2.0 | Family episode enter | Conventional robust threshold; not failure-tuned |
| zExit | 1.0 | Episode clear / in-band | Hysteresis vs zEnter |
| spikeCapZ | 6.0 | Cap single-sample influence in bucket | Spike protection |
| persistBuckets | 6 | Non-thermal family persist (~30 min) | Multiple buckets &gt; one excursion |
| persistBucketsThermal | 12 | F4 persist (~60 min) | Thermal inertia longer than pneumatic |
| thermalSettleBuckets | 3 | Post load-on exclusion for F4 (~15 min) | Oil lag after load |
| yMinFamilies | 2 | Independent families to promote | Cross-family discipline |
| ySpanBuckets | 12 | Span to gather votes (~60 min) | Persistent multi-family window |
| cooldownBuckets | 36 | Min between promotes same cluster (~3 h) | Anti-stacking |
| rearmQuietBuckets | 72 | Quiet period before re-promote (~6 h) | New material vs persistence |
| recoverPersistBuckets | 12 | In-band buckets for recovery (~60 min) | Strict recovery |
| recoverLookbackBuckets | 576 | Prior deterioration lookback (~48 h) | Link recovery to prior adverse |
| hardGapSec | 1800 | Hard gap threshold (30 min) | Multi-hour gaps exist; 30 min breaks continuity |
| softGapSec | 60 | Soft gap mark | Above normal 10 s cadence |
| pneumaticClusterIds | [F1,F5] | Double-count guard | Shared pneumatic plant |

**signalDelta / metric weights / phase cuts:** **unassigned** at preregistration (`signalDeltaAssigned: false`). Implementation may set each once with `experimental: true` **before** Layer C reveal, recorded in freeze artifact — still not tuned to failures.

---

## Compact FROZEN CONTRACT

- **Allowed (A):** timestamp, TP2, TP3, H1, DV_pressure, Reservoirs, Oil_temperature, Motor_current, COMP, DV_eletric, Towers, LPS, Pressure_switch, Oil_level, Caudal_impulses  
- **Forbidden:** row_index; Layer C; MPG as evidence input; failure dates  
- **Checkpoint:** 5 min causal buckets; hard gap &gt;30 min breaks episodes  
- **Families:** F1–F6 as above  
- **Promote:** ≥2 independent families, persist, thermal veto, gap veto, anti-stack  
- **Recover:** strict multi-family in-class normalization; no offload/cool/gap false recovery  
- **Eval:** freeze run hash → then Layer C questions §9; baselines §7; outcomes §10  
- **Core-change:** poor result ≠ core change; document only  

---

## Unresolved risks

1. Oil_level ~90% active still unexplained — excluded from structural triggers.  
2. CSV 10 s vs doc 1 Hz — short pneumatic events undersampled.  
3. Minority COMP/DV joints (`other`) reduce power.  
4. F1/F5 pneumatic dependence may limit "independent" vote diversity.  
5. N=1 APU system.  
6. Under_load is only ~16% of rows — eligible buckets sparse.  
7. No generic core issue identified at preregistration.

---

## Lifecycle

| | |
|---|---|
| Before | CHARACTERIZED |
| After | **EVIDENCE_PROPOSED** |

## PREREGISTRATION FROZEN: **YES**

## READY FOR ONE IMPLEMENTATION + FROZEN RUN: **YES**

(Implementation must follow this contract only; one freeze; Layer C only after run hash.)

**STOP.** No failure/maintenance reveal. No adapter implementation in this task.
