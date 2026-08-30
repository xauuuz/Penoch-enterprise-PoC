/** AZURE PDM ADAPTER — events -> CandidateObservation */
import type { CandidateObservation, Polarity } from '../../penoch/types/observations.js';
import type { AzurePdmEvent } from './features.js';
import { AZURE_PDM_ADAPTER_VERSION, AZURE_PDM_EVIDENCE_RULE_VERSION } from './features.js';

export function systemIdForMachine(machineId: number): string {
  return `azure-pdm-m${String(machineId).padStart(3, '0')}`;
}

function polarityFor(kind: AzurePdmEvent['kind']): Polarity {
  return kind === 'azure_pdm_structural_recovery' ? 'POSITIVE' : 'NEGATIVE';
}

export function buildAzurePdmCandidates(
  events: readonly AzurePdmEvent[],
  now: string,
  sourceFile: string = 'DATA_TEST6/PdM_telemetry.csv'
): CandidateObservation[] {
  return events.map((ev) => {
    const systemId = systemIdForMachine(ev.machineId);
    const id = `cand_${systemId}_d${String(ev.dayIndex).padStart(3, '0')}_${ev.kind}`;
    const candidate: CandidateObservation = {
      id,
      systemId,
      type: ev.kind,
      statement: ev.statement,
      polarity: polarityFor(ev.kind),
      // Confidence is HIGH only by construction of the cross-family gate.
      confidence: 'MEDIUM',
      evidenceRefs: [
        {
          id: `ev_${id}`,
          sourceType: 'azure-pdm-telemetry-errors',
          sourceId: sourceFile,
          location: `machineId=${ev.machineId};dayIndex=${ev.dayIndex}`,
          timestamp: now,
          metadata: {
            ruleVersion: AZURE_PDM_EVIDENCE_RULE_VERSION,
            systemId,
            machineId: ev.machineId,
            dayIndex: ev.dayIndex,
            contributors: [...ev.contributors],
            evalOnlyFree: true,
            ...ev.metadata
          }
        }
      ],
      createdAt: now,
      adapterVersion: AZURE_PDM_ADAPTER_VERSION,
      status: 'PENDING'
    };
    return candidate;
  });
}
