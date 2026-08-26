# Milling Evaluation — PENOCH × NASA Milling (Milestone 3)

Written after all states were computed. Data: `DATA_TEST2/mill.mat`
(167 runs / 16 tools / 137 VB wear labels). Full table:
`artifacts/milling-all-cases.md`.

## Headline results (rule v3, single post-hoc-informed revision — see §7)
- Detection (adverse Direction before end of life): **5/16 tools**
- Best case: tool 13 (worst true wear, maxVB 1.53mm) — first candidate r6,
  adverse direction r6, classified `serviceable→…` chain from r6, advisory
  material change r11, decision candidate r14 → lead 9 runs before end.
- Missed: 11 tools incl. severe case 14 (VB 1.14mm).
- Late: tool 1 flagged at its final run (lead −1).
- Direction flaps: 18 across fleet (staircase index between sparse events).

## Root cause of false negatives (empirical)
Wear signatures in this dataset are channel-ASYMMETRIC and transient within a
run. Our features average RMS over the entire 9k–15.4k sample run, so a wear-
localized burst is diluted; the k-of-4 coherence assumption imported from
"all sensors move together" does NOT hold here (v2 → 2/16). v3's disjunctive
strong-single-channel criterion recovered 3 more tools, but full-run averaging
still caps sensitivity. This is an ADAPTER feature-extraction limit, not a
core limit.

## Rule revision disclosure
v1→v2 added warm-up suppression (statistical hygiene). v2→v3 added the
strong-single-channel disjunction AFTER observing false negatives on labeled
data — i.e., ONE revision cycle informed by ground truth, then frozen. Final
numbers above include that cycle; we did not iterate further toward 16/16
because that would be optimizing against the evaluation target.

## Process-condition confounding (Phase 5)
Handled structurally: conditions are constant WITHIN each of the 16 cases and
baselines are per-case, so condition differences between cases can never leak
into within-case evidence. Test #x7 asserts silence across healthy early
windows of all 16 condition combos. Residual confounder INSIDE a case would
require mid-life condition changes, which the data does not contain.

## Relational evidence (Phase 8) — worked, partially
`process_instability` (table-vs-spindle vibration disagreement) fired on real
runs and moved `signal_process_stability` independently of the wear index —
genuine non-monotonic second dimension. `efficiency_drift` (current-vs-
vibration divergence) fired late in case 13. Both are relations, not level
alarms; both flow into integrity via the stability input.

## Answers to Phase 17 (the critical question)
PENOCH contributes: deterministic accumulation & gating, temporal chaining,
direction semantics, change/decision structure, comparability via hashes —
real value ON TOP of adapter output. But the *intelligence* — what constitutes
evidence — lives almost entirely in the adapter. With a weak adapter (v2) the
system confidently reported "healthy" while tools died. Verdict: **PARTIAL**;
see cross-domain doc for the split.

## Human confirmation realism
Simulated explicitly (`AUTO-CONFIRMED FOR DEMONSTRATION`). Candidate texts
name runs, channels, ratios — reviewable by a machining engineer in principle;
no marketing prose.
