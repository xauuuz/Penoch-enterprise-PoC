/** DISEASE/SYMPTOM ADAPTER — events -> CandidateObservation */
import type { CandidateObservation, Polarity } from '../../penoch/types/observations.js';
import type { DiseaseSymptomEvent } from './features.js';
import { DISEASE_SYMPTOM_ADAPTER_VERSION, DISEASE_SYMPTOM_EVIDENCE_RULE_VERSION } from './features.js';

function polarityFor(_kind: DiseaseSymptomEvent['kind']): Polarity {
  return 'NEGATIVE';
}

export function buildDiseaseSymptomCandidates(
  events: readonly DiseaseSymptomEvent[],
  now: string,
  sourceFile: string = 'DATA_TEST7/Testing.csv'
): CandidateObservation[] {
  return events.map((ev) => {
    const id = `cand_${ev.systemId}_${ev.kind}`;
    const candidate: CandidateObservation = {
      id,
      systemId: ev.systemId,
      type: ev.kind,
      statement: ev.statement,
      polarity: polarityFor(ev.kind),
      confidence: 'MEDIUM',
      evidenceRefs: [
        {
          id: `ev_${id}`,
          sourceType: 'disease-symptom-features',
          sourceId: sourceFile,
          location: `systemId=${ev.systemId}`,
          timestamp: now,
          metadata: {
            ruleVersion: DISEASE_SYMPTOM_EVIDENCE_RULE_VERSION,
            systemId: ev.systemId,
            contributors: [...ev.contributors],
            evalOnlyFree: true,
            ...ev.metadata
          }
        }
      ],
      createdAt: now,
      adapterVersion: DISEASE_SYMPTOM_ADAPTER_VERSION,
      status: 'PENDING'
    };
    return candidate;
  });
}
