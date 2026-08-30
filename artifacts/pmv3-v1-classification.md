# DATA_TEST9 (predictive_maintenance_v3.csv) — FINAL CLASSIFICATION

**runHash:** `68834e4e01ae3e901209c21dac1cec49cd4ade30c6244c3e1296b165a7442421` (independently re-verified byte-for-byte via `tools/_verify_pmv3_runhash.ts` before any outcome column was ever read).
**Firewall:** `rul_hours`, `failure_within_24h`, `failure_type`, `estimated_repair_cost`, and `hours_since_maintenance` never referenced by any adapter/domain/pipeline file (static grep, `tests/pmv3/pmv3-v1.test.ts`), never referenced by the sealed run artifact or the single-family anti-cheat comparison file (re-verified fresh at EVALUATE time, before opening any of these columns).
**Preregistration ordering:** verified and recorded (see `pmv3-v1-run.json.preRegistrationOrderingCheck`) — the preregistration was hashed at `2026-08-30T16:34:12.906Z`, with a full-repository search confirming zero `src/adapters/pmv3/**`, `domains/pmv3/**`, or `tests/pmv3/**` files existed at that moment; every implementation file was created strictly afterward.

## Architecture applicability (confirmed, not merely predicted)

Unlike DATA_TEST7 (no chronology) and DATA_TEST8 (rejected outright), DATA_TEST9's genuine per-machine chronology was fully exercised: multiple machines reach phases other than `insufficient_data`, direction/tendency responds to real multi-tick trajectories, and 71 decline→recovery episode pairs were promoted and resolved across the 20-machine fleet with zero same-tick decline/recovery co-occurrence (structural, by construction). This is the first dataset since Azure PdM/MetroPT3 where PENOCH's full longitudinal machinery — not a degenerate single-checkpoint adaptation — was genuinely exercised.

## Evaluation results (Layer C opened only after freeze + hash verification)

- **Q1 — event alignment:** 36 of 38 actual failure onsets (94.7%) had a `pmv3_structural_decline` promoted within 24h beforehand, and **every one of the 20 machines** had at least one aligned detection. This is dramatically above the density-only chance floor of **17.4%** (a tick-coverage null computed purely from decline-event density, independent of any relationship to failure timing) — a **+77.3 percentage-point lift**.
- **Q2 — recovery correlate:** 47 of 60 real repair events (rul_hours upward resets — genuine maintenance, not ordinary regime normalization) had an aligned `pmv3_structural_recovery` within 24h afterward (78.3%). Recovery is not decorative here.
- **Q3 — false positives:** 15 of 71 declines (21.1%) had no actual failure onset within the following 24h. These false positives are **not evenly spread**: exactly 5 of 20 machines account for 100% of them — a chronic-machine concentration pattern, not a fleet-wide noise floor.
- **Q4 — anti-cheat baselines, all beaten:**
  - **4a Age-only** (`hours_since_maintenance`, the FORBIDDEN age-proxy, tick-count-matched at k=5,246): precision 22.6% / recall 33.3%, versus PENOCH's own tick-level precision 67.7% / recall 99.7% at the same flag count. The result does **not** collapse to the forbidden life-counter.
  - **4b Regime-only** (`operating_mode=='peak'` alone, 1,548 ticks): precision 16.0% / recall 7.0% — weak; the result is not explained by operating-mode switching alone.
  - **4c Single-family-only** (`yMinFamilies` relaxed to 1, same sustained-tick gate): produces **7.1x more declines** (506 vs. 71) at a **68.2% false-positive rate** versus cross-family's 21.1%. Cross-family agreement is doing real, load-bearing selectivity work, not decoration.
- **Q5 — pre-committed coherence hypothesis** (frozen in the preregistration *before* `failure_type` was ever read): vibration/rpm→bearing, temperature/current→motor_overheat or electrical, pressure→hydraulic. Overall hit rate **87.5%** (49/56 matched episodes). By failure type: `bearing` 100% (15/15), `electrical` 100% (7/7), `motor_overheat` 95.8% (23/24), **`hydraulic` 40.0% (4/10)** — the one clear weak spot, on the smallest subcategory.
- **Q6 — firewall:** PASS, both statically and at the sealed-artifact level, independently re-checked at evaluation time.

## Classification: **SUCCESS**

All of the preregistered SUCCESS conditions (§8) are met: Q1 clearly beats the density-only floor and all three anti-cheat baselines (age-only, regime-only, single-family-only); Q5's pre-committed hypothesis is substantially confirmed (3 of 4 failure types at ≥95.8%, one weaker at 40% on the smallest sample); the firewall is clean; no mandatory FAILED trigger occurred (no Layer-C leakage — verified twice; no post-reveal tuning — the evaluation script performs read-only analysis of the already-frozen, already-hashed run, and the single-family comparison file was computed from Layer-A/B evidence only, before any Layer-C column was opened; no core modification).

**Limitations, stated under SUCCESS rather than hidden by it (§3.17: "N=1/small N remains a limitation under every outcome"):**
- N=20 machines, 2-week window — real but modest statistical power; 38 total failure onsets is a small absolute count for the failure-type breakdown (`hydraulic` n=10 is the least reliable cell).
- The 21.1% false-positive rate is concentrated in exactly 5 chronic machines, not evenly distributed — worth flagging for any operational use (those 5 machines' baselines may be poorly calibrated, e.g. an unusually short or unrepresentative 15-tick warm-up window), but does not by itself indicate a core or adapter defect (§3.18 triage: attributable to per-machine baseline variance, a dataset/adapter-level consideration, not a generic-core one).
- `hydraulic` failure-type coherence (40%) is the one hypothesis component not substantially confirmed; `pressure_level` alone may be a weaker single-channel indicator of hydraulic failure than vibration/rpm are for bearing failure, or hydraulic episodes may more often co-present with other channels first.
- `ambient_temp` was documented as an unaddressed confounder for `temperature_motor` (CHARACTERIZE) and was not algorithmically corrected for; this experiment cannot rule out some of the `temperature_motor`/`current_phase_avg` contribution being partly ambient-driven.

**CORE MODIFICATION JUSTIFIED: NO.** `src/penoch/**` was never read, questioned, or modified. Every design decision (fixed per-machine per-mode baseline, cross-family cross-check, cooldown-free open/close episode discipline) lived entirely in the adapter/domain layer, exactly where `EXPERIMENT_PROTOCOL.md` §3.18 says dataset-specific decisions belong.

## Attribution

- **Dataset:** provided a genuine, well-formed multi-machine chronology with real repeated failure/repair cycles and a clean telemetry/outcome separation — responsible for making a full-architecture PENOCH experiment possible for the first time since MetroPT3/Azure PdM.
- **Adapter (`src/adapters/pmv3/**`):** the fixed per-(machine, operating_mode, channel) baseline design (chosen specifically to avoid contamination risk from this dataset's short, episode-dense window) and the 5-channel cross-family cross-check are responsible for the Q1/Q3/Q4 results.
- **Domain configuration (`domains/pmv3/**`):** the bidirectional signal/phase/direction model is responsible for exercising direction and phase-transition machinery meaningfully for the first time since Azure PdM; independently-derived phase cuts (25/75) and direction thresholds (6/18) were not copied from any prior domain.
- **Generic core (`src/penoch/**`):** untouched; its confidence-multiplier mechanism (HIGH/MEDIUM tiering by contributor count) was reused as designed, with no domain-side workaround needed.

## Not done, per explicit instruction

No post-reveal tuning. No rescue rerun. No modification of `src/penoch/**`. The single-family (`yMinFamilies=1`) comparison was computed as a preregistered anti-cheat baseline, from Layer-A/B evidence only, and does not alter, retune, or replace the frozen `yMinFamilies=2` v1 result.

**Artifacts:** `artifacts/pmv3-{ingest,mapping,characterization,preregistration,v1-run,v1-singlefamily-baseline,v1-evaluation,v1-classification}.{md,json as applicable}`.

**STOP** — DATA_TEST9 experiment complete.
