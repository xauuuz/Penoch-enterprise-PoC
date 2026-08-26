import type { ObservationImpact, ObservationTypeDefinition } from '../../types/domain.js';
import {
  checkModelParameter,
  duplicateErrorsFor,
  isRecord,
  pushError,
  requireNonEmptyString,
  type ValidationContext
} from './helpers.js';

export function validateObservationTypes(ctx: ValidationContext, observationTypes: unknown): void {
  if (!Array.isArray(observationTypes)) return;
  if (observationTypes.length === 0) {
    pushError(
      ctx,
      'OBSERVATION_TYPES_EMPTY',
      '$.observationTypes',
      'at least one observation type is required'
    );
    return;
  }
  observationTypes.forEach((ot, i) => {
    const path = `$.observationTypes[${i}]`;
    if (!isRecord(ot)) {
      pushError(ctx, 'OBSERVATION_TYPE_NOT_OBJECT', path, 'must be an object');
      return;
    }
    const def = ot as unknown as ObservationTypeDefinition;
    requireNonEmptyString(ctx, `${path}.id`, def.id);

    if (!Array.isArray(def.impacts) || def.impacts.length === 0) {
      pushError(
        ctx,
        'IMPACTS_EMPTY',
        `${path}.impacts`,
        'observation type must declare at least one impact'
      );
      return;
    }
    def.impacts.forEach((imp, j) => {
      const ipath = `${path}.impacts[${j}]`;
      if (!isRecord(imp)) {
        pushError(ctx, 'IMPACT_NOT_OBJECT', ipath, 'impact must be an object');
        return;
      }
      const impact = imp as unknown as ObservationImpact;
      if (typeof impact.signalId !== 'string' || !ctx.knownSignals.has(impact.signalId)) {
        pushError(
          ctx,
          'UNKNOWN_SIGNAL_REFERENCE',
          ipath,
          `unknown signal reference '${String(impact.signalId)}'`
        );
      }
      checkModelParameter(ctx, `${ipath}.delta`, impact.delta);
    });
  });
  duplicateErrorsFor(
    ctx,
    '$.observationTypes',
    'observationType',
    observationTypes.map((o) => (isRecord(o) ? String((o as Record<string, unknown>)['id']) : ''))
  );
}
