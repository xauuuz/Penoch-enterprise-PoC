/**
 * DISEASE/SYMPTOM ADAPTER (DATA_TEST7) — loader + firewall.
 *
 * Reads ONLY the 132 symptom columns of the single source file. The final
 * column of that file is the sole outcome/ground-truth field for this
 * dataset and is never read, stored, or referenced by this module or by
 * any other file in this adapter -- it is opened exclusively by evaluation
 * tooling, after the frozen run + hash exist. See the firewall test suite
 * for a static grep assertion of this property.
 *
 * Preregistration: artifacts/disease-symptom-preregistration.md (§0-§5).
 * Each row is an independent system with exactly one checkpoint -- there is
 * no chronology and no second observation of any system (§0, §2).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_DATA_PATH = join(process.cwd(), 'DATA_TEST7', 'Testing.csv');
export const N_SYMPTOM_COLUMNS = 132;

export type FamilyId =
  | 'F1_dermatological' | 'F2_gastrointestinal' | 'F3_respiratory' | 'F4_musculoskeletal'
  | 'F5_neuro_sensory' | 'F6_constitutional' | 'F7_hepatic' | 'F8_urinary'
  | 'F9_endocrine' | 'F10_cardiovascular' | 'F11_psychiatric' | 'F12_reproductive_exposure';

export const FAMILIES: readonly FamilyId[] = [
  'F1_dermatological', 'F2_gastrointestinal', 'F3_respiratory', 'F4_musculoskeletal',
  'F5_neuro_sensory', 'F6_constitutional', 'F7_hepatic', 'F8_urinary',
  'F9_endocrine', 'F10_cardiovascular', 'F11_psychiatric', 'F12_reproductive_exposure'
];

/** Domain-expertise-assumption grouping from symptom NAMES only (CHARACTERIZE §5). */
const FAMILY_MEMBERS: Record<FamilyId, readonly string[]> = {
  F1_dermatological: ['itching', 'skin_rash', 'nodal_skin_eruptions', 'dischromic _patches', 'bruising',
    'brittle_nails', 'pus_filled_pimples', 'blackheads', 'scurring', 'skin_peeling', 'silver_like_dusting',
    'small_dents_in_nails', 'inflammatory_nails', 'blister', 'red_sore_around_nose', 'yellow_crust_ooze',
    'red_spots_over_body', 'internal_itching'],
  F2_gastrointestinal: ['stomach_pain', 'acidity', 'ulcers_on_tongue', 'vomiting', 'indigestion',
    'constipation', 'abdominal_pain', 'diarrhoea', 'swelling_of_stomach', 'pain_during_bowel_movements',
    'pain_in_anal_region', 'bloody_stool', 'irritation_in_anus', 'passage_of_gases', 'belly_pain',
    'distention_of_abdomen', 'stomach_bleeding', 'nausea', 'loss_of_appetite'],
  F3_respiratory: ['continuous_sneezing', 'patches_in_throat', 'cough', 'breathlessness', 'phlegm',
    'throat_irritation', 'sinus_pressure', 'runny_nose', 'congestion', 'mucoid_sputum', 'rusty_sputum',
    'blood_in_sputum'],
  F4_musculoskeletal: ['joint_pain', 'muscle_wasting', 'back_pain', 'neck_pain', 'cramps', 'knee_pain',
    'hip_joint_pain', 'muscle_weakness', 'stiff_neck', 'swelling_joints', 'movement_stiffness',
    'painful_walking', 'muscle_pain', 'weakness_in_limbs'],
  F5_neuro_sensory: ['sunken_eyes', 'headache', 'pain_behind_the_eyes', 'blurred_and_distorted_vision',
    'redness_of_eyes', 'dizziness', 'spinning_movements', 'loss_of_balance', 'unsteadiness',
    'weakness_of_one_body_side', 'loss_of_smell', 'drying_and_tingling_lips', 'slurred_speech',
    'altered_sensorium', 'watering_from_eyes', 'lack_of_concentration', 'visual_disturbances', 'coma'],
  F6_constitutional: ['shivering', 'chills', 'fatigue', 'weight_gain', 'weight_loss', 'high_fever',
    'sweating', 'dehydration', 'mild_fever', 'swelled_lymph_nodes', 'malaise', 'obesity', 'toxic_look_(typhos)'],
  F7_hepatic: ['yellowish_skin', 'dark_urine', 'yellow_urine', 'yellowing_of_eyes', 'acute_liver_failure',
    'fluid_overload', 'receiving_blood_transfusion', 'receiving_unsterile_injections',
    'history_of_alcohol_consumption'],
  F8_urinary: ['burning_micturition', 'spotting_ urination', 'bladder_discomfort', 'foul_smell_of urine',
    'continuous_feel_of_urine', 'polyuria'],
  F9_endocrine: ['irregular_sugar_level', 'enlarged_thyroid', 'excessive_hunger', 'increased_appetite'],
  F10_cardiovascular: ['cold_hands_and_feets', 'chest_pain', 'fast_heart_rate', 'swollen_legs',
    'swollen_blood_vessels', 'puffy_face_and_eyes', 'swollen_extremeties', 'prominent_veins_on_calf',
    'palpitations'],
  F11_psychiatric: ['anxiety', 'mood_swings', 'restlessness', 'lethargy', 'depression', 'irritability'],
  F12_reproductive_exposure: ['extra_marital_contacts', 'abnormal_menstruation', 'family_history']
};

const FAMILY_OF = new Map<string, FamilyId>();
for (const fam of FAMILIES) for (const name of FAMILY_MEMBERS[fam]) FAMILY_OF.set(name, fam);

export interface DiseaseSymptomRow {
  readonly systemId: string;
  readonly rowIndex: number;
  readonly symptomsPresent: ReadonlySet<string>;
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Loads DATA_TEST7's 132 symptom columns only. The file's final column is
 * sliced off and discarded before any value is read; it is never assigned
 * to a variable, logged, or returned by this function.
 */
export function loadDiseaseSymptomRows(path: string = DEFAULT_DATA_PATH): DiseaseSymptomRow[] {
  const text = stripBom(readFileSync(path, 'utf8'));
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const header = lines[0]!.split(',').slice(0, N_SYMPTOM_COLUMNS);

  const missing = header.filter((name) => !FAMILY_OF.has(name));
  if (missing.length > 0) {
    throw new Error(`disease-symptom loader: unmapped symptom column(s): ${missing.join(', ')}`);
  }

  const rows: DiseaseSymptomRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i]!.split(',').slice(0, N_SYMPTOM_COLUMNS);
    const present = new Set<string>();
    for (let c = 0; c < N_SYMPTOM_COLUMNS; c++) {
      if (cols[c] === '1') present.add(header[c]!);
    }
    rows.push({
      systemId: `disease-symptom-r${String(i).padStart(2, '0')}`,
      rowIndex: i,
      symptomsPresent: present
    });
  }
  return rows;
}

export function familyForSymptom(name: string): FamilyId | undefined {
  return FAMILY_OF.get(name);
}
