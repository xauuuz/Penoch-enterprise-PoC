# MetroPT3 v1 — Implementation, Frozen Run, Evaluation

**Status:** COMPLETE · one implementation · one frozen pre-reveal run · one post-reveal evaluation  
**Preregistration:** `artifacts/metropt3-preregistration.md` (unchanged)  
**Frozen run:** `artifacts/metropt3-v1-run.json`  
**Evaluation:** `artifacts/metropt3-v1-evaluation.json`  
**Layer C accessed only after runHash existed.**

---

## Files added/changed

| Path | Role |
|---|---|
| `domains/metropt3/metropt3-domain.ts` | Minimal APU integrity domain (experimental cuts) |
| `src/adapters/metropt3/load.ts` | CSV load + Layer C string firewall + frozen params |
| `src/adapters/metropt3/features.ts` | F1–F6 evidence, promotion, recovery, anti-stack |
| `src/adapters/metropt3/candidates.ts` | Candidates + polarity |
| `src/adapters/metropt3/pipeline.ts` | 5-min causal checkpoints → confirm → computeState |
| `tests/metropt3/metropt3-v1.test.ts` | Focused contract tests |
| `tools/freeze-metropt3-run.ts` | Pre-reveal freeze only |
| `tools/_metropt3_eval_post.py` | Post-hash Layer C eval (separate path) |
| `artifacts/metropt3-v1-run.json` | Immutable trajectory |
| `artifacts/metropt3-v1-evaluation.json` | Post-reveal scores |
| `artifacts/metropt3-v1-results.md` | This report |

**Untouched:** `src/penoch/**`, C-MAPSS/Milling/Algae/Battery, prior frozen runs, preregistration text.

---

## Pre-reveal implementation decisions (deltas/weights/phase)

Assigned **once** before run, from PENOCH battery/algae conventions + MetroPT characterization — **not** Layer C:

| Parameter | Value | experimental |
|---|---|---|
| decline impact delta | −16 | true |
| recovery impact delta | +10 | true |
| context delta | 0 | true |
| phase degraded cut | integrity ≤ 38 | true |
| phase healthy cut | integrity ≥ 72 | true |
| phase watch cut | integrity ≤ 58 | true |
| direction slight / significant | 3 / 8 | true |

All prereg numeric params used exactly (`checkpointBucketSec=300`, `zEnter=2`, `persistBuckets=6`, …).

---

## Pre-reveal correctness repairs (no Layer C; no numeric param changes)

1. **Recovery lookback stranded open blocks** — while deterioration block open, recovery stays eligible (prereg §5).  
2. **Decline re-promote while block open** — `canPromote` requires `openDeteriorationBi === null`; rearm after quiet period.

Both recorded in frozen run `preRevealCorrectnessRepairs` with `layerCAvailable: false`, `numericParamsChanged: false`.

---

## Frozen run

| Field | Value |
|---|---|
| **runHash** | `dad6cd2ec1c19903fdd394eb49231da6eacf2e343c61f11a371a55d9e1d88e2e` |
| layerCAccessed | **false** (in run artifact) |
| rows | 1,516,948 |
| trajectory points | 266 |
| structural declines | **41** |
| structural recoveries | **17** |
| context notices | 0 |
| integrity start → end | 60 → **0** |
| integrity floor from | **2020-03-28T23:40Z** |
| first / last decline | 2020-03-06 → 2020-08-03 |

Trajectory is **immutable** after this hash.

---

## Layer C (post-freeze only)

**Source:** `DATA_TEST5/Data Description_Metro.pdf` § **Failure Information** only.  
Attribute Information was used earlier for characterization; failure table opened **only after** `runHash` existed.

| Id | Start | End | Type | Maintenance (PDF) |
|---|---|---|---|---|
| F1 | 2020-04-18 00:00 | 2020-04-18 23:59 | Air leak High stress | — |
| F2 | 2020-05-29 23:30 | 2020-05-30 06:00 | Air leak High stress | 30 Apr 12:00 (listed adjacent) |
| F3 | 2020-06-05 10:00 | 2020-06-07 14:30 | Air leak High stress | 8 Jun 16:00 |
| F4 | 2020-07-15 14:30 | 2020-07-15 19:00 | Air leak High stress | 16 Jul 00:00 |

---

## Failure-by-failure (frozen trajectory vs Layer C)

| Failure | Adverse in 14d before start | Lead (h) | Declines during interval | Families (pre) |
|---|---|---|---|---|
| F1 | 2020-04-12 22:05 | ~122 | 3 on 04-18 | multi |
| F2 | 2020-05-20 23:00 | ~216 | 1 at 05-29 23:50 | multi |
| F3 | 2020-06-02 19:35 | ~62 | 3 during 06-05…07 | multi |
| F4 | 2020-07-14 02:30 | ~36 | 1 at 07-15 16:30 | F4+F3 |

**Caveat:** 18 declines occur **before** F1 (2020-03-06 … 04-12). Co-occurrence with F2–F4 does **not** by itself prove beyond-age detection.

---

## Maintenance / recovery

| Maint | Recovery within 14d after | Lag (h) | Decline after |
|---|---|---|---|
| M1 2020-04-30 12:00 | **none** | — | 2020-05-13 |
| M2 2020-06-08 16:00 | **none** | — | — |
| M3 2020-07-16 00:00 | 2020-07-21 14:40 | ~135 | 2020-07-17 (before recovery) |

Same-bucket decline+recovery pairs: **7** (chatter / non-durable recovery).  
Integrity metric never climbs off the floor after late March — recoveries do not restore metric space.

---

## Anti-cheat baselines

| Baseline | Result |
|---|---|
| **Age-only** | Spearman(time, integrity) ≈ **−0.777** — integrity tracks calendar age |
| **Regime-only** | Tests: regime bit flips alone do not promote; run uses class residuals (qualitative pass of mechanism) |
| **Temperature-only** | F4 present in **90.2%** of declines — temperature-heavy |
| **Single-family** | Metadata always ≥2 families listed; many are F4+F5 (thermal+dryer cluster risk) |

Beyond-age: **not demonstrated** (prereg primary bar fails).

---

## Prereg criteria checklist

| Criterion | Status |
|---|---|
| Outcome leakage | **No** |
| Post-reveal tuning | **No** |
| Direction dominated by age | **Yes** (fail bar for SUCCESS) |
| False recovery pattern suspected | **Yes** (7 same-bucket pairs) |
| Evidence stacking partial | **Yes** (41 declines; metric saturated) |
| Temperature-heavy | **Yes** |

---

## Final outcome (prereg criteria win)

### **INCONCLUSIVE**

Rationale: Integrity collapses with time and floors; large early false-positive storm before any documented failure; thermal family dominates promotions; recovery semantics rarely durable and do not reverse the metric; some declines fall near F1–F4 windows but cannot be separated from chronology/saturation. No leakage, no post-reveal tune, no core change.

| | |
|---|---|
| Strongest success | End-to-end frozen contract without Layer C; multi-family structure; several failure-window coincidences; M3-adjacent recovery exists; core 38/38 |
| Strongest failure | Early FP + age-like integrity + F4 dominance + metric floor; adapter/evidence issue |
| **CORE MODIFICATION JUSTIFIED** | **NO** |

Failure attributed to: MetroPT evidence adapter / experimental thresholds / metric envelope — **not** a demonstrated generic core invariant failure.

**No generic core issue patch attempted.**

---

## STOP

One implementation. One frozen pre-reveal run. One evaluation. No post-reveal tuning.
