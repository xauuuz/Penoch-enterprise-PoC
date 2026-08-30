# DATA_TEST9 (predictive_maintenance_v3.csv) — INDEPENDENT ADVERSARIAL AUDIT

**Auditor stance:** read-only, adversarial. Goal was to falsify the reported SUCCESS. Nothing in `src/penoch/**`, the adapter, the domain, the frozen run, or the preregistration was modified, repaired, retuned, or rerun in the frozen sense. All numbers below were recomputed from scratch in independent scripts (not by reading or trusting `tools/_pmv3_eval_post.py`'s printed output), then cross-checked against the classification artifact.

---

## 1. Provenance

**Preregistration hash: PROVEN, independently reproducible.**
Recomputed `sha256(pmv3-preregistration.md || pmv3-preregistration.json)` from the files currently on disk: `830ce0758fe558dfd2208ab05581766dc05d3a3b666de824b326bef88e036ab7` — an exact match to the value embedded in `pmv3-v1-run.json.preRegistrationOrderingCheck.preregistrationHash`. The preregistration content has not been altered since that hash was taken.

**Ordering claim ("preregistration frozen before any implementation file existed"): PLAUSIBLE, NOT CRYPTOGRAPHICALLY PROVABLE.**
Two independent lines of evidence were checked:
- **Filesystem mtimes** (independent OS metadata, not authored content): `pmv3-preregistration.md` 18:33:30, `.json` 18:34:02, then every adapter/domain/test file strictly after (`features.ts` 18:35:30 → `pmv3-v1.test.ts` 18:37:39 → `load.ts` 18:39:34, the last-touched adapter file due to a post-hoc firewall-comment fix). This is *consistent* with the claimed order and is a genuine (if not tamper-proof) timestamp source.
- **Git history: does not exist for this claim.** `D:\ORSYN_POC` is a git repository, but every DATA_TEST9 file (`artifacts/pmv3-*`, `src/adapters/pmv3/**`, `domains/pmv3/**`, `tests/pmv3/**`, `tools/*pmv3*`) is untracked (`git status` shows `??` for all of them) — nothing was ever committed. There is no commit-timestamp trail to cross-check against.
- **Critical finding:** the `recordedAt` timestamp and the "verified via full-repository search at 2026-08-30T16:32:26.754Z" narrative embedded in `preRegistrationOrderingCheck.note` are **hardcoded string literals typed into `tools/freeze-pmv3-v1-run.ts` (lines 31–40)**, not values computed live by any script at the moment the search/hash actually happened. The freeze tool does *not* programmatically perform a repo-emptiness search and stamp the result — it recomputes the hash live (which is why it matches), but the ordering narrative around it is prose asserted by whoever wrote the tool, indistinguishable in the artifact from something typed in after the fact to match the mtimes. This does not mean the claim is false — the mtimes are consistent with it — but "recorded and verified" is an overstatement: it was *asserted*, and happens to be *corroborated* by mtimes, not independently *proven* by a tamper-resistant mechanism.

**Verdict: PREREGISTRATION PROVENANCE: PROVEN (hash/content integrity) with a DEFECTIVE proof mechanism for the ordering claim specifically** — the ordering is credible and uncontradicted by any evidence, but rests on self-report + mtimes rather than a cryptographically or version-control-backed timestamp.

---

## 2. Layer-C firewall / leakage

Audited by direct code reading, not just grep:

- `src/adapters/pmv3/load.ts` selects columns via `ALLOWED_COLUMNS` (9 named columns) and looks up each column's index with `header.indexOf(col)` **only for names in that list**. The five forbidden/outcome columns (`hours_since_maintenance`, `rul_hours`, `failure_within_24h`, `failure_type`, `estimated_repair_cost`) are never named, so their column indices are never computed and never indexed — this is a structural exclusion (the parser literally cannot reach them), not merely an absence-of-literal-string convention. There is no dynamic/wildcard row access (`row[someVar]`, `Object.values(row)`, or unfiltered spreads) anywhere in `load.ts`, `features.ts`, `candidates.ts`, or `pipeline.ts`.
- Full-repository grep (not just the adapter/domain dirs) for all 5 forbidden strings across `src/`, `domains/`, `tests/`, `tools/` (`.ts`/`.py`/`.js`) found matches only in: `tests/pmv3/pmv3-v1.test.ts` (the `FORBIDDEN_STRINGS` allowlist itself, used *to check* their absence elsewhere) and `tools/_pmv3_eval_post.py` (the post-reveal evaluation script, which is explicitly supposed to open them). No adapter, domain, or pipeline file references them.
- The sealed run artifact (`pmv3-v1-run.json`, 5.7MB) and the single-family comparison artifact (`pmv3-v1-singlefamily-baseline.json`) were both grepped directly (not just their generating code) for all 5 forbidden strings: zero matches in either.
- The CSV has no quoted fields containing embedded commas (`grep -c '"' DATA_TEST9/predictive_maintenance_v3.csv` → 0), so the loader's naive `split(',')` cannot silently misalign columns and leak a forbidden value under an allowed column's index.

**Verdict: LAYER-C FIREWALL: PROVEN**, both by absence-of-reference and by structural inability to reach the columns (allowlist-by-index-lookup, not blocklist-by-string-avoidance).

---

## 3. Frozen-run integrity

- Recomputed `runHash` independently (own script, not `tools/_verify_pmv3_runhash.ts`) from `params`, `domainHash`, `coreCombinedHash`, and `machineTimelines` exactly as the freeze tool defines it: **MATCH** against the stored `68834e4e01ae3e901209c21dac1cec49cd4ade30c6244c3e1296b165a7442421`.
- Recomputed `coreCombinedHash` from the run's own embedded per-file `coreHashes`: **MATCH**.
- Recomputed all 38 `src/penoch/**` file hashes from the **current disk state** and compared against both the run's embedded `coreHashes` and the checked-in `artifacts/penoch-core-hashes-post-integrity.txt` manifest: **all three (manifest, frozen-run-embedded, current-disk) are byte-identical**, 38/38 files, zero drift. Re-ran `tests/pmv3/pmv3-v1.test.ts`'s own core-hash regression test independently: pass.
- `tools/freeze-pmv3-v1-run.ts` refuses to overwrite `pmv3-v1-run.json` if it already exists (`existsSync` guard, throws) — a structural (not just procedural) barrier against a second/replacement run being silently substituted. Only one `pmv3-v1-run.json` exists on disk; there is no `-v2`, no backup, no alternate-named run file anywhere in `artifacts/`.
- File-mtime chronology across every pmv3 tool/artifact (freeze → run.json → verify script → single-family tool/artifact → eval script → evaluation.json → classification.md) is strictly increasing and internally consistent with the claimed FREEZE → VERIFY → REVEAL → EVALUATE → CLASSIFY sequence.
- Re-ran the exact frozen adapter/domain code paths as a full test suite (not the frozen run itself, no new run file produced): `tests/pmv3/pmv3-v1.test.ts` → 17/17 pass; full repo suite → 34/34 files, 359/359 tests pass, zero regressions.

**Verdict: FROZEN RUN INTEGRITY: PROVEN.**

---

## 4. Independent recomputation of headline results

All figures below were recomputed from `pmv3-v1-run.json` + the raw CSV in a fresh script, with no dependence on `_pmv3_eval_post.py`.

| Metric | Reported | Independently recomputed | Match |
|---|---|---|---|
| Failure-onset detection (Q1) | 94.7% (36/38) | **36/38 = 94.7%** | ✅ exact |
| Machines with ≥1 aligned onset | 20/20 | **20/20** | ✅ exact |
| Recovery/repair alignment (Q2) | 78.3% (47/60) | **47/60 = 78.3%** | ✅ exact |
| False-positive rate (Q3) | 21.1% (15/71) | **15/71 = 21.1%** | ✅ exact |
| FP concentration | 100% in 5 machines | **machines {1,5,8,16,20}, counts {2,1,7,2,3} sum to 15/15 = 100%** | ✅ exact |
| Density-only chance floor | 17.4% | **17.4% (unweighted mean); 17.3% tick-weighted** | ✅ exact, robust to weighting |
| Age-only baseline (Q4a) | 22.6%P / 33.3%R | **22.6%P / 33.3%R** (k=5,246) | ✅ exact |
| PENOCH open-tick (Q4a) | 67.7%P / 99.7%R | **67.7%P / 99.7%R** | ✅ exact |
| Single-family multiplier (Q4c) | 7.1x (506 vs 71) | **506/71 = 7.13x** | ✅ exact |
| Single-family FP rate (Q4c) | 68.2% | **345/506 = 68.2%** | ✅ exact |
| Coherence hypothesis (Q5) | 87.5% (49/56) | **49/56 = 87.5%** | ✅ exact |
| Hydraulic (Q5) | 40.0% (4/10) | **4/10 = 40.0%** | ✅ exact |
| Bearing / Electrical / Motor_overheat | 100% / 100% / 95.8% | **100% (15/15) / 100% (7/7) / 95.8% (23/24)** | ✅ exact |

**Onset-inflation check (multiplicity):** for each of the 36 aligned onsets, at most one decline was found within window (`max onsets covered by a single decline: 1`; `declines that hit >1 onset simultaneously: 0`). 56 of 71 declines produced at least one hit, which is exactly consistent with 71−56=15 FPs. No double-counting of a single decline artificially inflating the onset-alignment numerator.

**Directionality check:** all 36 aligned Q1 hits have decline-timestamp strictly *before* onset-timestamp — lag distribution: min 0.75h, max 18.85h, mean 9.96h. **Zero hits at lag = 0** (simultaneous detection). This rules out the cheapest form of look-ahead: PENOCH is not merely flagging at the moment of failure and calling it "detection" — every hit has genuine lead time.

**Repair-threshold sanity check (Q2):** the `rul_hours` upward-jump threshold (`> +1.0h`) used to identify "repair" events is not a borderline/sensitive choice — across all 24,022 tick-to-tick deltas in the dataset, there are exactly 60 positive deltas total, and every one is ≥2.98h (no near-threshold ambiguity; the smallest is 2.98h, the largest 95.89h). The repair signal is clean and binary, not an artifact of an arbitrarily-tuned cutoff.

**Verdict on Section 4: all headline numbers reproduce exactly, with no evidence of miscounting, double-counting, or directional (look-ahead) leakage.**

---

## 5. Challenging the 17.4% temporal null

The preregistered "density-only chance floor" (17.4%) asks: *of all ticks fleet-wide, what fraction already fall inside a trailing 24h window from some real decline event, independent of where failures actually occur?* This correctly accounts for decline density and per-machine exposure (it is computed per-machine, using that machine's own tick count and own decline positions), and is robust to weighting choice (17.4% unweighted vs 17.3% tick-weighted).

However, it is a coverage statistic, not a proper null-hypothesis test — it doesn't ask "how likely is 94.7% under random onset placement." I built one as a **POST-HOC DIAGNOSTIC** (not preregistered, and not used to alter the SUCCESS classification):

**Permutation test:** for each machine, holding its actual onset *count* and actual decline *positions* fixed, redraw the onset's tick position uniformly at random from that machine's own tick series, 2,000 trials. Measure what fraction of the randomly-placed onsets would land within 24h after a real decline.

- Mean null hit-rate across 2,000 trials: **20.0%** (consistent with the 17.4% density floor, confirming the floor wasn't a mis-set null).
- Best-case (max) trial across all 2,000: **47.4%** — never approaching 94.7%.
- Empirical p-value for achieving ≥94.7% by chance: **0/2000 → p < 0.0005**.

This independently confirms, via a stronger test than the preregistered one, that the 94.7% result is not attainable by chance placement of the same number of onsets against the same real decline pattern. **The 94.7% result remains clearly above both the preregistered null and this stronger post-hoc null.**

I also checked whether the tick-level Q4a comparison (67.7%P/99.7%R for PENOCH's "open-tick" windows) is itself just a base-rate artifact of window width: the open-tick set covers 21.8% of all fleet ticks (k=5,246/24,042), and the fleet-wide actual-failure-tick base rate is 14.8%. A random k-matched set of the same size achieves precision ≈14.0% (≈ base rate, as expected) and recall ≈20.7% — nowhere near PENOCH's 67.7%/99.7%. **This confirms PENOCH's high recall is not a trivial consequence of flagging a wide time window; the specific placement of that window matters and is doing real work**, corroborating (not merely restating) the Q1 finding.

One caveat worth naming: Q4a's tick-level recall is largely *downstream of* Q1's event-level alignment (open-episode duration averages 24.1h — almost exactly the scoring window — so once a decline correctly precedes an onset by <24h, most of the "failure-flagged" period for that onset falls inside the open episode almost automatically). Q4a is real corroborating evidence but is not fully statistically independent of Q1; both are more accurately read as two views of the same underlying detection-timing fact rather than two separate proofs.

---

## 6. Cross-family claim

- Verified in `evaluateMachineEvents` (`src/adapters/pmv3/features.ts`): promotion requires `sustained.length >= params.yMinFamilies` where `sustained` is built from 5 *independent* channel counters (`consecutiveAdverse` per channel, incremented/reset independently per channel per tick) — there is no shared/derived counter that could let one physical event masquerade as two channels.
- Single-family comparison (`yMinFamilies:1`) reruns the identical evidence engine with only that one parameter changed (confirmed: `baselineTicksPerMode:15, zDeviation:2, persistTicks:2` all unchanged) — independently reproduced its declines-count (506, exactly matching) and confirmed the contributor-set-size histogram is genuinely different (single-family: 472 events with exactly 1 contributor, 31 with 2, 3 with 3; cross-family: 65 with 2, 6 with 3, **zero with 1** — cross-family literally cannot promote on a single channel, by construction, not just by typical outcome).
- Recomputed the 7.1x multiplier (506/71 = 7.13x) and the 68.2% single-family FP rate (345/506) using the *identical* Q3 window/direction definition applied to both event sets — a fair, apples-to-apples comparison, not two different scoring rules.
- Checked whether single-family declines are simply a superset of cross-family declines (i.e., cross-family = single-family + an extra gate) at matching timestamps: only 24 of the 71 cross-family declines have an exact-timestamp counterpart in the single-family set; 47 do not. This is expected (relaxing `yMinFamilies` changes *when* episodes open/close, not just *whether*), and doesn't undermine the comparison's validity, but the two event streams are not simply nested — they are genuinely different runs of the same rule with a different threshold, which is what a fair ablation requires.

**Verdict: the cross-family requirement is genuinely load-bearing** — it isn't decoration, and the comparison is fairly constructed.

---

## 7. Anti-cheat audit — fairness of each baseline

- **Age-only (4a):** count-matched to k=5,246 (PENOCH's open-tick set size), same evaluation window, same actual-failure-tick ground truth. This is a fair, flag-count-matched comparison. Confirmed 22.6%P/33.3%R independently — clearly beaten by PENOCH's 67.7%P/99.7%R, and both clearly beat the random-baseline sanity check (≈14%P/≈21%R) computed above, which further validates that k=5,246 alone doesn't explain either result.
- **Regime-only (4b):** explicitly *not* count-matched (1,548 "peak"-mode ticks vs. PENOCH's 5,246) — this is disclosed as such in the classification artifact, which is the correct way to flag it. Because the regime-only flagged set is *smaller* than PENOCH's, a fair reading is: even fewer ticks flagged, but at a *worse* precision/recall than PENOCH's, which if anything is more damaging to a naive "regime is doing all the work" hypothesis, not less — no unfair advantage in either direction.
- **Single-family-only (4c):** same params except `yMinFamilies`, same scoring definition — fair, addressed in §6.

**Verdict: none of the three baselines is structurally incomparable in a way that would inflate PENOCH's apparent advantage.** Q4a and Q4c are properly matched; Q4b is honestly labeled as unmatched.

---

## 8. Failure-type hypothesis

- The hypothesis (`bearing:{vibration_rms,rpm}`, `motor_overheat`/`electrical:{temperature_motor,current_phase_avg}`, `hydraulic:{pressure_level}`) is recorded in `artifacts/pmv3-preregistration.json.evaluationProtocol.q5_preCommittedCoherence`, which per the ordering analysis in §1 predates the first read of `failure_type` (which occurs only in `tools/_pmv3_eval_post.py`, run after freeze/verify). No file written before the preregistration references `failure_type` (full-repo grep, §2).
- Recomputed per-class hit rates independently: **bearing 15/15 (100%), electrical 7/7 (100%), motor_overheat 23/24 (95.8%), hydraulic 4/10 (40.0%)** — all exact matches.
- Checked class balance in the *full* onset population (not just the subset matched to a decline): the dataset's 38 real onsets break down as `bearing 12, motor_overheat 12, hydraulic 8, electrical 6`. Hydraulic is genuinely the smallest class both in raw onsets (8) and in matched declines (10) — the weak 40% result sits on the thinnest evidence base in the experiment, not a large or dominant class. **87.5% overall is not "dominated by easy/common classes" in a hidden way** — it's a simple, disclosed average across four classes where three cluster at 95.8–100% and the smallest one drags the average down; the classification artifact already states this plainly rather than hiding it in the topline number.

**Verdict: the hypothesis was genuinely frozen pre-reveal, and the reported per-class breakdown is accurate and not obscuring a hidden imbalance.**

---

## 9. Terminology audit

This is where the audit found its one substantive, previously-unstated issue.

**"False positive" is defensible under the letter of the preregistered Q3 definition (no `failure_within_24h` 0→1 transition within 24h after a decline) but is a narrower and more pessimistic claim than the plain-English label suggests.** Case-by-case inspection of all 15 "FP" declines against `rul_hours` (a *second*, independent Layer-C ground-truth column not used in the Q3 definition) shows:

- **Machine 8 (7 of 15 FPs, 47% of the fleet total):** its two real failure episodes both occur early (Jan 2, Jan 4) with clean repairs. From Jan 8–14 — 100 to 257 hours after its last real onset — `rul_hours` counts down again and **plateaus at 0.5h for the remainder of the observed window** (the dataset ends Jan 14 23:40, with `failure_within_24h` never firing again). PENOCH's 7 declines during this stretch coincide with `rul_hours` sitting at the 0th percentile of the *entire fleet's* RUL distribution (0.5–7.7h, vs. a fleet median of 22.6h and max of 98.3h). This pattern — a second real degradation trajectory that the RUL clock confirms as genuinely severe, but that never crosses the `failure_within_24h` flag before the observation window ends — is consistent with **right-censoring**: the machine may well have failed shortly after the dataset's 2-week window closes, in which case these 7 "false positives" would more accurately be described as *unconfirmable early detections*, not spurious alarms.
- **Machine 5's one FP** similarly coincides with `rul_hours = 0.5` (0th percentile).
- **The remaining 7 FPs (machines 1, 16-first, 20)** sit at RUL values near the fleet **median** (43rd–51st percentile) — unremarkable by this second signal, and closer to what a genuine false alarm would look like.

So of the 15 declared false positives, roughly half (8, on machines 5 and 8) carry independent ground-truth corroboration of real, severe, ongoing degradation that the specific 24h-lookback `failure_within_24h` metric simply could not confirm within the observed window — while the other half (7, on machines 1, 16, 20) look more like the report's plain framing implies. **This is not a leakage or protocol violation** (Q3's definition was preregistered and applied consistently and correctly), and it is not large enough to change the SUCCESS classification. But the report's "21.1% false-positive rate... not evenly distributed" framing, read plainly, invites the reader to conclude these are noise/errors; a more precise statement is that roughly half of the reported false positives are more accurately *unconfirmed-within-window detections coincident with independently-corroborated severe degradation*, and the true noise-driven false-alarm rate is likely closer to ~10% (7/71) than 21.1% (15/71) — if anything, this makes PENOCH's real-world precision look somewhat *better*, not worse, than the headline number states.

"Precision," "recall," and "failure detection" in Q4a are used in their standard tick-level sense and are computed correctly; "repair recovery" (Q2) is well-supported (the `rul_hours` reset signal is unambiguous per §4). The one term needing a caveat is specifically **"false positive"** in Q3/Q4, for the reason above.

---

## 10. Core attribution

- **Core behaved according to specification:** confirmed — `src/penoch/**` is byte-identical across the pre-integrity manifest, the frozen run's embedded hashes, and current disk (§3). No PENOCH engine code was read, questioned, touched, or special-cased for this dataset.
- **Generic aggregation contributed useful behavior:** yes — the core's existing `CONFIDENCE_MULTIPLIERS` (HIGH:1.0/MEDIUM:0.6) mechanism was reused as-is to implement the domain's confidence tiering, with no domain-side workaround (per `artifacts/pmv3-preregistration.json.evidenceDesign.confidenceTiers`). This is a case of the generic core mechanism doing real work.
- **Generic core is validated:** **not established by this experiment**, and the classification artifact does not claim this. All of the dataset-specific decisions that actually drove Q1/Q3/Q4/Q5 (fixed per-mode baseline construction, the 5-channel evidence design, cross-family gating, the phase/direction thresholds) live entirely in `src/adapters/pmv3/**` and `domains/pmv3/**`, not in `src/penoch/**`. This experiment demonstrates the core's generic snapshot/direction/phase/confirmation machinery is *usable* and *exercisable* end-to-end on a genuinely fitting dataset — it does not independently validate the *correctness* of that generic machinery's internal logic (that would require a different kind of test, e.g. unit-level verification of the engine itself, which is out of scope here and was not attempted).

**Verdict: CORE MODIFICATION: NO** — confirmed independently, byte-for-byte.

---

## Final Verdict

# AUDIT PASS WITH QUALIFICATIONS

`SUCCESS CLASSIFICATION SUPPORTED: YES`
`LAYER-C FIREWALL: PROVEN`
`PREREGISTRATION PROVENANCE: PROVEN (content/hash) — ordering claim PLAUSIBLE but not cryptographically provable (no git commits, no independently-timestamped receipt; rests on mtimes + self-reported prose baked into the freeze tool)`
`FROZEN RUN INTEGRITY: PROVEN`
`GENERIC CORE MODIFICATION: NO`

**The qualifications, in order of materiality:**
1. The preregistration-before-implementation *ordering* claim is corroborated by filesystem mtimes but is not independently, tamper-resistantly provable — the "verified at timestamp X" language in the frozen run artifact is a hardcoded string in the tool source, not a live-computed receipt. Future experiments should generate this receipt programmatically (e.g., a standalone timestamped search-and-hash script run and logged, or a git commit) rather than asserting it in prose.
2. The reported 21.1% false-positive rate likely overstates PENOCH's true noise-driven error rate: roughly half of the 15 flagged false positives (7, concentrated on machines 5 and 8) coincide with independently-corroborated severe degradation (`rul_hours` at the 0th percentile of the fleet) that the specific `failure_within_24h`-based Q3 metric could not confirm within the observation window, plausibly due to right-censoring at the dataset's 2-week boundary. This does not change the SUCCESS classification (Q1/Q2/Q4/Q5 all reproduce and hold up independently), but the plain-English "false positive" framing should be read with this caveat.
3. Q4a's tick-level recall (99.7%) is corroborating but not fully independent evidence from Q1 — both largely restate the same underlying decline-precedes-onset timing fact rather than constituting two separate proofs.

**None of these qualifications individually or together overturn the SUCCESS classification** — Q1's 94.7% event alignment survives a materially stronger permutation-based null (p<0.0005) than the preregistered density floor, all three anti-cheat baselines are fairly constructed and genuinely beaten, the cross-family requirement is structurally load-bearing (zero single-channel promotions by construction), the coherence hypothesis was genuinely frozen pre-reveal and its weak subcategory (hydraulic) is honestly the smallest and least powered class, and the core was never touched.

## The strongest claim PENOCH can defensibly make from DATA_TEST9

On this one 20-machine, 2-week predictive-maintenance dataset, PENOCH's cross-family structural-decline signal — built entirely from adapter/domain-layer configuration on top of an unmodified generic core — precedes 94.7% of real failure onsets by a genuine lead time (mean ~10h, all instances >0h, none simultaneous), at a rate far exceeding both a preregistered density-based null (17.4%) and a materially stronger permutation-based null (p<0.0005), and clearly outperforms three independently fair anti-cheat baselines (a forbidden age/maintenance-interval proxy, an operating-regime-only signal, and a single-channel-only variant of itself). Its recovery signal correctly tracks 78.3% of real repair events, and a hypothesis linking failure type to expected sensor channel, frozen before the outcome column was ever read, was substantially confirmed (87.5%, 3 of 4 classes ≥95.8%). The apparent 21.1% false-positive rate is likely an overstatement of PENOCH's true noise-driven error, since roughly half of those flagged episodes coincide with independent (RUL-based) evidence of real, unresolved degradation that a narrow 24-hour outcome window simply couldn't confirm in time.

## What DATA_TEST9 does not establish

- It does not validate the correctness of PENOCH's generic core engine logic in the abstract — only that the core's existing generic mechanisms (confidence tiering, snapshot/direction/phase machinery) are usable end-to-end without modification on a dataset that happens to fit the architecture.
- It does not establish PENOCH's behavior on a larger fleet, a longer observation window, multiple failure/repair cycles per channel beyond what 20 machines over 2 weeks can show, or on machine types/failure modes outside this dataset's four categories (especially `hydraulic`, whose n=10 is too small to trust in isolation).
- It does not prove the preregistration-before-implementation ordering with the same rigor as it proves the hash/firewall/runHash claims — that ordering claim rests on corroborated self-report, not on an independently-timestamped or version-controlled mechanism.
- It does not establish a true, tuning-free false-positive rate with confidence — the 21.1% figure is correct under the preregistered definition but is entangled with an unresolved data-censoring question this experiment cannot settle from the data available.

**STOP** — audit complete. No fixes, no v2, no rerun performed.
