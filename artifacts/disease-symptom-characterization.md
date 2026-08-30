# DATA_TEST7 (Disease/Symptom) — CHARACTERIZE

**Firewall:** `prognosis` (Layer C) is never read for content by `tools/_characterize_data_test7.py` beyond what INGEST already recorded (its existence/position/cardinality). No per-diagnosis frequency, no symptom→diagnosis association, no distribution conditioned on `prognosis` is computed anywhere below — verified by direct grep of the script (the string `prognosis` does not appear in its executable body, only in this artifact's prose).

## 1. Descriptive statistics (Layer A/B only)

- n = 42 rows, p = 132 binary symptom columns (1 duplicated name, `fluid_overload`, both copies constant-zero).
- Row-level symptom count: min 4, max 17, mean 7.8 — every row is a sparse binary vector.
- Column-level prevalence: 78/132 (59%) symptoms are nonzero in **exactly one** row; 1/132 is nonzero in **zero** rows; only 19/132 (14%) appear in ≥5 of the 42 rows. The evidentiary surface is dominated by near-unique, disease-specific indicators, not shared/repeated measurements.

## 2. Unit/population heterogeneity — not applicable

Heterogeneity (between-unit variance, ICC, etc.) requires a population of *repeatedly observed* units. Every "unit" here (each row) is observed exactly once — there is no within-unit vs. between-unit variance to decompose. This finding is a direct, mechanical consequence of MAP's identity finding, not a new discovery, and is recorded here only to confirm no heterogeneity analysis was silently skipped.

## 3. Temporal characteristics — not applicable

No time axis exists (MAP). Stability, non-stationarity, autocorrelation, and persistence are all undefined for a dataset with exactly one instant per unit and no unit observed twice.

## 4. Channel (symptom) dependence — severely underpowered, reported honestly rather than fit

Direct pairwise co-occurrence count across all `132×131/2 = 8,646` symptom pairs at n=42:
- **89.0%** of all symptom pairs **never co-occur** in any of the 42 rows.
- Only **1.2%** of pairs co-occur ≥3 times.
- Maximum pairwise co-occurrence across the entire symptom space: **9** (out of 42 rows).

**Finding:** a data-driven statistical clustering of the 132 symptom columns (e.g. hierarchical clustering on a co-occurrence/correlation matrix) is **not supportable** at this sample size — the matrix is almost entirely zero-filled and any clustering fit to it would be fitting noise, not structure. This rules out an empirically-derived family design as dishonest at this N (in contrast to Azure PdM, where n=100 machines × ~335 days gave enough data to empirically characterize channel independence directly).

## 5. Evidence-family candidate: domain-expertise-assumption grouping (not statistically fit)

Given §4, the only honest route to a family structure is a **domain-expertise-assumption** grouping (per the protocol's own evidence-capability taxonomy) built from **symptom names alone**, never from `prognosis` and never from a co-occurrence fit. Twelve clinical-system-based groups were assigned, covering all 132 columns exactly once (verified programmatically — zero unassigned, zero double-assigned):

| Family | Size | Rows where it fires (≥1 member symptom present), of 42 |
|---|---|---|
| F1 Dermatological | 18 | 14 |
| F2 Gastrointestinal | 19 | 24 |
| F3 Respiratory | 12 | 8 |
| F4 Musculoskeletal | 14 | 14 |
| F5 Neuro/Sensory | 18 | 16 |
| F6 Constitutional (fever/fatigue/malaise-type, non-specific) | 13 | 24 |
| F7 Hepatic/Hepatobiliary | 10 | 9 |
| F8 Urinary | 6 | 3 |
| F9 Endocrine/Metabolic | 4 | 5 |
| F10 Cardiovascular | 9 | 10 |
| F11 Psychiatric/Mood | 6 | 7 |
| F12 Reproductive/Exposure-history | 3 | 6 |

No family is a de facto single-row identifier (minimum family prevalence is 3/42, not 1/42) — a necessary but not sufficient anti-circularity check: a family that only ever fired for one specific row would make "cross-family detection" indistinguishable from "recognizing that one diagnosis," which would be circular. This check passes, but see §7 for a distinct, unresolved circularity risk at the *combination* level.

**Cross-family coverage:** 36/42 rows (86%) have ≥1 symptom in **at least two** distinct families; 6/42 rows fire exactly one family; 0/42 rows fire zero families. A generic "≥2 independent families active" promotion rule is therefore **not vacuous** on this data — it would fire for the large majority of rows — but this by itself says nothing about whether firing corresponds to anything clinically meaningful; that is an EVALUATE-stage question, deferred, not answered here.

## 6. Observable regime structure — not applicable

No time axis; "regime" (a recurring, revisitable operating mode) has no meaning for a one-shot record.

## 7. Anti-cheat / confounder analysis — the central finding of this stage

There is no `age`/`model`-style static covariate in this dataset. The available anti-cheat concern is different and, on inspection, **more severe than in any prior domain**:

- **Symptom-count confound:** rows range from 4 to 17 listed symptoms. A row with more listed symptoms is mechanically more likely to touch ≥2 of the 12 broad thematic families **purely from volume**, independent of whether those symptoms are clinically related to each other. This is directly analogous to Azure's Age-only risk, but structurally worse here: it is not a separate covariate that *might* correlate with the outcome, it is a property of the very evidence rows PENOCH would consume, and it is very likely to dominate any cross-family promotion count. **This must be preregistered as the primary anti-cheat baseline** ("symptom-count-only": does the number of listed symptoms alone predict "≥2 families fire" as well as the actual family assignment does?) — the disease/symptom analogue of Azure's Age-only check, and arguably the single most important null model for this dataset.
- **Singleton-symptom risk (MAP §Leakage, re-examined empirically):** 78/132 symptoms are unique to one row. Because families are broad (4–19 symptoms each), no *family* collapses to a single-row identifier (§5), but a rare symptom's *contribution* to its family's firing is still effectively "this is that one row" in disguise. This is inherent to the dataset (most diagnoses in this table are defined by a distinctive, largely non-overlapping symptom signature) and cannot be engineered away without inventing information; it is recorded as a standing limitation on how much "genuine cross-symptom reasoning" vs. "recognizing one disease's fingerprint" any evaluation can distinguish at n=42.

## 8. Unresolved semantics

None at the family-assignment level (§5's coverage is complete and unambiguous). What remains genuinely open, and is intentionally left to PREREGISTER rather than decided here: the exact promotion rule's family-count threshold, and whether/how to define any per-family "severity" (there is no natural analogue to a z-score here — a family either has ≥1 of its symptoms present or it does not; there is no magnitude, only presence).

## 9. Evidence capability matrix

| Evidence | Capability |
|---|---|
| Individual symptom presence/absence | Directly measured |
| Thematic family membership (§5) | Domain-expertise assumption (explicitly not statistically fit — see §4) |
| Family "active" (≥1 member present) | Deterministically derivable from the above |
| Cross-family agreement count | Deterministically derivable |
| Any severity/magnitude within a family | Unsupported — no such information exists in binary presence/absence data |
| Diagnosis-category correspondence of a promoted family-set | Statistical inference, to be tested only after Layer-C reveal, at severely limited power (41 near-unique classes across 42 rows) |

## 10. Mechanism-level recommendations for PREREGISTER (no GT-tuned numbers)

- Use the twelve domain-expertise-assumption families above as the fixed, complete evidence-family partition (no statistical refitting — §4 rules that out as unsupportable, not merely inconvenient).
- Treat each row as its own independent, single-checkpoint system per MAP's identity finding — do **not** invent a shared identity or chronology.
- Because there is no second observation of any system, **recovery is structurally inert**: it must be defined (for architectural completeness / core-compatibility) but will provably never fire on this dataset, and this must be preregistered explicitly as a known, accepted structural limitation rather than discovered post hoc.
- The **symptom-count-only baseline** (§7) must be preregistered as the mandatory primary anti-cheat check for this dataset, replacing the Age-only-style check used in prior domains.
- Given n=42 and 41 near-unique diagnosis classes, any per-class Layer-C evaluation statistic will have very low power; this must be stated as a first-order limitation in the preregistration's evaluation protocol, not discovered at EVALUATE.

## Not done

No Layer-C content of any kind was read. No threshold, promotion rule, weight, or numeric parameter was chosen. No adapter/domain/test code was written. `src/penoch/**` untouched.

**Lifecycle:** MAPPED → **CHARACTERIZED**. `canRunPENOCH: false`.

**STOP** — CHARACTERIZE complete. Does not continue automatically into PREREGISTER.
