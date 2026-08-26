/**
 * PENOCH CORE — ModelParameter
 * ----------------------------
 * Mandatory provenance wrapper for EVERY numerical domain parameter.
 *
 * A naked `impact: -4` must be rejected by domain validation (spec §11).
 * All numbers that influence canonical state computation must be wrapped here,
 * making uncertainty IN THE MODEL explicit, not merely uncertainty in evidence.
 */
export interface ModelParameter<T> {
  /** The configured numeric (or structural) value. */
  readonly value: T;
  /**
   * True when this value has NOT been calibrated/validated against real-world
   * outcomes (engineering hypothesis, synthetic fixture, etc.).
   */
  readonly experimental: boolean;
  /** Human-readable justification for why this value was chosen. Required, non-empty. */
  readonly basis: string;
  /** Domain model version this parameter belongs to. Must match the owning DomainModel version. */
  readonly modelVersion: string;
  /** Optional pointers to supporting material (documents, datasets, analyses). */
  readonly sourceRefs?: readonly string[];
  /** Optional ISO-8601 timestamp of formal validation, if it ever occurred. */
  readonly validatedAt?: string;
  /** Optional identity of who validated this parameter. */
  readonly validatedBy?: string;
}

/** Severity ordering used by decision trigger rules. Index = rank (higher = more severe). */
export const SEVERITY_ORDER = ['INFO', 'WARNING', 'CRITICAL'] as const;
export type Severity = (typeof SEVERITY_ORDER)[number];

/** Returns true when `actual` meets or exceeds `atLeast` on the severity scale. */
export function severityMeets(actual: Severity, atLeast: Severity): boolean {
  return SEVERITY_ORDER.indexOf(actual) >= SEVERITY_ORDER.indexOf(atLeast);
}
