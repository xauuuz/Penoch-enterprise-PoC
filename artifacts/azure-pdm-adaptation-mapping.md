# DATA_TEST6 (Azure Predictive Maintenance) — Adaptation mapping (unseen dataset #6)

**Status:** mapping complete for structural identity/chronology/roles · **no adapter · no PENOCH run · no Layer-C content read**

**Source:** `DATA_TEST6/` (5 CSVs — see `artifacts/azure-pdm-ingest.md` / `.json` for full INGEST profile)
**Dataset id:** `azure-pdm`
**Name:** Microsoft Azure Predictive Maintenance (treated-as, per explicit user framing; no local data-dictionary ships with this copy)
**Actor:** `azure-pdm-mapping-v1`
**Artifacts:** this file + `artifacts/azure-pdm-adaptation-mapping.json`

This stage adds **no new analysis** beyond INGEST's structural facts. `PdM_failures.csv` and `PdM_maint.csv` content, distributions, timing, component identities, and per-machine behavior were **not** further inspected — only the already-known INGEST structural facts (column names/types, aggregate ranges, key-overlap counts) are referenced below.

---

## 1. Canonical dataset identity

| Fact | Value |
|---|---|
| Canonical form | Multi-table **fleet** dataset: 1 asset-dimension table + 3 event/telemetry logs, joined on `machineID` (+ `datetime` for the time-indexed tables) |
| Basis | INGEST structural profile (§1 of `azure-pdm-ingest.md`): 5 files, exact canonical Azure PdM column layout, zero deviation found |
| Comparable prior pattern | Fleet-of-systems structure (cf. C-MAPSS FD00x fleet in §10 of `EXPERIMENT_PROTOCOL.md`), **not** a single N=1 longitudinal stream (unlike MetroPT3) and **not** a shared-environment multi-unit structure (unlike Algae's raceways — no shared/ambient channel observed) |

---

## 2. Unit / entity identity — is `machineID` a valid independent-system boundary?

| Decision | Value |
|---|---|
| Mode | **per-entity (fleet)**, 100 independent systems |
| systemIdField | `machineID` |
| Basis | `PdM_machines.csv` is a 1-row-per-machine dimension table (100 distinct IDs, 1–100); every other table's `machineID` set is a strict subset of it; `PdM_telemetry.csv` gives each machine its own complete, independent, gapless 8,761-row hourly stream (100 × 8,761 = 876,100 exact) with **zero** shared rows across machines |
| Shared/joint measurement channels across machines | **None observed** — no site/environment/shared-clock column found distinct from per-machine telemetry, unlike Algae's shared-irradiance case |
| Verdict | **YES** — `machineID` is a valid, data-supported independent-system boundary. Fleet size N=100 (telemetry-covered), N=98 with any recorded failure (machines 6 and 77 have none — structural fact from INGEST, not reinterpreted here) |

---

## 3. Chronology and observation grain

| Decision | Value |
|---|---|
| Field | **`datetime`** (present in `PdM_telemetry.csv`, `PdM_errors.csv`, `PdM_maint.csv`, `PdM_failures.csv`) |
| Type | absolute datetime |
| Basis | Parseable `YYYY-MM-DD HH:MM:SS`; telemetry is a fully dense, gapless, monotonic hourly grid per machine (3,600 s spacing, 0 irregular gaps, 0 duplicate `(machineID,datetime)` keys) |
| Native grain | **1 hour**, uniform across all machines for telemetry |
| Checkpoint policy | **Not yet chosen** — deferred to CHARACTERIZE/PREREGISTER, consistent with prior-domain practice (MetroPT3 also deferred checkpoint policy at MAP) |
| Gaps | Telemetry: **none**. `PdM_errors.csv`/`PdM_maint.csv`/`PdM_failures.csv` are sparse relative to the hourly grid (not every machine-hour has an event) — this is expected event-log sparsity, not a data gap in the telemetry sense; handling of sparse-event alignment to the hourly grid is **not yet decided** |
| Causality note | State at checkpoint `t` must use only rows with `datetime <= t`, per the standing causality rule (`rowsAtOrBeforeT`-equivalent) |

---

## 4. Table relationships and join keys

| Relationship | Keys | Basis |
|---|---|---|
| `PdM_machines.csv` → all other tables | `machineID` | dimension table; every other table's `machineID` set is a subset (INGEST §3) |
| `PdM_telemetry.csv` ↔ `PdM_errors.csv` ↔ `PdM_maint.csv` ↔ `PdM_failures.csv` | `(machineID, datetime)` | all timestamps in all four tables land on the same hourly grid telemetry uses (INGEST §3) |
| `PdM_maint.csv` ↔ `PdM_failures.csv` | `(machineID, datetime)` key overlap | 702/719 distinct failure-event keys (97.6%) also appear as a maintenance-record key at the exact same timestamp — **structural fact only, carried forward from INGEST, not re-analyzed here** |

No new joins were executed in this stage; the relationships above restate INGEST §3 facts for role-mapping purposes only.

---

## 5. Field → role table

### `PdM_machines.csv` (static per-machine metadata)

| Field | Role | Why (from data only) |
|---|---|---|
| `machineID` | **IDENTITY** | System-boundary key (§2) |
| `model` | **CONTEXT** | Static per-machine categorical stratum (4 values); does not vary over time within a machine — a fleet-stratification covariate, not a time-varying REGIME conditioner like MetroPT3's binary state bits |
| `age` | **CONTEXT** | Static per-machine numeric covariate. **Explicit leakage-risk flag:** this is exactly the kind of field the protocol's §3.16 **Age-only** anti-cheat baseline exists to guard against — any later evidence/promotion design must be checked against an age-only trivial explanation before a fleet-wide degradation claim is made |

### `PdM_telemetry.csv` (dense hourly per-machine stream)

| Field | Role | Why |
|---|---|---|
| `datetime` | **CHRONOLOGY** | Absolute datetime; monotonic; hourly sampling clock (§3) |
| `machineID` | **IDENTITY** (join key) | Ties each row to its system |
| `volt`, `rotate`, `pressure`, `vibration` | **MEASUREMENT** | Continuous numeric per-machine sensor channels, Layer A/B |

### `PdM_errors.csv` (sparse non-fatal error log)

| Field | Role | Why |
|---|---|---|
| `datetime`, `machineID` | CHRONOLOGY / IDENTITY (join keys) | as above |
| `errorID` | **UNRESOLVED** | INGEST already established this is provisionally non-outcome (it logs operational error codes, not component failure/replacement events — distinct in kind from `PdM_failures.csv`), so it is **not** placed in EVALUATION_ONLY. But which of the fixed role types it should ultimately take — a discrete event-type MEASUREMENT, a REGIME-like state conditioner, or something not yet in the vocabulary — is **not supported by data or documentation at MAP** and is left UNRESOLVED, deferred to CHARACTERIZE. This is a genuine open question, not a placeholder for a decision already made |

### `PdM_maint.csv` — **Layer C, firewalled**

| Field | Role | Why |
|---|---|---|
| `datetime`, `machineID`, `comp` | **EVALUATION_ONLY** | Outcome/maintenance-event table, same category as MetroPT3's Failure Information table and Battery's reference-discharge Ah. No content beyond the already-known INGEST structural facts (row/column counts, aggregate range, key-overlap counts) was inspected to assign this role |

### `PdM_failures.csv` — **Layer C, firewalled**

| Field | Role | Why |
|---|---|---|
| `datetime`, `machineID`, `failure` | **EVALUATION_ONLY** | Outcome/failure-event (ground-truth) table. Same firewall treatment as `PdM_maint.csv` |

**FORBIDDEN:** none identified (no row-order/index proxy column exists in this dataset, unlike MetroPT3's `row_index`).

---

## 6. Static machine metadata role (`model`, `age`)

Both are **CONTEXT**: fixed at the machine level, not re-observed over time. `model` is a categorical fleet stratum; `age` is a numeric covariate carrying the specific, protocol-named anti-cheat risk (§3.16 Age-only baseline) — flagged here so it is not lost by the time PREREGISTER sets anti-cheat baselines.

## 7. Telemetry role

**MEASUREMENT**, Layer A/B, four continuous channels per machine per hour. No regime-conditioning bits exist in this dataset (unlike MetroPT3's eight binary REGIME columns) — no REGIME field is assigned to telemetry.

## 8. Error-event role

**UNRESOLVED** (see §5 table above) — non-outcome by INGEST's provisional observation, but its evidence-family role is not decided here.

## 9. Maintenance / failure outcome roles

Both **EVALUATION_ONLY**, Layer C, firewalled — identical treatment to prior domains' outcome tables. Not reclassified, not re-analyzed.

## 10. UNRESOLVED semantic roles

- `errorID`'s precise role (§5, §8).
- Checkpoint policy (native grain is hourly; whether PENOCH checkpoints should be per-hour or a coarser bucket is not decided — §3).
- Sparse-event-to-grid alignment handling for `PdM_errors.csv` (and, when unsealed for evaluation only, `PdM_maint.csv`/`PdM_failures.csv`) is not decided.
- Whether `comp1..comp4` in the two Layer-C tables denote a decomposable per-machine sub-system structure that should shape evidence-family design is explicitly **not explored** here — doing so would require inspecting Layer-C content, which is out of scope at MAP.

## 11. Leakage risks

| Risk | Status / note |
|---|---|
| **Age-only trivial explanation** (§3.16) | `age` is a real, legitimate static covariate — not FORBIDDEN — but is flagged now so any later fleet-wide degradation claim is checked against the age-only baseline before being credited as a real signal |
| Timestamp coincidence between `PdM_maint.csv` and `PdM_failures.csv` | 702/719 (97.6%) key overlap is a known structural fact (INGEST §3). Using both tables together as if they were two independent evidence sources for the same underlying event would double-count; this must be handled explicitly at CHARACTERIZE/PREREGISTER, not analyzed further here |
| Cross-table joins for evidence design | Not performed in this stage. Any future join of telemetry/errors against the firewalled outcome tables for the purpose of shaping evidence families before PREREGISTER would constitute failure-window slicing while firewalled, which §5.4 of the protocol explicitly forbids |
| Machine-metadata as evidence | `model`/`age` are CONTEXT, not MEASUREMENT — must not silently enter evidence families as if they were sensor observations |
| `PdM_maint.csv` pre-dating telemetry by ~7 months | Structural fact only (INGEST §3); any future use of maintenance records from before the telemetry window begins must not be treated as co-occurring with telemetry evidence |
| Duplicate `(machineID, datetime)` keys within `PdM_maint.csv` (758/3,286) and `PdM_failures.csv` (42/761) | Structural fact only; future GT-event counting at EVALUATE must decide how multi-component-same-hour events are counted, not decided here |
| Shared-environment leakage across machines | No evidence found — no shared/site channel observed distinct from per-machine telemetry; each machine's stream is structurally independent |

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

1. `errorID`'s evidence role (§5, §8, §10).
2. Checkpoint policy / grain for PENOCH (§3, §10).
3. Sparse-event-to-grid alignment handling (§10).
4. Whether/how `comp1..comp4` shapes evidence-family granularity — requires a CHARACTERIZE-stage decision, not a MAP-stage one, and must not require inspecting Layer-C content to decide the *shape* of the question.
5. Evidence families + experimental thresholds/deltas (not invented here; PREREGISTER responsibility).
6. Author adapter + domain → IMPLEMENTED before any PENOCH run.

---

## Verdicts

| Question | Answer |
|---|---|
| **MAPPING COMPLETE** | **YES** (identity + chronology + structural roles decided or explicitly left UNRESOLVED where unsupported) |
| **READY TO CHARACTERIZE** | **YES** (contract is MAPPED; characterization is the next legitimate step — not done here) |
| **canRunPENOCH** | **NO** |

**Not done (by design):** characterization, evidence family design, thresholds/deltas, adapter, domain ontology, preregistration, PENOCH run, any further Layer-C content inspection.

**STOP.** Does not continue automatically into CHARACTERIZE.
