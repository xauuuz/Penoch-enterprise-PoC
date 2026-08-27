from pathlib import Path

# ========== domain ==========
Path('domains/metropt3/metropt3-domain.ts').write_text(r'''/**
 * METROPT3 DOMAIN — APU air compressor (v1, frozen preregistration).
 *
 * Layer B only. No Layer C (failure/maintenance). All numerics experimental.
 * Mirrors battery pattern: structural decline/improvement + zero-weight context.
 */
import type { DomainModel } from "../../src/penoch/types/index.js";
import { prepareDomainStrict } from "../../src/penoch/domain/prepare.js";
import type { ValidatedDomainBranded } from "../../src/penoch/types/domain.js";

export const METROPT3_DOMAIN_VERSION = "metropt3-v1";
export const HEALTH_SIGNAL_ID = "signal_apu_health_tendency";
export const INTEGRITY_METRIC_ID = "metric_apu_integrity";

function p(value: number, basis: string) {
  return { value, experimental: true as const, basis, modelVersion: METROPT3_DOMAIN_VERSION };
}

const STEP =
  "EXPERIMENTAL integrity step on 0-100 scale per Y-promoted multi-family block; " +
  "frozen pre-Layer-C in metropt3-v1 implementation; not calibrated to failure labels.";

export const METROPT3_DOMAIN: DomainModel = {
  id: "penoch-metropt3-apu",
  version: METROPT3_DOMAIN_VERSION,
  description:
    "MetroPT3 APU ontology: load-conditioned multi-family structural tendencies " +
    "(pressure delivery / panel-reservoir / motor / thermal / dryer) promote bidirectionally. " +
    "Protection/context (F6) carries zero structural weight.",

  signals: [
    {
      id: HEALTH_SIGNAL_ID,
      label: "[METROPT3] APU Health Tendency",
      baseline: p(60, "EXPERIMENTAL mid-high start; headroom for adverse and recovery."),
      minimum: p(0, "Floor."),
      maximum: p(100, "Ceiling.")
    }
  ],

  observationTypes: [
    {
      id: "metro_structural_decline",
      label: "[METROPT3] Cross-family structural decline promoted",
      polarityHint: "NEGATIVE",
      impacts: [{ signalId: HEALTH_SIGNAL_ID, delta: p(-16, STEP + " Decline tier.") }]
    },
    {
      id: "metro_structural_improvement",
      label: "[METROPT3] Cross-family structural recovery promoted",
      polarityHint: "POSITIVE",
      impacts: [
        {
          signalId: HEALTH_SIGNAL_ID,
          delta: p(10, STEP + " Recovery tier (smaller than decline; adversarial default).")
        }
      ]
    },
    {
      id: "metro_context_notice",
      label: "[METROPT3] Protection/context notice (F6)",
      polarityHint: "NEGATIVE",
      impacts: [
        {
          signalId: HEALTH_SIGNAL_ID,
          delta: p(0, "F6 context-only; zero structural weight by preregistration.")
        }
      ]
    }
  ],

  metrics: [
    {
      id: INTEGRITY_METRIC_ID,
      label: "[METROPT3] APU Integrity",
      inputs: [
        {
          signalId: HEALTH_SIGNAL_ID,
          weight: p(1.0, "Single-input identity metric."),
          orientation: "POSITIVE"
        }
      ],
      minimum: p(0, "Floor."),
      maximum: p(100, "Ceiling.")
    }
  ],

  phases: [
    {
      id: "degraded",
      label: "[METROPT3] Degraded",
      priority: 30,
      tieBreaker: 30,
      conditions: {
        kind: "comparison",
        scope: "metric",
        targetId: INTEGRITY_METRIC_ID,
        operator: "<=",
        operand: p(38, "EXPERIMENTAL late degraded envelope.")
      }
    },
    {
      id: "healthy",
      label: "[METROPT3] Healthy band",
      priority: 20,
      tieBreaker: 20,
      conditions: {
        kind: "comparison",
        scope: "metric",
        targetId: INTEGRITY_METRIC_ID,
        operator: ">=",
        operand: p(72, "EXPERIMENTAL healthy envelope near baseline.")
      }
    },
    {
      id: "watch",
      label: "[METROPT3] Watch / aging",
      priority: 10,
      tieBreaker: 10,
      conditions: {
        kind: "comparison",
        scope: "metric",
        targetId: INTEGRITY_METRIC_ID,
        operator: "<=",
        operand: p(58, "EXPERIMENTAL mid watch cut.")
      }
    },
    {
      id: "establishing",
      label: "[METROPT3] Establishing",
      priority: 0,
      tieBreaker: 0,
      conditions: { kind: "always" }
    }
  ],

  materialChangeRules: [
    {
      id: "metro_material_integrity_drop",
      label: "Material integrity drop",
      priority: 10,
      when: {
        kind: "comparison",
        scope: "metric",
        targetId: INTEGRITY_METRIC_ID,
        operator: "<=",
        operand: p(45, "EXPERIMENTAL material-change cut on integrity.")
      }
    }
  ],

  decisionCandidateRules: [
    {
      id: "metro_decision_degraded",
      label: "Decision when degraded",
      priority: 10,
      when: {
        kind: "comparison",
        scope: "metric",
        targetId: INTEGRITY_METRIC_ID,
        operator: "<=",
        operand: p(38, "Align with degraded phase cut.")
      }
    }
  ]
};

export function prepareMetropt3Domain(): ValidatedDomainBranded {
  return prepareDomainStrict(METROPT3_DOMAIN);
}
''', encoding='utf-8')
print('domain', Path('domains/metropt3/metropt3-domain.ts').stat().st_size)
