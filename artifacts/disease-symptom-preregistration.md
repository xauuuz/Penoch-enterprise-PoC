# Disease/Symptom (DATA_TEST7) — PREREGISTRATION (frozen before implementation)

**Status:** PREREGISTRATION ONLY. As of this document's own creation, **no** `src/adapters/disease-symptom/**`, `domains/disease-symptom/**`, or `tests/disease-symptom/**` file exists anywhere in the repository — verified immediately before writing this document (see PASSDOWN provenance note). No thresholds/deltas/phase cuts are assigned beyond what this document freezes. No Layer-C (`prognosis`) content has been read anywhere in this experiment.
**Built from:** `artifacts/disease-symptom-characterization.md`/ingest/mapping only. No `prognosis` value informed any decision below.
**Central question (framed fresh for this dataset, per explicit instruction not to inherit assumptions from prior domains):** DATA_TEST7 is not a longitudinal system-monitoring dataset — MAP found no persistent unit observed more than once, and no time axis of any kind. **This preregistration therefore tests something narrower and more fundamental than every prior PENOCH experiment: not "does PENOCH detect deterioration before it is confirmed," but "does PENOCH's generic cross-family evidence-agreement machinery produce a classification signal correlated with true diagnosis at all, when every temporal/tendency capability that distinguishes PENOCH from a plain rule-based classifier is structurally unavailable."** This is stated explicitly and up front because it changes what a positive or negative result would mean.

---

## 0. Architecture-applicability finding (frozen, precedes all numeric content)

- Each of the 42 rows is its own independent system, observed **exactly once** (MAP §Unit identity). `previousSnapshot` will be `null` for every single computation in this experiment — there is no second checkpoint, ever, for any system.
- Consequently, the following PENOCH core capabilities are **structurally inert on this dataset by construction**, not by an implementation shortfall: **direction/tendency (rate of change requires ≥2 points), material-change-over-time, phase transition history, structural recovery, persistence-over-multiple-checkpoints, and cooldown.** Whatever the numeric result of this experiment, none of these can be exercised, and the evaluation in §6 must not claim otherwise.
- What **can** be exercised: a single per-system evidence-confirmation step (do ≥N of the 12 preregistered evidence families show ≥1 present symptom, evaluated once) producing exactly one signal value and, if the promotion criterion is met, exactly one `disease_symptom_structural_finding` observation. This is the entire testable surface.
- This finding is recorded here, before implementation, precisely so that a later favorable-looking numeric result cannot be mistaken for evidence that PENOCH's longitudinal-tendency architecture "adapted" to this dataset — it did not get the opportunity to, and this document says so in advance.

---

## 1. Information firewall (FROZEN)

| Field | Adapter allowed | Evaluation only |
|---|---|---|
| 132 symptom columns | ✔ (directly measured, CHARACTERIZE §1) | – |
| `prognosis` | ✗ | ✔ (sole ground-truth field; Layer C) |

**Data-flow obligation:** the implementation ships a static-grep test asserting no adapter/domain/pipeline source file contains the substring `prognosis` in an executable (non-comment) context, and a runtime test asserting the frozen run artifact contains no diagnosis string. Mirrors every prior domain's firewall-assertion pattern, adapted to a single-file/single-column firewall boundary instead of a separate table.

---

## 2. Chronology and checkpoint rule (FROZEN — none exists)

There is no time base. Each system (`disease-symptom-r{01..42}`, 1-indexed by row order in `Testing.csv`, used only as a stable label — **not** as a chronology; row order carries no temporal claim) receives **exactly one** checkpoint, evaluated at a fixed nominal timestamp (all systems share the same nominal `now`, since no real timestamps exist and none should be invented). No baseline window, no persistence-over-days, no cooldown — these all require a second point in time that does not exist for any system in this dataset.

---

## 3. Measurable evidence families (FROZEN — twelve families, CHARACTERIZE §5, domain-expertise assumption, not statistically fit)

`F1_dermatological (18) · F2_gastrointestinal (19) · F3_respiratory (12) · F4_musculoskeletal (14) · F5_neuro_sensory (18) · F6_constitutional (13) · F7_hepatic (10) · F8_urinary (6) · F9_endocrine (4) · F10_cardiovascular (9) · F11_psychiatric (6) · F12_reproductive_exposure (3)`. Fixed, complete partition of all 132 columns (verified: zero unassigned, zero double-assigned). A family is **active** for a system iff **≥1** of its member symptoms is present in that row — presence/absence only; CHARACTERIZE §9 found no magnitude/severity information exists to z-score or threshold, so no deviation-based family definition (unlike every prior telemetry-based domain) is possible or attempted here.

**Explicitly not built:** no statistically-clustered family set (CHARACTERIZE §4: 89% of symptom pairs never co-occur at n=42 — fitting a data-driven clustering here would fit noise, not signal, and is rejected as unsupportable rather than merely inconvenient).

---

## 4. Structural semantics (FROZEN)

| Term | Rule |
|---|---|
| Family "active" | ≥1 member symptom present (no persistence gate — there is only one instant) |
| Structural finding (promotion) | `≥ yMinFamilies(=2)` of the 12 families active at the system's single checkpoint |
| Recovery | Defined for domain-schema completeness (mirrors every prior domain's bidirectional design) but **provably cannot fire on this dataset** — recovery requires a later checkpoint showing improvement relative to an earlier promoted one, and no system in this dataset ever has a second checkpoint. This is stated here, before any run, as a known and accepted null result for this specific mechanism, not a bug to be found later. |
| Cooldown / persistence-over-time | Not applicable (single checkpoint) — parameters are omitted rather than set to a placeholder value, since "days" have no meaning here. |

---

## 5. Frozen numeric envelope (derived fresh for this dataset; none copied from a prior domain's tuned value)

| Parameter | Value | Basis |
|---|---|---|
| `yMinFamilies` | 2 | The same generic minimal-cross-family-agreement convention used in every PENOCH domain to date ("smallest number constituting agreement," never dataset-tuned in any domain) — re-derived fresh here, not copied, and independently checked against *this* dataset's own distribution: CHARACTERIZE §5 found 86% of rows reach ≥2 families (non-vacuous) while 14% structurally cannot (not trivially universal either). |
| Signal baseline | 50 | Neutral midpoint; no basis found for asymmetric headroom (identical reasoning process to Battery/Azure, freshly applied — no dataset-specific reason for asymmetry exists here either, symptom presence/absence carries no directional bias). |
| Promotion delta | −15 | A single round step-size on the 0–100 scale, freshly chosen for this experiment (not the reused value from any prior domain, even though it numerically coincides with Azure's — the derivation is independent: "one round symmetric step, magnitude otherwise unconstrained by any data-driven basis since no persistence/magnitude information exists to calibrate against"). |
| Recovery delta | +15 | Mirrors the promotion delta for schema symmetry; will never be applied (§4). |
| Phase cut: `flagged` | metric ≤ 40 | Set below the only two reachable metric values (50 untouched, or 35 after exactly one promotion event, since no system can ever accumulate more than one event) so that the single possible adverse outcome is correctly classified; 40 is the round midpoint between 35 and 50, chosen without reference to `prognosis`. |
| Phase: `baseline` | default (metric > 40) | Covers the untouched-signal case. |
| Direction thresholds (`slight`/`significant`) | 7 / 15 | Included only because the domain schema requires direction rules; freshly set (not copied from any prior domain's 5/15) as half-of-step / full-step. **These can never actually be evaluated** — direction requires comparing to a `previousSnapshot`, which is always `null` here (§0). Recorded for schema completeness and honesty about their inertness, not because they do anything on this dataset. |

No value above was chosen by, or checked against, `prognosis`.

---

## 6. Evaluation protocol (FROZEN)

Given §0's finding, the standard prior-domain evaluation questions (failure-alignment windows, recovery-maintenance alignment) do not apply — there is no time window to align to. The evaluation questions for this dataset are:

1. **Symptom-count-only baseline (primary anti-cheat check, replaces Age-only):** CHARACTERIZE §7 found row-level symptom count (4–17) could mechanically drive cross-family promotion independent of clinical relatedness. Compare: does a trivial rule ("promote iff total symptom count ≥ K", K chosen post hoc to match PENOCH's own promoted-row count for a fair comparison, exactly as Azure's Age-only comparison matched flag-counts) select the *same* rows as PENOCH's actual family-based promotion? High overlap would indicate the family structure adds nothing beyond raw symptom volume.
2. **Within-class repeatability (the only replicate this dataset offers):** `Fungal infection` is the sole diagnosis with 2 rows. Do the two rows promote the same contributor-family combination? This is the only same-diagnosis comparison available at n=42 and must be reported as exactly what it is: a single, thin data point, not a general repeatability statistic.
3. **Coherence check (descriptive, not a statistical test given n=42/41 classes):** for promoted rows, is the specific contributor-family set at least superficially consistent with the eventually-revealed diagnosis's known clinical system (e.g., a hepatic-family promotion co-occurring with a liver-related diagnosis)? Reported qualitatively per promoted row; not scored as a pass/fail rate given the sample size.
4. **Unflagged-row inspection:** what do the 6 rows that fire only 1 family have in common, if anything, once `prognosis` is revealed?
5. **Firewall check:** static grep + runtime assertion that no Layer-C string reached the frozen run artifact.

**Explicitly out of scope, because the data cannot support it:** false-positive *rate* (there is no negative/healthy class in this dataset — every row has a real diagnosis, so "false positive" has no defined meaning here, unlike Azure's fleet where non-failing machines existed), any temporal-alignment statistic, any per-class precision/recall (41 near-unique classes across 42 rows has no usable power for this).

---

## 7. Outcomes (pre-registered — standard four plus one dataset-specific class, per protocol §3.17's general framework)

- **SUCCESS** — promotions correlate with diagnosis-coherent family sets beyond the symptom-count-only baseline, and the one available repeatability check (Fungal infection) is consistent.
- **PARTIALLY INFORMATIVE** — some coherence exists but is not clearly separable from the symptom-count baseline, or the single repeatability check is inconsistent.
- **INCONCLUSIVE** — outputs cannot be separated from the symptom-count-only baseline, or n=42/41-classes provides insufficient power to say anything beyond chance.
- **FAILED (mandatory triggers only)** — Layer-C leakage; post-reveal tuning; core modification made specifically to pass this experiment.
- **ARCHITECTURE_NOT_APPLICABLE** (new, dataset-specific, declared here rather than invented at CLASSIFY) — reserved for the finding that, regardless of the numeric outcome above, PENOCH's defining longitudinal-tendency/recovery machinery (§0) could not be exercised at all by this dataset's shape, so no result here should be read as evidence about PENOCH's core value proposition one way or the other. This class does not preclude also reporting SUCCESS/PARTIALLY_INFORMATIVE/INCONCLUSIVE for the narrower static-classification sub-question that *was* testable — both may be reported together, honestly, rather than forcing a single label to carry two different questions.

Core-change rule: protocol §3.18 triage order; a poor result does not by itself justify a core change; not decided here.

---

## FROZEN CONTRACT (compact)

- **Allowed:** 132 symptom columns only. **Forbidden until REVEAL:** `prognosis`.
- **Identity:** one row = one independent system = exactly one checkpoint, forever. No chronology.
- **Families:** 12 domain-expertise-assumption thematic groups (§3), fixed partition of all 132 columns.
- **Promotion:** ≥2 families active. **Recovery:** defined, structurally guaranteed inert. **Direction:** defined, structurally guaranteed inert (no `previousSnapshot` ever exists).
- **Signal:** baseline 50, one possible −15 step, phase cut at ≤40.
- **Evaluation:** symptom-count-only baseline (primary), single within-class repeatability check, qualitative coherence check, firewall assertion. No temporal or false-positive-rate statistic (data cannot support either).
- **Outcomes:** standard four + ARCHITECTURE_NOT_APPLICABLE, defined here in advance.

*End of preregistration.*
