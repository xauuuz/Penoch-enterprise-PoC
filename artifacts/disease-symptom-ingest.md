# DATA_TEST7 (Disease/Symptom candidate) — INGEST

**Source:** `DATA_TEST7/Testing.csv` — the only file present. No data dictionary, no README, no separate outcome/failure table.

**Structural facts (directly measured, not assumed):**
- 1 CSV file, 133 columns, 42 data rows (+ 1 header row).
- 132 feature columns, all binary (`{0,1}` only, confirmed by direct value-set scan — no other values present).
- 1 final column, `prognosis` — a string diagnosis label (e.g. `Fungal infection`, `Allergy`, `GERD`, `Chronic cholestasis`, ...). 41 distinct diagnosis strings across 42 rows; exactly one diagnosis (`Fungal infection`) appears twice, all other 40 diagnoses appear exactly once.
- No identifier column of any kind (no patient ID, no case ID, no row ID).
- No timestamp or date column of any kind.
- No other file, table, or supplementary document exists in `DATA_TEST7/` — the entire dataset is this one 42-row table.
- One duplicated header name: `fluid_overload` appears twice as two separate columns (both entirely zero across all 42 rows — likely an upstream data-entry duplication in the original source dataset, not a PENOCH artifact).
- All 42 rows are unique as full records (no duplicate rows).
- Symptom sparsity: of 132 feature columns, 78 (59%) are nonzero in **exactly one** of the 42 rows; 1 column (`fluid_overload`, both copies) is nonzero in **zero** rows; only a small minority of columns (e.g. `fatigue`, `vomiting`, `high_fever`, `headache`, `nausea`, `loss_of_appetite`, `abdominal_pain`) are shared across many different diagnoses.
- Row-level symptom count ranges 4–17 per row (mean 7.8) — each row is a sparse binary vector over the 132-symptom space.
- No row represents an absence of disease ("healthy") — every one of the 42 rows carries a definite, named diagnosis. There is no "no-finding" or baseline-normal case anywhere in the file.

**Provisional identification:** this table matches the structure of a well-known public "disease → symptom" one-shot diagnostic classification dataset (each row: a complete symptom presentation for one diagnosed case; label: the diagnosis). It is a **flat, static, cross-sectional multi-class classification table**, structurally unlike every prior PENOCH dataset (C-MAPSS, Milling, Algae, Battery, MetroPT3, Azure PdM), all of which were **longitudinal**: repeated measurements over time for a persistent system/unit.

**Layer boundary (provisional, to be confirmed at MAP):** the 132 binary symptom columns are the only candidate Layer A/B evidence surface. `prognosis` is the only outcome-like field in the entire dataset and is provisionally treated as **Layer C / EVALUATION_ONLY** — there is no separate ground-truth file to firewall, so the firewall boundary here is a *column* within the single file, not a separate table.

**Not done:** no chronology decision, no unit-identity decision, no evidence-family design, no thresholds, no adapter/domain code, no preregistration, no `prognosis` content analysis of any kind (only its existence and column position were noted; no per-diagnosis frequency, no symptom-to-diagnosis association was computed). `src/penoch/**` untouched.

**Lifecycle:** RAW → **PROFILED**. Mapping complete: NO. Ready to MAP: YES. PENOCH runnable: NO (identity/chronology not yet established).

**STOP** — INGEST complete. Does not continue automatically into MAP.
