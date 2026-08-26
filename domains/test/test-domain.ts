import type { DomainModel } from '../../src/penoch/types/index.js';

/**
 * SYSTEM TEST DOMAIN — deliberately SYNTHETIC (spec §35).
 *
 * These names and numbers are NOT a real ontology and carry NO real-world
 * meaning. Every value exists only to exercise deterministic engine behavior.
 * All numerical parameters use the mandatory provenance structure with
 * experimental=true so they can never be mistaken for validated knowledge.
 *
 * DO NOT evolve this into a manufacturing model. Manufacturing gets its own
 * domain package later, after the core is proven.
 */

export const TEST_DOMAIN_VERSION = 'test-domain-v1';
const BASIS = 'Synthetic value used only to verify engine behavior.';

function p(value: number) {
  return {
    value,
    experimental: true as const,
    basis: BASIS,
    modelVersion: TEST_DOMAIN_VERSION
  };
}

/** Direction thresholds: each bound carries independent provenance (spec §11). */
function pDir(slight: number, significant: number) {
  return { slight: p(slight), significant: p(significant) };
}

function pThr(value: number) {
  return {
    value,
    experimental: true as const,
    basis: BASIS,
    modelVersion: TEST_DOMAIN_VERSION
  };
}

export const TEST_DOMAIN: DomainModel = {
  id: 'penoch-test-domain',
  version: TEST_DOMAIN_VERSION,
  description:
    'Synthetic two-signal domain used exclusively to verify PENOCH engine behavior.',

  signals: [
    { id: 'signal_health', label: '[SYNTHETIC] Health', baseline: p(60), minimum: p(0), maximum: p(100) },
    { id: 'signal_pressure', label: '[SYNTHETIC] Pressure', baseline: p(40), minimum: p(0), maximum: p(100) }
  ],

  observationTypes: [
    {
      id: 'positive_event',
      label: '[SYNTHETIC] Positive event',
      polarityHint: 'POSITIVE',
      impacts: [
        { signalId: 'signal_health', delta: p(4) },
        { signalId: 'signal_pressure', delta: p(-3) }
      ]
    },
    {
      id: 'negative_event',
      label: '[SYNTHETIC] Negative event',
      polarityHint: 'NEGATIVE',
      impacts: [
        { signalId: 'signal_health', delta: p(-12) },
        { signalId: 'signal_pressure', delta: p(6) }
      ]
    },
    {
      id: 'pressure_event',
      label: '[SYNTHETIC] Pressure event',
      polarityHint: 'NEGATIVE',
      impacts: [
        { signalId: 'signal_health', delta: p(-4) },
        { signalId: 'signal_pressure', delta: p(14) }
      ]
    }
  ],

  metrics: [
    {
      id: 'system_stability',
      label: '[SYNTHETIC] System Stability',
      inputs: [
        { signalId: 'signal_health', weight: p(0.6), orientation: 'POSITIVE' },
        { signalId: 'signal_pressure', weight: p(0.4), orientation: 'INVERSE' }
      ],
      minimum: p(0),
      maximum: p(100)
    }
  ],

  phases: [
    {
      id: 'stressed',
      label: '[SYNTHETIC] Stressed',
      priority: 20,
      tieBreaker: 20,
      conditions: {
        kind: 'and',
        conditions: [
          { kind: 'comparison', scope: 'metric', targetId: 'system_stability', operator: '<=', operand: pThr(35) },
          { kind: 'comparison', scope: 'signal', targetId: 'signal_pressure', operator: '>=', operand: pThr(55) }
        ]
      }
    },
    {
      id: 'nominal',
      label: '[SYNTHETIC] Nominal',
      priority: 10,
      tieBreaker: 10,
      conditions: {
        kind: 'comparison',
        scope: 'metric',
        targetId: 'system_stability',
        operator: '>=',
        operand: pThr(65)
      }
    },
    {
      id: 'transitional',
      label: '[SYNTHETIC] Transitional',
      priority: 0,
      tieBreaker: 0,
      isDefault: true
    }
  ],

  directionRules: [
    {
      id: 'dr_system_stability',
      target: { kind: 'metric', id: 'system_stability' },
      orientation: 'POSITIVE',
      thresholds: pDir(3, 10)
    },
    {
      id: 'dr_signal_health',
      target: { kind: 'signal', id: 'signal_health' },
      orientation: 'POSITIVE',
      thresholds: pDir(3, 10)
    },
    {
      id: 'dr_signal_pressure',
      target: { kind: 'signal', id: 'signal_pressure' },
      orientation: 'INVERSE',
      thresholds: pDir(3, 10)
    }
  ],

  materialChangeRules: [
    {
      id: 'mcr_phase_transition',
      triggerType: 'PHASE_TRANSITION',
      severity: 'WARNING',
      label: 'Structural phase changed'
    },
    {
      id: 'mcr_pressure_critical',
      triggerType: 'SIGNAL_THRESHOLD_BREACH',
      targetRef: { kind: 'signal', id: 'signal_pressure' },
      direction: 'ABOVE',
      threshold: pThr(55),
      severity: 'CRITICAL',
      label: 'Synthetic pressure above critical threshold'
    }
  ],

  decisionTriggerRules: [
    {
      id: 'dtr_intervention_review',
      onChangeType: 'PHASE_TRANSITION',
      severityAtLeast: 'INFO',
      questionTemplate:
        'Structural phase changed to {phase} for {system} ({changeType}). Should intervention be evaluated?'
    }
  ]
};
