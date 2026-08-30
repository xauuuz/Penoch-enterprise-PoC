# DATA_TEST7 (Disease/Symptom) — FINAL CLASSIFICATION

**runHash:** `990451bd6e1e68c1ce78cbf0f03795bb2795f7e2f0b39a9ee604d3ae700a89e6` (independently re-verified byte-for-byte via `tools/_verify_disease_symptom_runhash.ts` before the outcome column was ever read).
**Firewall:** `prognosis` never referenced by any adapter/domain/pipeline file (static grep, `tests/disease-symptom/disease-symptom-v1.test.ts`) nor by the sealed run artifact (re-verified fresh at EVALUATE time, before opening the column).

## Architecture-applicability finding (empirically confirmed, not merely predicted)

Preregistration §0 predicted, from MAP's identity/chronology finding alone, that direction/tendency, material-change-over-time, recovery, persistence, and cooldown would all be structurally inert. Running the frozen implementation confirmed something stronger, discovered only at TEST/RUN time: **every one of the 42 systems reports PENOCH's generic-core phase as `insufficient_data`**, because the frozen core's own hard-coded minimum-evidence gate (spec §15: fewer than 5 confirmed observations ⇒ phase is always `insufficient_data`, "absence of evidence is never interpreted as a healthy system") can never be satisfied by a system that has at most one confirmed observation, ever. This is not a bug and nothing was changed to work around it — `src/penoch/**` is untouched and this behavior is exactly as documented in the core's own source. The domain's `flagged`/`baseline` phase distinction is consequently never reachable regardless of any preregistered parameter choice. What *does* still respond correctly to evidence, despite the phase gate, is the underlying signal/metric arithmetic itself: baseline 50 stays untouched when a system doesn't promote, and moves to exactly 41 when it does (effectiveImpact = −15 × 0.6 MEDIUM-confidence multiplier, per core spec §9) — so the promotion boolean and the metric value remain usable classification signals even though the phase label does not.

**This decisively answers the user's central question:** PENOCH's distinguishing architecture — longitudinal tendency tracking, recovery, phase transitions over time — **does not adapt** to a dataset with no repeated observations per unit. This is a property of the frozen core interacting with this dataset's shape, not an adapter design choice, and no adapter design could have changed it without inventing a fake chronology.

## Evaluation results (Layer C opened only after freeze + hash verification)

- **Q1 — symptom-count-only baseline (primary anti-cheat check):** PENOCH promoted 36/42 systems. A trivial "top-36 by raw symptom count" baseline (rank-based, no ties) overlaps PENOCH's promoted set at **88.9% (32/36)**. Only 4 of 36 promotions diverge from what pure symptom-volume alone would select. **PENOCH's cross-family logic is dominated by, though not fully reducible to, raw symptom count.**
- **Q2 — within-class repeatability (the only replicate, `Fungal infection`, n=2):** the two rows show a family-set Jaccard similarity of **0.50**, and — more tellingly — **one of the two was not even promoted** while the other was. The single available same-diagnosis check is inconsistent, not confirmatory.
- **Q3 — qualitative coherence:** genuinely striking positive finding, on a different axis than Q1: **every one of the 9 promotions where `F7_hepatic` contributed correspond to a liver/hepatitis-spectrum diagnosis** (Chronic cholestasis, Jaundice, Hepatitis A–E, Alcoholic hepatitis) or a plausible systemic-infection diagnosis (Tuberculosis, the one partial outlier). This family was built purely from symptom *names* (CHARACTERIZE §5), months before `prognosis` was ever read — this correspondence could not have been reverse-engineered from the outcome. It demonstrates that the *specific* symptom→family assignment carries real clinical signal, even though the *aggregate* promotion decision is mostly explained by Q1's count confound.
- **Q4 — unflagged-row inspection:** the 6 non-promoted systems (`Fungal infection` r01, `Dimorphic hemorrhoids`, `Osteoarthritis`, `Arthritis`, `Acne`, `Urinary tract infection`) are uniformly the lowest-symptom-count rows (4–6) and are, without exception, single-body-system diseases — a coherent, if count-confounded, pattern.
- **Q5 — firewall:** PASS, both statically and at the sealed-artifact level, independently re-checked at evaluation time.

## Classification

**Central architecture question: ARCHITECTURE_NOT_APPLICABLE.** PENOCH's longitudinal-tendency/recovery/direction machinery could not be exercised at all — confirmed empirically via the frozen core's own minimum-evidence gate, not merely inferred from MAP. No numeric result below should be read as evidence that this machinery "worked" or "failed," because it never ran.

**Narrower static-classification sub-question: PARTIALLY INFORMATIVE.** Real, non-count-derived structural signal exists (Q3's hepatic-family coherence, built without ever seeing the outcome), but the aggregate promotion decision is dominated by a trivial symptom-count confound (Q1: 88.9% baseline overlap) and the one available within-class repeatability check is inconsistent (Q2). This matches the preregistered definition exactly: "real structural signal exists... but detection alignment weak/inconsistent."

No mandatory FAILED trigger occurred: no outcome-column leakage into the adapter/domain/run (verified twice), no post-reveal tuning (the evaluation script performs read-only analysis of the already-frozen, already-hashed run; the one script bug fixed — the initial Q1 baseline construction using an inclusive threshold that degenerated to flagging all 42 rows due to ties — was a fix to the *evaluation script's own baseline-construction logic*, not to any preregistered PENOCH parameter, adapter behavior, or frozen run, and was made using only the already-revealed symptom counts, not by re-running PENOCH or touching `runHash`), no core modification.

**CORE MODIFICATION JUSTIFIED: NO.** The minimum-evidence gate that made this experiment's phase output uniformly `insufficient_data` is a deliberate, documented, domain-agnostic anti-overconfidence safeguard (spec §15), functioning exactly as designed. The limitation is attributable to the **dataset** (no repeated observations per unit — a structural property discovered at MAP and confirmed empirically at RUN), not to the adapter, the domain configuration, or the generic core. Per protocol §3.18's triage order, there is no principled basis for treating a one-shot classification table's incompatibility with a longitudinal-tendency engine as a core defect.

## Attribution

- **Dataset:** responsible for the ARCHITECTURE_NOT_APPLICABLE finding (no persistent unit, no chronology) and for the Q1 count-confound (the underlying symptom-checker data was not designed with cross-symptom-family independence in mind).
- **Adapter (`src/adapters/disease-symptom/**`):** the 12-family domain-expertise partition is responsible for Q3's genuine hepatic-coherence finding.
- **Domain configuration (`domains/disease-symptom/**`):** not implicated in any finding; its phase/direction machinery was preregistered honestly as inert and confirmed inert.
- **Generic core (`src/penoch/**`):** untouched; its minimum-evidence gate is responsible for the decisive, dataset-independent confirmation of architecture inapplicability — arguably the single most useful output of this entire experiment.

**Not done, per explicit instruction:** no post-reveal tuning, no rerun, no core modification, no v2 design.

**STOP.**
