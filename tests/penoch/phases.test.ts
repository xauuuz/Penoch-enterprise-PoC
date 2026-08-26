import { describe, it, expect } from 'vitest';
import type { PhaseDefinition, ConditionNode } from '../../src/penoch/types/phases.js';
import type { DomainModel, ValidatedDomainBranded } from '../../src/penoch/types/domain.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import { computeState } from '../../src/penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../src/penoch/core/ids.js';
import { PHASE_CONFIDENCE_METHOD } from '../../src/penoch/core/constants.js';
import { mkConfirmed, runCompute, SYSTEM_ID, NOW } from './fixtures.js';

/**
 * PHASE EVALUATION (spec §34 tests 26–30, §15–§18).
 * Evidence gate -> rule matching -> deterministic priority/tieBreaker resolution.
 */

type Obs = ReturnType<typeof mkConfirmed>;

function param(v: number) {
  return { value: v, experimental: true as const, basis: 'mini synthetic', modelVersion: 'mini-v1' };
}

function cmp(operator: '<=' | '>=', operand: number): ConditionNode {
  return { kind: 'comparison', scope: 'metric', targetId: 'm1', operator, operand: param(operand) };
}

/** Minimal single-signal/single-metric domain for resolution-order tests. */
function miniDomain(phases: readonly PhaseDefinition[]): ValidatedDomainBranded {
  const model: DomainModel = {
    id: 'mini-domain',
    version: 'mini-v1',
    description: 'Minimal synthetic domain for phase-resolution unit tests.',
    signals: [{ id: 's1', label: 's1', baseline: param(50), minimum: param(0), maximum: param(100) }],
    observationTypes: [
      { id: 'noop', label: 'noop', polarityHint: 'POSITIVE', impacts: [{ signalId: 's1', delta: param(0) }] }
    ],
    metrics: [
      {
        id: 'm1',
        label: 'm1',
        inputs: [{ signalId: 's1', weight: param(1), orientation: 'POSITIVE' }],
        minimum: param(0),
        maximum: param(100)
      }
    ],
    phases: [...phases],
    directionRules: [],
    materialChangeRules: [],
    decisionTriggerRules: []
  };
  return prepareDomainStrict(model);
}

function fiveNoop(): Obs[] {
  return [1, 2, 3, 4, 5].map((i) => mkConfirmed('noop', 'HIGH', i));
}

function phaseOf(domain: ValidatedDomainBranded, obs?: readonly Obs[]) {
  const { snapshot } = computeState({
    systemId: SYSTEM_ID,
    domain,
    confirmedObservations: obs ?? fiveNoop(),
    now: NOW,
    generateId: createSequentialIdGenerator('snapshot', 1)
  });
  return snapshot.phase;
}

/** Synthetic domain whose conditional rule matches at baseline (m=50 <= 70). */
function nominalLikeDomain(): ValidatedDomainBranded {
  return miniDomain([
    { id: 'nominal_like', label: 'n', priority: 10, tieBreaker: 1, conditions: cmp('<=', 70) },
    { id: 'safe', label: 's', priority: 0, tieBreaker: 0, isDefault: true }
  ]);
}

describe('phase evaluation', () => {
  it('#26 fewer than 5 confirmed => INSUFFICIENT_DATA even when a rule would match', () => {
    // Baseline stability 50 satisfies the <=70 rule; the evidence gate overrides anyway.
    const phase = phaseOf(nominalLikeDomain(), [1, 2, 3, 4].map((i) => mkConfirmed('noop', 'HIGH', i)));
    expect(phase.phaseId).toBe('insufficient_data');
    expect(phase.confidence).toBe('NONE');
    expect(phase.confidenceMethod).toBe('NONE');
    expect(phase.gate).toEqual({ required: 5, actual: 4 });
    expect(phase.matchedPhaseIds).toEqual([]);
    expect(phase.resolutionTrace).toContain('INSUFFICIENT_DATA');
    expect(phase.resolutionTrace).toContain('(4/5 confirmed observations)');
  });

  it('#27 exactly 5 observations pass the gate and classify NOMINAL', () => {
    const obs = [1, 2, 3, 4, 5].map((i) => mkConfirmed('positive_event', 'HIGH', i));
    const { snapshot } = runCompute(obs); // stability 78 >= 65
    expect(snapshot.phase.phaseId).toBe('nominal');
    expect(snapshot.phase.matchedPhaseIds).toEqual(['nominal']);
    expect(snapshot.phase.gate).toBeNull();
    expect(snapshot.phase.confidenceMethod).toBe(PHASE_CONFIDENCE_METHOD);
    // evidenceRatio=min(5/10,1)=0.5; avgMultiplier=1 -> score 0.75 -> MEDIUM
    expect(snapshot.phase.confidence).toBe('MEDIUM');
    expect(snapshot.phase.resolutionTrace).toContain("resolved by priority");
  });

  it('#28 STRESSED selected when its compound AND-condition matches', () => {
    // health 32, pressure 77 -> stability 28.4 (<=35) AND pressure >=55
    const obs: Obs[] = [
      mkConfirmed('positive_event', 'HIGH', 1),
      mkConfirmed('negative_event', 'HIGH', 2),
      mkConfirmed('negative_event', 'HIGH', 3),
      mkConfirmed('pressure_event', 'HIGH', 4),
      mkConfirmed('pressure_event', 'HIGH', 5)
    ];
    const { snapshot } = runCompute(obs);
    expect(snapshot.phase.phaseId).toBe('stressed');
    expect(snapshot.phase.matchedPhaseIds).toEqual(['stressed']);
    const trace = snapshot.phase.evaluatedPhases.find((p) => p.phaseId === 'stressed');
    expect(trace?.matched).toBe(true);
    expect(trace?.conditionTrace).toHaveLength(2); // both AND operands traced
  });

  it('#29 multiple matches resolve by highest priority regardless of declaration order', () => {
    const matchesBoth: PhaseDefinition[] = [
      { id: 'crisis', label: 'c', priority: 50, tieBreaker: 5, conditions: cmp('<=', 70) },
      { id: 'low_stress', label: 'l', priority: 10, tieBreaker: 0, conditions: cmp('<=', 70) },
      { id: 'safe', label: 's', priority: 0, tieBreaker: 0, isDefault: true }
    ];
    expect(phaseOf(miniDomain(matchesBoth)).phaseId).toBe('crisis');

    const swapped = miniDomain([...matchesBoth].reverse());
    expect(swapped.model.phases.map((p) => p.id)).toEqual(['safe', 'low_stress', 'crisis']);
    expect(phaseOf(swapped).phaseId).toBe('crisis'); // unchanged by declaration order
  });

  it('#30 equal priorities are broken by ascending tieBreaker, never declaration order', () => {
    const alpha: PhaseDefinition = { id: 'alpha', label: 'a', priority: 10, tieBreaker: 2, conditions: cmp('<=', 70) };
    const beta: PhaseDefinition = { id: 'beta', label: 'b', priority: 10, tieBreaker: 1, conditions: cmp('<=', 70) };
    const safe: PhaseDefinition = { id: 'safe', label: 's', priority: 0, tieBreaker: 0, isDefault: true };
    expect(phaseOf(miniDomain([alpha, beta, safe])).phaseId).toBe('beta');
    expect(phaseOf(miniDomain([beta, alpha, safe])).phaseId).toBe('beta');
  });
});
