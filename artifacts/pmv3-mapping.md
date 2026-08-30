# DATA_TEST9 (predictive_maintenance_v3.csv) — MAP

Per `EXPERIMENT_PROTOCOL.md` §5.3: human-supported identity, chronology, and role assignment. This stage produces **no** PENOCH run.

## System identity (§3.2)

**Role assignment: `machine_id` = IDENTITY (column mode).** 20 distinct machines, each with hundreds of rows and a stable identity across the full observation window. This is the fleet unit PENOCH will track (`systemId = pmv3-mNN`).

`machine_type` is a fixed per-machine attribute (constant for a given `machine_id`, never changes across its rows) — **not** an identity axis, but see Regime below.

## Chronology (§3.1)

**Role assignment: `timestamp` = CHRONOLOGY.** Verified: strictly ascending within every one of the 20 `machine_id` groups, across the entire file — a real, unambiguous per-machine sequence, unlike DATA_TEST7/8. This is a genuine, positive chronology finding — the first since MetroPT3/Azure PdM/Battery.

**Checkpoint policy:** the dataset's own native per-row granularity is used directly as the checkpoint unit (tick = one CSV row for a machine, in file order), with **no invented aggregation grid**. Intervals are irregular (not a fixed 5-minute or daily grid), so bucketing into an artificial fixed grid would require interpolation or invented alignment; using the dataset's own row order is the causally cleanest choice and mirrors the C-MAPSS precedent of using native per-observation ticks (there: engine cycles) rather than forcing a different sampling grain.

## Variable roles (§3.3)

| Field(s) | Role | Rationale |
|---|---|---|
| `machine_id` | IDENTITY | See above |
| `timestamp` | CHRONOLOGY | See above |
| `vibration_rms`, `temperature_motor`, `current_phase_avg`, `pressure_level`, `rpm` | MEASUREMENT | Five independent ordinary telemetry channels; no documentation exists, but all five are standard industrial condition-monitoring signals (vibration, motor temperature, phase current, system pressure, shaft speed) whose physical role does not require external confirmation to classify at this generic level |
| `operating_mode` | REGIME | Three discrete operating conditions (`idle`/`normal`/`peak`); conditions expected sensor ranges and must not itself count as structural evidence of a change in machine health (§3.8) |
| `machine_type` | CONTEXT (descriptive only) | Four machine classes with very different absolute sensor ranges (e.g. peak `rpm` ranges from ~520 for Robotic Arm to ~4099 for CNC); used only for reporting/attribution, not for cross-machine pooling or normalization — see CHARACTERIZE for why a per-machine (not per-type) baseline avoids the cross-system-leakage risk of pooling raw values across same-type machines (§3.2) |
| `ambient_temp` | CONTEXT (documented confounder) | Plausible driver of `temperature_motor` independent of machine health; not used algorithmically in this experiment version — see CHARACTERIZE §Confounders |
| `hours_since_maintenance` | FORBIDDEN | Pure life-counter since last maintenance — explicitly named as an age-proxy risk that "must not be used as structural evidence" by `EXPERIMENT_PROTOCOL.md` §3.1. Not secret (unlike Layer C below) — it may be read for the mandatory Age-only anti-cheat baseline (§3.16) at EVALUATE time, but must never be read by the adapter's evidence-generating code path. A static grep test enforces this. |
| `rul_hours`, `failure_within_24h`, `failure_type`, `estimated_repair_cost` | EVALUATION_ONLY (Layer C) | The dataset's own outcome/ground-truth columns — remaining-useful-life, a binary near-term failure flag, a failure-mode label, and a cost figure that is nonzero exactly when `failure_within_24h=1`. These four columns are never opened by the adapter/domain/pipeline code; see PREREGISTER §Firewall. |

No field defaults to UNRESOLVED here: every column in the file has a clear, defensible role given the schema alone (no ambiguous or unlabeled columns exist in this dataset, unlike DATA_TEST7/8).

## Why this dataset is different from DATA_TEST7 and DATA_TEST8

Both prior conditions that blocked DATA_TEST8 (no chronology anywhere; no non-circular evidence-to-target relationship) are absent here:

1. **Chronology exists and is unambiguous** — 20 systems, each independently and monotonically timestamped across ~1,150–1,300 real repeated observations.
2. **Evidence and outcome are cleanly separated** — the five telemetry channels are ordinary sensor measurements with no structural relationship to `failure_within_24h`/`failure_type` other than the physical one PENOCH is being asked to test for; unlike DATA_TEST8's `confidence`/`decommissioned` fields, no telemetry column is a restatement of, or a near-alias for, any Layer-C column (missingness-vs-failure cross-tab in INGEST shows no leakage-shaped correlation).

**MAP conclusion: PENOCH's architecture legitimately applies to this dataset.** Proceeding to CHARACTERIZE.

**STOP — MAPPED.**
