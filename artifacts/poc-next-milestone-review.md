# POC Next-Milestone Review — what Milestones 1–5 actually proved

**Review only. No implementation performed, no thresholds/domains/datasets/
cores/production modified.** Written after re-executing the full suite and
re-verifying hashes on the current tree: `tsc --noEmit` exit 0 ·
**116/116 tests in 50 files PASS** · PENOCH core **38/38 SHA-256 byte-identical**
against `artifacts/penoch-v0.1.0-core-hashes.txt`.

Sources read in full: `PASSDOWN.md`, `artifacts/milestone5-handoff-audit.md`,
`artifacts/milestone5-evidence-dependency.md`, `artifacts/milestone5-evaluation.md`,
`artifacts/production-orsyn-findings.md`, plus the Milestone 1–4 evaluation
artifacts under `artifacts/`.

---

## A. What Milestones 1–5 actually proved — separated by layer

### A1. Generic PENOCH-core findings (proven independently of any adapter)
- **Determinism**: byte-identical replay of computeState, demos, and handoff
  contexts across every milestone; order-independent, volatile-free
  observation-set hashing (M1–M5).
- **Provenance enforcement**: naked numbers rejected; `experimental/basis/
  modelVersion` mandatory at runtime and validation time (M1).
- **Compatibility gating**: direction UNKNOWN and changes suppressed across
  engine/domain/hash mismatch, incl. a forged-engine test on real data (M1, M2).
- **Evidence gate honesty**: <5 confirmed ⇒ `insufficient_data` even when a
  rule would match (M1); short milling lives honestly never classified (M3/M4).
- **Edge-triggered material changes** fire exactly once per crossing (M1
  synthetic, M2 C-MAPSS, M4 milling).
- **Decision candidates**: data-only, frozen, human-owned lifecycle; M5 Pass 2
  hardened the gate with a runtime mark (not just compile-time branding).
- **Domain neutrality**: the identical frozen core absorbed three ontologies
  (synthetic, C-MAPSS FD001, NASA Milling v3 AND v4) with **zero core edits** —
  the central claim of the POC, now demonstrated, not argued.
- **Value over adapters** (after v4): canonical state, temporal comparability,
  direction semantics, edge-triggered changes, deduplicated decision bundles,
  provenance — verdict MODERATE-to-HIGH.

Core-side weaknesses proven (not fixed — correctly deferred):
- **Additive independence assumption**: `signal = clamp(baseline + Σ impacts)`;
  no concept of evidence identity/family/correlation (M5 §3–4).
- **No recovery/reversion semantics**: signals only recede via adapter-invented
  counter-events (`artifacts/core-change-proposal.md`, reinforced by M4 case 2/7
  transient-resolution evidence).
- `computeState` does not verify `observation.systemId` vs requested systemId,
  nor a previous snapshot's self-reported version/hash (PASSDOWN M5 unresolved #2).
- Direction staircase/oscillation between sparse events (M2/M4 fleets).

### A2. Milling-adapter findings
- Whole-run RMS dilution of transient/channel-asymmetric signatures was real;
  windowed persistence fixed recall (M4: FN 9→0).
- **But the M5 audit corrected the attribution**: the headline 13/16 is carried
  by (a) windowed-median RMS replacing whole-run RMS and (b) the shipped gate
  relaxations (`minChannels` 3→2, `cooldownRuns` 2→1) — the two *new* evidence
  families are jointly unnecessary for the count (handoff audit §1, re-executed
  ablation: families-off+relaxed-gates = 13; v3-gates+new-families = 12).
- **Specificity collapse**: v4 fires adverse direction on **15/16** tools; the
  only silent one (case 6) is structurally unevaluable. Positive rate on
  evaluable tools = **100%**, specificity = **0/2**. "A detector that flags
  every tool reproduces v4's exact FN/FP figures" (audit §1).
- C-MAPSS coherence vs milling asymmetry confirmed the M3 surprise: universal
  sensor-coherence assumptions are **not** generic.
- Audit corrections to narrative docs: FPs are cases **{4, 7}**, not "2"; the
  CRITICAL "10" was a reporting artefact (engine truth: 5 events on 5 tools);
  tests #x7 and the v4 spike test do not exercise their claimed paths (H6).

### A3. Handoff findings (M5 Pass 2, implemented)
- `DecisionContextSnapshot` works as designed: evidence-cutoff enforced both as
  a field AND behaviorally (post-cutoff tampering provably byte-invariant);
  deterministic; provenance-complete; dependence descriptor surfaced
  (observationCount 4 / distinctSourceRuns 2 / distinctKinds 3 on case 14 r8).
- Human gate is real machinery (runtime mark + frozen payload + payloadHash) —
  but every approval is labeled `SIMULATED HUMAN APPROVAL FOR POC`; no real
  human has ever reviewed anything in this codebase.
- SEUS manufacturing eligibility returns a **derived, specific refusal**
  (5 named missing constraint variables), and carries no score-shaped field.

### A4. SEUS-portability findings
- The handoff boundary pattern (PENOCH detects → human approves framing →
  SEUS evaluates **only if eligible**) holds architecturally.
- A manufacturing SEUS score is demonstrably **indefensible today**: no dataset
  supplies action_cost/downtime/schedule/spares/safety constraints.
- Golden fixtures re-verify byte-identical against untouched production SEUS.
- POC-observed production hypotheses (H1 dependence, H2 recovery, H3
  NEUTRAL_ABSENT out-of-domain floors, H4 override-floor gap, H5 confidence-axis
  semantics, H6 test theatre) remain explicitly **UNVERIFIED IN PRODUCTION**.
  Production ORSYN now has its own 166-test foundation (noted, untouched,
  out of scope).

### A5. Unresolved calibration/specificity ledger (the honest debt)
1. **Evidence dependence / double-counting**: the single best-timed decision in
   the project (case 14 r8 advisory breach + decision_5) exists *only* because
   one AE_spindle excursion was counted three times (+12.0 + 7.2 + 6.0 = +25.2
   past the 25 advisory cut). Measured exactly in `milestone5-evidence-dependency.md`.
2. **Specificity collapse** (A2): 100% positive rate, 0/2 specificity.
3. **Calibration debt**: every threshold/delta in every domain is an EXPERIMENTAL
   heuristic; nothing is calibrated to ground truth. Severity handed to SEUS is
   not demonstrated to discriminate.
4. Simulated human approval throughout (no real reviewer).
5. Defective adversarial tests (#x7, v4 spike test) — names claim paths they
   don't exercise (H6; preserved unmodified by instruction).
6. Reporting/documentation artefacts corrected by the M5 audit (CRITICAL
   double-count; FP identification; lead-time definition) — trust audit
   artifacts over PASSDOWN narrative where they conflict.

---

## B. Candidate next milestones — evaluated

| option | marginal information | cost | blockers | verdict |
|---|---|---|---|---|
| **1. Evidence-independence / deduplication experiment** | HIGH — quantifies the one measured architectural crack (A5-1) and decides whether it is adapter-fixable or a true core gap | LOW — reuses existing datasets/adapters; no new data; core frozen | none | **RECOMMENDED** |
| **2. Eligible SEUS decision-context experiment with additional real data** | LOW-MEDIUM — the refusal path is already demonstrated; the eligible path tests data availability more than architecture | HIGH | **Blocked**: no supplied dataset carries cost/schedule/spares/safety constraints; synthesizing them would fabricate the thing being tested, contradicting the real-data rule | NOT NOW (revisit when a real constraint-bearing source exists) |
| **3. Another domain** | LOW — C-MAPSS FD003/multi-fault would mostly re-prove M2–M4's conclusions; the generalization question is already answered twice | MEDIUM-HIGH | none | NOT NOW |
| **4. STOP** | — | — | Premature: the strongest known crack (A5-1/A5-2) is measured but not yet tested for fixability-without-core-change; stopping before that test leaves the headline claim ("structural intelligence generalizes") resting on an artifact-dependent decision | NOT YET — stop AFTER the experiment, with a decisive answer either way |

---

## C. Recommended next milestone (exactly one)

### **Milestone 6 — Evidence-independence / deduplication experiment (adapter-level; core frozen)**

**Question**: can an adapter-side evidence-dependence policy restore
*specificity* without losing v4 recall — with ZERO core changes?

**Why this one**: it is the cheapest possible attack on the single finding that
undermines the POC's headline claim, it is fully executable with existing data
and tooling, and both outcomes are decisive:
- If dedup restores specificity → the core's additive model survives via
  adapter discipline; the architecture claim stands with documented adapter
  obligations; H1 becomes a production-audit recommendation with a known
  mitigation path.
- If no adapter-side policy restores specificity → the additive core genuinely
  cannot represent correlated evidence; H1 is promoted from hypothesis to a
  measured, quantified core-change proposal (the first evidence-backed one).
  Either way the experiment terminates the ambiguity — and is a legitimate,
  honest place to stop the POC afterwards.

**Scope sketch (NOT implemented in this review)**:
- New adapter-only dependence policies as *variants* (v3/v4 untouched):
  V1 = one candidate per (run, evidence-family); V2 = one per (run, channel);
  V3 = diminishing returns per source-run (max-1-per-run-of-same-physical-cause).
- Head-to-head over all 16 milling tools (+ C-MAPSS spot-check): TP/FP/FN,
  positive rate, specificity, CRITICAL count, median lead — measured with the
  same post-hoc VB rule fixed in M4's baseline.
- Honest fate-check: whether case 14's r8 advisory breach survives dedup
  (expected: it does NOT — it was an artefact; if nothing honest replaces it,
  that is reported, not hidden).
- Pre-registered success criteria: specificity > 0 on evaluable non-true-wear
  tools; TP ≥ 10/13 retained; no NEW FN on {13, 14}; candidate volume ≤ v4;
  all 116 existing tests green and unmodified; NEW adversarial tests that
  genuinely exercise the claimed paths (applying the H6 lesson; defective M3/M4
  tests stay untouched — replaced-in-place is not allowed).
- Boundary: `src/penoch/` frozen; SEUS untouched; datasets untouched; no new
  dataset; no production reads.

**Stop conditions**: any variant requiring core-type changes → STOP and write
`artifacts/core-change-proposal.md` (v2, evidence-backed); ambiguous tradeoff →
conclude and stop.

---

## D. Bottom line

The POC has already proven the generic-core claim (determinism, provenance,
gating, cross-domain absorption without edits) and the handoff claim
(context + gate + refusal). What it has NOT proven is that the *content* of its
structural state discriminates — the evidence-dependence/double-counting
finding (A5-1) and the specificity collapse (A5-2) are the only two things
standing between the current POC and a clean "yes" on the architectural
question. Milestone 6 is the experiment that closes them. **Everything else
(another domain, the eligible SEUS path) adds less information per unit of
risk, and STOP is premature while a measured crack remains untested.**

