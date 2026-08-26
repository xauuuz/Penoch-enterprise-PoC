/**
 * ALGAE ADAPTER — longitudinal pipeline (fourth-domain v1).
 * Daily (stride) causal checkpoints; simulated human confirmation; frozen core.
 */
import { confirmCandidate } from '../../penoch/observations/confirmation.js';
import type { CandidateObservation, ConfirmedObservation } from '../../penoch/types/observations.js';
import type { ComputeStateResult } from '../../penoch/core/engine.js';
import { computeState } from '../../penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../penoch/core/ids.js';
import type { ValidatedDomainBranded } from '../../penoch/types/domain.js';
import { prepareAlgaeDomain } from '../../../domains/algae/algae-domain.js';
import {
  loadAlgaeRaw,
  type AlgaeRawExport,
  type RacewayRaw
} from './load.js';
import {
  DEFAULT_ALGAE_EVIDENCE_CONFIG,
  checkpointDays,
  extractEvidenceAtDay,
  type AlgaeEvidenceConfig,
  type AlgaeEvidenceEvent,
  type CheckpointAsOf
} from './features.js';
import { buildAlgaeCandidates, systemIdForRaceway } from './candidates.js';

export const DEMO_NOW = '2026-01-15T09:00:00.000Z';
export const SIMULATED_REVIEWER = 'AUTO-CONFIRMED FOR DEMONSTRATION (simulated human review)';

export function simulateHumanConfirmation(
  candidates: readonly CandidateObservation[],
  now: string = DEMO_NOW
): ReadonlyArray<{ candidate: CandidateObservation; confirmed: ConfirmedObservation }> {
  return candidates.map((candidate) =>
    confirmCandidate(candidate, { confirmedBy: SIMULATED_REVIEWER, confirmedAt: now })
  );
}

export interface AlgaeCheckpoint {
  readonly day: number;
  readonly asOf: CheckpointAsOf;
  readonly newEvents: readonly AlgaeEvidenceEvent[];
  readonly newCandidates: readonly CandidateObservation[];
  readonly confirmedTotal: number;
  readonly result: ComputeStateResult;
}

export interface AlgaeLongitudinalRun {
  readonly racewayIndex: number;
  readonly systemId: string;
  readonly domain: ValidatedDomainBranded;
  readonly checkpoints: readonly AlgaeCheckpoint[];
  readonly allEvents: readonly AlgaeEvidenceEvent[];
}

export function runAlgaeRaceway(
  data: AlgaeRawExport,
  racewayIndex: number,
  cfg: AlgaeEvidenceConfig = DEFAULT_ALGAE_EVIDENCE_CONFIG,
  now: string = DEMO_NOW
): AlgaeLongitudinalRun {
  const raceway: RacewayRaw = data.raceways[racewayIndex]!;
  if (!raceway) throw new Error(`missing raceway ${racewayIndex}`);
  const domain = prepareAlgaeDomain();
  const systemId = systemIdForRaceway(racewayIndex);
  const days = checkpointDays(cfg);

  const checkpoints: AlgaeCheckpoint[] = [];
  const allEvents: AlgaeEvidenceEvent[] = [];
  let prevSnapshot: ComputeStateResult['snapshot'] | null = null;
  let snapshotIdx = 1;
  const confirmedAccum: ConfirmedObservation[] = [];

  for (const day of days) {
    const { events, asOf } = extractEvidenceAtDay(
      raceway,
      data.sharedEnvironment,
      day,
      allEvents,
      cfg
    );
    for (const e of events) allEvents.push(e);

    const newCandidates = buildAlgaeCandidates(racewayIndex, events, now);
    const pairs = simulateHumanConfirmation(newCandidates, now);
    for (const p of pairs) confirmedAccum.push(p.confirmed);

    const result = computeState({
      systemId,
      domain,
      confirmedObservations: confirmedAccum,
      previousSnapshot: prevSnapshot,
      now,
      generateId: createSequentialIdGenerator('snapshot', snapshotIdx),
      changeIdGenerator: createSequentialIdGenerator('change', snapshotIdx),
      candidateIdGenerator: createSequentialIdGenerator('decision', snapshotIdx)
    });
    prevSnapshot = result.snapshot;
    snapshotIdx++;

    checkpoints.push({
      day,
      asOf,
      newEvents: events,
      newCandidates,
      confirmedTotal: confirmedAccum.length,
      result
    });
  }

  return { racewayIndex, systemId, domain, checkpoints, allEvents };
}

export function runAllRaceways(
  path?: string,
  cfg: AlgaeEvidenceConfig = DEFAULT_ALGAE_EVIDENCE_CONFIG,
  now: string = DEMO_NOW
): AlgaeLongitudinalRun[] {
  const data = loadAlgaeRaw(path);
  return [0, 1, 2].map((i) => runAlgaeRaceway(data, i, cfg, now));
}

export { loadAlgaeRaw, systemIdForRaceway, DEFAULT_ALGAE_EVIDENCE_CONFIG, prepareAlgaeDomain };
