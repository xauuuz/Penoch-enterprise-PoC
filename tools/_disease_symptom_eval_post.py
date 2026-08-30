"""
DISEASE/SYMPTOM v1 -- POST-FREEZE EVALUATION.

Runs strictly after the frozen run artifact (artifacts/disease-symptom-v1-run.json)
has been sealed and its runHash independently re-verified byte-for-byte
(tools/_verify_disease_symptom_runhash.ts, already run and confirmed MATCH: true).

This is the FIRST point in the entire DATA_TEST7 experiment where the
`prognosis` column of DATA_TEST7/Testing.csv is read. No PENOCH computation
is re-run here; this script only reads the frozen run's recorded per-system
records and the outcome column, and scores the preregistered questions from
artifacts/disease-symptom-preregistration.md/.json §6.
"""
import json
import csv

RUN_PATH = "artifacts/disease-symptom-v1-run.json"
DATA_PATH = "DATA_TEST7/Testing.csv"

# ---- 0. re-verify firewall on the sealed run BEFORE opening the outcome column ----
with open(RUN_PATH, "r", encoding="utf8") as f:
    run_raw_text = f.read()
assert "prognosis" not in run_raw_text.lower(), "FIREWALL BREACH in frozen run artifact"
run = json.loads(run_raw_text)
assert run["runHash"], "missing runHash"
print("Q5 firewall check: PASS (no outcome-column substring in frozen run artifact; runHash present:",
      run["runHash"][:16] + "...)")
print("  (runHash cryptographic match already independently re-verified via tools/_verify_disease_symptom_runhash.ts -> MATCH: true)")

records = {r["systemId"]: r for r in run["systemRecords"]}
print(f"\nLoaded frozen run: {len(records)} systems, "
      f"{sum(1 for r in records.values() if r['promoted'])} promoted.")

# ---- 1. NOW open the outcome column for the first time in this experiment ----
with open(DATA_PATH, newline="", encoding="utf-8-sig") as f:
    rows = list(csv.DictReader(f))
diagnosis_by_row = {}
for i, row in enumerate(rows, start=1):
    systemId = f"disease-symptom-r{i:02d}"
    diagnosis_by_row[systemId] = row["prognosis"]

print(f"Outcome column opened: {len(diagnosis_by_row)} diagnoses.")

# ---- Q1: symptom-count-only baseline ----
# recompute each row's raw symptom count directly from the CSV (Layer A/B), independent of families
with open(DATA_PATH, newline="", encoding="utf-8-sig") as f:
    reader = csv.reader(f)
    header = next(reader)
    feat_cols = header[:-1]
    data = list(reader)
symptom_count = {}
for i, r in enumerate(data, start=1):
    systemId = f"disease-symptom-r{i:02d}"
    symptom_count[systemId] = sum(1 for v in r[:132] if v == '1')

n_promoted = sum(1 for r in records.values() if r["promoted"])
penoch_flagged = {sid for sid, r in records.items() if r["promoted"]}
# Rank-based top-n_promoted selection (ties broken by systemId, deterministic) --
# avoids the degenerate case where an inclusive ">=K" threshold silently flags
# more/fewer rows than n_promoted because of ties at the cut point.
ranked = sorted(symptom_count.items(), key=lambda kv: (-kv[1], kv[0]))
baseline_flagged = {sid for sid, _ in ranked[:n_promoted]}
K = ranked[n_promoted - 1][1]

overlap = baseline_flagged & penoch_flagged
print(f"\n--- Q1: symptom-count-only baseline (primary anti-cheat check) ---")
print(f"  PENOCH promoted: {len(penoch_flagged)} / 42")
print(f"  symptom-count top-{n_promoted} baseline (rank cutoff count={K}, flag-count matched exactly): {len(baseline_flagged)} / 42")
print(f"  overlap between the two flagged sets: {len(overlap)} / {len(penoch_flagged)} "
      f"({len(overlap)/len(penoch_flagged):.1%})")
print(f"  symptom counts, all 42 rows sorted: {sorted(symptom_count.values())}")
print(f"  interpretation: {'HIGH overlap -- PENOCH adds little beyond raw symptom volume' if len(overlap)/len(penoch_flagged) > 0.85 else 'meaningful divergence from the trivial count baseline'}")

# ---- Q2: within-class repeatability (Fungal infection, the only repeated diagnosis) ----
fungal_rows = [sid for sid, dx in diagnosis_by_row.items() if dx == "Fungal infection"]
print(f"\n--- Q2: within-class repeatability (only repeated diagnosis: Fungal infection, n=2) ---")
for sid in fungal_rows:
    r = records[sid]
    print(f"  {sid}: promoted={r['promoted']}, active_families={sorted(r['activeFamilies'])}")
if len(fungal_rows) == 2:
    fam_sets = [set(records[sid]["activeFamilies"]) for sid in fungal_rows]
    jaccard = len(fam_sets[0] & fam_sets[1]) / len(fam_sets[0] | fam_sets[1]) if (fam_sets[0] | fam_sets[1]) else None
    print(f"  family-set Jaccard similarity between the two Fungal infection rows: {jaccard:.2f}" if jaccard is not None else "  n/a")

# ---- Q3: qualitative coherence check for promoted rows ----
print(f"\n--- Q3: coherence check (qualitative, n=42/41-classes -- not a statistical test) ---")
for sid in sorted(records.keys(), key=lambda s: int(s[-2:])):
    r = records[sid]
    dx = diagnosis_by_row[sid]
    if r["promoted"]:
        print(f"  {sid}  promoted  families={sorted(r['activeFamilies'])}  diagnosis={dx!r}")

# ---- Q4: unflagged-row inspection ----
print(f"\n--- Q4: unflagged-row inspection ---")
for sid in sorted(records.keys(), key=lambda s: int(s[-2:])):
    r = records[sid]
    if not r["promoted"]:
        dx = diagnosis_by_row[sid]
        print(f"  {sid}  NOT promoted  families={sorted(r['activeFamilies'])}  symptom_count={symptom_count[sid]}  diagnosis={dx!r}")

# ---- hepatic-family specific coherence spot-check (F7) ----
hepatic_promotions = [sid for sid, r in records.items() if r["promoted"] and "F7_hepatic" in r["activeFamilies"]]
print(f"\n--- Spot-check: F7_hepatic-contributing promotions vs diagnosis ---")
for sid in sorted(hepatic_promotions, key=lambda s: int(s[-2:])):
    print(f"  {sid}: diagnosis={diagnosis_by_row[sid]!r}")

result = {
    "n_promoted": n_promoted,
    "symptom_count_baseline_K": K,
    "symptom_count_baseline_overlap": len(overlap),
    "symptom_count_baseline_overlap_fraction": len(overlap) / len(penoch_flagged),
    "fungal_infection_rows": fungal_rows,
    "fungal_infection_family_jaccard": jaccard if len(fungal_rows) == 2 else None,
    "n_unflagged": 42 - n_promoted,
    "hepatic_promotion_diagnoses": {sid: diagnosis_by_row[sid] for sid in hepatic_promotions}
}
with open("artifacts/disease-symptom-v1-evaluation.json", "w", encoding="utf8") as f:
    json.dump(result, f, indent=2)
print("\nWrote artifacts/disease-symptom-v1-evaluation.json")
