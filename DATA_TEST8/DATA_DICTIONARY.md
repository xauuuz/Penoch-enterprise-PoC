# Data dictionary

The complete relational definition is `documentation/SCHEMA_V2.md`. This file highlights public release tables.

| File | Unit | Use |
| --- | --- | --- |
| `machines.csv` | One named machine or explicit unresolved `unit_group` | Canonical accelerator records. |
| `facilities.csv` | One physical named facility | Address tier, address provenance and coordinate evidence live at facility level. |
| `map_points.csv` | One coordinate-qualified machine record | Map subset only; absence from it is not absence from registry. |
| `sources.csv` | One cited source route | Source provenance and declared limitation. |
| `source_claims.csv` | One source-to-field claim | Field-level evidence linkage. |
| `facility_roster_entries.csv` | One named operator/facility roster item | Facilities that may await machine reconciliation. |
| `category_reconciliation.csv` | One country/category reconciliation state | Separates denominators, named rosters, identified machines and residuals. |
| `national_aggregate_counts.csv` | One authoritative count | Aggregate evidence; never anonymous machine rows. |
| `unverified_candidates.csv` | One discovery lead | Not canonical evidence. |
| `machine_validation_audit.csv` | One machine discovery pass | Exact name, technical signature and local/historical alias. `planned` is not evidence. |
| `lightsources_org_world_roster_2026.csv` | One source-reported light-source facility label | International discovery roster; shared map markers and unknown per-row lifecycle are explicit. |
| `lightsources_operator_reconciliation_2026.csv` | One linked facility reconciliation | Existing pass or operator-verified gap closure with canonical machine IDs. |
| `international_source_routes_2026.csv` | One international discovery source | Source scope, route type and limitations. |
| `accelerators.sqlite` | Normalized database | Machine, facility, source, provenance and map relationships. |
| `ne_110m_admin_0_countries.geojson` | Country polygons | Natural Earth 110m static-map basemap; not accelerator evidence. |

## Essential fields

| Field | Meaning |
| --- | --- |
| `machine_id` | Stable canonical machine or unit-group identifier. |
| `facility_id` | Stable physical host-facility identifier. |
| `record_kind` | `machine` or explicit unresolved `unit_group`. |
| `status` / `status_as_of` | Lifecycle claim and its stated date. |
| `evidence_state` / `confidence` | Evidence classification and internal confidence; neither makes a completeness claim. |
| `source_id` / `source_url` | Evidence route for the retained claim. |
| `latitude` / `longitude` | Location only when documented. |
| `address_scope` | Exact accelerator location, host facility, institution, city/locality or no retained address evidence. |
| `coordinate_precision` / `coordinate_scope` | Precision and building/site/campus boundary. |
| `application_tags` / `scientific_domains` | Declared research or medical uses; multi-valued fields use semicolons. |
