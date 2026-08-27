/**
 * PENOCH ADAPTATION CONTRACT — causality / chronology leakage guard.
 *
 * State at checkpoint t may consume only information available at or before t.
 * This module is a pure, reusable enforcement helper for any future adapter that
 * is built from an Adaptation Contract. It does not invent thresholds.
 */

export type ChronologyValue = number | string | Date;

/** Normalize a chronology value to a comparable number when possible. */
export function chronologyToNumber(v: ChronologyValue): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.getTime();
  const s = String(v).trim();
  if (s === '') return null;
  const n = Number(s);
  if (Number.isFinite(n)) return n;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : t;
}

/**
 * Keep only rows whose chronology value is <= checkpoint t.
 * Rows with unparseable chronology are dropped (conservative: never leak future).
 */
export function rowsAtOrBeforeT<T extends Record<string, unknown>>(
  rows: readonly T[],
  timeField: string,
  t: ChronologyValue
): T[] {
  const tNum = chronologyToNumber(t);
  if (tNum === null) {
    throw new Error(`adaptation.causality: checkpoint t is not a comparable chronology value (${String(t)}).`);
  }
  if (!timeField || timeField.trim() === '') {
    throw new Error('adaptation.causality: chronology field is required; missing chronology is rejected.');
  }
  return rows.filter((r) => {
    const raw = r[timeField];
    if (raw === null || raw === undefined) return false;
    const n = chronologyToNumber(raw as ChronologyValue);
    if (n === null) return false;
    return n <= tNum;
  });
}

/**
 * Reject a contract-style chronology declaration that has no usable time field.
 */
export function assertChronologyPresent(timeField: string | null | undefined): void {
  if (!timeField || timeField.trim() === '') {
    throw new Error('adaptation.causality: missing chronology — dataset cannot advance past RAW/PROFILED without a time field.');
  }
}

/**
 * True when any row has chronology strictly greater than t (future leakage candidate).
 */
export function hasFutureRows<T extends Record<string, unknown>>(
  rows: readonly T[],
  timeField: string,
  t: ChronologyValue
): boolean {
  const tNum = chronologyToNumber(t);
  if (tNum === null) return false;
  return rows.some((r) => {
    const n = chronologyToNumber(r[timeField] as ChronologyValue);
    return n !== null && n > tNum;
  });
}
