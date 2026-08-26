/**
 * MILLING ADAPTER — v4 + wear-evidence dependence control (adapter-only).
 *
 * Policy wear-strongest-per-run-v1:
 *   Per source run, among observations that impact signal_tool_wear_evidence,
 *   retain only the single strongest effective wear contribution for engine input.
 *   process_instability (stability-only) is never suppressed by this policy.
 *
 * Does NOT modify:
 *   - pipelineV4.ts / featuresV4.ts (v4 baseline untouched)
 *   - thresholds, deltas, baselines, windows, domain model
 *   - PENOCH core
 *
 * Suppressed same-run wear observations remain in the generated candidate list
 * for audit; they are excluded from computeState input. The retained observation
 * carries provenance listing every suppressed sibling.
 */
import { confirmCandidate } from '../../penoch/observations/confirmation.js';
import type { CandidateObservation, ConfirmedObservation } from '../../penoch/types/observations.js';
import type { EvidenceReference } from '../../penoch/types/evidence.js';
import type { ComputeStateResult } from '../../penoch/core/engine.js';
import { computeState } from '../../penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../penoch/core/ids.js';
import { CONFIDENCE_MULTIPLIERS } from '../../penoch/core/constants.js';
import { roundEffectiveImpact } from '../../penoch/core/rounding.js';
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
  prepareMillingDomain,
  WEAR_SIGNAL_ID
} from '../../../domains/manufacturing/milling-domain.js';

export const DEPENDENCE_POLICY_ID = 'wear-strongest-per-run-v1' as const;
export const DEPENDENCE_ADAPTER_VERSION = 'milling-adapter-v4-dependence-v1';

export interface SuppressedWearRecord {
  readonly observationId: string;
  readonly type: string;
  readonly run: number;
  readonly effectiveWearImpact: number;
  readonly reason: 'weaker-than-retained-same-run';
  readonly retainedObservationId: string;
  readonly retainedType: string;
  readonly retainedEffectiveWearImpact: number;
}

export interface DependenceFilterResult {
  readonly engineObservations: readonly ConfirmedObservation[];
  readonly suppressed: readonly SuppressedWearRecord[];
  readonly policyId: typeof DEPENDENCE_POLICY_ID;
}

export interface MillingCheckpointV4Dep {
  readonly run: number;
  readonly trace: readonly CheckpointTraceV4[];
  readonly newCandidates: readonly CandidateObservation[];
  /** All auto-confirmed candidates before dependence filtering. */
  readonly confirmedGenerated: number;
  /** Observations actually passed to computeState after dependence policy. */
  readonly confirmedForEngine: number;
  readonly suppressedThisCutoff: readonly SuppressedWearRecord[];
  readonly result: ComputeStateResult;
}

export interface MillingRunV4Dep {
  readonly caseId: number;
  readonly systemId: string;
  readonly lastRun: number;
  readonly policyId: typeof DEPENDENCE_POLICY_ID;
  readonly checkpoints: MillingCheckpointV4Dep[];
}

function runOf(obs: ConfirmedObservation): number | null {
  const meta = obs.evidenceRefs[0]?.metadata as Record<string, unknown> | undefined;
  if (meta && typeof meta.run === 'number' && Number.isFinite(meta.run)) return meta.run as number;
  // Fallback: parse location "case=N;run=M;kind=..."
  const loc = obs.evidenceRefs[0]?.location ?? '';
  const m = /(?:^|;)run=(\d+)/.exec(loc);
  return m ? Number(m[1]) : null;
}

/** Effective contribution of one observation to the wear signal (domain × confidence). */
export function effectiveWearContribution(
  obs: ConfirmedObservation,
  domain: ValidatedDomainBranded
): number {
  const typeDef = domain.model.observationTypes.find((t) => t.id === obs.type);
  if (!typeDef) return 0;
  const mult = CONFIDENCE_MULTIPLIERS[obs.confidence];
  let sum = 0;
  for (const impact of typeDef.impacts) {
    if (impact.signalId !== WEAR_SIGNAL_ID) continue;
    sum += roundEffectiveImpact(impact.delta.value * mult);
  }
  return sum;
}

export function isWearSignalObservation(
  obs: ConfirmedObservation,
  domain: ValidatedDomainBranded
): boolean {
  return effectiveWearContribution(obs, domain) !== 0;
}

/**
 * Apply wear-strongest-per-run-v1.
 * Deterministic tie-break: higher effectiveWear wins; then type id ASC; then obs id ASC.
 */
export function applyWearDependencePolicy(
  observations: readonly ConfirmedObservation[],
  domain: ValidatedDomainBranded
): DependenceFilterResult {
  const byRun = new Map<number, ConfirmedObservation[]>();
  const passthrough: ConfirmedObservation[] = [];

  for (const obs of observations) {
    if (!isWearSignalObservation(obs, domain)) {
      passthrough.push(obs);
      continue;
    }
    const r = runOf(obs);
    if (r === null) {
      // No run identity — cannot group; keep (fail-open on missing provenance key).
      passthrough.push(obs);
      continue;
    }
    const list = byRun.get(r) ?? [];
    list.push(obs);
    byRun.set(r, list);
  }

  const suppressed: SuppressedWearRecord[] = [];
  const retainedWear: ConfirmedObservation[] = [];

  const runs = [...byRun.keys()].sort((a, b) => a - b);
  for (const run of runs) {
    const group = byRun.get(run)!;
    // Rank by strongest effective wear (desc), then type, then id for stability.
    const ranked = [...group].sort((a, b) => {
      const ea = effectiveWearContribution(a, domain);
      const eb = effectiveWearContribution(b, domain);
      if (eb !== ea) return eb - ea;
      if (a.type < b.type) return -1;
      if (a.type > b.type) return 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    const winner = ranked[0];
    const winnerImpact = effectiveWearContribution(winner, domain);
    const losers = ranked.slice(1);

    const suppressedHere: SuppressedWearRecord[] = losers.map((loser) => ({
      observationId: loser.id,
      type: loser.type,
      run,
      effectiveWearImpact: effectiveWearContribution(loser, domain),
      reason: 'weaker-than-retained-same-run' as const,
      retainedObservationId: winner.id,
      retainedType: winner.type,
      retainedEffectiveWearImpact: winnerImpact
    }));
    suppressed.push(...suppressedHere);

    // Annotate retained observation with suppression provenance (immutable copy).
    const annotated = annotateRetained(winner, suppressedHere);
    retainedWear.push(annotated);
  }

  // Stable order: original observation order, filtered to engine set.
  const engineIds = new Set([
    ...passthrough.map((o) => o.id),
    ...retainedWear.map((o) => o.id)
  ]);
  const retainedById = new Map(retainedWear.map((o) => [o.id, o]));
  const engineObservations: ConfirmedObservation[] = [];
  for (const obs of observations) {
    if (!engineIds.has(obs.id)) continue;
    engineObservations.push(retainedById.get(obs.id) ?? obs);
  }

  return {
    engineObservations,
    suppressed,
    policyId: DEPENDENCE_POLICY_ID
  };
}

function annotateRetained(
  winner: ConfirmedObservation,
  suppressedHere: readonly SuppressedWearRecord[]
): ConfirmedObservation {
  if (suppressedHere.length === 0) return winner;
  const refs: EvidenceReference[] = winner.evidenceRefs.map((ref, idx) => {
    if (idx !== 0) return ref;
    const prevMeta = (ref.metadata ?? {}) as Record<string, unknown>;
    return {
      ...ref,
      metadata: {
        ...prevMeta,
        dependencePolicy: DEPENDENCE_POLICY_ID,
        suppressedSameRunWearCount: suppressedHere.length,
        suppressedSameRunWearObservations: suppressedHere.map((s) => ({
          observationId: s.observationId,
          type: s.type,
          effectiveWearImpact: s.effectiveWearImpact,
          reason: s.reason
        }))
      }
    };
  });
  return {
    ...winner,
    adapterVersion: DEPENDENCE_ADAPTER_VERSION,
    evidenceRefs: refs
  };
}

export function runMillingLongitudinalV4Dependence(
  caseRuns: readonly MatStruct[],
  caseId: number,
  cfg: MillingConfigV4 = DEFAULT_MILLING_CONFIG_V4,
  now: string = DEMO_NOW
): MillingRunV4Dep {
  const features = extractRunFeaturesV4(caseRuns, cfg);
  const domain = prepareMillingDomain();
  const lastRun = features.length ? features[features.length - 1].run : 0;
  const checkpoints: MillingCheckpointV4Dep[] = [];
  let prevSnapshot: ComputeStateResult['snapshot'] | null = null;
  let idx = 1;

  for (let run = cfg.baselineRuns + 1; run <= lastRun; run++) {
    const evidence = extractEvidenceV4(features, cfg, run); // leakage gate unchanged
    const candidates = buildMillingCandidatesV4(caseId, evidence.events, now);
    const confirmedAll = simulateHumanConfirmationV4(candidates, now);
    const filtered = applyWearDependencePolicy(confirmedAll, domain);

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
      confirmedForEngine: filtered.engineObservations.length,
      suppressedThisCutoff: filtered.suppressed,
      result
    });
    idx++;
  }

  return {
    caseId,
    systemId: `milling-case-${String(caseId).padStart(2, '0')}`,
    lastRun,
    policyId: DEPENDENCE_POLICY_ID,
    checkpoints
  };
}

// Re-export confirm helper so tests can build synthetic confirmed obs the same way.
export { confirmCandidate, simulateHumanConfirmationV4, DEMO_NOW };