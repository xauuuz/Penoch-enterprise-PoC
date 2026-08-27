/**
 * BATTERY DOMAIN MODEL — NASA RW9 (fourth-domain experiment, frozen contract).
 *
 * Single-system, bidirectional technical-health ontology for an RW9 cell driven
 * through a random-walk C/D/R protocol. All numeric parameters are EXPERIMENTAL
 * engineering choices recorded in artifacts/battery-rw9-v1-run.json BEFORE any
 * reference-discharge capacity was read (see preregistration §5/§8).
 *
 * Layer separation: this file is battery interpretation (Layer B). It must not
 * know about capacity/SOH/fade — those are evaluation-only concepts.
 */
import type { DomainModel } from '../../src/penoch/types/index.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import type { ValidatedDomainBranded } from '../../src/penoch/types/domain.js';

export const BATTERY_DOMAIN_VERSION = 'battery-rw9-v1';
export const HEALTH_SIGNAL_ID = 'signal_technical_health_tendency';
export const INTEGRITY_METRIC_ID = 'metric_asset_integrity';

function p(value: number, basis: string) {
  return { value, experimental: true as const, basis, modelVersion: BATTERY_DOMAIN_VERSION };
}

const STEP_BASIS =
  'EXPERIMENTAL step on 0-100 scale per Y-promoted structural tendency; ' +
  'preregistered in battery-rw9-preregistration.md §3/§4; not calibrated to ' +
  'any electrochemical standard.';

export const BATTERY_DOMAIN: DomainModel = {
  id: 'penoch-battery-rw9',
  version: BATTERY_DOMAIN_VERSION,
  description:
    'RW9 single-cell ontology: cross-family structural tendencies (electrical / ' +
    'delivery / charging) accumulate bidirectionally into a technical-health ' +
    'tendency signal mirrored by an asset-integrity metric. Thermal/context ' +
    'information never enters structurally.',

  signals: [
    {
      id: HEALTH_SIGNAL_ID,
      label: '[BATTERY-RW9] Technical Health Tendency',
      baseline: p(60, 'EXPERIMENTAL: starts mid-high so early adverse promotion registers while headroom remains for improvement direction.'),
      minimum: p(0, 'Floor.'),
      maximum: p(100, 'Ceiling.')
    }
  ],

  observationTypes: [
    {
      id: 'battery_structural_decline',
      label: '[BATTERY-RW9] Cross-family structural decline promoted',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: HEALTH_SIGNAL_ID, delta: p(-18, STEP_BASIS + ' Decline tier.') }]
    },
    {
      id: 'battery_structural_improvement',
      label: '[BATTERY-RW9] Cross-family structural improvement promoted',
      polarityHint: 'POSITIVE',
      impacts: [
        { signalId: HEALTH_SIGNAL_ID, delta: p(12, STEP_BASIS + ' Improvement tier (deliberately smaller than decline: adversarial default).') }
      ]
    },
    {
      id: 'battery_context_notice',
      label: '[BATTERY-RW9] Thermal/context or inert-family notice',
      polarityHint: 'NEGATIVE',
      impacts: [
        // Context-only by construction (mirrors algae env pattern).
        { signalId: HEALTH_SIGNAL_ID, delta: p(0, 'Context observations carry zero structural weight by preregistered design.') }
      ]
    }
  ],

  metrics: [
    {
      id: INTEGRITY_METRIC_ID,
      label: '[BATTERY-RW9] Asset Integrity',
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
      id: 'degraded_late',
      label: '[BATTERY-RW9] Degraded (late)',
      priority: 30,
      tieBreaker: 30,
      conditions: {
        kind: 'comparison', scope: 'metric', targetId: INTEGRITY_METRIC_ID,
        operator: '<=', operand: p(35, 'EXPERIMENTAL late-envelope cut on the identity metric.')
      }
    },
    {
      id: 'healthy_reference',
      label: '[BATTERY-RW9] Healthy reference band',
      priority: 20,
      tieBreaker: 20,
      conditions: {
        kind: 'comparison', scope: 'metric', targetId: INTEGRITY_METRIC_ID,
        operator: '>=', operand: p(75, 'EXPERIMENTAL healthy envelope near baseline.')
      }
    },
    {
      id: 'aging',
      label: '[BATTERY-RW9] Aging',
      priority: 10,
      tieBreaker: 10,
      conditions: {
        kind: 'comparison', scope: 'metric', targetId: INTEGRITY_METRIC_ID,
        operator: '<=', operand: p(55, 'EXPERIMENTAL mid cut below which aging-band is eligible when not degraded/healthy.')
      }
    },
    {
      id: 'establishing',
      label: '[BATTERY-RW9] Establishing',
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
        slight: p(3, 'EXPERIMENTAL fraction-of-scale DoT bands, preregistered (§4 semantics allow both polarities).'),
        significant: p(8, 'EXPERIMENTAL fraction-of-scale DoT bands.')
      }
    }
  ],

  materialChangeRules: [
    {
      id: 'mcr_phase_transition',
      triggerType: 'PHASE_TRANSITION',
      severity: 'WARNING',
      label: 'Battery structural phase changed'
    },
    {
      id: 'mcr_integrity_critical',
      triggerType: 'METRIC_THRESHOLD_BREACH',
      targetRef: { kind: 'metric', id: INTEGRITY_METRIC_ID },
      direction: 'BELOW',
      threshold: p(35, 'EXPERIMENTAL critical integrity bound coinciding with degraded_late cut.'),
      severity: 'CRITICAL',
      label: 'Asset integrity entered critical band'
    },
    {
      id: 'mcr_health_caution',
      triggerType: 'SIGNAL_THRESHOLD_BREACH',
      targetRef: { kind: 'signal', id: HEALTH_SIGNAL_ID },
      direction: 'BELOW',
      threshold: p(45, 'EXPERIMENTAL caution bound prompting review-level attention.'),
      severity: 'INFO',
      label: 'Technical health tendency entered caution zone'
    }
  ],

  decisionTriggerRules: [
    {
      id: 'dtr_phase_review',
      onChangeType: 'PHASE_TRANSITION',
      severityAtLeast: 'INFO',
      questionTemplate:
        'Battery structural phase changed to {phase} ({changeType}). Review asset management?'
    },
    {
      id: 'dtr_integrity_critical',
      onChangeType: 'METRIC_THRESHOLD_BREACH',
      severityAtLeast: 'WARNING',
      questionTemplate:
        'Asset integrity breached a critical bound ({changeType}). Escalate battery review?'
    }
  ]
};

let cached: ValidatedDomainBranded | null = null;
export function prepareBatteryDomain(): ValidatedDomainBranded {
  if (!cached) cached = prepareDomainStrict(BATTERY_DOMAIN);
  return cached;
}
