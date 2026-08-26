import type { ModelParameter } from './parameters.js';
import type { Polarity } from './observations.js';
import type { SignalDefinition } from './signals.js';
import type { MetricDefinition } from './metrics.js';
import type { PhaseDefinition } from './phases.js';
import type { DirectionRule } from './direction.js';
import type { MaterialChangeRule } from './changes.js';
import type { DecisionTriggerRule } from './decisions.js';

/**
 * One signed impact from an observation type onto a signal.
 * Positive and negative effects are represented EXPLICITLY via delta sign.
 */
export interface ObservationImpact {
  readonly signalId: string;
  readonly delta: ModelParameter<number>;
}

export interface ObservationTypeDefinition {
  readonly id: string;
  readonly label: string;
  /** Informational hint about typical statement sentiment; NOT used in computation. */
  readonly polarityHint?: Polarity;
  readonly impacts: readonly ObservationImpact[];
}

/**
 * Domain-neutral schema (spec §25). The engine knows NO domain-specific names —
 * everything domain-flavoured lives in instances of this schema.
 */
export interface DomainModel {
  readonly id: string;
  readonly version: string;
  readonly description?: string;

  readonly signals: readonly SignalDefinition[];
  readonly observationTypes: readonly ObservationTypeDefinition[];
  readonly metrics: readonly MetricDefinition[];
  readonly phases: readonly PhaseDefinition[];
  readonly directionRules: readonly DirectionRule[];
  readonly materialChangeRules: readonly MaterialChangeRule[];
  readonly decisionTriggerRules: readonly DecisionTriggerRule[];
}

/**
 * Branded wrapper produced ONLY by successful validation + preparation.
 * The deterministic engine refuses to run against anything else (fail loudly).
 */
export interface ValidatedDomain {
  readonly model: Readonly<DomainModel>;
  /** FNV-1a 64-bit hash over the canonical JSON of the model. */
  readonly hash: string;
}

declare const VALIDATED_DOMAIN_BRAND: unique symbol;
export type ValidatedDomainBranded = ValidatedDomain & {
  readonly [VALIDATED_DOMAIN_BRAND]: true;
};
