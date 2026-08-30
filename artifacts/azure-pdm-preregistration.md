# Azure Predictive Maintenance (DATA_TEST6) — PREREGISTRATION (frozen before implementation)

**Status:** PREREGISTRATION ONLY. No adapter/domain code exists yet; no thresholds/z-cuts/deltas/phase cuts assigned beyond what this document freezes; no Layer-C access performed.
**Built from:** `artifacts/azure-pdm-characterization.md`/`.json` (Layer A/B only). No Layer-C content informed any decision below.
**Central question:** Does the frozen, domain-agnostic PENOCH architecture extract useful cross-family system-state information from admissible (Layer A/B) telemetry+error data, independently and simultaneously across 100 previously-unseen machines, without ever having inspected the maintenance/failure ground truth?
**N:** 100 independent systems (machines), each producing its own trajectory under one shared domain configuration — the first fleet-scale (N=100) PENOCH experiment; all prior domains were N=1 or small-N (C-MAPSS excepted, which predates this stricter freeze-hash-then-reveal discipline).

---

## 1. Information firewall (FROZEN)

| Field / table | Adapter allowed | Context only | Evaluation only | Reason |
|---|---|---|---|---|
| `PdM_telemetry.csv`: `volt`,`rotate`,`pressure`,`vibration` | ✔ (primary evidence, CHARACTERIZE §2/§5) | – | – | Directly measured, mutually independent (CHARACTERIZE §5) |
| `PdM_errors.csv`: `errorID` | ✔ (corroboration-only family, CHARACTERIZE §7.6) | – | – | Resolved as admissible evidence by CHARACTERIZE; not treated as a failure predictor |
| `PdM_machines.csv`: `model` | – | ✔ (reporting/stratification label only) | – | CHARACTERIZE §3.2: significant pressure confound; must not silently enter evidence |
| `PdM_machines.csv`: `age` | – | ✔ (reporting label; anti-cheat baseline input) | ✔ (Age-only baseline, §6) | CHARACTERIZE §9: significant vibration confound (§3.16 Age-only risk) |
| `machineID` | ✔ (system-boundary key only) | ✔ | – | MAP §2: valid independent-system boundary |
| `datetime` | ✔ (chronology/checkpoint key only) | ✔ | – | Never a feature value itself |
| `PdM_maint.csv` (all fields) | ✗ | – | ✔ | Layer C — maintenance/component-replacement outcome table |
| `PdM_failures.csv` (all fields) | ✗ | – | ✔ | Layer C — component failure (ground truth) table |

**Data-flow obligation:** the implementation ships a static-grep test asserting no adapter/domain/pipeline source file contains the substrings `PdM_maint` or `PdM_failures`, and a runtime test asserting the frozen run artifact contains none of those substrings either (mirrors the MetroPT3/Battery firewall-assertion pattern).

---

## 2. Chronology and checkpoint rule (FROZEN)

- Time base: the dense hourly telemetry grid, identical across all 100 machines (CHARACTERIZE §1), `2015-01-01 06:00:00` → `2016-01-01 06:00:00`.
- **Checkpoint = one calendar day of elapsed grid time** (`dayIndex = floor(hoursSinceGridStart / 24) + 1`, capped at 365 so the single trailing hour merges into the final day). This is a **coarser-than-native** grain, directly justified by CHARACTERIZE §4.2: hourly autocorrelation is weak (0.06–0.17 at lag 1h) and collapses to noise within a day — hourly readings are close to independent draws, so a daily aggregate (mean of 24 hourly values) reduces noise variance by roughly the number of samples averaged while sacrificing negligible genuine persistent signal. This is the **opposite** parameter choice from a dataset where drift is genuine and hourly resolution matters — it is derived fresh from *this* dataset's own autocorrelation finding, not copied from any prior domain.
- What advances a checkpoint: elapsed grid time alone (calendar-day boundary), independently per machine.
- Data available at checkpoint `d`: exactly the 24 (or, for the final day, 25) hourly telemetry rows whose timestamp falls in that day for that machine, plus that day's (deduplicated) error occurrences for that machine. No future row ever contributes.
- Gaps: none exist in telemetry (CHARACTERIZE §1: 0 irregular gaps, fully dense); the rule is pre-registered anyway — a day with fewer than 20/24 admissible hourly samples would carry insufficient-data status rather than a computed daily mean, though this condition is not expected to trigger on this dataset.
- Baseline freeze: **fixed, non-rolling**, computed once per machine per channel from the first `baselineDays=30` daily-aggregated values. This is a **deliberate departure from MetroPT3 v2's rolling quiet-anchored baseline** — CHARACTERIZE §4.1 found **no fleet-average temporal drift** in any of the four telemetry channels over the full year (all half-vs-half paired t-tests non-significant). A rolling baseline exists to track genuine slow drift; since no drift was found here, a fixed early-window baseline is the simpler, empirically-justified choice, and is explicitly **not** an import of MetroPT3's parameter value — it is the opposite architecture, chosen because this dataset's own characterization supports it.

---

## 3. Measurable evidence families (FROZEN set — five families, magnitudes below)

All families operate **per machine**, entirely independently — no cross-machine information sharing (consistent with MAP §2's independent-system-boundary finding and CHARACTERIZE §3.1's negligible between-machine heterogeneity, meaning no fleet-pooled baseline is needed or used).

### F1 — Volt deviation
Daily mean `volt`, z-scored against the machine's own fixed baseline mean/std (first 30 days). **Bidirectional**: `|z| >= zDeviation` counts as adverse in *either* direction, because CHARACTERIZE could not and did not determine a true degradation polarity for any channel (no documentation, no Layer-C-informed assumption) — assuming a signed direction would be an unsupported invention. This bidirectional-magnitude design is a direct, honest consequence of that unresolved-polarity finding (MAP §5, CHARACTERIZE §10), not an arbitrary simplification.

### F2 — Rotate deviation
Same construction as F1, on `rotate`. CHARACTERIZE §7.5 found `error2`/`error3` both carry a rotate-depression telemetry signature — F2's own z-score is untouched by that finding (it uses only telemetry), but the anti-stacking rule in §4 below prevents F2 and the error family from being double-counted for the same underlying condition.

### F3 — Pressure deviation
Same construction, on `pressure`. CHARACTERIZE §3.2 found a real, significant `model`-driven stratum difference in raw pressure level; because the baseline is **per-machine** (not per-fleet or per-model), each machine's own baseline already absorbs its own model's characteristic level — model does not need explicit conditioning to avoid this confound structurally, but any evaluation-time correlation with `model` must still be checked (§6).

### F4 — Vibration deviation
Same construction, on `vibration`. CHARACTERIZE §9 found a strong, significant age correlation with per-machine vibration mean/std. As with F3, per-machine baselining absorbs each machine's own age-driven level, but the Age-only anti-cheat baseline (§6) is **specifically motivated** by this finding and must be checked with particular attention to F4's promotion behavior.

### F5 — Error occurrence (corroboration-only, non-solo)
Presence, on a given day, of **any** error row for that machine, collapsed to a single boolean across all five codes — **not** a per-code lane. This is a stronger anti-stacking design than merging just `error2`/`error3`: it structurally subsumes CHARACTERIZE §7.4/§8's specific finding (256 same-timestamp `error2`/`error3` co-occurrences vs ≤14 for any other pair, matching rotate-depression signature) by construction, since no two codes can ever cast two separate F5 votes regardless of which pair co-occurs. *(Pre-run correctness note: an earlier draft of this section described "merging `error2`/`error3` into one effective code"; implementation review before any test/run showed that a single all-codes boolean achieves the same anti-stacking goal more simply and completely, so the single-boolean design below is what was implemented — recorded here per §3.12-style pre-reveal correctness repair, before any test was run.)* Unlike F1–F4, F5 has **no persistence requirement** — CHARACTERIZE §7.3 found errors are sparse, mostly well-separated events (median inter-arrival 150h; only 17.2% of gaps ≤24h), so a single day's occurrence *is* the complete signal; demanding multi-day persistence would make F5 almost never fire, misrepresenting its characterized nature as an event stream rather than a sustained-deviation stream. **F5 can never independently promote a structural decline** (§4) — it exists purely as corroboration, directly reflecting CHARACTERIZE §7.5/§8's finding that each error code's evidentiary content substantially overlaps with a specific telemetry channel's own deviation.

**Explicitly not built:** no regime-conditioning family (CHARACTERIZE §6: no regime structure found in telemetry); no thermal/context family (no such channel exists in this dataset — Azure PdM has no analogue to MetroPT3's thermal veto or Battery's temperature family, so none is invented).

---

## 4. Structural semantics (FROZEN)

| Term | Meaning | Rule |
|---|---|---|
| Family "active" (F1–F4) | `|z| >= zDeviation` sustained for `>= persistDaysFamily` consecutive days | Guards against single-day statistical flukes |
| F5 "active" | error occurred (deduped) on that day | No persistence gate (§3) |
| Structural decline (promotion) | `>= yMinFamilies(=2)` of {F1,F2,F3,F4} active on the same day, **or** exactly 1 of {F1..F4} active **and** F5 active the same day | F5 alone, or F5 with no telemetry corroboration, can never promote — enforces the anti-stacking finding from CHARACTERIZE §8 |
| Contributor set | The specific active families that satisfied the promotion condition on the promotion day | Recorded for reporting/attribution only — since the baseline is fixed (not rolling), no MetroPT3-v2-style contributor-set-driven baseline-gating machinery is needed here |
| Structural recovery | **All** telemetry families in the open contributor set return to `|z| < zDeviation` for `>= persistDaysFamily` consecutive days | Strict multi-family normalization, symmetric with the promotion rule |
| Same-day decline+recovery co-occurrence | **Structurally impossible by construction**: at any day the machine is either in the `open` state (only recovery is evaluated) or not (only promotion is evaluated), never both | No MetroPT3-v2-style retrofit needed — the ordering-safety property is built in from the first implementation, not repaired after a bug is found |
| Cooldown | `>= cooldownDays` must elapse after a recovery before a new promotion is evaluated for that machine | Minimal anti-chatter gap |
| Single open decline per machine | Only one decline can be open at a time per machine; a new promotion cannot occur while one is already open | Matches every prior domain's "no unbounded stacking" discipline |

**Composite signal/metric (minimal, single-input):** one bidirectional `signal_machine_health_tendency` (baseline **50**, floor 0, ceiling 100 — midpoint chosen because CHARACTERIZE found no basis for asymmetric headroom in either direction, unlike Battery/MetroPT3 where a specific mechanistic reason existed for asymmetry); a promoted decline applies delta **−15**, a promoted recovery applies delta **+15** — magnitudes are symmetric and round for the same reason the baseline is centered: no dataset-specific basis for asymmetry was found, so the neutral choice is used rather than importing another domain's magnitude. One mirrored metric `metric_machine_integrity` (identity, POSITIVE orientation).

---

## 5. Frozen numeric envelope (all `experimental: true`, bases recorded in code + run artifact)

| Parameter | Value | Basis |
|---|---|---|
| `baselineDays` | 30 | First calendar month of dense daily-aggregated data provides 30 independent daily means per channel per machine to estimate a stable baseline mean/std; CHARACTERIZE §4.1's no-drift finding justifies treating this window as representative of the whole year, not just its own start |
| `zDeviation` | 2.0 | Conventional two-sigma-type deviation cut on the daily-aggregated per-machine distribution; a round, non-GT-tuned statistical convention, chosen fresh for this dataset's own baseline distributions (not copied from another domain's physical scale) |
| `persistDaysFamily` | 2 | Minimal step above a single day, guarding against one noisy day; also used as the recovery persistence requirement (symmetric) |
| `yMinFamilies` | 2 | Cross-family agreement requirement — generic anti-single-sensor discipline used in every prior PENOCH domain; the *value* (2) is the smallest number that constitutes "agreement," not a value chosen for this dataset's convenience |
| `cooldownDays` | 3 | Minimal anti-chatter gap after a recovery, exceeding `persistDaysFamily` so a just-recovered family cannot immediately re-trigger from residual data driving its own recovery |
| `minDayCoverageHours` | 20 | Pre-registered defensive floor for a trustworthy daily mean; not expected to bind given the fully dense grid (CHARACTERIZE §1) |

No value above was chosen by, or checked against, Layer-C content.

---

## 6. Evaluation protocol and anti-cheat baselines (FROZEN)

Evaluation begins only after the frozen run + hash exist. Pre-declared, descriptive (non-optimizing) questions:

1. **Cross-machine detection alignment:** of the machines with a Layer-C failure record, what fraction had a promoted structural decline whose contributor set was active within a pre-declared 14-day window before the failure? (14 days chosen as a round, comparable window to prior-domain evaluation practice — a methodological convention for comparability, not a domain parameter tied to this dataset's physics.)
2. **Recovery-maintenance alignment:** of the machines with a Layer-C maintenance record, what fraction had a promoted recovery within the same 14-day window (before or after)?
3. **False-positive behavior:** rate of promoted declines on machines/periods with no nearby (±14 days) Layer-C failure record, across the full 100-machine fleet — the central benefit of N=100 over any prior N=1 experiment is a real cross-machine false-positive rate, not an anecdote.
4. **Age-only baseline (§3.16):** correlation between machine `age` and (a) whether a machine ever promotes a decline, (b) which family dominates each machine's promotions — motivated concretely by CHARACTERIZE §9's vibration-age finding; F4-dominated promotions correlating strongly with age would indicate the age confound survived per-machine baselining and must be reported honestly, not explained away.
5. **Regime-only / temperature-only baselines:** **not applicable** — CHARACTERIZE §6 found no regime structure in telemetry and no context/temperature channel exists in this dataset; this is recorded as N/A with justification, not silently skipped.
6. **Single-family/single-sensor baseline:** fraction of promotions driven by exactly the minimum contributor set (2 families) vs. larger agreement; which specific family pair dominates, mirroring the MetroPT3 F1+F5-pneumatic-cluster-style dominance check (a generic pattern, applied fresh here).
7. **Firewall check:** static-grep + runtime assertion that no Layer-C substring reached the frozen run artifact (§1).

No threshold, family, checkpoint, or parameter changes are permitted after Layer-C reveal for this version. Disagreement between any automated summary and this preregistered rubric is resolved in favor of the rubric, with the discrepancy recorded.

---

## 7. Outcomes (pre-registered, per `EXPERIMENT_PROTOCOL.md` §3.17)

- **SUCCESS** — cross-machine detection alignment (§6.1) clears a level that Age-only ordering (§6.4) cannot equally explain; false-positive behavior (§6.3) is not dominated by a small number of chronically-flagged machines; no mandatory-FAILED trigger fires.
- **PARTIALLY INFORMATIVE** — real structural signal exists (declines/recoveries occur, cross-family agreement is genuine) but detection alignment is weak, inconsistent across machines, or partially explained by the age confound.
- **INCONCLUSIVE** — outputs cannot be separated from the Age-only baseline, or the fleet is too homogeneous/thin in Layer-C events to distinguish real detection from chance at this N.
- **FAILED (mandatory triggers only, per protocol §3.17)** — Layer-C leakage into the adapter/domain/run; any post-reveal tuning; core modification made specifically to pass this experiment.

Failure-attribution order (protocol §3.18): dataset limitation → executable adapter → domain configuration → chronology/checkpoint design → generic core invariant. A poor result does **not** by itself justify a core change.

---

## FROZEN CONTRACT (compact)

- **Allowed:** `volt`,`rotate`,`pressure`,`vibration` (telemetry), `errorID` (deduped, corroboration-only) — all Layer A/B, all empirically characterized before this document was written.
- **Context only:** `model`, `age`, `machineID`, `datetime` (labels/boundaries/checkpoints, never features).
- **Forbidden until REVEAL GT:** `PdM_maint.csv`, `PdM_failures.csv` in their entirety.
- **Checkpoint:** daily, per machine, causal, fixed 30-day per-machine baseline (no rolling refresh — no drift found).
- **Families:** F1 volt · F2 rotate · F3 pressure · F4 vibration (bidirectional |z|>=2.0, persist 2 days) · F5 error (deduped presence, corroboration-only, cannot solo).
- **Promotion:** >=2 of F1–F4, or 1 of F1–F4 + F5. **Recovery:** all telemetry contributors quiet for 2 days. Same-day co-occurrence structurally impossible. Cooldown 3 days.
- **Signal/metric:** single bidirectional signal, baseline 50, ±15 per event, symmetric (no basis found for asymmetry).
- **Evaluation:** 14-day alignment windows (methodological convention), Age-only baseline (motivated by CHARACTERIZE), Regime/Temperature-only explicitly N/A, single-family dominance check, firewall assertion.
- **Outcomes:** per protocol §3.17; only leakage/post-reveal-tuning/core-changed-to-pass are mandatory FAILED triggers.
- **Core-change rule:** per protocol §3.18 triage order; not decided here.

*End of preregistration.*
