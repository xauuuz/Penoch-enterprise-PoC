/**
 * MANUFACTURING ADAPTER — longitudinal pipeline (Milestone 2 + FD001–FD004 robustness).
 *
 * Wires the frozen PENOCH core end-to-end over a C-MAPSS engine:
 *   rows -> (optional multi-regime residualization) -> evidence events
 *   -> candidates -> SIMULATED human confirmation -> computeState.
 *
 * Confirmation uses the real Layer C factory with an explicit simulated-human
 * reviewer identity. Nothing bypasses the boundary.
 *
 * Default options reproduce the Milestone-2 FD001 path bit-for-bit
 * (single-regime residualization is a no-op; systemId remains cmapss-fd001-uNNN).
 */
import { confirmCandidate } from '../../penoch/observations/confirmation.js';
import type {
  CandidateObservation,
  ConfirmedObservation
} from '../../penoch/types/observations.js';
import type { ComputeStateResult } from '../../penoch/core/engine.js';
import { computeState } from '../../penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../penoch/core/ids.js';
import type { ValidatedDomainBranded } from '../../penoch/types/domain.js';
import { prepareManufacturingDomain } from '../../../domains/manufacturing/cmapss-fd001-domain.js';
import { rowsForUnit, type CmapssRow } from './parse.js';
import {
  DEFAULT_COHORT_CONFIG,
  extractEvidence,
  type CheckpointTrace,
  type CohortConfig,
  type EvidenceEvent
} from './features.js';
import { buildCandidates } from './candidates.js';
import { residualizeByRegime, countRegimes } from './regime.js';

export const DEMO_NOW = '2026-01-15T09:00:00.000Z';
export const SIMULATED_REVIEWER = 'AUTO-CONFIRMED FOR DEMONSTRATION (simulated human review)';

export type CmapssSubsetId = 'FD001' | 'FD002' | 'FD003' | 'FD004';

export interface LongitudinalOptions {
  readonly subset?: CmapssSubsetId;
  readonly sourceFile?: string;
  /**
   * When true (default), multi-regime units are residualized before evidence.
   * Single-regime units are unchanged (FD001/FD003 identity path).
   */
  readonly residualizeRegimes?: boolean;
}

/** Explicit pass through the mandatory human boundary — simulated, visibly. */
export function simulateHumanConfirmation(
  candidates: readonly CandidateObservation[],
  now: string = DEMO_NOW
): ReadonlyArray<{ candidate: CandidateObservation; confirmed: ConfirmedObservation }> {
  return candidates.map((candidate) => confirmCandidate(candidate, {
    confirmedBy: SIMULATED_REVIEWER,
    confirmedAt: now
  }));
}

export function systemIdFor(unit: number, subset: CmapssSubsetId = 'FD001'): string {
  return `cmapss-${subset.toLowerCase()}-u${String(unit).padStart(3, '0')}`;
}

export interface EngineSelection {
  readonly shortestUnit: number;
  readonly p25Unit: number;
  readonly medianUnit: number;
  readonly p75Unit: number;
  readonly longestUnit: number;
}

/** Selection method: lifetime quartile representatives (ties -> lowest unit). */
export function selectEngines(rows: readonly CmapssRow[]): EngineSelection {
  const lifetimes = new Map<number, number>();
  for (const r of rows) {
    lifetimes.set(r.unit, Math.max(lifetimes.get(r.unit) ?? 0, r.cycle));
  }
  const ordered = [...lifetimes.entries()].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const pick = (q: number): number => ordered[Math.floor(q * (ordered.length - 1))][0];
  return {
    shortestUnit: ordered[0][0],
    p25Unit: pick(0.25),
    medianUnit: pick(0.5),
    p75Unit: pick(0.75),
    longestUnit: ordered[ordered.length - 1][0]
  };
}

export interface LongitudinalCheckpoint {
  readonly cycle: number;
  readonly trace: readonly CheckpointTrace[];
  readonly newCandidates: readonly CandidateObservation[];
  readonly confirmedTotal: number;
  readonly result: ComputeStateResult;
}

export interface LongitudinalRun {
  readonly unit: number;
  readonly systemId: string;
  readonly lastCycle: number;
  readonly domain: ValidatedDomainBranded;
  readonly checkpoints: readonly LongitudinalCheckpoint[];
  readonly subset: CmapssSubsetId;
  readonly regimesInUnit: number;
  readonly residualized: boolean;
}

/**
 * Progressive recomputation across the engine life. Each checkpoint N calls
 * extractEvidence(..., upToCycle = N): knowledge at N uses only cycles <= N.
 *
 * Chronology contract: rowsForUnit sorts ascending by cycle; extractEvidence
 * also sorts. Shuffled input cannot invent reverse-time Direction of Travel.
 */
export function runLongitudinal(
  rows: readonly CmapssRow[],
  unit: number,
  cfg: CohortConfig = DEFAULT_COHORT_CONFIG,
  now: string = DEMO_NOW,
  options: LongitudinalOptions = {}
): LongitudinalRun {
  const subset = options.subset ?? 'FD001';
  const sourceFile = options.sourceFile ?? `DATA_TEST/train_${subset}.txt`;
  const doResidualize = options.residualizeRegimes !== false;

  const engineRows = rowsForUnit(rows, unit);
  if (engineRows.length === 0) throw new Error(`no rows for unit ${unit}`);

  // Chronology assertion: after rowsForUnit, cycles must be strictly ascending +1.
  for (let i = 1; i < engineRows.length; i++) {
    if (engineRows[i].cycle !== engineRows[i - 1].cycle + 1) {
      throw new Error(
        `chronology violation unit ${unit}: cycle ${engineRows[i].cycle} after ${engineRows[i - 1].cycle}`
      );
    }
  }

  const regimesInUnit = countRegimes(engineRows);
  const residualized = doResidualize && regimesInUnit >= 2;

  const domain = prepareManufacturingDomain();
  const lastCycle = engineRows[engineRows.length - 1].cycle;
  const systemId = systemIdFor(unit, subset);

  const checkpoints: LongitudinalCheckpoint[] = [];
  let prevSnapshot: ComputeStateResult['snapshot'] | null = null;
  let snapshotIdx = 1;

  for (let n = cfg.baseCycles + cfg.window; n <= lastCycle; n += cfg.stride) {
    // Leakage-safe residualization at cutoff n: only cycles <= n contribute to
    // per-regime stats and residuals. Single-regime => identity.
    const gated = engineRows.filter((r) => r.cycle <= n);
    const seriesForEvidence = residualized ? residualizeByRegime(gated) : gated;
    const evidence = extractEvidence(seriesForEvidence, cfg, n);
    const candidates = buildCandidates(unit, evidence.events, now, sourceFile).map((c) => ({
      ...c,
      // Keep candidate systemId aligned with subset (buildCandidates defaults FD001).
      systemId
    }));
    const previousCount = checkpoints.at(-1)?.confirmedTotal ?? 0;
    const confirmedPairs = simulateHumanConfirmation(candidates, now);
    const confirmed = confirmedPairs.map((p) => p.confirmed);

    const result = computeState({
      systemId,
      domain,
      confirmedObservations: confirmed,
      previousSnapshot: prevSnapshot,
      now,
      generateId: createSequentialIdGenerator('snapshot', snapshotIdx),
      changeIdGenerator: createSequentialIdGenerator('change', snapshotIdx),
      candidateIdGenerator: createSequentialIdGenerator('decision', snapshotIdx)
    });
    prevSnapshot = result.snapshot;
    snapshotIdx++;

    checkpoints.push({
      cycle: n,
      trace: evidence.trace.filter((t) => t.cycle <= n),
      newCandidates: candidates.slice(previousCount),
      confirmedTotal: confirmed.length,
      result
    });
  }

  return {
    unit,
    systemId,
    lastCycle,
    domain,
    checkpoints,
    subset,
    regimesInUnit,
    residualized
  };
}

// Re-export evidence type for evaluators.
export type { EvidenceEvent, CheckpointTrace };