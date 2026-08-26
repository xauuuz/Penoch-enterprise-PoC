/**
 * ALGAE ADAPTER — load raw raceway export (primary evidence source).
 * Prefers artifacts/algae-raw-export.json (lossless extract of algae.mat `algae`).
 * Never reads algae_ts / algae_kg.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export interface TimedSeries {
  readonly time_num: readonly number[];
  readonly data: readonly (number | null)[];
}

export interface RacewayRaw {
  readonly index: number;
  readonly series: Readonly<Record<string, TimedSeries>>;
  readonly comments: readonly { readonly time_num: number; readonly txt: string }[];
}

export interface AlgaeRawExport {
  readonly source: string;
  readonly baselineDate: string;
  readonly timeNumUnit: string;
  readonly numRaceways: number;
  readonly sharedEnvironment: Readonly<Record<string, TimedSeries>>;
  readonly raceways: readonly RacewayRaw[];
  readonly notes?: string;
}

export const DEFAULT_EXPORT_PATH = join(process.cwd(), 'artifacts', 'algae-raw-export.json');

export function loadAlgaeRaw(path: string = DEFAULT_EXPORT_PATH): AlgaeRawExport {
  if (!existsSync(path)) {
    throw new Error(
      `algae raw export missing at ${path}. Generate with tools/_export_algae_raw.py from DATA_TEST3/algae.mat`
    );
  }
  const doc = JSON.parse(readFileSync(path, 'utf8')) as AlgaeRawExport;
  if (!doc.raceways || doc.raceways.length !== 3) {
    throw new Error(`expected 3 raceways, got ${doc.raceways?.length ?? 0}`);
  }
  if (!doc.sharedEnvironment?.irradiance || !doc.sharedEnvironment?.temperature) {
    throw new Error('sharedEnvironment must include irradiance and temperature');
  }
  return doc;
}

/** Points with time_num <= t (causal gate). Preserves native order. */
export function seriesUpTo(series: TimedSeries, t: number): { t: number; v: number | null }[] {
  const out: { t: number; v: number | null }[] = [];
  for (let i = 0; i < series.time_num.length; i++) {
    const tn = series.time_num[i]!;
    if (tn <= t) out.push({ t: tn, v: series.data[i] ?? null });
  }
  return out;
}

/** Finite values only, still causal. */
export function finiteUpTo(series: TimedSeries, t: number): { t: number; v: number }[] {
  return seriesUpTo(series, t)
    .filter((p): p is { t: number; v: number } => p.v !== null && Number.isFinite(p.v));
}
