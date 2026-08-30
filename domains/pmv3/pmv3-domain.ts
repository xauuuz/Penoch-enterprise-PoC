import type { DomainModel } from '../../src/penoch/types/index.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import type { ValidatedDomainBranded } from '../../src/penoch/types/domain.js';

/**
 * PMV3 DOMAIN MODEL — DATA_TEST9 (predictive_maintenance_v3.csv).
 *
 * Fleet, bidirectional, minimal single-signal ontology shared across all 20
 * machines. Unlike DATA_TEST7/8, this dataset has a genuine per-machine
 * chronology, so direction, persistence, recovery, and phase transition are
 * all genuinely exercisable here (artifacts/pmv3-preregistration.md §1).
 *
 * All numeric parameters are EXPERIMENTAL, frozen in
 * artifacts/pmv3-preregistration.md §5 BEFORE any Layer-C access, and
 * independently derived for this dataset rather than copied from any prior
 * domain's tuned values (phase cuts and direction thresholds use different
 * round numbers than Azure PdM's, with a fresh basis tied to this domain's
 * own step arithmetic).
 */
export const PMV3_DOMAIN_VERSION = 'pmv3-v1';
export const HEALTH_SIGNAL_ID = 'signal_machine_health_tendency';
export const INTEGRITY_METRIC_ID = 'metric_machine_integrity';

function p(value: number, basis: string) {
  return { value, experimental: true as const, basis, modelVersion: PMV3_DOMAIN_VERSION };
}

const STEP_BASIS =
  'EXPERIMENTAL symmetric step on 0-100 scale per cross-family structural ' +
  'event; preregistered in pmv3-preregistration.md §5; bidirectional because ' +
  'CHARACTERIZE found no one-sided physical justification for any of the 5 channels.';

export const PMV3_DOMAIN: DomainModel = {
  id: 'penoch-pmv3',
  version: PMV3_DOMAIN_VERSION,
  description:
    'PMV3 fleet ontology: cross-family (vibration/temperature/current/pressure/rpm) ' +
    'structural tendencies, regime-conditioned per (machine, operating_mode), ' +
    'accumulate bidirectionally into a per-machine health tendency signal.',

  signals: [
    {
      id: HEALTH_SIGNAL_ID,
      label: '[PMV3] Machine Health Tendency',
      baseline: p(50, 'EXPERIMENTAL: centered baseline -- no basis found for asymmetric headroom in either direction.'),
      minimum: p(0, 'Floor.'),
      maximum: p(100, 'Ceiling.')
    }
  ],

  observationTypes: [
    {
      id: 'pmv3_structural_decline',
      label: '[PMV3] Cross-family structural decline promoted',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: HEALTH_SIGNAL_ID, delta: p(-15, STEP_BASIS) }]
    },
    {
      id: 'pmv3_structural_recovery',
      label: '[PMV3] Cross-family structural recovery promoted',
      polarityHint: 'POSITIVE',
      impacts: [{ signalId: HEALTH_SIGNAL_ID, delta: p(15, STEP_BASIS) }]
    }
  ],

  metrics: [
    {
      id: INTEGRITY_METRIC_ID,
      label: '[PMV3] Machine Integrity',
      inputs: [
        {
          signalId: HEALTH_SIGNAL_ID,
          weight: p(1.0, 'Single-input identity metric (preregistration kept metric minimal).'),
          orientation: 'POSITIVE'
        }
      ],
      minimum: p(0, 'Mirror of signal floor.'),
      maximum: p(100, 'Mirror of signal ceiling.')
    }
  ],

  phases: [
    {
      id: 'critical',
      label: '[PMV3] Critical',
      priority: 20,
      tieBreaker: 20,
      conditions: {
        kind: 'comparison', scope: 'metric', targetId: INTEGRITY_METRIC_ID,
        operator: '<=', operand: p(25, 'EXPERIMENTAL symmetric quartile band below baseline 50, independently derived for this domain (preregistration §5).')
      }
    },
    {
      id: 'healthy',
      label: '[PMV3] Healthy',
      priority: 10,
      tieBreaker: 10,
      conditions: {
        kind: 'comparison', scope: 'metric', targetId: INTEGRITY_METRIC_ID,
        operator: '>=', operand: p(75, 'EXPERIMENTAL symmetric quartile band above baseline 50, independently derived for this domain (preregistration §5).')
      }
    },
    {
      id: 'watch',
      label: '[PMV3] Watch',
      priority: 0,
      tieBreaker: 0,
      isDefault: true
    }
  ],

  directionRules: [
    {
      id: 'dr_health_tendency',
      target: { kind: 'signal', id: HEALTH_SIGNAL_ID },
      orientation: 'POSITIVE',
      thresholds: {
        slight: p(6, 'EXPERIMENTAL: ~0.4x this domain\'s own HIGH-confidence effective step (15), freshly derived (preregistration §5).'),
        significant: p(18, 'EXPERIMENTAL: ~1.2x this domain\'s own HIGH-confidence effective step, freshly derived (preregistration §5).')
      }
    }
  ],

  materialChangeRules: [
    {
      id: 'mcr_phase_transition',
      triggerType: 'PHASE_TRANSITION',
      severity: 'WARNING',
      label: 'Machine structural phase changed'
    },
    {
      id: 'mcr_integrity_critical',
      triggerType: 'METRIC_THRESHOLD_BREACH',
      targetRef: { kind: 'metric', id: INTEGRITY_METRIC_ID },
      direction: 'BELOW',
      threshold: p(25, 'EXPERIMENTAL critical integrity bound coinciding with the critical phase cut.'),
      severity: 'CRITICAL',
      label: 'Machine integrity entered critical band'
    }
  ],

  decisionTriggerRules: [
    {
      id: 'dtr_phase_review',
      onChangeType: 'PHASE_TRANSITION',
      severityAtLeast: 'INFO',
      questionTemplate:
        'Machine structural phase changed to {phase} for {system} ({changeType}). Should an inspection be scheduled?'
    },
    {
      id: 'dtr_integrity_critical',
      onChangeType: 'METRIC_THRESHOLD_BREACH',
      severityAtLeast: 'WARNING',
      questionTemplate:
        'Machine integrity breached a critical bound for {system} ({changeType}). Should maintenance be escalated?'
    }
  ]
};

let cached: ValidatedDomainBranded | null = null;
export function preparePmv3Domain(): ValidatedDomainBranded {
  if (!cached) cached = prepareDomainStrict(PMV3_DOMAIN);
  return cached;
}
