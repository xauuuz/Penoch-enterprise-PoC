import type { DomainModel } from '../../src/penoch/types/index.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import type { ValidatedDomainBranded } from '../../src/penoch/types/domain.js';

/**
 * DISEASE/SYMPTOM DOMAIN MODEL — DATA_TEST7 (first non-longitudinal PENOCH
 * experiment: 42 independent systems, each with exactly one checkpoint,
 * ever -- see artifacts/disease-symptom-preregistration.md §0).
 *
 * The recovery observationType and direction-rule thresholds below are
 * registered only for schema symmetry with every prior PENOCH domain; both
 * are structurally guaranteed inert on this dataset (recovery is never
 * emitted by the adapter; direction requires a previousSnapshot, which is
 * always null here). This is stated in the preregistration before any code
 * was written, not discovered after the fact.
 */
export const DISEASE_SYMPTOM_DOMAIN_VERSION = 'disease-symptom-v1';
export const CONCERN_SIGNAL_ID = 'signal_symptom_evidence_tendency';
export const CONCERN_METRIC_ID = 'metric_symptom_concern';

function p(value: number, basis: string) {
  return { value, experimental: true as const, basis, modelVersion: DISEASE_SYMPTOM_DOMAIN_VERSION };
}

const STEP_BASIS =
  'EXPERIMENTAL symmetric step on 0-100 scale for the single possible cross-family ' +
  'structural finding per system; preregistered fresh in disease-symptom-preregistration.md ' +
  '§5, independently of any prior domain\'s tuned magnitude.';

export const DISEASE_SYMPTOM_DOMAIN: DomainModel = {
  id: 'penoch-disease-symptom',
  version: DISEASE_SYMPTOM_DOMAIN_VERSION,
  description:
    'Disease/symptom single-checkpoint ontology: cross-family symptom-presence ' +
    'agreement across 12 preregistered thematic families produces at most one ' +
    'structural finding per independent system. No chronology exists; recovery ' +
    'and direction are registered for schema completeness but are structurally ' +
    'inert on this dataset.',

  signals: [
    {
      id: CONCERN_SIGNAL_ID,
      label: '[DISEASE-SYMPTOM] Symptom Evidence Tendency',
      baseline: p(50, 'EXPERIMENTAL: centered baseline -- no basis found for asymmetric headroom.'),
      minimum: p(0, 'Floor.'),
      maximum: p(100, 'Ceiling.')
    }
  ],

  observationTypes: [
    {
      id: 'disease_symptom_structural_finding',
      label: '[DISEASE-SYMPTOM] Cross-family structural finding promoted',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: CONCERN_SIGNAL_ID, delta: p(-15, STEP_BASIS) }]
    },
    {
      id: 'disease_symptom_structural_clearance',
      label: '[DISEASE-SYMPTOM] Cross-family structural clearance (schema symmetry only; never emitted -- see preregistration §0/§4)',
      polarityHint: 'POSITIVE',
      impacts: [{ signalId: CONCERN_SIGNAL_ID, delta: p(15, STEP_BASIS) }]
    }
  ],

  metrics: [
    {
      id: CONCERN_METRIC_ID,
      label: '[DISEASE-SYMPTOM] Symptom Concern Level',
      inputs: [
        {
          signalId: CONCERN_SIGNAL_ID,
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
      id: 'flagged',
      label: '[DISEASE-SYMPTOM] Flagged',
      priority: 10,
      tieBreaker: 10,
      conditions: {
        kind: 'comparison', scope: 'metric', targetId: CONCERN_METRIC_ID,
        operator: '<=', operand: p(40, 'Midpoint between the only two reachable metric values (50 untouched, 35 after one event).')
      }
    },
    {
      id: 'baseline',
      label: '[DISEASE-SYMPTOM] Baseline (untouched)',
      priority: 0,
      tieBreaker: 0,
      isDefault: true
    }
  ],

  directionRules: [
    {
      id: 'dr_symptom_tendency',
      target: { kind: 'signal', id: CONCERN_SIGNAL_ID },
      orientation: 'POSITIVE',
      thresholds: {
        slight: p(7, 'Half of the single possible event step; structurally inert (no previousSnapshot ever exists to compare against).'),
        significant: p(15, 'Equal to the single possible event step; structurally inert for the same reason.')
      }
    }
  ],

  materialChangeRules: [
    {
      id: 'mcr_phase_transition',
      triggerType: 'PHASE_TRANSITION',
      severity: 'WARNING',
      label: 'Symptom evidence phase changed'
    }
  ],

  decisionTriggerRules: [
    {
      id: 'dtr_phase_review',
      onChangeType: 'PHASE_TRANSITION',
      severityAtLeast: 'INFO',
      questionTemplate:
        'Symptom evidence phase changed to {phase} for {system} ({changeType}). Should this case be reviewed?'
    }
  ]
};

let cached: ValidatedDomainBranded | null = null;
export function prepareDiseaseSymptomDomain(): ValidatedDomainBranded {
  if (!cached) cached = prepareDomainStrict(DISEASE_SYMPTOM_DOMAIN);
  return cached;
}
