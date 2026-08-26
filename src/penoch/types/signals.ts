import type { ModelParameter } from './parameters.js';
import type { ConfidenceLevel } from './observations.js';

/**
 * Signals are first-order structural variables (spec §10).
 * signal = clamp(baseline + Σ effective confirmed impacts, min, max)
 * Bounds and baseline are configuration, never engine assumptions.
 */
export interface SignalDefinition {
  readonly id: string;
  readonly label: string;
  readonly baseline: ModelParameter<number>;
  readonly minimum: ModelParameter<number>;
  readonly maximum: ModelParameter<number>;
}

/** One effective impact applied to a signal, fully traceable. */
export interface EffectiveImpactStep {
  readonly observationId: string;
  readonly observationType: string;
  readonly confidence: ConfidenceLevel;
  readonly multiplier: number;
  readonly configuredDelta: number;
  readonly effectiveImpact: number;
}

export interface SignalExplanation {
  readonly baseline: number;
  readonly baselineProvenance: { experimental: boolean; basis: string; modelVersion: string };
  readonly impacts: readonly EffectiveImpactStep[];
  readonly totalEffectiveImpact: number;
  readonly unclampedValue: number;
  readonly clampedApplied: boolean;
  readonly bounds: { minimum: number; maximum: number };
  readonly finalValue: number;
}

export interface SignalState {
  readonly signalId: string;
  readonly value: number;
  readonly baseline: number;
  readonly deltaFromBaseline: number;
  /** Null when no compatible previous snapshot exists (spec §21). */
  readonly deltaFromPrevious: number | null;
  readonly contributingObservationIds: readonly string[];
  readonly explanation: SignalExplanation;
}
