from pathlib import Path

# Fix domain to match battery schema
Path('domains/metropt3/metropt3-domain.ts').write_text(r'''/**
 * METROPT3 DOMAIN — APU air compressor (v1, frozen preregistration).
 * Layer B only. No Layer C. All numerics experimental.
 */
import type { DomainModel } from '../../src/penoch/types/index.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import type { ValidatedDomainBranded } from '../../src/penoch/types/domain.js';

export const METROPT3_DOMAIN_VERSION = 'metropt3-v1';
export const HEALTH_SIGNAL_ID = 'signal_apu_health_tendency';
export const INTEGRITY_METRIC_ID = 'metric_apu_integrity';

function p(value: number, basis: string) {
  return { value, experimental: true as const, basis, modelVersion: METROPT3_DOMAIN_VERSION };
}

const STEP =
  'EXPERIMENTAL integrity step on 0-100 scale per Y-promoted multi-family block; ' +
  'frozen pre-Layer-C in metropt3-v1; not calibrated to failure labels.';

export const METROPT3_DOMAIN: DomainModel = {
  id: 'penoch-metropt3-apu',
  version: METROPT3_DOMAIN_VERSION,
  description:
    'MetroPT3 APU ontology: load-conditioned multi-family structural tendencies promote bidirectionally. F6 context zero weight.',

  signals: [
    {
      id: HEALTH_SIGNAL_ID,
      label: '[METROPT3] APU Health Tendency',
      baseline: p(60, 'EXPERIMENTAL mid-high start.'),
      minimum: p(0, 'Floor.'),
      maximum: p(100, 'Ceiling.')
    }
  ],

  observationTypes: [
    {
      id: 'metro_structural_decline',
      label: '[METROPT3] Cross-family structural decline promoted',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: HEALTH_SIGNAL_ID, delta: p(-16, STEP + ' Decline.') }]
    },
    {
      id: 'metro_structural_improvement',
      label: '[METROPT3] Cross-family structural recovery promoted',
      polarityHint: 'POSITIVE',
      impacts: [{ signalId: HEALTH_SIGNAL_ID, delta: p(10, STEP + ' Recovery (smaller than decline).') }]
    },
    {
      id: 'metro_context_notice',
      label: '[METROPT3] Protection/context notice (F6)',
      polarityHint: 'NEGATIVE',
      impacts: [{ signalId: HEALTH_SIGNAL_ID, delta: p(0, 'F6 context-only zero weight.') }]
    }
  ],

  metrics: [
    {
      id: INTEGRITY_METRIC_ID,
      label: '[METROPT3] APU Integrity',
      inputs: [
        { signalId: HEALTH_SIGNAL_ID, weight: p(1.0, 'Identity metric.'), orientation: 'POSITIVE' }
      ],
      minimum: p(0, 'Floor.'),
      maximum: p(100, 'Ceiling.')
    }
  ],

  phases: [
    {
      id: 'degraded',
      label: '[METROPT3] Degraded',
      priority: 30,
      tieBreaker: 30,
      conditions: {
        kind: 'comparison',
        scope: 'metric',
        targetId: INTEGRITY_METRIC_ID,
        operator: '<=',
        operand: p(38, 'EXPERIMENTAL degraded envelope.')
      }
    },
    {
      id: 'healthy',
      label: '[METROPT3] Healthy band',
      priority: 20,
      tieBreaker: 20,
      conditions: {
        kind: 'comparison',
        scope: 'metric',
        targetId: INTEGRITY_METRIC_ID,
        operator: '>=',
        operand: p(72, 'EXPERIMENTAL healthy envelope.')
      }
    },
    {
      id: 'watch',
      label: '[METROPT3] Watch',
      priority: 10,
      tieBreaker: 10,
      conditions: {
        kind: 'comparison',
        scope: 'metric',
        targetId: INTEGRITY_METRIC_ID,
        operator: '<=',
        operand: p(58, 'EXPERIMENTAL watch cut.')
      }
    },
    {
      id: 'establishing',
      label: '[METROPT3] Establishing',
      priority: 0,
      tieBreaker: 0,
      isDefault: true
    }
  ],

  directionRules: [
    {
      id: 'dr_apu_health',
      target: { kind: 'signal', id: HEALTH_SIGNAL_ID },
      orientation: 'POSITIVE',
      thresholds: {
        slight: p(3, 'EXPERIMENTAL DoT band.'),
        significant: p(8, 'EXPERIMENTAL DoT band.')
      }
    }
  ],

  materialChangeRules: [
    {
      id: 'mcr_phase_transition',
      triggerType: 'PHASE_TRANSITION',
      severity: 'WARNING',
      label: 'APU structural phase changed'
    },
    {
      id: 'mcr_integrity_critical',
      triggerType: 'METRIC_THRESHOLD_BREACH',
      targetRef: { kind: 'metric', id: INTEGRITY_METRIC_ID },
      direction: 'BELOW',
      threshold: p(38, 'EXPERIMENTAL critical integrity bound.'),
      severity: 'CRITICAL',
      label: 'APU integrity entered critical band'
    }
  ],

  decisionTriggerRules: [
    {
      id: 'dtr_phase_review',
      onChangeType: 'PHASE_TRANSITION',
      severityAtLeast: 'INFO',
      questionTemplate: 'APU phase changed to {phase} ({changeType}). Review?'
    },
    {
      id: 'dtr_integrity_critical',
      onChangeType: 'METRIC_THRESHOLD_BREACH',
      severityAtLeast: 'WARNING',
      questionTemplate: 'APU integrity critical ({changeType}). Escalate?'
    }
  ]
};

let cached: ValidatedDomainBranded | null = null;
export function prepareMetropt3Domain(): ValidatedDomainBranded {
  if (!cached) cached = prepareDomainStrict(METROPT3_DOMAIN);
  return cached;
}
''', encoding='utf-8')

# Fix pipeline computeState call
p = Path('src/adapters/metropt3/pipeline.ts')
t = p.read_text(encoding='utf-8')
t = t.replace(
'''import { computeState } from '../../penoch/core/engine.js';
import type { ValidatedDomainBranded } from '../../penoch/types/domain.js';''',
'''import { computeState } from '../../penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../penoch/core/ids.js';
import type { ValidatedDomainBranded } from '../../penoch/types/domain.js';'''
)
t = t.replace(
'''    const result = computeState({
      systemId: METROPT3_SYSTEM_ID,
      domain,
      observations: confirmedAccum,
      previousSnapshot: prevSnapshot,
      now,
      snapshotId: `snap_metro_${String(snapshotIdx++).padStart(5, '0')}`
    });''',
'''    const result = computeState({
      systemId: METROPT3_SYSTEM_ID,
      domain,
      confirmedObservations: confirmedAccum,
      previousSnapshot: prevSnapshot,
      now,
      generateId: createSequentialIdGenerator(`metro_snap_${snapshotIdx++}_`)
    });'''
)
p.write_text(t, encoding='utf-8')
print('fixed domain+pipeline')
