/** PMV3 ADAPTER — events -> CandidateObservation */
import type { CandidateObservation, ConfidenceLevel, Polarity } from '../../penoch/types/observations.js';
import type { Pmv3Event } from './features.js';
import { PMV3_ADAPTER_VERSION, PMV3_EVIDENCE_RULE_VERSION } from './features.js';
import { systemIdForMachine } from './load.js';

function polarityFor(kind: Pmv3Event['kind']): Polarity {
  return kind === 'pmv3_structural_recovery' ? 'POSITIVE' : 'NEGATIVE';
}

/** Preregistration §3: HIGH if >=3 channels contributed, else MEDIUM (contributors
 * are always >=2 by the promotion-gate construction). The core's existing
 * CONFIDENCE_MULTIPLIERS mechanism then scales the domain's single configured
 * +/-15 step -- no domain-side hand-tiering of the delta is introduced. */
function confidenceFor(ev: Pmv3Event): ConfidenceLevel {
  return ev.contributors.length >= 3 ? 'HIGH' : 'MEDIUM';
}

export function buildPmv3Candidates(
  events: readonly Pmv3Event[],
  now: string,
  sourceFile: string = 'DATA_TEST9/predictive_maintenance_v3.csv'
): CandidateObservation[] {
  return events.map((ev) => {
    const systemId = systemIdForMachine(ev.machineId);
    const id = `cand_${systemId}_t${String(ev.tickIndex).padStart(5, '0')}_${ev.kind}`;
    const candidate: CandidateObservation = {
      id,
      systemId,
      type: ev.kind,
      statement: ev.statement,
      polarity: polarityFor(ev.kind),
      confidence: confidenceFor(ev),
      evidenceRefs: [
        {
          id: `ev_${id}`,
          sourceType: 'pmv3-telemetry',
          sourceId: sourceFile,
          location: `machineId=${ev.machineId};tickIndex=${ev.tickIndex};timestamp=${ev.timestamp}`,
          timestamp: now,
          metadata: {
            ruleVersion: PMV3_EVIDENCE_RULE_VERSION,
            systemId,
            machineId: ev.machineId,
            tickIndex: ev.tickIndex,
            eventTimestamp: ev.timestamp,
            contributors: [...ev.contributors],
            evalOnlyFree: true,
            ...ev.metadata
          }
        }
      ],
      createdAt: now,
      adapterVersion: PMV3_ADAPTER_VERSION,
      status: 'PENDING'
    };
    return candidate;
  });
}
