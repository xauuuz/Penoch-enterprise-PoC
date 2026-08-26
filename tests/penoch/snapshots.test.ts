import { describe, it, expect } from 'vitest';
import { ENGINE_VERSION } from '../../src/penoch/core/constants.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import { TEST_DOMAIN_VALIDATED, TEST_DOMAIN, mkConfirmed, runCompute, NOW, LATER } from './fixtures.js';

/**
 * SNAPSHOTS & HASHES (spec §34 tests 31–34, §19/§21/§27/§32/§33).
 */
type Obs = ReturnType<typeof mkConfirmed>;
const FIVE_POS = (): Obs[] => [1, 2, 3, 4, 5].map((i) => mkConfirmed('positive_event', 'HIGH', i));

describe('snapshots and hashing', () => {
  it('#31 snapshot captures engine/domain identity and provenance anchors', () => {
    const { snapshot } = runCompute(FIVE_POS());
    expect(snapshot.id).toBe('snapshot_1'); // injected sequential generator
    expect(snapshot.systemId).toBe('test-system-01');
    expect(snapshot.engineVersion).toBe(ENGINE_VERSION);
    expect(snapshot.domainModelId).toBe('penoch-test-domain');
    expect(snapshot.domainModelVersion).toBe('test-domain-v1');
    expect(snapshot.domainModelHash).toBe(TEST_DOMAIN_VALIDATED.hash);
    expect(snapshot.observationSetHash).toMatch(/^[0-9a-f]{16}$/);
    expect(snapshot.confirmedObservationCount).toBe(5);
    expect(snapshot.previousSnapshotId).toBeNull();
    expect(snapshot.createdAt).toBe(NOW);
    // Immutable by convention AND by freezing:
    expect(Object.isFrozen(snapshot)).toBe(true);
  });

  it('#32 observation-set hash: stable across runs and order, sensitive to content', () => {
    const obs = FIVE_POS();
    const h1 = runCompute(obs).snapshot.observationSetHash;
    const h2 = runCompute(obs).snapshot.observationSetHash;
    expect(h1).toBe(h2);

    const shuffled = [...obs].reverse();
    expect(runCompute(shuffled).snapshot.observationSetHash).toBe(h1);

    // Same identities/statements — ONLY confidence changes -> different hash.
    const altered = obs.map((o, i) => (i === 0 ? { ...o, confidence: 'MEDIUM' as const } : o));
    expect(runCompute(altered).snapshot.observationSetHash).not.toBe(h1);
  });

  it('#33 domain model hash: byte-stable, sensitive to any content change', () => {
    const again = prepareDomainStrict(TEST_DOMAIN);
    expect(again.hash).toBe(TEST_DOMAIN_VALIDATED.hash);

    const tweaked = structuredClone(TEST_DOMAIN) as {
      -readonly [K in keyof typeof TEST_DOMAIN]: (typeof TEST_DOMAIN)[K];
    };
    tweaked.description = tweaked.description + ' (tweaked)';
    expect(prepareDomainStrict(tweaked).hash).not.toBe(TEST_DOMAIN_VALIDATED.hash);
  });

  it('#34 identical inputs => identical output; volatile inputs never touch computed state', () => {
    const obs = FIVE_POS();
    const a = runCompute(obs);
    const b = runCompute(obs);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b)); // whole result reproducible

    // Different clock + id seed: ids/timestamps differ, computed core must not.
    const c = runCompute(obs, { now: LATER, startSnapshotIndex: 7 });
    expect(c.snapshot.id).toBe('snapshot_7');
    expect(c.snapshot.createdAt).toBe(LATER);
    expect(c.snapshot.id).not.toBe(a.snapshot.id);

    const sigVals = (r: typeof a) =>
      r.snapshot.signals.map((s) => [s.signalId, s.value, s.deltaFromBaseline] as const);
    expect(sigVals(c)).toEqual(sigVals(a));
    expect(c.snapshot.metrics.map((m) => m.value)).toEqual(a.snapshot.metrics.map((m) => m.value));
    expect(c.snapshot.phase.phaseId).toBe(a.snapshot.phase.phaseId);
    expect(c.snapshot.phase.confidence).toBe(a.snapshot.phase.confidence);
    expect(c.snapshot.direction.value).toBe(a.snapshot.direction.value);
    expect(c.snapshot.observationSetHash).toBe(a.snapshot.observationSetHash);
  });
});
