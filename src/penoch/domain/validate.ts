import type { DomainModel } from '../types/domain.js';
import { isRecord, pushError, type ValidationContext } from './checks/helpers.js';
import { validateSignals } from './checks/signals.js';
import { validateObservationTypes } from './checks/observationTypes.js';
import { validateMetrics } from './checks/metrics.js';
import { validatePhases } from './checks/phases.js';
import {
  validateDecisionTriggerRules,
  validateDirectionRules,
  validateMaterialChangeRules
} from './checks/rules.js';
import {
  makeError,
  validationFailure,
  validationOk,
  type ValidationError,
  type ValidationResult
} from '../core/result.js';

/**
 * DOMAIN VALIDATION orchestrator (spec §26).
 *
 * Rejects: duplicate IDs; unknown signal/metric references; invalid weights;
 * missing provenance (naked numbers); impossible bounds; baselines out of
 * bounds; invalid phase conditions; ambiguous priorities; missing model
 * version; malformed decision rules; parameter modelVersion mismatches.
 *
 * Malformed models are NEVER silently repaired.
 */
const REQUIRED_ARRAYS = [
  'signals',
  'observationTypes',
  'metrics',
  'phases',
  'directionRules',
  'materialChangeRules',
  'decisionTriggerRules'
] as const;

function scanParameterVersions(ctx: ValidationContext, value: unknown, path: string): void {
  if (Array.isArray(value)) {
    value.forEach((item, i) => scanParameterVersions(ctx, item, `${path}[${i}]`));
    return;
  }
  if (!isRecord(value)) return;

  // Detect ModelParameter-shaped records and enforce version consistency.
  if (
    typeof value['experimental'] === 'boolean' &&
    typeof value['basis'] === 'string' &&
    typeof value['modelVersion'] === 'string'
  ) {
    if (ctx.domainVersion.length > 0 && value['modelVersion'] !== ctx.domainVersion) {
      pushError(
        ctx,
        'PARAM_VERSION_MISMATCH',
        `${path}.modelVersion`,
        `parameter modelVersion '${value['modelVersion']}' != domain version '${ctx.domainVersion}'`
      );
    }
    return; // do not descend into parameter leaves
  }
  for (const key of Object.keys(value)) {
    scanParameterVersions(ctx, value[key], `${path}.${key}`);
  }
}

export function validateDomainModel(model: unknown): ValidationResult {
  if (!isRecord(model)) {
    return validationFailure([makeError('DOMAIN_NOT_OBJECT', '$', 'DomainModel must be an object')]);
  }

  const errors: ValidationError[] = [];
  const m = model as unknown as DomainModel;

  if (typeof m.id !== 'string' || m.id.trim().length === 0) {
    errors.push(makeError('DOMAIN_MISSING_ID', '$.id', 'non-empty domain id required'));
  }
  if (typeof m.version !== 'string' || m.version.trim().length === 0) {
    errors.push(makeError('DOMAIN_MISSING_VERSION', '$.version', 'non-empty domain version required'));
  }

  let shapeBroken = false;
  for (const name of REQUIRED_ARRAYS) {
    const arr = (model as Record<string, unknown>)[name];
    if (!Array.isArray(arr)) {
      errors.push(makeError('DOMAIN_ARRAY_MISSING', `$.${name}`, `${name} must be an array`));
      shapeBroken = true;
    }
  }

  // Pre-scan ids so cross-references can be checked even before section checks run.
  const rawSignals = Array.isArray(m.signals) ? m.signals : [];
  const rawMetrics = Array.isArray(m.metrics) ? m.metrics : [];
  const knownSignals = new Set<string>(
    rawSignals.filter(isRecord).map((s) => String(s['id'])).filter((id) => id.length > 0)
  );
  const knownMetrics = new Set<string>(
    rawMetrics.filter(isRecord).map((x) => String(x['id'])).filter((id) => id.length > 0)
  );

  const ctx: ValidationContext = {
    errors,
    domainVersion: typeof m.version === 'string' ? m.version : '',
    knownSignals,
    knownMetrics
  };

  // Structural-shape failures make deeper traversal unsafe.
  if (shapeBroken) {
    return validationFailure(errors);
  }

  validateSignals(ctx, m.signals);
  validateObservationTypes(ctx, m.observationTypes);
  validateMetrics(ctx, m.metrics);
  validatePhases(ctx, m.phases);
  validateDirectionRules(ctx, m.directionRules);
  validateMaterialChangeRules(ctx, m.materialChangeRules);
  validateDecisionTriggerRules(ctx, m.decisionTriggerRules);
  scanParameterVersions(ctx, model, '$');

  return errors.length === 0 ? validationOk() : validationFailure(errors);
}
