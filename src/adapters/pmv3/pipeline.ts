/**
 * PMV3 ADAPTER — fleet pipeline (causal per-tick checkpoints, per machine).
 * Frozen PENOCH core; simulated human confirmation; one shared domain,
 * ONE independent trajectory per machine (systemId pmv3-mNN).
 */
import { confirmCandidate } from '../../penoch/observations/confirmation.js';
import type { ConfirmedObservation } from '../../penoch/types/observations.js';
import type { ComputeStateResult } from '../../penoch/core/engine.js';
import { computeState } from '../../penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../penoch/core/ids.js';
import type { ValidatedDomainBranded } from '../../penoch/types/domain.js';
import { preparePmv3Domain } from '../../../domains/pmv3/pmv3-domain.js';
import {
  loadPmv3,
  systemIdForMachine,
  type Pmv3LoadResult,
  type MachineSeries
} from './load.js';
import {
  buildMachineEvents,
  DEFAULT_PMV3_PARAMS,
  type MachineEvidence,
  type Pmv3Event,
  type Pmv3Params
} from './features.js';
import { buildPmv3Candidates } from './candidates.js';

export const DEMO_NOW = '2024-01-16T00:00:00.000Z';
export const SIMULATED_REVIEWER = 'AUTO-CONFIRMED FOR DEMONSTRATION (simulated human review)';

export interface MachineCheckpoint {
  readonly tickIndex: number;
  readonly timestamp: string;
  readonly newEvents: readonly Pmv3Event[];
  readonly confirmedTotal: number;
  readonly result: ComputeStateResult;
}

export interface MachineRun {
  readonly machineId: string;
  readonly systemId: string;
  readonly machineType: string;
  readonly lastTickIndex: number;
  readonly evidence: MachineEvidence;
  readonly checkpoints: readonly MachineCheckpoint[];
  readonly allEvents: readonly Pmv3Event[];
}

export function runOneMachine(
  machine: MachineSeries,
  domain: ValidatedDomainBranded,
  params: Pmv3Params,
  now: string
): MachineRun {
  const systemId = systemIdForMachine(machine.machineId);
  const { evidence, events } = buildMachineEvents(machine, params);
  const eventByTick = new Map<number, Pmv3Event[]>();
  for (const e of events) {
    const list = eventByTick.get(e.tickIndex) ?? [];
    list.push(e);
    eventByTick.set(e.tickIndex, list);
  }

  const checkpoints: MachineCheckpoint[] = [];
  const confirmedAccum: ConfirmedObservation[] = [];
  let prevSnapshot: ComputeStateResult['snapshot'] | null = null;
  let snapshotIdx = 1;
  let candIdx = 1;

  for (const tick of machine.ticks) {
    const newEvents = eventByTick.get(tick.tickIndex) ?? [];
    if (newEvents.length === 0 && confirmedAccum.length === 0) continue;
    const cands = buildPmv3Candidates(newEvents, now).map((c) => ({
      ...c,
      id: `cand_${systemId}_${String(candIdx++).padStart(5, '0')}`,
      evidenceRefs: c.evidenceRefs.map((er) => ({ ...er, id: `ev_${c.id}` }))
    }));
    for (const c of cands) {
      const confirmed = confirmCandidate(c, { confirmedBy: SIMULATED_REVIEWER, confirmedAt: now });
      confirmedAccum.push(confirmed.confirmed);
    }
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
      tickIndex: tick.tickIndex,
      timestamp: tick.timestamp,
      newEvents,
      confirmedTotal: confirmedAccum.length,
      result
    });
  }

  return {
    machineId: machine.machineId,
    systemId,
    machineType: machine.machineType,
    lastTickIndex: machine.ticks.length,
    evidence,
    checkpoints,
    allEvents: events
  };
}

export interface Pmv3FleetRun {
  readonly domain: ValidatedDomainBranded;
  readonly params: Pmv3Params;
  readonly load: Pmv3LoadResult;
  readonly machineRuns: readonly MachineRun[];
}

export function runPmv3Fleet(
  path?: string,
  params: Pmv3Params = DEFAULT_PMV3_PARAMS,
  now: string = DEMO_NOW
): Pmv3FleetRun {
  const load = loadPmv3(path);
  const domain = preparePmv3Domain();
  const machineRuns = load.machineIds.map((id) => runOneMachine(load.machines.get(id)!, domain, params, now));
  return { domain, params, load, machineRuns };
}

export { loadPmv3, DEFAULT_PMV3_PARAMS, preparePmv3Domain };
