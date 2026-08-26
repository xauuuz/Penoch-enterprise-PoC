import { describe, it, expect } from 'vitest';
import { computeState } from '../../src/penoch/core/engine.js';
import { PenochInputError } from '../../src/penoch/core/result.js';
import { createSequentialIdGenerator } from '../../src/penoch/core/ids.js';
import { checkSnapshotCompatibility } from '../../src/penoch/direction/compatibility.js';
import {
  SYSTEM_ID,
  NOW,
  LATER,
  TEST_DOMAIN_VALIDATED,
  mkConfirmed,
  runCompute
} from './fixtures.js';

/**
 * INTEGRITY HARDENING — systemId isolation for observations and snapshots.
 *
 * 1. Confirmed observations whose systemId != ComputeStateInput.systemId are rejected.
 * 2. A previousSnapshot from a different systemId is incompatible for direction
 *    and material-change comparison.
 */

describe('integrity: observation systemId must match ComputeStateInput.systemId', () => {
  it('rejects a confirmed observation belonging to a different system', () => {
    const foreign = { ...mkConfirmed('negative_event', 'HIGH', 1), systemId: 'other-system' };
    expect(() =>
      computeState({
        systemId: SYSTEM_ID,
        domain: TEST_DOMAIN_VALIDATED,
        confirmedObservations: [foreign],
        now: NOW,
        generateId: createSequentialIdGenerator('snapshot', 1)
      })
    ).toThrow(PenochInputError);

    try {
      computeState({
        systemId: SYSTEM_ID,
        domain: TEST_DOMAIN_VALIDATED,
        confirmedObservations: [foreign],
        now: NOW,
        generateId: createSequentialIdGenerator('snapshot', 1)
      });
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(PenochInputError);
      expect((err as Error).message).toMatch(/systemId/);
      expect((err as Error).message).toMatch(/other-system/);
      expect((err as Error).message).toMatch(SYSTEM_ID);
    }
  });

  it('accepts observations whose systemId matches', () => {
    const obs = Array.from({ length: 5 }, (_, i) => mkConfirmed('negative_event', 'HIGH', i + 1));
    const { snapshot } = runCompute(obs);
    expect(snapshot.systemId).toBe(SYSTEM_ID);
    expect(snapshot.confirmedObservationCount).toBe(5);
  });
});

describe('integrity: previousSnapshot systemId mismatch is incompatible', () => {
  it('checkSnapshotCompatibility reports SYSTEM_ID_MISMATCH', () => {
    const base = runCompute(
      Array.from({ length: 5 }, (_, i) => mkConfirmed('negative_event', 'HIGH', i + 1))
    ).snapshot;
    const foreign = { ...base, systemId: 'foreign-system-99' };
    const result = checkSnapshotCompatibility(
      foreign,
      TEST_DOMAIN_VALIDATED.hash,
      TEST_DOMAIN_VALIDATED.model.version,
      SYSTEM_ID
    );
    expect(result.compatible).toBe(false);
    expect(result.reasons.some((r) => r.startsWith('SYSTEM_ID_MISMATCH'))).toBe(true);
  });

  it('engine treats foreign previousSnapshot as incompatible: direction UNKNOWN, no material changes', () => {
    const first = runCompute(
      Array.from({ length: 5 }, (_, i) => mkConfirmed('negative_event', 'HIGH', i + 1))
    );
    // Same observation set, but previous claims a different system.
    const foreignPrevious = { ...first.snapshot, systemId: 'foreign-system-99' };
    const second = computeState({
      systemId: SYSTEM_ID,
      domain: TEST_DOMAIN_VALIDATED,
      confirmedObservations: Array.from({ length: 6 }, (_, i) =>
        mkConfirmed('negative_event', 'HIGH', i + 1)
      ),
      previousSnapshot: foreignPrevious,
      now: LATER,
      generateId: createSequentialIdGenerator('snapshot', 2),
      changeIdGenerator: createSequentialIdGenerator('change', 1),
      candidateIdGenerator: createSequentialIdGenerator('decision', 1)
    });

    expect(second.snapshot.direction.value).toBe('UNKNOWN');
    expect(second.snapshot.direction.compatible).toBe(false);
    expect(
      second.snapshot.direction.incompatibilityReasons.some((r) => r.startsWith('SYSTEM_ID_MISMATCH'))
    ).toBe(true);
    expect(second.snapshot.previousSnapshotId).toBeNull();
    expect(second.materialChanges).toEqual([]);
  });

  it('same-system previousSnapshot remains comparable (no regression)', () => {
    const first = runCompute(
      Array.from({ length: 5 }, (_, i) => mkConfirmed('negative_event', 'HIGH', i + 1))
    );
    const second = runCompute(
      Array.from({ length: 6 }, (_, i) => mkConfirmed('negative_event', 'HIGH', i + 1)),
      { previousSnapshot: first.snapshot, now: LATER, startSnapshotIndex: 2 }
    );
    expect(second.snapshot.direction.compatible).toBe(true);
    expect(second.snapshot.direction.value).not.toBe('UNKNOWN');
    expect(second.snapshot.previousSnapshotId).toBe(first.snapshot.id);
  });
});