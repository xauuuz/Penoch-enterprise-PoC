# Milestone 5 / Pass 2 — Evaluation

Answers below are drawn from executed tests and the demo transcript
(`examples/milestone5-demo/demo-output.txt`), not from intent or design
narrative. Case: Milling Case 14, evidence cutoff run 8, real
`DATA_TEST2/mill.mat`, unmodified v4 pipeline (Milestone 4).

**1. Did PENOCH produce a real structured decision candidate?**
Yes. `decision_5` (`dtr_wear_escalation`), raised against real snapshot
`snapshot_5`, from the unmodified `runMillingLongitudinalV4` pipeline over the
real dataset — not a hand-authored fixture. Verified by
`tests/handoff/milestone5.test.ts` ("reproduces the audited Case 14 @ run 8
state exactly").

**2. Was a deterministic snapshot produced?**
Yes. `buildDecisionContext` is pure (no `Date.now()`, no network, no LLM);
identical inputs produce byte-identical `DecisionContextSnapshot` objects
(`JSON.stringify(a.context) === JSON.stringify(b.context)`, test "deterministic
construction"). The demo itself reproduces byte-identically across two runs
(verified by diff).

**3. Was the evidence cutoff preserved?**
Yes, in two independent ways. First, `evidenceCutoff: {unit:'run', value:8}`
is a first-class field on the snapshot. Second, and more importantly, it is
*behaviorally* enforced: tampering with runs 9–10 (corrupting every dynamic
channel with poisoned values) and separately truncating them away entirely
both leave the run-8 `ComputeStateResult` and the built context byte-identical
to the untampered version (tests "leakage protection" and "truncation
protection"). No evidence reference in the built context names run 9 or 10
(test "carries no evidence reference beyond the cutoff").

**4. Was human approval enforced?**
Yes. `evaluateManufacturingEligibility` calls `assertApprovedContext`, which
checks a real runtime symbol-keyed property set only inside `approve()` — not
just a compile-time brand. A PENDING context, a DISMISSED context, and a bare
`DecisionCandidate` all throw when passed to eligibility (three separate
tests). A hand-forged object shaped like an `ApprovedDecisionContext` but
missing the runtime mark also throws (test "the runtime mark is enforced").

**5. Could the human edit wording/constraints before approval?**
Yes. `reviewWording()` and `addConstraint()`/`declareUnknown()` each return a
new snapshot with the edit applied while leaving the original untouched
(verified: original's `reviewedQuestion` stays `null` and
`humanConstraints.length` stays 0 after each edit call). Both are rejected
once status is `DISMISSED`.

**6. Did approval freeze the payload?**
Yes. `approve()` deep-freezes both the embedded context and the returned
`ApprovedDecisionContext`. Attempting to mutate `approved.context.status`
after approval throws (ESM strict-mode assignment to a frozen property; test
"approved payload is frozen").

**7. Was provenance preserved?**
Yes. `evidenceRefs` on the context carry `id`/`sourceType`/`sourceId`/`location`
for every evidence reference the underlying `DecisionCandidate` cites — real
locations into `DATA_TEST2/mill.mat` (`case=14;run=6;kind=spectral_shift_evidence`,
etc.), not summarized away. The approval record separately preserves
`observationIdsSeen` (sorted, deterministic).

**8. Was correlated-evidence dependence preserved visibly?**
Yes — this is the central finding carried forward from Pass 1, and it is
surfaced, not hidden. `evidenceSummary.dependenceWarning` states plainly: *"4
observation(s) across 3 evidence kind(s) originate from only 2 distinct
source(s); PENOCH has no mechanism to distinguish this from 4 independently
corroborating observations."* `structuralEvidenceIndependentlyValidated` is a
hardcoded architectural constant (`false`), never computed as if a case could
"earn" independence. Both values reproduce exactly the audited figures (4
observations / 2 distinct source runs / 3 distinct kinds).

**9. Did eligibility refuse?**
Yes. `evaluable: false` for the demo case, with no human constraints supplied
(honest, since the dataset supplies none).

**10. What exact variables were missing?**
All five of the minimum required set:
`action_cost, downtime_consequence, production_schedule, spare_availability,
safety_consequence`. Verified derived, not hardcoded: a test supplies one
constraint (`spare_availability`) and confirms the missing list shrinks to
exactly the other four, still refusing overall.

**11. Did the system fabricate any values?**
No. No cost, downtime, schedule, spare, or safety figure appears anywhere in
the handoff, human-gate, or eligibility code or output. `unknowns` and
`humanConstraints` default to empty arrays; nothing defaults to an invented
number the way SEUS's own `NEUTRAL_ABSENT = 40` does for market inputs.

**12. Was any SEUS score produced?**
**No.** `EligibilityResult` carries no `score`, `overallScore`, `verdict`,
`dimensions`, `scores`, `confidence`, `analysisConfidence`, or
`evidenceConfidence` field — asserted directly by test ("the eligibility
result carries no score, verdict, dimension, or confidence shape").

**13. Was PENOCH core modified?**
**No.** 38/38 SHA-256 hashes in `artifacts/penoch-v0.1.0-core-hashes.txt`
re-verified byte-identical before and after this pass; 38 files on disk
throughout (no additions, no deletions).

**14. Was SEUS core modified?**
**No.** No file under `D:\ORSYN\ORSYN\lib\seus\` was written to. This pass did
not even import SEUS — the manufacturing eligibility boundary
(`src/adapters/seus-manufacturing/eligibility.ts`) contains no reference to
`D:\ORSYN` at all; it only consumes the POC's own `ApprovedDecisionContext`
type.

**15. Was `D:\ORSYN` modified?**
**No.** Confirmed by filesystem timestamp scan (`find /d/ORSYN -newermt ... `)
showing zero modified files (excluding `node_modules`/`.next`/`.git`) since
this pass began. The only interaction with `D:\ORSYN` was re-running the
Pass-1 golden-fixture capture script, which reads `lib/seus/report.ts` and
`lib/seus/engine.ts` and writes nothing there.

**16. Is `DecisionContextSnapshot` useful?**
Within this pass's narrow scope: yes, demonstrably. It let a downstream
consumer (`eligibility.ts`) make a real, derived, non-trivial refusal decision
(reducible missing-list, not a hardcoded `false`) using only the minimal
compressed state the Pass-1 audit recommended — no full signal array, no
metric array, no impact ledger, no per-observation statement text was needed
for the refusal to be correct and specific. Whether it remains the right
shape once a real manufacturing SEUS adapter is built (rather than only a
refusal boundary) is unproven — see "what remains unproven" below.

**17. Does the architecture "PENOCH detects → human approves framing → SEUS
evaluates only if eligible" still hold?**
Yes, as implemented and tested, with one honest qualification: "human
approves" is currently **simulated** end-to-end — every approval in this pass
carries the actor label `SIMULATED HUMAN APPROVAL FOR POC`, not a real
reviewer. The type-level/runtime gate that would stop an unapproved context
from reaching evaluation is real and tested; the human judgment behind an
approval is not yet real. The architecture holds; the human step inside it
remains a placeholder, exactly as it was before this pass.

**18. What remains unproven?**
- That a real human, given this context, would approve, edit, or dismiss it
  the way the simulation does — no real review has ever occurred.
- That the five required manufacturing decision variables are the *complete*
  and *correct* minimum set for every manufacturing action decision, rather
  than the minimum defensible for this one case.
- That `DecisionContextSnapshot`'s shape generalizes to a decision candidate
  that *is* eligible (this pass only exercised the refusal path, by design —
  no case in this dataset can currently satisfy the eligibility requirements,
  since no case ever carries human-supplied cost/schedule/spare data).
- That a manufacturing SEUS adapter, once built, would actually need only the
  fields this snapshot carries and no more — untested until that adapter
  exists, which is explicitly out of scope here.
- Whether the evidence-dependence problem (H1 in
  `artifacts/production-orsyn-findings.md`) affects production PENOCH the same
  way it affects the POC — unverified by design.
