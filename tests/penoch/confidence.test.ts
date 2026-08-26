import { describe, it, expect } from 'vitest';
import { CONFIDENCE_MULTIPLIERS } from '../../src/penoch/core/constants.js';
import { mkConfirmed, runCompute } from './fixtures.js';

/**
 * CONFIDENCE MULTIPLIERS (spec §34 tests 12–14, §9).
 *   effectiveImpact = configuredDelta x multiplier
 *   HIGH=1.0  MEDIUM=0.6  LOW=0.3
 * One HIGH negative_event: health delta -12, pressure delta +6.
 */

function healthOf(obs: ReturnType<typeof mkConfirmed>[]) {
  const { snapshot } = runCompute(obs);
  return {
    health: snapshot.signals.find((s) => s.signalId === 'signal_health')!,
    metric: snapshot.metrics.find((m) => m.metricId === 'system_stability')!
  };
}

describe('confidence multipliers', () => {
  it('#12 HIGH confidence applies the full impact (x1.0)', () => {
    const { health } = healthOf([mkConfirmed('negative_event', 'HIGH', 1)]);
    expect(CONFIDENCE_MULTIPLIERS.HIGH).toBe(1.0);
    expect(health.explanation.impacts[0]).toMatchObject({
      confidence: 'HIGH',
      multiplier: 1.0,
      configuredDelta: -12,
      effectiveImpact: -12
    });
    expect(health.value).toBeCloseTo(60 - 12, 6); // 48
  });

  it('#13 MEDIUM confidence attenuates the impact (x0.6)', () => {
    const { health } = healthOf([mkConfirmed('negative_event', 'MEDIUM', 1)]);
    expect(health.explanation.impacts[0]).toMatchObject({
      confidence: 'MEDIUM',
      multiplier: 0.6,
      configuredDelta: -12,
      effectiveImpact: -7.2
    });
    expect(health.value).toBeCloseTo(60 - 7.2, 6); // 52.8
  });

  it('#14 LOW confidence strongly attenuates the impact (x0.3)', () => {
    const { health } = healthOf([mkConfirmed('negative_event', 'LOW', 1)]);
    expect(health.explanation.impacts[0]).toMatchObject({
      confidence: 'LOW',
      multiplier: 0.3,
      configuredDelta: -12,
      effectiveImpact: -3.6
    });
    expect(health.value).toBeCloseTo(60 - 3.6, 6); // 56.4

    // Cross-check the metric consequence: h=56.4, p=41.8 -> inv 58.2
    // metric = 0.6*56.4 + 0.4*58.2 = 33.84 + 23.28 = 57.12
    const { metric } = healthOf([mkConfirmed('negative_event', 'LOW', 1)]);
    expect(metric.value).toBeCloseTo(57.12, 6);
  });
});
