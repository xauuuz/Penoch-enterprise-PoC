# Battery RW9 Experiment — PREREGISTRATION (frozen before implementation)

**Status:** PREREGISTRATION ONLY. No adapter/domain code exists yet; no thresholds, weights, deltas, phase cuts assigned; no evaluation run performed.
**Audit reference:** `artifacts/battery-rw9-audit.md` (dataset facts: 113,578 rows; C/D/R = 28,313/28,487/56,778; 80 ref pairs ≈3,020–3,030 steps apart; capacity curve 2.0977→0.7502 Ah).
**Central question:** Can frozen PENOCH generic logic track long-horizon structural deterioration of ONE asset across repeated C/D/R regimes, distinguishing temporary/local recovery from genuine structural recovery, **without access to reference-discharge capacity**?

---

## 1. Information firewall (FROZEN)

Hard rule (binding for any future adapter): reference-discharge capacity, SOH derived from it, capacity-fade crossings (90/80/70/60/50/40%), retrospective EOL labels are **evaluation-only** and must never enter adapter evidence, observation statements, signals, metrics, phases, material-change inputs or Direction of Travel.

| Field / derived quantity | Adapter allowed | Context only | Evaluation only | Forbidden / proxy risk | Reason |
|---|---|---|---|---|---|
| `step_index` | – | ✔ (ordering key) | – | as *evidence*: YES-risk (perfect age proxy) | Required for chronology gating only; must not appear inside any signal/metric computation as a feature |
| `type` ∈ {C,D,R} | ✔ (regime tag) | ✔ | – | – | Row itself is measurement metadata; conditioning health judgments on it is legitimate but C/D/R identity alone is NOT structural evidence |
| `comment` label incl. `reference …` identification | ✔ (**identification/exclusion tagging**) | ✔ | – | protocol-grid counting | Knowing WHICH steps belong to reference protocol is plain reading of supplied labels; allowed to tag rows and EXCLUDE them from ordinary-step aggregations. See §2 decision on count/index usage |
| `date`, `start_seconds`, `end_seconds` | – | ✔ (clock) | – | age-as-feature risk | Wall-clock backbone; usable to advance checkpoints and date-stamp state; never a structural-evidence input |
| `duration_seconds`, `sample_count` | ✔ (within-regime) | ✔ | – | – | Behavioral attributes valid only after regime conditioning (e.g., charge duration at matched current class) |
| voltage min/max/mean/start/end | ✔ (core electrical family) | ✔ | – | – | Primary physical signal; requires current-class + SoC-position conditioning (see §3 confounders) |
| current min/max/mean/start/end | ✔ (regime classing) | ✔ | – | – | defines operating classes; also validates pulse vs random-walk identity |
| temperature min/max/mean/start/end | ✔ (thermal context family) | ✔ | – | over-attribution | Context axis by default; structural upgrade strictly gated by §4 |
| ordinary-step `approx_abs_ah` / `approx_signed_ah` | ✔ (delivery behavior within matched current class) | cumulative throughput = context-only | – | cumulative ΣAh = age proxy → never an evidence feature | Per-step delivery at matched conditions is behavioral; Σ since start is bookkeeping duty-stress (monotone ⇒ prohibited as health input) |
| **reference-charge/discharge row aggregates (incl. their Ah)** | ✗ EXCLUDED ROWS | ✔ (exclusion + timing context only) | ref-D Ah = eval truth | ref-C Ah ≈ complement of ref-D Ah ⇒ proxy | Firewall: entire reference-protocol rows are excluded from any adapter aggregation window. Ref-C/charge duration metadata may be logged as context events but do not feed signals |
| SOH (= ref-cap / first-ref-cap) | ✗ | ✗ | ✔ | always | Direct health definition ⇒ evaluation truth |
| Capacity-fade crossings & EOL marks | ✗ | ✗ | ✔ (retrospective report only) | always | Retrospective labels we derive from the truth series |
| reference-cycle index/count (#1..#80) | ✗ as evidence | ✔ (reporting label) | ✔ | schedule leak: choosing checkpoints per ref event would align PENOCH cadence to GT sampling grid | Rejected in §2 — checkpoint rule is calendar/causal instead |
| protocol position (step is n-th since last ref, etc.) | ✔ (coarse position classes) | ✔ | – | fine-grained inverse-position as feature risks encoding cycle grid | Position used only to group/condition; the numeric distance-to-next-ref is forbidden (it predicts future measurement structure) |
| elapsed lifetime / absolute step count | ✗ as feature | ✔ (bookkeeping, labeling) | ✔ (age-baseline control §6) | direct age proxy | Never enters families; used only to label checkpoints and to run the anti-cheat age baseline |
| slow 0.04 A discharges, pulsed tests rows | ✔ (distinct regime classes) | ✔ | – | – | Handled as their own current-classes with their own envelopes (or excluded for sparsity) — implementation declares choice BEFORE run |

**Reference-cycle identification ruling:** identifying that a step belongs to the reference protocol is **ALLOWED**, solely for (a) excluding those rows from ordinary evidence windows, and (b) logging completion-time context. Using the reference-cycle **number/grid as checkpoint driver, as evidence, or as any function computed into state is FORBIDDEN**.

**Data-flow assertion obligation:** any future battery implementation must ship automated tests asserting no code path reads reference-protocol rows' Ah/capacity into candidates/signals/metrics and that removing all reference rows entirely leaves the PENOCH trajectory byte-identical where the run is purely random-walk-fed (reference-pure exclusions). This check is part of the frozen contract, not optional hygiene.

---

## 2. Chronology and checkpoint rule (FROZEN — audit's proposal revised)

The audit proposed "checkpoint per completed reference charge". **Rejected as primary rule**: it would synchronize PENOCH's sampling grid to the ground-truth measurement events (80-point grid), creating structural leakage of evaluation design into the engine's longitudinal picture, and would make reference rows load-bearing for chronology despite being firewall-excluded.

**Frozen checkpoint rule — daily causal checkpoint on the protocol clock:**

- Time base: `start_seconds`/`end_seconds` elapsed protocol time (wall-clock `date` provides the human-readable mirror; both were verified consistent in the audit).
- A checkpoint fires at each boundary of a **protocol day** (`day d = [d·86400, (d+1)·86400)`), i.e., stride = one wall-clock day on protocol seconds, ~147 checkpoints for RW9.
- What advances a checkpoint: **elapsed protocol time alone**. No data-event, no reference event, no capacity event participates.
- Data available at checkpoint t: exactly the **ordinary** (non-reference) C/D/R steps fully ended before t (`end_seconds ≤ t`). Reference rows are dropped at ingestion for all aggregation purposes (§1) while their existence/timing may remain as silent exclusion log.
- Grouping: steps are processed **grouped by contiguous same-type runs, aggregated to the day grain**; individual micro-steps are not separately elevated to observations. Asynchronous/irregular durations are handled naturally: short random-walk micro-steps (~72–75 s median) accumulate many samples per day; long special steps (>24 h, e.g., 0.04 A discharges spanning days) contribute once they END (a step straddling multiple days appears at its end-day checkpoint, keeping pure causality and avoiding partial-window contamination); this is stated now so late-appearance is expected behavior, not a bug.
- Zero-duration micro-steps (10,315 rows): merged into their containing day-run aggregation; they contribute recency-less no-op entries and can never independently fire an observation (no special-case evidence value).
- Large temporal gaps (none >7 d exist, but rule pre-registered): gaps produce checkpoints with insufficient fresh data ⇒ phase stays `establishing`/unknown-equivalent, direction stays UNKNOWN-like under core semantics; staleness carries explicitly. No gap-interpolation, ever.
- Elapsed age influence on evidence: **NONE**. Age (step/day number) labels snapshots; it cannot enter any family quantity, envelope normalization, decay model, drift allowance, or threshold adaptation. Envelopes come exclusively from early baseline §3 windows measured against like-for-like regimes.
- Baseline freeze: candidate baselines formed from the earliest consecutive fully-covered N protocol days available after intake (N unspecified-number, `experimental: true` at implementation); frozen thereafter; never re-derived later (anti-drift-of-baseline rule). The specific day-count is declared in the battery domain when written and immutable during the run.

---

## 3. Measurable evidence families (FROZEN set — five families, no numbers)

All quantities use ONLY firewall-allowed fields, conditioned on regime/current-class as specified. Numeric envelope widths, minimum-window lengths, persistence counts, cooldowns: unassigned here; every such parameter carries `experimental: true, basis, model_version='battery-rw9-v1'` at implementation and none may be tuned post-reveal.

### Family E — Electrical deviation (discharge-side, regime-conditioned)
- **A. Quantity:** voltage level summaries (mean/start/end/min) of ordinary D steps, stratified by fixed current-magnitude classes (class grid declared at implementation, derived from observed current distribution, e.g., dominant levels found in audit: 0.75–4.5 A ladder) and coarse SoC-start position buckets (start-voltage-at-rest-follow bucket) — deviation of D-window voltage signatures from frozen baseline envelope of same class × position cell.
- **B. Regime/context required:** type=D; current-class membership; preceding R → first-load-step sub-window tagged separately (see anti-rebound rule §4).
- **C. Availability:** causal within each completed day; persistent-form needs W consecutive covered days (W experimental).
- **D. Interpretation:** sustained downward signature departure ⇒ deteriorating tendency; sustained upward ⇒ improving tendency (bidirectional honored). Rest-rebound artifacts are excluded from this family's input cells rather than interpreted (they are re-introduced only through Family R-diagnostics if ever needed).
- **E. Confounders:** thermal coupling of voltage; SoC start spread; within-class mix drift (e.g., more high-side of the class late in life); ambient day patterns. Mitigations: class×position×(thermal decile) conditioning grid declared pre-run.
- **F. Temporary reversal observable:** YES at day-granularity (envelope re-entry), persistence logic decides epoch flip, never single-day flips.

### Family X — Energy-delivery behavior
- **A. Quantity:** delivered signed-Ah normalized by active-current seconds (a rate-shaped quantity) for matched D current-classes; equivalently delivery efficiency shape, evaluated over day-buckets.
- **B. Regime/context:** D-only; same class×SoC-position conditioning as E; cumulative throughput explicitly NOT part of this quantity (context-only ledger).
- **C. Availability:** day-causal; slow/pulsed regimens analyzed as separate classes or excluded-by-sparsity (choice declared pre-run).
- **D. Interpretation:** shrinking rate-normalized delivery at matched conditions ⇒ deteriorating tendency; growth after established adversity contributes to potential structural-recovery candidate (strict §4 gate).
- **E. Confounders:** integration-quality of approx_ah on tiny steps; mix-shift inside classes; temperature effects on deliverable energy.
- **F. Reversal:** YES; same persistence rules as E.

### Family G — Charging mechanics (ordinary charges)
- **A. Quantity:** ordinary (random-walk) C-step shape descriptors at matched current classes: time-to-near-max-voltage proxies derivable from step aggregates (e.g., mean-voltage within class transitions, fraction-in-upper-band vs rest-follow baseline), plus C-duration distributions per class.
- **B. Regime/context:** C-only; class×position conditioning; reference rows entirely absent (firewall).
- **C. Availability:** day-causal.
- **D. Interpretation:** charging-signature slowdown/rise at matched input power ⇒ deteriorating tendency; conversely faster normalized charge reach ⇒ improving tendency.
- **E. Confounders:** SoC-entry variance dominates; heavy conditioning required; low current variance in CV tails.
- **F. Reversal:** YES.

### Family T — Thermal behavior (context family by default)
- **A. Quantity:** temperature extremes/means relative to seasonal/baseline band of corresponding period (self-baselined, frozen early).
- **B. Regime/context:** all types; no cross-family borrowing.
- **C. Availability:** day-causal.
- **D. Interpretation:** excursion/out-of-band flags emitted as CONTEXT observations; by themselves carry **zero structural impact** (mirrors algae shared-env discipline); may only become structurally corroborating THROUGH Family Y cross-checks, never directly.
- **E. Confounders:** ambient season drift (observed rise late-life in audit), duty-induced self-heating dependent on protocol mix that very day.
- **F. Reversal:** trivially yes; irrelevant to structure unless Y-corroborated.

### Family Y — Cross-family persistence qualification (gate, not a signal)
- **A–C:** reuses E/X/G/T outputs; purely logical layer.
- **D. Interpretation:** promotes a tendency to STRUCTURAL interpretation only when ≥2 distinct among {E,X,G} agree in sign across a multi-consecutive-day span (span length W_y experimental) AND thermal attribution does not explain the joint move (T-consistency veto possible). Sets PENOCH-input eligibility: only Y-promoted tendencies drive domain signals; unpromoted observations remain audit-trail items with zero impact.
- **E/F:** designed to suppress transient/regime noise; reversal handling identical to promoted directions.

Regime-conditioned deviation (audit §7 idea) is realized through the class-conditioning grid inside E/X/G rather than a separate family. Persistent-vs-transient discrimination is Family Y's role. **No capacity-based selection was applied** — see §6 disclosure.

---

## 4. Structural semantics (conceptual, FROZEN)

Battery-domain meanings bound to the generic layers:

| Term | Meaning in this ontology (conceptual) | Generic PENOCH mapping |
|---|---|---|
| Improving | Y-promoted positive tendency accumulating bidirectionally on the technical-health signal | POSITIVE polarity confirmations → signal rises; DoT IMPROVING* eligible |
| Stable | Class-conditioned envelopes hold for E/X/G simultaneously; Y idle | minimal new confirmed impacts; STABLE band per domain thresholds (experimental) |
| Deteriorating | Y-promoted negative tendency sustained | NEGATIVE confirmations → metric falls; DoT DETERIORATING* eligible |
| Temporary recovery | Opposite-sign local episode **inside** an established adverse epoch, shorter than W_y and/or lacking second-family corroboration | recorded as LOW-confidence zero-or-minimal-impact observation; MUST NOT flip DoT epoch alone |
| Structural recovery | Established adverse epoch fully reversed: opposite tendency Y-promoted for W_y with ≥2 families AND adverse-era baseline still valid; expected rare | permitted ONLY via full confirm path above; pre-declared as exceptional outcome requiring explicit narrative justification in results |
| Phase transition | Domain metric crossing domain phase cut (cuts undeclared numbers, experimental) | core PHASE_TRANSITION edge trigger unchanged |
| Material change | Same as prior domains: change-rule edge triggers only on promoted/composite shifts | generic core rules; severity ladder mirrors milling/algae conventions |

**Anti-context-mistake clauses (binding):**
- Post-rest voltage rebound (first-load steps following R) is defined as an operational-artifact pattern: such samples sit in separate conditioning cells and are barred from contributing toward IMPROVING interpretations. Ordinary rest/recovery does not equal structural improvement BY CONSTRUCTION of the family grids.
- Thermal excursions ≠ deterioration; structural calls require Y promotion which thermally-explained moves cannot pass (veto clause).
- Single-family flips never justify structural language regardless of magnitude.

Layer separation invariant: `measured step aggregates → family decisions (battery interpretation) → Y-gated impacts → PENOCH generic logic`. The generic core must receive only typed, polarity-tagged, provenance-carrying candidate observations exactly as in prior domains — no battery-specific constructs cross the adapter/core boundary beyond ordinary observation types.

---

## 5. Evaluation protocol (FROZEN)

Evaluation starts only after the complete frozen run produces final snapshots. The 80 reference-discharge capacities (and everything derived from them) meet the runner afterward:

Pre-declared evaluation questions (descriptive/narrative, no optimization):
1. Does adverse Direction of Travel generally precede or accompany the later-revealed capacity loss epochs? Report as ordered qualitative alignment with the fade timeline; capacity crossings (90/80/70/60/50/40%) reported **retrospectively only**, never used to select window sizes or cuts beforehand.
2. During documented temporary capacity plateaus/wiggles, does PENOCH remain adverse when structural evidence remains adverse? (Specifically checks avoiding premature recovery declarations.)
3. Does PENOCH ever declare structural improvement attributable only to rest-rebound or thermal relaxation? Count instances; any instance routed through only single-family or thermal routes counts AGAINST quality even if capacity happens to improve.
4. Do material changes correspond to meaningful changes in the later-revealed trajectory? Reported descriptively (change times vs subsequent slope segments), not as detection accuracy (no TP/FP labels exist or will be manufactured).
5. Is PENOCH simply tracking chronological age? Answered via §6 Age-only baseline comparison, not by narrative assertion.

Constraints: no threshold retuning after reveal (contract violation otherwise); all parameters and code pushed to repo BEFORE any capacity read occurs (implementation PR precedes evaluation script touching the eval CSV columns); determinism enforced by replay tests included with implementation.

---

## 6. Anti-cheating controls (FROZEN)

1. **Age-only baseline:** predict disposition ordering using protocol-day index alone (monotone decline model with no measurements). Compare: does frozen output add ordering information beyond that? Pre-register that SUCCESS requires demonstrating distinguishable behavior — e.g., non-uniform adverse-epoch placement (not simply monotone decay of one score) and correct handling of measured stability stretches late in life.
2. **Regime-only baseline:** reconstruct C/D/R transition schedule alone (type sequence) and show PENOCH output is not just that schedule relabeled — verified concretely by checking Y-gated promotions occur WITHIN regimes across day spans (impossible for pure switch-detectors to produce without extra information).
3. **Temperature-only explanation:** recompute composite excluding all T-correlated contributions; deterioration tendency must survive absence of thermal channel for at least one Y promotion chain, else verdict downgrades.
4. **Capacity-leakage control:** static+dynamic guards (§1 assertions): grep-level code review for forbidden field names in adapter paths; runtime test proving byte-identical trajectories with reference rows stripped from all windows except their explicit exclusion-log; determinism replay.
5. **Retrospective-feature-selection disclosure (honesty note):** the audit phase already observed broad capacity decline and block-level V/T/Ah trends, so total investigator blindness is unrecoverable. Mitigation now frozen: families were fixed from raw physical pairings (voltage-current-temperature-charge at matched regimes) BEFORE this preregistration ran any per-family correlation checks against the 80-point curve; no per-family screening versus capacity has been or will be run pre-reveal; all numeric parameters freeze at implementation commit time.
6. Additional control: no peeking tooling — the evaluation notebook/script must be authored AFTER implementation commit; capacity column loads happen behind an interface that refuses to serve eval data before a completed snapshot hash is recorded.

---

## 7. Outcomes (pre-registered)

**SUCCESS** — All hold: (a) process gates pass (chronology, determinism, leakage assertions); (b) Y-promoted deterioration develops WITHOUT consuming capacity, survives Temperature-only and Regime-only decompositions, and shows alignment with the later-revealed fade epochs that Age-only ordering fails to explain equally well; (c) temporary capacity plateaus/rebounds in the reveal do NOT coincide with improper structural-improvement calls; (d) at least one strict adversarial check remains clean. Even on SUCCESS, N=1 limits generalization claims explicitly — SUCCESS means the frozen architecture demonstrably tracked THIS asset; it does not certify fleet-grade capability.

**PARTIALLY INFORMATIVE** — Deterioration detected with plausible beyond-age information, but temporary-vs-structural recovery distinctions unreliable, OR some families prove inert/degenerate (e.g., G swamped by SoC variance) while others carry the signal honestly.

**INCONCLUSIVE** — Outputs correlate with age but cannot be separated from chronology effects (Age-only baseline explains as much), or regime-conditioned grids cannot be validated internally due to sparsity, leaving true-noise vs method-indistinguishability unresolved.

**FAILED** — Any of: evaluation leakage (any eval-only quantity touched adapter paths); core modification required specifically to make RW9 pass; parameters/rules adjusted after capacity reveal; DoT dominated by C/D/R switching (regime-only baseline indistinguishable); ordinary rest rebound repeatedly interpreted as structural recovery; no information beyond simple age baseline; evidence unable to distinguish persistent structural change from transient operating conditions even after Y gating.

Failure assignment order (mandatory triage before any redesign talk): dataset limitation → evidence adapter → battery ontology → chronology/checkpoint design → generic core invariant.

---

## 8. Core-change rule (FROZEN)

A poor RW9 result does NOT justify changing PENOCH core.

If RW9 disappoints, failure MUST first be attributed to one of: dataset limitation · evidence adapter · battery ontology · chronology/checkpoint design · generic core invariant — in that diagnostic order, with written justification per layer checked.

Core modification becomes discussable ONLY if the experiment exposes a genuinely domain-independent invariant failure demonstrable independently of battery-specific desired outcomes (reproducible on non-battery data or on synthetic structural cases). Any such proposal goes to `artifacts/core-change-proposal.md` review flow; NO such change is implemented inside the RW9 experiment itself. (Consistent with the standing core-freeze policy from post-M5 integrity hardening.)

---

## FROZEN CONTRACT (compact)

- **Allowed information (adapter):** ordinary C/D/R rows (non-reference) — type/comment tags, duration/sample_count, voltage/current/temperature summary fields, ordinary-step approx_signed_ah rate-normalized at matched current-class × SoC-position × thermal-decile cells; protocol-position classes; clock fields for checkpointing/stamping only.
- **Context only:** step_index & absolute time (labels), cumulative throughput ledger, reference-protocol existence/timing (as exclusion log), temperature family default context status.
- **Forbidden / evaluation only:** ALL reference-row aggregates (esp. reference-discharge Ah = capacity truth), SOH curves, fade %, 90/80/70/60/50/40% crossing table, EOL constructs, reference-cycle index/count as evidence or as checkpoint driver, elapsed age as feature.
- **Checkpoint rule:** daily protocol-clock boundaries on end_seconds; advances by time alone; grouped same-regime step aggregation; straddling long steps land at completion day; zero-duration merges; gaps ⇒ insufficient-data checkpoints; age never influences evidence; baseline frozen from earliest N days (N experimental, immutable).
- **Evidence families:** E electrical deviation · X delivery behavior · G charging mechanics · T thermal context (zero structural weight) · Y cross-family persistence qualifier/gate (≥2 of E/X/G agreement, thermal veto).
- **Structural semantics:** improving/stable/deteriorating per Y-promoted tendencies; temporary recovery = sub-W episode without corroboration; structural recovery = rare full reversal with dual-family support and integrity of adverse baseline; phase/material = generic edge triggers only; post-rest rebounds structurally ineligible BY CONSTRUCTION.
- **Evaluation protocol:** run → freeze → then reveal; descriptive alignment questions Q1–Q5; crossings retrospective only; no tuning after reveal; eval tooling gated behind completed-snapshot hash.
- **Anti-cheating baselines:** Age-only, Regime-only, Temperature-only decomposition; capacity-leakage static+runtime assertions; retrospective-selection disclosure recorded; eval-authored-after-commit rule.
- **Success/failure criteria:** as §7; FAILED list as enumerated; N=1 limitation stands even on SUCCESS.
- **Core-change rule:** poor result ≠ core change; triage order dataset→adapter→ontology→checkpoint design→core invariant; core edits only via independent-invariant demonstration outside RW9, via proposal doc, never implemented within the battery task.

*End of preregistration.*
