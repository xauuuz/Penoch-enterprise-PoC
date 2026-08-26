/**
 * MILLING ADAPTER — candidates, simulated confirmation, longitudinal pipeline.
 * Same architectural boundary as Milestone 2, fresh domain logic:
 *   features -> events -> candidates -> SIMULATED human confirm -> computeState
 */
import { confirmCandidate } from '../../penoch/observations/confirmation.js';
import type { CandidateObservation, ConfirmedObservation } from '../../penoch/types/observations.js';
import type { ComputeStateResult } from '../../penoch/core/engine.js';
import { computeState } from '../../penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../penoch/core/ids.js';
import type { MatStruct } from './matfile.js';
import {
  extractRunFeatures,
  extractMillingEvidence,
  DEFAULT_MILLING_CONFIG,
  EVIDENCE_RULE_VERSION,
  type EvidenceEvent,
  type CheckpointTrace,
  type MillingConfig
} from './features.js';
import { prepareMillingDomain } from '../../../domains/manufacturing/milling-domain.js';

export const DEMO_NOW = '2026-02-10T08:00:00.000Z';
export const SIMULATED_REVIEWER = 'AUTO-CONFIRMED FOR DEMONSTRATION (simulated human review)';
const SOURCE_FILE = 'DATA_TEST2/mill.mat';

const TYPE_BY_KIND: Record<EvidenceEvent['kind'], string> = {
  wear_coherent_drift: 'wear_coherent_drift',
  wear_acceleration: 'wear_acceleration',
  efficiency_drift: 'efficiency_drift',
  process_instability: 'process_instability'
};

export function buildMillingCandidates(
  caseId: number,
  events: readonly EvidenceEvent[],
  now: string = DEMO_NOW
): CandidateObservation[] {
  return events.map((ev) => {
    const id = `cand_case${String(caseId).padStart(2, '0')}_r${String(ev.run).padStart(3, '0')}_${ev.kind.slice(0, 3)}`;
    const confidence =
      ev.kind === 'process_instability' ? 'MEDIUM' :
      ev.medianRatio >= 1.8 || ev.kind === 'wear_acceleration' ? 'HIGH' : 'MEDIUM';
    const statement =
      ev.kind === 'process_instability'
        ? `Process instability during run ${ev.run}: table and spindle vibration ratios diverged by ${ev.detail['gap']} (table ${ev.detail['vibTable']}, spindle ${ev.detail['vibSpindle']}).`
        : ev.kind === 'efficiency_drift'
          ? `Efficiency drift during run ${ev.run}: DC-current ratio ${ev.dcRatio} vs vibration ratio ${ev.detail['vibSpindleRatio']} while both elevated (gap ${ev.detail['gap']}).`
          : `Persistent wear evidence across ${ev.kChannels}/4 dynamic channels during runs ${Math.max(ev.run - 2, 1)}-${ev.run} (median ratio ${ev.medianRatio}, worst ${ev.worstChannel} ${ev.worstRatio}).`;
    return {
      id,
      systemId: `milling-case-${String(caseId).padStart(2, '0')}`,
      type: TYPE_BY_KIND[ev.kind],
      statement,
      polarity: 'NEGATIVE' as const,
      confidence: confidence as 'HIGH' | 'MEDIUM' | 'LOW',
      evidenceRefs: [{
        id: `ev_${id}`,
        sourceType: 'cmapss-mat-binary',
        sourceId: SOURCE_FILE,
        location: `case=${caseId};run=${ev.run}`,
        timestamp: now,
        metadata: {
          ruleVersion: EVIDENCE_RULE_VERSION, caseId, run: ev.run,
          kChannels: ev.kChannels, medianRatio: ev.medianRatio,
          worstChannel: ev.worstChannel ?? null, worstRatio: ev.worstRatio ?? null,
          dcRatio: ev.dcRatio ?? null, ratiosByChannel: ev.detail
        }
      }],
      createdAt: now,
      adapterVersion: 'milling-adapter-v1',
      status: 'PENDING' as const
    };
  });
}

export function simulateHumanConfirmation(
  candidates: readonly CandidateObservation[],
  now: string = DEMO_NOW
): ConfirmedObservation[] {
  return candidates.map((candidate) =>
    confirmCandidate(candidate, { confirmedBy: SIMULATED_REVIEWER, confirmedAt: now }).confirmed
  );
}


export interface MillingCheckpoint {
  readonly run: number;
  readonly trace: readonly CheckpointTrace[];
  readonly newCandidates: readonly CandidateObservation[];
  readonly confirmedTotal: number;
  readonly result: ComputeStateResult;
}

export interface MillingRun {
  readonly caseId: number;
  readonly systemId: string;
  readonly lastRun: number;
  readonly checkpoints: MillingCheckpoint[];
}

/** Progressive recomputation over one tool's life; leakage-gated per run. */
export function runMillingLongitudinal(
  caseRuns: readonly MatStruct[],
  caseId: number,
  cfg: MillingConfig = DEFAULT_MILLING_CONFIG,
  now: string = DEMO_NOW
): MillingRun {
  const features = extractRunFeatures(caseRuns);
  const domain = prepareMillingDomain();
  const lastRun = features.length ? features[features.length - 1].run : 0;
  const checkpoints: MillingCheckpoint[] = [];
  let prevSnapshot: ComputeStateResult['snapshot'] | null = null;
  let idx = 1;

  for (let run = cfg.baselineRuns + 1; run <= lastRun; run++) {
    const evidence = extractMillingEvidence(features, cfg, run);
    const candidates = buildMillingCandidates(caseId, evidence.events, now);
    const confirmed = simulateHumanConfirmation(candidates, now);
    const result = computeState({
      systemId: `milling-case-${String(caseId).padStart(2, '0')}`,
      domain,
      confirmedObservations: confirmed,
      previousSnapshot: prevSnapshot,
      now,
      generateId: createSequentialIdGenerator('snapshot', idx),
      changeIdGenerator: createSequentialIdGenerator('change', idx),
      candidateIdGenerator: createSequentialIdGenerator('decision', idx)
    });
    prevSnapshot = result.snapshot;
    const prevCount = checkpoints.at(-1)?.confirmedTotal ?? 0;
    checkpoints.push({
      run,
      trace: evidence.trace.filter((t) => t.run <= run),
      newCandidates: candidates.slice(prevCount),
      confirmedTotal: confirmed.length,
      result
    });
    idx++;
  }
  return { caseId, systemId: `milling-case-${String(caseId).padStart(2, '0')}`, lastRun, checkpoints };
}
