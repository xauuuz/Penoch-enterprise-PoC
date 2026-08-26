import type { ConfirmedObservation } from '../types/observations.js';
import { canonicalJson, stableHash } from '../core/hash.js';

/**
 * OBSERVATION SET HASH (spec §19, §27, §32).
 *
 * A content hash over the SEMANTIC core of the confirmed observation set.
 * Volatile fields (confirmedAt timestamps, reviewer identity, confirmation ids)
 * are EXCLUDED because externally-generated timestamps/ids may differ across
 * runs while computed state must not (spec §27).
 *
 * Order-independent: observations are sorted by their canonical projection so
 * that supplying the same set in a different order yields the same hash.
 */
export function projectObservationForHash(observation: ConfirmedObservation): Record<string, unknown> {
  return {
    adapterVersion: observation.adapterVersion,
    confidence: observation.confidence,
    evidenceRefs: observation.evidenceRefs.map((ref) => ({
      location: ref.location,
      metadata: ref.metadata ?? null,
      sourceId: ref.sourceId,
      sourceType: ref.sourceType,
      timestamp: ref.timestamp ?? null
    })),
    originalCandidateId: observation.originalCandidateId,
    polarity: observation.polarity,
    statement: observation.statement,
    systemId: observation.systemId,
    type: observation.type
  };
}

export function observationSetHash(
  observations: readonly ConfirmedObservation[]
): string {
  const projections = observations.map(projectObservationForHash);
  projections.sort((a, b) =>
    canonicalJson(a) < canonicalJson(b) ? -1 : canonicalJson(a) > canonicalJson(b) ? 1 : 0
  );
  return stableHash(projections);
}
