/** METROPT3 — events → CandidateObservation */
import type { CandidateObservation, Polarity } from '../../penoch/types/observations.js';
import type { MetroEvent } from './features.js';
import { METRO_ADAPTER_VERSION, METRO_EVIDENCE_RULE_VERSION, METROPT3_SYSTEM_ID } from './load.js';

function polarityFor(kind: MetroEvent['kind']): Polarity {
  if (kind === 'metro_structural_improvement') return 'POSITIVE';
  return 'NEGATIVE';
}

export function buildMetroCandidates(
  events: readonly MetroEvent[],
  now: string,
  sourceFile: string = 'DATA_TEST5/MetroPT3(AirCompressor).csv'
): CandidateObservation[] {
  return events.map((ev) => {
    const id = `cand_metro_b${String(ev.bucketIndex).padStart(6, '0')}_${ev.kind}`;
    return {
      id,
      systemId: METROPT3_SYSTEM_ID,
      type: ev.kind,
      statement: ev.statement,
      polarity: polarityFor(ev.kind),
      confidence: ev.kind === 'metro_context_notice' ? 'LOW' : 'MEDIUM',
      evidenceRefs: [
        {
          id: `ev_${id}`,
          sourceType: 'metropt3-csv',
          sourceId: sourceFile,
          location: `bucket=${ev.bucketIndex};tEnd=${ev.tEndSec}`,
          timestamp: now,
          metadata: {
            ruleVersion: METRO_EVIDENCE_RULE_VERSION,
            systemId: METROPT3_SYSTEM_ID,
            bucketIndex: ev.bucketIndex,
            tEndSec: ev.tEndSec,
            anomalyFlags: [...ev.anomalyFlags],
            layerCFree: true,
            ...ev.metadata
          }
        }
      ],
      createdAt: now,
      adapterVersion: METRO_ADAPTER_VERSION,
      status: 'PENDING'
    };
  });
}
