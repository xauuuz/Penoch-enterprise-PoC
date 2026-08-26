/**
 * MILLING ADAPTER — dependence-v1 + multi-run wear persistence K=2.
 *
 * Adapter-only. Does NOT modify:
 *   - pipelineV4.ts / featuresV4.ts (v4 baseline)
 *   - pipelineV4Dependence.ts (dependence-v1)
 *   - thresholds, deltas, domain, PENOCH core
 *
 * Pipeline per cutoff:
 *   1. extract evidence / build candidates / simulate confirm (unchanged v4)
 *   2. applyWearDependencePolicy (strongest wear per run)
 *   3. applyWearPersistK2 — wear-family obs reach engine only after the wear
 *      family has appeared on >= K distinct POST-BASELINE runs.
 *
 * process_instability (and any non-wear obs) pass through both filters unchanged.
 * Same-run multiples never satisfy K (distinct runs only).
 */
import type { CandidateObservation, ConfirmedObservation } from '../../penoch/types/observations.js';
import type { EvidenceReference } from '../../penoch/types/evidence.js';
import type { ComputeStateResult } from '../../penoch/core/engine.js';
import { computeState } from '../../penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../penoch/core/ids.js';
import type { ValidatedDomainBranded } from '../../penoch/types/domain.js';
import type { MatStruct } from './matfile.js';
import {
  extractRunFeaturesV4,
  extractEvidenceV4,
  DEFAULT_MILLING_CONFIG_V4,
  type MillingConfigV4,
  type CheckpointTraceV4
} from './featuresV4.js';
import {
  buildMillingCandidatesV4,
  simulateHumanConfirmationV4,
  DEMO_NOW
} from './pipelineV4.js';
import {
  applyWearDependencePolicy,
  effectiveWearContribution,
  isWearSignalObservation,
  DEPENDENCE_POLICY_ID
} from './pipelineV4Dependence.js';
import { prepareMillingDomain } from '../../../domains/manufacturing/milling-domain.js';

export const PERSIST_K = 2 as const;
export const PERSIST_POLICY_ID = 'wear-persist-k2-v1' as const;
export const PERSIST_ADAPTER_VERSION = 'milling-adapter-v4-persist-k2-v1';

export interface PersistHeldRecord {
  readonly observationId: string;
  readonly type: string;
  readonly run: number;
  readonly reason: 'awaiting-multi-run-persistence';
  readonly distinctWearRunsSoFar: readonly number[];
  readonly requiredK: typeof PERSIST_K;
}

export interface PersistFilterResult {
  readonly engineObservations: readonly ConfirmedObservation[];
  readonly held: readonly PersistHeldRecord[];
  readonly released: boolean;
  readonly supportingWearRuns: readonly number[];
  readonly establishingRun: number | null;
  readonly policyId: typeof PERSIST_POLICY_ID;
  readonly k: typeof PERSIST_K;
  /** Dependence-v1 suppressed count, threaded for diagnostics. */
  readonly dependenceSuppressedCount: number;
}

export interface MillingCheckpointV4Persist {
  readonly run: number;
  readonly trace: readonly CheckpointTraceV4[];
  readonly newCandidates: readonly CandidateObservation[];
  readonly confirmedGenerated: number;
  readonly confirmedAfterDependence: number;
  readonly confirmedForEngine: number;
  readonly heldWear: readonly PersistHeldRecord[];
  readonly supportingWearRuns: readonly number[];
  readonly persistenceReleased: boolean;
  readonly result: ComputeStateResult;
}

export interface MillingRunV4Persist {
  readonly caseId: number;
  readonly systemId: string;
  readonly lastRun: number;
  readonly policyId: typeof PERSIST_POLICY_ID;
  readonly k: typeof PERSIST_K;
  readonly checkpoints: MillingCheckpointV4Persist[];
}

function runOf(obs: ConfirmedObservation): number | null {
  const meta = obs.evidenceRefs[0]?.metadata as Record<string, unknown> | undefined;
  if (meta && typeof meta.run === 'number' && Number.isFinite(meta.run)) return meta.run as number;
  const loc = obs.evidenceRefs[0]?.location ?? '';
  const m = /(?:^|;)run=(\d+)/.exec(loc);
  return m ? Number(m[1]) : null;
}

/**
 * Multi-run wear persistence K=2.
 *
 * Input should already be dependence-v1 filtered (one strongest wear per run).
 * Wear-family observations enter the engine only when >= K distinct post-baseline
 * runs carry wear-family evidence. Non-wear observations always pass.
 * Baseline runs (run <= baselineRuns) never count toward K.
 */
export function applyWearPersistK2(
  observations: readonly ConfirmedObservation[],
  domain: ValidatedDomainBranded,
  baselineRuns: number,
  k: number = PERSIST_K
): PersistFilterResult {
  const wear: ConfirmedObservation[] = [];
  const nonWear: ConfirmedObservation[] = [];

  for (const obs of observations) {
    if (isWearSignalObservation(obs, domain)) wear.push(obs);
    else nonWear.push(obs);
  }

  // Distinct post-baseline runs that carry wear-family evidence.
  const wearRunSet = new Set<number>();
  for (const obs of wear) {
    const r = runOf(obs);
    if (r === null) continue;
    if (r <= baselineRuns) continue; // baseline runs do not count
    wearRunSet.add(r);
  }
  const supportingWearRuns = [...wearRunSet].sort((a, b) => a - b);
  const released = supportingWearRuns.length >= k;
  const establishingRun = released ? supportingWearRuns[k - 1]! : null;
  const earlierSupportingRun =
    released && supportingWearRuns.length >= 2 ? supportingWearRuns[0]! : null;

  if (!released) {
    const held: PersistHeldRecord[] = wear.map((obs) => ({
      observationId: obs.id,
      type: obs.type,
      run: runOf(obs) ?? -1,
      reason: 'awaiting-multi-run-persistence' as const,
      distinctWearRunsSoFar: supportingWearRuns,
      requiredK: PERSIST_K
    }));
    return {
      engineObservations: nonWear,
      held,
      released: false,
      supportingWearRuns,
      establishingRun: null,
      policyId: PERSIST_POLICY_ID,
      k: PERSIST_K,
      dependenceSuppressedCount: 0
    };
  }

  // Release all dep-filtered wear observations; annotate provenance.
  const annotatedWear = wear.map((obs) =>
    annotatePersisted(obs, supportingWearRuns, establishingRun!, earlierSupportingRun)
  );

  // Preserve original relative order.
  const byId = new Map(annotatedWear.map((o) => [o.id, o]));
  const engineObservations: ConfirmedObservation[] = [];
  for (const obs of observations) {
    if (byId.has(obs.id)) engineObservations.push(byId.get(obs.id)!);
    else if (!isWearSignalObservation(obs, domain)) engineObservations.push(obs);
    // else: wear that somehow wasn't in wear[] — skip
  }

  return {
    engineObservations,
    held: [],
    released: true,
    supportingWearRuns,
    establishingRun,
    policyId: PERSIST_POLICY_ID,
    k: PERSIST_K,
    dependenceSuppressedCount: 0
  };
}

function annotatePersisted(
  obs: ConfirmedObservation,
  supportingWearRuns: readonly number[],
  establishingRun: number,
  earlierSupportingRun: number | null
): ConfirmedObservation {
  const refs: EvidenceReference[] = obs.evidenceRefs.map((ref, idx) => {
    if (idx !== 0) return ref;
    const prevMeta = (ref.metadata ?? {}) as Record<string, unknown>;
    return {
      ...ref,
      metadata: {
        ...prevMeta,
        persistencePolicy: PERSIST_POLICY_ID,
        persistenceK: PERSIST_K,
        supportingWearRuns: [...supportingWearRuns],
        establishingRun,
        earlierSupportingRun,
        // Keep dependence policy tag if already present from dep-v1 annotation.
        dependencePolicy: prevMeta.dependencePolicy ?? DEPENDENCE_POLICY_ID
      }
    };
  });
  return {
    ...obs,
    adapterVersion: PERSIST_ADAPTER_VERSION,
    evidenceRefs: refs
  };
}

/**
 * Full stack: candidates → confirm → dependence-v1 → persist K=2 → computeState.
 */
export function applyDependenceThenPersistK2(
  observations: readonly ConfirmedObservation[],
  domain: ValidatedDomainBranded,
  baselineRuns: number
): PersistFilterResult {
  const dep = applyWearDependencePolicy(observations, domain);
  const persist = applyWearPersistK2(dep.engineObservations, domain, baselineRuns, PERSIST_K);
  return {
    ...persist,
    dependenceSuppressedCount: dep.suppressed.length
  };
}

export function runMillingLongitudinalV4PersistK2(
  caseRuns: readonly MatStruct[],
  caseId: number,
  cfg: MillingConfigV4 = DEFAULT_MILLING_CONFIG_V4,
  now: string = DEMO_NOW
): MillingRunV4Persist {
  const features = extractRunFeaturesV4(caseRuns, cfg);
  const domain = prepareMillingDomain();
  const lastRun = features.length ? features[features.length - 1].run : 0;
  const checkpoints: MillingCheckpointV4Persist[] = [];
  let prevSnapshot: ComputeStateResult['snapshot'] | null = null;
  let idx = 1;

  for (let run = cfg.baselineRuns + 1; run <= lastRun; run++) {
    const evidence = extractEvidenceV4(features, cfg, run);
    const candidates = buildMillingCandidatesV4(caseId, evidence.events, now);
    const confirmedAll = simulateHumanConfirmationV4(candidates, now);
    const dep = applyWearDependencePolicy(confirmedAll, domain);
    const filtered = applyWearPersistK2(dep.engineObservations, domain, cfg.baselineRuns, PERSIST_K);

    const result = computeState({
      systemId: `milling-case-${String(caseId).padStart(2, '0')}`,
      domain,
      confirmedObservations: filtered.engineObservations,
      previousSnapshot: prevSnapshot,
      now,
      generateId: createSequentialIdGenerator('snapshot', idx),
      changeIdGenerator: createSequentialIdGenerator('change', idx),
      candidateIdGenerator: createSequentialIdGenerator('decision', idx)
    });
    prevSnapshot = result.snapshot;

    const prevGen = checkpoints.at(-1)?.confirmedGenerated ?? 0;
    checkpoints.push({
      run,
      trace: evidence.trace.filter((t) => t.run <= run),
      newCandidates: candidates.slice(prevGen),
      confirmedGenerated: confirmedAll.length,
      confirmedAfterDependence: dep.engineObservations.length,
      confirmedForEngine: filtered.engineObservations.length,
      heldWear: filtered.held,
      supportingWearRuns: filtered.supportingWearRuns,
      persistenceReleased: filtered.released,
      result
    });
    idx++;
  }

  return {
    caseId,
    systemId: `milling-case-${String(caseId).padStart(2, '0')}`,
    lastRun,
    policyId: PERSIST_POLICY_ID,
    k: PERSIST_K,
    checkpoints
  };
}

export { DEMO_NOW, effectiveWearContribution, isWearSignalObservation };