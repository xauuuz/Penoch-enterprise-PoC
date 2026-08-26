import type {
  DirectionRule,
  DirectionState,
  DirectionTargetEvaluation,
  DirectionValue
} from '../types/direction.js';
import { DIRECTION_RANK } from '../types/direction.js';
import type { SignalState } from '../types/signals.js';
import type { MetricState } from '../types/metrics.js';
import type { ValidatedDomainBranded } from '../types/domain.js';
import { provenanceOf } from '../core/constants.js';
import type { StateSnapshot } from '../types/snapshots.js';
import { checkSnapshotCompatibility } from './compatibility.js';

/**
 * DIRECTION OF TRAVEL (spec §20).
 *
 * Deterministic classification of movement between the current values and the
 * most recent COMPATIBLE previous snapshot. Never LLM-derived.
 *
 * Policy WORST_CASE_WINS_V1: each configured target is classified
 * independently; the overall value is the MOST DETERIORATING classification
 * present. Rationale: risk-conservative monitoring must not let an improving
 * signal mask a deteriorating one. Every per-target step is exposed.
 */
export function computeDirection(
  signalStates: readonly SignalState[],
  metricStates: readonly MetricState[],
  domain: ValidatedDomainBranded,
  previous: StateSnapshot | null | undefined,
  currentSystemId?: string
): DirectionState {
  const rules = domain.model.directionRules as readonly DirectionRule[];

  const compatibility = checkSnapshotCompatibility(
    previous,
    domain.hash,
    domain.model.version,
    currentSystemId
  );

  if (!previous || !compatibility.compatible) {
    const reasonText =
      compatibility.reasons[0] === 'NO_PREVIOUS_SNAPSHOT'
        ? 'no previous snapshot exists — movement cannot be inferred from one state'
        : `incompatible previous snapshot: ${compatibility.reasons.join(', ')}`;
    return {
      value: 'UNKNOWN',
      compatible: compatibility.compatible,
      incompatibilityReasons: compatibility.reasons,
      previousSnapshotId: previous?.id ?? null,
      policy: 'WORST_CASE_WINS_V1',
      perTarget: [],
      explanation: `UNKNOWN: ${reasonText}`
    };
  }

  const prevSnap = previous;
  const prevSignals = new Map(prevSnap.signals.map((s) => [s.signalId, s.value]));
  const prevMetrics = new Map(prevSnap.metrics.map((m) => [m.metricId, m.value]));
  const currSignals = new Map(signalStates.map((s) => [s.signalId, s.value]));
  const currMetrics = new Map(metricStates.map((m) => [m.metricId, m.value]));

  const perTarget: DirectionTargetEvaluation[] = [];
  for (const rule of rules) {
    const pool = rule.target.kind === 'metric' ? prevMetrics : prevSignals;
    const currentPool = rule.target.kind === 'metric' ? currMetrics : currSignals;
    const previousValue = pool.get(rule.target.id);
    const currentValue = currentPool.get(rule.target.id);
    if (previousValue === undefined || currentValue === undefined) {
      throw new Error(`Validation gap: direction rule '${rule.id}' references unresolved target`);
    }
    const rawDelta = currentValue - previousValue;
    // Adjust so that positive adjustedDelta always means IMPROVEMENT.
    const adjustedDelta = rule.orientation === 'POSITIVE' ? rawDelta : -rawDelta;
    const slight = rule.thresholds.slight.value;
    const significant = rule.thresholds.significant.value;
    const magnitude = Math.abs(adjustedDelta);
    let classification: Exclude<DirectionValue, 'UNKNOWN'>;
    if (magnitude >= significant) {
      classification = adjustedDelta >= 0 ? 'IMPROVING' : 'DETERIORATING';
    } else if (magnitude >= slight) {
      classification = adjustedDelta >= 0 ? 'SLIGHTLY_IMPROVING' : 'SLIGHTLY_DETERIORATING';
    } else {
      classification = 'STABLE';
    }
    perTarget.push({
      ruleId: rule.id,
      targetKind: rule.target.kind,
      targetId: rule.target.id,
      orientation: rule.orientation,
      previousValue,
      currentValue,
      rawDelta,
      adjustedDelta,
      classification,
      thresholds: { slight, significant },
      thresholdProvenance: {
        slight: provenanceOf(rule.thresholds.slight),
        significant: provenanceOf(rule.thresholds.significant)
      }
    });
  }

  if (perTarget.length === 0) {
    return {
      value: 'UNKNOWN',
      compatible: true,
      incompatibilityReasons: [],
      previousSnapshotId: prevSnap.id,
      policy: 'WORST_CASE_WINS_V1',
      perTarget: [],
      explanation: 'UNKNOWN: no direction rules configured'
    };
  }

  // WORST_CASE_WINS_V1 aggregation:
  // - Adverse movement dominates: if ANY target is stable-or-worse, the overall
  //   value is the MOST deteriorating classification present, so that improving
  //   targets can never mask deterioration (risk-conservative monitoring).
  // - Otherwise every target moves favorably; the overall value is the STRONGEST
  //   improvement rather than an artificial downgrade to the weakest gain.
  const adverse = perTarget.filter(
    (evalTarget) => DIRECTION_RANK[evalTarget.classification] <= DIRECTION_RANK.STABLE
  );
  const pool = adverse.length > 0 ? adverse : perTarget;
  const preferLowerRank = adverse.length > 0;

  let worst: Exclude<DirectionValue, 'UNKNOWN'> = pool[0].classification;
  for (const evalItem of pool) {
    const rankItem = DIRECTION_RANK[evalItem.classification];
    const rankWorst = DIRECTION_RANK[worst];
    if (preferLowerRank ? rankItem < rankWorst : rankItem > rankWorst) {
      worst = evalItem.classification;
    }
  }

  const detail = perTarget
    .map(
      (e) =>
        `${e.targetKind}:${e.targetId} ${e.previousValue}->${e.currentValue} (Δ${e.rawDelta}, adj Δ${e.adjustedDelta}) => ${e.classification}`
    )
    .join('; ');

  return {
    value: worst,
    compatible: true,
    incompatibilityReasons: [],
    previousSnapshotId: prevSnap.id,
    policy: 'WORST_CASE_WINS_V1',
    perTarget,
    explanation: `${worst} under WORST_CASE_WINS_V1 from ${perTarget.length} monitored target(s): ${detail}`
  };
}
