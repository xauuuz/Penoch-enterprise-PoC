import type { PhaseState, ConditionTraceLine } from '../types/phases.js';
import type { MetricState } from '../types/metrics.js';
import type { SignalState } from '../types/signals.js';
import type { ValidatedDomainBranded } from '../types/domain.js';
import { evaluateCondition, resolvePhaseOrder } from '../domain/conditions.js';
import {
  DEFAULT_MINIMUM_CONFIRMED_OBSERVATIONS,
  PHASE_CONFIDENCE_METHOD
} from '../core/constants.js';
import { roundAggregation } from '../core/rounding.js';
import { CONFIDENCE_MULTIPLIERS } from '../core/constants.js';

/**
 * Phase/state evaluation (spec §15–§18).
 *
 * MINIMUM-EVIDENCE GATE (spec §15): fewer than 5 CONFIRMED observations =>
 * phase = INSUFFICIENT_DATA regardless of any rule outcome. Absence of evidence
 * is never interpreted as a healthy system.
 *
 * Resolution: highest priority wins; ties broken by tieBreaker asc then by
 * declaration order — never object iteration order (spec §17).
 *
 * STATE and CONFIDENCE-IN-STATE are separated (spec §18). The confidence
 * heuristic below is PROVISIONAL and explicitly versioned.
 */

function insufficientState(
  confirmedCount: number,
  required: number,
  reason: string,
  evaluatedPhases: PhaseState['evaluatedPhases']
): PhaseState {
  return {
    phaseId: 'insufficient_data',
    label: 'Insufficient Data',
    confidence: 'NONE',
    confidenceMethod: 'NONE',
    gate: { required, actual: confirmedCount },
    matchedPhaseIds: [],
    evaluatedPhases,
    resolutionTrace: `INSUFFICIENT_DATA: ${reason} (${confirmedCount}/${required} confirmed observations)`
  };
}

/**
 * PROVISIONAL heuristic (v1): mean of evidence-volume ratio (count/10, capped)
 * and mean confidence multiplier; tiered HIGH >= 0.85, MEDIUM >= 0.5, else LOW.
 * Deliberately simple, fully deterministic, and marked provisional.
 */
export function computePhaseConfidence(
  confirmedCount: number,
  observations: readonly { readonly confidence: 'HIGH' | 'MEDIUM' | 'LOW' }[]
): { level: 'HIGH' | 'MEDIUM' | 'LOW'; method: typeof PHASE_CONFIDENCE_METHOD; score: number } {
  const evidenceRatio = Math.min(confirmedCount / 10, 1);
  const avgMultiplier =
    observations.length > 0
      ? observations.reduce((sum, o) => sum + CONFIDENCE_MULTIPLIERS[o.confidence], 0) /
        observations.length
      : 0;
  const score = roundAggregation((evidenceRatio + avgMultiplier) / 2);
  const level = score >= 0.85 ? 'HIGH' : score >= 0.5 ? 'MEDIUM' : 'LOW';
  return { level, method: PHASE_CONFIDENCE_METHOD, score };
}

export function evaluatePhase(
  confirmedObservations: readonly { readonly id: string; readonly confidence: 'HIGH' | 'MEDIUM' | 'LOW' }[],
  signalStates: readonly SignalState[],
  metricStates: readonly MetricState[],
  domain: ValidatedDomainBranded
): PhaseState {
  const count = confirmedObservations.length;
  const metricsMap = new Map(metricStates.map((m) => [m.metricId, m.value]));
  const signalsMap = new Map(signalStates.map((s) => [s.signalId, s.value]));
  const ctx = { metrics: metricsMap, signals: signalsMap };

  // ---- global minimum-evidence gate ---------------------------------------
  if (count < DEFAULT_MINIMUM_CONFIRMED_OBSERVATIONS) {
    return insufficientState(
      count,
      DEFAULT_MINIMUM_CONFIRMED_OBSERVATIONS,
      'minimum-evidence gate not reached',
      []
    );
  }

  const conditionalPhases = domain.model.phases.filter((p) => !p.isDefault);

  // ---- evaluate every conditional rule (full trace for explainability) -----
  const evaluatedPhases: PhaseState['evaluatedPhases'][number][] = [];
  for (const phase of conditionalPhases) {
    if (!phase.conditions) {
      throw new Error(`Validation gap: non-default phase '${phase.id}' lacks conditions`);
    }
    const result = evaluateCondition(phase.conditions, ctx);
    evaluatedPhases.push({
      phaseId: phase.id,
      matched: result.matched,
      isDefault: false,
      conditionTrace: result.trace as ConditionTraceLine[]
    });
  }

  // ---- resolve matches deterministically -----------------------------------
  const matchedDefinitions = conditionalPhases.filter((p) =>
    evaluatedPhases.find((e) => e.phaseId === p.id)?.matched === true
  );

  let selected = matchedDefinitions.length > 0 ? null : domain.model.phases.find((p) => p.isDefault) ?? null;

  const orderedCandidates = resolvePhaseOrder(matchedDefinitions);
  if (orderedCandidates.length > 0) {
    selected = orderedCandidates[0];
  }

  // ---- per-phase evidence gate ----------------------------------------------
  if (selected?.minimumEvidence && count < selected.minimumEvidence.value) {
    return insufficientState(
      count,
      selected.minimumEvidence.value,
      `phase '${selected.id}' requires more evidence`,
      evaluatedPhases
    );
  }

  if (!selected) {
    throw new Error(
      'Validation gap: no phase matched and no default phase defined — prepareDomain should have enforced exactly one default.'
    );
  }

  const matchedIds = matchedDefinitions.map((p) => p.id);
  const confidence = computePhaseConfidence(count, confirmedObservations);

  const orderDescription = [...orderedCandidates]
    .map((p, i) => `${i + 1}. ${p.id} (priority=${p.priority}, tieBreaker=${p.tieBreaker ?? 0})`)
    .join('; ');

  return {
    phaseId: selected.id,
    label: selected.label,
    confidence: confidence.level,
    confidenceMethod: confidence.method,
    gate: null,
    matchedPhaseIds: matchedIds,
    evaluatedPhases,
    resolutionTrace:
      matchedDefinitions.length > 0
        ? `${matchedDefinitions.length} rule(s) matched [${matchedIds.join(', ')}]; resolved by priority: ${orderDescription}; selected '${selected.id}'`
        : `no conditional rule matched; default phase '${selected.id}' selected`
  };
}
