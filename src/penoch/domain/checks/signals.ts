import type { SignalDefinition } from '../../types/signals.js';
import type { ModelParameter } from '../../types/parameters.js';
import {
  checkModelParameter,
  duplicateErrorsFor,
  isRecord,
  pushError,
  requireNonEmptyString,
  type ValidationContext
} from './helpers.js';

export function validateSignals(ctx: ValidationContext, signals: unknown): void {
  if (!Array.isArray(signals)) return; // array-presence already reported
  if (signals.length === 0) {
    pushError(ctx, 'SIGNALS_EMPTY', '$.signals', 'at least one signal is required');
    return;
  }
  signals.forEach((s, i) => {
    const path = `$.signals[${i}]`;
    if (!isRecord(s)) {
      pushError(ctx, 'SIGNAL_NOT_OBJECT', path, 'signal definition must be an object');
      return;
    }
    const def = s as unknown as SignalDefinition;
    if (requireNonEmptyString(ctx, `${path}.id`, def.id)) ctx.knownSignals.add(def.id);
    requireNonEmptyString(ctx, `${path}.label`, def.label);

    checkModelParameter(ctx, `${path}.baseline`, def.baseline);
    checkModelParameter(ctx, `${path}.minimum`, def.minimum);
    checkModelParameter(ctx, `${path}.maximum`, def.maximum);

    const min = (def.minimum as ModelParameter<number> | undefined)?.value;
    const max = (def.maximum as ModelParameter<number> | undefined)?.value;
    const base = (def.baseline as ModelParameter<number> | undefined)?.value;
    if (typeof min === 'number' && typeof max === 'number' && !(min <= max)) {
      pushError(ctx, 'BOUNDS_INVERTED', path, `minimum ${min} must be <= maximum ${max}`);
    }
    if (typeof base === 'number' && typeof min === 'number' && base < min) {
      pushError(ctx, 'BASELINE_OUT_OF_BOUNDS', path, `baseline ${base} < minimum ${min}`);
    }
    if (typeof base === 'number' && typeof max === 'number' && base > max) {
      pushError(ctx, 'BASELINE_OUT_OF_BOUNDS', path, `baseline ${base} > maximum ${max}`);
    }
  });
  duplicateErrorsFor(
    ctx,
    '$.signals',
    'signal',
    signals.map((s) => (isRecord(s) ? String((s as Record<string, unknown>)['id']) : ''))
  );
}
