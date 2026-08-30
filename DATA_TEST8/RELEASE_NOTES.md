# Release notes — v0.1.14

Date: 2026-08-28

## First public baseline

- Establishes an early, evidence-scoped worldwide registry for scientific, medical and historical particle accelerators.
- Preserves machine, facility, source, source-claim, aggregate, candidate, reconciliation and coordinate layers separately.
- Includes country-specific search contracts for 197 profiles, but does not call them complete.
- Includes a first detailed USA non-federal operator batch covering state regulator routes, hospitals, proton therapy, universities and medical-isotope cyclotrons.
- Provides a public-atlas Kaggle notebook with release statistics, regional distribution, a country table, static and interactive maps, and a source-linked verified-installation table.

## Notebook-rendering revision

- The Kaggle notebook writes a static PNG and displays it explicitly, so the world map appears in the public notebook output and is available as a downloadable output file.
- It also writes `accelerators_by_region.png`, `country_accelerator_summary.csv` and `verified_accelerator_installations.csv` as notebook outputs.
- Interactive-map hover labels expose the retained address, address scope, coordinate precision, lifecycle and evidence state without presenting city fallbacks as exact accelerator geometry.

## Remaining Asia official-source revision

- Adds 17 canonical records representing 18 source-explicit systems in Iran, Iraq, Lebanon, Kyrgyzstan, Nepal, Myanmar, Lao PDR and Cambodia.
- Adds official-source search contracts for all 13 countries in the remaining batch, including reviewed no-safe-machine outcomes for Syria, Turkmenistan, Tajikistan, DPRK and Bhutan.
- Reconciles three individually named Myanmar systems — Radixact, Halcyon and VitalBeam — while retaining the official national total of 11 LINACs as a separate aggregate with six unresolved residual machines.
- Gives every new canonical record a building, site or explicitly labelled city-coordinate fallback and preserves source-date-only lifecycle limits.

## Lightsources.org discovery-roster revision

- Adds the Lightsources.org world map as a professional-association discovery route referred by BNL NSLS-II science communication.
- Preserves 50 source-map markers and splits shared markers into 58 source-reported facility labels across 26 countries.
- Pairs each linked label with its exact Lightsources.org facility profile and exposes 30 operator-website routes in the affected country parsers.
- Keeps source-map errors, missing links and stale routes out of canonical machine claims; direct operator review remains mandatory.
- Retains map coordinates as supporting discovery geometry only; operator pages remain mandatory for machine identity, address and lifecycle.
- Reconciles all 30 linked facility profiles: 20 were already canonical passes and 10 exposed operator-verifiable gaps.
- Adds 20 operator-verified accelerator stages across Germany, Switzerland, Italy, the United States, Japan and South Korea, plus six host facilities and evidence-scoped coordinates.

## HZB operator-response revision

- Uses an August 2026 HZB reply as a discovery and cross-check lead while retaining public HZB and PTB pages as publishable evidence.
- Reconciles BESSY II into its 50 MeV injector linac, booster synchrotron and 1.7 GeV storage ring.
- Adds the PTB-owned, HZB-operated Metrology Light Source as a 100 MeV microtron and 630 MeV storage ring at the official Willy-Wien-Laboratorium address.
- Adds named OpenStreetMap facility geometry for BESSY II and the MLS host building.
- Retains the operating name `MLS`; public operator sources describe `MLS II` as a planned 0.8 GeV project, pending direct clarification from HZB.

## World-basemap revision

- Bundles Natural Earth 110m country outlines and draws them directly with Matplotlib, without relying on optional Kaggle geospatial libraries.

## Data-card revision

- Adds a factual 1600 × 800 cover image, provenance statement, file-level descriptions and ordered descriptors for every public CSV column.

## Planned revisions

1. Continue country-by-country official-source discovery in national languages plus English supplementary search.
2. Reconcile national denominators to named facilities and individual machines without creating anonymous records.
3. Validate official addresses against named building, site or campus geometry before adding map points.
4. Refresh lifecycle evidence and retain historical records with explicit status rather than deleting them.
