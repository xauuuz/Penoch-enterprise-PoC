/**
 * VISUAL LAB — run service.
 *
 * Executes an existing pipeline in one of two clearly separated modes:
 *
 *   BENCHMARK  the shipped pipeline exactly as it ships, with its simulated
 *              auto-confirmation. Human review NEVER alters this run.
 *   HUMAN      a separate replay in which ONLY human-CONFIRMED observations
 *              are confirmed and handed to the engine. Produced as a distinct
 *              run object; it never overwrites the benchmark.
 *
 * Both modes call the same frozen core through the same driver and apply the
 * same post-confirmation adapter policy, so the only variable between them is
 * which observations a human accepted.
 */
import { confirmCandidate } from '../../src/penoch/observations/confirmation.js';
import type { CandidateObservation } from '../../src/penoch/types/observations.js';
import type { LabRun, EvidenceReviewRecord, RunMode } from '../shared/types.js';
import type { LabDatasetBridge, LabPipeline, PipelineRun } from './bridge/types.js';
import { normalizeRun } from './bridge/normalize.js';
import { driveCheckpoints, type CheckpointPlan } from './bridge/drive.js';
import { UNMAPPED_REFUSAL } from './bridge/user.js';
import { millingCandidatePlan } from './bridge/milling.js';
import { cmapssCandidatePlan } from './bridge/cmapss.js';
import { algaeCandidatePlan } from './bridge/algae.js';
import { latestEvidenceJudgments } from './store.js';

export class RunRefusal extends Error {
  readonly status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.name = 'RunRefusal';
    this.status = status;
  }
}

/** Human-Run replays confirm with the real reviewer's identity, never a label. */
const HUMAN_RUN_CLOCK = '2026-03-01T00:00:00.000Z';

export interface RunCacheEntry {
  readonly labRun: LabRun;
  readonly pipelineRun: PipelineRun;
  readonly pipeline: LabPipeline;
}

const cache = new Map<string, RunCacheEntry>();

export function runKeyFor(datasetId: string, systemId: string, pipelineId: string, mode: RunMode, salt = ''): string {
  return `${datasetId}|${systemId}|${pipelineId}|${mode}${salt ? `|${salt}` : ''}`;
}

export function getCachedRun(runKey: string): RunCacheEntry | null {
  return cache.get(runKey) ?? null;
}

function resolvePipeline(bridge: LabDatasetBridge, pipelineId: string): LabPipeline {
  if (bridge.summary.adapterStatus === 'UNMAPPED') {
    throw new RunRefusal(UNMAPPED_REFUSAL);
  }
  const pipeline = bridge.pipeline(pipelineId);
  if (!pipeline) {
    throw new RunRefusal(
      `Pipeline '${pipelineId}' is not available for dataset '${bridge.summary.id}'.`,
      404
    );
  }
  return pipeline;
}

export function executeBenchmark(
  bridge: LabDatasetBridge,
  systemId: string,
  pipelineId: string
): RunCacheEntry {
  const pipeline = resolvePipeline(bridge, pipelineId);
  const runKey = runKeyFor(bridge.summary.id, systemId, pipelineId, 'BENCHMARK');
  const cached = cache.get(runKey);
  if (cached) return cached;

  const pipelineRun = pipeline.run(systemId);
  const labRun = normalizeRun({
    runKey,
    mode: 'BENCHMARK',
    datasetId: bridge.summary.id,
    pipeline,
    run: pipelineRun,
    humanRunNote: null
  });
  const entry: RunCacheEntry = { labRun, pipelineRun, pipeline };
  cache.set(runKey, entry);
  return entry;
}

/** Cumulative candidate plan for a Human-Run replay, per built-in adapter. */
function candidatePlanFor(
  datasetId: string,
  pipelineId: string,
  systemId: string
): { chronology: number; candidates: readonly CandidateObservation[] }[] {
  if (datasetId === 'milling') return millingCandidatePlan(pipelineId, systemId);
  if (datasetId === 'cmapss') return cmapssCandidatePlan(systemId);
  if (datasetId === 'algae') return algaeCandidatePlan(systemId);
  throw new RunRefusal(`No Human-Run replay is defined for dataset '${datasetId}'.`);
}

export interface HumanRunResult {
  readonly entry: RunCacheEntry;
  readonly confirmedCount: number;
  readonly rejectedCount: number;
  readonly unsureCount: number;
  readonly unreviewedCount: number;
}

/**
 * Replays the pipeline under human confirmation.
 *
 * Coverage rule (deliberate, stated, not silently defaulted): every candidate
 * observation the pipeline surfaces must carry an explicit human judgment.
 * Anything else would mean inventing a judgment the reviewer never made.
 * UNSURE is an explicit judgment and means "do not confirm" — it is excluded
 * from the engine and reported separately from a rejection.
 */
export function executeHumanRun(
  bridge: LabDatasetBridge,
  systemId: string,
  pipelineId: string,
  reviews: readonly EvidenceReviewRecord[],
  actor: string
): HumanRunResult {
  const pipeline = resolvePipeline(bridge, pipelineId);
  if (!pipeline.humanRun.available) {
    throw new RunRefusal(pipeline.humanRun.reason ?? 'Human-Run Mode is not available for this pipeline.');
  }

  const datasetId = bridge.summary.id;
  const entries = candidatePlanFor(datasetId, pipelineId, systemId);
  const judgments = latestEvidenceJudgments(reviews, datasetId, systemId, pipelineId);

  const allIds = new Set<string>();
  for (const e of entries) for (const c of e.candidates) allIds.add(c.id);

  const unreviewed = [...allIds].filter((id) => !judgments.has(id));
  if (unreviewed.length > 0) {
    throw new RunRefusal(
      `Human-Run Mode needs a judgment for every candidate observation this pipeline surfaces. ` +
        `${unreviewed.length} of ${allIds.size} are still unreviewed. Defaulting them would invent a ` +
        `judgment the reviewer never made.`
    );
  }

  let confirmedCount = 0;
  let rejectedCount = 0;
  let unsureCount = 0;
  for (const id of allIds) {
    const j = judgments.get(id)!.judgment;
    if (j === 'CONFIRM') confirmedCount++;
    else if (j === 'REJECT') rejectedCount++;
    else unsureCount++;
  }

  const plans: CheckpointPlan[] = entries.map((e) => {
    const kept = e.candidates.filter((c) => judgments.get(c.id)!.judgment === 'CONFIRM');
    return {
      chronology: e.chronology,
      candidates: e.candidates,
      confirmed: kept.map(
        (c) => confirmCandidate(c, { confirmedBy: actor, confirmedAt: HUMAN_RUN_CLOCK }).confirmed
      )
    };
  });

  const benchmark = executeBenchmark(bridge, systemId, pipelineId).pipelineRun;
  const pipelineRun = driveCheckpoints({
    systemId,
    domain: benchmark.domain,
    plans,
    policy: pipeline.policy,
    now: HUMAN_RUN_CLOCK,
    chronologyUnit: benchmark.chronologyUnit,
    adapterVersion: benchmark.adapterVersion,
    policyNote: benchmark.policyNote
  });

  const salt = `${confirmedCount}c-${rejectedCount}r-${unsureCount}u`;
  const runKey = runKeyFor(datasetId, systemId, pipelineId, 'HUMAN', salt);
  const labRun = normalizeRun({
    runKey,
    mode: 'HUMAN',
    datasetId,
    pipeline,
    run: pipelineRun,
    humanRunNote:
      `Human-reviewed replay by '${actor}'. ${confirmedCount} confirmed, ${rejectedCount} rejected, ` +
      `${unsureCount} marked unsure (unsure observations are excluded from the engine). The benchmark ` +
      'run is unchanged and remains available for comparison.'
  });
  const entry: RunCacheEntry = { labRun, pipelineRun, pipeline };
  cache.set(runKey, entry);
  return { entry, confirmedCount, rejectedCount, unsureCount, unreviewedCount: 0 };
}

/** Human-Run readiness, for the UI to explain itself before the button is used. */
export interface HumanRunReadiness {
  readonly available: boolean;
  readonly reason: string | null;
  readonly totalObservations: number;
  readonly reviewed: number;
  readonly confirmed: number;
  readonly rejected: number;
  readonly unsure: number;
}

export function humanRunReadiness(
  bridge: LabDatasetBridge,
  systemId: string,
  pipelineId: string,
  reviews: readonly EvidenceReviewRecord[]
): HumanRunReadiness {
  const empty = { totalObservations: 0, reviewed: 0, confirmed: 0, rejected: 0, unsure: 0 };
  if (bridge.summary.adapterStatus === 'UNMAPPED') {
    return { available: false, reason: UNMAPPED_REFUSAL, ...empty };
  }
  const pipeline = bridge.pipeline(pipelineId);
  if (!pipeline) return { available: false, reason: 'Unknown pipeline.', ...empty };
  if (!pipeline.humanRun.available) {
    return { available: false, reason: pipeline.humanRun.reason, ...empty };
  }

  const entries = candidatePlanFor(bridge.summary.id, pipelineId, systemId);
  const ids = new Set<string>();
  for (const e of entries) for (const c of e.candidates) ids.add(c.id);
  const judgments = latestEvidenceJudgments(reviews, bridge.summary.id, systemId, pipelineId);

  let confirmed = 0;
  let rejected = 0;
  let unsure = 0;
  let reviewed = 0;
  for (const id of ids) {
    const j = judgments.get(id);
    if (!j) continue;
    reviewed++;
    if (j.judgment === 'CONFIRM') confirmed++;
    else if (j.judgment === 'REJECT') rejected++;
    else unsure++;
  }

  const outstanding = ids.size - reviewed;
  return {
    available: outstanding === 0 && ids.size > 0,
    reason:
      ids.size === 0
        ? 'This pipeline surfaced no candidate observations for this system, so there is nothing to replay.'
        : outstanding > 0
          ? `${outstanding} of ${ids.size} candidate observations still need a judgment. Human-Run Mode ` +
            'refuses to default them.'
          : null,
    totalObservations: ids.size,
    reviewed,
    confirmed,
    rejected,
    unsure
  };
}

export function clearRunCache(): void {
  cache.clear();
}
