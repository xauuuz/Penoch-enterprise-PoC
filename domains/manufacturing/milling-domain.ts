import type { DomainModel } from '../../src/penoch/types/index.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import type { ValidatedDomainBranded } from '../../src/penoch/types/domain.js';

/**
 * MILLING DOMAIN MODEL — NASA Milling / tool wear (Milestone 3).
 * Fresh ontology designed AFTER profiling DATA_TEST2/mill.mat (167 runs,
 * 16 tools, VB flank-wear labels). NOT derived from C-MAPSS: two interacting
 * signals (accumulating wear evidence + process stability, the latter moving
 * non-monotonically), an integrity metric mixing them, three lifecycle
 * phases, relational change rules. All magnitudes are EXPERIMENTAL.
 */

export const MILLING_DOMAIN_VERSION = 'nasa-milling-mfg-v1';
export const WEAR_SIGNAL_ID = 'signal_tool_wear_evidence';
export const STABILITY_SIGNAL_ID = 'signal_process_stability';
export const INTEGRITY_METRIC_ID = 'metric_tool_integrity';

function p(value: number, basis: string) {
  return { value, experimental: true, basis, modelVersion: MILLING_DOMAIN_VERSION };
}

const STEP_BASIS =
  'EXPERIMENTAL heuristic step on a 0-100 scale per coherent evidence window; not calibrated against any industrial wear standard.';

export const MILLING_DOMAIN: DomainModel = {
  id: 'penoch-manufacturing-nasa-milling',
  version: MILLING_DOMAIN_VERSION,
  description:
    'NASA Milling tool-wear ontology: coherent vibration/AE evidence accumulates a wear index; relational current-vs-vibration drift and table-vs-spindle instability modulate process stability; both combine into tool integrity.',
  signals: [
    {
      id: WEAR_SIGNAL_ID,
      label: '[MILLING] Tool Wear Evidence Index',
      baseline: p(0, 'Convention: zero coherent evidence => zero index.'),
      minimum: p(0, 'Floor: wear events never reduce the index.'),
      maximum: p(100, 'Fixed interpretability scale.')
    },
    {
      id: STABILITY_SIGNAL_ID,
      label: '[MILLING] Process Stability',
      baseline: p(100, 'Convention: process starts stable; instability erodes it.'),
      minimum: p(0, 'Shared scale floor.'),
      maximum: p(100, 'Shared scale ceiling.')
    }
  ],
  observationTypes: [
    {
      id: 'wear_coherent_drift',
      label: '[MILLING] Coherent vibration/AE drift window',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: WEAR_SIGNAL_ID, delta: p(10, STEP_BASIS) }]
    },
    {
      id: 'wear_acceleration',
      label: '[MILLING] Accelerated wear window (median ratio >= 1.8)',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: WEAR_SIGNAL_ID, delta: p(22, STEP_BASIS + ' Acceleration tier.') }]
    },
    {
      id: 'efficiency_drift',
      label: '[MILLING] Current/vibration efficiency divergence',
      polarityHint: 'NEGATIVE',
      impacts: [
        { signalId: WEAR_SIGNAL_ID, delta: p(6, STEP_BASIS + ' Relational tier.') },
        { signalId: STABILITY_SIGNAL_ID, delta: p(-10, 'EXPERIMENTAL: changed cutting mechanics signature.') }
      ]
    },
        {
      id: 'process_instability',
      label: '[MILLING] Table/spindle vibration disagreement',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: STABILITY_SIGNAL_ID, delta: p(-18, 'EXPERIMENTAL: vib_table vs vib_spindle ratio gap.') }]
    },
    {
      id: 'transient_burst_evidence',
      label: '[MILLING] Persistent transient burst in one channel window (v4)',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: WEAR_SIGNAL_ID, delta: p(12, STEP_BASIS + ' Asymmetric-but-persistent transient burst, single-channel allowed when persistent.') }]
    },
    {
      id: 'spectral_shift_evidence',
      label: '[MILLING] Persistent high-frequency energy shift in AE spindle (v4)',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: WEAR_SIGNAL_ID, delta: p(12, STEP_BASIS + ' Frequency-family proxy of wear-induced AE content shift.') }]
    }
  ]
  ,
  metrics: [
    {
      id: INTEGRITY_METRIC_ID,
      label: '[MILLING] Tool Integrity',
      inputs: [
        { signalId: WEAR_SIGNAL_ID, weight: p(0.7, 'EXPERIMENTAL: wear evidence dominates integrity.'), orientation: 'INVERSE' },
        { signalId: STABILITY_SIGNAL_ID, weight: p(0.3, 'EXPERIMENTAL: stability as secondary modifier.'), orientation: 'POSITIVE' }
      ],
      minimum: p(0, 'Scale floor.'),
      maximum: p(100, 'Scale ceiling.')
    }
  ],
  phases: [
    {
      id: 'worn_out',
      label: '[MILLING] Worn Out',
      priority: 20,
      tieBreaker: 20,
      conditions: {
        kind: 'comparison', scope: 'metric', targetId: INTEGRITY_METRIC_ID,
        operator: '<=', operand: p(40, 'EXPERIMENTAL: replacement-review cut.')
      }
    },
    {
      id: 'pristine',
      label: '[MILLING] Pristine',
      priority: 10,
      tieBreaker: 10,
      conditions: {
        kind: 'comparison', scope: 'metric', targetId: INTEGRITY_METRIC_ID,
        operator: '>=', operand: p(85, 'EXPERIMENTAL: near-baseline envelope.')
      }
    },
    { id: 'serviceable', label: '[MILLING] Serviceable', priority: 0, tieBreaker: 0, isDefault: true }
  ],
  directionRules: [
    {
      id: 'dr_integrity',
      target: { kind: 'metric', id: INTEGRITY_METRIC_ID },
      orientation: 'POSITIVE',
      thresholds: { slight: p(4, 'EXPERIMENTAL fraction of the 0-100 scale.'), significant: p(12, 'EXPERIMENTAL fraction of the 0-100 scale.') }
    },
    {
      id: 'dr_wear_index',
      target: { kind: 'signal', id: WEAR_SIGNAL_ID },
      orientation: 'INVERSE',
      thresholds: { slight: p(4, 'As dr_integrity.'), significant: p(12, 'As dr_integrity.') }
    }
  ],
  materialChangeRules: [
    { id: 'mcr_phase_transition', triggerType: 'PHASE_TRANSITION', severity: 'WARNING', label: 'Tool integrity phase changed' },
    {
      id: 'mcr_wear_advisory',
      triggerType: 'SIGNAL_THRESHOLD_BREACH',
      targetRef: { kind: 'signal', id: WEAR_SIGNAL_ID },
      direction: 'ABOVE',
      threshold: p(25, 'EXPERIMENTAL advisory band: elevated wear evidence; NOT failure-level.'),
      severity: 'WARNING',
      label: 'Elevated wear evidence (advisory)'
    },
    {
      id: 'mcr_wear_critical',
      triggerType: 'SIGNAL_THRESHOLD_BREACH',
      targetRef: { kind: 'signal', id: WEAR_SIGNAL_ID },
      direction: 'ABOVE',
      threshold: p(65, 'EXPERIMENTAL: past two-thirds scale.'),
      severity: 'CRITICAL',
      label: 'Wear evidence index above critical threshold'
    }
  ],
  decisionTriggerRules: [
    {
      id: 'dtr_tool_inspection',
      onChangeType: 'PHASE_TRANSITION',
      severityAtLeast: 'INFO',
      questionTemplate: 'Tool integrity phase changed to {phase} for case/tool {system} ({changeType}). Should the insert be inspected or replaced?'
    },
    {
      id: 'dtr_wear_escalation',
      onChangeType: 'SIGNAL_THRESHOLD_BREACH',
      severityAtLeast: 'WARNING',
      questionTemplate: 'Wear evidence breached a critical bound for case/tool {system} ({changeType}). Should machining be stopped?'
    }
  ]
};

let cached: ValidatedDomainBranded | null = null;
export function prepareMillingDomain(): ValidatedDomainBranded {
  if (!cached) cached = prepareDomainStrict(MILLING_DOMAIN);
  return cached;
}

