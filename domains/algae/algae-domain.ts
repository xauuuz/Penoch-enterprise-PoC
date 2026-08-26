/**
 * ALGAE DOMAIN MODEL — NASA Ames S. platensis raceways (fourth-domain v1).
 *
 * Bidirectional culture ontology: biomass standing can rise (growth) or fall
 * (decline); nutrient stress and photo-physiology stress are separate axes.
 * Designed from artifacts/algae-dataset-audit.md (+ audit2). NOT derived from
 * C-MAPSS or Milling degradation ontologies.
 *
 * All numeric magnitudes are EXPERIMENTAL heuristics — not biological standards.
 */
import type { DomainModel } from '../../src/penoch/types/index.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import type { ValidatedDomainBranded } from '../../src/penoch/types/domain.js';

export const ALGAE_DOMAIN_VERSION = 'algae-raceway-v1';
export const BIOMASS_SIGNAL_ID = 'signal_biomass_standing';
export const NUTRIENT_STRESS_SIGNAL_ID = 'signal_nutrient_stress';
export const PHOTO_STRESS_SIGNAL_ID = 'signal_photo_stress';
export const VITALITY_METRIC_ID = 'metric_culture_vitality';

function p(value: number, basis: string) {
  return {
    value,
    experimental: true as const,
    basis,
    modelVersion: ALGAE_DOMAIN_VERSION
  };
}

const STEP =
  'EXPERIMENTAL step on 0-100 scale per causal evidence window; ' +
  'informed by algae-dataset-audit density/nutrient/PAM trajectories; ' +
  'not a calibrated bioprocess constant.';
const SCALE = 'EXPERIMENTAL fraction of fixed 0-100 interpretability scale.';

export const ALGAE_DOMAIN: DomainModel = {
  id: 'penoch-algae-raceway-v1',
  version: ALGAE_DOMAIN_VERSION,
  description:
    'S. platensis raceway culture ontology: bidirectional biomass standing, ' +
    'nutrient-stress and photo-stress axes combine into culture vitality. ' +
    'Supports development, stability, deterioration, and recovery semantics.',

  signals: [
    {
      id: BIOMASS_SIGNAL_ID,
      label: '[ALGAE] Biomass Standing',
      baseline: p(20, 'EXPERIMENTAL: modest baseline before confirmed growth evidence; not zero so early growth is visible as improvement.'),
      minimum: p(0, 'Floor.'),
      maximum: p(100, 'Ceiling.')
    },
    {
      id: NUTRIENT_STRESS_SIGNAL_ID,
      label: '[ALGAE] Nutrient Stress',
      baseline: p(0, 'No depletion evidence => no stress.'),
      minimum: p(0, 'Floor.'),
      maximum: p(100, 'Ceiling.')
    },
    {
      id: PHOTO_STRESS_SIGNAL_ID,
      label: '[ALGAE] Photo-physiology Stress',
      baseline: p(0, 'No PAM deterioration evidence => no stress.'),
      minimum: p(0, 'Floor.'),
      maximum: p(100, 'Ceiling.')
    }
  ],

  observationTypes: [
    {
      id: 'biomass_growth',
      label: '[ALGAE] Sustained biomass growth window (OD density)',
      polarityHint: 'POSITIVE',
      impacts: [{ signalId: BIOMASS_SIGNAL_ID, delta: p(10, STEP + ' Growth tier.') }]
    },
    {
      id: 'biomass_decline',
      label: '[ALGAE] Sustained biomass decline window (OD density)',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: BIOMASS_SIGNAL_ID, delta: p(-12, STEP + ' Decline tier (slightly stronger than growth to register deterioration).') }]
    },
    {
      id: 'nutrient_depletion',
      label: '[ALGAE] Nutrient depletion window (nitrate)',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: NUTRIENT_STRESS_SIGNAL_ID, delta: p(10, STEP + ' Depletion tier.') }]
    },
    {
      id: 'nutrient_relief',
      label: '[ALGAE] Nutrient relief / rebound window (nitrate rise)',
      polarityHint: 'POSITIVE',
      impacts: [{ signalId: NUTRIENT_STRESS_SIGNAL_ID, delta: p(-8, STEP + ' Relief tier.') }]
    },
    {
      id: 'photo_stress',
      label: '[ALGAE] Photosynthetic yield deterioration (PAM0)',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: PHOTO_STRESS_SIGNAL_ID, delta: p(10, STEP + ' PAM decline tier.') }]
    },
    {
      id: 'photo_recovery',
      label: '[ALGAE] Photosynthetic yield recovery (PAM0)',
      polarityHint: 'POSITIVE',
      impacts: [{ signalId: PHOTO_STRESS_SIGNAL_ID, delta: p(-10, STEP + ' PAM recovery tier.') }]
    },
    {
      id: 'env_context_notice',
      label: '[ALGAE] Shared environmental context notice (no structural weight)',
      polarityHint: 'NEGATIVE',
      impacts: [
        // Explicit zero: environment must not move culture structure by itself.
        { signalId: BIOMASS_SIGNAL_ID, delta: p(0, 'Shared env is context only; delta fixed at 0 by design.') }
      ]
    }
  ],

  metrics: [
    {
      id: VITALITY_METRIC_ID,
      label: '[ALGAE] Culture Vitality',
      inputs: [
        {
          signalId: BIOMASS_SIGNAL_ID,
          weight: p(0.55, 'EXPERIMENTAL: biomass standing dominates vitality.'),
          orientation: 'POSITIVE'
        },
        {
          signalId: NUTRIENT_STRESS_SIGNAL_ID,
          weight: p(0.25, 'EXPERIMENTAL: nutrient stress erodes vitality.'),
          orientation: 'INVERSE'
        },
        {
          signalId: PHOTO_STRESS_SIGNAL_ID,
          weight: p(0.20, 'EXPERIMENTAL: photo stress erodes vitality.'),
          orientation: 'INVERSE'
        }
      ],
      minimum: p(0, 'Floor.'),
      maximum: p(100, 'Ceiling.')
    }
  ],

  phases: [
    {
      id: 'stressed',
      label: '[ALGAE] Stressed / declining',
      priority: 30,
      tieBreaker: 30,
      conditions: {
        kind: 'comparison',
        scope: 'metric',
        targetId: VITALITY_METRIC_ID,
        operator: '<=',
        operand: p(35, 'EXPERIMENTAL: low vitality envelope.')
      }
    },
    {
      id: 'developing',
      label: '[ALGAE] Developing',
      priority: 20,
      tieBreaker: 20,
      conditions: {
        kind: 'comparison',
        scope: 'signal',
        targetId: BIOMASS_SIGNAL_ID,
        operator: '>=',
        operand: p(45, 'EXPERIMENTAL: sustained growth has lifted biomass standing.')
      }
    },
    {
      id: 'stable',
      label: '[ALGAE] Stable standing',
      priority: 10,
      tieBreaker: 10,
      conditions: {
        kind: 'comparison',
        scope: 'metric',
        targetId: VITALITY_METRIC_ID,
        operator: '>=',
        operand: p(50, 'EXPERIMENTAL: mid vitality without stress dominance.')
      }
    },
    {
      id: 'establishing',
      label: '[ALGAE] Establishing / early culture',
      priority: 0,
      tieBreaker: 0,
      isDefault: true
    }
  ],

  directionRules: [
    {
      id: 'dr_vitality',
      target: { kind: 'metric', id: VITALITY_METRIC_ID },
      orientation: 'POSITIVE',
      thresholds: {
        slight: p(3, SCALE),
        significant: p(8, SCALE)
      }
    },
    {
      id: 'dr_biomass',
      target: { kind: 'signal', id: BIOMASS_SIGNAL_ID },
      orientation: 'POSITIVE',
      thresholds: {
        slight: p(4, SCALE),
        significant: p(10, SCALE)
      }
    }
  ],

  materialChangeRules: [
    {
      id: 'mcr_phase_transition',
      triggerType: 'PHASE_TRANSITION',
      severity: 'WARNING',
      label: 'Culture structural phase changed'
    },
    {
      id: 'mcr_vitality_low',
      triggerType: 'METRIC_THRESHOLD_BREACH',
      targetRef: { kind: 'metric', id: VITALITY_METRIC_ID },
      direction: 'BELOW',
      threshold: p(35, 'EXPERIMENTAL: vitality entered stressed envelope.'),
      severity: 'CRITICAL',
      label: 'Culture vitality below stressed threshold'
    },
    {
      id: 'mcr_biomass_high',
      triggerType: 'SIGNAL_THRESHOLD_BREACH',
      targetRef: { kind: 'signal', id: BIOMASS_SIGNAL_ID },
      direction: 'ABOVE',
      threshold: p(55, 'EXPERIMENTAL: strong accumulated growth standing.'),
      severity: 'INFO',
      label: 'Biomass standing above development threshold'
    }
  ],

  decisionTriggerRules: [
    {
      id: 'dtr_phase_review',
      onChangeType: 'PHASE_TRANSITION',
      severityAtLeast: 'INFO',
      questionTemplate:
        'Culture phase changed to {phase} for raceway {system} ({changeType}). Review culture management?'
    },
    {
      id: 'dtr_vitality_critical',
      onChangeType: 'METRIC_THRESHOLD_BREACH',
      severityAtLeast: 'WARNING',
      questionTemplate:
        'Culture vitality breached a critical bound for raceway {system} ({changeType}). Escalate review?'
    }
  ]
};

let cached: ValidatedDomainBranded | null = null;

export function prepareAlgaeDomain(): ValidatedDomainBranded {
  if (!cached) cached = prepareDomainStrict(ALGAE_DOMAIN);
  return cached;
}

