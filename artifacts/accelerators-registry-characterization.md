# DATA_TEST8 (World Scientific and Medical Particle Accelerators) — CHARACTERIZE

Per `EXPERIMENT_PROTOCOL.md` §5.4: physical meaning from schema + allowed docs; confounders and evidence *questions* only — no deltas, weights, or phase cuts (those belong to PREREGISTER, and only if this stage clears runnability). **STOP: CHARACTERIZED**, and — per the user's explicit instruction to determine applicability before preregistering — the runnability determination itself.

## What kind of dataset this actually is

`README.md` describes this as a **release-state catalog compiled by iterative country-by-country desk research** ("Country-specific search contracts for 197 profiles. A reviewed country is not a complete country."), not an instrument log. Every record is the research team's *current best claim* about one machine or facility, sourced from one citation, as of one date. The dataset's own boundaries section is explicit that a count is "a release-state observation, never a claim of worldwide completeness," and that address/coordinate fields are deliberately conservative fallbacks rather than measured facts. This is consistent with, and reinforces, the MAP-stage finding: the dataset is a **snapshot registry**, not a **monitored system**. There is no sensor, no repeated inspection, no maintenance log, and no operational log anywhere in the package (confirmed exhaustively against all 31 `accelerators.sqlite` tables and all top-level CSVs in INGEST).

## Two independent findings, either one sufficient to block runnability

### Finding 1 — No chronology exists to track tendency/direction/recovery over (§3.1, §3.20; established in MAP)

PENOCH's distinguishing architecture (signal movement, direction, persistence, recovery, phase transition) requires **multiple observations of one persistent system across time.** MAP established that no field, at any of four candidate identity grains (machine, facility, country×category, source-claim entity), provides this. The richest-looking candidates (`machine_validation_audit.pass_number`, `category_reconciliation.saturation_rounds`) are, on inspection, indices into a fixed *research procedure* (three named search strategies; ad hoc re-review), not timestamped observations of the *accelerator's own state*. Treating either as chronology would fabricate a causal ordering the data does not support — the exact failure mode §3.1 names and forbids.

This alone is sufficient, under standing protocol, to reject runnability (§5.3: "Unsupported → UNRESOLVED/FORBIDDEN... no PENOCH run"; §3.20: "UNMAPPED / provisional datasets cannot run PENOCH").

### Finding 2 — Even ignoring chronology, no non-circular evidence→hidden-state relationship exists (new to this dataset; distinguishes it from DATA_TEST7)

DATA_TEST7 (Disease/Symptom) had an identical chronology gap, but was still legitimately implemented and run, because it had something DATA_TEST8 lacks: a **real, domain-established, non-circular relationship between a rich set of directly observed evidence fields (132 binary symptoms) and a genuinely independent hidden label (`prognosis`, a clinical diagnosis)** that a reasonable domain-expertise partition could target *without ever looking at the label*, and that could not have been reverse-engineered from it. That is what made a degenerate, single-checkpoint PENOCH adaptation honest rather than invented.

DATA_TEST8 does not have this. The candidate hidden state a viewer would naturally reach for is `status` (operational / decommissioned / historical / unknown / …) — it is the only field the rest of the schema is organized around, and it is exactly the fact this release exists to report, not a separate downstream consequence of it. Testing whether the remaining fields could serve as legitimate, independent evidence for `status` (mirroring how DATA_TEST7's symptoms served as evidence for `prognosis`) gives two disqualifying results, both already surfaced in INGEST with exact counts:

1. **Direct aliasing.** `decommissioned` is non-empty for exactly 6 of 660 machines, and **all 6** already carry `status ∈ {decommissioned, historical}`. This field does not provide independent information about lifecycle state — it is populated *because* the status is already known to be lifecycle-negative, not the other way around. Using it as "evidence" would be circular by construction, not merely correlated.
2. **Provenance-confidence circularity.** `confidence == 0.45` occurs for exactly 183 machines, and **all 183** have `status == 'unknown'` (accounting for 183 of the 204 `unknown` rows, i.e. ~90% recall at 100% precision within that bucket). This is not a physical signal about the accelerator; `confidence` and `evidence_state` (`legacy_catalog` for the same rows, per cross-reference in INGEST) record **how well the research team was able to verify the record**, and `status = unknown` is the compiler's admission that verification failed. Using `confidence`/`evidence_state` to "predict" `status` would be scoring the dataset's own labeling process against itself, not testing a structural hypothesis about the world.

The remaining fields — `accelerator_type`, `technology`, `particle_species`, energy/current/pulse/repetition-rate values, `circumference_m`, `length_m`, `primary_application`, `scientific_domains`, the `role_*` booleans, geography — are static **technical specification** of what a machine *is*, not **evidence** of a change in what it *is doing*. Unlike DATA_TEST7's symptom→body-system→diagnosis chain (a well-established clinical reasoning pattern), there is no comparable, citable domain convention that "an accelerator's declared particle species, energy range, or geometry are evidentiary indicators of its operational-vs-decommissioned status." Inventing such a mapping for the purpose of this experiment — the way the 12 symptom families were built from clinical/anatomical semantics — would not be characterizing this dataset; it would be authoring a new, untested medical/engineering claim about particle accelerators with no basis in the source material, which §3.7 forbids ("Do **not** jump measurement → degradation without an intermediate, preregistered interpretation" — there is no such interpretation available to preregister here, only one that would have to be fabricated).

**Net effect:** the only fields correlated with the candidate target are either a direct alias of it or a mirror of the compiler's own confidence in it. There is no remaining evidence surface left over to preregister as an honest, independent adapter input. This is a stronger disqualifier than DATA_TEST7's symptom-count confound (which was a real, if crude, signal computed from the evidence itself) — here the "signal" would not even be about the accelerator.

## Confounders identified (for the record, per §3.8, even though no experiment proceeds)

- **Research-effort confound**: `evidence_state`/`confidence`/`record_origin` (`curated_v2` vs `legacy_migration`) track how recently and thoroughly a country/category was worked, not accelerator condition.
- **Country-coverage confound**: 197 country profiles exist but review depth is explicitly uneven (README: "A reviewed country is not a complete country"); any cross-country comparison would conflate discovery effort with real-world counts.
- **Age-proxy risk (§3.1)**: `commissioned` year, where present, is a pure life-counter and is FORBIDDEN as structural evidence by standing protocol regardless of the findings above.

## Anti-cheat / baseline questions (documented, not run)

Per §3.16, if this dataset were runnable, the mandatory checks would include an "evidence-state-only" baseline (does `confidence`/`evidence_state` alone already explain most of any promotion signal?) and a "specification-only" baseline (does raw technical-field count explain it?). Finding 2 above already shows the first of these would degenerate to near-total overlap by construction, which is itself part of why no experiment is being run rather than being deferred to a post-hoc evaluation step.

## Runnability determination

**DATA_TEST8 does not satisfy PENOCH's requirements for meaningful structural-state inference, on two independent grounds:**

1. No persistent unit in the dataset is observed more than once (chronology absent at every candidate grain — §3.1, §3.20).
2. No candidate evidence surface exists that bears a non-circular, independently-motivated relationship to any candidate hidden state — the richest available fields are either direct aliases of the only plausible target (`status`) or restatements of the compiler's own confidence in that target.

Per the user's explicit instruction ("First determine whether the dataset actually satisfies PENOCH's requirements... If it does not, let PENOCH reject it rather than forcing an adaptation") and per standing protocol (§5.3, §3.1, §3.20, §3.7), **this experiment does not proceed to PREREGISTER.** See [accelerators-registry-verdict.md](./accelerators-registry-verdict.md) for the formal verdict, attribution, and `CORE MODIFICATION JUSTIFIED` determination.

**STOP — CHARACTERIZED.** No preregistration is frozen for DATA_TEST8. No adapter/domain/test code is written.
