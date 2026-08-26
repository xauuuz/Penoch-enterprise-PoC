import type { ModelParameter } from './parameters.js';
import type { Orientation } from './metrics.js';

/**
 * Direction of travel is derived ONLY from deterministic changes in configured
 * structural metrics/signals (spec §20). Never from an LLM.
 */
export const DIRECTION_VALUES = [
  'IMPROVING',
  'SLIGHTLY_IMPROVING',
  'STABLE',
  'SLIGHTLY_DETERIORATING',
  'DETERIORATING',
  'UNKNOWN'
] as const;
export type DirectionValue = (typeof DIRECTION_VALUES)[number];

export interface DirectionThresholds {
  /** |adjusted delta| >= slight => SLIGHTLY_* */
  readonly slight: number;
  /** |adjusted delta| >= significant => full IMPROVING/DETERIORATING */
  readonly significant: number;
}

export interface DirectionRule {
  readonly id: string;
  readonly target: { readonly kind: 'metric' | 'signal'; readonly id: string };
  /**
   * POSITIVE: increase in the target value means improvement.
   * INVERSE:  increase in the target value means deterioration.
   */
  readonly orientation: Orientation;
  /**
   * Slight/significant movement bounds. EACH bound is an independently
   * provenanced numeric parameter — PENOCH never bundles naked numbers
   * into structural values (spec §11).
   */
  readonly thresholds: {
    readonly slight: ModelParameter<number>;
    readonly significant: ModelParameter<number>;
  };
}

/** Internal ranking for worst-case-wins aggregation (lower rank wins). */
export const DIRECTION_RANK: Readonly<Record<Exclude<DirectionValue, 'UNKNOWN'>, number>> = {
  DETERIORATING: 0,
  SLIGHTLY_DETERIORATING: 1,
  STABLE: 2,
  SLIGHTLY_IMPROVING: 3,
  IMPROVING: 4
};

export interface DirectionTargetEvaluation {
  readonly ruleId: string;
  readonly targetKind: 'metric' | 'signal';
  readonly targetId: string;
  readonly orientation: Orientation;
  readonly previousValue: number;
  readonly currentValue: number;
  readonly rawDelta: number;
  /** rawDelta adjusted by orientation so that positive = improving. */
  readonly adjustedDelta: number;
  readonly classification: Exclude<DirectionValue, 'UNKNOWN'>;
  readonly thresholds: DirectionThresholds;
  readonly thresholdProvenance: {
    readonly slight: ParameterProvenance;
    readonly significant: ParameterProvenance;
  };
}

/** Minimal provenance projection of a ModelParameter (spec §11). */
export interface ParameterProvenance {
  readonly experimental: boolean;
  readonly basis: string;
  readonly modelVersion: string;
}

export interface DirectionState {
  readonly value: DirectionValue;
  readonly compatible: boolean;
  readonly incompatibilityReasons: readonly string[];
  readonly previousSnapshotId: string | null;
  readonly policy: 'WORST_CASE_WINS_V1';
  readonly perTarget: readonly DirectionTargetEvaluation[];
  readonly explanation: string;
}
