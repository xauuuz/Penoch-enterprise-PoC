"""
DATA_TEST7 CHARACTERIZE. Reads only DATA_TEST7/Testing.csv's 132 symptom
columns. The `prognosis` column (Layer C / EVALUATION_ONLY) is read for
schema purposes only (column position, distinct-value count -- already
recorded at INGEST) and is NEVER used below to group rows, choose a family,
or compute any statistic. No per-diagnosis frequency, no symptom-to-
diagnosis association, no distribution conditioned on prognosis is computed
anywhere in this script.
"""
import csv
import numpy as np
from collections import Counter

with open('DATA_TEST7/Testing.csv', newline='', encoding='utf-8-sig') as f:
    rows = list(csv.reader(f))
header = rows[0]
data = rows[1:]
feat_cols = header[:-1]
mat = np.array([[int(x) for x in r[:-1]] for r in data])
n, p = mat.shape
print(f"n={n} rows, p={p} symptom columns")

# ---- domain-expertise-assumption thematic families (built from column NAMES only) ----
FAMILY = {}
def assign(fam, names):
    for nm in names:
        FAMILY[nm] = fam

assign('F1_dermatological', ['itching','skin_rash','nodal_skin_eruptions','dischromic _patches','bruising',
    'brittle_nails','pus_filled_pimples','blackheads','scurring','skin_peeling','silver_like_dusting',
    'small_dents_in_nails','inflammatory_nails','blister','red_sore_around_nose','yellow_crust_ooze',
    'red_spots_over_body','internal_itching'])
assign('F2_gastrointestinal', ['stomach_pain','acidity','ulcers_on_tongue','vomiting','indigestion',
    'constipation','abdominal_pain','diarrhoea','swelling_of_stomach','pain_during_bowel_movements',
    'pain_in_anal_region','bloody_stool','irritation_in_anus','passage_of_gases','belly_pain',
    'distention_of_abdomen','stomach_bleeding','nausea','loss_of_appetite'])
assign('F3_respiratory', ['continuous_sneezing','patches_in_throat','cough','breathlessness','phlegm',
    'throat_irritation','sinus_pressure','runny_nose','congestion','mucoid_sputum','rusty_sputum',
    'blood_in_sputum'])
assign('F4_musculoskeletal', ['joint_pain','muscle_wasting','back_pain','neck_pain','cramps','knee_pain',
    'hip_joint_pain','muscle_weakness','stiff_neck','swelling_joints','movement_stiffness','painful_walking',
    'muscle_pain','weakness_in_limbs'])
assign('F5_neuro_sensory', ['sunken_eyes','headache','pain_behind_the_eyes','blurred_and_distorted_vision',
    'redness_of_eyes','dizziness','spinning_movements','loss_of_balance','unsteadiness',
    'weakness_of_one_body_side','loss_of_smell','drying_and_tingling_lips','slurred_speech',
    'altered_sensorium','watering_from_eyes','lack_of_concentration','visual_disturbances','coma'])
assign('F6_constitutional', ['shivering','chills','fatigue','weight_gain','weight_loss','high_fever',
    'sweating','dehydration','mild_fever','swelled_lymph_nodes','malaise','obesity','toxic_look_(typhos)'])
assign('F7_hepatic', ['yellowish_skin','dark_urine','yellow_urine','yellowing_of_eyes','acute_liver_failure',
    'fluid_overload','receiving_blood_transfusion','receiving_unsterile_injections',
    'history_of_alcohol_consumption'])
assign('F8_urinary', ['burning_micturition','spotting_ urination','bladder_discomfort','foul_smell_of urine',
    'continuous_feel_of_urine','polyuria'])
assign('F9_endocrine', ['irregular_sugar_level','enlarged_thyroid','excessive_hunger','increased_appetite'])
assign('F10_cardiovascular', ['cold_hands_and_feets','chest_pain','fast_heart_rate','swollen_legs',
    'swollen_blood_vessels','puffy_face_and_eyes','swollen_extremeties','prominent_veins_on_calf',
    'palpitations'])
assign('F11_psychiatric', ['anxiety','mood_swings','restlessness','lethargy','depression','irritability'])
assign('F12_reproductive_exposure', ['extra_marital_contacts','abnormal_menstruation','family_history'])

# coverage check
missing = [c for c in feat_cols if c not in FAMILY]
extra = [c for c in FAMILY if c not in feat_cols]
print("columns with no family assigned:", missing)
print("family entries not matching a real column:", extra)
assert not missing, "coverage gap"

families = sorted(set(FAMILY.values()))
fam_idx = {fam: [i for i,c in enumerate(feat_cols) if FAMILY[c]==fam] for fam in families}
print("\nFamily sizes:")
for fam in families:
    print(f"  {fam:28s} {len(fam_idx[fam]):3d} symptoms")

# per-row: which families fire (>=1 member symptom present)?
fam_fire = np.zeros((n, len(families)), dtype=int)
for fi, fam in enumerate(families):
    idxs = fam_idx[fam]
    fam_fire[:, fi] = (mat[:, idxs].sum(axis=1) > 0).astype(int)

families_per_row = fam_fire.sum(axis=1)
print("\nFamilies firing per row: min/mean/max =", families_per_row.min(), round(families_per_row.mean(),2), families_per_row.max())
print("rows with >=2 families firing:", int((families_per_row>=2).sum()), "/", n)
print("rows with exactly 1 family firing:", int((families_per_row==1).sum()))
print("rows with 0 families firing:", int((families_per_row==0).sum()))

# family prevalence (how many of 42 rows have >=1 symptom from this family)
print("\nFamily prevalence across 42 rows (rows where family fires):")
for fi, fam in enumerate(families):
    print(f"  {fam:28s} {int(fam_fire[:,fi].sum()):3d} / {n}")

# symptom sparsity / singleton check
prevalence = mat.sum(axis=0)
print("\nSymptoms present in exactly 1 row:", int((prevalence==1).sum()), "/", p)
print("Symptoms present in 0 rows:", int((prevalence==0).sum()))
print("Symptoms present in >=5 rows:", int((prevalence>=5).sum()))

# statistical power check: pairwise symptom-symptom co-occurrence reliability at n=42
# (report only that most pairs have near-zero joint support -- do not fit a real clustering)
cooc_counts = mat.T @ mat  # p x p co-occurrence counts
offdiag = cooc_counts[np.triu_indices(p, k=1)]
print("\nPairwise symptom co-occurrence counts (off-diagonal), n=42:")
print("  fraction of symptom pairs with 0 co-occurrences:", round(float((offdiag==0).mean()), 3))
print("  fraction of symptom pairs with >=3 co-occurrences:", round(float((offdiag>=3).mean()), 3))
print("  max pairwise co-occurrence count:", int(offdiag.max()))

import json
out = {
    "n_rows": n, "n_symptom_cols": p,
    "family_sizes": {fam: len(fam_idx[fam]) for fam in families},
    "families_per_row": {"min": int(families_per_row.min()), "mean": float(families_per_row.mean()), "max": int(families_per_row.max())},
    "rows_with_ge2_families": int((families_per_row>=2).sum()),
    "rows_with_1_family": int((families_per_row==1).sum()),
    "rows_with_0_families": int((families_per_row==0).sum()),
    "family_prevalence": {fam: int(fam_fire[:,fi].sum()) for fi,fam in enumerate(families)},
    "singleton_symptom_count": int((prevalence==1).sum()),
    "zero_symptom_count": int((prevalence==0).sum()),
    "pairwise_zero_cooccurrence_fraction": float((offdiag==0).mean()),
    "max_pairwise_cooccurrence": int(offdiag.max())
}
with open('C:/Users/paulo/AppData/Local/Temp/claude/D--ORSYN/74119d36-99d9-4ad6-9d9d-ea4ae9843cb4/scratchpad/dt7_characterize.json','w') as f:
    json.dump(out, f, indent=2)
print("\nwrote scratchpad json")
EOF_MARKER = None
