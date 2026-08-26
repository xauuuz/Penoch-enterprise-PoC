# Cross-Domain Evaluation — PENOCH v0.1.0 across C-MAPSS FD001 & NASA Milling

Independent datasets, independent ontologies, identical frozen core
(SHA-256 verified unchanged across both milestones).

## What stayed IDENTICAL (core, byte-for-byte)
computeState pipeline order · ConfirmedObservation-only boundary ·
ModelParameter provenance enforcement · confidence multipliers · rounding
policy · evidence gate (5) · phase resolution (priority/tieBreaker/default) ·
direction classification + compatibility gating · edge-triggered material
changes · decision candidates + status lifecycle · snapshot fields/hashes ·
injectable clock/IDs · deep freezing.

## What changed ONLY in adapters
File format handling (space-delimited text vs MATLAB binary), temporal unit
(cycle vs run), feature families (baseline-z cohort ratios vs per-run
RMS/mean ratios + relational gaps), leakage gates (cycle vs run), candidate
statement/metadata vocabularies.

## What changed ONLY in DomainModels
Signal sets (degradation vs wear+stability), metric composition (identity vs
weighted two-input), phase names/cuts, thresholds, change/decision rules.
Zero structural overlap was copied — names emerged independently from data.

## Abstractions useful in BOTH
Sparse provenance-backed events · human confirmation boundary · accumulating
index signal(s) · inverse/positive metric orientation · priority phases ·
worst-case direction with slight/significant tiers · material changes as
edge-triggered events · decisions as questions with evidence bundles ·
snapshot hash/version compatibility.

## Natural vs forced
Natural in both: signals/metrics/phases/direction/material-changes/decisions
as *categories*. Forced in milling: expressing heterogeneous channel behavior
through ONE aggregate index (led to false negatives); C-MAPSS's uniform
co-motion made its index natural. Assumption that looked accidental:
"coherence across sensors" — domain-specific, belongs in adapters (confirmed:
it lived there).

## Did both need the same machinery?
Sparse events: YES (both) — high-rate data must compress.
Persistence/cooldown: YES (both) — noise exists everywhere.
Direction: YES (both) — movement precedes classification.
Phase: STRONG in turbofan, WEAK in milling (short lives + gate) — still useful
as conservative vocabulary.
Material change: YES (both) — same trigger mechanics, different tuning.
Decision candidates: YES (both) — same bundle shape carried different content.

## Bottom line
The generic layer proved genuinely domain-neutral as an ACCOUNTING &
GOVERNANCE skeleton for structural evidence. Discriminating intelligence is
adapter-owned by design. Milestone 3's negative detections are the price of
that separation — and the concrete target for adapter improvement without ever
touching the core.
