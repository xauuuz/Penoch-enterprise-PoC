import type { EvidenceReference } from '../../src/penoch/types/evidence.js';
import type {
  CandidateObservation,
  ConfirmedObservation,
  ConfidenceLevel
} from '../../src/penoch/types/observations.js';
import type { StateSnapshot } from '../../src/penoch/types/snapshots.js';
import type { IdGenerator } from '../../src/penoch/core/ids.js';
import { createSequentialIdGenerator } from '../../src/penoch/core/ids.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import { computeState, type ComputeStateResult } from '../../src/penoch/core/engine.js';
import { TEST_DOMAIN } from '../../domains/test/test-domain.js';

export { TEST_DOMAIN };

/**
 * Shared deterministic fixtures for the PENOCH test suite (spec §27):
 * injectable clock + sequential id generators => byte-identical reproducibility.
 */

export const TEST_DOMAIN_VALIDATED = prepareDomainStrict(TEST_DOMAIN);

export const SYSTEM_ID = 'test-system-01';
export const NOW = '2026-08-25T12:00:00.000Z';
export const LATER = '2026-08-25T15:00:00.000Z';

const POLARITY_BY_TYPE: Record<string, 'POSITIVE' | 'NEGATIVE'> = {
  positive_event: 'POSITIVE',
  negative_event: 'NEGATIVE',
  pressure_event: 'NEGATIVE'
};

export function mkRef(i: number): EvidenceReference {
  return {
    id: `ref_${String(i).padStart(3, '0')}`,
    sourceType: 'csv',
    sourceId: 'synthetic_events.csv',
    location: `row:${400 + i}`,
    timestamp: NOW
  };
}

/** Build a canonical CONFIRMED observation directly (engine-level tests). */
export function mkConfirmed(
  type: string,
  confidence: ConfidenceLevel,
  i: number
): ConfirmedObservation {
  return {
    kind: 'penoch.confirmed-observation',
    id: `obs_${String(i).padStart(3, '0')}`,
    originalCandidateId: `cand_${String(i).padStart(3, '0')}`,
    systemId: SYSTEM_ID,
    type,
    statement: `Synthetic ${type} #${i} (test fixture)`,
    polarity: POLARITY_BY_TYPE[type] ?? 'NEGATIVE',
    confidence,
    evidenceRefs: [mkRef(i)],
    candidateCreatedAt: NOW,
    adapterVersion: 'fixture-adapter-v1',
    confirmedAt: NOW,
    confirmedBy: 'fixture-human-reviewer'
  };
}

/** Build a PENDING CandidateObservation (Layer B/C tests). */
export function mkCandidate(
  type: string,
  confidence: ConfidenceLevel,
  i: number
): CandidateObservation {
  return {
    id: `cand_${String(i).padStart(3, '0')}`,
    systemId: SYSTEM_ID,
    type,
    statement: `Synthetic ${type} #${i} (candidate)`,
    polarity: POLARITY_BY_TYPE[type] ?? 'NEGATIVE',
    confidence,
    evidenceRefs: [mkRef(i)],
    createdAt: NOW,
    adapterVersion: 'fixture-adapter-v1',
    status: 'PENDING'
  };
}

export function snapshotIdGen(start = 1): IdGenerator {
  return createSequentialIdGenerator('snapshot', start);
}

/** Full deterministic pipeline invocation used by most tests. */
export function runCompute(
  observations: readonly ConfirmedObservation[],
  options: {
    readonly previousSnapshot?: StateSnapshot | null;
    readonly now?: string;
    readonly startSnapshotIndex?: number;
  } = {}
): ComputeStateResult {
  return computeState({
    systemId: SYSTEM_ID,
    domain: TEST_DOMAIN_VALIDATED,
    confirmedObservations: observations,
    previousSnapshot: options.previousSnapshot ?? null,
    now: options.now ?? NOW,
    generateId: snapshotIdGen(options.startSnapshotIndex ?? 1),
    changeIdGenerator: createSequentialIdGenerator('change', 1),
    candidateIdGenerator: createSequentialIdGenerator('decision', 1)
  });
}
