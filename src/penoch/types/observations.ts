import type { EvidenceReference } from './evidence.js';

/**
 * LAYER B/C — Observations.
 *
 * CandidateObservation: an interpretation PROPOSED by a domain adapter.
 * It may be wrong. It can never touch canonical state directly.
 *
 * ConfirmedObservation: the canonical record created when a human confirms a
 * candidate. This is the ONLY observation shape the deterministic engine accepts.
 */

export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type Polarity = 'POSITIVE' | 'NEGATIVE';
export type CandidateStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED';

/**
 * Observation types are DOMAIN-SPECIFIC strings resolved against the loaded
 * DomainModel. The engine hard-codes none of them (spec §7).
 */
export interface CandidateObservation {
  readonly id: string;
  readonly systemId: string;
  readonly type: string;
  readonly statement: string;
  readonly polarity: Polarity;
  readonly confidence: ConfidenceLevel;
  readonly evidenceRefs: readonly EvidenceReference[];
  readonly createdAt: string;
  readonly adapterVersion: string;
  readonly status: CandidateStatus;
  /** Set when status becomes CONFIRMED / REJECTED. */
  readonly reviewedBy?: string;
  readonly reviewedAt?: string;
  readonly rejectionReason?: string;
}

/**
 * Discriminant tag allowing runtime rejection of anything that is not a true
 * ConfirmedObservation (defense-in-depth beyond TypeScript typing).
 */
export const CONFIRMED_OBSERVATION_KIND = 'penoch.confirmed-observation' as const;

export interface ConfirmedObservation {
  readonly kind: typeof CONFIRMED_OBSERVATION_KIND;
  readonly id: string;
  /** Original candidate is NEVER destroyed — the audit chain stays intact. */
  readonly originalCandidateId: string;
  readonly systemId: string;
  readonly type: string;
  readonly statement: string;
  readonly polarity: Polarity;
  readonly confidence: ConfidenceLevel;
  readonly evidenceRefs: readonly EvidenceReference[];
  readonly candidateCreatedAt: string;
  readonly adapterVersion: string;
  readonly confirmedAt: string;
  readonly confirmedBy: string;
}
