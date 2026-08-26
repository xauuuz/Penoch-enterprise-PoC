import { makeError } from '../../core/result.js';
import type { ValidationError } from '../../core/result.js';
import type { ModelParameter } from '../../types/parameters.js';

/** Shared context threaded through all domain-validation sections. */
export interface ValidationContext {
  readonly errors: ValidationError[];
  readonly domainVersion: string;
  readonly knownSignals: Set<string>;
  readonly knownMetrics: Set<string>;
}

export const MATERIAL_CHANGE_TYPES = new Set([
  'PHASE_TRANSITION',
  'METRIC_THRESHOLD_BREACH',
  'SIGNAL_THRESHOLD_BREACH'
]);
export const SEVERITIES = new Set(['INFO', 'WARNING', 'CRITICAL']);
export const ORIENTATIONS = new Set(['POSITIVE', 'INVERSE']);
export const OPERATORS = new Set(['>=', '>', '<=', '<', '==']);
export const MAX_CONDITION_DEPTH = 10;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function pushError(
  ctx: ValidationContext,
  code: string,
  path: string,
  message: string
): void {
  ctx.errors.push(makeError(code, path, message));
}

export function collectDuplicates(ids: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const dups = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) dups.add(id);
    seen.add(id);
  }
  return dups;
}

export function duplicateErrorsFor(
  ctx: ValidationContext,
  arrayPath: string,
  label: string,
  ids: readonly string[]
): void {
  for (const dup of collectDuplicates(ids)) {
    pushError(ctx, 'DUPLICATE_ID', arrayPath, `duplicate ${label} id '${dup}'`);
  }
}

/**
 * Runtime rejection of naked numbers: every numeric domain parameter MUST be a
 * full ModelParameter carrying provenance (spec §11).
 */
export function checkModelParameter(
  ctx: ValidationContext,
  path: string,
  value: unknown,
  extra?: (v: number) => string | null
): void {
  if (!isRecord(value)) {
    pushError(
      ctx,
      'PARAM_NOT_OBJECT',
      path,
      `expected a ModelParameter object with provenance, got ${value === null ? 'null' : typeof value}${typeof value === 'number' ? ' (NAKED NUMBER REJECTED)' : ''}`
    );
    return;
  }
  const p = value as Partial<ModelParameter<number>>;
  if (!('value' in value)) {
    pushError(ctx, 'PARAM_MISSING_VALUE', `${path}.value`, 'ModelParameter.value is required');
  } else if (typeof p.value !== 'number' || !Number.isFinite(p.value)) {
    pushError(
      ctx,
      'PARAM_VALUE_NOT_FINITE_NUMBER',
      `${path}.value`,
      `must be a finite number, got ${String(p.value)}`
    );
  } else if (extra) {
    const msg = extra(p.value);
    if (msg) pushError(ctx, 'PARAM_VALUE_OUT_OF_RANGE', path, msg);
  }
  if (typeof p.experimental !== 'boolean') {
    pushError(
      ctx,
      'PARAM_EXPERIMENTAL_NOT_BOOLEAN',
      `${path}.experimental`,
      `must be boolean, got ${String(p.experimental)}`
    );
  }
  if (typeof p.basis !== 'string' || p.basis.trim().length === 0) {
    pushError(ctx, 'PARAM_MISSING_BASIS', `${path}.basis`, 'non-empty basis string is mandatory provenance');
  }
  if (typeof p.modelVersion !== 'string' || p.modelVersion.trim().length === 0) {
    pushError(ctx, 'PARAM_MISSING_MODEL_VERSION', `${path}.modelVersion`, 'modelVersion is mandatory provenance');
  }
}

export function requireNonEmptyString(
  ctx: ValidationContext,
  path: string,
  value: unknown
): boolean {
  if (typeof value !== 'string' || value.trim().length === 0) {
    pushError(ctx, 'BAD_STRING_FIELD', path, `non-empty string required, got ${String(value)}`);
    return false;
  }
  return true;
}
