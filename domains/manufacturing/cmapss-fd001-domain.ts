import type { DomainModel } from '../../src/penoch/types/index.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import type { ValidatedDomainBranded } from '../../src/penoch/types/domain.js';

/**
 * MANUFACTURING DOMAIN MODEL — NASA C-MAPSS FD001 (Milestone 2).
 *
 * Designed AFTER profiling (artifacts/cmapss-profile.md), and deliberately
 * minimal: one degradation signal built from the 12-sensor coherent cohort,
 * one inverse health metric, two phases, two direction rules, three rules for
 * changes/triggers. Values are EXPERIMENTAL heuristics informed by the
 * profile — none are validated industrial standards. The PENOCH core is used
 * exactly as shipped; this file is ordinary domain configuration.
 */

export const MANUFACTURING_DOMAIN_VERSION = 'cmapss-fd001-mfg-v1';

export const COHORT_RISING = ['s2', 's3', 's4', 's8', 's11', 's13', 's15', 's17'] as const;
export const COHORT_FALLING = ['s7', 's12', 's20', 's21'] as const;
export const DEGRADATION_SIGNAL_ID = 'signal_degradation_index';
export const HEALTH_METRIC_ID = 'metric_structural_health';

function p(value: number, basis: string) {
  return {
    value,
    experimental: true,
    basis,
    modelVersion: MANUFACTURING_DOMAIN_VERSION
  };
}

const DELTA_BASIS =
  'EXPERIMENTAL heuristic informed by artifacts/cmapss-profile.md: one ' +
  'coherent evidence window (k-of-12 cohort sensors deviating >= z 1.0) is ' +
  'worth a fixed step on a 0-100 index; magnitudes are engineering choices, ' +
  'not calibrated industrial constants.';
const SCALE_BASIS =
  'EXPERIMENTAL heuristic expressed as a fraction of the fixed 0-100 scale.';

export const MANUFACTURING_DOMAIN: DomainModel = {
  id: 'penoch-manufacturing-cmapss-fd001',
  version: MANUFACTURING_DOMAIN_VERSION,
  description:
    'Minimal C-MAPSS FD001 degradation ontology: coherent 12-sensor cohort ' +
    'evidence accumulates a degradation index; inverse health metric drives ' +
    'phase/direction/change/decision layers. Data-derived sensor selection; ' +
    'heuristic magnitudes.',

  signals: [
    {
      id: DEGRADATION_SIGNAL_ID,
      label: '[CMAPSS-FD001] Degradation Index',
      // Zero by construction: absence of coherent evidence means no accumulated degradation.
      baseline: p(0, 'DATA-DERIVED convention: index starts at zero before any coherent cohort evidence.'),
      minimum: p(0, 'Index floor; cohort evidence only ever increases the raw sum.'),
      maximum: p(100, 'Fixed percent-like scale chosen for interpretability.')
    }
  ],

  observationTypes: [
    {
      id: 'sensor_cohort_drift',
      label: '[CMAPSS-FD001] Coherent cohort drift window',
      polarityHint: 'NEGATIVE',
      impacts: [
        { signalId: DEGRADATION_SIGNAL_ID, delta: p(8, DELTA_BASIS) }
      ]
    },
    {
      id: 'sensor_cohort_acceleration',
      label: '[CMAPSS-FD001] Strong cohort acceleration window',
      polarityHint: 'NEGATIVE',
      impacts: [
        { signalId: DEGRADATION_SIGNAL_ID, delta: p(18, DELTA_BASIS + ' Acceleration tier: cohort median z >= 2.0.') }
      ]
    }
  ],

  metrics: [
    {
      id: HEALTH_METRIC_ID,
      label: '[CMAPSS-FD001] Structural Health',
      inputs: [
        {
          signalId: DEGRADATION_SIGNAL_ID,
          weight: p(1.0, 'Single-input identity metric; weight fixed by construction.'),
          orientation: 'INVERSE'
        }
      ],
      minimum: p(0, 'Mirror of index floor.'),
      maximum: p(100, 'Mirror of index ceiling.')
    }
  ],

  phases: [
    {
      id: 'degraded',
      label: '[CMAPSS-FD001] Degraded',
      priority: 20,
      tieBreaker: 20,
      conditions: {
        kind: 'comparison',
        scope: 'metric',
        targetId: HEALTH_METRIC_ID,
        operator: '<=',
        operand: p(
          55,
          'EXPERIMENTAL: mid-scale health cut. Corresponds to cumulative ' +
            'index >= 45 from repeated coherent windows.'
        )
      }
    },
    {
      id: 'healthy',
      label: '[CMAPSS-FD001] Healthy',
      priority: 10,
      tieBreaker: 10,
      conditions: {
        kind: 'comparison',
        scope: 'metric',
        targetId: HEALTH_METRIC_ID,
        operator: '>=',
        operand: p(
          90,
          'EXPERIMENTAL: leaving this envelope means at least one further ' +
            'coherent evidence window beyond the first (index > 10).'
        )
      }
    },
    {
      id: 'watch',
      label: '[CMAPSS-FD001] Watch',
      priority: 0,
      tieBreaker: 0,
      isDefault: true
    }
  ],

  directionRules: [
    {
      id: 'dr_health',
      target: { kind: 'metric', id: HEALTH_METRIC_ID },
      orientation: 'POSITIVE',
      thresholds: {
        slight: p(3, SCALE_BASIS),
        significant: p(10, SCALE_BASIS)
      }
    },
    {
      id: 'dr_degradation_index',
      target: { kind: 'signal', id: DEGRADATION_SIGNAL_ID },
      orientation: 'INVERSE',
      thresholds: {
        slight: p(3, SCALE_BASIS),
        significant: p(10, SCALE_BASIS)
      }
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
      id: 'mcr_degradation_critical',
      triggerType: 'SIGNAL_THRESHOLD_BREACH',
      targetRef: { kind: 'signal', id: DEGRADATION_SIGNAL_ID },
      direction: 'ABOVE',
      threshold: p(
        55,
        'EXPERIMENTAL: index past half-scale from repeated coherent windows.'
      ),
      severity: 'CRITICAL',
      label: 'Degradation index above critical threshold'
    }
  ],

  decisionTriggerRules: [
    {
      id: 'dtr_condition_inspection',
      onChangeType: 'PHASE_TRANSITION',
      severityAtLeast: 'INFO',
      questionTemplate:
        'Structural phase changed to {phase} for engine {system} ({changeType}). Should a maintenance inspection be scheduled?'
    },
    {
      id: 'dtr_degradation_critical_review',
      onChangeType: 'SIGNAL_THRESHOLD_BREACH',
      severityAtLeast: 'WARNING',
      questionTemplate:
        'Degradation index breached a critical bound for engine {system} ({changeType}). Should maintenance be escalated?'
    }
  ]
};

let cached: ValidatedDomainBranded | null = null;

/** Validated+hashed+frozen singleton for the manufacturing domain. */
export function prepareManufacturingDomain(): ValidatedDomainBranded {
  if (!cached) cached = prepareDomainStrict(MANUFACTURING_DOMAIN);
  return cached;
}
