import { describe, it, expect } from 'vitest';
import type { DomainModel } from '../../src/penoch/types/domain.js';
import type { ConfirmedObservation } from '../../src/penoch/types/observations.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import { computeState } from '../../src/penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../src/penoch/core/ids.js';
import { mkConfirmed, runCompute, TEST_DOMAIN, SYSTEM_ID, NOW } from './fixtures.js';

/**
 * METRIC AGGREGATION (spec §34 tests 22–25, §12–§14).
 * system_stability = (0.6*health + 0.4*inverse(pressure)) / 1.0
 * inverse(x) = 0 + 100 - x
 */

function stabilityOf(obs: ReturnType<typeof mkConfirmed>[]) {
  const { snapshot } = runCompute(obs);
  return {
    metric: snapshot.metrics.find((m) => m.metricId === 'system_stability')!,
    health: snapshot.signals.find((s) => s.signalId === 'signal_health')!.value,
    pressure: snapshot.signals.find((s) => s.signalId === 'signal_pressure')!.value
  };
}

/** Clone of the synthetic domain with narrow metric bounds to exercise clamping. */
function narrowBoundsDomain(): DomainModel {
  const draft = structuredClone(TEST_DOMAIN);
  (draft.metrics[0].minimum as { value: number }).value = 40;
  (draft.metrics[0].maximum as { value: number }).value = 60;
  return draft;
}

describe('metric aggregation', () => {
  it('#22 computes the documented weighted aggregation', () => {
    // 5 HIGH positives: health 80, pressure 25 -> inv 75
    // metric = 0.6*80 + 0.4*75 = 48 + 30 = 78
    const { metric, health, pressure } = stabilityOf(
      [1, 2, 3, 4, 5].map((i) => mkConfirmed('positive_event', 'HIGH', i))
    );
    expect(health).toBe(80);
    expect(pressure).toBe(25);
    expect(metric.value).toBeCloseTo(78, 6);
    const [hStep, pStep] = metric.explanation.inputs;
    expect(hStep.weightedContribution).toBeCloseTo(48, 6);
    expect(pStep.weightedContribution).toBeCloseTo(30, 6);
    expect(metric.explanation.normalizationDenominator).toBeCloseTo(1.0, 6);
  });

  it('#23 inverse orientation transforms pressure before weighting', () => {
    // 5 HIGH negatives: health 0 (clamped from -0? 60-60=0), pressure 70 -> inv 30
    // metric = 0.6*0 + 0.4*30 = 12  (pressure ROSE, metric FELL — explicit inversion)
    const { metric, pressure } = stabilityOf(
      [1, 2, 3, 4, 5].map((i) => mkConfirmed('negative_event', 'HIGH', i))
    );
    expect(pressure).toBe(70);
    const pStep = metric.explanation.inputs.find((s) => s.signalId === 'signal_pressure')!;
    expect(pStep.orientation).toBe('INVERSE');
    expect(pStep.transformedValue).toBeCloseTo(30, 6); // 100 - 70
    expect(metric.value).toBeCloseTo(12, 6);
  });

  it('#24 metric-level bounds clamp extreme aggregations', () => {
    const runNarrow = (obs: readonly ConfirmedObservation[]) => {
      const { snapshot } = computeState({
        systemId: SYSTEM_ID,
        domain: prepareDomainStrict(narrowBoundsDomain()),
        confirmedObservations: obs,
        now: NOW,
        generateId: createSequentialIdGenerator('snapshot', 1),
        changeIdGenerator: createSequentialIdGenerator('change', 1),
        candidateIdGenerator: createSequentialIdGenerator('decision', 1)
      });
      return snapshot.metrics.find((m) => m.metricId === 'system_stability')!;
    };

    // High side: 1 HIGH positive -> h64, p37 -> inv63
    // unclamped = 0.6*64 + 0.4*63 = 38.4 + 25.2 = 63.6 -> clamped to 60
    const hi = runNarrow([mkConfirmed('positive_event', 'HIGH', 1)]);
    expect(hi.explanation.unclampedValue).toBeCloseTo(63.6, 6);
    expect(hi.explanation.clampedApplied).toBe(true);
    expect(hi.value).toBe(60);

    // Low side: 3 HIGH negatives -> h24, p58 -> inv42
    // unclamped = 0.6*24 + 0.4*42 = 14.4 + 16.8 = 31.2 -> clamped to 40
    const lo = runNarrow([1, 2, 3].map((i) => mkConfirmed('negative_event', 'HIGH', i)));
    expect(lo.explanation.unclampedValue).toBeCloseTo(31.2, 6);
    expect(lo.explanation.clampedApplied).toBe(true);
    expect(lo.value).toBe(40);
  });

  it('#25 metric explanations expose full derivation', () => {
    const { metric } = stabilityOf([mkConfirmed('positive_event', 'HIGH', 1)]);
    const e = metric.explanation;
    expect(e.inputs).toHaveLength(2);
    for (const step of e.inputs) {
      expect(step.weightProvenance.experimental).toBe(true);
      expect(step.weightProvenance.basis.length).toBeGreaterThan(0);
      expect(step.weightProvenance.modelVersion).toBe('test-domain-v1');
    }
    const manual =
      e.inputs.reduce((acc, s) => acc + s.weightedContribution, 0) / e.normalizationDenominator;
    expect(e.unclampedValue).toBeCloseTo(manual, 6);
    expect(e.finalValue).toBeCloseTo(manual, 6);
    expect(e.clampedApplied).toBe(false);
    expect(metric.contributingObservationIds).toEqual(['obs_001']);
  });
});
