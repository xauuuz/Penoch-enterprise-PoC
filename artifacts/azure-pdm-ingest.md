# DATA_TEST6 — INGEST (Azure Predictive Maintenance candidate, unseen dataset #6)

**Status:** INGEST complete · provisional · **not mapped, not characterized, not preregistered**
**Stage per `EXPERIMENT_PROTOCOL.md`:** INGEST only (§5.1, §3.20, command table row `INGEST <dataset>`)
**Machine copy:** `artifacts/azure-pdm-ingest.json`
**Treated as:** Microsoft Azure Predictive Maintenance dataset, per explicit user instruction. No local data-dictionary/description file accompanies this copy (unlike `DATA_TEST5`'s `Data Description_Metro.pdf`) — column semantics below rely on the well-known public dataset's naming convention as framed by the user, not on any local documentation artifact.

---

## 1. File inventory

| File | Size | Rows | Columns |
|---|---|---|---|
| `PdM_machines.csv` | 1.5 KB | 100 | 3 |
| `PdM_telemetry.csv` | 76.4 MB | 876,100 | 6 |
| `PdM_errors.csv` | 126 KB | 3,919 | 3 |
| `PdM_maint.csv` | 102 KB | 3,286 | 3 |
| `PdM_failures.csv` | 23.8 KB | 761 | 3 |

Exactly 5 files, no other file types present (no PDF, no JSON, no README).

---

## 2. Columns, inferred types, ranges, missingness

**`PdM_machines.csv`** (asset/dimension table, 1 row per machine)
| Column | Inferred type | Missing | Notes |
|---|---|---|---|
| machineID | numeric-int | 0% | 100 distinct values, range 1–100 |
| model | categorical-string | 0% | 4 distinct values: model1, model2, model3, model4 |
| age | numeric-int | 0% | 20 distinct values |

**`PdM_telemetry.csv`** (dense hourly multi-sensor log)
| Column | Inferred type | Missing |
|---|---|---|
| datetime | datetime | 0% |
| machineID | numeric-int | 0% |
| volt | numeric-float | 0% |
| rotate | numeric-float | 0% |
| pressure | numeric-float | 0% |
| vibration | numeric-float | 0% |

Timestamp range: **2015-01-01T06:00:00 → 2016-01-01T06:00:00**. machineID: 100 distinct, 1–100, all a subset of `PdM_machines.csv`.

**`PdM_errors.csv`** (sparse non-fatal error/event log — provisionally observed as non-outcome, not a failure/maintenance table)
| Column | Inferred type | Missing | Notes |
|---|---|---|---|
| datetime | datetime | 0% | range 2015-01-01T06:00:00 → 2016-01-01T05:00:00 |
| machineID | numeric-int | 0% | 100 distinct, 1–100 |
| errorID | categorical-string | 0% | 5 distinct values: error1..error5 |

**`PdM_maint.csv`** — **firewalled outcome table (Layer C), structural profile only**
| Column | Inferred type | Missing | Notes |
|---|---|---|---|
| datetime | datetime | 0% | range 2014-06-01T06:00:00 → 2016-01-01T06:00:00 |
| machineID | numeric-int | 0% | 100 distinct, 1–100 |
| comp | categorical-string | 0% | 4 distinct values: comp1..comp4 |

**`PdM_failures.csv`** — **firewalled outcome table (Layer C), structural profile only**
| Column | Inferred type | Missing | Notes |
|---|---|---|---|
| datetime | datetime | 0% | range 2015-01-02T03:00:00 → 2015-12-31T06:00:00 |
| machineID | numeric-int | 0% | **98** distinct (not 100 — machines 6 and 77 have no recorded failure), range 1–100 |
| failure | categorical-string | 0% | 4 distinct values: comp1..comp4 |

**Missingness overall: 0% across every column in every file.**

---

## 3. Obvious table relationships (structural only)

- All 5 tables share **machineID** as a common key; `PdM_machines.csv` is the 1-row-per-machine dimension table every other table's machineID set is a subset of.
- `PdM_telemetry.csv`, `PdM_errors.csv`, `PdM_maint.csv`, `PdM_failures.csv` are all keyed by **(machineID, datetime)**, and every observed timestamp in all four lands exactly on the same hourly grid (`:00:00`) telemetry uses.
- **Telemetry is a complete, dense, gapless hourly grid**: exactly 8,761 rows per machine for all 100 machines (100 × 8,761 = 876,100, matching the file's row count exactly), spaced exactly 3,600 seconds apart with zero irregular gaps and zero duplicate (machineID, datetime) keys.
- `PdM_maint.csv`'s date range starts **~7 months before** the telemetry window begins (2014-06-01 vs. 2015-01-01) and ends exactly where telemetry ends.
- `PdM_maint.csv` and `PdM_failures.csv` are **not** uniquely keyed by (machineID, datetime): 758/3,286 maintenance rows and 42/761 failure rows share a key with another row in the same table (more than one component logged at the same machine+hour).
- Of 719 distinct (machineID, datetime) failure events, **702 (97.6%) also have a maintenance record at the exact same (machineID, datetime)**; 17 do not. Reported as a key-overlap structural fact only — no interpretation of the 17 non-overlapping cases is offered here.

---

## 4. Deviation from expected Azure PdM layout

**None found.** The canonical public-dataset layout — 5 CSVs, these exact file names and column names, 100 machines, one year of hourly telemetry, sparse error/maintenance/failure logs — matches exactly. The one notable structural absence is the lack of any accompanying description/data-dictionary document in this local copy, unlike `DATA_TEST5` (MetroPT3), which shipped with `Data Description_Metro.pdf`. Column semantics used above (e.g., that `volt/rotate/pressure/vibration` are sensor channels, `comp1..comp4` are component identifiers) come from the well-known public dataset's naming convention per the user's explicit framing instruction, not from a local document.

---

## 5. Layer-C firewall note

`PdM_failures.csv` and `PdM_maint.csv` are treated as failure/maintenance **outcome tables**, the same category as MetroPT3's Failure Information table. Only structural facts are reported above for these two files: file name, row/column counts, column names, inferred types, aggregate timestamp min/max, machineID coverage, missingness, categorical value vocabulary, and key-overlap/duplicate-key structural counts. **No per-category frequency, per-machine failure-rate, or failure-vs-telemetry temporal-alignment analysis was performed** — that is out of scope for INGEST and would belong to a future CHARACTERIZE stage if separately commanded.

---

## 6. Unresolved fields (deferred to MAP)

- **System identity granularity:** `machineID` is the only candidate observed (100 distinct machines). Not mapped or chosen here.
- **Chronology field:** `datetime` is the only candidate observed across the 4 time-indexed tables. Not mapped or chosen here.
- **Column semantic roles** (MEASUREMENT / REGIME / CONTEXT / EVALUATION_ONLY / FORBIDDEN) for telemetry's four sensors, `model`/`age`, `errorID`: not assigned.
- **Whether `PdM_errors.csv` is evidence-adjacent or outcome-adjacent** for future work is left open — provisionally profiled here as non-outcome (it logs operational error codes, not component failure/replacement events), but this is an observation, not a decision.

---

## 7. Not done in this stage

No role mapping · no characterization · no observation/evidence family design · no thresholds/deltas/numeric envelopes · no adapter or domain file · no preregistration · no `src/penoch/**` core file touched · no per-category failure/maintenance frequency analysis or failure-vs-telemetry temporal alignment beyond the structural key-overlap counts in §3.

---

## Lifecycle

| | |
|---|---|
| Contract state | RAW / PROFILED facts only; UNRESOLVED identity/chronology/roles |
| Provisional | **YES** |
| Mapping complete | NO |
| Ready to MAP | YES |
| PENOCH runnable | NO |

## INGEST COMPLETE: **YES**

**STOP.** Does not continue automatically into MAP.
