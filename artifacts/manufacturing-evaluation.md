# Manufacturing Evaluation — PENOCH × C-MAPSS FD001 (Milestone 2)

Post-hoc, written only after all states were computed. Numbers come from
`artifacts/multi-engine-results.md` (10 engines) and probe transcripts.

## 1. Did the unchanged PENOCH core support manufacturing?
**Yes.** Parsing, feature extraction, candidates, confirmation simulation, and
the domain model all live outside `src/penoch/`. Zero core edits were needed or
made (hash manifest verified).

## 2–3. What mapped naturally / what felt forced
Natural: confirmed-observation stream, signal index, inverse health metric,
phase conditions, compatibility-gated direction, edge-triggered changes,
decision candidates with evidence chains.
Forced: expressing *continuous sensor drift* as discrete fixed-delta events.
The ontology speaks in steps (+8/+18), so the index is a staircase, not a
curve. This is adapter quantization, not a core defect — but it is a real
information-loss worth naming.

## 4. Evidence → observation boundary
Sound. Every candidate answers WHY it exists (unit, cycle window, k-of-12,
median z, worst sensor, z-table, rule version — enforced by test #m6).

## 5. Was human confirmation meaningful?
Here it was **artificial by design** (auto-confirm for demonstration), but it
exercised the real Layer C factory and boundary tests (#m7). Meaningfulness
returns when a human actually reviews; nothing in the architecture blocks it.

## 6. Did Direction of Travel help?
**YES — the single most useful layer.** On every one of 10 engines, adverse
direction appeared BEFORE any classified phase and BEFORE failure
(leads 22–147 cycles ≈ 17–41% of life), including on short-life engines that
never accumulated enough evidence to classify. It worked even while the phase
layer honestly reported INSUFFICIENT_DATA.

## 7. Did phases add value beyond thresholds?
PARTIAL. Phases are threshold rules over the derived health metric — but they
inherit multi-sensor coherence through the index, are versioned/provenanced,
and enable transitions. The 5-observation evidence gate also makes phase
classification conservative: median/short-life engines stayed
`insufficient_data` for most or all of life (honest, but limits phase value).

## 8. Did material-change detection add structure?
Yes where ramps were gradual (u69: watch@235 → degraded@275 with WARNING +
CRITICAL breach at c275, fired once, edge-triggered). Honest gap: **fast-ramp
engines (u75, u83, u92-partially) exit the evidence gate already beyond the
degraded cut, so their first classified phase IS degraded and the core
correctly emits NO transition** (INSUFFICIENT_DATA → classified is not a
transition by design). They are still caught by the breach→decision rule.
So: transition coverage is ramp-speed-dependent — documented, not hidden.

## 9. Decision candidates understandable?
Yes: question text names engine/phase/change; bundle links change IDs,
supporting observation IDs, evidence refs, snapshot ID (test #m14).

## 10–11. Data-derived vs experimental parameters
Data-derived: the 12-sensor cohort selection itself (profile: drift ≥3.5σ in
≥97/100 engines, |corrLife| ≥0.64); baseline window 20 cycles; dead-sensor
exclusion list.
Experimental heuristics (explicitly marked in basis strings): z-thresholds
(0.75/2.0), k=7-of-12, window 15, stride 10, cooldown 15, impact deltas
(+8/+18), scale 0–100, phase cuts (health 90/55), direction thresholds (3/10),
breach bound (55). None are calibrated industrial constants.

## 12. Core modified?
**NO.** SHA-256 manifest comparison passed byte-for-byte after all work.

## 13. Generalization across engines?
PASS (within FD001): identical configuration produced sensible differences in
timing/severity across 10 engines spanning lifetimes 128–362; ordering
candidate → adverse direction → (classification) → breach/transition scaled
with ramp speed. Not yet tested across FD002/3/4 (different conditions/faults)
— that is the true generalization test.

## 14. False deterioration from operating conditions?
Not applicable within FD001 (settings verified constant: std ≤ 2.2e−3). This
is precisely why FD001 was chosen first; six-condition subsets remain untested.

## 15. THE HARD QUESTION — structural intelligence or named thresholds?
Honest answer: **this is a coherence-gated, longitudinally-aware alerting
system wearing structural vocabulary — and the distance from "threshold
alerts" is real but thin.** What lifts it above raw alarms: (a) evidence
requires SIMULTANEOUS deviation across 7+ physically independent sensors with
persistence and cooldown — chance agreement is remote; (b) states are
provenance-backed and comparable across time via hash/version gates;
(c) direction/change/decision layers add temporal semantics (leading indicator,
edge-triggered events, reviewable questions) instead of level alarms.
What keeps it thin: ONE aggregate signal, linear step accumulation, phase rules
that are thresholds on that signal, and adapter-side tuning knobs that an
unscrupulous engineer could abuse to manufacture any story. To become genuine
structural intelligence the evidence layer needs richer relations — sensor
disagreement (novel fault signatures), regime-aware rates, cross-sensor causal
ordering — not more thresholds. The architecture can carry that without core
changes; the ontology cannot yet claim it.

## Bottom line
The frozen generic core carried real industrial data end-to-end and produced
deterministic, explainable, decision-worthy state — with honest gaps (gate vs
sparse evidence, ramp-dependent transitions, staircase index) documented above.
