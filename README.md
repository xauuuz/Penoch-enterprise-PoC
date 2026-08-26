# PENOCH — v0.1.0

**P**ropose · **E**valuate · **N**otify — a domain-neutral, deterministic
**structural-state intelligence engine**. Pure TypeScript. Zero runtime
dependencies. No database, no UI, no AI, no Git integration — by design.

> STATUS: internal proof-of-concept. Everything below runs green:
> `tsc --noEmit` clean · **92/92 tests passing** (50 core + 15 C-MAPSS +
> 13 Milling v3 + 14 Milling v4) · deterministic demo verified (v3 & v4) ·
> PENOCH core SHA-256 **38/38 byte-identical** after Milestone 4.

---

## What PENOCH is

PENOCH ingests human-confirmed observations about a system's structure,
resolves them into signal/metric movements through a versioned DomainModel,
classifies the system's phase, derives its direction of travel, detects
material changes, and proposes *questions* for human review.

## What PENOCH is not

- It does **not** make decisions. Decision candidates are text + references +
  a human-owned status lifecycle (`PENDING→EDITED→APPROVED/DISMISSED`).
- It has **no execution capability** — no "apply" path exists structurally.
- It never invents knowledge: every number that influences state carries
  mandatory provenance (`ModelParameter`: value + experimental flag + basis +
  modelVersion). Naked numbers are rejected at validation time.

---

## Quick start

```powershell
cd D:\Orsyn_POC
npm.cmd install          # note: .cmd shims — PowerShell policy blocks npm.ps1/npx.ps1
npx.cmd tsc --noEmit     # typecheck (expect silence)
npx.cmd vitest run       # 10 files / 50 tests
npx.cmd tsx examples/penoch-demo/demo.ts
```

---

## Architecture

| Layer | Role | Modules |
|---|---|---|
| A — Domain | declarative ontology, validated & hashed once | `src/penoch/domain/*`, `types/*` |
| B — Candidates | adapter proposals; can be wrong, cannot touch state | shape shown in test fixtures |
| C — Human validation | confirm/reject factories; audit chain preserved | `observations/confirmation.ts` |
| D — Deterministic core | the engine pipeline | `core/engine.ts` + compute modules |

Pipeline inside `computeState()`:

```
ConfirmedObservation[] ─▶ impact ledger ─▶ signals (clamp+explain)
                       └▶ observationSetHash (order-independent, volatile-free)
signals ─▶ weighted/oriented metrics ─▶ phase (gate → priority/tieBreaker)
        └▶ direction (WORST_CASE_WINS_V1 vs compatible previous snapshot)
phase Δ + edge-triggered breaches ─▶ materialChanges ─▶ decisionCandidates
```

### Non-negotiable invariants

1. Only `kind:'penoch.confirmed-observation'` records enter the engine.
2. Fewer than 5 confirmed observations ⇒ phase `insufficient_data` (confidence `NONE`).
3. Confidence multipliers: HIGH ×1.0 · MEDIUM ×0.6 · LOW ×0.3, per impact.
4. Explicit half-away-from-zero rounding (@4dp impacts, @6dp aggregations).
5. Direction is `UNKNOWN` without a compatible predecessor (engineVersion + domain version + hash checked).
6. Material changes are edge-triggered; suppressed across incompatible snapshots.
7. IDs and clock are injectable; computed state never depends on them.

## Test suite (spec §34 — 50 cases)

| File | Cases |
|---|---|
| `domainValidation.test.ts` | #1–7 rejection codes, ambiguity, bounds |
| `observations.test.ts` | #8–11 pending/rejected refusal, audit chain |
| `confidence.test.ts` | #12–14 multipliers 1.0/0.6/0.3 |
| `signals.test.ts` | #15–21 baseline, clamps, explanation consistency |
| `metrics.test.ts` | #22–25 weighting, inverse orientation, metric bounds |
| `phases.test.ts` | #26–30 gate, matching, priority/tieBreaker determinism |
| `snapshots.test.ts` | #31–34 versions/hashes, byte-level reproducibility |
| `direction.test.ts` | #35–42 all classes incl. UNKNOWN + compatibility suppression |
| `materialChanges.test.ts` | #43–46 transitions, edge-triggering, attribution |
| `decisions.test.ts` | #47–50 candidates, traceability, frozen data-only lifecycle |

Synthetic domain under test: `domains/test/test-domain.ts`
(`test-domain-v1`: `signal_health`/`signal_pressure` → `system_stability`;
phases nominal/transitional/stressed; pressure breach @55). **Every value is
marked `experimental: true` with an explicit basis string — none of it is real
ontology.**

---

## Feature status

### ✅ CURRENT
Types layer · provenance enforcement · Layer C factories · full Layer D pipeline
(signals, metrics, phases, direction, compatibility, material changes,
decision triggers, hashes) · deep-frozen immutable outputs · canonical JSON +
FNV-1a64 identity hashing · injectable ids/clock · 50-case suite · longitudinal demo.

### ⚠️ EXPERIMENTAL
Phase-confidence heuristic (`PROVISIONAL_EVIDENCE_MIX_V1`) — deliberately simple,
versioned, replaceable. FNV-1a64 hashing (adequate for POC identity; swap for
SHA-256 behind the same interface before production).

### 🔜 PLANNED (not started)
Real manufacturing domain package (adapter for the staged C-MAPSS-style data) ·
contradiction-detection material-change trigger (slot reserved via
`_confirmedObservations`) · SHA-256 hash backend · persistence/API adapters.

---

## Repository layout

```
D:\Orsyn_POC
├─ src/penoch/
│  ├─ types/            parameters, evidence, observations, signals, metrics,
│  │                    phases, direction, changes, decisions, snapshots, domain
│  ├─ core/             constants, rounding, hash, freeze, ids, result, engine
│  ├─ domain/           validate orchestrator + checks/* + prepare (hash+freeze+brand)
│  ├─ observations/     confirmation.ts (Layer C), impacts.ts (resolution+guards)
│  └─ signals/ metrics/ phases/ direction/ changes/ decisions/ snapshots/
├─ domains/test/        synthetic test domain (test-domain-v1)
├─ tests/penoch/        fixtures.ts + 10 suites (50 tests)
├─ examples/penoch-demo/demo.ts   three-snapshot explainable run
└─ package.json tsconfig.json vitest.config.ts README.md PASSDOWN.md
```

---

# MILESTONE 2 ADDENDUM — Real manufacturing data (NASA C-MAPSS)

Status: **COMPLETE** · Frozen v0.1.0 core untouched (SHA-256 verified).

## ✅ CURRENT
- `DATA_TEST` inventory & FD001 profile (`artifacts/cmapss-inventory.md`, `cmapss-profile.md`).
- Manufacturing adapter outside the core: `src/adapters/manufacturing/` — strict parser, leakage-safe cohort evidence (`upToCycle` gate), provenance-rich candidate builder, longitudinal pipeline with explicit simulated human confirmation.
- Manufacturing DomainModel `domains/manufacturing/cmapss-fd001-domain.ts`
  (`cmapss-fd001-mfg-v1`): 12-sensor coherent-cohort degradation index →
  inverse health metric → healthy/watch/degraded phases → direction rules →
  transition + CRITICAL-breach change rules → two decision-trigger rules.
- 15 new tests (`tests/manufacturing/`) incl. future-leakage isolation,
  malformed-input handling, byte-level determinism, temporal coherence.
- Longitudinal demo on REAL data: `examples/manufacturing-demo/demo.ts`
  (+ saved transcript `demo-output.txt`; double-run byte-identical).
- Multi-engine evaluation across lifetime quartiles + extras
  (`artifacts/multi-engine-results.md`) and critical self-evaluation
  (`artifacts/manufacturing-evaluation.md`).
- Core freeze manifest: `artifacts/penoch-v0.1.0-core-hashes.txt` (38 files).

## ⚠️ EXPERIMENTAL (Milestone 2 additions)
All magnitudes/cuts of the C-MAPSS ontology (z-thresholds 0.75/2.0, k=7-of-12
coherence, window 15 / stride 10 / cooldown 15, deltas +8/+18, health cuts
90/55, direction 3/10, breach 55). Sensor cohort selection is DATA-DERIVED;
every basis string says which kind it is.

## 🔜 PLANNED (unchanged plus)
FD002/FD003/FD004 condition-aware generalization · richer evidence relations
(sensor disagreement, regime rates) · real human review tooling over the
existing boundary · SEUS integration (still deferred).

## Key Milestone 2 findings (details in evaluation doc)
- Adverse **Direction of Travel led classification and failure** on all 10
  engines tested (leads 22–147 cycles ≈ 17–41% of life).
- Full arc (watch → degraded + CRITICAL breach + decision) demonstrated on
  gradual-ramp engines; **fast-ramp engines skip `watch` entirely** because
  they exit the 5-evidence gate already past the degraded cut — the frozen
  core correctly emits no INSUFFICIENT_DATA→classified "transition"; breach→decision still catches them.
- Honest self-assessment (evaluation §15): coherence-gated longitudinal
  alerting with structural bookkeeping — above naive thresholds, but the
  evidence layer needs richer *relations* (not more thresholds) to claim full
  structural intelligence.
- C-MAPSS is simulated research data; no production predictive-maintenance
  accuracy is claimed. The PENOCH core remains generic.

---

---

# MILESTONE 3 ADDENDUM — Cross-domain test (NASA Milling / tool wear)

Status: **COMPLETE** · Frozen core untouched (SHA-256 re-verified).

## ✅ CURRENT
- `DATA_TEST2` now holds the official NASA Milling dataset (`mill.mat` 72.6MB
  MATLAB v5 + `Readme.pdf`); the accidental C-MAPSS duplicate was removed with
  approval. Inventory/hashes: `artifacts/milling-inventory.md`.
- Dependency-free MATLAB Level-5 reader (`src/adapters/milling/matfile.ts`,
  node:zlib only) — structs, cells, compressed elements; validated against
  mill.mat (167 runs parsed).
- Milling adapter `src/adapters/milling/{features,pipeline}.ts`: per-run
  RMS/mean features → per-CASE first-3-run baselines → ratio evidence with
  warm-up/cooldown, relational events (current-vs-vibration efficiency drift;
  table-vs-spindle instability), target-leakage gate `upToRun`.
- Fresh DomainModel `domains/manufacturing/milling-domain.ts`
  (`nasa-milling-mfg-v1`): wear index + non-monotonic process stability →
  weighted tool-integrity metric → pristine/serviceable/worn_out phases →
  direction rules → advisory+critical breach and transition change rules →
  two decision-trigger rules.
- 13 new tests (`tests/manufacturing/milling*.test.ts`) incl. adversarial:
  condition-confounding silence, single-channel spike, rapid-ramp escalation,
  one-run tool, reordering invariance, replay determinism, provenance.
- Demo on real data `examples/milling-demo/demo.ts` (+ transcript, double-run
  byte-identical). All-case evaluation `artifacts/milling-all-cases.md`;
  critical verdicts `artifacts/milling-evaluation.md`,
  `artifacts/cross-domain-evaluation.md`.

## ⚠️ EXPERIMENTAL
All milling magnitudes (ratios 1.25/1.8/2.2, k=3-of-4, baseline 3 runs,
cooldown 2, instability gap 0.9, deltas ±10/22/6/−18/−10, integrity weights
0.7/0.3, phase cuts 85/40, breach bands 25 advisory / 65 critical). Evidence
rule iterated v2→v3 once after observing false negatives — disclosed.

## Key findings
- Detection: **5/16 tools** adverse-before-end (best: case 13, worst true
  wear VB 1.53mm, decision at r14 with lead 9). Root cause of 11 misses:
  full-run RMS dilution of transient, channel-asymmetric wear signatures.
- Relational evidence fired on real data and moved a second signal
  independently (non-monotonic) — richer than M2's single index.
- Condition confounding structurally impossible within cases (constant
  conditions, per-case baselines); verified silent across all 16 combos.
- C-MAPSS→Milling required ZERO core changes: generalization PASS.
- Honest verdict (milling-evaluation §"critical question"): PENOCH adds
  deterministic governance/temporal semantics ON TOP of adapter intelligence;
  the evidence layer remains the smart part — PARTIAL.

C-MAPSS and NASA Milling are research datasets; nothing here claims
production industrial validity. The PENOCH core remains generic, frozen v0.1.0.

---



