/**
 * C-MAPSS operating-regime residualization (robustness experiment).
 *
 * Shared, deterministic, leakage-safe preprocessing for subsets with multiple
 * operating conditions (FD002/FD004). Single-condition subsets (FD001/FD003)
 * collapse to ONE regime key under coarse clustering → identity path so the
 * FD001 Milestone-2 baseline is preserved bit-for-bit.
 *
 * Regime identity uses the well-known C-MAPSS discrete altitude/Mach/throttle
 * clusters (settings rounded to the published grid), NOT raw float noise.
 *
 * Does NOT touch PENOCH core, domain deltas, or cohort thresholds.
 * Never reads RUL. Caller supplies rows already cycle-gated when needed.
 */
import type { CmapssRow } from './parse.js';

const EPS = 1e-9;

/**
 * Coarse regime key matching C-MAPSS operating-condition grid:
 *   setting1 (altitude): nearest integer
 *   setting2 (Mach):     2 decimal places
 *   setting3 (throttle): nearest integer
 *
 * FD001/FD003 float noise around (0,0,100) → single key "0|0.00|100".
 * FD002/FD004 six discrete conditions remain six distinct keys.
 */
export function regimeKey(settings: readonly [number, number, number]): string {
  const a = Math.round(settings[0]);
  const m = (Math.round(settings[1] * 100) / 100).toFixed(2);
  const t = Math.round(settings[2]);
  return `${a}|${m}|${t}`;
}

export function countRegimes(rows: readonly CmapssRow[]): number {
  const s = new Set<string>();
  for (const row of rows) s.add(regimeKey(row.settings));
  return s.size;
}

export interface RegimeNormalizeOptions {
  /** Max early samples per regime used for mean/sigma (mirrors baseCycles intent). */
  readonly baseSamplesPerRegime: number;
}

export const DEFAULT_REGIME_OPTIONS: RegimeNormalizeOptions = {
  baseSamplesPerRegime: 20
};

/**
 * Replace sensor columns with per-regime z-residuals using ONLY the provided
 * rows (caller enforces cycle <= N). If fewer than 2 regimes are present,
 * returns the input unchanged (FD001/FD003 path identity).
 */
export function residualizeByRegime(
  rows: readonly CmapssRow[],
  opts: RegimeNormalizeOptions = DEFAULT_REGIME_OPTIONS
): CmapssRow[] {
  if (rows.length === 0) return [];
  if (countRegimes(rows) < 2) return [...rows];

  const byRegime = new Map<string, number[]>();
  for (let i = 0; i < rows.length; i++) {
    const k = regimeKey(rows[i].settings);
    const list = byRegime.get(k) ?? [];
    list.push(i);
    byRegime.set(k, list);
  }

  const stats = new Map<string, { mean: number[]; sigma: number[] }>();
  for (const [k, idxs] of byRegime) {
    const head = idxs.slice(0, Math.min(opts.baseSamplesPerRegime, idxs.length));
    if (head.length === 0) continue;
    const nSensors = rows[0].sensors.length;
    const mean = new Array<number>(nSensors).fill(0);
    const m2 = new Array<number>(nSensors).fill(0);
    for (const i of head) {
      const s = rows[i].sensors;
      for (let j = 0; j < nSensors; j++) mean[j] += s[j];
    }
    for (let j = 0; j < nSensors; j++) mean[j] /= head.length;
    for (const i of head) {
      const s = rows[i].sensors;
      for (let j = 0; j < nSensors; j++) {
        const d = s[j] - mean[j];
        m2[j] += d * d;
      }
    }
    const sigma = m2.map((v) => Math.sqrt(v / head.length));
    stats.set(k, { mean, sigma });
  }

  return rows.map((row) => {
    const st = stats.get(regimeKey(row.settings));
    if (!st) return row;
    const sensors = row.sensors.map((v, j) => {
      const sig = st.sigma[j];
      if (!(sig > EPS)) return 0;
      return (v - st.mean[j]) / sig;
    });
    return { unit: row.unit, cycle: row.cycle, settings: row.settings, sensors };
  });
}

export function residualizeEngineUpTo(
  engineRowsSorted: readonly CmapssRow[],
  upToCycle: number,
  opts: RegimeNormalizeOptions = DEFAULT_REGIME_OPTIONS
): CmapssRow[] {
  const gated = engineRowsSorted.filter((r) => r.cycle <= upToCycle);
  return residualizeByRegime(gated, opts);
}