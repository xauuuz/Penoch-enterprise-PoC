import type { StateSnapshot } from '../types/snapshots.js';
import { ENGINE_VERSION } from '../core/constants.js';

/**
 * SNAPSHOT COMPATIBILITY (spec §21).
 *
 * Direction comparisons are only meaningful between snapshots produced under:
 * - the same engine version, AND
 * - the same domain model content (version AND hash), AND
 * - the same systemId (cross-system comparison is never valid).
 *
 * Ontology, scoring, or system identity changes invalidate longitudinal
 * comparison; the engine detects this rather than producing silently
 * meaningless deltas.
 */
export interface CompatibilityResult {
  readonly compatible: boolean;
  readonly reasons: readonly string[];
}

export function checkSnapshotCompatibility(
  previous: StateSnapshot | null | undefined,
  currentDomainHash: string,
  currentDomainVersion: string,
  currentSystemId?: string
): CompatibilityResult {
  if (!previous) {
    return { compatible: false, reasons: ['NO_PREVIOUS_SNAPSHOT'] };
  }
  const reasons: string[] = [];
  if (previous.engineVersion !== ENGINE_VERSION) {
    reasons.push(
      `ENGINE_VERSION_MISMATCH (previous=${previous.engineVersion}, current=${ENGINE_VERSION})`
    );
  }
  if (previous.domainModelHash !== currentDomainHash) {
    reasons.push('DOMAIN_MODEL_HASH_MISMATCH');
  }
  if (previous.domainModelVersion !== currentDomainVersion) {
    reasons.push(
      `DOMAIN_MODEL_VERSION_MISMATCH (previous=${previous.domainModelVersion}, current=${currentDomainVersion})`
    );
  }
  if (currentSystemId !== undefined && previous.systemId !== currentSystemId) {
    reasons.push(
      `SYSTEM_ID_MISMATCH (previous=${previous.systemId}, current=${currentSystemId})`
    );
  }
  return { compatible: reasons.length === 0, reasons };
}