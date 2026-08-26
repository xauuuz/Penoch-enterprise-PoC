import { describe, it, expect } from 'vitest';
import { computeState } from '../../src/penoch/core/engine.js';
import { PenochInputError } from '../../src/penoch/core/result.js';
import { confirmCandidate, rejectCandidate } from '../../src/penoch/observations/confirmation.js';
import {
  TEST_DOMAIN_VALIDATED,
  mkCandidate,
  mkConfirmed,
  runCompute,
  SYSTEM_ID,
  NOW
} from './fixtures.js';

/**
 * OBSERVATIONS & THE HUMAN VALIDATION BOUNDARY (spec §34 tests 8–11).
 * Only CONFIRMED observations may affect canonical state — hard invariant.
 */

describe('observations layer', () => {
  it('#8 refuses PENDING candidates: they cannot affect state', () => {
    const pending = [
      mkCandidate('negative_event', 'HIGH', 1),
      mkCandidate('negative_event', 'HIGH', 2)
    ];
    // Candidates are structurally NOT ConfirmedObservation -> engine refuses.
    const invoke = () =>
      computeState({
        systemId: SYSTEM_ID,
        domain: TEST_DOMAIN_VALIDATED,
        confirmedObservations: pending as never
      });
    expect(invoke).toThrow(PenochInputError);
    expect(invoke).toThrow(/only ConfirmedObservation/i);
  });

  it('#9 refuses REJECTED candidates and forbids confirming them after rejection', () => {
    const candidate = mkCandidate('negative_event', 'HIGH', 7);
    const rejected = rejectCandidate(candidate, 'human-reviewer', NOW, 'not credible');
    expect(rejected.status).toBe('REJECTED');
    expect(rejected.rejectionReason).toBe('not credible');

    // A rejected candidate can never be resurrected into canonical state.
    expect(() =>
      confirmCandidate(rejected, { confirmedBy: 'human-reviewer', confirmedAt: NOW })
    ).toThrow(/only PENDING candidates can be confirmed/i);

    // Even forging a record without the confirmed-kind discriminant is refused.
    const forged = { ...mkConfirmed('negative_event', 'HIGH', 99), kind: 'rejected' };
    expect(() =>
      computeState({
        systemId: SYSTEM_ID,
        domain: TEST_DOMAIN_VALIDATED,
        confirmedObservations: [forged] as never
      })
    ).toThrow(PenochInputError);
  });

  it('#10 only confirmed observations affect state (5 HIGH positives)', () => {
    const confirmed = [1, 2, 3, 4, 5].map((i) => mkConfirmed('positive_event', 'HIGH', i));
    const { snapshot } = runCompute(confirmed);

    const health = snapshot.signals.find((s) => s.signalId === 'signal_health')!;
    const pressure = snapshot.signals.find((s) => s.signalId === 'signal_pressure')!;
    expect(health.value).toBeCloseTo(60 + 5 * 4, 6); // 80
    expect(pressure.value).toBeCloseTo(40 - 5 * 3, 6); // 25
    expect(snapshot.confirmedObservationCount).toBe(5);
  });

  it('#11 preserves the full audit chain through confirmation', () => {
    const candidate = mkCandidate('pressure_event', 'MEDIUM', 42);
    const originalRefs = structuredClone(candidate.evidenceRefs);

    const { candidate: updatedCandidate, confirmed } = confirmCandidate(candidate, {
      confirmedBy: 'reviewer-7',
      confirmedAt: '2026-08-25T13:00:00.000Z'
    });

    // Candidate is never destroyed — it transitions and keeps its identity.
    expect(updatedCandidate.status).toBe('CONFIRMED');
    expect(updatedCandidate.id).toBe('cand_042');
    expect(confirmed.originalCandidateId).toBe('cand_042');
    expect(confirmed.evidenceRefs).toEqual(originalRefs);
    expect(confirmed.confirmedBy).toBe('reviewer-7');

    // Provenance survives into computed state.
    const { snapshot } = runCompute([confirmed]);
    const health = snapshot.signals.find((s) => s.signalId === 'signal_health')!;
    expect(health.contributingObservationIds).toContain(confirmed.id);
    expect(health.explanation.impacts[0]?.observationId).toBe(confirmed.id);
    expect(snapshot.observationSetHash).toBeTruthy();
  });
});

