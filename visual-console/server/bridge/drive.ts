/**
 * VISUAL LAB — shared checkpoint driver.
 *
 * Calls the frozen PENOCH core over pre-built checkpoint plans using the SAME
 * sequential id-generator scheme the shipped pipelines use, so a benchmark run
 * reproduces its adapter's output exactly. Used identically for benchmark runs
 * and for Human-Run replays — the only difference between the two is which
 * observations the caller confirmed.
 */
import type { CandidateObservation, ConfirmedObservation } from '../../../src/penoch/types/observations.js';
import type { ComputeStateResult } from '../../../src/penoch/core/engine.js';
import { computeState } from '../../../src/penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../../src/penoch/core/ids.js';
import type { ValidatedDomainBranded } from '../../../src/penoch/types/domain.js';
import type { CheckpointRaw, ConfirmationPolicy, PipelineRun } from './types.js';
import { assertConfirmedSetMatchesSnapshot } from './normalize.js';

export interface CheckpointPlan {
  readonly chronology: number;
  /** Every candidate visible at this checkpoint (cumulative). */
  readonly candidates: readonly CandidateObservation[];
  /** The confirmed subset for this checkpoint, before any adapter policy. */
  readonly confirmed: readonly ConfirmedObservation[];
}

export interface DriveOptions {
  readonly systemId: string;
  readonly domain: ValidatedDomainBranded;
  readonly plans: readonly CheckpointPlan[];
  readonly policy: ConfirmationPolicy;
  readonly now: string;
  readonly chronologyUnit: string;
  readonly adapterVersion: string;
  readonly policyNote: string | null;
}

export function driveCheckpoints(opts: DriveOptions): PipelineRun {
  const checkpoints: CheckpointRaw[] = [];
  let prevSnapshot: ComputeStateResult['snapshot'] | null = null;
  let idx = 1;
  const seen = new Set<string>();

  for (const plan of opts.plans) {
    const policed = opts.policy(plan.confirmed, opts.domain);
    const result = computeState({
      systemId: opts.systemId,
      domain: opts.domain,
      confirmedObservations: policed.engineObservations,
      previousSnapshot: prevSnapshot,
      now: opts.now,
      generateId: createSequentialIdGenerator('snapshot', idx),
      changeIdGenerator: createSequentialIdGenerator('change', idx),
      candidateIdGenerator: createSequentialIdGenerator('decision', idx)
    });
    prevSnapshot = result.snapshot;

    const newIds: string[] = [];
    for (const c of plan.candidates) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        newIds.push(c.id);
      }
    }

    const raw: CheckpointRaw = {
      chronology: plan.chronology,
      candidates: plan.candidates,
      newCandidateIds: newIds,
      confirmed: policed.engineObservations,
      suppressed: policed.suppressed,
      result
    };
    assertConfirmedSetMatchesSnapshot(raw);
    checkpoints.push(raw);
    idx++;
  }

  return {
    systemId: opts.systemId,
    domain: opts.domain,
    chronologyUnit: opts.chronologyUnit,
    adapterVersion: opts.adapterVersion,
    policyNote: opts.policyNote,
    checkpoints
  };
}

export const NO_POLICY: ConfirmationPolicy = (confirmed) => ({
  engineObservations: confirmed,
  suppressed: new Map()
});
