# Milestone 5 — Evidence Dependency & Double-Counting Analysis

Audit artifact (Pass 1). **No implementation.** All numbers below were
reproduced by executing the shipped code; none are quoted from prior reports.

Reference case: **Milling case 14** (v3 false negative, recovered by v4;
post-hoc max VB 1.14 mm).

---

## 1. Why this matters

PENOCH's signal model is a pure additive accumulator:

```
signal = clamp(baseline + Σ (configuredDelta × confidenceMultiplier), min, max)
```
(`src/penoch/signals/computeSignals.ts`)

Every confirmed observation contributes independently. The core has **no
concept of evidence dependence** — see §4. Therefore the *count* of
observations, not the *amount of independent information*, drives structural
severity, phase classification, threshold breaches, and decision candidates.

---

## 2. The v4 evidence graph for case 14

The v4 adapter derives **all** evidence families from the same per-run,
per-channel window statistics (`src/adapters/milling/featuresV4.ts`,
`channelWindows()`): windowed RMS, HF energy-proxy, kurtosis, excursion,
persistence counts — all computed from the identical raw sample vector.

```
mill.mat  case 14  run 8  ──►  AE_spindle raw samples (9k–15k)
                                  │
                    ┌─────────────┴──────────────┐
                    │  10 equal windows: RMS, HF, kurtosis, excursion
                    └─────────────┬──────────────┘
        ┌───────────────┬─────────┴───────────┬──────────────────┐
        ▼               ▼                     ▼                  ▼
 persistWindows≥3   hf ratio ≥1.8      k-of-4 ratio ≥1.25   |table−spindle| ≥0.9
 + excursion≥1.8    + persHF ≥4        (worst = AE_spindle)   (relational)
        │               │                     │                  │
 transient_burst   spectral_shift      wear_coherent_drift   process_instability
   δ=12 HIGH         δ=12 MEDIUM          δ=10 MEDIUM          δ=−18 stability
        └───────────────┴─────────┬───────────┴──────────────────┘
                                  ▼
                    ALL SUMMED INDEPENDENTLY into signal_tool_wear_evidence
```

At run 8 the shipped pipeline emits **three candidates naming the same
channel (`AE_spindle`) in the same run**:

| candidate | δ | confidence | effective impact |
|---|---|---|---|
| `transient_burst_evidence` (AE_spindle, 10 windows, excursion 2.19) | 12 | HIGH ×1.0 | +12.0 |
| `spectral_shift_evidence` (AE_spindle, HF 2.22×, 8 windows) | 12 | MEDIUM ×0.6 | +7.2 |
| `wear_coherent_drift` (3/4 channels, **worst = AE_spindle 1.74**) | 10 | MEDIUM ×0.6 | +6.0 |
| | | **total** | **+25.2** |

Wear index: 7.2 (from run 6) → **32.4**, crossing the domain's advisory
breach threshold of 25 → `SIGNAL_THRESHOLD_BREACH [WARNING]` → decision
candidate `decision_5` at run 8.

## 3. Measured effect of the dependence (executed, not asserted)

Re-running the same case with single evidence families enabled:

| configuration | obs | wear@r8 | wear@r10 | first material change | decisions |
|---|---|---|---|---|---|
| **all families (shipped v4)** | 9 | **32.4** | 70.8 | **r8 WARNING** | 2 |
| burst family only | 2 | 12.0 | 24.0 | none | 0 |
| coherent family only | 3 | 6.0 | 18.0 | none | 0 |
| spectral family only | 4 | 14.4 | 28.8 | r10 WARNING | 1 |

**The single best-timed decision candidate produced anywhere in this project
exists only because one channel excursion was counted three times.** No single
family reaches the advisory threshold at run 8; the earliest single-family
change is two runs later, by which point true VB has reached 1.14 mm.

Fleet-wide, across all 16 tools: **125 candidate events arise from only 80
distinct runs**; 37 of those runs emit 2–3 different evidence kinds
simultaneously (29 runs × 2 kinds, 8 runs × 3 kinds). Roughly **36 % of the
confirmed-observation mass is a redundant view of an already-counted run.**

## 4. Does PENOCH have any dependence-handling concept?

Audited against `src/penoch/` (frozen, 38/38 SHA-256 verified):

| concept | present? | evidence |
|---|---|---|
| evidence identity | **partial** | `EvidenceReference.id`; never used for weighting |
| evidence family / kind grouping | **no** | `ObservationTypeDefinition` has no family field |
| source-event identity | **no** | nothing binds observations to a shared root event |
| semantic dedup | **no** | engine dedups only exact duplicate observation **ids** (`engine.ts`) |
| correlated-evidence compression | **no** | — |
| family caps | **no** | — |
| dependence weighting | **no** | only `CONFIDENCE_MULTIPLIERS` (per-observation, independent) |
| repeated-source suppression | **adapter-side only** | `buildMillingCandidatesV4` dedups on `${run}:${kind}` — i.e. it explicitly *permits* multiple kinds per run |

The engine's only guard is `Duplicate confirmed observation id` — an identity
check, not an independence check.

## 5. Classification of the defect

**C + A, not B.**

- **(C) Generic PENOCH aggregation behaviour** — the additive ledger treats
  every confirmed observation as independent information. This is a property
  of `computeSignals()`, present in every domain.
- **(A) Milling-adapter-specific amplification** — v4 deliberately emits up to
  four correlated families per run from one statistic set, which maximises the
  exposure.
- **(B) Domain configuration** can *rescale* the problem (smaller deltas,
  higher thresholds) but cannot *express* it: a DomainModel has no vocabulary
  for "these two observation types are views of the same event."

## 6. Does the same mechanism threaten the original website PENOCH?

**Yes, structurally — and more severely.** The market pipeline's natural input
is news/article flow, where a single underlying market event (one funding
round, one regulatory ruling) routinely produces many articles. Each would
arrive as a separate CandidateObservation, pass human confirmation
individually, and add an independent impact. The engine cannot tell twelve
reports of one event from twelve independent events, and the human gate does
not help: a reviewer confirming each item *individually* is confirming that
each is **true**, not that it is **new**.

This is an architectural observation only. **No production code was inspected
for modification and none was modified.**

## 7. Minimum representation for the SEUS handoff

For the selected case, every candidate SEUS input classified:

| item | class | independent information? | recommendation |
|---|---|---|---|
| raw channel windows (RMS/HF/kurtosis) | PRIMARY EVIDENCE | yes | not passed (volume); referenced by provenance |
| confirmed observations (9 for case 14) | PRIMARY EVIDENCE (correlated) | **partially** | pass **count + distinct-run count + kinds**, never as 9 independent facts |
| `signal_tool_wear_evidence` = 70.8 | DERIVED PENOCH SIGNAL | no — function of the above | pass as **state**, explicitly labelled derived |
| `signal_process_stability` = 100 | DERIVED PENOCH SIGNAL | no | pass only if non-baseline |
| `metric_tool_integrity` = 50.4 | DERIVED PENOCH METRIC | **no — arithmetic restatement** of the two signals | **omit** (adds zero information) |
| `phase = serviceable`, confidence MEDIUM | DERIVED STRUCTURAL STATE | no | pass (compresses signals+metric into one label) |
| `direction = DETERIORATING` | DERIVED STRUCTURAL STATE | no | pass (temporal, not restatable from a single snapshot) |
| material change (CRITICAL breach @ r10) | MATERIAL-CHANGE DERIVATIVE | no | pass **one**, as the decision trigger |
| decision candidate + question text | MATERIAL-CHANGE DERIVATIVE | no | pass as the subject of evaluation |
| evidence refs (9) | PROVENANCE | n/a | pass as **references**, never as evidence weight |
| tool cost / downtime / spare availability | HUMAN CONSTRAINT | yes | must be human-supplied; absent today |
| remaining useful life, failure consequence | UNKNOWN | — | must stay explicitly unknown |

**Minimum defensible payload:** one phase + one direction + one wear-index
value + one material change + one decision candidate + provenance references +
an explicit evidence-independence descriptor
(`observationCount`, `distinctSourceRuns`, `distinctKinds`).

Anything more re-presents the same evidence to a second scoring engine and
would be double-counted a second time downstream.

## 8. Non-recommendation

This document deliberately proposes **no fix**. Options exist (family caps,
source-event identity, diminishing returns per source) and all of them are
core changes. They belong to a separate, explicitly approved decision — see
`artifacts/core-change-proposal.md` for the precedent of recording rather than
applying such a change.
