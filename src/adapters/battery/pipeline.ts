/**
 * BATTERY ADAPTER — longitudinal pipeline (daily causal checkpoints).
 * Frozen PENOCH core; simulated human confirmation; one systemId battery-rw9.
 */
import { confirmCandidate } from '../../penoch/observations/confirmation.js';
import type { ConfirmedObservation } from '../../penoch/types/observations.js';
import type { ComputeStateResult } from '../../penoch/core/engine.js';
import { computeState } from '../../penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../penoch/core/ids.js';
import type { ValidatedDomainBranded } from '../../penoch/types/domain.js';
import { prepareBatteryDomain } from '../../../domains/battery/battery-domain.js';
import {
  loadRw9,
  DEFAULT_BATTERY_PARAMS,
  type Rw9LoadResult,
  type BatteryParams
} from './load.js';
import { buildBatteryEvents, RW9_SYSTEM_ID, type BatteryEvent } from './features.js';
import { buildBatteryCandidates } from './candidates.js';

export const DEMO_NOW = '2026-01-15T09:00:00.000Z';
export const SIMULATED_REVIEWER = 'AUTO-CONFIRMED FOR DEMONSTRATION (simulated human review)';

export interface BatteryCheckpoint {
  readonly dayIndex: number;
  readonly newEvents: readonly BatteryEvent[];
  readonly confirmedTotal: number;
  readonly result: ComputeStateResult;
}

export interface BatteryRun {
  readonly systemId: typeof RW9_SYSTEM_ID;
  readonly domain: ValidatedDomainBranded;
  readonly params: BatteryParams;
  readonly load: Rw9LoadResult;
  readonly checkpoints: readonly BatteryCheckpoint[];
  readonly allEvents: readonly BatteryEvent[];
}

/**
 * Checkpoint t_k = k·86400 for k = 1..lastDayIndex (protocol clock).
 * Only rows with end_seconds <= t contribute. Empty days produce no events and
 * reuse the carried snapshot (no interpolation).
 */
export function runBatteryRw9(
  csvText: string | null = null,
  loadOverride: Rw9LoadResult | null = null,
  params: BatteryParams = DEFAULT_BATTERY_PARAMS,
  now: string = DEMO_NOW
): BatteryRun {
  const data = loadOverride ?? loadRw9();
  void csvText;
  const domain = prepareBatteryDomain();
  const events = buildBatteryEvents(data, params);
  const eventByDay = new Map<number, BatteryEvent[]>();
  for (const e of events) {
    const list = eventByDay.get(e.dayIndex) ?? [];
    list.push(e);
    eventByDay.set(e.dayIndex, list);
  }

  const checkpoints: BatteryCheckpoint[] = [];
  const confirmedAccum: ConfirmedObservation[] = [];
  let prevSnapshot: ComputeStateResult['snapshot'] | null = null;
  let snapshotIdx = 1;
  let candIdx = 1;

  for (let day = 1; day <= data.lastDayIndex; day++) {
    const t = day * 86400;
    const newEvents = eventByDay.get(day) ?? [];
    if (t < data.maxEndSeconds - 86400 && newEvents.length === 0 && confirmedAccum.length === 0) {
      continue; // pre-baseline empty days skip snapshot churn (establishing window)
    }
    const cands = buildBatteryCandidates(newEvents, now).map((c) => ({
      ...c,
      id: `cand_rw9_${String(candIdx++).padStart(4, '0')}_${newEvents.find((e) => e.statement === c.statement)?.kind ?? 'x'}`,
      evidenceRefs: c.evidenceRefs.map((er) => ({ ...er, id: `ev_${c.id}` }))
    }));
    for (const c of cands) {
      const confirmed = confirmCandidate(c, { confirmedBy: SIMULATED_REVIEWER, confirmedAt: now });
      confirmedAccum.push(confirmed.confirmed);
    }
    const result = computeState({
      systemId: RW9_SYSTEM_ID,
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
    checkpoints.push({ dayIndex: day, newEvents, confirmedTotal: confirmedAccum.length, result });
  }
  return { systemId: RW9_SYSTEM_ID, domain, params, load: data, checkpoints, allEvents: events };
}

export { loadRw9, DEFAULT_BATTERY_PARAMS, prepareBatteryDomain };
