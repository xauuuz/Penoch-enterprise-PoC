# NASA Milling Dataset Profile (Milestone 3, Phases 2–3)

Source: `DATA_TEST2/mill.mat` parsed deterministically by
`src/adapters/milling/matfile.ts` (probe output basis:
`tools/probe-milling.ts`). `Readme.pdf` uses embedded subset-font encoding
that defeats deterministic text extraction; ALL quantitative grounding below
comes from the parsed data itself.

## Experiment structure
- Top-level variable `mill`: **1×167 struct array** — one element per RUN.
- Run fields: `case` (tool id 1–16), `run` (sequence inside case), `VB`
  (flank wear, mm — measured intermittently), `time` (scalar duration),
  `DOC` (depth of cut), `feed`, `material` (1|2), and six high-rate channels:
  `smcAC`, `smcDC` (spindle motor current AC/DC), `vib_table`, `vib_spindle`,
  `AE_table`, `AE_spindle` — 9,000–15,360 samples per run.
- **A CASE is one tool's life**: fixed feed/DOC/material across its runs;
  progression toward failure = growing VB between measurements.
- 16 cases → 8 condition corners: feed {0.25, 0.5} × DOC {0.75, 1.5} ×
  material {1, 2}. Runs per tool: 1 (case 6) … 23 (case 11); total 167.

## Ground truth availability
VB measured on **137/167 runs** (82%), range 0.08–1.53 mm. Example full
trajectory (case 2): 0.08→0.14→…→0.55 over runs 1–14 — monotone-ish with
plateaus. Case 13 reaches 1.53 mm (severe); case 16 has only 3 measurements.
Spindle speed is NOT stored in mill.mat (it was documented externally);
noted as a metadata gap — irrelevant within cases since conditions are fixed.

## Signal profile highlights (from probe)
- Dead/constant channels: none among the six dynamics (all 9k+ samples).
- Amplitudes are NOT comparable across cases (different feed/DOC/material) →
  cross-case absolute thresholds would confound condition with wear;
  therefore all evidence is computed WITHIN a case against that case's own
  first-3-run median baseline.
- Within-case run-to-run variation of RMS is small early-life relative to
  late-life excursions for worn tools — supports ratio-based evidence.

## Consequences for the ontology (fresh, not C-MAPSS-derived)
1. Two signals: accumulating WEAR index + PROCESS STABILITY (relational,
   allowed non-monotonic) — milling wear expresses itself through channel
   RELATIONS, not only co-movement.
2. Evidence = ratio deviations vs per-case baseline; coherence requirement
   kept but weakened to a disjunction with strong-single-channel after v3
   revision (see milling-evaluation.md §rule-revision).
3. Temporal unit for PENOCH checkpoints: one RUN; state after run N uses
   runs ≤ N only.

## Leakage policy
Baselines use only runs ≤ 3 of the same case; every evaluation at run N
filters inputs to runs ≤ N FIRST (`upToRun`); VB labels never enter features
(structurally absent) and are read solely by post-hoc tools/tests.
