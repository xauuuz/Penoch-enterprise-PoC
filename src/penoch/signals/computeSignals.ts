import type { ConfirmedObservation } from '../types/observations.js';
import type { EffectiveImpactStep, SignalState } from '../types/signals.js';
import type { ValidatedDomainBranded } from '../types/domain.js';
import { CONFIDENCE_MULTIPLIERS } from '../core/constants.js';
import { roundAggregation, roundEffectiveImpact } from '../core/rounding.js';

/**
 * Signal computation (spec §10).
 *
 *   value = clamp(baseline + Σ effectiveImpacts, min, max)
 *
 * Bounds come from configuration; every step is recorded in the explanation so
 * no final number is ever unexplained (spec §28).
 */

interface RawImpact {
  readonly signalId: string;
  readonly delta: number;
}

/** Resolve every confirmed observation into per-signal effective-impact steps. */
export function buildImpactLedger(
  confirmedObservations: readonly ConfirmedObservation[],
  signalIds: readonly string[],
  resolveType: (typeId: string, observationId: string) => readonly RawImpact[]
): Map<string, EffectiveImpactStep[]> {
  const ledger = new Map<string, EffectiveImpactStep[]>();
  for (const id of signalIds) ledger.set(id, []);

  for (const observation of confirmedObservations) {
    const impacts = resolveType(observation.type, observation.id);
    const multiplier = CONFIDENCE_MULTIPLIERS[observation.confidence];
    for (const impact of impacts) {
      const list = ledger.get(impact.signalId);
      if (!list) {
        // Validation guarantees this never happens; fail loudly if it ever does.
        throw new Error(`Validation gap: impact references unknown signal '${impact.signalId}'`);
      }
      list.push({
        observationId: observation.id,
        observationType: observation.type,
        confidence: observation.confidence,
        multiplier,
        configuredDelta: impact.delta,
        effectiveImpact: roundEffectiveImpact(impact.delta * multiplier)
      });
    }
  }
  return ledger;
}

export function computeSignals(
  confirmedObservations: readonly ConfirmedObservation[],
  domain: ValidatedDomainBranded,
  previousSignalStates: readonly SignalState[] | null
): SignalState[] {
  const typeIndex = new Map(domain.model.observationTypes.map((t) => [t.id, t]));
  const resolveType = (typeId: string, observationId: string): readonly RawImpact[] => {
    const def = typeIndex.get(typeId);
    if (!def) {
      throw new Error(
        `Unknown observation type '${typeId}' (observation ${observationId}). ` +
          `The engine resolves types ONLY against the loaded DomainModel (spec §7).`
      );
    }
    return def.impacts.map((i) => ({ signalId: i.signalId, delta: i.delta.value }));
  };

  const signalIds = domain.model.signals.map((s) => s.id);
  const ledger = buildImpactLedger(confirmedObservations, signalIds, resolveType);

  const previousById = new Map<string, SignalState>(
    previousSignalStates ? previousSignalStates.map((s) => [s.signalId, s]) : []
  );

  const states: SignalState[] = [];
  // Iterate in domain declaration order — never object key order.
  for (const definition of domain.model.signals) {
    const steps = ledger.get(definition.id) ?? [];
    const baseline = definition.baseline.value;
    const min = definition.minimum.value;
    const max = definition.maximum.value;

    const totalEffectiveImpact = roundAggregation(
      steps.reduce((sum, step) => sum + step.effectiveImpact, 0)
    );
    const unclampedValue = roundAggregation(baseline + totalEffectiveImpact);

    const clampedApplied = unclampedValue < min || unclampedValue > max;
    const finalValue = Math.min(Math.max(unclampedValue, min), max);

    const previous = previousById.get(definition.id) ?? null;
    const deltaFromPrevious =
      previous !== null ? roundAggregation(finalValue - previous.value) : null;

    states.push({
      signalId: definition.id,
      value: finalValue,
      baseline,
      deltaFromBaseline: roundAggregation(finalValue - baseline),
      deltaFromPrevious,
      contributingObservationIds: [...new Set(steps.map((step) => step.observationId))],
      explanation: {
        baseline,
        baselineProvenance: {
          experimental: definition.baseline.experimental,
          basis: definition.baseline.basis,
          modelVersion: definition.baseline.modelVersion
        },
        impacts: steps,
        totalEffectiveImpact,
        unclampedValue,
        clampedApplied,
        bounds: { minimum: min, maximum: max },
        finalValue
      }
    });
  }
  return states;
}
