# MetroPT3 v2 — Evidence Preregistration (frozen before implementation)

**Status:** PREREGISTRATION FROZEN (v2) · developed from v1's frozen evaluation + read-only failure analysis, treated as developmental evidence only · **no adapter/domain code changed yet · no PENOCH run · no new Layer-C access**
**Amendment history:** amended once, pre-implementation / pre-runHash / pre-Layer-C — see **§3.1A** and the **Amendment Log** below. Original §3.1 text is preserved verbatim; the amendment clarifies, not overwrites.
**Dataset contract:** `metropt3-aircompressor` — already CHARACTERIZED (`artifacts/metropt3-characterization.md`, unchanged, reused as-is)
**Prior experiment:** `metropt3-v1` — **permanently FROZEN, outcome INCONCLUSIVE, core modification NOT justified.** `artifacts/metropt3-v1-run.json`, `artifacts/metropt3-v1-evaluation.json`, `artifacts/metropt3-v1-results.md` are historical record and are **not reopened, not edited, not superseded in place.**
**Contract after this document:** EVIDENCE_PROPOSED (v2) — a new experiment version on the same dataset contract
**Actor:** `metropt3-preregistration-v2`
**Machine copy:** `artifacts/metropt3-v2-preregistration.json`

**Standing constraints (unchanged from v1):** PENOCH core, all other domains/adapters, and every v1 frozen artifact are untouched. This document changes nothing on disk except itself and its machine copy — no adapter, no domain file, no test, no run.

---

## 0. What v2 is and is not

v1 asked: *can frozen PENOCH generic logic, fed only ordinary APU telemetry under preregistered regime conditioning, express normal→abnormal→deterioration→recovery without knowing when failures or maintenance occurred?* v1's answer was **INCONCLUSIVE**, and a read-only failure analysis (developmental evidence for this document) traced every flagged symptom to a specific, named mechanism in the v1 **adapter** or **domain configuration** — none to the generic engine.

v2 asks a narrower, mechanism-targeted question:

> **Do the three mechanism-level artifacts identified in v1 (stale single-window baseline, a same-bucket promotion/recovery ordering defect, and an asymmetric bounded-metric envelope) materially change the outcome once removed — or does the same telemetry remain INCONCLUSIVE even absent them, which would point the limitation toward the dataset rather than the adapter?**

v2 is **not** a re-tuning pass toward the four now-known failure dates, and it is **not** a redesign of the evidence families, the checkpoint grain, the promotion-vote structure, or the recovery-semantics rulebook — none of those were shown broken. Everything not listed in §3 below is **carried forward from v1 unchanged**, precisely because it was not implicated by any identified mechanism.

**Layer-C discipline for v2:** v1's Layer C (four Air-Leak events, three maintenance timestamps) was already revealed during v1's post-freeze evaluation and is on record. This document does **not** pretend otherwise. But **no specific date, interval, or event count from Layer C was used to choose, size, or justify any change below** — every change is justified from the v1 trajectory's own statistics (calendar-time correlation, bucket-level co-occurrence, arithmetic of the metric ledger) or from sampling/physics, exactly as v1's own preregistration was built. The runtime firewall (`assertNoLayerCStrings`, forbidding literal failure/maintenance strings from the adapter's evidence path) is carried forward unchanged and will be re-asserted by test before any v2 run.

---

## 1. Carried forward from v1, unchanged (not implicated by any identified mechanism)

| Element | v1 definition | Why unchanged |
|---|---|---|
| Chronology / checkpoint grain | 5-minute wall-clock causal buckets (`checkpointBucketSec=300`) | Bucket size was never shown to cause age-drift, chatter, or saturation |
| Gap handling | soft gap >60s, hard gap >30min breaks episode continuity, no interpolation | Not implicated |
| Load-class conditioning | `under_load` (`DV_eletric≥0.5`), `off_or_offload` (`COMP≥0.5`), `other`; MPG unused (COMP-coupled) | Physical/regime definitions, not a failure mechanism |
| Evidence families F1–F6 | Same raw variables, same conditioning, same interpretation (`artifacts/metropt3-preregistration.md` §3) | Measurement definitions were not shown broken — only the *baseline statistics feeding them* were |
| F1+F5 pneumatic-cluster de-duplication | Shared pneumatic plant ⇒ one independent vote | Physically correct; reduces family diversity but is not itself a defect |
| Thermal veto | F4 alone can never promote structural decline; needs ≥1 non-thermal independent vote | Correctly implemented in v1 (tests cover it); F4's *frequent co-participation* is explained by the baseline mechanism (§3.1), not by a broken veto |
| Promotion-vote numerics | `yMinFamilies=2`, `ySpanBuckets=12`, `cooldownBuckets=36`, `rearmQuietBuckets=72`, `minSamplesInClass=5`, `zEnter=2.0`, `zExit=1.0`, `spikeCapZ=6.0`, `persistBuckets=6`, `persistBucketsThermal=12`, `thermalSettleBuckets=3` | None were shown to individually cause a flagged symptom |
| Recovery semantics rulebook | v1 §5 strict multi-family in-class normalization; forbidden false-recovery list (offload-only, cooling-only, single-bucket, gap-credit, regime-flip-only) | The *rule* was not shown wrong — only a *sequencing defect* around it (§3.2) |
| Context family F6 | LPS primary, Oil_level/Pressure_switch/Caudal_impulses secondary, zero structural weight | Not implicated |
| Evaluation firewall (Layer A/B/C) | Layer C forbidden from adapter path; runtime string-leak assertion; separate post-hash eval tool | Carried forward as a hard technical control |
| Anti-cheat baseline set | age-only, regime-only, temperature-only, single-family | Same four baselines re-run against v2; this is how §5 below is checked |
| Outcome classes | SUCCESS / PARTIALLY INFORMATIVE / INCONCLUSIVE / FAILED, mandatory FAILED triggers (v1 §10) | Rubric itself was not implicated — v2 is judged by the identical bar |
| Core-change escalation rule | Poor result ≠ core change; core changes are a separate task | Reaffirmed below (§6) |

**Deliberately not revisited:** minSamplesInClass, zEnter/zExit, persistence counts, cooldown/rearm windows, checkpoint size. Widening or narrowing any of these toward the four known events would be exactly the kind of Layer-C-shaped tuning this document is instructed to avoid; none were named as a failure mechanism, so none move.

---

## 2. Developmental evidence this document is built from

From `artifacts/metropt3-v1-evaluation.json` and the read-only failure analysis (chat record, not a repo artifact):

| Observed symptom (v1, frozen) | Traced mechanism | Source |
|---|---|---|
| Integrity vs. calendar time Spearman ρ ≈ **−0.777** | Family z-scores computed against a **single fixed baseline window** (first ~7 days, Feb 2020) for the entire 7-month run; any seasonal/non-stationary drift after that window reads as "deviation" regardless of wear | `features.ts` `buildBucketEvidence`, `nBase = min(baselineBuckets, buckets.length)` |
| F4 (oil-thermal) present in **90.2%** of declines | Same fixed-baseline mechanism, applied to the one channel (`Oil_temperature`) most exposed to ambient/seasonal drift | same |
| 18 structural declines before the first documented event (spanning 2020-03-06 → 04-12) | Same fixed-baseline mechanism — an early false-positive storm is exactly what a baseline that goes stale over months would produce | `metropt3-v1-evaluation.json.falsePositives` |
| 7 same-bucket decline+recovery pairs (flagged `false_recovery_offload_pattern_suspected`) | `buildMetroEvents` sets `openDeteriorationBi = e.bucketIndex` on promotion, then evaluates recovery eligibility for `openDeteriorationBi !== null` **in the same loop iteration**, against a *different, independent* family that may simultaneously sit inside its own improving band | `features.ts`, decline-promotion block immediately followed by the recovery-check block, both keyed on the same `i` |
| Integrity collapses to 0 by ~2020-03-28 and never leaves the floor | Ledger nets 41×(−16) + 17×(+10) ≈ −486 against a baseline of 60 on a [0,100] bounded metric — deterministic given this event count and this magnitude asymmetry, not a core clamp defect | `domains/metropt3/metropt3-domain.ts` deltas; `src/penoch/signals/computeSignals.ts` generic clamp (shared by every domain, not metro-specific) |

None of these four mechanisms make reference to F1–F4's actual dates or M1–M3's actual dates. That is what makes them eligible to motivate a v2 change under this document's constraint.

---

## 3. v1 → v2 changes (complete list)

### 3.1 — Baseline mechanism: fixed single window → quiet-anchored rolling window

| | |
|---|---|
| **What changes** | Per-family, per-load-class baseline statistics (mean/std used to compute every z-score) are no longer frozen from the first ~7 days of the run. They are recomputed periodically from a trailing window, using only buckets that were **quiet** for that specific family (not inside an open deterioration block, and not itself adverse for that family at the time). |
| **Failure mechanism motivating it** | §2 row 1–3: a single stale baseline manufactures both an age-like trend and an early false-positive storm as ordinary conditions drift away from a 7-day snapshot taken in February. |
| **Layer** | **Executable adapter** (`src/adapters/metropt3/features.ts` — baseline computation, not a domain ontology value, not core) |
| **Frozen v2 parameters** (all `experimental: true`, basis = sampling/physics only) | `baselineMode: "quiet_anchored_rolling"` (v1: `"fixed_early_window"`) · `baselineInitBuckets: 2016` (~7d, v1's original value, used only to bootstrap before the first refresh — unchanged because the *length* was never shown flawed, only its *permanence*) · `baselineWindowBuckets: 4032` (~14d trailing window; doubled from v1's static window because a quiet-only window has fewer eligible buckets than an unfiltered one of the same length) · `baselineRefreshBuckets: 288` (~1d refresh cadence — daily is far shorter than the ~7-month span, avoiding overfitting to any single bucket, and matches the coarsest drift timescale of interest) · `minQuietBaselineSamples: 30` (a refresh only replaces the standing baseline cell if it has at least this many qualifying quiet in-class bucket-means; below that, the previous baseline is retained rather than swapped for a thin sample) |
| **Quiet-bucket definition (frozen)** | A bucket qualifies for family *F*'s baseline refresh iff: (a) no open deterioration block at that bucket (`openDeteriorationBi === null`), **and** (b) family *F* itself is not in its adverse band at that bucket. Gating is per-family, not global — an episode open in one family does not exclude a different, unrelated family's quiet buckets from its own refresh. |
| **Independent prediction (Layer-C-free)** | (a) Age-only anti-cheat Spearman(calendar time, integrity) should be **substantially smaller in magnitude** than v1's −0.777. (b) F4's share of declines should **decrease** from v1's 90.2% if seasonal baseline mismatch was the dominant driver of thermal-family dominance. (c) Structural declines in the first 30 calendar days of the run should be markedly fewer than v1's 18. |
| **Explicit falsification condition** | If (a)–(c) remain approximately unchanged under the new baseline mechanism, that falsifies "stale baseline" as the primary driver and points to a different, unremoved cause (e.g. F4's channel being intrinsically more reactive regardless of baseline recency, or a genuine slow trend correlated with calendar time for reasons outside this mechanism). This document does not assume the prediction will hold. |
| **What this does not claim to fix** | There is still no ambient/environmental channel in this dataset (§ dataset limitation, unchanged). A rolling baseline cannot fully separate genuine slow degradation from genuine seasonal drift — it only stops using a *single stale snapshot* as the reference for the whole run. A rolling baseline can also mask truly slow degradation as "the new normal" if it drifts slower than the window and never opens an episode long enough to be excluded from its own quiet-refresh. This trade-off is accepted, not resolved, and is recorded as a v2 risk (§7). |

> **⚠ Amended, pre-implementation.** The "Quiet-bucket definition (frozen)" row above was found internally self-contradictory before any v2 implementation, test, run, runHash, or Layer-C access: clause (a) names the single, global `openDeteriorationBi` flag as it exists in v1's actual code, while the row's own closing sentence requires gating to be "per-family, not global" — these cannot both hold as literally written. The row above is preserved verbatim as the original frozen text for the historical record. **§3.1A below is authoritative for implementation.** See the Amendment Log for full detail.

### 3.1A — Amendment: quiet-bucket gating clarification (frozen, pre-implementation)

**Amended:** before any v2 adapter code, test, run, runHash, or Layer-C access. Supersedes the "Quiet-bucket definition (frozen)" row in §3.1 above **for implementation purposes only**; that row is not deleted or rewritten and remains the historical original.

**Reason for amendment:** the original clause (a) — "no open deterioration block at that bucket (`openDeteriorationBi === null`)" — refers to v1's single, engine-wide flag, not a per-family one. Read literally, an episode open in *any* family would exclude buckets of *every* family from baseline refresh, directly contradicting the row's own "per-family, not global" sentence. Implementing literal clause (a) would violate that sentence; implementing true per-family gating with v1's existing state is not possible without inventing new state — which this amendment now defines explicitly, rather than leaving to be chosen silently during implementation.

**Intended rule: per-family gating**, restated deterministically:

A bucket at index `t` qualifies for family `F`'s baseline refresh iff:

1. `F` is not a contributor to the currently open deterioration episode, if one exists; **and**
2. `F` is not in its own adverse band at bucket `t`; **and**
3. all other already-frozen quiet-window eligibility requirements are satisfied.

**Open-episode contributor set (frozen, deterministic derivation):**

- When a deterioration episode is promoted, capture the set of evidence families whose adverse votes actually counted toward that promotion, after all already-frozen de-duplication/veto rules (F1+F5 pneumatic-cluster de-duplication, thermal veto) have been applied.
- That contributor set remains fixed for the lifetime of that open episode.
- When the episode closes under the already-frozen recovery rule (§1, v1 §5 rulebook, unchanged), the contributor set is cleared.
- A family that did **not** contribute to the open episode remains eligible for its own baseline refresh, provided it independently satisfies its own per-family quiet criteria (condition 2 above).
- A non-contributing family that itself enters its own adverse band is excluded by condition (2) alone — this does **not** mutate the contributor set of the open episode.

**What this amendment does and does not introduce:** no new threshold, weight, window length, z-cut, promotion rule, recovery rule, evidence family, or generic-core behavior is introduced. The contributor set is **derived state** (computed directly from which families' votes counted toward an already-frozen promotion decision) — it is not a tunable parameter, and nothing about §1's carried-forward promotion-vote numerics or thermal veto changes.

**Independent prediction (Layer-C-free), unchanged from §3.1:** unrelated-family baseline refreshes are not frozen merely because another family contributed to an open deterioration episode — i.e. the three §3.1 predictions (reduced age-Spearman magnitude, reduced F4 decline share, fewer early-window declines) are exactly as stated in §3.1 and are not altered by this amendment. This amendment makes the already-preregistered "per-family, not global" rule executable and deterministic; it does not add a new prediction or change an existing one.

**Scope:** this is a preregistration clarification/amendment, made before implementation and before any runHash, exactly as v1 itself distinguished "pre-reveal correctness repairs" (v1 §5) from post-reveal tuning. It is recorded here explicitly, not silently folded into implementation.

### 3.2 — Promotion/recovery control-flow: same-bucket eligibility ordering

| | |
|---|---|
| **What changes** | A structural decline promotion and a structural recovery are never evaluated as eligible for the same `bucketIndex`. Recovery eligibility for a given deterioration block begins strictly at the bucket **after** the bucket where that block was opened, not within the same iteration. |
| **Failure mechanism motivating it** | §2 row 4: `buildMetroEvents` sets `openDeteriorationBi = e.bucketIndex` on promotion and immediately falls through into the recovery-eligibility check for that same `openDeteriorationBi !== null`, in the same loop pass over the same `i`. Because each family's adverse/improving classification is independent, a *different* family can simultaneously sit inside its own improving band, producing a decline and a "recovery" stamped with the identical bucket timestamp. This is a control-flow ordering property of the promotion loop, not an oscillating machine state. |
| **Layer** | **Executable adapter** (`src/adapters/metropt3/features.ts`, `buildMetroEvents` sequencing — a code-correctness fix, not a numeric parameter, not a domain ontology value, not core) |
| **Frozen v2 rule** | No new numeric parameter. Structural rule: `recovery eligibility bucketIndex > promotion bucketIndex` for the block currently open. Equivalent to requiring the recovery check to read the *pre-iteration* value of `openDeteriorationBi` rather than the value just set in the same pass. |
| **Independent prediction (Layer-C-free)** | Same-bucket decline+recovery co-occurrence count must be **exactly 0** in v2 — this is a structural guarantee of the corrected ordering, not a statistical hope, and is checkable directly from the trajectory with no Layer C involved. |
| **What this does not claim to fix** | This does not change whether recovery *ever* fires correctly per v1 §5's semantic rulebook (untouched, §1) — it only removes one specific, identified way for a decline and a recovery to be misattributed to the same instant. |

### 3.3 — Signal-delta / metric-envelope symmetry (domain configuration)

| | |
|---|---|
| **What changes** | Two structural constraints are frozen on the domain model's numeric envelope; the exact magnitude is **deferred to implementation**, exactly as v1 deferred its own signal deltas (`signalDeltaAssigned: false` at preregistration, assigned once pre-reveal at implementation with basis recorded in the freeze artifact). |
| **Failure mechanism motivating it** | §2 row 5: v1's ledger (41×−16 + 17×+10 ≈ −486 against a baseline of 60 on [0,100]) floors the metric by deterministic arithmetic given this event count, independent of whether the events are "real." An asymmetric decline/recovery magnitude (\|−16\| > \|+10\|) guarantees floor-ward drift whenever decline and recovery counts are merely comparable, not only when they are truly lopsided. A baseline of 60 on a [0,100] envelope independently gives 1.5× more downside room than upside room before hitting a bound, compounding the same directional bias a second way. |
| **Layer** | **Domain configuration** (`domains/metropt3/metropt3-domain.ts` — signal deltas and metric baseline value; this is Layer-B domain interpretation, the same category v1 itself deferred to implementation, not the generic engine and not adapter control flow) |
| **Frozen v2 constraints** | (i) `magnitude(recoveryDelta) = magnitude(declineDelta)` — the two impacts must be equal and opposite, removing the a-priori bias toward the floor. (ii) `baselineSignalValue = (minimum + maximum) / 2` — the starting point must sit at the metric envelope's midpoint, removing the second, independent source of the same bias. (iii) `signalDeltaAssigned: false` at this preregistration stage — the exact shared magnitude is assigned once, pre-reveal, at a future IMPLEMENT ONCE stage, from domain/physics basis, exactly as v1's own deltas were assigned — **not** from the event count this document already knows about, and **not** from Layer C. |
| **Independent prediction (Layer-C-free)** | Given a decline:recovery event ratio of comparable order to v1's (~2:1), the v2 metric should **not** collapse to a bound and remain pinned there for the majority of the run; specifically, the fraction of v2 trajectory checkpoints sitting at the floor or ceiling should be materially lower than v1's near-total floor occupancy from 2020-03-28 onward. This is a comparison against the metric's own bound-occupancy statistic, not against any Layer-C timestamp. |
| **Explicit falsification condition** | If v2 still saturates at a bound for most of the run even after symmetric magnitude and a centered baseline, that falsifies "magnitude asymmetry" as a sufficient explanation and indicates the underlying decline:recovery *event-count* imbalance (independent of magnitude) is itself large — which, after §3.1's baseline correction, would be a materially different and more interesting finding than v1's. |
| **What this does not claim to fix** | Symmetric magnitude does not by itself reduce or validate the *number* of promoted events — that is downstream of §3.1. If §3.1 does not reduce the false-positive rate, symmetric magnitude alone will slow, not prevent, eventual floor saturation. |

---

## 4. What was considered and deliberately not changed

| Considered | Why rejected |
|---|---|
| Widening `zEnter`/`zExit` to reduce declines directly | Would shrink the false-positive count by construction, in a direction chosen with knowledge of "the count was too high relative to 4 known events" — exactly the Layer-C-shaped tuning this document is instructed to avoid. Not a named mechanism failure. |
| Increasing `yMinFamilies` above 2 | Not shown to be the cause of any flagged symptom; would also further shrink an already-thin independent-family pool (§ dataset limitation: F1+F5 clustering). |
| Changing checkpoint bucket size | Never implicated in the failure analysis. |
| Adding a synthetic ambient/temperature proxy from `Oil_temperature` during off/offload periods | Physically plausible but speculative and untested; would introduce a new, unvalidated evidence channel rather than fixing an identified mechanism. Left as a documented open idea, not a v2 change. |
| Relaxing the thermal veto (allow F4 to solo-promote) | Not implicated — the veto behaved as designed; F4's *frequency of co-participation*, not its ability to solo-promote, was the flagged issue, and §3.1 targets that directly. |

---

## 5. Evaluation questions for v2 (frozen, in addition to v1's unchanged §9)

All of v1's original evaluation questions (`artifacts/metropt3-preregistration.md` §9, ten questions) apply unchanged to v2's frozen run. Added for v2, all checkable **before** any Layer-C re-reveal:

1. Is age-only Spearman(time, integrity) reduced in magnitude vs. v1's −0.777? By how much?
2. Is F4's share of declines reduced vs. v1's 90.2%?
3. Are structural declines in the run's first 30 calendar days fewer than v1's 18?
4. Is the same-bucket decline+recovery co-occurrence count exactly 0?
5. What fraction of v2 trajectory checkpoints sit at the metric floor or ceiling, vs. v1's near-total floor occupancy from 2020-03-28 onward?
6. Do any of 1–3 fail to move (§3.1's falsification condition) or does 5 still saturate (§3.3's falsification condition)? If so, record that plainly — it is a valid, informative v2 outcome, not a defect in v2.

Post-reveal (same firewalled pattern as v1 — separate tool, after run hash exists), v1's failure-by-failure and maintenance-recovery tables (§ v1 results, "Failure-by-failure", "Maintenance / recovery") are recomputed against the v2 trajectory for direct, apples-to-apples comparison. This is evaluation, not design, and happens after v2's own run hash exists — identical discipline to v1.

---

## 6. Core-change escalation (reaffirmed)

No generic-engine (`src/penoch/**`) change is included in v2. The read-only failure analysis found every flagged v1 symptom fully explained by a named adapter or domain-configuration mechanism; none required, or was shown to require, a domain-independent core invariant to be at fault. Per protocol, a poor domain result does not itself justify a core change, and none is proposed here. If v2's own frozen run later surfaces a genuinely domain-independent core invariant failure, that must be documented and escalated as a **separate** integrity/architecture task with its own hash-baseline update — never folded into this dataset experiment.

**CORE MODIFICATION JUSTIFIED (pre-run determination): NO.**

---

## 7. Unresolved risks carried into v2

1. **No ambient/environmental channel exists in this dataset.** A rolling baseline (§3.1) cannot fully distinguish genuine seasonal drift from genuine slow wear — it only stops anchoring the whole run to one stale week. This is a dataset limitation, not something v2 resolves.
2. **Rolling baseline can mask slow degradation as "new normal"** if it drifts slower than the window length and never opens a long-enough episode to be excluded from its own refresh. Accepted trade-off, not solved.
3. **N=1 APU, single continuous stream** — unchanged from v1; no cross-unit comparison is possible under v1 or v2.
4. **`under_load` remains ~16% of rows** — unchanged; load-conditioned families remain statistically thin regardless of baseline or delta changes.
5. **Layer C remains thin and homogeneous** (4 same-type events, 3 maintenance timestamps) — unchanged; this bounds how much any recall/precision-style claim could ever mean, for v1 or v2.
6. **F1+F5 pneumatic-cluster dependence** still limits true independent-vote diversity to effectively 4 families, not 5 — unchanged from v1.
7. Symmetric-magnitude and centered-baseline (§3.3) remove an *a-priori* bias but do not guarantee a "successful" trajectory shape — a genuinely unhealthy APU that declines far more than it recovers should still trend toward the floor, and v2 must not be read as broken if it does, provided that trend is no longer explainable by pure baseline staleness (§3.1's own falsification check disambiguates this).

---

## 8. Compact FROZEN CONTRACT (v2)

- **Unchanged from v1:** checkpoint grain (5min causal), gap handling, regime conditioning, F1–F6 raw definitions/conditioning/persistence, pneumatic cluster, thermal veto, promotion-vote numerics, recovery semantics rulebook, context family F6, evaluation firewall, anti-cheat baseline set, outcome classes, core-change rule.
- **Changed — executable adapter:** baseline mechanism (`fixed_early_window` → `quiet_anchored_rolling`, parameters frozen in §3.1); promotion/recovery same-bucket ordering defect (rule frozen in §3.2, no new parameter).
- **Changed — domain configuration:** signal-delta magnitude symmetry + centered baseline value (structural constraints frozen in §3.3; exact magnitude deferred to IMPLEMENT ONCE, pre-reveal, `signalDeltaAssigned: false`).
- **Unchanged — generic engine:** nothing in `src/penoch/**` is proposed to change (§6).
- **Layer C:** already revealed for v1 and on record; not used to size, choose, or justify any v2 change above; runtime firewall re-asserted for any future v2 adapter code.
- **Eval:** v1's ten questions (unchanged) + six new v2-specific, Layer-C-free structural questions (§5); post-reveal comparison against v1's failure-by-failure tables happens only after a v2 run hash exists.

---

## Amendment Log

| # | Date | Section amended | Reason | Pre/post runHash | Pre/post Layer-C |
|---|---|---|---|---|---|
| 1 | 2026-08-30 | §3.1 "Quiet-bucket definition (frozen)" → clarified by new §3.1A | Original clause (a) (global `openDeteriorationBi`) contradicted the same row's "per-family, not global" sentence; discovered while attempting a deterministic implementation, before any code was written. Resolved to per-family gating via a derived open-episode contributor set — no new tunable parameter. | Before (no runHash exists yet) | Before (no Layer-C access made) |

No other section of this document has been amended. The original §3.1 row remains on record unaltered above; §3.1A governs implementation.

---

## Lifecycle

| | |
|---|---|
| Dataset contract | CHARACTERIZED (unchanged, reused) |
| Prior experiment | `metropt3-v1` — FROZEN, INCONCLUSIVE, permanent |
| This document | **EVIDENCE_PROPOSED (v2)**, amended once pre-implementation (see Amendment Log) |

## PREREGISTRATION FROZEN (v2): **YES** (amended once, pre-implementation — see Amendment Log)

## READY FOR IMPLEMENTATION: **NOT YET COMMANDED**

This document freezes the v2 evidence design only. No adapter file, domain file, test, or run was created or modified to produce it, and none should be until separately commanded.

**STOP.** No implementation. No execution. No further Layer-C access. v1's frozen artifacts remain untouched and authoritative for the v1 record.
