# DATA_TEST9 (predictive_maintenance_v3.csv) — PREREGISTRATION

**Status: PREREGISTRATION FROZEN.** Built from [pmv3-ingest.md](./pmv3-ingest.md), [pmv3-mapping.md](./pmv3-mapping.md), [pmv3-characterization.md](./pmv3-characterization.md). No Layer-C column (`rul_hours`, `failure_within_24h`, `failure_type`, `estimated_repair_cost`) has been opened for any purpose other than the pure structural cross-tabulations already recorded in INGEST (contradiction checks, missingness-vs-outcome checks) — no value from these columns has informed any design choice below.

## §0. Critical provenance rule — verified BEFORE this document existed

Per the user's explicit instruction: *"complete and freeze/hash the full preregistration before any DATA_TEST9 adapter/domain/test implementation is written. Verify and record this ordering."*

Immediately before this file was written, a full-repository search was run and confirmed empty:

```
find src/adapters domains tests tools artifacts -iname "*pmv3*"
→ (only pmv3-ingest.md, pmv3-mapping.md, pmv3-characterization.md — no adapter/domain/test/tool file)
```

Timestamp of that check: `2026-08-30T16:32:26.754Z`. No `src/adapters/pmv3/**`, `domains/pmv3/**`, `tests/pmv3/**`, or `tools/*pmv3*` file existed at that moment. This preregistration (`.md` + `.json`) is then frozen and hashed (§Freeze below) and only *after* that hash is recorded does any implementation file get created — verified again immediately before the first implementation file is written (recorded in `pmv3-v1-run.json`'s `preRegistrationOrderingCheck` field at FREEZE RUN time).

## §1. Architecture-applicability finding

Unlike DATA_TEST7 (no chronology) and DATA_TEST8 (no chronology **and** no non-circular evidence-to-outcome relationship), DATA_TEST9 has both a genuine per-machine chronology (20 machines, ~1,150–1,300 monotonically timestamped rows each, over 2 weeks) and a genuine, non-circular separation between ordinary telemetry (5 sensor channels) and outcome (`rul_hours`/`failure_within_24h`/`failure_type`). **PENOCH's full longitudinal architecture — direction, persistence, cross-family promotion, recovery, phase transition — is expected to be genuinely exercisable here**, not structurally inert as in DATA_TEST7, and not rejected outright as in DATA_TEST8.

## §2. Identity, chronology, checkpoint policy

- **systemId** = `machine_id`, rendered as `pmv3-mNN` (20 systems, N=20).
- **Chronology** = `timestamp`, strictly ascending per machine (verified in MAP).
- **Checkpoint** = one CSV row per machine, processed in native file order. No aggregation grid is invented; intervals are irregular and are used as-is (MAP).

## §3. Evidence design (Layer A → B)

**Channels (5, independent):** `vibration_rms`, `temperature_motor`, `current_phase_avg`, `pressure_level`, `rpm`. All five are bidirectional (|z|-based): CHARACTERIZE gives an explicit physical reason for `rpm`'s bidirectionality (mechanical binding vs. control/electrical fault), and no documentation exists to justify a one-sided treatment for any of the other four either, so all five are treated symmetrically rather than assuming an arbitrary direction.

**Regime conditioning:** baseline statistics are computed **per `(machine_id, operating_mode, channel)`** — never pooled across machines (CHARACTERIZE §Regime conditioning), and never across `operating_mode` values.

**Baseline construction (fixed, not expanding):** for each `(machine, operating_mode, channel)`, the baseline mean/std is computed **once**, from the first `baselineTicksPerMode` = **15** valid (non-missing) readings of that channel observed for that machine while in that operating mode, in chronological order — then **frozen** for the remainder of that machine's run. This mirrors the Azure PdM precedent of a fixed initial-window baseline (not an expanding/rolling one), adapted from a fixed *calendar* window to a fixed *valid-sample-count* window because (a) sampling intervals are irregular here, and (b) CHARACTERIZE identified a concrete risk specific to this dataset: with 2–3 failure/repair episodes per machine inside just a 2-week window, an *expanding* baseline could be gradually contaminated by an ongoing fault (the running mean would drift toward the "new bad normal" and suppress future detection) — a fixed early-window baseline avoids this by never being updated once set. This carries the standard, explicitly disclosed assumption (shared with the Azure PdM precedent) that a machine's earliest readings in a given mode are more likely to reflect its normal operating envelope than a randomly chosen later window; this is not verified against Layer C and is stated as a limitation.
- Before 15 valid same-mode readings have been observed for a given machine/channel, **no evidence is emitted** for that channel at that tick (insufficient-baseline skip — not treated as healthy, not imputed).
- A channel's baseline is per `operating_mode` independently — a machine's `idle` baseline and `peak` baseline for `vibration_rms` are two separate, independently-warmed-up baselines.

**Adverse-tick threshold:** `|z| >= zDeviation` = **2.0**. Basis: the conventional two-sigma statistical-outlier convention, applicable in the complete absence of documented engineering thresholds for this dataset; this is a generic statistical constant, not a dataset-specific "numeric envelope" being reused from a prior domain in the sense `EXPERIMENT_PROTOCOL.md` §4 warns against (no prior domain's *tuned* magnitude is being imported here — the design questions this dataset poses, such as the fixed-vs-expanding-baseline risk above, were worked out fresh for this dataset's own shape).

**Sustained-channel gate (anti single-tick noise, §3.9):** a channel counts as a "sustained-adverse contributor" only after `persistTicks` = **2** *consecutive* adverse ticks in that channel (in that mode); a single noisy tick alone never contributes. The same `persistTicks` value governs the symmetric recovery-side persistence requirement (§ below), by design.

**Cross-family promotion:** at any tick, if the number of channels simultaneously satisfying the sustained-adverse gate is `>= yMinFamilies` = **2** (of 5), and no adverse episode is currently open for that machine, promote **one** `pmv3_structural_decline` event, with contributors = every channel currently sustained-adverse at that tick. Basis: minimal cross-family agreement above one, re-derived independently for this dataset's own 5-channel evidence space (not copied from any prior domain's specific channel count or vote requirement) — the general anti-single-sensor-spike principle is standing protocol (§3.9); the number "2" here is the smallest value consistent with that principle for a 5-channel space, chosen the same way it would be chosen fresh for any first-time multi-sensor domain.

**Cooldown / open-episode discipline (anti-stacking, §3.9):** while an episode is `open` (a decline has been promoted and not yet recovered), only recovery is evaluated for that machine — a new decline cannot be promoted on top of an open one. This structurally prevents same-tick decline+recovery co-occurrence and unbounded re-promotion from one sustained excursion, mirroring the Azure PdM precedent's `open` flag.

**Recovery:** once open, recovery is promoted when **all** currently-open contributing channels return to and remain `|z| < 2.0` for `>= persistTicks` (=2) consecutive valid ticks in the same operating mode as the comparison (§3.10 comparable-conditions requirement). Missing/insufficient-baseline ticks do not advance or reset the consecutive counters (carried unchanged, "no information," matching the Azure PdM precedent's `continue` behavior) — they neither confirm nor break persistence.

**Confidence tiers (drives the core's existing confidence-multiplier mechanism, no new mechanism introduced):** a promoted decline or recovery event's candidate confidence is **HIGH** if `>=3` channels contributed, otherwise **MEDIUM** (contributors are always `>=2` by the promotion-gate construction, so exactly two confidence values are reachable). The core applies its own fixed `CONFIDENCE_MULTIPLIERS` (`HIGH:1.0, MEDIUM:0.6`) to the domain's single configured `±15` step, so effective signal movement is `-9`/`+9` at MEDIUM and `-15`/`+15` at HIGH — no domain-side hand-tiering of the delta magnitude is introduced; the existing core mechanism does the tiering, as designed.

## §4. Forbidden and context fields (restated from MAP)

- `hours_since_maintenance`: **FORBIDDEN**. Never read by `src/adapters/pmv3/**` or `domains/pmv3/**`. Statically grep-tested absent from those directories. Reserved exclusively for the Age-only anti-cheat baseline, computed by a separate evaluation script reading the raw CSV directly.
- `ambient_temp`, `machine_type`: **CONTEXT**, documented, not used algorithmically (CHARACTERIZE).
- `rul_hours`, `failure_within_24h`, `failure_type`, `estimated_repair_cost`: **EVALUATION_ONLY (Layer C)**. Never read, parsed, or referenced by `src/adapters/pmv3/**` or `domains/pmv3/**`. The loader (`load.ts`) selects columns from the CSV by an explicit named allowlist that does not include these four columns' header names — it never looks up their column indices. Evaluation tooling (a separate Python script, run only after the frozen run + independently re-verified hash exist) opens these columns for the first time, matching frozen-run checkpoints back to raw CSV rows by `(machine_id, timestamp)`.

## §5. Domain model (frozen numeric parameters, all `experimental: true`)

| Parameter | Value | Basis |
|---|---|---|
| `signalBaseline` | 50 | Neutral midpoint; no basis found for asymmetric headroom in either direction |
| `declineDelta` (configured) | -15 | One round symmetric step on the 0–100 scale; confidence-scaled by the core to -9 (MEDIUM) / -15 (HIGH) |
| `recoveryDelta` (configured) | +15 | Mirrors decline delta; bidirectional treatment justified in CHARACTERIZE (no evidence any of the 5 channels is one-directional-only) |
| `phaseCut_critical` | metric `<= 25` | Symmetric quartile band below the baseline-50 center, independently derived for this domain (not copied from Azure PdM's 20/80 split) |
| `phaseCut_healthy` | metric `>= 75` | Symmetric quartile band above center |
| `phaseCut_watch` | default (else) | — |
| `directionSlight` | 6 | ≈ 0.4× this domain's own HIGH-confidence effective step (15) — a fresh derivation from this domain's own arithmetic, not copied from any prior domain's number |
| `directionSignificant` | 18 | ≈ 1.2× this domain's own HIGH-confidence effective step — more movement than one full HIGH event, a fresh derivation |
| `baselineTicksPerMode` | 15 | See §3 |
| `zDeviation` | 2.0 | See §3 |
| `persistTicks` | 2 | See §3 |
| `yMinFamilies` | 2 | See §3 |

## §6. Anti-cheat / null baselines (§3.16, mandatory)

1. **Age-only**: does a threshold on `hours_since_maintenance` (flag-count-matched to PENOCH's promoted set) achieve comparable precision/recall against `failure_within_24h`?
2. **Regime-only**: does `operating_mode == 'peak'` alone, or `peak`-time density, explain most of the alignment?
3. **Single-family-only**: does relaxing `yMinFamilies` to 1 (single best channel, still requiring the `persistTicks` sustained gate) produce a promoted-episode set that is nearly identical to the `yMinFamilies=2` cross-family requirement — i.e., is cross-family agreement adding anything?
4. **Density-only chance floor** (Azure PdM precedent): what fraction of ticks would already fall inside a trailing detection window purely from event-density, independent of any real relationship to failure timing?

## §7. Evaluation questions (Layer C opened only after freeze + hash + independent verification)

- **Q1 — event alignment:** does a `pmv3_structural_decline` promotion occur within a preregistered lookback window before the onset of an actual `failure_within_24h` 0→1 transition, at a rate clearly above the density-only chance floor (§6.4)?
- **Q2 — recovery correlate:** does a declared `pmv3_structural_recovery` align with a `rul_hours` upward reset (a real repair event), rather than with ordinary regime-driven normalization?
- **Q3 — false positives:** what fraction of promoted decline episodes have no actual failure onset within the lookback window, fleet-wide, and is this concentrated in a few chronic machines or spread evenly?
- **Q4 — anti-cheat comparison:** report §6.1–6.4 against Q1/Q3.
- **Q5 — pre-committed qualitative/quantitative coherence check (stated now, scored blind against Layer C only after freeze):** the dominant contributing channel(s) of a promoted episode are hypothesized, **before Layer C is opened**, to correspond to `failure_type` as follows — `vibration_rms`/`rpm`-dominant → `bearing`; `temperature_motor`/`current_phase_avg`-dominant → `motor_overheat` or `electrical`; `pressure_level`-dominant → `hydraulic`. This mapping is frozen here and scored, not adjusted, after reveal.
- **Q6 — firewall:** static grep + runtime assertion that no Layer-C column name or the string `hours_since_maintenance` appears in `src/adapters/pmv3/**` or `domains/pmv3/**`; re-verified against the sealed run artifact immediately before Q1–Q5 are computed.

## §8. Outcome classes (§3.17, standard — no dataset-specific class needed this time)

| Class | Trigger for this dataset |
|---|---|
| **SUCCESS** | Q1 event alignment clearly beats the density-only floor and all of §6.1–6.3; Q5 hypothesis substantially confirmed; firewall clean |
| **PARTIALLY_INFORMATIVE** | Some real signal beyond the anti-cheat baselines, but one or more of Q1/Q3/Q5 is weak or mixed |
| **INCONCLUSIVE** | Cannot be separated from Age-only/Regime-only/single-family baselines, or N=20 gives insufficient power for the specific sub-question |
| **FAILED** | Layer-C leakage; post-reveal tuning; core modification made specifically to pass this domain (mandatory triggers, §3.17) |

## §9. Core-change rule

Standard §3.18 triage order (dataset → adapter → domain ontology → chronology/checkpoint → generic core). Not decided here; decided only at CLASSIFY, after EVALUATE, and only if a poor result cannot be attributed to any of the first four levels.

## §10. Firewall statement

`src/adapters/pmv3/**` and `domains/pmv3/**` never open, parse, or reference `rul_hours`, `failure_within_24h`, `failure_type`, `estimated_repair_cost`, or `hours_since_maintenance`. Evaluation tooling is a separate Python script (`tools/_pmv3_eval_post.py`), reading the raw CSV independently, run only after `tools/freeze-pmv3-v1-run.ts` has sealed a run artifact and `tools/_verify_pmv3_runhash.ts` has independently re-confirmed its `runHash`.

**PREREGISTRATION FROZEN.** No adapter/domain/test code exists yet (§0). Implementation may now begin.
