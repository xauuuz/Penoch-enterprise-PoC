import type { DomainModel, ValidatedDomainBranded } from '../types/domain.js';
import { validateDomainModel } from './validate.js';
import { stableHash } from '../core/hash.js';
import { deepFreeze } from '../core/freeze.js';
import { PenochInputError, type ValidationResult } from '../core/result.js';

/**
 * Validate + prepare a domain model for engine use:
 * - runs full schema/provenance validation (fail loudly on any error),
 * - computes the content hash used for snapshot compatibility,
 * - deep-freezes the model so it cannot mutate while in use.
 *
 * The branded ValidatedDomain is the ONLY thing computeState accepts.
 */
export function prepareDomain(model: DomainModel): { ok: false; validation: ValidationResult } | { ok: true; domain: ValidatedDomainBranded } {
  const validation = validateDomainModel(model);
  if (!validation.ok) {
    return { ok: false, validation };
  }
  const hash = stableHash(model);
  const domain = deepFreeze({ model: deepFreeze(structuredClone(model)), hash }) as ValidatedDomainBranded;
  return { ok: true, domain };
}

/** Strict variant used inside the engine pipeline — throws on invalid domains. */
export function prepareDomainStrict(model: DomainModel): ValidatedDomainBranded {
  const result = prepareDomain(model);
  if (!result.ok) {
    const detail = result.validation.errors
      .map((e) => `  [${e.code}] ${e.path}: ${e.message}`)
      .join('\n');
    throw new PenochInputError(`DomainModel rejected by validation:\n${detail}`);
  }
  return result.domain;
}
