# PENOCH value after v4 — honest assessment

## Question
Compare:
- **A) raw v4 evidence output alone** (events + trace + candidate
  statements)
- **B) v4 evidence passed through PENOCH** (confirmed observations →
  canonical signals → snapshot → direction → change → decision)

## What PENOCH provably adds (measured, not aspirational)

| capability | A (raw) | B (PENOCH) |
|---|---|---|
| persistent canonical state (wear index, stability) | no | yes — snapshot ID + restated values |
| evidence sufficiency (which obs made a signal change) | no | yes — contributingObservationIds |
| temporal comparability (Δprev, strict monotonic accumulation) | partial | yes — deltaFromPrevious + hash-chained snapshots |
| Direction of Travel | no | yes — slight/deteriorating vs stable/improving |
| phase (insufficient_data / pristine / serviceable / worn_out) | no | yes |
| edge-triggered change events | no | yes — threshold breach events, not level watches |
| severity (INFO/WARNING/CRITICAL) | no | yes |
| deduplicated decision candidates | no | yes — changed-based, dedup, supportingEvidence refs |
| provenance/audit (sourceType/sourceId/location refs carried through) | partial | yes — confirmed observations carry refs to raw evidence |

## Verdict
**MODERATE-to-HIGH.** On the v4 evidence alone (a raw event list), the
extractor already carries interpretable per-run evidence. But PENOCH's
added value is real and demonstrable in the chain: it turns a bag of
*events* into a stateful, accountably-changing *structure* (signal +
direction + phase + change + decision) that an operator can audit with
proof of which observations caused which state movement. This is exactly
the value that would be lost if the adapter output were consumed directly.

## Caveat
PENOCH does not make detection decisions; it structures them. The
evidence-layer intelligence (what is a threshold, what "persistent" means,
which channels matter) still lives in the adapter. That boundary is the
architecture's strength, not its weakness.

### Recovery/reversion observation (Phase 14)
v4 produced concrete evidence of **transient deterioration that resolves**:
case 7 (VB 0.46, non-true-wear) was flagged SLIGHTLY_DETERIORATING at r5 and
later returned to stable as its HF burst density fell; case 2's wear index
rose to 25.2 (WARNING advisory) at r12 then fell back as well. These are
real examples of PENOCH's known limitation: an accumulated wear index that
can only be corrected by counter-events, not by reversion. Reinforces the
existing `artifacts/core-change-proposal.md` — not a fix, just evidence.