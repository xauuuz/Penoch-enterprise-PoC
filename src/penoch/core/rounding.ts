import { ROUNDING_POLICY } from './constants.js';

/**
 * Explicit half-away-from-zero rounding on IEEE-754 doubles.
 *
 * Contract (documented domain logic — spec §9 "define rounding explicitly"):
 * - Operates on the binary-double magnitude of `value` after scaling by 10^decimals.
 * - If the scaled magnitude is within ROUNDING_POLICY.tieEpsilon of a .5 boundary,
 *   it is treated as an EXACT TIE and resolved away from zero.
 * - Otherwise the nearest integer wins.
 * - Non-finite inputs throw. Negative zero normalizes to 0.
 */
export function roundHalfAwayFromZero(value: number, decimals: number): number {
  if (!Number.isFinite(value)) {
    throw new Error(`roundHalfAwayFromZero: non-finite value ${value}`);
  }
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 12) {
    throw new Error(`roundHalfAwayFromZero: decimals must be integer 0..12, got ${decimals}`);
  }

  const factor = Math.pow(10, decimals);
  const sign = value < 0 ? -1 : 1;
  const scaledMagnitude = Math.abs(value) * factor;
  const floored = Math.floor(scaledMagnitude);
  const frac = scaledMagnitude - floored;
  const eps = ROUNDING_POLICY.tieEpsilon;

  let roundedInt: number;
  if (Math.abs(frac - 0.5) < eps) {
    // Exact-tie neighborhood => away from zero.
    roundedInt = floored + 1;
  } else {
    // Standard nearest-integer on the magnitude (Math.round is half-up on positives).
    roundedInt = Math.round(scaledMagnitude);
  }

  const result = (sign * roundedInt) / factor;
  return result === 0 ? 0 : result; // normalize -0
}

/** Round at the effective-impact precision point. */
export function roundEffectiveImpact(value: number): number {
  return roundHalfAwayFromZero(value, ROUNDING_POLICY.effectiveImpactDecimals);
}

/** Round at the aggregation precision point (signals, metrics, deltas). */
export function roundAggregation(value: number): number {
  return roundHalfAwayFromZero(value, ROUNDING_POLICY.aggregationDecimals);
}
