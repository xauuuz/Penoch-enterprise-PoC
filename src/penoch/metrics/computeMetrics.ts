import type { MetricContributionStep, MetricState } from '../types/metrics.js';
import type { SignalState } from '../types/signals.js';
import type { ValidatedDomainBranded } from '../types/domain.js';
import { roundAggregation } from '../core/rounding.js';

/**
 * Deterministic weighted metric aggregation (spec §12–§14).
 *
 * The ENGINE contains no domain formulas — everything (inputs, weights,
 * orientation, bounds) comes from the MetricDefinition:
 *
 *   transformed_i = value_i                        (orientation POSITIVE)
 *                 = sigMin_i + sigMax_i - value_i  (orientation INVERSE)
 *   metric        = clamp( Σ(w_i × transformed_i) / Σ|w_i| , min, max )
 */
export function computeMetrics(
  signalStates: readonly SignalState[],
  domain: ValidatedDomainBranded,
  previousMetricStates: readonly MetricState[] | null
): MetricState[] {
  const signalById = new Map(signalStates.map((s) => [s.signalId, s]));
  const signalDefById = new Map(domain.model.signals.map((s) => [s.id, s]));
  const previousById = new Map<string, MetricState>(
    previousMetricStates ? previousMetricStates.map((m) => [m.metricId, m]) : []
  );

  const states: MetricState[] = [];
  for (const definition of domain.model.metrics) {
    const steps: MetricContributionStep[] = [];

    for (const input of definition.inputs) {
      const state = signalById.get(input.signalId);
      const sigDef = signalDefById.get(input.signalId);
      if (!state || !sigDef) {
        throw new Error(
          `Validation gap: metric '${definition.id}' references unresolved signal '${input.signalId}'`
        );
      }
      const raw = state.value;
      const transformed =
        input.orientation === 'POSITIVE'
          ? raw
          : roundAggregation(sigDef.minimum.value + sigDef.maximum.value - raw);
      const weight = input.weight.value;
      steps.push({
        signalId: input.signalId,
        rawSignalValue: raw,
        orientation: input.orientation,
        transformedValue: transformed,
        weight,
        weightProvenance: {
          experimental: input.weight.experimental,
          basis: input.weight.basis,
          modelVersion: input.weight.modelVersion
        },
        weightedContribution: roundAggregation(weight * transformed)
      });
    }

    const denominator = roundAggregation(
      steps.reduce((sum, step) => sum + Math.abs(step.weight), 0)
    );
    if (denominator <= 0) {
      throw new Error(`Validation gap: metric '${definition.id}' has non-positive weight sum`);
    }
    const weightedSum = roundAggregation(
      steps.reduce((sum, step) => sum + step.weightedContribution, 0)
    );
    const unclampedValue = roundAggregation(weightedSum / denominator);

    const min = definition.minimum.value;
    const max = definition.maximum.value;
    const clampedApplied = unclampedValue < min || unclampedValue > max;
    const finalValue = Math.min(Math.max(unclampedValue, min), max);

    const previous = previousById.get(definition.id) ?? null;
    const deltaFromPrevious =
      previous !== null ? roundAggregation(finalValue - previous.value) : null;

    states.push({
      metricId: definition.id,
      value: finalValue,
      deltaFromPrevious,
      contributingObservationIds: [
        ...new Set(
          definition.inputs.flatMap(
            (input) => signalById.get(input.signalId)?.contributingObservationIds ?? []
          )
        )
      ],
      explanation: {
        inputs: steps,
        normalizationDenominator: denominator,
        unclampedValue,
        clampedApplied,
        bounds: { minimum: min, maximum: max },
        finalValue
      }
    });
  }
  return states;
}
