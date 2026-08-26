/** ALGAE ADAPTER — evidence events -> CandidateObservation */
import type { CandidateObservation, ConfidenceLevel, Polarity } from '../../penoch/types/observations.js';
import type { AlgaeEvidenceEvent } from './features.js';
import { ALGAE_ADAPTER_VERSION, ALGAE_EVIDENCE_RULE_VERSION } from './features.js';

function confidenceFor(ev: AlgaeEvidenceEvent): ConfidenceLevel {
  const a = Math.abs(ev.relChange);
  if (a >= 0.25 && ev.windowN >= 5) return 'HIGH';
  if (a >= 0.12) return 'MEDIUM';
  return 'LOW';
}

function polarityFor(kind: AlgaeEvidenceEvent['kind']): Polarity {
  switch (kind) {
    case 'biomass_growth':
    case 'nutrient_relief':
    case 'photo_recovery':
      return 'POSITIVE';
    default:
      return 'NEGATIVE';
  }
}

export function systemIdForRaceway(index: number): string {
  return `algae-rw${index}`;
}

export function buildAlgaeCandidates(
  racewayIndex: number,
  events: readonly AlgaeEvidenceEvent[],
  now: string,
  sourceFile: string = 'artifacts/algae-raw-export.json'
): CandidateObservation[] {
  const systemId = systemIdForRaceway(racewayIndex);
  return events.map((ev) => {
    const id =
      `cand_${systemId}_d${String(Math.round(ev.checkpointDay)).padStart(4, '0')}_` +
      `${ev.kind}`;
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
          sourceType: 'algae-raw-export',
          sourceId: sourceFile,
          location: `raceway=${racewayIndex};checkpointDay=${ev.checkpointDay};sample_t=${ev.sampleTimeNum}`,
          timestamp: now,
          metadata: {
            ruleVersion: ALGAE_EVIDENCE_RULE_VERSION,
            family: ev.family,
            checkpointDay: ev.checkpointDay,
            sampleTimeNum: ev.sampleTimeNum,
            staleDays: ev.staleDays,
            startValue: ev.startValue,
            endValue: ev.endValue,
            relChange: ev.relChange,
            windowN: ev.windowN,
            anomalyFlags: [...ev.anomalyFlags],
            sharedEnv: ev.family === 'environment'
          }
        }
      ],
      createdAt: now,
      adapterVersion: ALGAE_ADAPTER_VERSION,
      status: 'PENDING'
    };
    return candidate;
  });
}
