/**
 * Structured validation results. Domain validation FAILS LOUDLY with precise,
 * machine-readable errors — malformed models are never silently repaired.
 */
export interface ValidationError {
  readonly code: string;
  readonly path: string;
  readonly message: string;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly errors: readonly ValidationError[];
}

export function validationOk(): ValidationResult {
  return { ok: true, errors: [] };
}

export function validationFailure(errors: readonly ValidationError[]): ValidationResult {
  return { ok: false, errors };
}

export function makeError(code: string, path: string, message: string): ValidationError {
  return { code, path, message };
}

/** Thrown by the engine when handed data it refuses to process. */
export class PenochInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PenochInputError';
  }
}
