# MetroPT3 (AirCompressor) — Adaptation mapping (first unseen dataset)

**Status:** mapping complete for structural identity/chronology/roles · **no adapter · no PENOCH run · no external GT**

**Source:** `DATA_TEST5/MetroPT3(AirCompressor).csv` (218,300,507 bytes)
**Dataset id:** `metropt3-aircompressor`
**Name:** MetroPT3 (AirCompressor)
**Actor:** `metropt3-mapping-v1`
**Artifacts:** `artifacts/_metropt3_profile.json`, Lab manifest + adaptation contract under `visual-console/data/`

External PDF (`Data Description_Metro.pdf`) was **not** used. Failure/maintenance labels were **not** looked up.

---

## Full-file profile (not first-50k)

| Fact | Value |
|---|---|
| Rows | **1,516,948** |
| Fields | **17** |
| Delimiter | `,` |
| Missingness | **0%** all columns |
| Timestamp span | 2020-02-01 00:00:00 → 2020-09-01 03:59:50 |
| Timestamp monotonic | **yes** (backward=0, equal=0 on streamed pairs) |
| Median Δt | **10.0 s** (min 9 s, max 28,714 s ≈ 8 h) |
| Gaps > 60 s (sampled deltas) | 34 |
| Gaps > 1 h | 20 |
| Gaps > 1 day | 0 |

Header (unnamed first column renamed `row_index` in profile):

`row_index, timestamp, TP2, TP3, H1, DV_pressure, Reservoirs, Oil_temperature, Motor_current, COMP, DV_eletric, Towers, MPG, LPS, Pressure_switch, Oil_level, Caudal_impulses`

### Continuous channels (ranges)

| Field | min | max | notes |
|---|---|---|---|
| TP2 | -0.032 | 10.676 | high-card continuous |
| TP3 | 0.73 | 10.302 | |
| H1 | -0.036 | 10.288 | |
| DV_pressure | -0.032 | 9.844 | |
| Reservoirs | 0.712 | 10.3 | |
| Oil_temperature | 15.4 | 89.05 | |
| Motor_current | 0.02 | 9.295 | |

### Binary 0/1 channels (counts)

| Field | ≈ share of 1.0 | ≈ share of 0.0 |
|---|---|---|
| COMP | 1,269,620 | 247,328 |
| DV_eletric | 243,638 | 1,273,310 |
| Towers | 1,395,362 | 121,586 |
| MPG | 1,263,108 | 253,840 |
| LPS | 5,188 | 1,511,760 |
| Pressure_switch | 1,503,958 | 12,990 |
| Oil_level | 1,371,557 | 145,391 |
| Caudal_impulses | 1,421,542 | 95,406 |

---

## System identity decision

| Decision | Value |
|---|---|
| Mode | **constant** |
| constantSystemId | `metropt3-aircompressor` |
| Basis | No multi-entity id column; single longitudinal stream. `row_index` is order, not entity. |

---

## Chronology decision

| Decision | Value |
|---|---|
| Field | **timestamp** |
| Type | **datetime** (`timestamp-absolute` in contract) |
| Basis | Parseable absolute datetimes; full-file monotonic; median 10 s sampling. Preferred over `row_index` (age proxy). |
| Checkpoint policy | **Not yet chosen** (left for characterization). Causality rule recorded: state at t uses only info ≤ t. |
| Gaps | Present (up to ~8 h in sampled deltas); handling **not yet decided**. |

---

## Field → role table

| Field | Role | Why (from data only) |
|---|---|---|
| timestamp | **CHRONOLOGY** | Absolute datetime; monotonic; sampling clock |
| row_index | **FORBIDDEN** | Order/life proxy; must not enter evidence |
| TP2 | **MEASUREMENT** | Continuous numeric process channel |
| TP3 | **MEASUREMENT** | Continuous numeric |
| H1 | **MEASUREMENT** | Continuous numeric |
| DV_pressure | **MEASUREMENT** | Continuous numeric |
| Reservoirs | **MEASUREMENT** | Continuous numeric |
| Oil_temperature | **MEASUREMENT** | Continuous numeric |
| Motor_current | **MEASUREMENT** | Continuous numeric |
| COMP | **REGIME** | Binary {0,1} operating-state structure only |
| DV_eletric | **REGIME** | Binary {0,1} |
| Towers | **REGIME** | Binary {0,1} |
| MPG | **REGIME** | Binary {0,1} |
| LPS | **REGIME** | Binary {0,1} (rare 1s) |
| Pressure_switch | **REGIME** | Binary {0,1} |
| Oil_level | **REGIME** | Binary {0,1} — **not** asserted as fluid quantity |
| Caudal_impulses | **REGIME** | Binary {0,1} — **not** asserted as flow meter meaning |

**EVALUATION_ONLY:** none (no failure/RUL/label columns in file; not invented).  
**UNRESOLVED after mapping:** none.  
**CONTEXT:** none assigned (no clear shared environmental channel separable from process without docs).

---

## Unresolved / ambiguous (human still owns meaning)

Even though roles are assigned structurally, **semantic meaning is not claimed** for:

- What TP2/TP3/H1/DV_pressure/Reservoirs physically are (pressure taps? sensors?) — left as generic MEASUREMENT.
- Exact meaning of COMP, MPG, Towers, LPS, Caudal_impulses, etc. — REGIME by cardinality only.
- Whether any binary is a protective interlock vs command vs sensor — unknown without docs/GT.
- Whether Oil_level binary is a switch vs a misnamed continuous level — structure says binary only.

These do **not** remain UNRESOLVED as roles (structure is clear enough), but they remain **open questions for characterization / evidence design**.

---

## Regime / context candidates

- **Regime:** all eight binary columns (conditioners for later evidence; zero impact until domain says otherwise).
- **Context:** none declared. If later docs show ambient/shared signals, reclassify then — not now.

---

## Leakage warnings

| Risk | Status |
|---|---|
| Age/time proxy (`row_index`) | **FORBIDDEN** |
| Target / failure labels | **None in file** — no EVALUATION_ONLY |
| Evaluation-protocol leakage | N/A until external labels introduced |
| Regime-as-health proxy | Binary REGIME must not be treated as degradation labels |
| Future information | Checkpoint policy still open; causality note recorded |
| Using PDF / known failure dates | **Explicitly not used** |

---

## Adaptation lifecycle

| | State |
|---|---|
| **Before** (provisional ingest) | **PROFILED** |
| **After** (supported mapping) | **MAPPED** |
| ADAPTER_SPEC_READY | **no** |
| canRunPENOCH | **false** |
| adapterStatus | **UNMAPPED** |
| pipelines | **[]** |

Did **not** advance to CHARACTERIZED / EVIDENCE_PROPOSED / HUMAN_APPROVED / ADAPTER_SPEC_READY.

---

## Remaining human decisions / blockers

1. Checkpoint policy (e.g. every N samples, wall-clock buckets, event-driven).
2. Gap handling for multi-hour holes.
3. Which REGIME bits condition which MEASUREMENT families.
4. Evidence families + experimental thresholds/deltas (not invented here).
5. Whether external maintenance/failure logs become EVALUATION_ONLY (separate firewall task).
6. Author adapter + domain → IMPLEMENTED before any PENOCH run.

---

## Verdicts

| Question | Answer |
|---|---|
| **MAPPING COMPLETE** | **YES** (identity + chronology + structural roles; mapping readiness clear) |
| **READY TO CHARACTERIZE METROPT3** | **YES** (contract is MAPPED; characterization is the next legitimate step — not done here) |

**Not done (by design):** adapter, domain ontology, deltas/thresholds, PENOCH run, external GT reveal.
