# DATA_TEST8 (World Scientific and Medical Particle Accelerators) — FINAL VERDICT

**Stages completed:** INGEST → PROFILE → MAP → CHARACTERIZE.
**Stages not entered:** PREREGISTER, IMPLEMENT, TEST, FREEZE RUN, REVEAL GT, EVALUATE, CLASSIFY.

This is a deliberate, protocol-grounded stop, not an incomplete run. The user's instruction was explicit and conditional: *"First determine whether the dataset actually satisfies PENOCH's requirements for meaningful structural-state inference. If it does not, let PENOCH reject it rather than forcing an adaptation."* CHARACTERIZE answered that question negatively on two independent grounds (below), so the rest of the pipeline — which the same instruction made conditional on a positive answer — does not run.

## Pre-decision provenance check (the user's "verify no implementation already exists" requirement)

Checked and recorded *before* writing this verdict:

- `git status --short` at repo root: `DATA_TEST8/` appears only as an untracked (`??`) raw-data directory. No modified or staged files reference DATA_TEST8.
- `src/adapters/` contains: `algae, azure-pdm, battery, disease-symptom, manufacturing, metropt3, milling, seus-manufacturing` — no `accelerators`/`test8` directory.
- `domains/` contains: `algae, azure-pdm, battery, disease-symptom, manufacturing, metropt3, test` — no `accelerators`/`test8` directory.
- `tests/` contains: `adaptation, algae, azure-pdm, battery, disease-symptom, handoff, lab, manufacturing, metropt3, penoch` — no `accelerators`/`test8` directory.
- `tools/` and `artifacts/`: no file matching `*test8*` or `*accelerator*` existed before this session's four artifacts (`accelerators-registry-{ingest,mapping,characterization,verdict}.md`) were written.

**Confirmed: no DATA_TEST8 adapter, domain, test, tool, or prior artifact existed at any point before this determination.** The rejection below is a first-contact CHARACTERIZE-stage finding, not a retreat from a failed implementation attempt.

## Does PENOCH legitimately apply to this dataset?

**No.** Two independent, sufficient reasons, both documented with exact figures in [accelerators-registry-mapping.md](./accelerators-registry-mapping.md) and [accelerators-registry-characterization.md](./accelerators-registry-characterization.md):

1. **No chronology at any grain.** Every candidate persistent unit — 660 machines, 404 facilities, 133 country×category reconciliation pairs, 50 source-claim entities — is observed **at most once** (660/660 machines strictly once; 127/133 reconciliation pairs once; 47/50 claim-entities once). PENOCH's core competency is tracking a signal's *movement* across repeated observations of one system; there is nothing here for it to move across. The two fields that superficially look like sequence indices (`machine_validation_audit.pass_number` 1–3, `category_reconciliation.saturation_rounds`) are, respectively, a fixed 3-strategy *search checklist* applied identically and once to every machine, and a sparse, ad hoc re-review counter — neither is a timestamped record of the accelerator's own evolving state. Treating either as chronology would be the "silent invent" that `EXPERIMENT_PROTOCOL.md` §3.1 explicitly forbids in favor of rejecting runnability.
2. **No non-circular evidence surface for any candidate hidden state.** The only field the dataset is organized around (`status`) cannot be honestly targeted from the remaining columns: `decommissioned` is non-empty for 6/660 rows and all 6 already have `status ∈ {decommissioned, historical}` (a direct alias, not evidence), and `confidence == 0.45` co-occurs with `status == 'unknown'` for 183/183 such rows (90% of all `unknown` rows) — meaning the closest thing to a "confidence signal" in this dataset is a mirror of the compiler's own uncertainty about the very label in question, not an independent physical observation. Unlike DATA_TEST7's symptom checklist → clinical diagnosis (a real, citable domain relationship), there is no established or discoverable relationship between an accelerator's technical specification (particle species, energy, geometry, role flags) and its lifecycle status that could be preregistered without being invented for this experiment.

Per §3.18's triage order (dataset → adapter → domain ontology → chronology/checkpoint → generic core), this is unambiguously a **dataset-level** disqualifier, encountered at the earliest possible stage.

## What PENOCH inferred blind

Nothing. No adapter or domain was implemented, so no evidence path was ever built and no candidate structural state was ever computed. This is a stage-gate rejection, not a run with a null or negative result.

## What Layer C showed

Not applicable — no Layer C boundary was ever defined for this dataset (there is no separate ground-truth table distinct from the catalog itself; `status` sits in the same row as every candidate "evidence" field, which is itself part of Finding 2 above), and no reveal occurred.

## Performance against anti-cheat / null baselines

Not applicable — no run occurred, so there is nothing to compare against a baseline. The would-be baseline check (an "evidence-state-only" predictor of `status`) was analyzed in CHARACTERIZE and shown to degenerate toward the disqualifying circularity itself, rather than being deferred to a post-hoc evaluation step.

## False positives / failures

None generated — there was no classifier to produce them.

## Architecture limitations exposed

This experiment exposes a **boundary condition of the PENOCH architecture's applicability, not a defect**: PENOCH requires either (a) genuine repeated observations of a persistent unit (its primary design case — C-MAPSS, Milling, Algae, Battery, MetroPT3, Azure PdM), or, at minimum, (b) a single rich observation per unit that maps to an independently-motivated hidden state via a real domain relationship (the degenerate case legitimately exercised in DATA_TEST7). DATA_TEST8 satisfies neither. This is a useful negative data point: it shows the boundary is not merely "longitudinal vs. one-shot" (DATA_TEST7 already showed one-shot alone is survivable) — it is "one-shot **and** evidence-independent-of-target," which is the harder, second condition DATA_TEST7 happened to satisfy and DATA_TEST8 does not.

## Attribution

- **Dataset:** fully responsible for both disqualifiers. This is an inherent property of a desk-research geographic/administrative registry, not an artifact of how it was ingested or read here.
- **Adapter:** none written — nothing to attribute.
- **Domain configuration:** none written — nothing to attribute.
- **Generic core (`src/penoch/**`):** untouched; not implicated; not exercised.

## Final classification

**REJECTED — NOT PENOCH-RUNNABLE (dataset-level, decided at CHARACTERIZE, before PREREGISTER).**

This is deliberately not labeled `ARCHITECTURE_NOT_APPLICABLE` (the DATA_TEST7 outcome): that class was reached *empirically*, after a legitimate implementation ran and the frozen core's own minimum-evidence gate confirmed the finding. Here, no legitimate implementation could be preregistered honestly in the first place — the correct outcome per protocol (§5.3, §3.1, §3.20) is to stop at CHARACTERIZE and refuse runnability, exactly as the user's own instruction anticipated.

**CORE MODIFICATION JUSTIFIED: NO.** No core behavior was exercised, questioned, or found wanting. The rejection is entirely a dataset-shape and evidence-design finding, attributable to DATA_TEST8 itself under §3.18's triage order.

## Not done, per explicit instruction and protocol

No preregistration was written or frozen. No adapter/domain/test code was written. No Layer-C target was designated or opened. No baseline was run. No core file was touched. No rerun or v2 was attempted.

**Artifacts:** `artifacts/accelerators-registry-{ingest,mapping,characterization,verdict}.md`.

**STOP** — DATA_TEST8 determination complete.
