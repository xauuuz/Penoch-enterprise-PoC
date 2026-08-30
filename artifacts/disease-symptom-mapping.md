# DATA_TEST7 (Disease/Symptom) — MAP

**Builds only on:** `artifacts/disease-symptom-ingest.md` (already-known structural facts). No new inspection of `prognosis` content performed beyond what INGEST already recorded (its existence, column position, and cardinality).

## Canonical dataset identity

A single flat table of 42 independent diagnostic cases, each a 132-dimensional sparse binary symptom vector plus one label. There is no dimension table, no event log, no telemetry stream, and no second table of any kind to join against. This is categorically different from every prior PENOCH dataset's shape (all were one-or-more time-indexed tables keyed by a persistent unit identity).

## Unit/entity identity — no valid persistent boundary exists

Every prior PENOCH domain (C-MAPSS units, Milling tool inserts, Algae reactors, Battery cells, MetroPT3's APU, Azure PdM's 100 machines) has a **persistent unit** that is observed **more than once over time**, and PENOCH's core (`computeState`) is built around exactly that shape: a `systemId` accumulates a sequence of `confirmedObservations` across increasing checkpoints, and a signal's *tendency* (direction, phase, material change, decline/recovery) is defined **relative to that unit's own history**.

DATA_TEST7 has:
- **No identifier column** linking any row to any other row as "the same unit observed again." Each row is presented as a complete, self-contained, one-shot case.
- **No timestamp**, so even if two rows *did* belong to the same underlying entity, there would be no way to order them.
- **No repeated diagnosis** that would let rows be grouped as "the same disease observed in multiple patients over time" in any temporally meaningful sense — and even the one repeated label (`Fungal infection`, 2 rows) cannot be used for grouping without consulting `prognosis`, which is the sealed Layer-C column (§ Firewall below). Using the outcome to construct the very unit-identity boundary the adapter would then treat as ground truth is the deduplication-that-is-actually-leakage pattern the firewall exists to prevent.

**Finding:** the only identity boundary available without inventing structure or touching Layer C is **the row itself**. Each row is its own independent "system," observed **exactly once, at a single instant, forever.** This is a valid boundary (it doesn't require inventing anything), but it is a **degenerate** one relative to PENOCH's design: a system with exactly one observation can never have a "previous snapshot," never exhibit a *direction* relative to its own past, and — critically — **can never structurally recover**, because recovery is defined as a *later* observation of the *same* system showing improvement relative to an earlier adverse one, and no later observation of any system will ever exist in this dataset.

## Chronology and observation grain — none exists

There is no time axis in this dataset at all: no timestamp, no sequence number, no implied row order (row order is not documented as meaningful and must not be assumed to be — treating it as a fake calendar would be exactly the kind of unsupported invention the protocol prohibits). **Checkpoint concept does not apply**: a "checkpoint" in every prior domain represents *elapsed time within one system's history*; here there is one row = one system = one instant, with no "next checkpoint" ever following it. The chronology finding for this dataset is therefore not "deferred to CHARACTERIZE" (as MetroPT3/Azure's genuinely time-indexed-but-undecided-grain data warranted) — it is **structurally absent**, a fact rather than an open design question.

## Table relationships and join keys

None. Single table, no keys, no joins.

## Evidence roles

- **132 binary symptom columns:** the only candidate Layer A/B evidence surface. Directly measured (present/absent), not derived.
- **`prognosis`:** the sole outcome-like field. Provisionally EVALUATION_ONLY (Layer C) — see Firewall below.
- **No static/metadata field exists** (no analogue to Azure's `model`/`age` or MetroPT3's machine constants) — there is nothing here playing a CONTEXT role; every column is either raw evidence or the outcome.

## Static machine/context metadata — N/A

No such field exists in this dataset. Not applicable.

## Telemetry role

There is no telemetry (no continuous-valued sensor channel of any kind). The evidentiary surface is exclusively 132 **binary presence/absence indicators**, each far sparser (78/132 fire in exactly 1 of 42 rows) than any telemetry channel in a prior domain. This is closer in shape to MetroPT3/Azure's *sparse error-code* evidence (§ CHARACTERIZE will confirm this analogy empirically) than to a continuous sensor stream — there is no "deviation from baseline" to compute because there is no baseline: each symptom is present or absent exactly once, with no repeated measurement to baseline against.

## Error-event role — N/A

No error/event log exists separately from the symptom columns themselves; the symptom columns *are* the entire observable record.

## Maintenance/failure outcome role

`prognosis` plays the role every prior domain's Layer-C outcome table played (Azure's `PdM_failures.csv`/`PdM_maint.csv`, MetroPT3's Failure Information section) — the ground truth the adapter must never see before a run is frozen. The difference: it is a **column in the only file that exists**, not a separate table, so the firewall discipline here must specifically forbid reading that one column of that one file, rather than forbidding an entire separate CSV.

## UNRESOLVED semantic roles

None left genuinely open — the two live questions (identity boundary, chronology) both resolve to definite, if degenerate/absent, answers above, not to "TBD at CHARACTERIZE." What *is* deferred to CHARACTERIZE: whether any structurally meaningful **grouping of the 132 symptom columns** (an analogue to "evidence families") can be empirically supported at N=42, or whether the sample is too small/sparse to support anything beyond a domain-expertise-assumption grouping.

## Leakage risks

| Risk | Description |
|---|---|
| Using `prognosis` to define system identity | Grouping rows by shared diagnosis would use the sealed outcome to construct the very unit-identity the adapter treats as ground-truth-free — explicitly rejected above. |
| Row order as chronology | Not documented as meaningful; treating it as time would be an unsupported invention. Not used. |
| Symptom sparsity as an implicit label proxy | Because 78/132 symptoms are unique to a single row, a family built around any *specific* rare symptom is nearly equivalent to identifying that one row/diagnosis directly — CHARACTERIZE must check whether any proposed family accidentally collapses to "is-this-specific-diagnosis" in disguise, which would make PENOCH's "detection" trivial/circular rather than genuine cross-symptom reasoning. |
| N=42, 41 near-unique classes | Any per-class evaluation statistic will have extremely low power; this must be reported as a first-order limitation, not glossed over. |

## Adaptation lifecycle

PROFILED → **MAPPED**. `canRunPENOCH`: **false** (no evidence families, thresholds, or preregistration exist yet). `identityBoundary`: row-level, degenerate (N=1 observation per system, permanently). `chronologyExists`: **false**.

**Verdicts:** MAPPING COMPLETE: **YES**. READY TO CHARACTERIZE: **YES**. **Note carried forward explicitly:** because chronology is structurally absent (not merely coarse or undecided), any eventual PENOCH adaptation of this dataset will be able to exercise, at most, a single-checkpoint promotion event per system, and **will never be able to exercise recovery, persistence-over-multiple-checkpoints, or direction/tendency-over-time** — these are not implementation choices to be made later; they are foreclosed by the data's own shape. This must be preregistered explicitly as a structural limitation, not discovered after implementation.

**Not done:** characterization, evidence-family design, thresholds, adapter/domain file, preregistration, PENOCH run, any inspection of `prognosis` content. `src/penoch/**` untouched.

**STOP** — MAP complete. Does not continue automatically into CHARACTERIZE.
