/**
 * MANUFACTURING ADAPTER — evidence -> CandidateObservation (Milestone 2).
 *
 * Every candidate is specific, interpretable, and traceable: unit, cycle
 * window, cohort composition, k-of-12 coherence, median z, worst sensor, rule
 * version — all embedded in statement + structured evidence metadata.
 * Candidates NEVER touch canonical state; confirmation happens later.
 */
import type {
  CandidateObservation,
  ConfidenceLevel,
  Polarity
} from '../../penoch/types/observations.js';
import type { EvidenceEvent } from './features.js';
import { EVIDENCE_RULE_VERSION } from './features.js';
import { COHORT_RISING, COHORT_FALLING } from '../../../domains/manufacturing/cmapss-fd001-domain.js';

const COHORT_SIZE = COHORT_RISING.length + COHORT_FALLING.length;

export function confidenceForEvent(ev: EvidenceEvent): ConfidenceLevel {
  if (ev.medZ >= 1.5 && ev.kSensors >= 10) return 'HIGH';
  if (ev.medZ >= 1.25 && ev.kSensors >= 9) return 'MEDIUM';
  return 'LOW';
}

function typeForEvent(ev: EvidenceEvent): string {
  return ev.kind === 'acceleration' ? 'sensor_cohort_acceleration' : 'sensor_cohort_drift';
}

/**
 * Deterministic candidate construction. `now` is injected by the caller so
 * repeated runs are byte-identical.
 */
export function buildCandidates(
  unit: number,
  events: readonly EvidenceEvent[],
  now: string,
  sourceFile: string = 'DATA_TEST/train_FD001.txt',
  ruleVersion: string = EVIDENCE_RULE_VERSION
): CandidateObservation[] {
  return events.map((ev) => {
    const kindTag = ev.kind === 'acceleration' ? 'A' : 'D';
    const id = `cand_u${String(unit).padStart(3, '0')}_c${String(ev.cycle).padStart(4, '0')}_${kindTag}`;
    const confidence = confidenceForEvent(ev);
    const polarity: Polarity = 'NEGATIVE';
    const tier =
      ev.kind === 'acceleration'
        ? 'strong cohort acceleration (median z >= 2.0)'
        : 'persistent cohort drift';
    const statement =
      `Persistent deterioration detected across ${ev.kSensors}/${COHORT_SIZE} baseline-referenced ` +
      `cohort sensors (median z=${ev.medZ.toFixed(2)}; worst ${ev.worst.sensorId} z=${ev.worst.z.toFixed(2)}) ` +
      `during cycles ${ev.windowStart}-${ev.windowEnd}: ${tier}.`;

    const candidate: CandidateObservation = {
      id,
      systemId: `cmapss-fd001-u${String(unit).padStart(3, '0')}`,
      type: typeForEvent(ev),
      statement,
      polarity,
      confidence,
      evidenceRefs: [
        {
          id: `ev_${id}`,
          sourceType: 'cmapss-train-text',
          sourceId: sourceFile,
          location: `unit=${unit};cycles=${ev.windowStart}-${ev.windowEnd}`,
          timestamp: now,
          metadata: {
            ruleVersion,
            engineUnit: unit,
            evaluationCycle: ev.cycle,
            cycleWindowStart: ev.windowStart,
            cycleWindowEnd: ev.windowEnd,
            cohortSize: COHORT_SIZE,
            kSensors: ev.kSensors,
            medZ: ev.medZ,
            worstSensor: ev.worst.sensorId,
            worstZ: ev.worst.z,
            zBySensor: ev.zBySensor,
            cohortRising: [...COHORT_RISING],
            cohortFalling: [...COHORT_FALLING]
          }
        }
      ],
      createdAt: now,
      adapterVersion: 'cmapss-adapter-v1',
      status: 'PENDING'
    };
    return candidate;
  });
}
