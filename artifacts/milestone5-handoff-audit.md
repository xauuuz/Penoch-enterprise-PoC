# Milestone 5 Handoff Audit

Pass 1 — architectural audit only. **No implementation.** Every figure below
was produced by executing the shipped code during this audit; nothing is
carried over from PASSDOWN or prior reports without independent verification.

`D:\ORSYN` was inspected **read-only**; no file there was created, modified,
formatted, or deleted. All artifacts written by this pass live under
`D:\ORSYN_POC`.

---

## 1. Verified Milestone 4 State

**Independently verified (re-executed, not quoted):**

| claim | verdict | evidence |
|---|---|---|
| Core byte-frozen | **TRUE** | 38/38 SHA-256 in `penoch-v0.1.0-core-hashes.txt` verified; 38 files on disk (no additions) |
| Typecheck clean | **TRUE** | `tsc --noEmit` exit 0 |
| 92 tests green | **TRUE** | 16 files / 92 tests pass |
| v3 5/16, FP 1, FN 9, 1 material change, 1 decision | **TRUE** | `tools/compare-milling.ts` reproduces the committed table exactly |
| v4 13/16, FP 2, FN 0 | **TRUE** | reproduced exactly |
| median lead 1 → 4 | **TRUE** | reproduced; note lead is measured to the *first adverse-direction blip*, not to the decision candidate |
| material changes / decisions on 13 tools | **TRUE** | reproduced (13 tools have ≥1 change; 21 decisions total) |
| **CRITICAL 0 → 10** | **OVERSTATED — actual value 5** | see below |

**CRITICAL count is inflated 2×.** `tools/compare-milling.ts:fillFromCheckpoints`
ends with `if (s.maxWear >= 65) s.critFlags++;` — a synthetic increment added on
top of the engine's own CRITICAL material-change events. Counting the engine
output alone gives **5 CRITICAL events on 5 tools** (1, 10, 11, 13, 14), each
firing exactly once (edge-triggering works). The metric double-counts every
tool that both breached and reached index 65.

**Ablation conclusion is directionally right but under-attributed.** The
committed ablation removes one *feature family* at a time and correctly reports
that no single family is necessary for 13/16. It never tests the **gate
relaxations** shipped alongside the windowing (`minChannels` 3→2,
`cooldownRuns` 2→1). Re-running with those isolated:

| configuration | TP (of 13 true-wear) | FP (of 2 evaluable non-wear) | observations |
|---|---|---|---|
| v4 as shipped | 13 | 2 | 125 |
| both new families disabled, gates kept | **13** | 2 | 77 |
| gates reverted to v3, families kept | 12 | 1 | 69 |
| both new families disabled **and** gates reverted | 7 | 1 | 14 |
| v3 control | 4 | 1 | 14 |

So the headline count is carried by **(a) windowed-median RMS replacing
whole-run RMS and (b) the relaxed coherence gate**. The two new evidence
families are not merely individually unnecessary — they are *jointly*
unnecessary for 13/16.

**The unresolved sensitivity problem is worse than "alarm-happy".** v4 raises
adverse direction on **15 of 16 tools**. The only silent tool (case 6) has a
single run and is structurally unevaluable (baseline needs 3). Among tools the
detector can actually evaluate, the positive rate is **100 %** and specificity
is **0/2**. A detector that flags every tool reproduces v4's exact FN/FP
figures. This is the single most important constraint on Milestone 5: the
severity that would be handed to SEUS is not yet demonstrated to discriminate.

**Discrepancy in PASSDOWN:** the caveats section names the second false
positive as "Case 2 (VB max 0.43, non-true-wear)". Case 2's max VB is **0.55**
(true-wear under the pre-registered ≥0.50 rule); the actual FP pair is
**{4 (0.49), 7 (0.46)}**. Numeric FP=2 is right; the identification is wrong.

## 2. Current Milling Architecture (from code, v4 path)

| stage | type | file | nature | provenance |
|---|---|---|---|---|
| raw MAT-5 bytes | `MatStruct[]` | `src/adapters/milling/matfile.ts` | deterministic | file + case/run |
| per-run windows | `ChannelWindows` (10 windows × 4 channels: RMS, HF-proxy, kurtosis, excursion, burst count) | `featuresV4.ts:channelWindows` | deterministic | **lost** — never leaves the adapter |
| per-case baseline | median of first 3 runs (RMS + HF) | `featuresV4.ts:computeBaselinesV4` | deterministic; **interpretive assumption**: first 3 runs are healthy | not carried |
| persistence | `persistWindows`, `persHFWindows` vs baseline ratios | `featuresV4.ts:withPersistence` | deterministic; thresholds experimental | counts survive into candidate text |
| evidence families | `EvidenceEventV4` × 4 kinds | `featuresV4.ts:extractEvidenceV4` | **interpretive** — all thresholds are experimental, post-signal-study | kind + run + channel |
| leakage gate | `upToRun` (break) | same | deterministic | — |
| candidates | `CandidateObservation` | `pipelineV4.ts:buildMillingCandidatesV4` | deterministic; dedup on `run:kind` only | statement + 1 `EvidenceReference` with `ruleVersion/caseId/run` |
| confirmation | `ConfirmedObservation` | `penoch/observations/confirmation.ts` | **simulated** — every candidate auto-confirmed with reviewer string `AUTO-CONFIRMED FOR DEMONSTRATION` | audit chain preserved |
| impacts → signals | `SignalState` | `penoch/signals/computeSignals.ts` | deterministic, additive, clamped 0–100 | full impact ledger embedded |
| metric | `MetricState` (0.7 wear INVERSE + 0.3 stability POSITIVE) | `penoch/metrics/computeMetrics.ts` | deterministic | weights + provenance |
| phase | `PhaseState` | `penoch/phases/evaluatePhase.ts` | deterministic; **hard-coded 5-observation gate** | condition trace |
| direction | `DirectionState` | `penoch/direction/computeDirection.ts` | deterministic; first-difference vs previous snapshot | per-target trace |
| material change | `MaterialChange` | `penoch/changes/detectMaterialChanges.ts` | deterministic, edge-triggered | supporting observation ids |
| decision candidate | `DecisionCandidate` | `penoch/decisions/evaluateDecisionTriggers.ts` | deterministic; template render | change ids + observation ids + evidence refs + snapshot id |

**Metric-layer note:** `metric_tool_integrity` is a fixed linear restatement of
the two signals. It carries no information they do not.

**Domain change in M4:** `domains/manufacturing/milling-domain.ts` gained two
observation types (`transient_burst_evidence` δ=12, `spectral_shift_evidence`
δ=12). This is domain configuration, not core — but it means the v3 "control"
now runs against a *different domain hash* than at Milestone 3. Its measured
outputs are unchanged (v3 never emits the new types), yet the control is no
longer byte-identical to the frozen M3 baseline.

## 3. Evidence-Independence Finding

Full analysis: `artifacts/milestone5-evidence-dependency.md`.

**Finding: PENOCH has no concept of evidence dependence, and v4 maximally
exercises that gap.**

- All four v4 families are computed from the *same* per-run window statistics.
  A single channel excursion can fire burst + spectral + coherent (as the worst
  channel) + instability simultaneously.
- Measured: **125 candidate events from 80 distinct runs**; 37 runs emit 2–3
  kinds at once.
- Adapter dedup is `run:kind` — it explicitly permits multiple kinds per run.
  The engine dedups only exact observation **ids**.
- The core has **none** of: evidence family, source-event identity, semantic
  dedup, correlated-evidence compression, family caps, dependence weighting,
  repeated-source suppression.

**Classification: C (generic PENOCH aggregation) + A (milling-adapter
amplification).** Not B: a DomainModel can rescale deltas but has no vocabulary
for "these observation types are views of one event."

**Concrete consequence, measured on the selected case:** case 14's decision at
run 8 exists *only* because one AE_spindle excursion was counted three times
(+12 / +7.2 / +6 = 25.2 against a 25 advisory threshold). With any single
family enabled, no material change occurs at run 8 at all.

**Website PENOCH exposure (analysis only, nothing inspected for change):** the
same mechanism applies with greater force to news-driven market evidence, where
one underlying event routinely generates many articles. Human confirmation does
not mitigate it: confirming each item individually attests that each is *true*,
not that it is *independent*.

## 4. Selected Handoff Case

**Case 14 — confirmed as the correct choice**, verified against alternatives:

| case | v3 | v4 | maxVB | runs | why not selected |
|---|---|---|---|---|---|
| 13 | detected | detected | 1.53 | 15 | not a recovery; already the M3 showcase; most extreme |
| 10 | late (r10 = last) | r5 | 0.70 | 10 | short; v3 not a clean miss |
| 11 | late (r23 = last) | r5 | 0.76 | 23 | v3 not a clean miss |
| **14** | **missed entirely** | **r6** | **1.14** | 9 | **selected** |

Case 14 is the only tool that is simultaneously: a clean v3 false negative, a
severe true-wear case, a v4 recovery, and a producer of both a WARNING and a
CRITICAL material change with decision candidates — and its decision timing can
be checked against post-hoc VB without inventing any economics.

**Reconstructed chain (leakage-gated; nothing after the cutoff is used):**

```
runs present: 1,2,3,4,5,6,8,9,10   (run 7 absent from the dataset)
baseline    : runs 1–3 (per-case medians, RMS + HF)
post-hoc VB : r6=0.35  r8=0.60  r9=0.81  r10=1.14   (never read by the pipeline)

r4  obs 0  wear 0     integrity 100    insufficient_data  UNKNOWN
r5  obs 0  wear 0     integrity 100    insufficient_data  STABLE
r6  obs 1  wear 7.2   integrity 94.96  insufficient_data  SLIGHTLY_DETERIORATING
      + spectral_shift  AE_spindle HF 2.28× over 9 windows
r8  obs 4  wear 32.4  integrity 77.32  insufficient_data  DETERIORATING
      + transient_burst  AE_spindle, 10 windows, excursion 2.19   [HIGH]
      + spectral_shift   AE_spindle HF 2.22× over 8 windows       [MEDIUM]
      + wear_coherent    3/4 channels, worst AE_spindle 1.74      [MEDIUM]
      => MATERIAL CHANGE  SIGNAL_THRESHOLD_BREACH [WARNING] (advisory 25)
      => DECISION decision_5  "Wear evidence breached a critical bound for
         case/tool milling-case-14. Should machining be stopped?"
         evidence: 4 observations, 4 refs, 1 change
r9  obs 7  wear 57.6  integrity 59.68  serviceable (MEDIUM)  DETERIORATING
r10 obs 9  wear 70.8  integrity 50.44  serviceable (MEDIUM)  DETERIORATING
      => MATERIAL CHANGE  SIGNAL_THRESHOLD_BREACH [CRITICAL] (65)
      => DECISION decision_7  (same template), 9 obs / 9 refs / 1 change
```

**Proposed evidence cutoff for the Milestone 5 experiment: run 8.** It is the
first checkpoint with a decision candidate, it coincides with true VB crossing
the pre-registered 0.50 mm serviceability limit (0.60 mm), and it leaves runs
9–10 as genuinely unseen future.

**Caveat that must travel with this case:** the run-8 decision is a product of
triple-counted evidence (§3). It is still the right case — it is the one that
makes the architectural problem visible rather than hiding it.

## 5. Current DecisionCandidate (what actually exists)

`src/penoch/types/decisions.ts` — frozen, data-only:

```
id, systemId, triggerRuleId, proposedQuestion, snapshotId,
engineVersion, domainModelVersion, changeTypes[], severities[],
supportingEvidence { materialChangeIds[], observationIds[], evidenceRefs[] },
status: PENDING|EDITED|APPROVED|DISMISSED, createdAt, history[]
```

Present and working: full back-reference to snapshot, change, observations and
raw source locations; deep-frozen; no EXECUTE state; lifecycle transitions
enforced with terminal APPROVED/DISMISSED.

Absent and needed for a handoff: no `evidenceCutoff` field (the run/cycle at
which the candidate was valid is implicit in the snapshot only); no
domain-model **hash** (only version); no human-supplied constraint slot; no
approval provenance; no independence descriptor; no field distinguishing which
parts of state the downstream consumer may see.

## 6. Original SEUS Architecture (verified from `D:\ORSYN`, read-only)

Deterministic path, all under `ORSYN/lib/seus/`:

```
rawPrompt
  → extractSignals()            signal-extraction.ts (1,334 lines, keyword/regex NLP)
  → generateSignalDrivenScores() signal-scoring.ts   (24 signals → 15 dimensions)
  → live-provider overrides      report.ts           (trend_longevity, saturation_index,
                                                      competitive_density — only if isLive)
  → context-sensitivity adjustments
  → computeModuleResult() × 3    engine.ts
  → computeOverallScore()        engine.ts           (35/40/25 module weights)
  → determineVerdict()           engine.ts           (Avoid / High Risk / Monitor / …)
  → evaluateOverrides()          engine.ts           (7 structural ceilings)
  → computeAnalysisConfidence(), computeEvidenceConfidence(), computePolarizationIndex()
  → SEUSReport
```

Confirmed from source:

- **15 dimensions in 3 modules**; module weights **opportunity 0.35 / risk 0.40
  / positioning 0.25** — 35/40/25 is current.
- Within-module dimension weights per `SCORE_DEFS`; every value on a single
  higher = better polarity; `isAdverse` is display-only (explicitly documented
  after a prior double-inversion bug).
- **Missing-signal defaults**: absent opportunity-side signal = **40**
  (`NEUTRAL_ABSENT`); absent risk signal = **50** (unknown ≠ risk-free).
- Dimension values clamped **5–95**; module scores unclamped weighted sums;
  overall rounded.
- **Verdict thresholds**: Avoid < 29 (or opportunity raw < 25, or
  trend_longevity ≤ 15, or fragility ≤ 10, or ≥ 2 risk dims ≤ 15);
  High Risk ≤ 43 (or risk module < 31, or specific dimension floors);
  Monitor 44–56 with trend ≥ 55 and window ≤ 40; ≥ 49 Caution; ≥ 64 Strong.
- **7 structural overrides**, all firing on `value <= threshold` (platform 25/10,
  supplier 20, fragility 20, revenue concentration 15, trend longevity 20).
- **Analysis Confidence** = `20 + 0.45·contextRichness + 0.35·signalCoverage`,
  clamped 5–95. **Evidence Confidence** =
  `14·externalCount + 12·marketValidationCount + 3·userCount + 9·attachedCount`,
  clamped 2–98, with an external-grade gate for "Well Validated".
- **No LLM and no network I/O in the scoring path.** `buildReport()` is pure
  except `generatedAt` (date-only). Providers are injected; `null` degrades to
  "modeled". This makes deterministic golden fixtures possible.

## 7. SEUS Generic vs Domain-Specific Boundary

The requested A/B/C split **does not hold cleanly in the current code**.

**A — genuinely generic mechanics** (small): `computeModuleResult`,
`computeOverallScore`, `moreRestrictive`, `applyOverrideCeilings`, band
helpers, weight renormalisation in `applyDomainWeightOverrides`, the 5–95
clamp.

**B — declarative domain model** (present but not isolated): `SCORE_DEFS`,
`MODULE_WEIGHTS`, `DIMENSION_WEIGHTS`, `PORTFOLIO_DECISION_WEIGHT_MULTS`. These
are data, but they live *inside* `engine.ts` / `signal-scoring.ts` and are
imported by identifier, not loaded as configuration.

**C — executable market adapter**: `signal-extraction.ts`, `context.ts`,
`business-understanding.ts`, `competitors.ts`, `trends.ts`, `domain.ts`,
`recommendations.ts`, `insights.ts`.

**Hidden market assumptions inside the "generic" layer — these are the blocker:**

1. `determineVerdict()` hard-codes market dimension ids (`trend_longevity`,
   `fragility_exposure`, `platform_dependency`, `opportunity_window`) and
   market semantics ("Monitor = demand intact but entry window shut").
2. `evaluateOverrides()` hard-codes all seven market override rules as inline
   code with market rationale prose, not as a data table.
3. `scoreDimension()` hard-codes the 24-signal market taxonomy and its
   sub-weights inside the function body; a domain cannot supply a different
   signal set without editing the function.
4. Both confidence axes are market-defined: `externalCount` means live
   trend/competitor providers; `marketValidationCount` means
   revenue/customers/waitlist/traction.
5. Verdict labels themselves ("Strong Opportunity", "Avoid") are market entry
   vocabulary.

**Observed dead layer:** through `buildReport()`, no structural override ever
fires. The missing-signal floors (40/50) keep every dimension in roughly the
34–69 band, far above the 10–25 override floors. Overrides were reachable only
by calling `evaluateOverrides()` directly with synthetic values (fixture g08).

## 8. SEUS Golden Baseline

**No valid pre-existing fixtures were found in `D:\ORSYN_POC`** — the POC
contained no SEUS code or fixtures of any kind before this pass.

**Created this pass** (expected values generated *only* from original
`D:\ORSYN`; no POC re-implementation exists or was consulted):

- `artifacts/seus-golden/capture-from-original.ts` — capture harness, imports the original
  read-only.
- `artifacts/seus-golden/g01…g07.json` — full-report fixtures covering ordinary
  scoring, missing opportunity evidence, unknown-risk defaults, a rich
  validated input, concentration language, declining-category language, and an
  out-of-domain manufacturing control.
- `artifacts/seus-golden/g08-structural-override-unit.json` — override firing
  and verdict ceilings at engine-function level (unreachable via the prompt
  path, see §7).
- `artifacts/seus-golden/g09-confidence-unit.json` — both confidence formulas
  at their boundaries.
- `artifacts/seus-golden/index.json` — summary.

`generatedAt` (date-only) is stripped; **two consecutive captures are
byte-identical**. Recorded baselines include: g01 overall 56 "Opportunity With
Caution"; g02 overall 40 "High Risk"; g04 overall 61 "Opportunity With
Caution"; g08 overall 53, pre-override "High Risk", overrides 1/2/3 firing.

## 9. What PENOCH Knows (case 14 @ run 8, code-supported only)

- Structural state: wear index 32.4, stability 100, integrity 77.32 (derived).
- Phase `insufficient_data` (4 observations < the hard-coded gate of 5) with
  confidence `NONE`.
- Direction `DETERIORATING` vs the run-6 snapshot, with per-target deltas.
- One material change: advisory `SIGNAL_THRESHOLD_BREACH`, WARNING,
  edge-triggered, with supporting observation ids.
- Four confirmed observations, each with statement text naming channel, window
  counts, ratios and rule version; each with an `EvidenceReference` locating
  `case=14;run=N;kind=…` inside `DATA_TEST2/mill.mat`.
- Identity/comparability anchors: `engineVersion`, `domainModelVersion`,
  `domainModelHash`, `observationSetHash`, previous-snapshot link.
- Which parameters are experimental (every domain constant carries
  `experimental: true` + basis string).

**Note the awkward truth the handoff must carry honestly:** at the proposed
cutoff PENOCH's *phase* is `insufficient_data`. The decision candidate is real,
but the structural classification behind it is "not enough evidence to
classify". A snapshot that presents this as a confident structural state would
be lying.

## 10. What Humans Must Supply

Not derivable from any artefact in this repository:

- The actual decision wording (the generated question is a template render:
  "Should machining be stopped?" — with `{phase}` never substituted for breach
  rules).
- Whether the tool can be changed now, at shift end, or only at a scheduled
  window.
- Spare insert availability.
- Whether the current job is quality-critical (surface finish tolerance).
- Operational priority: throughput vs scrap risk.
- Confirmation that runs 1–3 were genuinely a healthy baseline (the adapter
  assumes it).
- Whether the four correlated observations should count as one finding — a
  judgement the engine cannot make (§3).

None of these exist today; the pipeline auto-confirms with a placeholder
reviewer string and no human has ever supplied a constraint.

## 11. What Is Unknown (verified against the dataset)

`mill.mat` fields are exactly: `case, run, VB, time, DOC, feed, material,
smcAC, smcDC, vib_table, vib_spindle, AE_table, AE_spindle`. Therefore the
dataset contains **no**: insert cost, machine hourly rate, downtime cost,
changeover time, production schedule, order book, scrap/rework cost, part
value, customer deadline, staffing, safety consequence, contractual penalty,
spare inventory, remaining-useful-life target, or quality specification.

Also absent: spindle speed (documented externally only), and VB for 30 of 167
runs. `Readme.pdf` could not be text-extracted (subset-font encoding), so even
the documented wear-out criterion is not machine-readable here — the 0.50 mm
threshold used throughout is an analyst assumption, not a dataset fact.

**Every input SEUS would need to evaluate a *maintenance action* is missing.**

## 12. Evidence Dependency / Double Counting

See `artifacts/milestone5-evidence-dependency.md` (written this pass) for the
dependency graph, the measured co-firing statistics, the single-family
counterfactual table, and the minimum non-duplicating representation.

Headline: **the minimum defensible payload is one phase + one direction + one
index value + one material change + one decision candidate + provenance
references + an explicit independence descriptor** (`observationCount`,
`distinctSourceRuns`, `distinctKinds`). Passing signals *and* the metric *and*
per-observation evidence would present the same underlying excursion to a
second scoring engine three more times.

## 13. Proposed DecisionContextSnapshot

Name is acceptable; the schema below is deliberately smaller than the brief's
candidate list. Each field must answer "why does the consumer need this?".

| field | why the consumer needs it |
|---|---|
| `snapshotId` | identity for replay and audit |
| `engineVersion`, `domainModelVersion`, `domainModelHash` | comparability gate; a consumer must refuse to compare across ontology change, exactly as PENOCH does |
| `systemId` | which physical asset the decision concerns |
| `evidenceCutoff` (`{unit:'run', value:8}`) | proves nothing after the cutoff influenced the decision; makes leakage testable downstream |
| `decisionCandidateId` + `proposedQuestion` (machine) | the subject of evaluation |
| `humanQuestion` (edited wording, nullable) | what the human actually decided to ask |
| `structuralState` = `{phaseId, phaseConfidence, direction, indexValue, indexScale}` | the entire useful derived state, compressed once |
| `materialChange` = `{type, severity, label, threshold, edgeTriggered:true}` | the trigger; severity is the only ordinal the consumer can legitimately read |
| `evidenceSummary` = `{observationCount, distinctSourceRuns, distinctKinds, kinds[], confidenceMix}` | lets the consumer discount correlated evidence instead of summing it |
| `evidenceRefs[]` (ids + locations only) | auditability; **not** weight |
| `experimentalParameters` = `{count, allExperimental:boolean}` | tells the consumer that every threshold behind this state is uncalibrated |
| `humanConstraints[]` = `{key, value, providedBy, providedAt}` | the only channel for operational facts; empty array means "none supplied", never "none exist" |
| `unknowns[]` (explicit list, e.g. cost, downtime, spares) | forces the consumer to model absence rather than default it |
| `approval` = `{status, actor, at, rationale}` | eligibility gate; see §14 |
| `payloadHash` | freezes exactly what the consumer was allowed to see |

**Deliberately omitted:** the metric value (arithmetic restatement of the
signals); the full signal array; individual observation statements; the impact
ledger; condition traces; the snapshot chain. All are reachable through
`snapshotId` if an auditor needs them, and none add independent information to
a downstream evaluation.

Immutable after approval; `payloadHash` makes tampering detectable.

## 14. Proposed Human Gate

**Machine-generated:** candidate observations, all state, material change,
proposed question, evidence summary, unknown list.
**Human-controlled:** confirmation of each observation (today: bypassed),
question wording, constraints, approve/reject, rationale.
**Immutable on approval:** everything above plus `payloadHash`.

Transition: `DecisionCandidate(PENDING)` → review → optional `EDITED` wording →
optional constraints → `APPROVED` | `DISMISSED`. Only an `APPROVED` snapshot is
eligible downstream; the eligibility check must be a *type-level* boundary (the
consumer accepts only an `ApprovedDecisionContext` branded type produced solely
by the approval function), not a runtime `if`, mirroring how
`ValidatedDomainBranded` is produced only by `prepareDomain`.

Rejection: `DISMISSED` is terminal (already enforced); the snapshot is retained
with rationale — a rejected candidate is evidence about the reviewer, not
garbage.

Approval provenance: yes — actor, timestamp, and the observation ids the actor
actually saw. Without the last item, "approved" cannot be distinguished from
"rubber-stamped".

**Honest precondition:** the human gate is currently *simulated everywhere*
(`AUTO-CONFIRMED FOR DEMONSTRATION`). Milestone 5 should not describe the gate
as validated until at least one path exists where confirmation can fail and the
pipeline behaves correctly.

## 15. Proposed SEUS Adapter Boundary

The honest answer to the brief's A/B/C/D is **C, bordering on D**.

- **C** — the deterministic mechanics (weighted module aggregation, banding,
  ceiling application, clamping, renormalisation) are reusable. The dimension
  model, signal taxonomy, verdict semantics, override rules and both confidence
  formulas are market-specific and would need replacement, not renaming.
- **B is also true** — those market assumptions are currently embedded in
  `engine.ts` itself (§7), so extraction must precede any reuse.
- **D applies to the score** — see §16.

Minimum adapter, if Pass 2 proceeds: `ApprovedDecisionContext` →
`{ dimensionValues, evidenceDescriptor }` for a **small, purpose-built
manufacturing dimension set**, not the 15 market dimensions. No manufacturing
ontology should be invented in Pass 2.

## 16. Is a Manufacturing SEUS Score Defensible?

**No. Not from this dataset, and not with the current SEUS dimension model.**

Empirically demonstrated, not argued. Fixture
`g07-out-of-domain-manufacturing.json` feeds unmodified SEUS a faithful
description of the case-14 decision. Result:

- overall **40**, verdict **"High Risk"**, driver *"Risk 42 is the constraint
  (opportunity 40)"*
- all 15 dimensions land in 34–46 — the arithmetic signature of the
  missing-signal defaults (40 / 50), containing **zero** information about the
  tool
- Evidence Confidence **2/100 "Exploratory"**, yet Analysis Confidence
  **45 "Reasonable"**
- remediation advice: *"Add real customer or revenue numbers"*, *"State your
  pricing model"*

SEUS does not fail loudly on out-of-domain input — **it fabricates a
plausible-looking verdict**. That is the most dangerous possible behaviour at
this boundary.

Three independent reasons a score is not defensible today:

1. **Missing action information** (§11). Evaluating "should machining stop?"
   requires the cost of stopping and the cost of not stopping. Neither exists.
2. **Missing evidence-independence handling** (§3). The severity that would be
   scored is inflated by correlated evidence; the flagship trigger is a
   triple-count.
3. **Missing discrimination** (§1). v4 flags 15/16 tools. A dimension built on
   "how worn is this tool" would be near-constant across the fleet.

**A defensible Milestone 5 outcome exists without a score:** demonstrate that
PENOCH can emit an approved, provenance-complete, non-duplicating decision
context, and that SEUS **correctly refuses** to score it for named missing
inputs. A refusal with an explicit missing-input list is a stronger result than
a fabricated 0–100.

## 17. Does PENOCH Core Need Modification?

**Not for the handoff. Yes, eventually, for the dependence problem — and that
is a separate decision.**

- Snapshot construction, provenance, decision candidates and the lifecycle are
  already sufficient to build a DecisionContextSnapshot **outside** the core.
- The evidence-independence gap (§3) is a genuine core limitation, as is the
  recovery/reversion gap already recorded in `core-change-proposal.md`. Neither
  should be changed inside Milestone 5.
- Two smaller latent issues remain unaddressed and would surface if snapshots
  are persisted and exchanged: `computeState` never verifies that
  `obs.systemId` matches the requested `systemId`, and it re-verifies neither
  the domain brand nor the previous snapshot's self-reported version/hash.
  These matter more once a snapshot leaves the process.

## 18. Does SEUS Core Need Modification?

**Yes — extraction before reuse, not adaptation in place.**

Required before any manufacturing evaluation could be attempted:

1. Lift the market dimension set, override table and verdict rules out of
   `engine.ts` into declarative configuration.
2. Replace `scoreDimension`'s hard-coded 24-signal taxonomy with an injected
   signal set.
3. Replace both confidence formulas — neither can represent sensor evidence.
4. Add a **refusal path**: a first-class "cannot evaluate — missing inputs X,
   Y, Z" outcome. This does not exist; the engine always returns a score.

Item 4 is the highest-value change and is useful to the market product too.

## 19. Risks

1. **Fabricated authority.** Unmodified SEUS returns "High Risk 40" for a
   milling decision. If any Pass-2 artefact renders that number, the project
   has manufactured a false result. *Mitigation: the refusal path (§18.4).*
2. **Double-counting compounds across engines.** Correlated evidence already
   inflates PENOCH severity; feeding signals + metric + observations into SEUS
   would inflate it again. *Mitigation: the minimal payload (§13).*
3. **`insufficient_data` at the cutoff.** The flagship snapshot's phase is
   literally "not enough evidence". Presenting it as structural state would be
   dishonest. *Mitigation: pass phase confidence verbatim, never suppress it.*
4. **The human gate is still theatre.** Nothing has been reviewed by a human;
   an "approved" snapshot today means an auto-confirm loop ran.
5. **Detector specificity is unproven** (15/16 flagged). Any downstream
   consequence inherits that.
6. **Test theatre in the evidence layer.** Two v4 tests do not test what they
   claim: the "process-condition safety" test evaluates only the warm-up window
   that the implementation unconditionally suppresses; the "single-window spike
   is rejected" test mutates **run 3 — a baseline run** — so no evidence path
   runs. Applying the same injection to an evaluated run (run 9 of case 2)
   *does* fabricate `transient_burst_evidence`, and poisoning the baseline
   *removes* a real downstream `spectral_shift_evidence@r14`. Baseline
   poisoning is currently undetected and unguarded.
7. **Metric inflation in reporting.** The CRITICAL count is double-counted by
   the comparison harness (§1); a snapshot that carried "10 CRITICAL" forward
   would propagate an artefact.
8. **Scope creep into a manufacturing ontology.** The brief explicitly forbids
   inventing 15 manufacturing dimensions; the pull to do so will be strong once
   a refusal is the alternative.

## 20. Recommended Pass 2 Implementation

**Scope: the handoff and the refusal — not a manufacturing score.**

New files (POC only):
- `src/handoff/types.ts` — `DecisionContextSnapshot`, `ApprovedDecisionContext`
  (branded), `HumanConstraint`, `EvidenceSummary`.
- `src/handoff/buildContext.ts` — pure: `(ComputeStateResult, DecisionCandidate,
  cutoff) → DecisionContextSnapshot`. Computes the independence descriptor from
  the observation set; no core changes.
- `src/handoff/humanGate.ts` — `review/edit/addConstraint/approve/reject`;
  approval is the sole producer of the branded type; `payloadHash` via the
  existing `stableHash`.
- `src/adapters/seus-manufacturing/eligibility.ts` — evaluates whether an
  approved context contains what an evaluation would require; returns
  `{ evaluable: false, missing: [...] }` for this dataset.

Reused read-only from `D:\ORSYN`: nothing copied in Pass 2. Copying SEUS into
the POC should wait until the extraction in §18 is approved; the golden
fixtures already exist to prove parity when that happens.

Tests:
- deterministic replay: identical inputs → byte-identical snapshot + hash;
- leakage: a snapshot at cutoff run 8 is invariant to tampering with runs 9–10;
- gate: an unapproved context cannot reach the eligibility function (type-level
  + runtime assertion);
- evidence dependency: the descriptor reports 4 observations / **2** distinct
  source runs (r6, r8) / 3 kinds for case 14 @ r8 — i.e. three of the four
  observations describe a single run, which is the number that reveals the
  correlation;
- refusal: eligibility returns `evaluable: false` with the named missing inputs;
- core integrity: re-verify 38/38 SHA-256 at start and end;
- golden parity: re-run `artifacts/seus-golden/capture-from-original.ts` and assert the committed
  fixtures still reproduce byte-identically from the original.

**Size: SMALL–MEDIUM.** Roughly 300–450 lines of new POC code plus ~10 tests,
no core edits, no SEUS copy, no ontology. It is MEDIUM rather than SMALL only
because the human-gate branding and the hash-freeze need care to get right
once.

## 21. Stop/Proceed Recommendation

**PROCEED WITH LIMITATIONS.**

Proceed with: the DecisionContextSnapshot, the human gate, the evidence
independence descriptor, and a SEUS **eligibility/refusal** boundary.

Do **not** proceed with: a manufacturing SEUS score, manufacturing dimensions,
copying SEUS into the POC, or any change to either engine core.

The audit's central conclusion is that Milestone 5's honest deliverable is a
*provenance-complete, non-duplicating, human-approved decision context plus a
demonstrated refusal* — and that this is a stronger result than a number.
