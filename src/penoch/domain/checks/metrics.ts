import type { MetricDefinition, MetricInput } from '../../types/metrics.js';
import type { ModelParameter } from '../../types/parameters.js';
import {
  ORIENTATIONS,
  checkModelParameter,
  duplicateErrorsFor,
  isRecord,
  pushError,
  requireNonEmptyString,
  type ValidationContext
} from './helpers.js';

export function validateMetrics(ctx: ValidationContext, metrics: unknown): void {
  if (!Array.isArray(metrics)) return;
  metrics.forEach((metric, i) => {
    const path = `$.metrics[${i}]`;
    if (!isRecord(metric)) {
      pushError(ctx, 'METRIC_NOT_OBJECT', path, 'metric definition must be an object');
      return;
    }
    const def = metric as unknown as MetricDefinition;
    if (requireNonEmptyString(ctx, `${path}.id`, def.id)) ctx.knownMetrics.add(def.id);
    requireNonEmptyString(ctx, `${path}.label`, def.label);

    if (!Array.isArray(def.inputs) || def.inputs.length === 0) {
      pushError(
        ctx,
        'METRIC_INPUTS_EMPTY',
        `${path}.inputs`,
        'metric requires at least one input signal'
      );
      return;
    }
    def.inputs.forEach((input, j) => {
      const ipath = `${path}.inputs[${j}]`;
      if (!isRecord(input)) {
        pushError(ctx, 'METRIC_INPUT_NOT_OBJECT', ipath, 'metric input must be an object');
        return;
      }
      const inp = input as unknown as MetricInput;
      if (typeof inp.signalId !== 'string' || !ctx.knownSignals.has(inp.signalId)) {
        pushError(
          ctx,
          'UNKNOWN_SIGNAL_REFERENCE',
          ipath,
          `unknown signal reference '${String(inp.signalId)}'`
        );
      }
      if (!ORIENTATIONS.has(String(inp.orientation))) {
        pushError(
          ctx,
          'BAD_ORIENTATION',
          `${ipath}.orientation`,
          `must be POSITIVE or INVERSE, got ${String(inp.orientation)}`
        );
      }
      checkModelParameter(ctx, `${ipath}.weight`, inp.weight, (w) =>
        w <= 0 ? `metric weight must be > 0, got ${w}` : null
      );
    });

    checkModelParameter(ctx, `${path}.minimum`, def.minimum);
    checkModelParameter(ctx, `${path}.maximum`, def.maximum);
    const min = (def.minimum as ModelParameter<number> | undefined)?.value;
    const max = (def.maximum as ModelParameter<number> | undefined)?.value;
    if (typeof min === 'number' && typeof max === 'number' && !(min <= max)) {
      pushError(ctx, 'BOUNDS_INVERTED', path, `metric minimum ${min} must be <= maximum ${max}`);
    }
  });
  duplicateErrorsFor(
    ctx,
    '$.metrics',
    'metric',
    metrics.map((x) => (isRecord(x) ? String((x as Record<string, unknown>)['id']) : ''))
  );
}
