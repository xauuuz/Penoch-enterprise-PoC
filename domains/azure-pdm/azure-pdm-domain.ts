import type { DomainModel } from '../../src/penoch/types/index.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import type { ValidatedDomainBranded } from '../../src/penoch/types/domain.js';

/**
 * AZURE PDM DOMAIN MODEL — DATA_TEST6 (fifth-plus-fleet PENOCH experiment).
 *
 * Fleet, bidirectional, minimal single-signal ontology shared across all 100
 * machines (each machine is its own independent systemId; this file defines
 * ONE domain used identically for every one of them).
 *
 * All numeric parameters are EXPERIMENTAL engineering choices recorded in
 * artifacts/azure-pdm-preregistration.md BEFORE any Layer-C access. No
 * asymmetry was introduced because CHARACTERIZE found no dataset-specific
 * basis for it (contrast with Battery/MetroPT3, which had specific
 * mechanistic reasons for their asymmetric choices).
 */
export const AZURE_PDM_DOMAIN_VERSION = 'azure-pdm-v1';
export const HEALTH_SIGNAL_ID = 'signal_machine_health_tendency';
export const INTEGRITY_METRIC_ID = 'metric_machine_integrity';

function p(value: number, basis: string) {
  return { value, experimental: true as const, basis, modelVersion: AZURE_PDM_DOMAIN_VERSION };
}

const STEP_BASIS =
  'EXPERIMENTAL symmetric step on 0-100 scale per cross-family structural ' +
  'event; preregistered in azure-pdm-preregistration.md §3/§4; no dataset-' +
  'specific basis found for asymmetry, so a neutral symmetric magnitude is used.';

export const AZURE_PDM_DOMAIN: DomainModel = {
  id: 'penoch-azure-pdm',
  version: AZURE_PDM_DOMAIN_VERSION,
  description:
    'Azure Predictive Maintenance fleet ontology: cross-family (volt/rotate/' +
    'pressure/vibration + corroboration-only error) structural tendencies ' +
    'accumulate bidirectionally into a per-machine health tendency signal. ' +
    'No regime or thermal/context family exists -- none was invented.',

  signals: [
    {
      id: HEALTH_SIGNAL_ID,
      label: '[AZURE-PDM] Machine Health Tendency',
      baseline: p(50, 'EXPERIMENTAL: centered baseline -- no basis found for asymmetric headroom in either direction.'),
      minimum: p(0, 'Floor.'),
      maximum: p(100, 'Ceiling.')
    }
  ],

  observationTypes: [
    {
      id: 'azure_pdm_structural_decline',
      label: '[AZURE-PDM] Cross-family structural decline promoted',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: HEALTH_SIGNAL_ID, delta: p(-15, STEP_BASIS) }]
    },
    {
      id: 'azure_pdm_structural_recovery',
      label: '[AZURE-PDM] Cross-family structural recovery promoted',
      polarityHint: 'POSITIVE',
      impacts: [{ signalId: HEALTH_SIGNAL_ID, delta: p(15, STEP_BASIS) }]
    }
  ],

  metrics: [
    {
      id: INTEGRITY_METRIC_ID,
      label: '[AZURE-PDM] Machine Integrity',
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
      label: '[AZURE-PDM] Critical',
      priority: 20,
      tieBreaker: 20,
      conditions: {
        kind: 'comparison', scope: 'metric', targetId: INTEGRITY_METRIC_ID,
        operator: '<=', operand: p(20, 'EXPERIMENTAL critical envelope, symmetric with healthy band around baseline 50.')
      }
    },
    {
      id: 'healthy',
      label: '[AZURE-PDM] Healthy',
      priority: 10,
      tieBreaker: 10,
      conditions: {
        kind: 'comparison', scope: 'metric', targetId: INTEGRITY_METRIC_ID,
        operator: '>=', operand: p(80, 'EXPERIMENTAL healthy envelope, symmetric with critical band around baseline 50.')
      }
    },
    {
      id: 'watch',
      label: '[AZURE-PDM] Watch',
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
        slight: p(5, 'EXPERIMENTAL fraction-of-scale DoT bands.'),
        significant: p(15, 'EXPERIMENTAL fraction-of-scale DoT bands (one full event step).')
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
      threshold: p(20, 'EXPERIMENTAL critical integrity bound coinciding with the critical phase cut.'),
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
export function prepareAzurePdmDomain(): ValidatedDomainBranded {
  if (!cached) cached = prepareDomainStrict(AZURE_PDM_DOMAIN);
  return cached;
}
