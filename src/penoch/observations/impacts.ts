import type { ConfirmedObservation } from '../types/observations.js';
import { CONFIRMED_OBSERVATION_KIND } from '../types/observations.js';
import { CONFIDENCE_MULTIPLIERS } from '../core/constants.js';
import { roundEffectiveImpact } from '../core/rounding.js';
import type { ObservationTypeDefinition, ValidatedDomainBranded } from '../types/domain.js';
import type { EffectiveImpactStep } from '../types/signals.js';
import { PenochInputError } from '../core/result.js';

/**
 * LAYER D entry point — impact resolution (spec §8, §9).
 *
 * A confirmed observation resolves to signed signal impacts via the loaded
 * DomainModel ONLY. effectiveImpact = configuredDelta × confidenceMultiplier,
 * rounded at an explicit precision point.
 */

/** Runtime guard: refuse anything that is not a genuine ConfirmedObservation. */
export function assertConfirmedObservations(
  observations: readonly unknown[]
): asserts observations is readonly ConfirmedObservation[] {
  for (const obs of observations) {
    if (
      typeof obs !== 'object' ||
      obs === null ||
      (obs as Record<string, unknown>)['kind'] !== CONFIRMED_OBSERVATION_KIND
    ) {
      throw new PenochInputError(
        'ENGINE REFUSAL: computeState accepts only ConfirmedObservation records. ' +
          'Pending or rejected candidates can NEVER affect canonical state (spec §5). ' +
          'Use confirmCandidate() after human review first.'
      );
    }
    const rec = obs as Record<string, unknown>;
    for (const field of ['id', 'systemId', 'type', 'statement', 'confidence', 'confirmedBy']) {
      if (typeof rec[field] !== 'string' || (rec[field] as string).length === 0) {
        throw new PenochInputError(`ConfirmedObservation missing/non-empty field '${field}'`);
      }
    }
    if (!Array.isArray(rec['evidenceRefs']) || (rec['evidenceRefs'] as unknown[]).length === 0) {
      throw new PenochInputError(
        `PROVENANCE VIOLATION: confirmed observation '${String(rec['id'])}' carries no evidence references`
      );
    }
  }
}

export interface ResolvedImpacts {
  readonly observationId: string;
  readonly observationType: string;
  readonly steps: readonly EffectiveImpactStep[];
}

/** Resolve one confirmed observation against the domain's observation-type registry. */
export function resolveObservationImpacts(
  observation: ConfirmedObservation,
  domain: ValidatedDomainBranded
): ResolvedImpacts {
  const typeDef = domain.model.observationTypes.find((t) => t.id === observation.type);
  if (!typeDef) {
    throw new PenochInputError(
      `Unknown observation type '${observation.type}' (observation ${observation.id}). ` +
        `The engine resolves types ONLY against the loaded DomainModel (spec §7). ` +
        `Known types: [${domain.model.observationTypes.map((t) => t.id).join(', ')}]`
    );
  }
  const multiplier = CONFIDENCE_MULTIPLIERS[observation.confidence];
  const steps: EffectiveImpactStep[] = typeDef.impacts.map((impact) => ({
    observationId: observation.id,
    observationType: observation.type,
    confidence: observation.confidence,
    multiplier,
    configuredDelta: impact.delta.value,
    effectiveImpact: roundEffectiveImpact(impact.delta.value * multiplier)
  }));
  return { observationId: observation.id, observationType: observation.type, steps };
}

export function findObservationType(
  domain: ValidatedDomainBranded,
  typeId: string
): ObservationTypeDefinition | undefined {
  return domain.model.observationTypes.find((t) => t.id === typeId);
}
