# World Scientific and Medical Particle Accelerators

## Release identity

Early public release **v0.1.14**, dated **2026-08-28**. This is a living, country-by-country registry of scientific, research and medical particle accelerators. It deliberately includes historical installations alongside operating, planned, commissioning, closed and unknown-lifecycle records when evidence supports the stated status.

The project will continue through country-specific official-source searches, facility and machine reconciliation, lifecycle review, address validation and coordinate review. A count is a release-state observation, never a claim of worldwide completeness.

## What this release establishes

- `660` canonical named machine or explicit `unit_group` records.
- `404` named facilities.
- `1161` source records with provenance metadata.
- `517` coordinate-qualified map records only.
- Country-specific search contracts for 197 profiles. A reviewed country is not a complete country.
- `ne_110m_admin_0_countries.geojson`: bundled Natural Earth 110m country outlines for the companion map.
- `dataset-cover-image.png`: factual data-card cover generated from the release map points.

## How to use the package

- Start with `README.md`, `machines.csv`, `facilities.csv`, `map_points.csv` and `sources.csv`.
- Use `accelerators.sqlite` for normalized relations and reproducible queries.
- Read `source/docs/METHODOLOGY.md`, `source/docs/UNCERTAINTY.md` and `source/docs/SCHEMA_V2.md` before aggregating.
- Use `source/data/research/` for the search plans, source routes and three-pass validation ledger.
- The companion notebook uses the bundled Natural Earth 110m public-domain country-outline basemap; see `SOURCE_REUSE_NOTICE.md`.
- Use `source/` to audit, rebuild and extend the release.

The top-level tables remain readable when Kaggle uploads directories as archives. The complete date-labelled export is also retained in `release/`, while source code and documentation are retained in `source/`.

## Boundaries

- No global inventory denominator has been established.
- A facility, licence, room, gantry, beamline, target or national aggregate is not automatically a machine.
- A source-reported group stays a `unit_group` until individual identities are supported.
- Address scope distinguishes `accelerator_location`, `host_facility`, `institution`, `city_locality` and `none`; a fallback is never silently promoted to an exact accelerator address.
- A coordinate is blank unless a named building, site or campus geometry is matched to retained address evidence, or a city/locality fallback is explicitly resolved to a city centroid. `coordinate_precision=city` is a display fallback, never accelerator or facility geometry.
- Industrial-only accelerators are outside active discovery.
- Source URLs and access dates preserve provenance. Review source terms before redistributing source-derived material.

## Kaggle upload preparation

`dataset-metadata.json` targets `saldenisov/world-scientific-medical-particle-accelerators` and uses `ODbL-1.0` as a conservative data licence because coordinate provenance can include OpenStreetMap-derived location facts. Confirm source-reuse terms before public publication.

The companion notebook is at `../notebooks/kaggle/world_particle_accelerators_map/`. Attach this dataset and push the notebook after reviewing its metadata and source-reuse notice.
