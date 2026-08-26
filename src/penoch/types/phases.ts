import type { ModelParameter } from './parameters.js';
import type { ConfidenceLevel } from './observations.js';

/**
 * Minimal safe declarative condition language for phase rules (spec §16).
 * NOT an unrestricted programming language: comparisons over named metrics or
 * signals, composed with AND/OR to a bounded depth.
 */
export type ComparisonOperator = '>=' | '>' | '<=' | '<' | '==';

export interface ConditionComparison {
  readonly kind: 'comparison';
  readonly scope: 'metric' | 'signal';
  readonly targetId: string;
  readonly operator: ComparisonOperator;
  /** Threshold operand — provenance mandatory (spec §11). */
  readonly operand: ModelParameter<number>;
}

export interface ConditionAnd {
  readonly kind: 'and';
  readonly conditions: readonly ConditionNode[];
}

export interface ConditionOr {
  readonly kind: 'or';
  readonly conditions: readonly ConditionNode[];
}

export type ConditionNode = ConditionComparison | ConditionAnd | ConditionOr;

export const INSUFFICIENT_DATA_PHASE_ID = 'insufficient_data' as const;

/**
 * Phase classification definition owned entirely by the DomainModel.
 * `isDefault` marks the fallback phase matched when nothing else matches
 * (at most one per domain, enforced by validation).
 */
export interface PhaseDefinition {
  readonly id: string;
  readonly label: string;
  /** Higher wins. Ties broken by tieBreaker asc, then declaration order asc. */
  readonly priority: number;
  readonly tieBreaker?: number;
  readonly isDefault?: boolean;
  /** Required unless isDefault (defaults must have empty conditions). */
  readonly conditions?: ConditionNode;
  /** Optional per-phase evidence gate above the global minimum. */
  readonly minimumEvidence?: ModelParameter<number>;
}

export interface ConditionTraceLine {
  readonly description: string;
  readonly leftValue: number;
  readonly operator: ComparisonOperator;
  readonly rightValue: number;
  readonly operandProvenance: { experimental: boolean; basis: string; modelVersion: string };
  readonly matched: boolean;
}

export interface PhaseEvaluationTrace {
  readonly phaseId: string;
  readonly matched: boolean;
  readonly isDefault: boolean;
  readonly conditionTrace: readonly ConditionTraceLine[];
}

/** STATE and CONFIDENCE-IN-STATE are deliberately separated (spec §18). */
export interface PhaseState {
  readonly phaseId: string;
  readonly label: string;
  /** 'NONE' while INSUFFICIENT_DATA — no confidence is claimed without data. */
  readonly confidence: ConfidenceLevel | 'NONE';
  readonly confidenceMethod: 'PROVISIONAL_EVIDENCE_MIX_V1' | 'NONE';
  readonly gate: { required: number; actual: number } | null;
  readonly matchedPhaseIds: readonly string[];
  readonly evaluatedPhases: readonly PhaseEvaluationTrace[];
  readonly resolutionTrace: string;
}
