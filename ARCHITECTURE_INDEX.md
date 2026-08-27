# PENOCH Architecture Index

**Purpose:** Map of the POC for agents and humans. Not a substitute for `EXPERIMENT_PROTOCOL.md` or `PASSDOWN.md`.

---

## Start here (every experiment task)

1. **`EXPERIMENT_PROTOCOL.md`** — canonical experimental operating contract (workflow, permanent rules vs domain-specific decisions, command vocabulary, STOP boundaries).
2. **`ARCHITECTURE_INDEX.md`** (this file) — where code and artifacts live; freeze/touch rules.
3. **`PASSDOWN.md`** — chronological experiment history; read the latest section for the dataset/stage in play.

Then open only files needed for the current stage/domain. Continue from the recorded lifecycle state.

---

## Core (frozen unless separate integrity task)

| Path | Role |
|---|---|
| `src/penoch/**` | Generic PENOCH engine, observations, changes, direction, types |
| `artifacts/penoch-core-hashes-post-integrity.txt` | Post-integrity hash baseline (expect 38/38 match) |

**Do not modify core inside a dataset experiment.** Escalate per `EXPERIMENT_PROTOCOL.md` §3.18.

---

## Onboarding / Adaptation

| Path | Role |
|---|---|
| `src/adaptation/**` | Adaptation Contract v1 (lifecycle, profiler, validation, adapter-spec, manifest seed) |
| `artifacts/adaptation-contract-v1.md` | Contract documentation |
| `visual-console/` | Visual Lab (provisional ingest, Adaptation UI, runs, evaluation reveal) |

---

## Domains and adapters (do not rewrite completed ones casually)

| Domain | Adapter | Notes |
|---|---|---|
| Manufacturing / C-MAPSS | `src/adapters/manufacturing/` · `domains/manufacturing/` | FD001–FD004 |
| Milling | same manufacturing tree + milling domain | |
| Algae | `src/adapters/algae/` · `domains/algae/` | |
| Battery RW9 | `src/adapters/battery/` · `domains/battery/` | |
| MetroPT3 | `src/adapters/metropt3/` · `domains/metropt3/` | |

Handoff / SEUS: see Milestone 5 paths under `src/` and tests as recorded in PASSDOWN (do not break refusal boundary).

---

## Artifacts convention

| Pattern | Stage |
|---|---|
| `artifacts/<id>-*-mapping.md` | MAP |
| `artifacts/<id>-characterization.*` | CHARACTERIZE |
| `artifacts/<id>-preregistration.*` | PREREGISTER |
| `artifacts/<id>-vN-run.json` | FREEZE (+ runHash) |
| `artifacts/<id>-vN-evaluation.json` · `*-results.md` | EVALUATE / CLASSIFY |

Completed frozen runs and results are **immutable** for that version.

---

## Data locations (local)

Typical roots: `DATA_TEST`, `DATA_TEST2`, `DATA_TEST3`, `DATA_TEST4`, `DATA_TEST5`, plus paths recorded in manifests under `visual-console/data/`.

---

## Tests

| Area | Path |
|---|---|
| Core / handoff | `tests/penoch/`, `tests/handoff/` |
| Domains | `tests/manufacturing/`, `tests/algae/`, `tests/battery/`, `tests/metropt3/` |
| Adaptation + Lab | `tests/adaptation/`, `tests/lab/` |

---

## Short commands

See **`EXPERIMENT_PROTOCOL.md` §6**:

`INGEST` · `MAP` · `CHARACTERIZE` · `PREREGISTER` · `RUN FROZEN EXPERIMENT` · `EVALUATE` · `STATUS`

---

*Index only. Experimental law lives in EXPERIMENT_PROTOCOL.md. History lives in PASSDOWN.md.*
