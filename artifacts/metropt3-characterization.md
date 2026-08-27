# MetroPT3 CHARACTERIZATION

**Status:** CHARACTERIZED · no adapter · no PENOCH run · no evaluation reveal  
**Contract:** `visual-console/data/adaptation/metropt3-aircompressor.json`  
**Machine report:** `artifacts/metropt3-characterization.json`  
**Supporting stats:** `artifacts/_metropt3_char_stats.json` (no failure-window slicing)

**Lifecycle:** MAPPED → **CHARACTERIZED**

Standing constraints honored: PENOCH core untouched; prior adapters/domains/results untouched; no experimental numerics (deltas/weights/phase cuts) assigned.

---

## Documentation used

| Source | Portion used |
|---|---|
| `DATA_TEST5/Data Description_Metro.pdf` | Dataset abstract, collection context (APU on metro train), Attribute Information for analogue sensors 1–7 and digital sensors 8–15, motor-current band notes, normal operating-state descriptions (load / offload / off) |
| Full-file CSV profile | 1,516,948 rows, sampling/gaps, cardinalities |
| Regime-conditioned telemetry scan | Load-class means/stds, COMP×DV_eletric joints, MPG↔COMP agreement, Res−TP3, motor-current bands |

Papers cited in the PDF ([1][2][3]) were **not** opened for failure case studies or labeled windows.

---

## Outcome information explicitly excluded

From the same PDF, the entire **"Failure Information"** block was **not** used for characterization, roles, regimes, or evidence questions:

- Failure start/end timestamps  
- Failure type / severity / report ids  
- Maintenance dates/times  
- Any implication of when the APU was unhealthy  

Telemetry was **not** inspected around those periods. Company failure reports remain firewalled until a future EVALUATION_ONLY reveal step.

---

## Field meanings and final roles

| Field | Physical meaning (from Attribute Information) | Final role |
|---|---|---|
| timestamp | Wall-clock sample time | **CHRONOLOGY** |
| row_index | Export row/order index | **FORBIDDEN** |
| TP2 | Compressor pressure (bar) | **MEASUREMENT** |
| TP3 | Pneumatic panel pressure (bar) | **MEASUREMENT** |
| H1 | Pressure associated with cyclonic separator filter discharge drop (bar) | **MEASUREMENT** |
| DV_pressure | Pressure drop when dryer towers discharge; near-zero associated with under-load (bar) | **MEASUREMENT** |
| Reservoirs | Downstream reservoir pressure; should be close to TP3 (bar) | **MEASUREMENT** |
| Oil_temperature | Compressor oil temperature (°C) | **MEASUREMENT** |
| Motor_current | One phase of 3φ motor current (A); ~0 off, ~4 offload, ~7 load, ~9 start | **MEASUREMENT** |
| COMP | Intake-valve electrical signal; active ⇒ no intake ⇒ off or offloaded | **REGIME** |
| DV_eletric | Outlet-valve control; active ⇒ under load | **REGIME** |
| MPG | Starts compressor under load when APU pressure < 8.2 bar; drives COMP-like behaviour | **REGIME** |
| Towers | Selects dryer tower (inactive=tower1, active=tower2) | **REGIME** (dryer sub-regime) |
| LPS | Active when pressure drops below 7 bar (protection) | **CONTEXT** |
| Pressure_switch | Detects discharge in air-drying towers | **CONTEXT** |
| Oil_level | Active when oil is **below** expected | **CONTEXT** |
| Caudal_impulses | Pulse signal for air flowing APU → reservoirs | **CONTEXT** |

**Role changes vs MAPPED:** LPS, Pressure_switch, Oil_level, Caudal_impulses moved **REGIME → CONTEXT** (protection/event/flow context, not primary load conditioners).

---

## Regime model

### Primary load class (from COMP / DV_eletric)

| Class | Rule (docs) | Rows (full file) |
|---|---|---|
| off / offload | COMP=1 (typically DV_eletric=0) | **1,263,084** |
| under load | DV_eletric=1 (typically COMP=0) | **243,638** |
| residual | COMP0/DVe0 or other | **10,226** (+ 6,536 COMP1/DVe1 joint) |

**MPG ↔ COMP:** same value on **99.57%** of rows — not independent evidence.

### Secondary

- **Dryer path:** `Towers`  
- **Protection/context:** `LPS` (rare, 5,188 active), `Oil_level` (active ~90% — polarity/threshold caveat), `Pressure_switch` (~99% active — low contrast)  
- **Flow context:** `Caudal_impulses`

### Load-conditioned analogue means (telemetry, not failure windows)

| Channel | all mean | under_load mean | off/offload mean |
|---|---|---|---|
| TP2 | 1.37 | **8.41** | **-0.00** |
| Motor_current | 2.05 | **5.68** | 1.35 |
| H1 | 7.57 | **0.26** | **8.99** |
| DV_pressure | 0.06 | 0.43 | -0.02 |
| TP3 | 8.99 | 8.87 | 9.01 |
| Reservoirs | 8.99 | 8.87 | 9.01 |
| Oil_temperature | 62.6 | **66.2** | 61.9 |

**Res − TP3** (sample): median **0**, p05/p95 ≈ ±0.004 bar → strong tracking as documented.

---

## Conditioning relationships

1. **Must condition on load class** before interpreting: TP2, Motor_current, H1, DV_pressure, Oil_temperature.  
2. **Cross-check pair:** Reservoirs ↔ TP3 (agreement / divergence).  
3. **Dryer family:** H1, DV_pressure, Towers, Pressure_switch (secondary).  
4. **Do not double-count:** MPG with COMP.  
5. **Thermal lag:** Oil_temperature after load changes is not instant health change.

---

## Confounders (recorded on contract)

| Id | Kind | Note |
|---|---|---|
| load-regime | regime | Dominates several analogues |
| mpg-comp-coupling | correlated-evidence | ~99.6% agreement |
| thermal-inertia | regime | Heat soak after load |
| sampling-downsample | sampling-artifact | Doc 1 Hz / 15.1M pts vs CSV ~10 s / 1.52M rows |
| gap-hours | sampling-artifact | Multi-hour holes; no interpolation |
| oil-level-polarity-frequency | sampling-artifact | "Low oil" active ~90% |
| pressure-switch-near-constant | sampling-artifact | ~99% active |
| chronology-age | chronology-age | Feb–Sep span; age baselines later |

---

## Candidate evidence questions

(measurement → physical interpretation → question; **no** signal deltas / degradation jump)

1. **load-pressure-delivery** — TP2 within under_load — compressor discharge under load — persistent deviation from load-class baseline?  
2. **panel-reservoir-tracking** — Reservoirs−TP3 — panel vs reservoir — sustained divergence?  
3. **motor-load-current** — Motor_current by load class — phase current vs doc bands — persistent band departure?  
4. **oil-thermal** — Oil_temperature load-conditioned — lube temp — elevation beyond load-explained heat?  
5. **separator-dryer-path** — H1/DV_pressure × Towers×load — dryer/separator path — persistent conditioned deviation?  
6. **protection-context-rate** — LPS (cautious Oil_level) — protection flags as **context rates**, not SoH labels?

---

## Chronology / checkpoint considerations

| Topic | Finding | Candidate (not finalized) |
|---|---|---|
| Sampling | Doc 1 Hz; CSV median Δt **10 s** | Treat CSV as decimated stream |
| Gaps | Up to hours; 20+ gaps >1 h in profile sample | No evidence / insufficient_data across gaps; never interpolate |
| Checkpoints | Still open | (a) every row; (b) wall-clock buckets; (c) load-transition edges + heartbeats — all causal ≤ t |
| Duplicates | None seen in profile | TBD if appear |

**No numeric checkpoint chosen to optimize later evaluation.**

---

## Remaining unknowns

- Final checkpoint cadence  
- Oil_level ~90% active vs "below expected" wording  
- Caudal as binary vs recoverable pulse rate  
- Handling of minority COMP/DV_eletric joints  
- Full APU schematic (paper Fig. 4 not in local PDF text)  
- Evaluation labels still firewalled  

**No generic PENOCH core issue identified.**

---

## Lifecycle

| | |
|---|---|
| Before | **MAPPED** |
| After | **CHARACTERIZED** |
| canRunPENOCH | false |
| Adapter | none |

---

## READY FOR EVIDENCE PREREGISTRATION: **YES**

STOP. No adapter. No PENOCH run. No evaluation reveal.
