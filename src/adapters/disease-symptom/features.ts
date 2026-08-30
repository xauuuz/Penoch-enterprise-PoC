/**
 * DISEASE/SYMPTOM ADAPTER — single-checkpoint evidence engine (frozen params).
 *
 * Preregistration (artifacts/disease-symptom-preregistration.md §3/§4):
 *   12 families, each active iff >=1 member symptom present (no persistence
 *   gate -- there is exactly one instant per system, ever).
 *   Promotion: >= yMinFamilies families active -> one structural-finding
 *   event with all active families as contributors.
 *   Recovery is registered in the domain model for schema symmetry with
 *   every prior PENOCH domain, but is never emitted here: it requires a
 *   later checkpoint improving on an earlier one, and no system in this
 *   dataset ever has a second checkpoint (preregistration §0/§4).
 */
import { FAMILIES, familyForSymptom, type DiseaseSymptomRow, type FamilyId } from './load.js';

export const DISEASE_SYMPTOM_ADAPTER_VERSION = 'disease-symptom-adapter-v1';
export const DISEASE_SYMPTOM_EVIDENCE_RULE_VERSION = 'disease-symptom-evidence-rules-v1';

export interface DiseaseSymptomParams {
  readonly yMinFamilies: number;
}

export const DEFAULT_DISEASE_SYMPTOM_PARAMS: DiseaseSymptomParams = { yMinFamilies: 2 };

export interface FamilyActivation {
  readonly familyId: FamilyId;
  readonly active: boolean;
  readonly memberSymptomsPresent: readonly string[];
}

export interface RowEvidence {
  readonly systemId: string;
  readonly activations: readonly FamilyActivation[];
  readonly activeFamilies: readonly FamilyId[];
}

export function buildRowEvidence(row: DiseaseSymptomRow): RowEvidence {
  const bySymptom = new Map<FamilyId, string[]>();
  for (const fam of FAMILIES) bySymptom.set(fam, []);
  for (const symptom of row.symptomsPresent) {
    const fam = familyForSymptom(symptom);
    if (fam) bySymptom.get(fam)!.push(symptom);
  }
  const activations: FamilyActivation[] = FAMILIES.map((fam) => {
    const members = bySymptom.get(fam)!;
    return { familyId: fam, active: members.length > 0, memberSymptomsPresent: members };
  });
  return {
    systemId: row.systemId,
    activations,
    activeFamilies: activations.filter((a) => a.active).map((a) => a.familyId)
  };
}

export type EventKind = 'disease_symptom_structural_finding';

export interface DiseaseSymptomEvent {
  readonly systemId: string;
  readonly kind: EventKind;
  readonly statement: string;
  readonly contributors: readonly FamilyId[];
  readonly metadata: Record<string, unknown>;
}

/** At most one event per system: this is a single-checkpoint dataset, so there is no
 * "day" or repeat evaluation to accumulate across -- either the one instant clears
 * the cross-family bar or it does not. */
export function evaluateRow(
  evidence: RowEvidence,
  params: DiseaseSymptomParams = DEFAULT_DISEASE_SYMPTOM_PARAMS
): DiseaseSymptomEvent[] {
  if (evidence.activeFamilies.length < params.yMinFamilies) return [];
  return [{
    systemId: evidence.systemId,
    kind: 'disease_symptom_structural_finding',
    statement:
      `Cross-family structural finding promoted (${evidence.activeFamilies.join('+')}): ` +
      `${evidence.activeFamilies.length} of 12 preregistered symptom families showed >=1 present ` +
      `symptom at this system's single observed instant.`,
    contributors: evidence.activeFamilies,
    metadata: {
      activationDetail: Object.fromEntries(
        evidence.activations.map((a) => [a.familyId, a.memberSymptomsPresent])
      )
    }
  }];
}

export function buildRowEvents(
  row: DiseaseSymptomRow,
  params: DiseaseSymptomParams = DEFAULT_DISEASE_SYMPTOM_PARAMS
): { evidence: RowEvidence; events: DiseaseSymptomEvent[] } {
  const evidence = buildRowEvidence(row);
  const events = evaluateRow(evidence, params);
  return { evidence, events };
}
