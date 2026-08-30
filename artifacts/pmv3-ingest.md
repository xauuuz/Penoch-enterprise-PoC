# DATA_TEST9 (predictive_maintenance_v3.csv) — INGEST

**Source:** `DATA_TEST9/predictive_maintenance_v3.csv` — a single CSV, 24,042 data rows, no accompanying documentation, data dictionary, or README of any kind. A completely new dataset: no ontology, thresholds, families, parameters, or recovery semantics are carried over from DATA_TEST/2/3/4/5/6/7/8.

## Columns (raw, as they appear in the file)

`timestamp, machine_id, machine_type, vibration_rms, temperature_motor, current_phase_avg, pressure_level, rpm, operating_mode, hours_since_maintenance, ambient_temp, rul_hours, failure_within_24h, failure_type, estimated_repair_cost`

## Structural facts (deterministic, no interpretation)

- **20 unique `machine_id` values**, each with between 1,141 and 1,298 rows (2 weeks of data, 2024-01-01 through 2024-01-14/15).
- **Exactly 5 machines per `machine_type`**: CNC, Pump, Compressor, Robotic Arm (4 types × 5 machines = 20).
- **Timestamps are already sorted ascending within every `machine_id`** (verified for all 20 machines) — real, monotonic per-system chronology. Intervals are irregular: sampled machine-1 deltas cluster loosely around ~13-26 minutes with no fixed grid (not a regular 5-minute-style grid like MetroPT3, not a daily-aggregate grid like Azure PdM).
- **`operating_mode`**: `normal` 11,632, `idle` 10,862, `peak` 1,548 rows fleet-wide.
- **Missingness** (blank cells, not zeros) in the five sensor columns only: `vibration_rms` 4.2%, `pressure_level` 3.8%, `temperature_motor` 3.5%, `current_phase_avg` 3.0%, `rpm` 2.2%. Missingness rate does not differ meaningfully between `failure_within_24h=1` rows (3.8%) and `=0` rows (4.2%) — no evidence that missingness itself encodes the outcome.
- **`rul_hours`** is populated for all 24,042 rows (never blank) and is **not monotonically decreasing per machine** — it resets upward at multiple points per machine (3 reset points observed for machine 1 alone across the 2-week window), consistent with a run-to-failure-then-repair cycle repeating several times per machine within the observation window.
- **`failure_within_24h`**: binary, 3,560 rows =1 (14.8%), 20,482 rows =0. **Exactly consistent** with `failure_type`: every row has `failure_type != 'none'` if and only if `failure_within_24h == '1'` (0 contradictions across all 24,042 rows). `rul_hours` is 0.5–23.99 whenever `failure_within_24h=1` and 0.5–98.34 whenever `=0` — internally coherent with the column's own name.
- **`failure_type`**: `none` 20,482, `bearing` 1,117, `motor_overheat` 1,060, `hydraulic` 728, `electrical` 655. Every one of the 20 machines experiences 1–3 distinct failure episodes (onset of a `failure_within_24h` 0→1 transition) within the 2-week window, and most machines see 2–3 different `failure_type` values across their episodes (not one fixed failure mode per machine).
- **`estimated_repair_cost`**: nonzero for exactly the 3,560 rows where `failure_within_24h=1` (a direct co-occurrence with the same rows, not independent information).
- **`hours_since_maintenance`**: numeric life-counter since the last maintenance event; mean is higher when `failure_within_24h=1` (208.6) than when `=0` (166.4) — a real but modest association, not a near-deterministic one (contrast with DATA_TEST8's 100%-precision `confidence==0.45⟺status=='unknown'` circularity — nothing that strong exists here).

## Firewall-relevant column classification (raw observation, not yet a role decision — see MAP)

| Column | Category |
|---|---|
| `timestamp`, `machine_id`, `machine_type`, `operating_mode` | Structural (identity/chronology/regime) |
| `vibration_rms`, `temperature_motor`, `current_phase_avg`, `pressure_level`, `rpm` | Ordinary telemetry |
| `ambient_temp` | Environmental context |
| `hours_since_maintenance` | Life-counter (age-proxy risk, per `EXPERIMENT_PROTOCOL.md` §3.1) |
| `rul_hours`, `failure_within_24h`, `failure_type`, `estimated_repair_cost` | Outcome / ground-truth candidates |

No column has been used for anything beyond the counts and cross-tabulations above. No adapter/domain/test code exists yet for DATA_TEST9 (verified separately in [pmv3-preregistration.md](./pmv3-preregistration.md) immediately before freezing).

**STOP — INGESTED.** Not yet mapped; not yet runnable.
