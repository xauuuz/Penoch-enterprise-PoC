/**
 * AZURE PDM ADAPTER — fleet pipeline (daily causal checkpoints, per machine).
 * Frozen PENOCH core; simulated human confirmation; one shared domain,
 * ONE independent trajectory per machine (systemId azure-pdm-mNNN).
 */
import { confirmCandidate } from '../../penoch/observations/confirmation.js';
import type { ConfirmedObservation } from '../../penoch/types/observations.js';
import type { ComputeStateResult } from '../../penoch/core/engine.js';
import { computeState } from '../../penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../penoch/core/ids.js';
import type { ValidatedDomainBranded } from '../../penoch/types/domain.js';
import { prepareAzurePdmDomain } from '../../../domains/azure-pdm/azure-pdm-domain.js';
import {
  loadAzurePdm,
  DEFAULT_AZURE_PDM_PARAMS,
  type AzurePdmLoadResult,
  type AzurePdmParams,
  type MachineDaily
} from './load.js';
import { buildMachineEvents, type AzurePdmEvent, type MachineEvidence } from './features.js';
import { buildAzurePdmCandidates, systemIdForMachine } from './candidates.js';

export const DEMO_NOW = '2026-01-15T09:00:00.000Z';
export const SIMULATED_REVIEWER = 'AUTO-CONFIRMED FOR DEMONSTRATION (simulated human review)';

export interface MachineCheckpoint {
  readonly dayIndex: number;
  readonly newEvents: readonly AzurePdmEvent[];
  readonly confirmedTotal: number;
  readonly result: ComputeStateResult;
}

export interface MachineRun {
  readonly machineId: number;
  readonly systemId: string;
  readonly lastDayIndex: number;
  readonly evidence: MachineEvidence;
  readonly checkpoints: readonly MachineCheckpoint[];
  readonly allEvents: readonly AzurePdmEvent[];
}

export function runOneMachine(
  machine: MachineDaily,
  domain: ValidatedDomainBranded,
  params: AzurePdmParams,
  now: string
): MachineRun {
  const systemId = systemIdForMachine(machine.machineId);
  const { evidence, events } = buildMachineEvents(machine, params);
  const eventByDay = new Map<number, AzurePdmEvent[]>();
  for (const e of events) {
    const list = eventByDay.get(e.dayIndex) ?? [];
    list.push(e);
    eventByDay.set(e.dayIndex, list);
  }

  const checkpoints: MachineCheckpoint[] = [];
  const confirmedAccum: ConfirmedObservation[] = [];
  let prevSnapshot: ComputeStateResult['snapshot'] | null = null;
  let snapshotIdx = 1;
  let candIdx = 1;

  for (let day = params.baselineDays + 1; day <= machine.lastDayIndex; day++) {
    const newEvents = eventByDay.get(day) ?? [];
    if (newEvents.length === 0 && confirmedAccum.length === 0) continue;
    const cands = buildAzurePdmCandidates(newEvents, now).map((c) => ({
      ...c,
      id: `cand_${systemId}_${String(candIdx++).padStart(4, '0')}`,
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
    checkpoints.push({ dayIndex: day, newEvents, confirmedTotal: confirmedAccum.length, result });
  }

  return {
    machineId: machine.machineId,
    systemId,
    lastDayIndex: machine.lastDayIndex,
    evidence,
    checkpoints,
    allEvents: events
  };
}

export interface AzurePdmFleetRun {
  readonly domain: ValidatedDomainBranded;
  readonly params: AzurePdmParams;
  readonly load: AzurePdmLoadResult;
  readonly machineRuns: readonly MachineRun[];
}

export function runAzurePdmFleet(
  dataDir?: string,
  params: AzurePdmParams = DEFAULT_AZURE_PDM_PARAMS,
  now: string = DEMO_NOW
): AzurePdmFleetRun {
  const load = loadAzurePdm(dataDir);
  const domain = prepareAzurePdmDomain();
  const machineRuns = load.machineIds.map((id) => runOneMachine(load.machines.get(id)!, domain, params, now));
  return { domain, params, load, machineRuns };
}

export { loadAzurePdm, DEFAULT_AZURE_PDM_PARAMS, prepareAzurePdmDomain };
