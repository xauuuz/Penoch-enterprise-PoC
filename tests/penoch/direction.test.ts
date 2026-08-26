import { describe, it, expect } from 'vitest';
import { computeState } from '../../src/penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../src/penoch/core/ids.js';
import { NOW } from './fixtures.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import { TEST_DOMAIN, mkConfirmed, runCompute, TEST_DOMAIN_VALIDATED } from './fixtures.js';

/**
 * DIRECTION OF TRAVEL (spec §34 tests 35–42, §20/§21).
 * WORST_CASE_WINS_V1 over per-target classifications; UNKNOWN without a
 * compatible previous snapshot (engineVersion + domain version + hash checked).
 */
type Obs = ReturnType<typeof mkConfirmed>;
const H = 'signal_health';
const P = 'signal_pressure';

const posH = (n: number, start = 1): Obs[] =>
  Array.from({ length: n }, (_, i) => mkConfirmed('positive_event', 'HIGH', start + i));

/**
 * Produce a genuinely NEW domain generation: bump version AND re-stamp every
 * parameter modelVersion (validation enforces parameter/domain consistency).
 */
function reversion(model: typeof TEST_DOMAIN, version: string): typeof TEST_DOMAIN {
  const clone = structuredClone(model) as {
    -readonly [K in keyof typeof TEST_DOMAIN]: (typeof TEST_DOMAIN)[K];
  };
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node !== 'object' || node === null) return;
    const rec = node as Record<string, unknown>;
    if (typeof rec['modelVersion'] === 'string') rec['modelVersion'] = version;
    for (const key of Object.keys(rec)) walk(rec[key]);
  };
  walk(clone);
  clone.version = version;
  clone.description = clone.description + ' [' + version + ']';
  return clone;
}

describe('direction of travel', () => {
  it('#35 first snapshot => UNKNOWN with NO_PREVIOUS_SNAPSHOT', () => {
    const { snapshot } = runCompute(posH(5));
    expect(snapshot.direction.value).toBe('UNKNOWN');
    expect(snapshot.direction.compatible).toBe(false);
    expect(snapshot.direction.incompatibilityReasons).toEqual(['NO_PREVIOUS_SNAPSHOT']);
    expect(snapshot.direction.perTarget).toEqual([]);
    expect(snapshot.direction.previousSnapshotId).toBeNull();
    expect(snapshot.direction.policy).toBe('WORST_CASE_WINS_V1');
  });

  it('#36 compatible successor links back and evaluates per-target', () => {
    const s1 = runCompute(posH(5));
    const s2 = runCompute([...posH(5)], { previousSnapshot: s1.snapshot, startSnapshotIndex: 2 });
    expect(s2.snapshot.direction.compatible).toBe(true);
    expect(s2.snapshot.direction.incompatibilityReasons).toEqual([]);
    expect(s2.snapshot.direction.previousSnapshotId).toBe(s1.snapshot.id);
    expect(s2.snapshot.previousSnapshotId).toBe(s1.snapshot.id);
    expect(s2.snapshot.direction.perTarget.map((t) => t.targetId)).toEqual([
      'system_stability', H, P
    ]);
  });

  it('#37 IMPROVING when any target moves >= significant in the improving sense', () => {
    // Degraded baseline: 5 HIGH negatives -> health 0(clamped), pressure 70, stability 12.
    const s1 = runCompute([1, 2, 3, 4, 5].map((i) => mkConfirmed('negative_event', 'HIGH', i)));
    // Add 3 HIGH positives: health +12, pressure -9 (adj +9), stability +10.8 -> IMPROVING.
    const s2 = runCompute(
      [...Array.from({ length: 5 }, (_, i) => mkConfirmed('negative_event', 'HIGH', i + 1)),
       ...posH(3, 6)],
      { previousSnapshot: s1.snapshot, startSnapshotIndex: 2 }
    );
    expect(s2.snapshot.direction.value).toBe('IMPROVING');
  });

  it('#38 SLIGHTLY_IMPROVING between slight and significant thresholds', () => {
    const s1 = runCompute(posH(5));
    const s2 = runCompute(
      [...posH(5), ...Array.from({ length: 2 }, (_, i) => mkConfirmed('positive_event', 'MEDIUM', 10 + i))],
      { previousSnapshot: s1.snapshot, startSnapshotIndex: 2 }
    );
    // max |adjustedDelta| = 4.8 (health) — >=3 and <10 everywhere.
    expect(s2.snapshot.direction.value).toBe('SLIGHTLY_IMPROVING');
    expect(s2.snapshot.direction.perTarget.every((t) => Math.abs(t.adjustedDelta) < 10)).toBe(true);
  });

  it('#39 STABLE when every target moves below the slight threshold', () => {
    const s1 = runCompute(posH(5));
    const s2 = runCompute([...posH(5), mkConfirmed('positive_event', 'LOW', 10)], {
      previousSnapshot: s1.snapshot,
      startSnapshotIndex: 2
    });
    expect(s2.snapshot.direction.value).toBe('STABLE');
    expect(s2.snapshot.direction.perTarget.every((t) => Math.abs(t.adjustedDelta) < 3)).toBe(true);
  });

  it('#40 SLIGHTLY_DETERIORATING from small adverse movement', () => {
    const s1 = runCompute(posH(5));
    const s2 = runCompute([...posH(5), mkConfirmed('negative_event', 'LOW', 10)], {
      previousSnapshot: s1.snapshot,
      startSnapshotIndex: 2
    });
    // health -3.6 (slight deterioration), others below slight.
    expect(s2.snapshot.direction.value).toBe('SLIGHTLY_DETERIORATING');
  });

  it('#41 DETERIORATING dominates via worst-case-wins (orientation-adjusted)', () => {
    const s1 = runCompute(posH(5));
    const s2 = runCompute([...posH(5), mkConfirmed('negative_event', 'HIGH', 10)], {
      previousSnapshot: s1.snapshot,
      startSnapshotIndex: 2
    });
    // health -12 significant deterioration; pressure +6 raw but INVERSE -> adj -6.
    expect(s2.snapshot.direction.value).toBe('DETERIORATING');
    const pressureEval = s2.snapshot.direction.perTarget.find((t) => t.targetId === P)!;
    expect(pressureEval.rawDelta).toBeGreaterThan(0);
    expect(pressureEval.adjustedDelta).toBeLessThan(0); // inversion applied
    expect(pressureEval.orientation).toBe('INVERSE');
  });

  it('#42 incompatible snapshots => UNKNOWN, suppressed changes, precise reasons', () => {
    const s1 = runCompute(posH(5));

    // Same shape, bumped version + re-stamped parameters -> new hash AND new version.
    const v2model = reversion(TEST_DOMAIN, 'test-domain-v2');
    const v2 = prepareDomainStrict(v2model);
    expect(v2.hash).not.toBe(TEST_DOMAIN_VALIDATED.hash);

    const r2 = computeState({
      systemId: 'test-system-01',
      domain: v2,
      confirmedObservations: posH(5),
      previousSnapshot: s1.snapshot,
      now: NOW,
      generateId: createSequentialIdGenerator('snapshot', 1),
      changeIdGenerator: createSequentialIdGenerator('change', 1),
      candidateIdGenerator: createSequentialIdGenerator('decision', 1)
    });
    expect(r2.snapshot.direction.value).toBe('UNKNOWN');
    expect(r2.snapshot.direction.compatible).toBe(false);
    expect(
      r2.snapshot.direction.incompatibilityReasons.some((x) => x.startsWith('DOMAIN_MODEL_HASH_MISMATCH'))
    ).toBe(true);
    expect(
      r2.snapshot.direction.incompatibilityReasons.some((x) => x.includes('test-domain-v2'))
    ).toBe(true);
    // Material changes are suppressed across incompatible snapshots:
    expect(r2.materialChanges).toEqual([]);
    expect(r2.decisionCandidates).toEqual([]);

    // Engine-version mismatch ALONE also blocks comparison:
    const forgedPrev = { ...s1.snapshot, engineVersion: '0.0.9' };
    const s2b = runCompute(posH(5), { previousSnapshot: forgedPrev, startSnapshotIndex: 2 });
    expect(s2b.snapshot.direction.value).toBe('UNKNOWN');
    expect(s2b.snapshot.direction.incompatibilityReasons[0]).toContain('ENGINE_VERSION_MISMATCH');
  });
});
