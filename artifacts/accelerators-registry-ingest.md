# DATA_TEST8 (World Scientific and Medical Particle Accelerators) — INGEST

**Source:** `DATA_TEST8/` — public-release dataset "World Scientific and Medical Particle Accelerators," v0.1.14, released 2026-08-28 (`DATA_TEST8/VERSION`). Kaggle-bound registry of scientific/research/medical particle accelerator facilities and machines, compiled from country-by-country official-source search.

This is a completely new dataset — no ontology, thresholds, families, parameters, or recovery semantics are carried over from DATA_TEST/2/3/4/5/6/7.

## Package inventory (top-level, per `MANIFEST.csv`)

| File | Rows (data rows, header excluded) | Declared unit (`DATA_DICTIONARY.md`) |
|---|---|---|
| `machines.csv` | 660 | One named machine or explicit unresolved `unit_group` |
| `facilities.csv` | 404 | One physical named facility |
| `map_points.csv` | 517 | One coordinate-qualified machine record (map subset only) |
| `sources.csv` | 1161 | One cited source route |
| `source_claims.csv` | 54 | One source-to-field claim |
| `facility_roster_entries.csv` | 373 | One named operator/facility roster item |
| `category_reconciliation.csv` | 140 | One country/category reconciliation state |
| `national_aggregate_counts.csv` | 45 | One authoritative aggregate count |
| `unverified_candidates.csv` | 152 | One discovery lead (non-canonical) |
| `machine_validation_audit.csv` | 1980 | One machine discovery pass |
| `lightsources_org_world_roster_2026.csv` | 58 | One source-reported light-source facility label |
| `lightsources_operator_reconciliation_2026.csv` | 30 | One linked facility reconciliation |
| `international_source_routes_2026.csv` | 1 | One international discovery source |
| `accelerators.sqlite` | 31 tables | Normalized relational form of the above + internal research-workflow tables |
| `ne_110m_admin_0_countries.geojson` | — | Natural Earth basemap; explicitly "not accelerator evidence" |

`accelerators.sqlite` additionally contains tables not exposed as top-level CSVs: `country_search_plan` (21,911 rows), `medical_search_plan` (2,232 rows), `coverage` (772 rows), `country_source_routes` (1,247 rows), `ingest_runs` (788 rows), `global_country_batch_queue` (197 rows), `search_log` (63 rows), `machine_domains` (1,814 rows), `machine_particle_species` (675 rows), `accelerator_applications` (336 rows), `accelerator_complexes` (10 rows), `accelerators` (244 rows, a separate legacy/broader-scope table distinct from `accelerator_machines`), `machine_relationships` (23 rows), `entity_aliases` (11 rows), `facility_country_memberships` (3 rows), `completeness_estimates` (4 rows), `duplicate_reviews` (0 rows), `beamlines` (0 rows), `db_metadata` (3 rows), `country_registry` (197 rows).

No table in this inventory is a machine/facility **status-history** or **telemetry** table. Every table is either (a) one current-snapshot row per real-world entity, or (b) metadata about the *research/discovery process itself* (search plans, search logs, audit passes, batch queues).

## Structural facts (deterministic, no interpretation)

- `machines.csv`: 660 rows, **660 unique `machine_id` values — zero duplicates.** Every machine appears exactly once.
- `year` column in `machines.csv`: uniform value `2026` across all 660 rows (release vintage, not an observation index).
- `status_as_of`: single date or ISO-datetime string per row (heterogeneous formats: plain `YYYY-MM-DD` for most rows, full ISO timestamp for a research-tool-generated subset). One value per machine — not a series.
- `status` distribution (660 rows): `operational` 437, `unknown` 204, `commissioning` 5, `historical` 5, `decommissioned` 4, `under_construction` 2, `planned` 2, `temporarily_shut_down` 1.
- `record_kind`: `machine` 597, `unit_group` 63 (explicit unresolved group, per README's own boundary note).
- `evidence_state`: `verified` 476, `legacy_catalog` 183, `needs_review` 1.
- `confidence`: numeric 0.45–0.99. **All 183 rows with `confidence == 0.45` have `status == 'unknown'`** (183/204 of all `unknown` rows); no other status value ever carries `confidence == 0.45`.
- `commissioned` populated for 171/660 rows; `decommissioned` populated for only 6/660 rows, and **all 6 have `status` in `{decommissioned, historical}`** — i.e. `decommissioned` is non-empty if and only if the row is already lifecycle-negative.
- `facilities.csv`: 404 data rows, one row per named facility (same single-snapshot shape as `machines.csv`; not separately re-verified for duplicates here since it is not the candidate primary unit — see MAP).
- `machine_validation_audit.csv`: 1980 rows = exactly **3 rows per `machine_id`** (660 × 3), covering `pass_number` ∈ {1,2,3} × `pass_type` ∈ {`exact_name`, `technical_signature`, `local_language_or_historical_alias`} for every machine, with no exceptions. `audit_state`: `planned` 1044, `completed` 936.
- `category_reconciliation.csv`: 140 rows over 133 unique `(country_iso3, category)` pairs. Row-count-per-pair distribution: 127 pairs have 1 row, 5 pairs have 2 rows, 1 pair has 3 rows.
- `source_claims.csv`: 54 rows over 50 unique `(entity_type, entity_id)` pairs. Row-count-per-entity distribution: 47 entities have 1 claim, 2 entities have 2 claims, 1 entity (`M-CHE-CERN-LHC`) has 3 claims — of which 2 are same-`accessed_at`-day duplicate `energy_max_value` claims and the third is a same-day `status` claim.
- `sources.csv` has 1161 rows, but each row of `machines.csv` carries exactly **one** `source_id` value (a single citation per machine record, not an accumulating evidence list). 329 distinct `source_id` values are referenced across the 660 machines; most (240) are used by exactly one machine.

## Firewall note (pre-decision)

No column has been read for any purpose other than establishing these structural facts. No candidate "ground truth" has yet been designated, and no adapter/domain/test code exists for DATA_TEST8 (verified separately — see [accelerators-registry-verdict.md](./accelerators-registry-verdict.md)).

**STOP — INGESTED.** Not yet mapped; not yet runnable.
