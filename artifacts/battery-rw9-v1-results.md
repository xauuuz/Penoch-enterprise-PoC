# Battery RW9 v1 — Frozen Run Evaluation (post-reveal)

Frozen run hash: `3e5fa1d4821cd5834618dab9be8cd55f30b990b20e0b029b6c46f6fd159dfbc9`
Frozen at: 2026-08-27T14:41:56.785Z · domain `3e4cffa375c51d11…` · core 64a6a9e411230ffc…
Params (frozen): `{"baselineDays":14,"cellMinBase":40,"dayCellMin":3,"zDeviation":1,"persistDaysFamily":4,"ySpanDays":6,"yMinFamilies":2,"cooldownDays":10,"rearmQuietDays":20,"thermalVetoZ":2,"cvTailBandVmax":4.15,"minStepDurationSec":60,"tinyCurrentAmp":0.35}`
Firewall: 113578 rows → 113310 ordinary + 268 reference excluded (eval-only). Static leakage check: **PASS**.

## Capacity truth (revealed after freeze)

- 80 reference discharges: 2.0977 Ah → 0.7502 Ah (**35.8%** of initial)
- Retrospective crossings: <90pct @ref#9, <80pct @ref#15, <70pct @ref#21, <60pct @ref#35, <50pct @ref#61, <40pct @ref#73
- Temporary rebounds (cap% > prev ref): 23 occurrences

## Preregistered evaluation questions

**Q1 — adverse DoT before/through fade:** first adverse-ref = —; first <90% crossing = ref#9; adverse present at 0/80 refs (0 before the <90% crossing).

**Q2 — beyond age:** Spearman ρ(capacity%, integrity@ref) = 0.856; ρ(day, integrity) = -0.857; ρ(capacity%, day) = -0.996 (context); first-difference alignment ρ(Δcap, Δintegrity) = 0.024. Age-only explains ordering at ρ=-0.857; capacity adds information beyond age when ρ(cap) > ρ(age)+0.15 or Δ-alignment > 0.3.

**Q3 — regime-only:** ρ(daily C/D/R switch count, daily integrity Δ) = -0.008 (|ρ|<0.3 required).

**Q4 — temperature-only:** ρ(daily thermal z, daily integrity Δ) = 0.056 (|ρ|<0.5 required; structural promotions additionally passed the in-run thermal veto).

**Q5 — improper structural recovery:** improvement promotions = 0; not supported by subsequent capacity = 0.

**Q6 — through rebounds:** capacity rebounds: 23; direction remained non-improving at 23/23 (100%).

**Q7 — material changes:** 0 total (phase transitions at days —; CRITICAL breaches at days —); decision candidates: 0.

## Direction / integrity timeline at reference completions

| ref | day | capAh | cap% | dir@ref | integrity |
|---|---|---|---|---|---|
| 1 | 1 | 2.098 | 100.0 | UNKNOWN | — |
| 3 | 6 | 2.045 | 97.5 | UNKNOWN | — |
| 5 | 10 | 1.980 | 94.4 | UNKNOWN | — |
| 7 | 15 | 1.915 | 91.3 | UNKNOWN | — |
| 9 | 19 | 1.855 | 88.4 | UNKNOWN | — |
| 11 | 24 | 1.767 | 84.3 | UNKNOWN | 60.0 |
| 13 | 28 | 1.714 | 81.7 | STABLE | 60.0 |
| 15 | 32 | 1.649 | 78.6 | STABLE | 60.0 |
| 17 | 36 | 1.599 | 76.2 | STABLE | 60.0 |
| 19 | 40 | 1.524 | 72.7 | STABLE | 60.0 |
| 21 | 43 | 1.444 | 68.8 | STABLE | 60.0 |
| 23 | 47 | 1.417 | 67.6 | STABLE | 60.0 |
| 25 | 51 | 1.383 | 65.9 | STABLE | 60.0 |
| 27 | 60 | 1.468 | 70.0 | STABLE | 60.0 |
| 29 | 64 | 1.352 | 64.4 | STABLE | 60.0 |
| 31 | 68 | 1.332 | 63.5 | STABLE | 60.0 |
| 33 | 71 | 1.296 | 61.8 | STABLE | 60.0 |
| 35 | 75 | 1.222 | 58.2 | STABLE | 60.0 |
| 37 | 78 | 1.250 | 59.6 | STABLE | 60.0 |
| 39 | 82 | 1.221 | 58.2 | STABLE | 60.0 |
| 41 | 85 | 1.193 | 56.9 | STABLE | 49.2 |
| 43 | 89 | 1.194 | 56.9 | STABLE | 49.2 |
| 45 | 92 | 1.155 | 55.0 | STABLE | 49.2 |
| 47 | 96 | 1.143 | 54.5 | STABLE | 49.2 |
| 49 | 99 | 1.120 | 53.4 | STABLE | 49.2 |
| 51 | 102 | 1.107 | 52.8 | STABLE | 49.2 |
| 53 | 106 | 1.075 | 51.2 | STABLE | 49.2 |
| 55 | 109 | 1.083 | 51.6 | STABLE | 49.2 |
| 57 | 112 | 1.058 | 50.4 | STABLE | 49.2 |
| 59 | 116 | 1.058 | 50.4 | STABLE | 49.2 |
| 61 | 119 | 1.034 | 49.3 | STABLE | 49.2 |
| 63 | 122 | 1.001 | 47.7 | STABLE | 49.2 |
| 65 | 126 | 1.074 | 51.2 | STABLE | 49.2 |
| 67 | 129 | 0.990 | 47.2 | STABLE | 49.2 |
| 69 | 132 | 0.937 | 44.7 | STABLE | 49.2 |
| 71 | 136 | 0.886 | 42.2 | STABLE | 49.2 |
| 73 | 139 | 0.824 | 39.3 | STABLE | 49.2 |
| 75 | 141 | 0.778 | 37.1 | STABLE | 49.2 |
| 77 | 144 | 0.760 | 36.2 | STABLE | 49.2 |
| 79 | 147 | 0.749 | 35.7 | STABLE | 49.2 |

## Structural promotions

- day 83: **battery_structural_decline** — adverse cross-family structural tendency (E+G) sustained ≥6 protocol-days (family residual z threshold 1), thermal veto clear; block days 61–147.

## Outcome

**INCONCLUSIVE** (corrected — the eval tool initially auto-labeled SUCCESS; this is rejected below)

The run is *not* SUCCESS per prereg §7 because the beyond-age criterion is not met:

- **Q1 / §2(b) beyond-age:** ρ(capacity%, integrity@ref) = 0.8557 vs |ρ(day, integrity)| = 0.8566 — near-identical, so **Age-only ordering explains the integrity mapping as well as capacity does**. The tool's own rule needs ρ(cap) > ρ(age)+0.15 (impossible here) or first-difference alignment > 0.3; actual Δ = 0.024. Both thresholds are missed ⇒ integrity does **not** add ordering information beyond mere time.
- **Q1 / fade-timing:** first adverse ref = — (0/80); the single Y-promoted decline fires at day 83, when revealed capacity was already ~56.9% (below the <60% crossing @ ref#35). It neither precedes nor tracks the early fade epochs (ref#9/#15/#21 <90/80/70%). Late, single, non-monotonic step (60→49.2) — not fade-epoch alignment.
- **Why not SUCCESS:** §7(a–d) require beyond-age fade-epoch alignment, which is absent.
- **Why not PARTIALLY INFORMATIVE alone:** temporary-vs-structural recovery is untestable here (no recovery occurs) and the single discrete step cannot be distinguished from chronology; the "some families degenerate (X=0 eps, all anonymised)" clause is present but the negative beyond-age finding is decisive.

**Positive caveats (honest):** the single adverse promotion survives both Regime-only (ρ=-0.008) and Temperature-only (ρ=0.056) decompositions; 0 improper structural-improvement calls; 23/23 capacity rebounds stayed non-improving (no rest/thermal rebound false-recovery). These satisfy §7(c)-(d) but not the §7(b) beyond-age requirement, hence the classification drops to INCONCLUSIVE.

N=1 limitation applies under every outcome (prereg §7). Evaluation was purely post-freeze; no parameter was tuned after the capacity reveal.

**Core modification justified: NO** (prereg §8 — failure assigned to evidence-adapter/checkpoint sparsity, not core invariant).

Generated: 2026-08-27T14:42:48.529Z
