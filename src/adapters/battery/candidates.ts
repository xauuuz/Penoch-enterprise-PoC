/** BATTERY ADAPTER — events → CandidateObservation */
import type { CandidateObservation, Polarity } from '../../penoch/types/observations.js';
import type { BatteryEvent } from './features.js';
import { BATTERY_ADAPTER_VERSION, BATTERY_EVIDENCE_RULE_VERSION, RW9_SYSTEM_ID } from './features.js';

function polarityFor(kind: BatteryEvent['kind']): Polarity {
  return kind === 'battery_structural_improvement' ? 'POSITIVE' : 'NEGATIVE';
}

export function buildBatteryCandidates(
  events: readonly BatteryEvent[],
  now: string,
  sourceFile: string = 'DATA_TEST4/RW9_steps.csv'
): CandidateObservation[] {
  return events.map((ev) => {
    const id = `cand_rw9_d${String(ev.dayIndex).padStart(4, '0')}_${ev.kind}`;
    const candidate: CandidateObservation = {
      id,
      systemId: RW9_SYSTEM_ID,
      type: ev.kind,
      statement: ev.statement,
      polarity: polarityFor(ev.kind),
      // Confidence is HIGH only by construction of the Y gate (2-family span).
      confidence: ev.kind === 'battery_context_notice' ? 'LOW' : 'MEDIUM',
      evidenceRefs: [
        {
          id: `ev_${id}`,
          sourceType: 'rw9-steps-csv',
          sourceId: sourceFile,
          location: `protocolDay=${ev.dayIndex}`,
          timestamp: now,
          metadata: {
            ruleVersion: BATTERY_EVIDENCE_RULE_VERSION,
            systemId: RW9_SYSTEM_ID,
            dayIndex: ev.dayIndex,
            anomalyFlags: [...ev.anomalyFlags],
            evalOnlyFree: true,
            ...ev.metadata
          }
        }
      ],
      createdAt: now,
      adapterVersion: BATTERY_ADAPTER_VERSION,
      status: 'PENDING'
    };
    return candidate;
  });
}
