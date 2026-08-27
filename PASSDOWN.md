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


---

# POST-M5 INTEGRITY HARDENING (implemented; core intentionally modified)

**Baseline shift:** after this pass the frozen core reference is
`artifacts/penoch-core-hashes-post-integrity.txt` (not the Milestone-1/2
`penoch-v0.1.0-core-hashes.txt`). Delta recorded in
`artifacts/integrity-hardening-hash-delta.md` — **4 core files** changed,
**34 unchanged**.

## What changed (only integrity invariants)

1. `src/penoch/core/engine.ts` — reject confirmed observations whose
   `systemId !== ComputeStateInput.systemId`.
2. `src/penoch/direction/compatibility.ts` (+ `computeDirection.ts`,
   `detectMaterialChanges.ts`) — previousSnapshot from a different
   `systemId` is incompatible (`SYSTEM_ID_MISMATCH`); no cross-system
   direction or material-change comparison.
3. `src/handoff/buildContext.ts` — supplied `confirmedObservations` must
   hash to `snapshot.observationSetHash`.
4. `src/handoff/buildContext.ts` — supplied domain id / version / hash must
   match the snapshot that produced the state.

## Tests / gates

- `tests/penoch/integrity.test.ts` (5) + `tests/handoff/integrity.test.ts` (6)
- Full suite at time of pass: **127/127** (was 116; +11)
- `tsc --noEmit` PASS
- Milling v3/v4 detection metrics **byte-identical** before/after
  (`artifacts/milling-integrity-rerun.txt`) — integrity-only, as expected

No milling evidence rules, thresholds, aggregation, SEUS eligibility, or
datasets were touched.

---

# MILESTONE 6a — Evidence dependence-v1 (adapter-only)

**Question (from post-M5 review):** can adapter-side dependence policy restore
specificity without core changes?

## Implementation

- **New:** `src/adapters/milling/pipelineV4Dependence.ts`
- **Policy:** `wear-strongest-per-run-v1` — per source run, among observations
  that impact `signal_tool_wear_evidence`, retain only the single strongest
  effective wear contribution; suppress weaker same-run wear kinds with
  provenance on the retained observation.
- `process_instability` (stability-only) is never suppressed.
- v4 baseline (`pipelineV4.ts` / `featuresV4.ts`), thresholds, deltas, domain,
  and core: **unchanged**.
- Eval: `tools/compare-milling-dependence.ts` →
  `artifacts/milling-dependence-v1-results.txt`
- Tests: `tests/manufacturing/milling-dependence.test.ts` (5) — same-run no
  stack, multi-run still accumulates, instability independent, provenance,
  core hash freeze vs post-integrity baseline.

## Head-to-head (16 tools, VB ≥ 0.50 mm post-hoc; engine CRITICAL only)

| metric | v4 baseline | dependence-v1 |
|---|---|---|
| TP | 13 | 13 |
| FP | 2 | 2 |
| FN | 0 | 0 |
| TN | 1 | 1 |
| positive rate | 93.8% | 93.8% |
| material-change coverage | 13 | 11 |
| decision coverage | 13 | 11 |
| engine CRITICAL events | 5 | 2 |
| candidate count | 125 | 125 |
| median lead (TP) | 4 | 4 |

FP tools both variants: **4, 7**. TN: **6**.

### Case 14 (triple-stack broken as designed)

| event | v4 | dep-v1 |
|---|---|---|
| first adverse DoT | 6 | 6 |
| first advisory | 8 | **9** |
| first decision | 8 | **9** |
| max wear index | 70.80 | **38.40** |

Run-8 stack (+12/+7.2/+6 → 25.2) no longer fires advisory on one run.

## Honest finding

Dependence-v1 did what it claimed (no same-run wear stacking; Case 14 advisory
delayed; CRITICAL 5→2; wear compressed) but **did not improve specificity**:
FP 2→2, positive rate unchanged. Classification (adverse DoT) is driven by
**multi-run** accumulation this policy does not touch — only severity intensity
drops. Material/decision coverage fell 13→11 (tools 5 and 16 lose advisory).

**Verdict:** strongest-per-run is insufficient to fix specificity collapse.
Core hashes: **38/38** post-integrity. Suite at pass end included these tests
(→ 132 after dep tests landed).

---

# DIRECTION-ACCUMULATION TRACE (diagnostic only)

**Artifact:** `artifacts/milling-direction-trace.md`  
**Tool:** `tools/trace-milling-direction.ts` (read-only over v4 + dep-v1)

Traced tools 4, 7 (FP), 13, 14 (TP), 6 (TN). Every FP and TP crosses adverse
direction on the **first** retained wear step:

| tool | role | adverse@ | wear_idx@cross | VB@cross | #wear-runs | first event |
|---|---|---|---|---|---|---|
| 4 | FP | 6 | 6.00 | 0.40 | 1 | coherent +6.0 |
| 7 | FP | 5 | 6.00 | 0.24 | 1 | coherent +6.0 |
| 13 | TP | 6 | 7.20 | 0.32 | 1 | spectral +7.2 |
| 14 | TP | 6 | 7.20 | early | 1 | spectral +7.2 |
| 6 | TN | never | 0 | — | 0 | — |

`|Δwear|` 6.0 or 7.2 both ≥ direction slight(4) on an INVERSE index from 0 →
`SLIGHTLY_DETERIORATING` immediately. Absolute wear_idx 6–7 ≪ advisory (25).

**Problem class:** combination of **evidence-rule sensitivity + direction
thresholds** (delta classifier, not level). Not primary: accumulation ratchet,
baseline construction, window persistence, same-run stacking.

**Recommended next experiment (executed as 6b):** multi-run persistence gate
K=2 at adapter emission — require wear-family on ≥2 distinct post-baseline
runs before state entry. Keep dep-v1. No threshold/core changes.

---

# MILESTONE 6b — Multi-run wear persistence K=2 (adapter-only)

## Implementation

- **New:** `src/adapters/milling/pipelineV4PersistK2.ts`
- **Stack:** v4 candidates → confirm → dependence-v1 → **wear-persist-k2-v1**
  → `computeState`
- **Rule:** wear-family observations reach the engine only after wear-family
  evidence on **≥2 distinct post-baseline runs**. Same-run multiples do not
  count. Baseline runs excluded. `process_instability` passthrough. Provenance:
  `establishingRun` + `earlierSupportingRun` + `supportingWearRuns`.
- K=2 fixed a-priori (not tuned). v4, dep-v1, thresholds, domain, core:
  **unchanged**.
- Eval: `tools/compare-milling-persist-k2.ts` →
  `artifacts/milling-persist-k2-results.txt`
- Tests: `tests/manufacturing/milling-persist-k2.test.ts` (8)

## Three-way (16 tools, VB ≥ 0.50 mm; engine CRITICAL only)

| metric | v4 | dep-v1 | **dep+K2** |
|---|---|---|---|
| TP | 13 | 13 | **12** |
| FP | 2 | 2 | **2** |
| FN | 0 | 0 | **1** (tool 8) |
| TN | 1 | 1 | 1 |
| positive rate | 93.8% | 93.8% | **87.5%** |
| material-change coverage | 13 | 11 | 11 |
| decision coverage | 13 | 11 | 11 |
| engine CRITICAL | 5 | 2 | 2 |
| candidate count | 125 | 125 | 125 |
| median lead (TP) | 4 | 4 | **3** |

### Focus timelines

| case | role | v4 adv@ | dep adv@ | k2 adv@ | k2 released@ | note |
|---|---|---|---|---|---|---|
| 4 | FP | 6 | 6 | **7** | 7 | delayed 1 run, not eliminated |
| 7 | FP | 5 | 5 | **6** | 6 | delayed 1 run, not eliminated |
| 8 | TP | 6 | 6 | **never** | — | **new FN** — only one post-baseline wear-run in life |
| 13 | TP | 6 | 6 | **8** | 8 | retained before EOL (15) |
| 14 | TP | 6 | 6 | **8** | 8 | retained before EOL (9) |

### Pre-registered check

| expectation | result |
|---|---|
| FP4 lose **or delay** adverse | **PASS** (6→7) |
| FP7 lose **or delay** adverse | **PASS** (5→6) |
| TP13 adverse before EOL | **PASS** (@8/15) |
| TP14 adverse before EOL | **PASS** (@8/9) |

## Honest finding

K=2 blocks the single-run direction flip (as the trace predicted) so FPs 4/7
**delay by one run** to the second wear-family emission — they are **not**
eliminated because both tools emit wear on a second distinct run before EOL.
Collateral FN: tool 8 (true wear, single wear-run life). Positive-rate drop
93.8%→87.5% is almost entirely that FN, not FP removal. Median lead shortens
4→3 (every TP onset +1–2 runs).

**Verdict:** multi-run persistence is a real lever on *when* direction may
flip, but K=2 alone does not restore specificity. FPs 4/7 are **persistent
false evidence across runs**, not one-off blips. Higher K would worsen
tool-8-style FNs.

Core: **38/38** post-integrity. Suite: **140/140** after K2 tests.

---

# WEAR-EVIDENCE QUALITY STUDY (diagnostic; no behavioral change)

**Question:** do FP wear emissions on tools 4/7 occupy a measurably weaker
adapter-available feature region than TP emissions on 8/13/14 — VB-blind?

**Artifacts:**
- `tools/study-wear-quality.ts`
- `artifacts/milling-wear-quality-study.md`
- `artifacts/milling-wear-quality-report.md`

## First wear emission (VB-blind features)

| tool | role | kind | medianRatio | worstRatio | kCh | effWear |
|---|---|---|---|---|---|---|
| 4 | FP | coherent | 1.437 | 1.570 | 2 | 6.0 |
| 7 | FP | coherent | 1.271 | 1.642 | 2 | 6.0 |
| 8 | TP | spectral | 1.302 | 1.302 | 2 | 7.2 |
| 13 | TP | spectral | 1.208 | 1.208 | 1 | 7.2 |
| 14 | TP | spectral | 1.217 | 1.217 | 1 | 7.2 |

## Separation result

| feature | FP firsts | TP firsts | clean gap? |
|---|---|---|---|
| medianRatio | [1.27, 1.44] | [1.21, 1.30] | **NO** (FP not weaker) |
| worstRatio | [1.57, 1.64] | [1.21, 1.30] | **NO** (FP *stronger*) |
| kChannels | {2} | {1,2} | **NO** |

All-event aggregates also overlap on every continuous feature.

The only first-emission numeric gap is **effectiveWear 6.0 vs 7.2** — the
domain impact of **kind** (coherent MEDIUM vs spectral MEDIUM), not an
independent sensor feature. On all events it collapses (FP tool 7 later emits
spectral @7.2; TP coherent events are 6.0). Using midpoint 6.6 would be a
**VB-labeled kind filter**, forbidden by "do not use VB to choose the
threshold."

## Behavioral decision

**No quality gate implemented. No new adapter variant. No re-evaluation with
a new pipeline.** Prior dep+K2 metrics remain current.

**Finding:** FP tools 4/7 emit `wear_coherent_drift` with magnitudes
indistinguishable from (sometimes stronger than) early true-wear events.
Specificity is not recoverable by a simple pre-existing feature cut without
VB-informed tuning.

Core: unchanged. Pipelines v4 / dep-v1 / K2: unchanged.

---

# CUMULATIVE STATE AFTER THESE EXPERIMENTS

## What is proven (additive to M1–M5)

1. **Integrity invariants** now enforced in core/handoff (systemId isolation,
   observation-set hash binding, domain identity binding) with Milling metrics
   unchanged — integrity-only edits are safe relative to detection.
2. **Same-run wear stacking** is adapter-fixable (dep-v1) and was a real
   severity inflator (Case 14 advisory, CRITICAL count) but **not** the cause
   of FP direction classification.
3. **Direction FPs are first-step delta flips** (slight=4 on INVERSE wear from
   0); K=2 delays but does not remove FPs that repeat across runs; costs one
   short-life TP (tool 8).
4. **No VB-blind continuous-feature quality gate** separates FP 4/7 from TP
   early emissions among pre-existing adapter features.

## Metrics ledger (trust this table over older narrative where they conflict)

| stage | TP | FP | FN | TN | pos rate | eng CRITICAL | med lead |
|---|---|---|---|---|---|---|---|
| v4 baseline | 13 | 2 | 0 | 1 | 93.8% | 5 | 4 |
| + dependence-v1 | 13 | 2 | 0 | 1 | 93.8% | 2 | 4 |
| + persist K=2 | 12 | 2 | 1 | 1 | 87.5% | 2 | 3 |
| + quality gate | *(not applied)* | | | | | | |

FP tools throughout: **4, 7**. New FN at K2: **8**.

## Core freeze pointer

- Active baseline: `artifacts/penoch-core-hashes-post-integrity.txt`
- Historical M1/M2 freeze: `artifacts/penoch-v0.1.0-core-hashes.txt` (superseded
  for integrity files only; see hash-delta artifact)

## Test count at last green run after these experiments

**140/140** across 21 files (50 core + manufacturing + handoff + integrity +
dependence + persist-k2). Re-verify with `npx vitest run` after any further edit.

## Still open (not solved by 6a/6b/quality study)

1. Specificity collapse on milling (FP 4/7 persistent across runs with
   feature-space overlap vs true early wear).
2. Direction is a delta classifier — first qualifying wear step ≥ slight(4)
   flips adverse regardless of absolute wear level.
3. Human gate still never exercised by a real human.
4. No legitimately eligible manufacturing SEUS context in current datasets.
5. Calibration debt: all milling thresholds remain EXPERIMENTAL.

## Exact next task

Not chosen automatically. Honest options now that adapter-side dependence +
persistence + quality-feature axes have been tried:

- **STOP the milling specificity chase** — the architectural question
  ("can adapter policy fix dependence/specificity without core changes?")
  is answered: partially (severity/dependence yes; specificity no with
  defensible VB-blind rules on this dataset).
- **Core-level proposal only if required** — e.g. direction eligibility that
  needs absolute level or multi-observation persistence inside the engine;
  would need `artifacts/core-change-proposal.md` update and explicit approval
  (do not implement without approval).
- **Different domain / eligible SEUS context** — still blocked on real
  constraint data for SEUS; another domain would not re-answer milling
  specificity.

A human should pick. Do not silently start another milling tuning loop.

---

# C-MAPSS FD001→FD004 ROBUSTNESS EXPERIMENT

**Artifacts:** `artifacts/cmapss-fd001-fd004-results.md` +
`.json`  
**Tool:** `tools/evaluate-cmapss-fd001-fd004.ts`  
**Adapter add:** `src/adapters/manufacturing/regime.ts` (shared coarse OC
residualization)  
**Pipeline:** `runLongitudinal` extended with optional subset id +
leakage-safe per-cutoff residualization (identity on single-OC)  
**Tests:** `tests/manufacturing/cmapss-robustness.test.ts` (15)

## Method (no per-subset tuning)

- Same `DEFAULT_COHORT_CONFIG` and FD001 domain model for all four train sets.
- Multi-regime residualization only when coarse regime count ≥ 2
  (altitude round / Mach 2dp / throttle round → FD001/FD003 = 1 key; FD002/FD004 = 6).
- Residualization stats at checkpoint N use only cycles ≤ N (no future, no RUL,
  no cross-unit).
- Chronology: `rowsForUnit` sorts ascending; pipeline asserts +1 cycles;
  shuffled input cannot reverse DoT.
- Early-alarm (post-hoc only): first adverse DoT before 30% of unit life.

## Comparison table (train run-to-failure)

| Metric | FD001 | FD002 | FD003 | FD004 |
|---|---|---|---|---|
| Units evaluated | 100 | 260 | 100 | 249 |
| Adverse DoT units | 100 (100%) | 259 (99.6%) | 98 (98.0%) | 247 (99.2%) |
| Median first adverse cycle | 145 | 155 | 175 | 185 |
| Median lead to EOL | 55 | 41 | 45 | 33 |
| Material-change coverage | 43 | 59 | 21 | 41 |
| Decision coverage | 43 | 59 | 21 | 41 |
| Early-alarm units | 0 | 0 | 0 | 0 |
| Mean candidates / unit | 5.01 | 4.32 | 4.64 | 4.27 |
| Engine CRITICAL total | 42 | 49 | 19 | 29 |
| Residualized units | 0 | 260 | 0 | 249 |
| Final phase insufficient_data | 41 | 161 | 56 | 161 |

FD001 quartile sample reproduces M2 leads (u39/63/26/75/69 adverse @ 95/135/155/165/215).

## Answers to robustness questions

1. **FD001 reproduces?** YES — 100/100 adverse, 0 residualized, median lead 55, M2 quartile timings match.
2. **FD002 (6 OC)?** Direct raw application would confound OC with degradation; **one shared residualization** was required and applied. After it: 99.6% adverse, 0 early alarms, candidate volume slightly *lower* than FD001.
3. **FD003 (2 faults, 1 OC)?** No OC machinery. 98% adverse; more units remain `watch`/insufficient vs FD001 (second fault mode dilutes single-cohort coherence). Material coverage drops 43→21.
4. **FD004 (6 OC + 2 faults)?** Residualized all 249; 99.2% adverse; median lead shortest (33); material coverage 41; still 0 early alarms.
5. **OC confused with deterioration?** Not after residualization (0 early alarms on FD002/4). Without it, residualization would not be identity-gated and FD001 would break — that failure mode was caught in tests (float noise initially over-counted regimes) and fixed via coarse grid keys.
6. **Evidence volume explode?** NO — mean cands/unit 5.01 → 4.27 across complexity.
7. **DoT meaningful?** YES — near-universal adverse before EOL; final direction mixes STABLE/DETERIORATING as expected when late life plateaus; 0 UNKNOWN finals.
8. **Material changes selective?** YES — coverage 21–59% of units, not ubiquitous; CRITICAL totals modest.
9. **Failure ownership?** Adapter/evidence (cohort chosen on FD001 profile; fixed thresholds). Not core.
10. **Core modification justified?** **NO.**

## Verdict

**ROBUST**

**PENOCH core modification justified: NO**

Distinction: the architecture carried identical longitudinal semantics across
OC and fault-mode complexity once a single leakage-safe adapter preprocessing
step handled multi-regime sensors. Rate shifts (especially material-change
coverage under two fault modes) are evidence-layer / evaluation effects, not
core semantic failures.

## Gates

- `tsc --noEmit` PASS
- Full vitest: **155/155** (22 files)
- Core hashes: **38/38** = post-integrity baseline
- Deterministic replay: covered in cmapss-robustness tests (FD001 + residualized FD002)
- Milling / SEUS: untouched

---

# ALGAE DATASET AUDIT (no implementation)

**Artifact:** `artifacts/algae-dataset-audit.md`  
**Source:** `DATA_TEST3/algae.mat` + `DATA_TEST3/Readme.pdf`  
**Scope:** structure, chronology, longitudinal character, evidence candidacy, GT limits, experiment design, failure criteria — **no adapter/ontology/core changes**

## Headline findings

- **3 raceways** of *S. platensis* (NASA Ames open-pond study).
- Raw container **`algae`**: per-variable `{data, time, time_num}`; absolute US datetime strings + days since **2010-02-02**.
- **Highly asynchronous:** irradiance/temp ~5 min (76k–77k pts); OD/nutrients/pH/PAM ~every 2 days (≈89–123 pts); DIC first ~126 days only.
- **Env shared across raceways** (identical irradiance/temperature traces); **biology diverges** (density/nitrate/PAM differ).
- **`algae_ts`:** daily resample + deltas/smooths — **not causal as shipped** (display preprocessing).
- Density: multi-month **growth** all RW; late peaks then **partial decline** (clearest RW2). Nitrate: **net depletion**. PAM: not a clean crash label.
- **No authoritative phase/crash ground truth** in the file. One comment: DI water 2010-02-08.

## Verdicts

| Item | Result |
|---|---|
| Dataset suitable | **PARTIAL** |
| Chronology | Reconstructible; async; leakage rule designable |
| Ground truth | Measured series only — no phase labels |
| New PENOCH property | Growth/reversal polarity + async multi-rate evidence |
| IMPLEMENT NEXT | **NO** |

## Integrity

- Core / milling / C-MAPSS / SEUS: untouched
- No adapter implemented

---

# ALGAE FOURTH-DOMAIN EXPERIMENT v1 (complete)

**Artifacts:** `artifacts/algae-v1-results.md` + `.json`  
**Raw export:** `artifacts/algae-raw-export.json` (from `DATA_TEST3/algae.mat` `algae` only)  
**Domain:** `domains/algae/algae-domain.ts`  
**Adapter:** `src/adapters/algae/{load,features,candidates,pipeline}.ts`  
**Tests:** `tests/algae/algae-v1.test.ts` (14)  
**Eval:** `tools/evaluate-algae-v1.ts`

## Evidence model (families kept separate)

| Family | Kinds | Signal |
|---|---|---|
| Biomass | growth / decline | signal_biomass_standing ± |
| Nutrient | depletion / relief | signal_nutrient_stress ± |
| Photo | stress / recovery (PAM0) | signal_photo_stress ± |
| Shared env | context notice | **delta 0** |

Causal daily checkpoints (stride 2); `time_num <= day`; stale>14d no fire; missing≠0; PAM16 anomaly range-filtered with provenance flags.

## Results (frozen config, no post-hoc tune)

| | RW0 | RW1 | RW2 |
|---|---|---|---|
| Events | 87 | 90 | 84 |
| +obs / −obs | 36/33 | 49/23 | 38/28 |
| Env notices | 18 | 18 | 18 (identical days) |
| First growth | d7 | d7 | d19 |
| IMPROVING* / DETERIORATING* | Y/Y | Y/Y | Y/Y |
| Reversal pattern | Y | Y | Y |
| Material changes | 3 | 3 | 5 |

## Headlines

- Positive development: **YES**
- Deterioration: **YES**
- Recovery/reversal: **YES**
- Async handled: **YES**
- Fourth-domain portability: **SUPPORTED**
- Core modification justified: **NO**

## Gates

- `tsc --noEmit` PASS
- Algae tests 14/14; full suite re-run after eval
- Core hashes **38/38** post-integrity
- Milling / C-MAPSS / SEUS untouched

---

# ADDENDUM — VISUAL LAB v1 (local browser testing platform)

Added after the algae v1 evaluation. **No PENOCH core change.** Core hashes
verified 38/38 against `artifacts/penoch-core-hashes-post-integrity.txt` after
the work. `src/handoff/`, `src/adapters/` and `domains/` are unchanged except
for one hardening line noted below.

## What it is

`visual-console/` — a local, browser-based testing platform for looking at
longitudinal PENOCH runs and recording real human judgment against the evidence
that produced them. Loopback only, no cloud, no auth, no DB, no deployment.

```bash
npm run lab     # -> http://127.0.0.1:4173/   (LAB_PORT to override)
```

Full operating manual: `visual-console/README.md`.

## Architectural position

The lab is a **projection layer**, not a second implementation. Every screen is
built from `ComputeStateResult` objects produced by the shipped pipelines.

```
Dataset -> Manifest -> Adapter/Evidence -> Candidate Observations
  -> Human Confirmation -> PENOCH -> Decision Candidate
  -> Human Decision Review -> ApprovedDecisionContext -> SEUS Eligibility
```

Enforced, not just documented:

- **No PENOCH logic in the UI.** Signals, metrics, phase, phase confidence,
  Direction of Travel, material changes and decision candidates are read out of
  the engine result. Effective impacts are read from
  `SignalState.explanation.impacts` — the engine's own ledger — never recomputed
  from confidence multipliers.
- **Integrity assertion per checkpoint.** `bridge/normalize.ts` re-hashes the
  confirmed set and compares it to `snapshot.observationSetHash`. Mismatch
  throws rather than rendering a believable lie.
- **Bridge fidelity is a test, not a claim.** `tests/lab/bridge.test.ts` compares
  each benchmark run field-for-field with `runMillingLongitudinalV4`,
  `runLongitudinal` and `runAlgaeRaceway`.
- **Ingestion ≠ semantics.** A user-added dataset is always `UNMAPPED`: it
  offers no pipelines and both run routes refuse it. Making a dataset runnable
  requires authoring a domain + adapter, i.e. a code change.
- **One approval path.** The Decision screen calls the existing Milestone-5
  `humanGate`. `ApprovedDecisionContext` is still only producible by `approve()`;
  a frontend lookalike is rejected by `assertApprovedContext`.
- **No manufacturing SEUS scorer was written.** After approval the lab calls
  `evaluateManufacturingEligibility()` and displays its answer, refusals
  included. Algae is refused as out-of-domain rather than routed through it.

## Ground-truth separation

Evaluation data is hidden until `REVEAL EVALUATION DATA`, then banner-labelled
`EVALUATION ONLY — NOT AVAILABLE TO PENOCH`.

- Milling `VB`; C-MAPSS `end_of_life_cycle` / `remaining_useful_life` (derived
  post-hoc inside `evaluation()` only); user datasets whatever was declared.
- **Algae has no evaluation data and none was invented** — the screen states
  `NO EVALUATION DATA EXISTS FOR THIS DATASET`.
- Evaluation columns are excluded from every inspection, raw-series and run
  payload; min/max and sample values are withheld.
- Reveal state is **server-authoritative** (`evaluation-reveals.jsonl`), so every
  recorded judgment carries a trustworthy `groundTruthRevealed` flag.

## Human evidence review — both modes are real

- **OBSERVE MODE** (default): judgment recorded; the benchmark run is never
  rewritten or re-scored. Historical benchmark outputs stay intact.
- **HUMAN-RUN MODE**: implemented, not stubbed. A separate replay in which only
  human-CONFIRMED observations reach the engine, driven through the same
  `driveCheckpoints` + adapter policy as the benchmark. It refuses to start
  until every candidate observation carries an explicit judgment — defaulting
  them would invent a judgment nobody made. `UNSURE` is explicit and means
  "do not confirm".

Feasible because all three adapters' cumulative candidate sets are
reconstructible, and both milling post-confirmation policies
(`applyWearDependencePolicy`, `applyDependenceThenPersistK2`) are pure functions
of the confirmed set, so they replay identically.

## Notable finding

The **eligible path was exercised for the first time.** Prior passdown notes
recorded that no benchmark case reached `evaluable: true`. It does when a human
supplies all five `REQUIRED_MANUFACTURING_DECISION_VARIABLES` as constraints:
`evaluable: true`, `missing: []`, `refusalReason: null`, distinct payload hash —
and the structural limitations are still reported, with
`structuralEvidenceIndependentlyValidated` architecturally `false`. Eligibility
is not endorsement, and the boundary says so.

## Persistence

`visual-console/data/` (git-ignored, created on demand): `manifests/*.json`,
`evidence-reviews.jsonl`, `decision-reviews.jsonl`, `evaluation-reveals.jsonl`.
Append-only; latest judgment wins in the projection, history stays on disk. Raw
datasets are referenced by path, never copied in.

## Files

- Added: `visual-console/**` (shared/server/client/samples + README),
  `tests/lab/manifest.test.ts`, `tests/lab/bridge.test.ts`,
  `tsconfig.client.json`.
- Modified: `package.json` (`lab` script, `esbuild` devDependency, `typecheck`
  now runs both tsconfigs), `tsconfig.json` (include server + shared),
  `.gitignore` (`visual-console/data/`).
- **One product hardening**, outside the core:
  `src/adapters/manufacturing/…` untouched, but
  `visual-console/server/bridge/cmapss.ts` now requires the canonical
  zero-padded system id (`cmapss-fd001-u039`). A near-miss like `u39` previously
  parsed and would have stamped a non-canonical `systemId` onto every snapshot.
  Refused instead.

## Gates

- `tsc --noEmit` PASS (server/tests) and `tsc -p tsconfig.client.json` PASS
- Full suite **243/243 in 25 files** (was 169/169 in 23 before this work);
  `tests/lab` contributes 74
- Core hashes **38/38**, `src/penoch/` unchanged, 38 files present
- Milling / C-MAPSS / algae / SEUS behaviour unchanged — proven by the
  field-for-field bridge fidelity tests

## Known limitations (v1)

CSV/JSON ingestion only (no MAT in Add Dataset); user datasets can never run
PENOCH from the UI, by design; Human-Run Mode needs 100% judgment coverage;
run cache is in-memory per process; single free-text actor with no identity or
signing; no side-by-side benchmark/human comparison view; hand-rolled SVG charts
(no zoom/pan/export); SEUS eligibility is manufacturing-only; the server is not
hardened and must not be exposed.

---

# ADDENDUM — VISUAL LAB UX REFINEMENT PASS 1

Presentation and navigation only. No PENOCH core, domain, adapter, candidate,
threshold, evidence-semantics, benchmark-output, human-review, ground-truth or
SEUS/handoff change. Core hashes verified 38/38 after the work. Only three
files touched, all client-side (plus one README/PASSDOWN update):
`visual-console/client/ui.ts`, `visual-console/client/views/run.ts`,
`visual-console/client/styles.css`.

## What changed

1. **Checkpoint navigation** — the per-checkpoint button grid (unusable for a
   ~130-day algae run) is replaced by `← Previous | <unit> N | Next →` plus a
   compact jump dropdown annotated with `· change`/`· decision`. Works
   generically off `run.checkpoints`/`run.chronologyUnit`; no dataset-specific
   code. Clicking the chart to select a checkpoint was already supported and
   is unchanged.
2. **Chart series visibility** — signals/metrics on the Timeline chart can be
   individually shown/hidden via a clickable legend row. Colours are assigned
   from the full (unfiltered) series list so they stay stable as items are
   toggled. Defaults to everything visible, matching the prior view exactly.
   Implemented as module-scoped state in `run.ts`, reset when the run key
   changes; `ui.ts` gained one opt-in `showLegend` flag on `lineChart()` (default
   unchanged) so Run can supply its own interactive legend without touching the
   other two call sites (ground truth, inspector raw chart).
3. **Timeline marker filtering** — toggle chips for exactly the marker kinds
   the current run's markers actually contain (evidence / material changes /
   phase changes / direction changes / decisions) — no invented categories.
4. **Human-readable structural explanation** — a plain-language "Direction: X
   / <what moved, from-to>" line, built only from each signal/metric's own
   `deltaFromPrevious` and `value` (already-computed engine output; no new
   reasoning, no causal inference). The exact existing engine explanation is
   preserved verbatim under a collapsible **Technical reasoning ▸**.
5. **Material change cards** — default view now leads with the human-authored
   rule label, a before→after value pair, and severity/support-count/
   experimental-rule status. Before→after is read from `deltaFromPrevious` for
   breach rules and from the adjacent checkpoint's phase label for
   `PHASE_TRANSITION`. All existing audit detail (change kind, rule id parsed
   back out of the engine's own explanation string, threshold provenance,
   domain/model version, full supporting-observation id list, and the exact
   verbatim explanation) is preserved under **Technical details ▸** — nothing
   removed, only re-ordered behind progressive disclosure.

**Evidence dependence semantics were explicitly left untouched**, per
instruction — the "same source event" grouping and warning text in the
Evidence panel are unchanged, pending a separate provenance/dependence
classification pass.

## Verification

- `tsc -p tsconfig.client.json --noEmit` and `tsc --noEmit` — PASS
- `tests/lab` — **74/74** (unaffected; no server/shared files changed)
- Core hashes — **38/38**, `src/penoch/` untouched
- Manually exercised in-browser: milling case 14 (checkpoint nav, series/marker
  toggles persisting across navigation, direction summary, breach-type
  material change with full technical details) and algae raceway 0 (128-day
  dropdown nav, phase-transition material change before→after). No console
  errors.

---

# BATTERY RW9 FIRST-PASS AUDIT (no implementation)

**Artifact:** `artifacts/battery-rw9-audit.md`  
**Source:** `DATA_TEST4/RW9_steps.csv` (full 113,578-row scan; `RW9_measurements.csv.gz` present but not needed for step-level audit)

## Findings

- **1 system** (`battery-rw9`), protocol wall-clock span ≈146.8 d (2014-01-06 → 06-02).
- Step types: **C 28,313 / D 28,487 / R 56,778**; dominant grammar RDR/RCR (rest interleaved everywhere).
- **80 reference charge/discharge pairs** every ≈3,020–3,030 steps embedded in a multi-current random walk (0.75–4.5 A classes) + pulsed tests + two slow 0.04 A discharges.
- Chronology: strict `step_index` 1…113578, no dups/gaps, `end−start==duration` on all rows; dates parseable except one date-only cell (si 38676) cleanly bracketed by neighbors via seconds; no non-monotonic ordering.
- Anomalies: overvoltage si 79975 (**4.663 V**, vs 4.2 V nominal ceiling), 3,061 C steps vmax>4.25 V, 24 thermal steps >45 °C (clustered mid/late run; late rest-mean rise to ≈39.9 °C), 10,315 zero-duration micro-steps.
- Ah fields: signed throughput (−C/+D/R=0); first ref-discharge 2.0977 Ah matches |max charge| — credible integration proxy.

## Ground truth verdict

Reference-discharge capacity = best available quasi-independent GT: 2.0977 → 0.7502 Ah (**100%→35.8%**); crossings at refs **#9(<90%) #15(<80%) #21(<70%) #35(<60%) #61(<50%) #73(<40%)**; small wiggles/temporary plateaus visible. Independence is by protocol isolation (same instrumentation). No EOL flag; fade cuts are retrospective labels (evaluation-only layer C/D).

## Experiment design (proposal only, no numbers assigned)

- systemId `battery-rw9`; checkpoints per completed reference charge; baseline from first k refs (`experimental: true`).
- Families: electrical deviation / energy-delivery behavior / charging mechanics / thermal context / protocol-position context (zero impact).
- Signals: bidirectional technical-health tendency + thermal context flag; composite metric POSITIVE-oriented; phases healthy_reference/aging/degraded_late/establishing (ids only).
- Non-circularity rule: adapter never consumes reference-discharge Ah (layer C evaluation-only); regime-conditioned replication substitutes for N=1.
- Pre-registered FAIL cases: circular validation, regime confounding unresolvable, chronology leakage, evidence that just re-encodes C/D/R identity.

## Verdicts

| Item | Result |
|---|---|
| Dataset suitable | **YES (as single-system regime-conditioned pilot)** |
| Chronology | Unambiguous, dual-indexed, leakage rule straightforward |
| Ground truth | Quasi-independent capacity curve present; EOL is derived, not flagged |
| Genuinely new property | Long-horizon structural tracking of ONE asset across thousands of repeated regimes with embedded calibration truth (fleet-free test) |
| IMPLEMENT NEXT | **NO** (await human go-ahead) |

## Integrity

Core untouched · Milling/C-MAPSS/Algae/SEUS untouched · no battery code written · no tuning performed.

---

# BATTERY RW9 EXPERIMENT PREREGISTRATION (contract frozen)

**Artifact:** `artifacts/battery-rw9-preregistration.md`  
**Companion:** `artifacts/battery-rw9-audit.md`

## Frozen highlights

- **Information firewall:** reference-protocol rows (C and D) entirely excluded from adapter aggregation; reference-discharge Ah = evaluation-only truth; SOH/fade crossings/EOL = evaluation-only; age/step-count/cycle-index barred from evidence; ref-C Ah flagged as capacity proxy.
- **Checkpoint rule revised:** audit's per-reference-charge proposal **rejected** (would sync PENOCH grid to GT sampling). Frozen: **daily causal checkpoints on protocol clock** (`end_seconds` day boundaries), advance by time alone, grouped same-regime aggregation, long straddling steps land at completion day, zero-duration merged, gaps → insufficient-data, baseline frozen from earliest N days (`experimental: true`).
- **Reference-cycle identification:** ALLOWED for tagging/exclusion only; cycle number/count/context-grid usage FORBIDDEN as evidence or checkpoint driver.
- **Families:** E electrical · X delivery · G charging mechanics (class×SoC-position×thermal conditioning) · T thermal context (zero structural weight) · Y cross-family persistence gate (≥2 families agree; thermal veto).
- **Anti-mistake clauses:** post-rest voltage rebound structurally ineligible BY CONSTRUCTION; thermal excursions never structural alone; single-family flips never structural.
- **Evaluation:** run → freeze snapshot hash → then reveal capacity; Q1–Q5 descriptive questions; 90/80/70/60/50/40% crossings retrospective only; no tuning post-reveal; eval tooling authored after implementation commit.
- **Anti-cheat baselines pre-registered:** Age-only, Regime-only, Temperature-only, capacity-leakage static+runtime assertions (+ disclosure: audit had already seen broad fade).
- **Outcomes & core rule:** SUCCESS/PARTIAL/INCONCLUSIVE/FAILED defined incl. mandatory FAILED items (leakage, tuning-after-reveal, C/D/R-switch-dominated DoT, rest-rebound misreads, no-info-beyond-age); N=1 limitation stands even on SUCCESS. Poor RW9 result ≠ core change; triage dataset→adapter→ontology→checkpoint→core invariant; core edits only via independently demonstrated domain-invariant failure outside RW9.

No battery code written · no thresholds/deltas/weights assigned · core untouched (38/38) · Visual Lab untouched.
---

# BATTERY RW9 v1 EXPERIMENT (complete)

**Contract:** `artifacts/battery-rw9-preregistration.md` (frozen, unchanged). **Results:** `artifacts/battery-rw9-v1-results.{md,json}`, frozen run `artifacts/battery-rw9-v1-run.json`.

**Files added:** `domains/battery/battery-domain.ts`; `src/adapters/battery/{load,features,candidates,pipeline}.ts`; `tests/battery/battery-v1.test.ts` (13); `tools/{freeze,evaluate}-battery-rw9-v1.ts`.

**Contract compliance:** single system `battery-rw9`; daily causal checkpoints on `end_seconds`; 268 reference rows excluded (firewall PASS, 113310 ordinary); capacity/SOH/fade/EOL blocked from evidence (static+grep + runtime tamper test); Age/step never a feature. No core, Milling, C-MAPSS, SEUS, or Visual Lab changes. Core hashes 38/38 post-integrity verified.

**Adapter correctness fixes (pre-evaluation, capacity unrevealed, eval tool untouched):** (1) RW9 rests before EVERY C/D step, so the initial blanket post-rest exclusion removed 100% of electrochemical evidence; post-rest rows are now segregated into PR cells and barred from effective IMPROVING only (section 4), restoring E/G metering. (2) Anti-rebound was applied to raw z, which also wrongly killed G's inverted-ADVERSE output; moved to output polarity. (3) Y-gate rearm silenced the genuine multi-family block after a non-promoting single-family lead-in; rearm now keys off actually-promoted blocks.

**Frozen run (hash 3e5fa1d4...):** one structural decline (E+G) at day 83, thermal veto clear; integrity 60 -> 49.2 step; DETERIORATING at day 83; phase insufficient_data -> aging; 0 material changes / decisions.

**Evaluation (post-reveal, 80 ref discharges 2.0977 -> 0.7502 Ah = 35.8%):** the single adverse promotion survives Regime-only (rho=-0.008) and Temperature-only (rho=0.056); 0 improper structural-improvement calls; 23/23 capacity rebounds stayed non-improving. BUT rho(cap,integrity)=0.856 = |rho(day,integrity)|=0.857 and Delta-align=0.024 â€” beyond-age criterion FAILS; adverse declared only after capacity already fell below 60%.

**Outcome: INCONCLUSIVE** (eval tool auto-labeled SUCCESS but this was rejected; see results.md rationale). Honest negatives recorded: no temporary-vs-recovery separation tested here, no beyond-age alignment. N=1 applies throughout. **Core change justified: NO** (failure attributed to evidence-adapter + single-step chronology, not generic core invariant). One implementation, one frozen run, one evaluation, no tuning loop after reveal.
---

# ADAPTATION CONTRACT v1 (infrastructure complete)

**Artifact:** `artifacts/adaptation-contract-v1.md`  
**Module:** `src/adaptation/` (types, lifecycle, profiler, validation, AI proposal guard, adapter-spec builder, causality, contract mutators, Visual Lab manifest seed)

**What it is:** Reusable, versioned onboarding contract for previously unseen longitudinal datasets. Standardizes the process used across C-MAPSS, Milling, Algae, Battery RW9 without becoming an automatic domain scientist or LLM ontology generator.

**Lifecycle:** RAW â†’ PROFILED â†’ MAPPED â†’ CHARACTERIZED â†’ EVIDENCE_PROPOSED â†’ HUMAN_APPROVED â†’ ADAPTER_SPEC_READY â†’ IMPLEMENTED â†’ EVALUATED (+ NOT_READY). PENOCH-runnable only at IMPLEMENTED/EVALUATED.

**Automatic vs human:** Profiler is factual only. Roles, chronology meaning, evidence interpretation, firewall, and adapter semantics require human approval. AI proposals always start unapproved. No thresholds/deltas/weights/phase cuts invented by the contract.

**Leakage:** EVALUATION_ONLY/FORBIDDEN/UNRESOLVED cannot enter AdapterSpec permitted fields; evidence sources checked; causality `rowsAtOrBeforeT`; missing chronology rejected.

**Visual Lab:** `adaptationFromManifest` seeds MAPPED from existing manifests; lab `validateManifest` unchanged (39 tests still pass). Existing adapters/results untouched.

**Gates:** tsc --noEmit PASS; adaptation tests 17/17; lab manifest 39/39; core hashes 38/38 post-integrity.

**READY FOR UNSEEN DATASET #5: YES** â€” do not onboard #5 in this task.

---

# VISUAL LAB — provisional ingest (no mandatory mapping at Add Dataset)

**Status:** complete

**Workflow change:** Upload → provisional ingest → Adaptation → human mapping → readiness

**Key changes:**
- `manifest.provisional` allows empty identity/chronology/measurements at ingest
- `mappingReadinessIssues` / `isManifestMappingComplete` are readiness gates (not upload gates)
- Add Dataset UI: name/id + profile only; all fields UNRESOLVED
- Adaptation tab: identity & chronology mapping + existing role/approval gates
- `POST /api/datasets/:id/mapping` applies human mapping and re-seeds contract
- Provisional contracts seed as **PROFILED** (not MAPPED)

**Preserved:** completed manifests, core, adapters, evaluation firewall

**UNSEEN DATASET CAN BE INGESTED WITHOUT PRIOR KNOWLEDGE: YES**

Do not onboard MetroPT-3 in this task.

---

# METROPT3 MAPPING (unseen dataset #5 — Adaptation only)

**Source:** `DATA_TEST5/MetroPT3(AirCompressor).csv`  
**Artifact:** `artifacts/metropt3-adaptation-mapping.md` + Lab manifest/contract `metropt3-aircompressor`

**Full-file profile:** 1,516,948 rows × 17 fields; timestamp 2020-02-01 → 2020-09-01; median Δt 10 s; 0% missing.

**Mapping:** constant system `metropt3-aircompressor`; chronology `timestamp` (datetime); 7 MEASUREMENT; 8 REGIME (binary); `row_index` FORBIDDEN; no EVALUATION_ONLY; no external GT/PDF.

**Lifecycle:** PROFILED → **MAPPED** (stopped; not forced to ADAPTER_SPEC_READY).

**MAPPING COMPLETE: YES** · **READY TO CHARACTERIZE: YES** · **PENOCH run: blocked** · **Adapter: not built**

---

# METROPT3 CHARACTERIZATION (complete)

**Artifact:** `artifacts/metropt3-characterization.md` + `.json`  
**Contract lifecycle:** MAPPED → **CHARACTERIZED**  
**Docs used:** sensor Attribute Information only from `Data Description_Metro.pdf`  
**Excluded:** entire PDF Failure Information table (dates, maintenance, severity)  
**Roles refined:** LPS / Pressure_switch / Oil_level / Caudal_impulses → CONTEXT; load bits stay REGIME  
**No** deltas/thresholds/adapter/PENOCH run  
**READY FOR EVIDENCE PREREGISTRATION: YES**

---

# METROPT3 EVIDENCE PREREGISTRATION (frozen)

**Artifacts:** `artifacts/metropt3-preregistration.md` + `.json`  
**Contract lifecycle:** CHARACTERIZED → **EVIDENCE_PROPOSED**  
**Checkpoint:** 5-min causal wall-clock buckets; hard gap >30 min breaks episodes  
**Families F1–F6:** load-pressure, panel-reservoir, motor-current, oil-thermal, separator-dryer, protection-context (non-structural alone)  
**Promote:** ≥2 independent families; F4 cannot solo; F1+F5 pneumatic cluster; anti-stack cooldown/rearm  
**Recover:** strict multi-family in-class normalization; forbids offload/cool/gap false recovery  
**Layer C:** firewalled (no failure/maintenance used)  
**signalDeltaAssigned:** all false  
**PREREGISTRATION FROZEN: YES** · **READY FOR ONE IMPLEMENTATION + FROZEN RUN: YES**  
**Not done:** adapter, PENOCH run, Layer C reveal, core changes

---

# METROPT3 v1 EXPERIMENT (complete)

**Artifacts:** `artifacts/metropt3-v1-run.json` (runHash `dad6cd2e…`), `artifacts/metropt3-v1-evaluation.json`, `artifacts/metropt3-v1-results.md`
**Contract:** prereg frozen; Layer C only post-hash from PDF Failure Information.
**Outcome:** **INCONCLUSIVE** (age-like integrity ρ≈−0.78; 18 early FPs; F4 in 90% declines; metric floor; some failure-window coincidences).
**Core modification justified:** **NO**
**Gates:** metro tests 13/13; tsc clean after freeze-tool direction field fix; core 38/38.
**STOP** — one implementation, one frozen run, one evaluation, no post-reveal tuning.


---

# EXPERIMENT PROTOCOL v1.0 (canonical documentation)

**Artifact:** `EXPERIMENT_PROTOCOL.md` (root)  
**Index:** `ARCHITECTURE_INDEX.md` points agents here first for experiment law.

Consolidates permanent rules from C-MAPSS, Milling, Algae, Battery RW9, Adaptation Contract, Visual Lab provisional ingest, and MetroPT3 — **no new methodology, no code changes**.

- Workflow: INGEST → PROFILE → MAP → CHARACTERIZE → PREREGISTER → IMPLEMENT ONCE → TEST → FREEZE RUN+HASH → REVEAL GT → EVALUATE → CLASSIFY → STOP
- Permanent vs domain-specific decisions explicitly separated (do not copy Battery/Metro thresholds as defaults)
- Command vocabulary: INGEST / MAP / CHARACTERIZE / PREREGISTER / RUN FROZEN EXPERIMENT / EVALUATE / STATUS (each with mandatory STOP)
- Agent startup: Protocol → Architecture Index → PASSDOWN → stage files only → continue from lifecycle state

**Documentation only.** Core, adapters, domains, tests, thresholds, and frozen results untouched.

