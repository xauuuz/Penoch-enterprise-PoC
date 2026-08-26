/**
 * PENOCH CORE — Engine constants.
 *
 * These are the ONLY domain-independent constants allowed in the engine.
 * Everything else must come from the DomainModel with provenance.
 */

import type { ModelParameter } from '../types/parameters.js';

/** Minimal provenance projection helper shared within engine computations. */
export function provenanceOf(p: ModelParameter<unknown>): {
  experimental: boolean;
  basis: string;
  modelVersion: string;
} {
  return { experimental: p.experimental, basis: p.basis, modelVersion: p.modelVersion };
}

/** Version of the deterministic engine itself. Part of snapshot compatibility checks. */
export const ENGINE_VERSION = '0.1.0';

/**
 * Confidence multipliers — preserved PENOCH conceptual behavior (spec §9).
 * effectiveImpact = configuredImpact × multiplier
 */
export const CONFIDENCE_MULTIPLIERS: Readonly<
  Record<'HIGH' | 'MEDIUM' | 'LOW', number>
> = Object.freeze({
  HIGH: 1.0,
  MEDIUM: 0.6,
  LOW: 0.3
});

/**
 * Minimum-evidence gate (spec §15). Below this count of CONFIRMED observations,
 * the phase is INSUFFICIENT_DATA. Preserved as compatibility behavior; may be
 * made domain-configurable later WITHOUT changing this default.
 */
export const DEFAULT_MINIMUM_CONFIRMED_OBSERVATIONS = 5;

/** Explicit rounding policy — no implicit JavaScript rounding becomes domain logic. */
export const ROUNDING_POLICY = Object.freeze({
  /** Decimal places for effectiveImpact = configuredDelta × multiplier. */
  effectiveImpactDecimals: 4,
  /** Decimal places for signal/metric aggregation arithmetic. */
  aggregationDecimals: 6,
  /**
   * Tie epsilon: values whose scaled fractional part is within this distance of
   * 0.5 (post-scaling) are treated as exact ties and rounded AWAY FROM ZERO.
   * This neutralizes IEEE-754 representation noise around ties.
   */
  tieEpsilon: 1e-9
} as const);

/** Provisional phase-confidence heuristic version marker (spec §18). */
export const PHASE_CONFIDENCE_METHOD = 'PROVISIONAL_EVIDENCE_MIX_V1' as const;
