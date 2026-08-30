# DATA_TEST9 (predictive_maintenance_v3.csv) — CHARACTERIZE

Per `EXPERIMENT_PROTOCOL.md` §5.4: physical meaning from schema + regime-conditioned telemetry; confounders and evidence *questions* only — no deltas, weights, or phase cuts (those belong to PREREGISTER).

## Physical meaning (schema-level, no documentation exists)

- **`vibration_rms`** — root-mean-square vibration amplitude; standard bearing/mechanical-wear indicator on rotating industrial equipment.
- **`temperature_motor`** — motor winding/casing temperature; standard electrical/thermal overload and cooling-fault indicator.
- **`current_phase_avg`** — average phase current draw; standard electrical-fault (winding short, phase imbalance) indicator.
- **`pressure_level`** — system pressure (hydraulic/pneumatic circuit, depending on machine type); standard seal/hydraulic-fault indicator.
- **`rpm`** — shaft/spindle rotational speed; can indicate either mechanical binding (unexpected drop under load) or control-loop/electrical faults (unexpected rise or instability), so is treated as **bidirectional** evidence rather than assumed to move in only one adverse direction.

These are generic, industry-standard condition-monitoring channels; classifying them at this level does not require dataset-specific documentation and does not import any prior domain's specific thresholds or ontology.

## Regime conditioning (§3.8)

`operating_mode` (`idle`/`normal`/`peak`) materially changes the expected level of every telemetry channel — `rpm` and `pressure_level` in particular are structurally different between idle and peak operation by design, not because of degradation. **Ordinary regime transitions must not themselves be treated as structural evidence.** The evidence design (frozen in PREREGISTER) conditions each channel's "normal" baseline on `operating_mode`, so that a machine moving into `peak` mode is compared against its own peak-mode history, not its idle-mode history.

`machine_type` also materially changes the *absolute* scale of every channel (e.g. peak observed `rpm` ranges from ~520 for Robotic Arm to ~4099 for CNC — nearly an order of magnitude apart; INGEST). Two designs were considered:

1. Normalize per `(machine_type, operating_mode)`, pooling all 5 same-type machines' readings into one baseline.
2. Normalize per `(machine_id, operating_mode)` — each machine judged only against its own history.

**Design (2) is adopted.** Pooling across machines of the same type (design 1) would let one machine's excursion contaminate another same-type machine's "normal" baseline, and — more importantly — would constitute exactly the cross-system corroboration §3.2 forbids ("no cross-system leakage in baselines... unless the prereg explicitly allows shared context, and still not as independent multi-system corroboration when systems are not independent"). Each machine's own per-mode history already reflects its physical type without needing an explicit type-conditioned pool.

## Confounders (§3.8, for the record — not yet numeric)

- **`ambient_temp`**: plausible driver of `temperature_motor` independent of machine condition (a hot day could raise motor casing temperature on every machine simultaneously). Not algorithmically corrected for in this experiment version — treating `temperature_motor` deviations as if entirely attributable to machine condition, while documented here as a known limitation, avoids introducing an additional un-preregistered residualization step that has no established basis in the (undocumented) dataset.
- **`hours_since_maintenance` (age proxy)**: FORBIDDEN per §3.1; reserved only for the mandatory Age-only anti-cheat baseline (§3.16), never as adapter evidence.
- **`machine_type` scale confound**: addressed structurally via per-machine (not per-type-pooled) baselining, above.
- **Missing-value handling**: missing sensor readings (2.2–4.2% per channel, INGEST) are not correlated with `failure_within_24h` in a leakage-shaped way, but must still be handled without inventing information — a missing reading at a tick is treated as **no observation of that channel at that tick** (Algae "missing ≠ zero" lesson), not imputed and not treated as evidence of stability.
- **Short observation window vs. baseline-establishment**: only 2 weeks of data exist, and multiple machines cycle through 2–3 failure/repair episodes within that window (INGEST: `rul_hours` resets). Any baseline-establishment approach that uses a fixed *initial calendar period* (Azure PdM's pattern: first 30 days) risks the baseline period itself falling inside an early failure episode for some machines, given how compressed this dataset's timeline is relative to its episode frequency. This must be resolved with an approach robust to that risk (see PREREGISTER).

## Evidence questions (no deltas/weights yet — §5.4 boundary)

1. Does sustained (not single-tick) bidirectional deviation from a machine's own regime-conditioned historical envelope, across **multiple independent channels simultaneously**, constitute meaningful cross-family structural evidence, as it has in every prior multi-sensor PENOCH fleet domain (Azure PdM, MetroPT3)?
2. Does requiring cross-channel agreement (vs. any single channel alone) measurably reduce false-positive structural promotions, once Layer C is opened? (§3.16 single-sensor baseline)
3. Do declared recovery episodes correspond to real repair events (visible in Layer C's `rul_hours` resets) rather than ordinary regime-driven normalization?
4. Does the *specific combination* of channels contributing to a promoted episode carry information about *which* failure mode is approaching (e.g. vibration/rpm vs. temperature/current vs. pressure), checked against a pre-committed hypothesis before Layer C is opened?
5. Does the result collapse to the forbidden age-proxy (`hours_since_maintenance`) or to `operating_mode` alone (§3.16 mandatory baselines)?

**CHARACTERIZE conclusion:** the dataset has a genuine chronology, genuine multi-channel telemetry, a genuine regime conditioner, a genuine (if modest) forbidden age-proxy confound to test against, and a genuine, non-circular, separately-identifiable set of outcome columns. **PENOCH's architecture legitimately applies.** Proceeding to PREREGISTER.

**STOP — CHARACTERIZED.** No parameters frozen yet; no adapter/domain/test code written.
