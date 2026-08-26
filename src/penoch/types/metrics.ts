import type { ModelParameter } from './parameters.js';

/**
 * Orientation makes direction semantics EXPLICIT (spec §13).
 * POSITIVE: higher raw value => higher transformed value (higher = better).
 * INVERSE:  higher raw value => lower transformed value (higher = worse).
 * No hidden semantic inversion anywhere in the engine.
 */
export type Orientation = 'POSITIVE' | 'INVERSE';

export interface MetricInput {
  readonly signalId: string;
  readonly weight: ModelParameter<number>;
  readonly orientation: Orientation;
}

/**
 * Metrics are higher-order structural variables derived deterministically from
 * signals via weighted aggregation defined ENTIRELY by the MetricDefinition
 * (spec §12/§14). The engine contains zero domain-specific formulas.
 */
export interface MetricDefinition {
  readonly id: string;
  readonly label: string;
  readonly inputs: readonly MetricInput[];
  readonly minimum: ModelParameter<number>;
  readonly maximum: ModelParameter<number>;
}

export interface MetricContributionStep {
  readonly signalId: string;
  readonly rawSignalValue: number;
  readonly orientation: Orientation;
  readonly transformedValue: number;
  readonly weight: number;
  readonly weightProvenance: { experimental: boolean; basis: string; modelVersion: string };
  readonly weightedContribution: number;
}

export interface MetricExplanation {
  readonly inputs: readonly MetricContributionStep[];
  readonly normalizationDenominator: number;
  readonly unclampedValue: number;
  readonly clampedApplied: boolean;
  readonly bounds: { minimum: number; maximum: number };
  readonly finalValue: number;
}

export interface MetricState {
  readonly metricId: string;
  readonly value: number;
  readonly deltaFromPrevious: number | null;
  readonly contributingObservationIds: readonly string[];
  readonly explanation: MetricExplanation;
}
