# PENOCH v0.1.0 — PASSDOWN

Handover document. Read this before modifying anything in `src/penoch/`.

---

## 1. Purpose & Scope
Prove that a **deterministic, dependency-free structural-state engine** can
turn human-confirmed observations into explainable state, movement, material
changes, and human-review questions — with zero AI/DB/UI/Git coupling. Scope
was v0.1 core + synthetic verification domain only.

## 2. What Was Built
- Complete type layer (`src/penoch/types/*`) incl. `ModelParameter<T>` provenance wrapper.
- Domain validation as small checker modules + `prepareDomainStrict` (validate → FNV-1a64 hash → deep-freeze → brand).
- Layer C factories: `confirmCandidate` / `rejectCandidate`.
- Full Layer D pipeline in `computeState()`: impacts → signals → metrics → phase → direction → snapshot → materialChanges → decisionCandidates.
- Synthetic domain `domains/test/test-domain.ts`; 50-test suite; longitudinal demo (`examples/penoch-demo/demo.ts`); this document + README.md.

## 3. Architecture Overview
Layers: **A** declarative DomainModel (validated/hashed/frozen once) →
**B** CandidateObservations (adapters propose) → **C** human confirmation
(audit chain preserved; originals never destroyed) → **D** pure computation.
Data-flow diagram lives in README.md. All outputs are deep-frozen; snapshots
carry `engineVersion`, `domainModelVersion`, `domainModelHash`,
`observationSetHash`.

## 4. Design Locks & Invariants (do not break)
1. Only ConfirmedObservation enters the engine (kind-discriminant enforced).
2. `<5` confirmed ⇒ `insufficient_data`, confidence `NONE`.
3. Multipliers HIGH 1.0 / MEDIUM 0.6 / LOW 0.3 on every impact.
4. Every numeric parameter is a full ModelParameter (value/experimental/basis/modelVersion); validator rejects naked numbers, empty bases, cross-version params.
5. Explicit rounding only (half-away-from-zero; 4dp impacts, 6dp aggregations, tie epsilon 1e-9).
6. Direction UNKNOWN unless predecessor matches engine version + domain version + hash.
7. Material changes: PHASE_TRANSITION only between classified phases; breaches edge-triggered; everything suppressed across incompatible snapshots.
8. Decision candidates are frozen data-only objects; lifecycle has no EXECUTE state.
9. Observation-set hash excludes volatile fields (timestamps/reviewer identity) and is order-independent.
10. IDs/clock injectable; determinism proven byte-for-byte (#34).

## 5. Key Files Map
- `core/engine.ts` — orchestrator + input guards (start reading here).
- `signals/computeSignals.ts` — ledger, clamp, per-step explanation.
- `metrics/computeMetrics.ts` — weights + POSITIVE/INVERSE orientation.
- `phases/evaluatePhase.ts` + `domain/conditions.ts` — gate, traces, priority desc → tieBreaker asc → declaration asc.
- `direction/computeDirection.ts` — per-target classification + aggregation policy (see §9 item 1).
- `direction/compatibility.ts` — reason-coded compatibility gate.
- `changes/detectMaterialChanges.ts`, `decisions/evaluateDecisionTriggers.ts` — trigger + candidate generation (evidenceRefs resolved from actual observations).
- `snapshots/observationSetHash.ts` — projection + sort + stableHash.

## 6. How To Run
```powershell
npm.cmd install; npx.cmd tsc --noEmit; npx.cmd vitest run; npx.cmd tsx examples/penoch-demo/demo.ts
```
(Use `.cmd` shims: execution policy blocks `.ps1` shims.)

## 7. Test Coverage Summary
50 tests / 10 files mapping spec §34 #1–#50 exactly; see README table.
Highlights: every validation rejection code; gate boundary (4 vs 5);
multiplier arithmetic; both clamp directions at signal AND metric level;
inverse orientation; priority/tieBreaker independence from declaration order;
byte-identical determinism; all five concrete direction classes + UNKNOWN
(hash/version/engine-mismatch variants); breach edge-triggering (fires once);
supporting-observation attribution; candidate freeze/lifecycle legality.

## 8. Verified Behaviors (demo-corroborated)
Demo run: NOMINAL(stability 72.24) → TRANSITIONAL(58.32, DETERIORATING,
WARNING transition, candidate question rendered) → STRESSED(29.52,
DETERIORATING, WARNING transition + CRITICAL breach @55, second candidate),
recomputation byte-identical, observation hashes stable. Provenance counts
exact after the supporter-dedupe fix (8/8 and 11/11 refs).

## 9. Known Limitations & Weaknesses
1. **Direction aggregation nuance**: WORST_CASE_WINS_V1 takes min-rank across adverse (stable-or-worse) targets; when *all* targets improve it reports the strongest improvement. Mixed {STABLE, improving} reports STABLE — conservative by intent; revisit if product wants "improving" headlines there.
2. Phase confidence heuristic is provisional (count/10 ⊕ mean-multiplier mix).
3. FNV-1a64 is collision-suitable for identity/traces only, not adversarial integrity.
4. Single-system snapshots; no cross-system reasoning yet.
5. `evaluateDecisionTriggers` targeted-rule logic special-cases PHASE_TRANSITION (targeted rules always fire for transitions) — intentional but subtle.
6. Demo prints raw float deltas (e.g., `-13.9199…`) — cosmetic; stored values are rounded at 6dp.

## 10. Deliberate Non-Goals (v0.1)
No persistence, transport, auth, scheduling, UI, LLM integration, multi-tenancy,
or real-world calibration. The manufacturing ontology was explicitly excluded;
only the synthetic domain ships.

## 11. Open Technical Debt
- `evaluatePhase.ts` imports CONFIDENCE_MULTIPLIERS twice (legal, untidy).
- `engine.ts` try/catch around `assertConfirmedObservations` re-wraps non-Penoch errors — slightly redundant.
- Decision-rule target semantics in `checks/rules.ts` could use a dedicated error code.
- No CI config; scripts assume local Node ≥18 (structuredClone).

## 12. Assumptions Made
- Spec's "every number provenanced" applies to direction thresholds individually (validator enforces per-bound params).
- Severity scale INFO < WARNING < CRITICAL fixed engine-wide.
- Entering first classification from INSUFFICIENT_DATA is not a phase transition.
- Human identity fields (confirmedBy/reviewedBy) are free-form strings in v0.1.

## 13. Recommended Next Step
**Build the manufacturing domain package against the unchanged core** (adapter
for the staged C-MAPSS-style dataset producing CandidateObservations plus a
curated DomainModel with real basis strings), then re-run this exact test-suite
shape as acceptance. This proves the domain-neutrality claim end-to-end before
any persistence work.

## 14. Handover Notes / Glossary
- **Signal**: first-order structural variable = clamp(baseline + Σ effectiveImpacts).
- **Metric**: weighted, orientation-aware aggregation of signals.
- **Phase**: classified regime via declarative conditions; default fallback required.
- **Direction**: movement class vs last compatible snapshot (5 classes + UNKNOWN).
- **Material change**: deterministic "structurally meaningful" event — NOT a decision.
- **Decision candidate**: proposed question + references; humans own status.
- **Compatible**: same engine version + domain version + domain content hash.
Context recovery path: this file → README.md → numbered test names (#1–#50
mirror the original spec checklist).

---

# MILESTONE 2 ADDENDUM — Real manufacturing data (NASA C-MAPSS FD001)

Status: **COMPLETE** · Core integrity verified post-work (38/38 SHA-256 match).

## What was done
- **Data**: inspected `DATA_TEST` (all FD001–FD004 train/test/RUL + readme +
  PHM08 paper present). Selected **FD001** — verified ONE operating condition
  (settings std ≤ 2.2e−3) and ONE fault mode from the supplied readme.
- **Profile before ontology**: `tools/profile-cmapss.ts` →
  `artifacts/cmapss-profile.md`: 100 engines, lives 128–362 (median 199);
  sensors s1/s5/s10/s16/s18/s19 constant, s6 near-constant → excluded;
  s9/s14 inconsistent → excluded; **12-sensor coherent cohort retained**
  (rising s2,s3,s4,s8,s11,s13,s15,s17; falling s7,s12,s20,s21).
- **Evidence model**: per-engine baseline (first 20 cycles only) → trailing
  15-cycle window z-deviations, direction-corrected → coherent-cohort event
  when ≥7/12 sensors exceed z=0.75 with median-z tiering (drift / acceleration
  ≥2.0), cooldown 15, stride 10. Leakage gate: `upToCycle` filters rows FIRST;
  test/RUL files structurally unreachable; failure cycle used ONLY post-hoc.
- **Candidates**: specific statements + full structured provenance metadata;
  explicit simulated confirmation (`AUTO-CONFIRMED FOR DEMONSTRATION`) through
  the real Layer C factory; boundary tested (#m7).
- **Longitudinal experiment**: quartile-representative engines, checkpoints
  every 10 cycles, snapshots chained through the frozen core.
- **Multi-engine**: 10 engines across lifetime quartiles
  (`artifacts/multi-engine-results.md`).

## Key results
- Adverse Direction of Travel preceded BOTH classification and failure on
  **every engine tested** (leads 22–147 cycles ≈ 17–41% of life), including
  engines whose evidence never crossed the classification gate.
- Full arc on gradual-ramp engines (u69: candidate c155 → adverse dir c215 →
  watch c235 → degraded + CRITICAL breach + decision c275 → saturation c335).
  Fast-ramp engines exit the evidence gate already past the degraded cut → no
  transition event by design; breach→decision rule still catches them.
- Determinism: demo double-run byte-identical (SHA-256 equal); pipeline runs
  deep-equal (#m8/#m10). Tests: **65 = 50 original (untouched) + 15
  manufacturing**, all green; typecheck clean.

## Abstraction limitations found (honest)
1. Continuous drift quantized to discrete fixed-delta events — staircase index;
   direction flaps DETERIORATING↔STABLE between steps (~7/engine in sample).
2. Generic 5-observation gate × sparse window evidence ⇒ short/median-life
   engines stay INSUFFICIENT_DATA most of life; fast ramps skip phases.
3. Phase conditions remain thresholds over one aggregate index — structural
   richness currently lives in the ADAPTER coherence rule, not the core.
Full discussion incl. the "named thresholds?" answer:
`artifacts/manufacturing-evaluation.md`.

## Files added in Milestone 2
`domains/manufacturing/cmapss-fd001-domain.ts` ·
`src/adapters/manufacturing/{parse,features,candidates,pipeline}.ts` ·
`tests/manufacturing/{adapter,engine-integration,trajectory}.test.ts` ·
`examples/manufacturing-demo/{demo.ts,demo-output.txt}` ·
`tools/{profile-cmapss,evaluate-manufacturing}.ts` ·
`artifacts/{penoch-v0.1.0-core-hashes.txt,cmapss-inventory.md,cmapss-profile.md,
profile-fd001-raw.txt,multi-engine-results.md,manufacturing-evaluation.md}`

C-MAPSS is simulated research data; no production predictive-maintenance
accuracy is claimed. The PENOCH core remains generic and frozen at v0.1.0.

---

# MILESTONE 3 ADDENDUM — Cross-domain generalization (NASA Milling)

Status: **COMPLETE** · Core integrity re-verified (38/38 SHA-256 identical).

## What was done
- **Data**: `DATA_TEST2` initially held a byte-identical C-MAPSS duplicate;
  with approval it was replaced by the official NASA Milling dataset
  (`mill.mat` 72,575,144b MATLAB v5 + `Readme.pdf`). Inventory + hashes:
  `artifacts/milling-inventory.md`.
- **Fresh understanding from data**: dependency-free MAT-5 reader
  (`src/adapters/milling/matfile.ts`, node:zlib only) parses mill.mat into
  **167 runs across 16 tools**; fields case/run/VB/time/DOC/feed/material/
  smcAC/smcDC/vib_table/vib_spindle/AE_table/AE_spindle; channels
  9k–15.4k samples/run; VB flank wear on 137 runs (0.08–1.53mm) = post-hoc
  ground truth.
- **Fresh ontology** `domains/manufacturing/milling-domain.ts`
  (`nasa-milling-mfg-v1`): TWO signals — accumulating wear index +
  non-monotonic process stability; weighted tool-integrity metric (0.7/0.3);
  pristine/serviceable/worn_out phases; two direction rules; transition +
  advisory(25/WARNING) + critical(65/CRITICAL) change rules; inspection and
  escalation decision rules. Nothing copied from C-MAPSS.
- **Evidence layer v3** (`src/adapters/milling/features.ts`): per-run
  RMS/mean features → first-3-run per-case baselines → ratio deviations →
  events: coherent drift (k≥3/4 ≥1.25), acceleration (median≥1.8), RELATIONAL
  efficiency drift (current-vs-vibration divergence) and process instability
  (table-vs-spindle gap), warm-up + cooldown. Leakage gate `upToRun`; VB
  labels unreachable by the pipeline.
- **Tests**: 13 milling tests incl. adversarial (#x7 condition-confounding
  silence across all combos, #x8 single-channel spike, #x9 rapid ramp,
  #x10 one-run tool, #x11 reorder invariance, #x13 replay determinism +
  decision chain). Prior suites untouched.

## Results
- Demo on real trajectories (+ transcript; byte-identical double run).
- Detection: **5/16 tools** adverse-before-end; best case 13 (maxVB 1.53mm):
  candidates r6+, classified r6, advisory change r11, decision r14, lead 9.
- False negatives 11/16 root-caused to full-run RMS dilution of transient,
  channel-asymmetric signatures; rule frozen after ONE disclosed
  post-hoc-informed revision (v2→v3).
- Relational evidence validated: instability moved stability independently of
  wear (non-monotonic); efficiency drift appeared late-life (case 13).
- Condition confounding structurally excluded within cases; adversarial test
  asserts silence across all combos' healthy windows.

## Core-change pressure observed (none applied)
Milling exposed that single-index accumulation cannot express RECOVERY toward
a baseline without domain-invented positive event types. Worked around inside
the domain; formal proposal recorded in
`artifacts/core-change-proposal.md`.

## Files added in Milestone 3
`src/adapters/milling/{matfile,features,pipeline}.ts` ·
`domains/manufacturing/milling-domain.ts` ·
`tests/manufacturing/{milling,milling-adversarial}.test.ts` ·
`examples/milling-demo/{demo.ts,demo-output.txt}` ·
`tools/{pdf-text,probe-milling,walk-mat,evaluate-milling}.ts` ·
`artifacts/{milling-inventory.md,milling-profile.md,milling-source-hashes.txt,
milling-all-cases.md,milling-evaluation.md,cross-domain-evaluation.md,
core-change-proposal.md}`

NASA Milling is research data; no production validity is claimed. The PENOCH
core remains generic, deterministic, and byte-frozen at v0.1.0.


---

# MILESTONE 4 ADDENDUM — Milling evidence-layer depth (windowed v4)

Status: **COMPLETE** · Core integrity re-verified at start AND end
(**38/38 SHA-256 byte-identical**). v3 control preserved untouched.

## What was done
- **Frozen control**: `artifacts/milling-v3-baseline.md` written BEFORE v4,
  with fixed a-priori FP/FN definitions (true-wear = max VB ≥ 0.50 mm).
- **Phase 1 signal study** (`tools/study-milling-signals.ts`,
  `artifacts/milling-v4-signal-study.md`): 10-window per-run decomposition
  over low/mid/severe-wear + corners. Confirmed whole-run RMS dilution
  (case 13 r15 AE max excursion 2.0× yet run-median flat) and systematic
  channel asymmetry (AE/vib_table rise, vib_spindle flat). Healthy runs
  stayed quiet (excursion ≤ 1.3). Decision: 10 windows, persistence gate,
  HF energy-proxy ratio, dedicated burstExcursionRatio 1.8.
- **v4 evidence layer** (`src/adapters/milling/featuresV4.ts` +
  `pipelineV4.ts`): windowed RMS/HF/kurtosis per channel; per-window
  persistence counts vs first-3-run baseline; evidence families —
  transient_burst_evidence (single-channel, persistent, excursion-gated),
  spectral_shift_evidence (HF-proxy), retained coherent/acceleration +
  process-instability; leakage gate `upToRun`; rule version
  `milling-evidence-rules-v4`.
- **Milling domain** extended with two new observation types
  (transient_burst_evidence, spectral_shift_evidence) — domain only.
- **Head-to-head + ablation** (`tools/compare-milling.ts`):
  v4 detection **13/16** (FP 2 FN 0, medLead 4, CRITICAL 10) vs v3 control
  5/16 (FP 1 FN 9, medLead 1, CRITICAL 0). Ablation: any single family
  removable → 13/16; only disabling the coherent family drops to 12/16
  (lead 2). Conclusion: the WINDOWING/PERSISTENCE mechanism drives the gain;
  new families add lead/robustness, not the headline count.
- **Tests**: added `tests/manufacturing/milling-v4.test.ts` (14) —
  determinism, frequency features, baseline window, leakage gates,
  future-tampering, asymmetric recovery, spike rejection, persistence,
  condition safety, candidate dedup/provenance, replay determinism, v3
  regression. All 92 tests green; typecheck clean.
- **Demo** `examples/milling-demo/demoV4.ts` (+ `demoV4-output.txt`):
  RAW → candidate → confirmation → PENOCH state → direction → change →
  decision shown on case 13 (v3 success), case 14 (v3 FN recovered), case 2
  (healthy corner), case 6 (non-wearing). Determinism re-verified
  (byte-identical second run).

## Key results
| metric | v3 (control) | v4 |
|---|---|---|
| adverse-DoT detection | 5/16 | **13/16** |
| true positives (VB≥0.50) | 4 | 13 |
| false positives | 1 (case 7) | 2 (cases 7, 2) |
| false negatives | 9 (incl. 14@1.14, 9@0.81) | 0 |
| median lead (TP) | 1 | 4 |
| material-change coverage | 1 | 13 |
| CRITICAL events | 0 | 10 |
| candidate events total | 14 | 125 |

## Honest caveats (do not over-claim)
- Precision cost: FP 1→2 (both near-border ~0.45 mm VB) and CRITICAL 0→10.
  v4 is more sensitive AND more alarm-happy; a production system would
  require calibration + human veto (which PENOCH structurally supports).
- Ablation proves the gain is mostly **structured persistence over whole-run
  summaries**, not the specific new feature families.
- Case 2 (VB max 0.43, non-true-wear) is now flagged adverse r10+ and case 7
  remains the only control FP still shared. Both are borderline.
- Recovery/reversion evidence observed (case 7, case 2) reinforces the
  existing `artifacts/core-change-proposal.md` — no core change made.

## PENOCH-value verdict after v4
MODERATE-to-HIGH. v4 is a much richer adapter, yet the frozen core absorbed
it with ZERO modifications and added canonical state, direction, phase,
edge-triggered changes, dedup'd decisions, and full provenance — exactly the
boundary the milestone was designed to test.

## Files added in Milestone 4
`src/adapters/milling/{featuresV4,pipelineV4}.ts` ·
`domains/manufacturing/milling-domain.ts` (2 obs types) ·
`tests/manufacturing/milling-v4.test.ts` ·
`examples/milling-demo/{demoV4.ts,demoV4-output.txt}` ·
`tools/{study-milling-signals,compare-milling}.ts` ·
`artifacts/{milling-v3-baseline.md,milling-v4-experiment-log.md,
milling-v4-signal-study.md,milling-v3-v4-comparison.md,milling-v4-ablation.md,
penoch-value-after-v4.md,milling-v4-evaluation.md}`

Recommended next domain (NOT started, per stop condition): FD003-style
multi-fault C-MAPSS to test whether relational/asymmetric evidence patterns
transfer to a second physics; or SEUS. Core remains frozen.



---

# MILESTONE 5 / PASS 1 ADDENDUM — PENOCH→SEUS handoff AUDIT (no implementation)

Status: **AUDIT COMPLETE — implementation NOT started, awaiting approval.**
Core integrity re-verified at audit start and end (**38/38 SHA-256 identical**,
38 files on disk, no additions). Typecheck clean; **92/92 tests green**.
`D:\ORSYN` was inspected **READ-ONLY** — nothing there was created, modified,
formatted or deleted. All new files live under `D:\ORSYN_POC`.

## Audit completed — artifacts written this pass
- `artifacts/milestone5-handoff-audit.md` (21 sections, the primary artifact)
- `artifacts/milestone5-evidence-dependency.md` (dependency graph + measurements)
- `artifacts/seus-golden/capture-from-original.ts` + `artifacts/seus-golden/` (9 fixtures + index)

## Milestone 4 re-verification (independent, re-executed)
Confirmed TRUE: core freeze, 92 tests, v3 5/16 (FP 1 / FN 9 / 1 change / 1
decision), v4 13/16 (FP 2 / FN 0), 13-tool change+decision coverage, median
lead 1 to 4, byte-reproducible comparison table.

Corrections found:
1. **"CRITICAL 0 to 10" is inflated 2x.** `tools/compare-milling.ts` adds a
   synthetic `+1` per tool whose wear index ever reached 65, on top of real
   CRITICAL events. Engine output alone = **5 CRITICAL events on 5 tools**
   (1, 10, 11, 13, 14), each edge-triggered once.
2. **Ablation under-attributes the gain.** It never tested the gate relaxations
   shipped with the windowing. Measured: disabling BOTH new families while
   keeping `minChannels=2`/`cooldown=1` still gives 13/13 TP; reverting the
   gates alone gives 12/13; doing both gives 7/13 (v3 = 4/13). The headline is
   carried by windowed-median RMS + the relaxed coherence gate, not by the new
   families.
3. **Specificity is effectively unmeasured.** v4 raises adverse direction on
   **15/16 tools**; the only silent tool (case 6) has one run and is
   structurally unevaluable. Positive rate among evaluable tools = 100%,
   specificity 0/2.
4. **PASSDOWN M4 caveat misidentifies an FP**: case 2 max VB is 0.55 (true-wear),
   not 0.43. The actual FP pair is {4 (0.49), 7 (0.46)}.

## Actual SEUS architecture (verified from source in D:\ORSYN)
Deterministic path `extractSignals -> generateSignalDrivenScores ->
computeModuleResult x3 -> computeOverallScore -> determineVerdict ->
evaluateOverrides -> two-axis confidence`. **No LLM and no network I/O in the
scoring path**; `buildReport()` is pure except a date-only `generatedAt`.
15 dimensions / 3 modules, module weights **35/40/25** (current), dimension
values clamped 5-95, absent opportunity signal = 40, absent risk signal = 50,
verdict bands 29/43/49/64, 7 structural overrides firing on `value <= floor`,
`Analysis = 20 + 0.45*richness + 0.35*coverage`,
`Evidence = 14*external + 12*marketValidation + 3*user + 9*attached`.

**Boundary finding:** the generic/declarative/adapter split does NOT hold in the
current code. `determineVerdict` and `evaluateOverrides` hard-code market
dimension ids and market rules inline; `scoreDimension` hard-codes the 24-signal
market taxonomy; both confidence axes are market-defined. Extraction must
precede reuse. Also observed: structural overrides are **unreachable** through
`buildReport()` — the missing-signal floors keep every dimension far above the
10-25 override thresholds.

## Golden-baseline status
No SEUS fixtures existed in the POC before this pass. Nine fixtures were
captured **from the original only** (no POC copy exists or was consulted),
covering ordinary scoring, missing opportunity evidence, unknown-risk defaults,
a rich validated input, concentration and declining-category language, an
out-of-domain manufacturing control, override firing at engine level, and both
confidence formulas at their boundaries. Two consecutive captures are
byte-identical. Recorded: g01 = 56 "Opportunity With Caution"; g02 = 40 "High
Risk"; g04 = 61; g08 overall 53 with overrides 1/2/3 firing.

## Selected Milling case
**Case 14** (v3 false negative, v4 recovery, post-hoc max VB 1.14 mm), evidence
cutoff **run 8** — the first checkpoint carrying a decision candidate, and the
run at which true VB first crosses the pre-registered 0.50 mm limit (0.60 mm).
Chain at the cutoff: 4 confirmed observations -> wear 32.4 / integrity 77.32 ->
phase `insufficient_data` (gate 4 < 5) -> direction DETERIORATING -> advisory
WARNING breach -> `decision_5`.

## Evidence-dependency finding (most important result of this pass)
PENOCH has **no** concept of evidence identity, family, source-event identity,
semantic dedup, family caps, dependence weighting or repeated-source
suppression. v4 derives all four evidence families from the *same* per-run
window statistics: **125 candidate events come from only 80 distinct runs**;
37 runs emit 2-3 kinds simultaneously.

Measured consequence on the selected case: at run 8 the three candidates all
describe the same AE_spindle excursion (+12 burst, +7.2 spectral, +6 coherent
= 25.2 against a 25 advisory threshold). **With any single family enabled there
is no material change at run 8 at all** — the project's best-timed decision is
an artefact of triple-counting. Classification: generic core aggregation
behaviour (C) amplified by the milling adapter (A); domain config (B) can
rescale it but cannot express it. The same mechanism would apply, with greater
force, to news-driven market evidence in the original PENOCH (analysis only —
nothing in production was inspected for modification).

## Proposed handoff (NOT implemented)
`DecisionContextSnapshot`, deliberately minimal: identity + engine/domain
version + **domain hash** + `evidenceCutoff` + decision candidate + human
wording + `structuralState` {phase, phaseConfidence, direction, index} + ONE
material change + `evidenceSummary` {observationCount, distinctSourceRuns,
distinctKinds, confidenceMix} + evidence refs (as references, not weight) +
`experimentalParameters` + `humanConstraints[]` + explicit `unknowns[]` +
approval + `payloadHash`. **Omitted by design:** the metric (an arithmetic
restatement of the signals), the full signal array, individual observation
statements, the impact ledger.

## Proposed human gate (NOT implemented)
`PENDING -> (edit wording) -> (add constraints) -> APPROVED | DISMISSED`, with
approval as the **sole producer of a branded `ApprovedDecisionContext`** — a
type-level boundary mirroring `ValidatedDomainBranded`, not a runtime `if`.
Approval records actor, timestamp, rationale and the observation ids actually
seen. Caveat to state plainly: the gate is still simulated everywhere
(`AUTO-CONFIRMED FOR DEMONSTRATION`); nothing has been reviewed by a human.

## Is a manufacturing SEUS score defensible? NO — demonstrated, not argued.
Fixture `g07` feeds unmodified SEUS a faithful description of the case-14
decision: overall **40**, verdict **"High Risk"**, driver *"Risk 42 is the
constraint"*, all 15 dimensions in 34-46 (the arithmetic signature of the
missing-signal defaults, carrying zero tool information), Evidence Confidence
**2/100** while Analysis Confidence reads **45 "Reasonable"**, and remediation
advice telling the operator to *"add real customer or revenue numbers"*.
**SEUS does not fail loudly on out-of-domain input — it fabricates.**
Three independent blockers: (1) the dataset contains no cost, downtime, spare,
schedule or consequence information; (2) severity is inflated by correlated
evidence; (3) the detector flags 15/16 tools, so a wear dimension would be
near-constant across the fleet.

## Unresolved architectural concerns
1. Evidence dependence (core-level; deliberately unfixed — see also
   `artifacts/core-change-proposal.md` for the recovery/reversion precedent).
2. `computeState` never checks `observation.systemId` against the requested
   `systemId`; it re-verifies neither the domain brand nor a previous
   snapshot's self-reported version/hash. Both matter once snapshots persist.
3. SEUS has **no refusal path** — it always returns a score.
4. **Test theatre in the evidence layer.** The v4 "process-condition safety"
   test evaluates only the warm-up window that the implementation
   unconditionally suppresses. The "single-window spike is rejected" test
   mutates **run 3 — a baseline run** — so no evidence path executes; applying
   the same injection to an evaluated run (case 2, run 9) *does* fabricate
   `transient_burst_evidence`, and poisoning the baseline *removes* a real
   downstream `spectral_shift_evidence@r14`. Baseline poisoning is undetected
   and unguarded.
5. The human gate has never been exercised by a human.

## EXACT NEXT TASK (approved boundary proposed by the audit — NOT started)
**Milestone 5 / Pass 2 — "Decision context + refusal, no score."**
Implement ONLY:
1. `src/handoff/types.ts` — `DecisionContextSnapshot`, branded
   `ApprovedDecisionContext`, `HumanConstraint`, `EvidenceSummary`.
2. `src/handoff/buildContext.ts` — pure
   `(ComputeStateResult, DecisionCandidate, cutoff) -> DecisionContextSnapshot`,
   including the evidence-independence descriptor. **No core edits.**
3. `src/handoff/humanGate.ts` — review/edit/constrain/approve/reject; approval
   is the only producer of the branded type; freeze via existing `stableHash`.
4. `src/adapters/seus-manufacturing/eligibility.ts` — returns
   `{ evaluable: false, missing: [...] }` for this dataset.
5. Tests: deterministic replay + payload hash; leakage (cutoff r8 invariant to
   runs 9-10); unapproved context cannot reach eligibility; independence
   descriptor reports 4 obs / 2 distinct runs / 3 kinds for case 14 @ r8;
   refusal names the missing inputs; 38/38 core hash re-verification; golden
   fixtures still reproduce byte-identically from the original.

EXPLICITLY OUT OF SCOPE for Pass 2: any manufacturing SEUS score, any
manufacturing dimension model, copying SEUS into the POC, and any modification
to either engine core. Estimated size **SMALL-MEDIUM** (~300-450 new lines,
~10 tests, zero core edits).

---

# MILESTONE 5 / PASS 2 ADDENDUM — Decision context + human gate + SEUS refusal (IMPLEMENTED)

Status: **COMPLETE.** Implements exactly the Pass-1-audited boundary: PENOCH
DecisionCandidate -> human gate -> ApprovedDecisionContext -> SEUS
manufacturing eligibility -> REFUSAL (no manufacturing score). Core integrity
re-verified before AND after this pass (38/38 SHA-256 byte-identical, 38
files, no additions). `D:\ORSYN` re-confirmed untouched (filesystem timestamp
scan, zero modified files). SEUS golden fixtures (Pass 1) re-verified
byte-identical from the original.

## Exact files added
- `src/handoff/types.ts` — `DecisionContextSnapshot`, `ApprovedDecisionContext`
  (compile-time phantom brand + a REAL runtime symbol-keyed mark checked by
  `assertApprovedContext`), `HumanConstraint`, `UnknownDecisionVariable`,
  `EvidenceSummary`, `ApprovalRecord`, `EvidenceCutoff`, `StructuralState`,
  `TriggeringMaterialChange`, `EvidenceReferenceLite`,
  `ExperimentalParameterSummary`.
- `src/handoff/buildContext.ts` — pure `buildDecisionContext()`: real
  `ComputeStateResult` + real `DecisionCandidate` + `evidenceCutoff` ->
  `DecisionContextSnapshot`. No `Date.now()` (clock/id injected). Derives the
  evidence-dependence descriptor from the actual confirmed-observation set
  (source identity via `metadata.run`/`evaluationCycle`, falling back to raw
  location — documented as an honest UNDERSTATE-not-fabricate degrade).
  Selects "the relevant index" from whichever signal/metric the triggering
  material change actually names (null for PHASE_TRANSITION changes, which
  name none) — never an adapter-specific guess.
- `src/handoff/humanGate.ts` — `reviewWording`, `addConstraint`,
  `declareUnknown`, `dismiss`, `approve`. Every function returns a NEW object;
  nothing mutated in place. `approve()` is the sole producer of
  `ApprovedDecisionContext`; deep-freezes the payload; `payloadHash =
  stableHash({context, approval})` reusing the core's own canonical-JSON +
  FNV-1a64 machinery (no new hashing scheme). `SIMULATED_APPROVAL_LABEL =
  'SIMULATED HUMAN APPROVAL FOR POC'` — never presented as real human review.
- `src/adapters/seus-manufacturing/eligibility.ts` — NOT a scorer.
  `evaluateManufacturingEligibility(approved)` requires `ApprovedDecisionContext`
  (asserted at runtime), returns `{evaluable, missing, limitations,
  structuralEvidenceAvailable, structuralEvidenceIndependentlyValidated,
  decisionVariablesComplete, refusalReason}`. `missing` is DERIVED by diffing
  `context.humanConstraints` against `REQUIRED_MANUFACTURING_DECISION_VARIABLES`
  (5 keys: action_cost, downtime_consequence, production_schedule,
  spare_availability, safety_consequence) — verified NOT hardcoded by a test
  that supplies one constraint and confirms the missing list shrinks by
  exactly one.
- `tests/handoff/milestone5.test.ts` — 24 tests, all against the REAL
  unmodified v4 pipeline over real `DATA_TEST2/mill.mat` (no hand-authored
  fixture for the main flow).
- `examples/milestone5-demo/demo.ts` + `demo-output.txt` — console-only;
  byte-identical across two runs (diffed).
- `artifacts/production-orsyn-findings.md` — H1-H6 hypothesis queue for future
  production audit, each explicitly UNVERIFIED IN PRODUCTION.
- `artifacts/milestone5-evaluation.md` — direct answers to all 18 Pass-2
  evaluation questions.
- `package.json` — added `demo:m5` script (only non-handoff file touched).

## Selected case (unchanged from Pass 1, re-verified from the real pipeline)
Milling Case 14, evidence cutoff run 8. Verified exactly, not assumed:
4 confirmed observations, wear index 32.4, integrity 77.32, phase
`insufficient_data` (confidence NONE), direction DETERIORATING, one WARNING
`SIGNAL_THRESHOLD_BREACH` (`change_5`), one decision candidate
(`decision_5`/`dtr_wear_escalation`). **No contradiction with the Pass-1 audit
was found.**

## Evidence dependence — verified exactly, preserved visibly, NOT fixed
distinctSourceRuns=2 (runs 6 and 8), distinctKinds=3
(spectral_shift_evidence, transient_burst_evidence, wear_coherent_drift),
observationCount=4 — exact match to the Pass-1 audit. The three run-8
candidates all trace to the same AE_spindle excursion. This is surfaced via
`evidenceSummary.dependenceWarning` (case-specific, derived text) and
`structuralEvidenceIndependentlyValidated: false` (unconditional architectural
constant, never computed as if a case could earn independence). No
deduplication, family cap, or dependence weighting was added anywhere —
explicitly out of scope, per instruction.

## SEUS refusal (no score, verified)
`evaluable: false`. `missing`: all 5 required variables (none were ever
supplied — the dataset has no cost/schedule/spare/safety data). Refusal text:
*"PENOCH identified a decision-worthy structural change, but the approved
context lacks sufficient action-specific information for a defensible SEUS
evaluation. Missing: action_cost, downtime_consequence, production_schedule,
spare_availability, safety_consequence."* A test asserts the result object
carries none of `score/overallScore/verdict/dimensions/scores/confidence/
analysisConfidence/evidenceConfidence`.

## Test results
**116/116 tests green** (92 preserved unmodified + 24 new). No existing test
was weakened, removed, or had its expected values changed. `tsc --noEmit`
clean throughout. Deterministic replay: byte-identical `JSON.stringify`
comparison for repeated context builds. Leakage: two independent tests —
tampering runs 9-10 with poisoned values, and truncating them away entirely —
both leave the run-8 context byte-identical. Payload-hash tests: identical
inputs -> identical hash; changed wording -> different hash; changed
constraints -> different hash; post-cutoff tampering -> IDENTICAL hash
(the leakage guarantee extended through to the approved payload).

## Core integrity
PENOCH core: **38/38 SHA-256 byte-identical**, verified before this pass began
and again after completion. `src/penoch/` was not opened for writing at any
point in this pass.

## D:\ORSYN integrity
**Untouched.** Filesystem timestamp scan found zero modified files under
`D:\ORSYN` (excluding `node_modules`/`.next`/`.git`) since the pass began. The
only interaction was re-running the Pass-1-authored
`artifacts/seus-golden/capture-from-original.ts`, which reads
`lib/seus/report.ts` and `lib/seus/engine.ts` and writes only into
`artifacts/seus-golden/` inside the POC. All 9 golden fixtures reproduced
byte-identically.

## Production hypothesis artifact
Written: `artifacts/production-orsyn-findings.md`. Six hypotheses (evidence
dependence, recovery/reversion, SEUS unsupported-input fabrication, SEUS
override reachability, SEUS confidence-axis semantics, adversarial
test-quality gaps) — each framed as a POC observation with an explicit
"UNVERIFIED IN PRODUCTION" status, not as a confirmed production defect.
`D:\ORSYN` was not investigated beyond the already-approved read-only golden
verification to produce this list.

## Unresolved limitations (carried forward, none addressed by design)
1. Evidence dependence is surfaced, not solved — still a core-level gap.
2. `computeState` still does not check `observation.systemId` against the
   requested `systemId`, and does not re-verify a previous snapshot's
   self-reported version/hash — unrelated to this pass, still open.
3. The human gate has STILL never been exercised by a real human — every
   approval anywhere in this codebase (Pass 2 included) carries the literal
   label `SIMULATED HUMAN APPROVAL FOR POC`.
4. The two test-theatre findings from Pass 1 (§x7 warm-up-only coverage; the
   milling v4 spike test mutating a baseline run) were left unmodified, as
   instructed — recorded again in `production-orsyn-findings.md` H6.
5. `REQUIRED_MANUFACTURING_DECISION_VARIABLES` (5 keys) is this pass's
   judgment of the minimum legitimate set; it has not been validated against
   a second manufacturing case or a real practitioner.
6. No case in the current dataset can reach `evaluable: true` — this pass
   exercised the refusal path only, by design; the "eligible" path is
   untested because no case in this dataset can supply the required human
   constraints honestly.

## EXACT NEXT TASK
No task is recommended automatically. A human should decide whether to: (a)
pursue any item in `artifacts/production-orsyn-findings.md` as a scoped
production audit, (b) attempt to construct a legitimately eligible decision
context (e.g. by having a real reviewer supply real constraints) to exercise
the non-refusal path, or (c) stop here. This addendum does not choose for
them.

---

# POST-MILESTONE 5 ARCHITECTURE REVIEW (review-only; nothing implemented)

**Review artifact: `artifacts/poc-next-milestone-review.md`.** Verified
immediately before the review: `tsc --noEmit` exit 0 · **116/116 tests in 50
files PASS** · PENOCH core **38/38 SHA-256 byte-identical** · production
`D:\ORSYN` untouched (and its separate 166-test foundation noted, not modified).

## What the review separated

1. **Generic PENOCH-core findings (proven)**: determinism, provenance
   enforcement, compatibility gating, evidence-gate honesty, edge-triggered
   material changes, data-only human-gated decision candidates, and the
   headline result — the identical frozen core absorbed three ontologies
   (synthetic, C-MAPSS FD001, NASA Milling v3+v4) with zero core edits.
2. **Milling-adapter findings**: windowed persistence fixed recall (FN 9→0),
   but the M5 audit corrected attribution (windowed medians + gate relaxations
   carry the count; the two new families are jointly unnecessary) and exposed
   **specificity collapse** (positive rate 100% on evaluable tools, 0/2
   specificity).
3. **Handoff findings**: DecisionContextSnapshot + human gate + derived SEUS
   refusal all work as designed; every approval remains simulated; no real
   human has ever reviewed anything.
4. **SEUS-portability findings**: the handoff boundary holds; a manufacturing
   score is indefensible today (no constraint data); production hypotheses
   H1–H6 stay explicitly UNVERIFIED IN PRODUCTION.
5. **Unresolved calibration/specificity ledger**: evidence dependence /
   double-counting (case 14 r8's best-timed decision exists only via
   triple-counting one excursion), specificity collapse, calibration debt,
   simulated approvals, defective adversarial tests (H6), and corrected
   reporting artefacts (trust audit artifacts over narrative where they
   conflict).

## The decision (exactly one, as instructed)

**Milestone 6 — Evidence-independence / deduplication experiment
(adapter-level; core frozen).** Can adapter-side dependence policy restore
specificity without losing recall, with zero core changes? Both outcomes are
decisive: adapter-fixable ⇒ core claim stands with documented obligations;
not fixable ⇒ first measured, quantified core-change proposal. Either way the
experiment terminates the ambiguity and is an honest stopping point.

Rejected this time: an eligible-SEUS-context experiment (blocked — no real
constraint data exists anywhere; synthesizing it would fabricate the test),
another domain (generalization already answered twice), STOP (premature while
the measured crack is untested for adapter-level fixability).

**Boundary unchanged**: PENOCH core frozen · SEUS untouched · datasets
untouched · no production reads · no new dataset. Nothing was implemented in
this review. Pre-registered success criteria and stop conditions live in the
review artifact.

