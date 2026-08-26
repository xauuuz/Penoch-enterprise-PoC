# Core Change Proposal (Milestone 3) — DEFERRED / NOT APPLIED

## PROBLEM
The core's signal model accumulates signed impacts onto a baseline, but there
is no first-class notion of RECOVERY toward a baseline: positive movement
requires the domain to invent additional "recovery" observation types with
positive deltas. In milling, process stability legitimately improves again
(e.g., instability episode ends), forcing adapters to either ignore recovery
(current choice) or model it as evidence — which conflates "bad thing stopped"
with "good thing happened".

## EMPIRICAL EVIDENCE
Case 13 milling trajectory showed instability episodes eroding
`signal_process_stability`; when episodes ended the signal stayed down
(staircase), while Direction of Travel flipped to STABLE — i.e., state and
movement disagreed intuitively. See `artifacts/milling-all-cases.md` flaps.

## WHY ADAPTER/DOMAIN LOGIC IS INSUFFICIENT
Adapters CAN emit positive-delta event types on a different signal, but cannot
express decay/reversion of an existing accumulated value without inventing
counter-events sized exactly to prior events (fragile, non-causal at emit time).

## PROPOSED GENERIC CHANGE (for future approval)
Add optional DomainModel-declared `decay` per signal (per-checkpoint fraction)
or an explicit `baselineReversionImpact` semantic — deterministic, provenanced
via ModelParameter like everything else.

## EXPECTED EFFECT
Synthetic domain: unchanged (no decay declared). C-MAPSS: unchanged. Milling:
stability could genuinely recover; direction semantics unaffected.

## DETERMINISM / PROVENANCE / COMPATIBILITY
Fully deterministic if decay applies at fixed checkpoints; provenance via
existing ModelParameter; backward-compatible (optional field defaults to no
decay). Tests required: decay accumulation, clamp interaction, direction
deltas under decay, cross-milestone regression suites.

## DECISION
Not implemented in Milestone 3 (freeze rule). Recorded for architecture review.
