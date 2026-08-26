import type {
  CandidateObservation,
  ConfirmedObservation,
  Polarity
} from '../types/observations.js';
import { CONFIRMED_OBSERVATION_KIND } from '../types/observations.js';
import type { EvidenceReference } from '../types/evidence.js';

/**
 * LAYER C — HUMAN VALIDATION helpers.
 *
 * These are pure factories representing human actions. The engine itself only
 * ever accepts ConfirmedObservation values (hard invariant, spec §2).
 */

export interface ConfirmationInput {
  readonly confirmedBy: string;
  /** ISO-8601; injectable for deterministic tests (spec §27). */
  readonly confirmedAt: string;
  /** Optional injected id for the confirmed record; derived when omitted. */
  readonly confirmedId?: string;
}

export function confirmCandidate(
  candidate: CandidateObservation,
  input: ConfirmationInput
): { candidate: CandidateObservation; confirmed: ConfirmedObservation } {
  if (candidate.status !== 'PENDING') {
    throw new Error(
      `confirmCandidate: candidate ${candidate.id} has status ${candidate.status}; only PENDING candidates can be confirmed`
    );
  }
  assertHasProvenance(candidate.evidenceRefs, candidate.id);

  const updated: CandidateObservation = {
    ...candidate,
    status: 'CONFIRMED',
    reviewedBy: input.confirmedBy,
    reviewedAt: input.confirmedAt
  };
  const confirmed: ConfirmedObservation = {
    kind: CONFIRMED_OBSERVATION_KIND,
    id: input.confirmedId ?? `confirmed_${candidate.id}`,
    originalCandidateId: candidate.id,
    systemId: candidate.systemId,
    type: candidate.type,
    statement: candidate.statement,
    polarity: candidate.polarity,
    confidence: candidate.confidence,
    evidenceRefs: candidate.evidenceRefs,
    candidateCreatedAt: candidate.createdAt,
    adapterVersion: candidate.adapterVersion,
    confirmedAt: input.confirmedAt,
    confirmedBy: input.confirmedBy
  };
  return { candidate: updated, confirmed };
}

export function rejectCandidate(
  candidate: CandidateObservation,
  rejectedBy: string,
  rejectedAt: string,
  reason: string
): CandidateObservation {
  if (candidate.status !== 'PENDING') {
    throw new Error(
      `rejectCandidate: candidate ${candidate.id} has status ${candidate.status}; only PENDING candidates can be rejected`
    );
  }
  return {
    ...candidate,
    status: 'REJECTED',
    reviewedBy: rejectedBy,
    reviewedAt: rejectedAt,
    rejectionReason: reason
  };
}

/** Hard invariant: an accepted structural observation can never lack provenance. */
export function assertHasProvenance(refs: readonly EvidenceReference[], observationId: string): void {
  if (!Array.isArray(refs) || refs.length === 0) {
    throw new Error(
      `PROVENANCE VIOLATION: observation '${observationId}' has no evidence references. PENOCH never accepts provenance-free structural observations (spec §4).`
    );
  }
  refs.forEach((ref, i) => {
    if (!ref.sourceType || !ref.sourceId || !ref.location) {
      throw new Error(
        `PROVENANCE VIOLATION: observation '${observationId}' evidenceRef[${i}] incomplete (sourceType/sourceId/location all required)`
      );
    }
  });
}
