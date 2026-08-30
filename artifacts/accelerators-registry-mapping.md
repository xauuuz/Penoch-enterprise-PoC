# DATA_TEST8 (World Scientific and Medical Particle Accelerators) — MAP

Per `EXPERIMENT_PROTOCOL.md` §5.3: human-supported identity, chronology, and role assignment. Unsupported roles default to UNRESOLVED/FORBIDDEN, never silently promoted to MEASUREMENT. This stage produces **no** PENOCH run.

## Candidate system identity (§3.2)

Two real, stable identity columns exist: `machine_id` (`machines.csv`) and `facility_id` (`facilities.csv`). Both are legitimate **IDENTITY**-role candidates in isolation.

| Candidate systemId grain | N (distinct) | Rows per system |
|---|---|---|
| `machine_id` | 660 | **exactly 1** (verified in INGEST — zero duplicates) |
| `facility_id` | 404 | 1 (facilities.csv is the same single-snapshot shape; not further audited since machine is the more granular, preferred candidate) |
| `(country_iso3, category)` reconciliation unit | 133 | 127 have 1, 5 have 2, 1 has 3 |
| entity referenced in `source_claims.csv` | 50 | 47 have 1, 2 have 2, 1 has 3 (same-day, see INGEST) |

**Role assignment: `machine_id` = IDENTITY.** This is the only candidate with full coverage (660/660) and a real, stable, non-synthetic key. `facility_id` is a valid secondary IDENTITY but is a coarser aggregation of the same single-snapshot problem, so it does not change the chronology finding below and is not separately pursued.

## Candidate chronology (§3.1, §3.20)

Protocol requirement: *"Chronology must be unambiguous (timestamp and/or monotonic sequence). Missing chronology → reject runnability, not silent invent."* and *"Missing identity/chronology/roles are Adaptation blockers, not upload errors. UNMAPPED / provisional datasets cannot run PENOCH."*

Every column and table that carries a date/time value was checked as a candidate CHRONOLOGY role, at every identity grain:

| Candidate chronology field | Grain | Finding | Verdict |
|---|---|---|---|
| `status_as_of` (`machines.csv`) | machine | One value per machine; not a sequence | **REJECTED** — single point, not a series |
| `year` (`machines.csv`) | machine | Constant `2026` for all 660 rows | **REJECTED** — not a variable, carries zero ordering information |
| `pass_number` (`machine_validation_audit.csv`) | machine | 1/2/3 present for every machine, but these index three **fixed, always-applied search strategies** (`exact_name`, `technical_signature`, `local_language_or_historical_alias`) run once each per machine — not three sequential observations of the machine's own state at different times | **REJECTED** — this is a research-methodology enumeration mislabeled as a sequence; treating it as chronology would be exactly the "silent invent" the protocol forbids |
| `saturation_rounds` / `as_of` (`category_reconciliation.csv`) | country×category | 127/133 pairs have only one round ever recorded; even the 5–1 pairs with 2–3 rows reflect ad hoc re-review passes on the same current investigation, not a designed repeated-measurement series with physical meaning | **REJECTED** — coverage too sparse (94.7% singleton) and not causally interpretable as system-state evolution |
| `accessed_at` (`sources.csv`, `source_claims.csv`) | machine (via `source_id`) | Each machine row cites exactly one `source_id`; 47/50 entities in `source_claims.csv` have exactly one claim; the sole 3-claim entity's claims are same-day duplicates | **REJECTED** — no accumulating multi-timepoint evidence trail exists for any machine |
| `searched_at` (`search_log`, sqlite-only), `country_search_plan.stage_order` | none (not entity-scoped) | Timestamps/ordering of the **researchers' own query workflow**, not of any accelerator's or facility's state | **REJECTED** — category error; this is process metadata about the dataset's own construction, not domain chronology |

**Finding: no field, at any candidate identity grain, constitutes a genuine repeated-observation chronology of a persistent unit's evolving state.** Every real-world entity (machine, facility, country×category reconciliation unit) is represented by, at most and almost always exactly, **one** snapshot claim. This is a stronger (more degenerate) version of the DATA_TEST7 finding: DATA_TEST7 at least had one substantive multi-field observation per system (132 binary symptom columns) forming a rich single-snapshot feature vector. Here the closest analogues to "richness" (audit passes, search-plan stages, source citations) turn out on inspection to be metadata about the *compilation process*, not about the *subject* — see CHARACTERIZE for why this additionally forecloses a DATA_TEST7-style static-evidence adaptation.

**Role assignment: CHRONOLOGY = UNRESOLVED, with no field eligible for promotion.** Per §3.1, this is recorded as a reject-runnability finding, not deferred as "TBD."

## Other role assignments (for completeness)

| Field(s) | Role | Rationale |
|---|---|---|
| `machine_id` | IDENTITY | See above |
| `status`, `status_as_of` | Candidate EVALUATION_ONLY (tentative) | The only plausible "hidden state" the dataset is organized around; see CHARACTERIZE for why this is not usable as a firewalled Layer-C target here |
| `commissioned`, `decommissioned` | FORBIDDEN (candidate) | `decommissioned` non-empty ⇔ `status ∈ {decommissioned, historical}` (6/6) — a direct alias of the candidate target, not independent evidence |
| `confidence`, `evidence_state`, `record_origin` | FORBIDDEN (candidate) | `confidence == 0.45` ⇔ `status == 'unknown'` for 183/204 unknown rows (near-deterministic) — reflects the compiler's own labeling uncertainty about `status`, not an independent physical signal; see CHARACTERIZE |
| `accelerator_type`, `technology`, `particle_species`, energy/current/duration/rate fields, `circumference_m`, `length_m`, role_* booleans, `primary_application`, `scientific_domains` | CONTEXT / UNRESOLVED | Static technical specification of the machine; no established domain link to lifecycle status independent of the fields above (see CHARACTERIZE) |
| `country_iso3`, `city`, `admin1`, address/coordinate fields | CONTEXT | Geography; not evidence of structural state |
| `source_id`, `source_url`, `source_accessed`, `notes` | CONTEXT / provenance | Citation metadata |

**STOP — MAPPED.** Identity is resolvable (`machine_id`); chronology is not, at any grain, without inventing one. Per §5.3 ("Unsupported → UNRESOLVED/FORBIDDEN... no PENOCH run") this MAP output does not by itself license an implementation. Proceeding to CHARACTERIZE to complete the applicability determination the user explicitly requested before any PREREGISTER/IMPLEMENT decision.
