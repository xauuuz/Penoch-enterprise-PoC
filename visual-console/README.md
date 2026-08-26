# PENOCH Visual Lab v1

A **local, browser-based testing platform** for the PENOCH POC. Not a product,
not a SaaS, not a deployment target. It runs on `127.0.0.1`, reads the datasets
already in this repo, and writes its own notes to a git-ignored folder.

There is no cloud, no auth, no database, no Supabase, no Vercel, no Electron.

---

## Launch

```bash
npm run lab
```

Then open **http://127.0.0.1:4173/**.

The server binds the loopback interface only. To use a different port, set `LAB_PORT`:

```bash
LAB_PORT=5000 npm run lab
```

Stop it with `Ctrl+C`.

---

## What it is for

PENOCH's pipelines already run from the command line and write artifacts. What
was missing was the ability to *look* at a longitudinal run — to see which
evidence produced which state, at which checkpoint, and to record what a human
actually thought of that evidence. That is what this is.

The lab is deliberately built so that **someone who did not write PENOCH can
read it**: every screen labels which architectural layer it is showing.

| Layer | Meaning |
| --- | --- |
| **RAW DATA** | Numbers as they exist in the source file. No interpretation. |
| **DERIVED EVIDENCE** | Candidate observations an adapter proposed from that raw data. |
| **PENOCH STATE** | Signals, metrics, phase, direction, material changes, decision candidates — computed by the frozen core. |
| **HUMAN JUDGMENT** | What a reviewer confirmed, rejected or was unsure about. |
| **GROUND TRUTH** | Evaluation-only labels. Hidden until explicitly revealed. Never available to PENOCH. |

The colour and border treatment of each panel matches this table, and the legend
sits under the top bar on every screen.

---

## Architecture

The lab is a **projection layer**. It has a server, a browser client, and a set
of *bridges*, and it computes none of the things it displays.

```
visual-console/
  shared/types.ts        view model shared by server and client (projection only)
  server/
    index.ts             http server + esbuild client bundle    (npm run lab)
    api.ts               JSON routes
    bridge/              one bridge per dataset  ── the only place adapters are touched
      drive.ts           applies confirmation + adapter policy, calls computeState
      normalize.ts       ComputeStateResult -> view model (+ integrity assertion)
      milling.ts  cmapss.ts  algae.ts      built-in datasets
      user.ts            user-added datasets — ALWAYS UNMAPPED
    runs.ts              BENCHMARK / HUMAN run execution + cache
    decisions.ts         wires the existing Milestone-5 handoff and eligibility
    manifest.ts          dataset manifest validation
    profile.ts           CSV/JSON parsing and column profiling
    store.ts             local persistence (JSON + JSONL)
  client/                TypeScript, no framework, bundled by esbuild
  samples/               a tiny CSV for trying the Add Dataset flow
```

### The pipeline the UI follows

```
Dataset
  -> Dataset Manifest
  -> Domain Adapter / Evidence Layer
  -> Candidate Observations
  -> Human Evidence Confirmation
  -> PENOCH
  -> Decision Candidate
  -> Human Decision Review
  -> ApprovedDecisionContext
  -> SEUS Eligibility
```

Each arrow is a real boundary in the code, not a diagram. In particular:

- **Ingesting a dataset does not make it PENOCH-compatible.** A new dataset is
  `ADAPTER STATUS: UNMAPPED`. It can be explored visually; it offers no
  pipelines, and every run route refuses it.
- **PENOCH logic is never reproduced in the UI.** The lab reads signals,
  metrics, phase, confidence, direction, material changes and decision
  candidates out of the engine's `ComputeStateResult`. Effective impacts come
  from `SignalState.explanation.impacts` — the engine's own ledger — rather than
  being recalculated from confidence multipliers.
- **The evidence you see is the evidence the engine consumed.** Every checkpoint
  is normalized through an assertion that re-hashes the confirmed set and
  compares it to `snapshot.observationSetHash`. A mismatch throws; the lab will
  not render a plausible-looking lie.
- **Approval has one implementation.** The Decision screen calls the existing
  `src/handoff/humanGate.ts`. `ApprovedDecisionContext` is produced only by
  `approve()`, which stamps a runtime symbol the eligibility boundary checks.
  There is no parallel approval path in the frontend.
- **There is no SEUS scorer here.** After approval the lab calls the existing
  `evaluateManufacturingEligibility()` and shows what it says — including its
  refusals.

`src/penoch/` was not modified. All 38 core files still match
`artifacts/penoch-core-hashes-post-integrity.txt`.

---

## Supported datasets

Built-in datasets appear only when their source files are present.

| Dataset | Source | Systems | Pipelines |
| --- | --- | --- | --- |
| **NASA C-MAPSS** | `DATA_TEST/train_FD00{1..4}.txt` | engine units per subset | `cmapss-cohort-v1` (robustness pipeline, default) |
| **NASA Milling** | `DATA_TEST2/mill.mat` | 16 cases | `milling-v3`, `milling-v4` (default), `milling-v4-dependence`, `milling-v4-persist-k2` |
| **Algae raceways** | algae raw export | raceways | `algae-v1` (default) |
| *user datasets* | your CSV/JSON | per entity id | none — UNMAPPED |

Notes:

- `milling-v3` is offered because it is a real shipped pipeline, but it produces
  **no** candidate observations for several cases — that is the finding that
  motivated v4, not a bug in the lab. `milling-v4` is preselected.
- **MAT files are not supported by Add Dataset.** The built-in milling reader is
  used for the bundled `mill.mat` only. Uploading arbitrary `.mat` is out of
  scope for v1 and is refused with a clear message rather than half-parsed.

---

## Add Dataset workflow

`DATASETS -> + Add Dataset`, two steps.

**Step 1 — point at a file.** Give a local path to a `.csv` or `.json` file.
The server parses it and profiles every column: inferred type, sample values,
missing count, unique count, min/max, and whether the column looks like a
chronology (monotone numbers, per-entity counters that reset, or parseable
dates). Profiling is descriptive only.

**Step 2 — map it yourself.** You must declare:

- a dataset name and id
- the **system / entity id** field
- the **chronology** field and its type (`timestamp`, `integer-sequence`, or
  `cycle-count`)
- which columns are **measurements** (and optionally, conditions)
- which columns are **ground-truth / evaluation-only**

Nothing about domain semantics is inferred. The lab does not guess that a
column called `temperature` is a temperature, or that `failure_state` is a
label — you say so.

Saving writes a manifest and the dataset appears with
**`ADAPTER STATUS: UNMAPPED`**. You can inspect it, chart its raw variables and
read its profile. You cannot run PENOCH on it. Making it runnable requires
authoring a domain model and an evidence adapter in `domains/` and
`src/adapters/` — a code change, deliberately.

To try it: `visual-console/samples/machine-trial-01.csv` (3 machines × 40 steps,
with `failure_state` as an evaluation-only column).

---

## Human evidence review

The **PENOCH Run** screen lists every candidate observation at the selected
checkpoint, grouped by source event. Observations that came from the same source
run are shown together with a warning such as
`3 observations originate from the same source event (run:8)` — they are **not**
silently deduplicated, because correlated evidence is exactly what the
dependence work is about.

Each observation can be judged **CONFIRM / REJECT / UNSURE** with optional notes.
Every judgment is persisted with the dataset, system, checkpoint, pipeline,
observation id, actor, timestamp, and **whether ground truth had already been
revealed at that moment**.

Two modes, both real:

- **OBSERVE MODE** *(default)* — your review is recorded. The benchmark run is
  not touched, not re-scored and not rewritten. This is the mode that keeps
  historical benchmark outputs honest.
- **HUMAN-RUN MODE** — a **separate** run in which only human-CONFIRMED
  observations are confirmed and passed to PENOCH. It appears as its own run
  object; the benchmark remains available for comparison.

Human-Run Mode refuses to start until **every** candidate observation the
pipeline surfaces carries an explicit judgment. Defaulting the unreviewed ones
would invent a judgment the reviewer never made. `UNSURE` counts as an explicit
judgment meaning *do not confirm*, and is reported separately from a rejection.

---

## Timeline navigation and chart controls

Runs can have anywhere from a handful of checkpoints to over a hundred (a full
algae raceway is ~130 days). The Run screen no longer shows one button per
checkpoint. Instead:

- **← Previous / current checkpoint / Next →**, plus a dropdown for jumping
  straight to any checkpoint — annotated with `· change` or `· decision` where
  relevant. This works the same way for a milling run, a C-MAPSS cycle, or an
  algae day; it only depends on `run.checkpoints` and `run.chronologyUnit`.
- **Clicking the chart itself** still selects the nearest checkpoint.
- **Series toggles** above the chart show/hide individual signals and metrics.
  Colours stay stable regardless of what is hidden. Everything is visible by
  default.
- **Marker toggles** show/hide each class of timeline marker actually present
  in the run (evidence, material changes, phase changes, direction changes,
  decisions) — only the classes that occur are offered.

Both sets of toggles are scoped to the current run and reset when you switch
dataset, system or pipeline.

Two panels also add a plain-language line above their existing technical
detail, which is never removed — only collapsed:

- **Direction of travel** gets a one-line summary of which signals/metrics
  moved and by how much (derived from each one's own `deltaFromPrevious`,
  nothing inferred), with the exact engine explanation under
  **Technical reasoning ▸**.
- **Material change cards** lead with the human-authored change label, a
  before → after value, and severity/support-count/experimental-rule status.
  Change kind, rule id, threshold provenance, domain version, the full
  supporting-observation id list and the exact engine explanation are under
  **Technical details ▸**.

---

## Ground truth

Evaluation data is **hidden by default**. A `REVEAL EVALUATION DATA` button
exposes it behind the banner
`EVALUATION ONLY — NOT AVAILABLE TO PENOCH`.

- Milling: `VB` (flank wear).
- C-MAPSS: `end_of_life_cycle` and `remaining_useful_life`, derived post-hoc.
- Algae: **none.** The screen says `NO EVALUATION DATA EXISTS FOR THIS DATASET`
  and explains that the lab will not fabricate a phase label to fill the gap.
- User datasets: whatever you declared evaluation-only at ingest.

Enforcement, not decoration:

- Evaluation columns are excluded from every raw-series and run payload. Their
  min/max and sample values are withheld from the inspector.
- The reveal state is **server-authoritative** — it lives in a reveal log, not
  in the client — so a reviewer cannot record a judgment as "blind" after
  looking.

---

## Decision review and SEUS eligibility

Clicking a decision candidate opens the Decision screen, which shows the
machine-generated question, the material change that triggered it, the
structural state, the evidence summary, and the dependence warning.

The human may reword the question, add known constraints, declare unknown
variables, then **APPROVE** or **DISMISS**. This calls the existing
`reviewWording` / `addConstraint` / `declareUnknown` / `approve` / `dismiss`
functions. Approval requires a rationale.

On approval, the resulting `ApprovedDecisionContext` is passed to
`evaluateManufacturingEligibility()`. The screen reports evaluable yes/no,
missing decision variables, limitations, evidence-independence status, and the
refusal reason verbatim.

Out of the box a benchmark approval is **not evaluable** — all five required
decision variables (`action_cost`, `downtime_consequence`,
`production_schedule`, `spare_availability`, `safety_consequence`) are absent,
because PENOCH has no source for them. Supplying all five as constraints makes
it evaluable, and the structural limitations remain reported:
`structuralEvidenceIndependentlyValidated` is architecturally `false`.

Eligibility is offered for **milling** and **cmapss** only. Algae is refused
with a stated reason rather than being routed through a manufacturing boundary
that does not apply to it.

---

## What is persisted, and where

Everything the lab writes lives under `visual-console/data/`, which is
git-ignored and created on first use.

```
visual-console/data/
  manifests/<dataset-id>.json     dataset manifests you created
  evidence-reviews.jsonl          every evidence judgment (append-only)
  decision-reviews.jsonl          every approval / dismissal (append-only)
  evaluation-reveals.jsonl        who revealed ground truth, for which system, when
```

- Plain JSON and JSONL. No database, no migrations, no schema server.
- **Append-only**: changing your mind about an observation writes a new line;
  the earlier judgment stays on disk. The UI shows the latest.
- **Raw datasets are never copied in.** A manifest stores the *path* to your
  file. Your data stays where you put it, outside git.
- Deleting `visual-console/data/` resets the lab. Nothing else depends on it.

---

## Tests

```bash
npm test
npm run typecheck
```

`tests/lab/` covers the boundaries this tool exists to protect:

- **manifest validation** — including refusing a column declared both
  evaluation-only and as a measurement
- **chronology mapping** — monotone counters, per-entity counters that reset,
  date strings, and correctly *not* flagging measurements
- **ground-truth separation** — evaluation values absent from every inspection,
  raw series and run payload, in both built-in and user datasets
- **human-review persistence** — round-trip, append-only history, latest-wins
  projection, and server-authoritative reveal state
- **the approval route** — the real `humanGate`; a forged lookalike context is
  refused by the eligibility boundary with `HANDOFF REFUSAL`
- **no PENOCH execution for UNMAPPED datasets** — no pipelines offered, both run
  routes refuse
- **bridge fidelity** — each benchmark run is compared field-for-field against
  the shipped pipeline (`runMillingLongitudinalV4`, `runLongitudinal`,
  `runAlgaeRaceway`). If the lab ever starts computing its own answer, these
  fail.

---

## Known limitations (v1)

1. **No MAT ingestion in Add Dataset.** CSV and JSON only.
2. **User datasets can never run PENOCH from the UI.** By design. Mapping a
   dataset to a domain is a code change, not a form.
3. **Human-Run Mode requires 100% coverage** of the pipeline's candidate
   observations before it will replay. On long C-MAPSS units that is a lot of
   clicking.
4. **Run results are cached in memory** for the lifetime of the server process.
   Restarting `npm run lab` recomputes them.
5. **Single user, single actor field.** The reviewer name is a free-text field
   stored in `localStorage`. There is no identity, no permissions, no audit
   signing — the review log records what was typed.
6. **No cross-run comparison view.** Benchmark and Human runs are both
   inspectable, but only one at a time; comparing them means switching modes.
7. **Charts are hand-rolled SVG.** Readable and clickable, but not a full
   plotting library: no zoom, no pan, no export.
8. **SEUS eligibility exists for manufacturing only**, because that is the only
   boundary implemented in the POC.
9. **The lab is not hardened.** It reads local file paths you give it and binds
   loopback. Do not expose it.
