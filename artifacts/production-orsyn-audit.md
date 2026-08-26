# ORSYN Production Architectural Audit
**Date:** 2026-08-26  
**Scope:** D:\ORSYN (read-only) — testing H1–H6 hypotheses from Enterprise POC  
**Auditor:** Independent review from POC hypotheses; production code authoritative  
**Status:** COMPLETE — no production files modified

---

## Executive Summary

Six hypotheses from Milestone 5 of the Enterprise POC were independently tested
against D:\ORSYN production source code. No hypothesis was accepted on POC
evidence alone; each was evaluated against actual production call graphs and code.

| Hypothesis | Status | Severity |
|---|---|---|
| H1 — PENOCH Evidence Dependence | **PARTIALLY PROVEN** | P2 |
| H2 — PENOCH Recovery / Reversion | **REJECTED** (intended behavior differs from POC) | — |
| H3 — SEUS Insufficient-Input Refusal | **PARTIALLY PROVEN** | P2 |
| H4 — SEUS Override Reachability | **PARTIALLY PROVEN** | P2–P3 |
| H5 — SEUS Confidence Semantics | **PARTIALLY PROVEN** | P3 |
| H6 — Adversarial Test Quality | **PROVEN PRODUCTION ISSUE** | P2 |

Most critical finding: **production SEUS has no unit test suite** — zero coverage
of the scoring engine, signal extraction, override logic, or confidence computation.
All behavioral verification depends on five Playwright e2e tests that do not
exercise the scoring path at all (they mock the LLM and check UI rendering).

---

## Production Architecture Verified

### PENOCH (production)

Source: `projects/penoch/lib/`

**Observation pipeline:**
1. Market data → `generateObservations()` (rule engine, `market/generateObservations.ts`) — produces `CandidateObservation[]` from price rules
2. News + market data → `generateCandidates()` (`ai/generateCandidates.ts`) — LLM (claude-opus-4-8) produces 10–15 AI `CandidateObservation[]`
3. Earnings/filings/insider/economic → separate source fetchers producing more `CandidateObservation[]`
4. Operations documents → `extractObservations()` (`operations/extractObservations.ts`) — LLM produces `CandidateObservation[]`
5. User selects which candidates to **confirm** → stored in `penoch_observations` (Supabase)
6. On load: `computeSignals(confirmed, prev)` (`intelligence/computeSignals.ts`) — additive signal update
7. `computeMetrics(signals, prev)` → `computePhase(metrics, prevMetrics, prevPhase, now, observationCount)` → phase + direction

**Source/event identity:** `CandidateObservation` carries `id` (collision-safe client convenience UUID), `type` (one of 8 enum values), `sentence`, `evidence[]`, `confidence`, `source` (enum: Market/Earnings/SEC Filing/…), optional `sourceUrl`/`sourceTitle` (set only for "Link" source type). **No structural event ID, no underlying-event grouping, no family concept.** `penoch_observations` table stores `type`, `sentence`, `confidence`, `source`, `evidence[]`, `document_id`, `team_id` — no cross-observation event identity column.

**Signal accumulation:** `computeSignals.ts:67-70`:
```ts
for (const obs of confirmed) {
  const impacts = SIGNAL_IMPACT_MAP[obs.type];
  const impact = impacts?.[name];
  if (impact != null) raw += impact * CONFIDENCE_MULT[obs.confidence];
}
```
Every confirmed observation contributes additively. No event-identity gate, no family cap, no semantic dedup.

### SEUS (production)

Source: `lib/seus/`

**Analysis pipeline:**
```
validateInput() → extractSignals() → generateSignalDrivenScores()
→ applyContextSensitivityAdjustments() → applyDomainWeightOverrides()
→ computeModuleResult() ×3 → computeOverallScore()
→ determineVerdict() → evaluateOverrides() → applyOverrideCeilings()
→ computeAnalysisConfidence() → computeEvidenceConfidence()
→ buildReport()
```

Absent OPPORTUNITY signals default to `NEUTRAL_ABSENT = 40` (`signal-scoring.ts:150`).
Absent RISK signals default to `50` (`signal-scoring.ts:193–197`).
All dimension values clamped to 5–95 before context adjustments (also clamped 5–95).
Override thresholds fire when dimension value ≤ threshold (all inverted: low value = high risk).

---

## H1 — PENOCH Evidence Dependence

**Status: PARTIALLY PROVEN**

**Evidence:**

The production signal accumulator (`computeSignals.ts:64–70`) iterates over every confirmed observation additively, with no source-event identity, no family concept, no semantic deduplication, and no dependence weighting. This is structurally identical to the POC finding.

The production LLM candidate generator (`generateCandidates.ts`) sends the entire current market snapshot + up to 10 recent headlines to Claude and asks for 10–15 candidate observations. The prompt instructs the model to "cover as much of the structural picture as the evidence actually supports." A single earnings event (e.g., NVDA beats revenue estimates by 15%) could plausibly generate:
- One `EARNINGS_SIGNAL` candidate (+4 to Earnings Quality, +2 to Demand Strength)
- One `DEMAND_SIGNAL` candidate (+4 to Demand Strength)

If a user confirms both, Demand Strength receives +6 from one underlying financial event. PENOCH has no mechanism to recognize these as co-originated.

**Production-specific distinctions from the POC:** The POC Milling adapter had a deterministic rule engine that always produced the same observation types for the same run-slice. Production PENOCH relies on an LLM for candidate generation, introducing stochastic co-observation risk that the POC did not have. However, production also has a human review step before confirmation — the human can choose NOT to confirm correlated observations, which the POC's simulated confirmation did not model.

**What production prevents:** `lib/research/dedupe.ts` deduplicates research search RESULTS by URL before they are shown to the LLM, preventing duplicate articles from inflating the research context. This does NOT prevent two semantically distinct candidate observations from being generated from the same underlying article.

**Reproduction path:** Send a market scan for a ticker during an earnings period. The rule engine (`generateObservations.ts`) fires `unusual_volume_spike` (market rule, source=Market). Simultaneously the LLM generates both `EARNINGS_SIGNAL` and `DEMAND_SIGNAL` from the same earnings beat. If a user confirms all three, the Demand Strength signal receives: +4 (EARNINGS_SIGNAL) + 4 (DEMAND_SIGNAL) = +8 from one event, on top of a +4 baseline assumption of demand from the volume spike. This is not a theoretical scenario — it matches the normal intended use of the system on earnings day.

**Classification:** Adapter/research-layer + PENOCH core. The LLM generates candidates at the research layer; the core accumulates them without event identity. Neither layer has the responsibility today.

**User impact:** A user could see a Demand Strength or Earnings Quality signal higher than a single event warrants, producing a phase read or direction of travel that is optimistic (or pessimistic, for negative events) relative to what the underlying evidence actually supports. Impact is bounded because: (a) signals are clamped 0–100; (b) a human reviews candidates before confirming; (c) the phase gate requires ≥5 observations before any phase is reported. P2: misleading/confusing but bounded.

**Fix boundary:** ADAPTER FIX (source-event grouping at candidate generation) + CORE FIX (family cap or dependence weighting in `computeSignals`). Likely files: `ai/generateCandidates.ts`, `intelligence/computeSignals.ts`. Regression tests required: signal accumulation with duplicate-event observations, family-cap edge cases. No migration/data implications if fix is prospective (old observations remain ungrouped). Compatibility risk: low (additive; cap only reduces inflation).

---

## H2 — PENOCH Recovery / Reversion

**Status: REJECTED** (different from POC; recovery is structurally possible and partially implemented)

**Evidence:**

The POC finding was that the milling v4 adapter never moved signals upward — `signal_process_stability` increased zero times across 16 tools. This was an adapter property, not a core property.

Production PENOCH signal computation (`computeSignals.ts`) is pure addition over confirmed observations. However, production's `SIGNAL_IMPACT_MAP` includes **negative impacts**:
```ts
CAPITAL_ROTATION: { "Capital Concentration": +3, "Capital Availability": -2 },
NARRATIVE_SHIFT:  { "Sentiment Divergence": +3, "Earnings Quality": -1 },
```

Signals CAN decrease when negative-impact observation types are confirmed, and CAN increase again if later positive observations outweigh them. Recovery is structurally possible without requiring a special counter-event fabrication.

Phase direction (`computePhase.ts:160–171`) is explicitly bidirectional:
```ts
if (pressureDelta > DIRECTION_THRESHOLD || coherenceDelta < -DIRECTION_THRESHOLD) {
  direction = "Deteriorating";
} else if (pressureDelta < -DIRECTION_THRESHOLD || coherenceDelta > DIRECTION_THRESHOLD) {
  direction = "Improving";
}
```
Both "Improving" and "Deteriorating" are first-class states in `computePhase`, with a `DIRECTION_THRESHOLD=3` and a `SLIGHT_DIRECTION_THRESHOLD=1` tier.

**Residual concern (not a defect, noted for completeness):** Stale confirmed observations remain permanently unless manually deleted. A `NARRATIVE_SHIFT` from two years ago continues to add -1 to Earnings Quality indefinitely. There is no observation TTL or decay mechanism. This is consistent with the product's stated intent of tracking structural state over time, not transient sentiment. A user who never prunes old observations may see signals that are historically accurate but not reflective of current conditions. This is an intended trade-off for longitudinal tracking, not a bug.

**Fix boundary:** None recommended. Behavior is intentional.

---

## H3 — SEUS Unsupported / Insufficient Input

**Status: PARTIALLY PROVEN**

**Evidence:**

Production has a `validateInput()` gate (`lib/seus/validation.ts`) called before scoring in every analysis route (`app/api/seus/analyze/route.ts:82–88`). It rejects: inputs < 10 chars, < 3 words, gibberish patterns (repeated chars, long random symbol strings), and inputs with neither business keywords nor coherent English function-word structure. This gate is genuine and catches the most obvious cases.

**What the gate does NOT catch:** A structurally insufficient but syntactically valid business input. Tested cases:

**Case 1 — Minimal valid ("I want to start a business"):** 7 words, contains "business" keyword, passes validation. All signals absent. Score computation:
- All opportunity signals absent → NEUTRAL_ABSENT = 40 per signal
- All risk signals absent → 50 per signal → riskScore = 0.50
- All dimensions score approximately 40–43 after signal aggregation
- Context adjustments: no model (-7 to revenue_concentration_risk), no market (-5 to positioning_advantage), no team (-4 to execution_difficulty)
- Overall score: approximately 40–43 → verdict "High Risk"
- Analysis Confidence: contextRichness ≈ 4 (< 100 words, no factors), signalCoverage ≈ 0 → raw = 20 + 0.45×4 + 0.35×0 ≈ 22 → label "Thin"
- Evidence Confidence: no external, no market validation, no user signals → score = 0 → label "Exploratory"

Result: a user receives `High Risk / Analysis: Thin / Evidence: Exploratory`. The verdict "High Risk" is structurally true — the system has no evidence to support the opportunity — but it reads like a substantive finding, not a refusal. A user might interpret "High Risk" as a meaningful assessment of their specific decision.

**Case 2 — Out-of-domain input (replicating g07 from golden fixtures):** A manufacturing-domain description passed to SEUS. Validation passes (contains business keywords). All SEUS signals absent. Same default-dominated result: High Risk, very low Evidence Confidence. The output contains specific-sounding text ("Structural Stability score") that implies the system assessed the actual business when it assessed only the absence of market signals. This replicates the H3 POC finding exactly for the production code path.

**What is genuinely protected:** SEUS is not designed to "refuse" — it is designed to produce a structured read of any business decision with visible, graduated confidence labels that tell the user how much the result is evidence-backed. For thin inputs, the intended user experience is: verdict (directional) + Analysis "Thin" + Evidence "Exploratory" + a list of specific improvements to add ("Add real customer or revenue numbers…"). The system does surface these — the concern is whether users read the verdict label as more authoritative than the confidence labels suggest.

**Classification:** UX/PRESENTATION concern + optional VALIDATION/GATE enhancement. The scoring math is working as designed. The question is whether the verdict label + confidence labels together communicate the limitation clearly enough for a minimally-described input.

**User impact:** P2. A user submitting a vague prompt receives a "High Risk" verdict with Thin/Exploratory confidence. The verdict looks substantive; the confidence labels are honest but secondary in visual hierarchy. A user who skims the verdict without reading confidence details could make a decision on a default-dominated read.

**Fix boundary:** VALIDATION/GATE FIX (optional minimum-signal gate before scoring) or UX/PRESENTATION FIX (more prominent refusal-or-caveat UI for sub-threshold signal coverage). Likely files: `lib/seus/validation.ts`, `components/platform/SEUSReportView.tsx`. No scoring changes needed. No data migration. Low compatibility risk.

---

## H4 — SEUS Override Reachability

**Status: PARTIALLY PROVEN**

**Evidence:**

The POC finding was that with the POC's simpler SEUS (no live data, no signal-based scoring), override thresholds were unreachable through the normal buildReport path because dimension floors (NEUTRAL_ABSENT = 40) kept all dimensions above override ceilings.

Production SEUS uses a richer signal-based scoring system with context sensitivity adjustments and live external data. Override reachability is more nuanced:

**Override-by-override table (production):**

| Override | Condition | Threshold | Mechanism | Reachable? | Notes |
|---|---|---|---|---|---|
| Override 1 | platform_dependency ≤ 25 | OWC ceiling | normal scoring | **CONDITIONALLY REACHABLE** | Calculated minimum ~24 with all opportunity signals at DECLINE_SCORE=12 (customer loss, revenue loss, team loss simultaneously) and all 5 risk signals at maximum. Requires extreme adverse input AND overall score ≥ 49 for override to be "binding" (if overall < 49 the verdict is already High Risk, making the OWC ceiling non-binding). |
| Override 2 | platform_dependency ≤ 10 | High Risk ceiling | normal scoring | **UNREACHABLE** | Minimum calculated at ~11 even with all opportunity signals declined and all risk signals at max. The NEUTRAL_ABSENT floor (40) for absent opportunity signals prevents the dimension from reaching ≤ 10. |
| Override 3 | supplier_dependency ≤ 20 | OWC ceiling | normal scoring | **UNREACHABLE without live data** | Minimum ~28–30. supplierDependence max = 85 from det.supplierWorse, but other absent signals at 40 keep the aggregated dimension above 20. |
| Override 4 | fragility_exposure ≤ 20 | High Risk ceiling | normal scoring | **UNREACHABLE** | Minimum ~32 even with max regulatory risk (100) and all execution signals at DECLINE_SCORE. The redundant check in `determineVerdict` Step 2 (`fe <= 20 → isHighRisk`) also fires at this threshold — making Override 4 never the "binding" override even if reachable, since isHighRisk would already cap the verdict identically. |
| Override 5 | revenue_concentration_risk ≤ 15 | OWC ceiling | normal scoring | **REACHABLE** | Context adjustment of -7 (no business model) applied to a base score of ~17 yields ~10. Achievable on a real business input that describes no monetization strategy and has declined revenue signals. |
| Override 7 | trend_longevity ≤ 20 | High Risk ceiling | live trend data | **REACHABLE with live data** | `computeTrendLongevityScore()` can produce scores as low as 5 (average interest 5, momentum < -25%, high volatility). Determinism depends on Google Trends API; in absence of live data the mock fallback returns score=50, keeping this unreachable. |

**Additional note:** `determineVerdict` Step 1 (Avoid) and Step 2 (High Risk) include direct dimension checks (`tl ≤ 15`, `fe ≤ 10`, `tl ≤ 20`, `pd ≤ 10`, etc.) that run IN PARALLEL with the override system. Override 2 (pd ≤ 10 → High Risk) is structurally redundant with `isHighRisk` (pd ≤ 10 is already captured in Step 2). Override 4 (fe ≤ 20 → High Risk) is structurally redundant with `isHighRisk` (fe ≤ 20 in Step 2). Neither can be the "binding" override if the isHighRisk condition already fired.

**Effective summary:** 2 of 6 overrides are reachable through realistic production inputs (Override 5 via natural business description, Override 7 via live declining trend data). 2 are provably unreachable (Override 2, Override 4). 2 are reachable only with extreme multi-adverse-signal inputs (Override 1) or structurally impossible due to floor math (Override 3). No existing test confirms any override fires through the production buildReport path.

**User impact:** P3. Overrides that never fire for real inputs provide no protection for those scenarios, but the pre-override verdict machinery (Steps 1–2 in `determineVerdict`) redundantly captures the most severe conditions. The gap is between Override 1 (OWC ceiling) and Override 3 (OWC ceiling) — a truly platform-dependent or supply-chain-dependent business with good module scores could receive "Strong Opportunity" when Override 1 or 3 were intended to cap it at OWC.

**Fix boundary:** ENGINE FIX for Overrides 2 and 4 (remove structural redundancy or lower thresholds to match the floor math), TEST-ONLY FIX for all overrides (add unit tests that verify each override fires for a crafted dimension set), potential VALIDATION/GATE FIX for the NEUTRAL_ABSENT floor if the intent is that severely platform-dependent businesses should reach Override 2. Likely files: `lib/seus/engine.ts`, `lib/seus/signal-scoring.ts`. No data migration. Low compatibility risk on removing dead code.

---

## H5 — SEUS Confidence Semantics

**Status: PARTIALLY PROVEN**

**Evidence:**

The two-axis confidence model is independently designed:
- **Analysis Confidence** (`computeAnalysisConfidence`): `raw = 20 + 0.45 × contextRichness + 0.35 × signalCoverage`. Evidence-INDEPENDENT and score-INDEPENDENT. A verbose, well-structured input with no real evidence can score "Well-formed" (≥ 67).
- **Evidence Confidence** (`computeEvidenceConfidence`): `raw = externalCount × 14 + marketValidationCount × 12 + userCount × 3 + attachedCount × 9`. Never reaches "Well Validated" (≥ 60 + external gate) without live external data or attached sources.

The pairing "Well-formed / Exploratory" can occur on a real production input and was verified through code: a detailed 500-word business description with named market, founder background, and competitive context but no verifiable numbers (no revenue figures, no customer count, no waitlist, no external data, no attached sources) produces:
- contextRichness ≈ 80 (≥ 100 words, 4–5 factors present), signalCoverage ≈ 40–50 → Analysis = ~20 + 36 + 17.5 = 73.5 → "Well-formed"
- externalCount = 0, userCount ≈ 4–6 (founder, model, market, competition each detected) → userCount × 3 = 12–18, marketValidationCount = 0 → evidence score = 12–18 → "Exploratory"

Result shown in the UI (`SEUSReportView.tsx:378-379`): both axes displayed side by side with labels and sub-descriptions. The sub-description for Analysis Confidence reads "how well SEUS understands the opportunity and decision structure" — which accurately describes what it measures, but a user who infers "well-formed" = "the analysis is reliable" has over-read the label.

**Production mitigation that the POC did not capture:** The UI explicitly displays both labels with sub-descriptions ("how much external or user-provided research supports the analysis" for Evidence). The Confidence panel also shows `drivers.negative[]` ("No customer or revenue validation", "Limited external evidence") and `improve[]` with specific actionable suggestions. This is a genuine improvement over a single-axis model.

**Residual concern:** The visual hierarchy (Analysis label large + colored; Evidence label equally prominent) means a user reading quickly sees two prominent numbers without necessarily connecting "Well-formed" Analysis + "Exploratory" Evidence to "this analysis is structurally sound but empirically empty." The UX distinction is clear to an informed reader, potentially ambiguous to a first-time user.

**User impact:** P3. No score/verdict change — only confidence labels. A user who misreads "Well-formed" as "confident result" rather than "SEUS understood the structure of your description" will over-trust a thin read. Bounded by the explicit Evidence Confidence label and the negative driver list.

**Fix boundary:** UX/PRESENTATION FIX only. No engine changes. Consider: a composite label ("Analysis formed, evidence thin") or a more prominent combined summary sentence when Analysis ≥ "Reasonable" AND Evidence = "Exploratory". Likely files: `components/platform/SEUSReportView.tsx`. No data migration. Low risk.

---

## H6 — Relevant Test Quality

**Status: PROVEN PRODUCTION ISSUE**

**Evidence:**

Production ORSYN has **zero unit tests** for any SEUS scoring, signal extraction, override logic, confidence computation, or PENOCH signal accumulation. The only automated tests are 5 Playwright e2e files in `e2e/`:

- `seus-analysis.spec.ts` — "mocked analysis renders verdict and score": intercepts the API via `mockLlmRoutes`, fills the textarea with `seusReportFixture.subject`, checks that the mocked verdict and score appear in the UI. **Does not exercise `buildReport()`, `generateSignalDrivenScores()`, `evaluateOverrides()`, or `computeAnalysisConfidence()` at all.** The mocked response bypasses the entire production scoring path.
- `seus-analysis.spec.ts @live` — calls the real pipeline but asserts only that ANY verdict (regex `Strong Opportunity|Opportunity With Caution|High Risk|Avoid|Monitor`) appears. No assertion about the correctness of the result.
- `penoch-seus-rt.spec.ts` — checks that the PENOCH page renders without an application error and that a heading is visible. No assertion about signal computation, phase, direction, or candidate generation.

**What has no test coverage:**
- `generateSignalDrivenScores()` — 15 dimensions, NEUTRAL_ABSENT defaults, risk signal inversion
- `evaluateOverrides()` — 6 override rules with threshold conditions
- `determineVerdict()` — 4 verdict tiers, 5 structural conditions, override application
- `computeAnalysisConfidence()` / `computeEvidenceConfidence()` — formulas, label thresholds
- `computeSignals()` — SIGNAL_IMPACT_MAP, CONFIDENCE_MULT, additive accumulation
- `computePhase()` — phase rules, direction thresholds, MIN_OBSERVATIONS_FOR_PHASE gate
- `validateInput()` — gibberish patterns, function-word gate
- `extractSignals()` — all signal extraction logic (the largest single file in the SEUS lib)

**Comparison to POC:** The Enterprise POC has 116 unit tests across 17 test files exercising deterministic behavior at the function level with real data. Production has 0 unit tests.

**Severity:** P2. The SEUS scoring engine is the product's core value claim ("deterministic, auditable"). Without unit tests:
1. Regressions in scoring behavior ship without detection (any change to `signal-scoring.ts` or `engine.ts` is unverified)
2. The fix-boundary recommendations for H1, H3, H4 cannot be implemented safely without a test suite to verify correctness before and after
3. The override behavior changes (engine.ts comment: "Polarity note: every dimension value is higher=better... the old code compared '>='") indicate the scoring engine HAS changed significantly in production without surviving tests to prove equivalence

**Fix boundary:** TEST-ONLY FIX. No code changes needed. Add unit tests for the pure-function scoring layer. Likely files: new `lib/seus/engine.test.ts`, `lib/seus/signal-scoring.test.ts`, `lib/seus/signal-extraction.test.ts`, `projects/penoch/lib/intelligence/computeSignals.test.ts`. No data migration. No compatibility risk. Enables safe implementation of fixes for H1, H3, H4.

---

## Cross-Product Findings

**Chain A (proven links only):**
- H1 (correlated evidence amplification) → elevated Demand Strength / Earnings Quality signal → higher Coherence metric → Healthy/Adaptive phase classification achieved sooner than evidence warrants → PENOCH structural state optimistic → if snapshotted via SEUS-RT, feeds Evidence Confidence on subsequent SEUS reports

This chain is structurally plausible from the code. Every link is independently supported by code evidence. The final cross-product effect (PENOCH optimism → SEUS Evidence Confidence inflation) is bounded because PENOCH's SEUS-RT contribution to Evidence Confidence is additive (+9 per snapshot) and the "Well Validated" threshold still requires external-grade evidence. Correlated PENOCH evidence alone cannot push Evidence Confidence to "Well Validated."

**Chain B:**
- H3 (thin input → default-dominated result) + H5 (Well-formed Analysis Confidence alongside Exploratory Evidence) → a verbose-but-unverified input receives "Opportunity With Caution, Analysis Well-formed, Evidence Exploratory." The well-formed label might offset the low evidence label in a user's perception.

Both links proven independently. The combined presentation is the concern.

No speculative chains included.

---

## Prioritized Production Issues

**P1 (no P1 issues found):** No finding qualifies as "product unusable / destructive."

**P2 findings:**

1. **H6 — Zero unit tests on the scoring engine.** Every other finding below is harder to fix safely without this. Fix first.
2. **H1 — Correlated evidence amplification.** Occurs on normal usage during high-news periods. Human review step partially mitigates. Structural, not edge-case.
3. **H3 — Default-dominated result for thin inputs.** Affects users who submit minimal or out-of-domain descriptions. UX fix is low-cost.

**P3 findings:**

4. **H4 — Two overrides provably unreachable (Override 2, Override 4 as binding overrides); Override 3 unreachable without live data; Override 5 reachable.** The scenario where Override 1 or 3 would cap a "Strong Opportunity" to OWC for a platform/supply-chain-dependent business is partially uncovered by the pre-override verdict machinery, but not fully.
5. **H5 — Confidence semantics pairing.** The two-axis model is designed correctly; the UX presentation is the residual concern.

---

## Rejected POC Hypotheses

**H2 — PENOCH Recovery / Reversion** is REJECTED as stated. Production PENOCH has bidirectional signal movement (negative impacts in `SIGNAL_IMPACT_MAP`, bidirectional phase direction in `computePhase`). The POC milling adapter was unidirectional by design of the milling evidence model, not because of a core defect. The stale-observation concern (no TTL/decay) is acknowledged but is an intended trade-off for longitudinal structural tracking, not a bug.

---

## Recommended Fix Order

1. **Unit test suite** (H6) — prerequisite for safe implementation of everything else. Target: `lib/seus/engine.test.ts`, `lib/seus/signal-scoring.test.ts`, `lib/seus/signal-extraction.test.ts`, `projects/penoch/lib/intelligence/computeSignals.test.ts`. Write deterministic tests that do not require an API key or database. Start with override firing conditions (H4), then signal defaults (H3), then accumulation (H1). Expected: ~40–80 tests to achieve meaningful coverage of the pure-function scoring path.

2. **Override cleanup** (H4) — after tests exist, remove Override 2 and Override 4 as they are structurally unreachable and redundant with `determineVerdict` Steps 1–2. Simplify the override list from 6 to 4. Add one test per remaining override that proves it fires through `buildReport`-equivalent logic with a crafted signal set.

3. **Thin-input gate or UX** (H3) — after tests exist, decide: (a) add a signal-coverage minimum below which SEUS declines to produce a verdict and redirects the user to add more context, OR (b) strengthen the UI presentation of Evidence "Exploratory" (more prominent warning banner when evidenceScore < 15). Option (b) is lower-risk.

4. **PENOCH source-event grouping** (H1) — add a source-event identity field to `CandidateObservation` (nullable; set when the LLM can identify the originating event). Add a family cap in `computeSignals` to limit the maximum additive impact per source event. Scope this carefully — it changes historical accumulation behavior, and existing users' confirmed observations have no event identity.

5. **Confidence semantics UX** (H5) — lowest priority; the two-axis model is correct. Consider a composite summary label for the Thin/Exploratory combination.

---

## Exact Proposed Next Task

**TASK: Add SEUS engine unit test suite (H6 fix — prerequisite for all others)**

Write deterministic unit tests for the pure-function scoring layer in `lib/seus/`. No API key, no database, no network required. Install vitest (already a devDependency in D:\ORSYN_POC; check if already in D:\ORSYN). Tests must cover:
- `generateSignalDrivenScores()`: all 15 dimensions, NEUTRAL_ABSENT defaults, risk inversion, clamp behavior
- `evaluateOverrides()`: each of the 6 override rules with a dimension set that triggers it and one that does not
- `determineVerdict()`: each verdict tier boundary, override application
- `computeAnalysisConfidence()` / `computeEvidenceConfidence()`: label threshold transitions
- `validateInput()`: passing/failing cases for each rejection path

Target: ~40 tests. Prerequisite for H3, H4 fixes. No production behavior changes.

---

## Final Verification

- **D:\ORSYN modified:** NO. Key file timestamps: `engine.ts` last modified 2026-07-30, `signal-scoring.ts` 2026-08-06, `computeSignals.ts` 2026-06-28. Session date 2026-08-26. No write operations to any production file performed.
- **Production data mutated:** NO. Audit was read-only code inspection.
- **Commit/push/deploy:** NO.
- **Tests run:** None. No test runner was invoked. All analysis was static code reading + mathematical analysis of scoring formulas.
- **Pre-existing failures:** Not applicable; no test suite was run.
- **Audit-induced failures:** None.
