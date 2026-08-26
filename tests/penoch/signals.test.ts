import { describe, it, expect } from 'vitest';
import { computeSignals } from '../../src/penoch/signals/computeSignals.js';
import { TEST_DOMAIN_VALIDATED, mkConfirmed } from './fixtures.js';

/**
 * SIGNAL COMPUTATION (spec §34 tests 15–21, §10).
 *   value = clamp(baseline + SUM(effectiveImpacts), min, max)
 * Baselines: health 60, pressure 40; bounds [0,100].
 */
const H = 'signal_health';

function healthWith(obs: ReturnType<typeof mkConfirmed>[]) {
  return computeSignals(obs, TEST_DOMAIN_VALIDATED, null).find((s) => s.signalId === H)!;
}

describe('signal computation', () => {
  it('#15 baseline with zero observations', () => {
    const states = computeSignals([], TEST_DOMAIN_VALIDATED, null);
    expect(states.map((s) => s.value)).toEqual([60, 40]);
    const health = states.find((s) => s.signalId === H)!;
    expect(health.explanation.clampedApplied).toBe(false);
    expect(health.explanation.impacts).toHaveLength(0);
    expect(health.deltaFromPrevious).toBeNull();
  });

  it('#16 single positive impact', () => {
    const health = healthWith([mkConfirmed('positive_event', 'HIGH', 1)]);
    expect(health.value).toBe(64);
    expect(health.explanation.totalEffectiveImpact).toBe(4);
    expect(health.explanation.unclampedValue).toBe(64);
    expect(health.deltaFromBaseline).toBe(4);
  });

  it('#17 single negative impact', () => {
    const health = healthWith([mkConfirmed('negative_event', 'HIGH', 1)]);
    expect(health.value).toBe(48);
    expect(health.explanation.totalEffectiveImpact).toBe(-12);
  });

  it('#18 multiple impacts aggregate exactly (mixed confidences)', () => {
    // +4 (HIGH) + 2.4 (MEDIUM) = 6.4
    const health = healthWith([
      mkConfirmed('positive_event', 'HIGH', 1),
      mkConfirmed('positive_event', 'MEDIUM', 2)
    ]);
    expect(health.explanation.totalEffectiveImpact).toBeCloseTo(6.4, 6);
    expect(health.value).toBeCloseTo(66.4, 6);
    expect(health.explanation.impacts).toHaveLength(2);
  });

  it('#19 minimum clamp engaged and explained', () => {
    // 6 x (-12) = -72 -> unclamped -12 -> clamped to 0
    const health = healthWith([1, 2, 3, 4, 5, 6].map((i) => mkConfirmed('negative_event', 'HIGH', i)));
    expect(health.explanation.unclampedValue).toBe(-12);
    expect(health.explanation.clampedApplied).toBe(true);
    expect(health.value).toBe(0);
    expect(health.explanation.finalValue).toBe(0);
  });

  it('#20 maximum clamp engaged and explained', () => {
    // 11 x (+4) = +44 -> unclamped 104 -> clamped to 100
    const health = healthWith([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) =>
      mkConfirmed('positive_event', 'HIGH', i)
    ));
    expect(health.explanation.unclampedValue).toBe(104);
    expect(health.explanation.clampedApplied).toBe(true);
    expect(health.value).toBe(100);
  });

  it('#21 contribution explanation is internally consistent', () => {
    const obs = [
      mkConfirmed('positive_event', 'HIGH', 1),
      mkConfirmed('negative_event', 'MEDIUM', 2),
      mkConfirmed('pressure_event', 'LOW', 3)
    ];
    const health = healthWith(obs);
    const e = health.explanation;
    // Formula reproduction from exposed primitives only:
    const sum = e.impacts.reduce((acc, s) => acc + s.effectiveImpact, 0);
    expect(e.totalEffectiveImpact).toBeCloseTo(sum, 6);
    expect(e.unclampedValue).toBeCloseTo(e.baseline + e.totalEffectiveImpact, 6);
    expect(e.finalValue).toBe(
      Math.min(Math.max(e.unclampedValue, e.bounds.minimum), e.bounds.maximum)
    );
    expect(health.contributingObservationIds).toHaveLength(3);
    expect(new Set(health.contributingObservationIds).size).toBe(3);
    // Every impact step traces back to a real observation id:
    for (const step of e.impacts) {
      expect(health.contributingObservationIds).toContain(step.observationId);
    }
  });
});
