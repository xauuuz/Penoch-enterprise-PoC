# Wear evidence quality experiment — final report

Date: generated with tools/study-wear-quality.ts
Study artifact: artifacts/milling-wear-quality-study.md

## Scope

Tools: 4, 7 (FP under dep+K2), 8 (TP but FN under K2), 13, 14 (TP).
Features: adapter-only (medianRatio, worstRatio, kChannels, persistWindows, hfRatio, maxExcursion, kind, confidence, effectiveWear).
VB: post-hoc label only — never used as a gate input.

## First wear emission (drives early adverse)

| tool | role | kind | medianRatio | worstRatio | kCh | effWear |
|---|---|---|---|---|---|---|
| 4 | FP | wear_coherent_drift | 1.437 | 1.570 | 2 | 6.0 |
| 7 | FP | wear_coherent_drift | 1.271 | 1.642 | 2 | 6.0 |
| 8 | TP | spectral_shift_evidence | 1.302 | 1.302 | 2 | 7.2 |
| 13 | TP | spectral_shift_evidence | 1.208 | 1.208 | 1 | 7.2 |
| 14 | TP | spectral_shift_evidence | 1.217 | 1.217 | 1 | 7.2 |

## Continuous feature separation (VB-blind sensor features)

| feature | FP first range | TP first range | clean gap? |
|---|---|---|---|
| medianRatio | [1.271, 1.437] | [1.208, 1.302] | **NO — overlap; FP not weaker** |
| worstRatio | [1.570, 1.642] | [1.208, 1.302] | **NO — FP actually stronger** |
| kChannels | [2, 2] | [1, 2] | **NO — TP starts with fewer channels** |

All-events aggregates also overlap on medianRatio, worstRatio, and kChannels.

**Conclusion on magnitude features:** FP events do **not** occupy a measurably weaker continuous feature region than TP events. On worstRatio, FP firsts are stronger. No ratio / channel-count / excursion threshold can separate them without also cutting true onsets.

## Kind / effectiveWear note

On **first** emission only, effectiveWear shows a numeric gap (FP all 6.0 = coherent MEDIUM; TP all 7.2 = spectral MEDIUM). That is not an independent sensor feature — it is the domain impact of the **kind** that fired first.

- All-events effectiveWear **overlaps** (FP reaches 7.2 via spectral on tool 7; TP coherent events are 6.0).
- The gap was identified by comparing VB-labeled FP vs TP groups.
- Choosing midpoint 6.6 would therefore be a **VB-informed kind filter** ("drop wear_coherent_drift MEDIUM"), which violates "Do not use VB to choose the threshold."
- Kinds exclusive to TP in this sample: `transient_burst_evidence` only (not present on first emission of 13/14). Kinds exclusive to FP: none.

## Behavioral decision

**No quality gate implemented.**

Rationale:
1. No clean VB-blind separation on pre-existing continuous features.
2. The only first-emission gap is kind-mediated effectiveWear, discovered via VB labels, and it collapses on all-events.
3. Implementing it would be VB-tuned kind suppression, not a defensible quality gate.
4. Spec instruction: if no defensible VB-blind separation exists, make no behavioral change.

## Evaluation

Not re-run with a new variant (no variant created). Prior dep+persist K=2 numbers remain current:

| metric | v4 | dep-v1 | dep+K2 |
|---|---|---|---|
| TP | 13 | 13 | 12 |
| FP | 2 | 2 | 2 |
| FN | 0 | 0 | 1 |
| TN | 1 | 1 | 1 |
| positive rate | 93.8% | 93.8% | 87.5% |
| mat coverage | 13 | 11 | 11 |
| dec coverage | 13 | 11 | 11 |
| engine CRITICAL | 5 | 2 | 2 |
| median lead | 4 | 4 | 3 |

Focus tools under dep+K2 (unchanged by this experiment):

| tool | first adverse (K2) | note |
|---|---|---|
| 4 | 7 | FP — delayed one run, not eliminated |
| 7 | 6 | FP — delayed one run, not eliminated |
| 8 | never | FN — single wear-run life |
| 13 | 8 | TP retained |
| 14 | 8 | TP retained |

## What this means

False positives 4 and 7 fire `wear_coherent_drift` with feature magnitudes **indistinguishable from (and sometimes stronger than)** early true-wear coherent events. Their first-kind difference vs 13/14 (coherent vs spectral) is a sample pattern, not a VB-blind magnitude rule. Specificity cannot be recovered by a simple pre-existing feature cut without VB-informed tuning or accepting kind-level policy that the data do not uniquely justify.

## Integrity

- PENOCH core: unchanged
- v4 baseline / dependence-v1 / K=2 pipelines: unchanged
- thresholds, deltas, domain: unchanged
- No new adapter variant shipped
- Diagnostic only: tools/study-wear-quality.ts, artifacts/milling-wear-quality-study.md
