/**
 * PENOCH ADAPTATION CONTRACT — deterministic data profiler (Layer A only).
 *
 * Produces purely factual column/row properties. It may state "step_index is
 * non-decreasing in file order" but must NEVER conclude domain meaning
 * (e.g. degradation). Interpretation is the human's job downstream.
 */

export type FieldFact = {
  readonly name: string;
  readonly type: 'number' | 'string' | 'boolean' | 'mixed' | 'empty';
  readonly count: number;
  readonly missing: number;
  readonly missingPct: number;
  readonly unique: number;
  readonly constant: boolean;
  readonly nearConstant: boolean;
  readonly numericRange: readonly [number, number] | null;
  readonly monotonic: 'non-decreasing' | 'non-increasing' | 'none' | null;
  readonly resets: number;
  readonly candidateChronology: boolean;
  readonly candidateEntityId: boolean;
  readonly regimeLike: boolean;
  readonly sampleValues: readonly string[];
};

export interface RowProfile {
  readonly rowCount: number;
  readonly fields: readonly FieldFact[];
  readonly duplicates: number;
  readonly warnings: readonly string[];
}

const MAX_SAMPLES = 5;

function valueType(v: unknown): 'number' | 'string' | 'boolean' {
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'boolean';
  const s = String(v).trim();
  if (s === '') return 'string';
  if (!Number.isNaN(Number(s)) && s !== '') return 'number';
  if (s.toLowerCase() === 'true' || s.toLowerCase() === 'false') return 'boolean';
  return 'string';
}

function toNumber(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function monotonicOf(nums: readonly (number | null)[]): FieldFact['monotonic'] {
  const vals = nums.filter((n): n is number => n !== null);
  if (vals.length < 2) return null;
  let inc = true;
  let dec = true;
  for (let i = 1; i < vals.length; i++) {
    if (vals[i]! < vals[i - 1]!) inc = false;
    if (vals[i]! > vals[i - 1]!) dec = false;
  }
  if (inc && dec) return 'none';
  if (inc) return 'non-decreasing';
  if (dec) return 'non-increasing';
  return 'none';
}
/** Profiles the supplied rows. Deterministic; never infers domain meaning. */
export function profileRows(rows: readonly Record<string, unknown>[]): RowProfile {
  if (rows.length === 0) {
    return { rowCount: 0, fields: [], duplicates: 0, warnings: ['No rows to profile.'] };
  }
  const colNames = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const fields: FieldFact[] = colNames.map((name) => profileOneField(name, rows.map((r) => r[name])));

  const seen = new Set<string>();
  let duplicates = 0;
  for (const r of rows) {
    const key = JSON.stringify(colNames.map((c) => r[c] ?? ''));
    if (seen.has(key)) duplicates++;
    else seen.add(key);
  }
  const warnings: string[] = [];
  for (const f of fields) {
    if (f.type === 'mixed') warnings.push(`Field '${f.name}' has mixed value types.`);
  }
  if (duplicates > 0) warnings.push(`${duplicates} duplicate row(s) (identical on all columns).`);
  return { rowCount: rows.length, fields, duplicates, warnings };
}

function profileOneField(name: string, values: unknown[]): FieldFact {
  const missing = values.filter(
    (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '')
  ).length;
  const present = values.length - missing;
  if (present === 0) {
    return {
      name, type: 'empty', count: values.length, missing: values.length, missingPct: 100,
      unique: 0, constant: true, nearConstant: true, numericRange: null, monotonic: null,
      resets: 0, candidateChronology: false, candidateEntityId: false, regimeLike: false,
      sampleValues: []
    };
  }
  const nonMissing = values.filter(
    (v) => !(v === null || v === undefined || (typeof v === 'string' && v.trim() === ''))
  );
  const typeSet = new Set(nonMissing.map(valueType));
  let type: FieldFact['type'] = 'empty';
  if (typeSet.size === 0) type = 'empty';
  else if (typeSet.size > 1) type = 'mixed';
  else if (typeSet.has('number')) type = 'number';
  else if (typeSet.has('boolean')) type = 'boolean';
  else type = 'string';

  const uniques = new Set(values.map((v) => (v === null || v === undefined ? '' : String(v))));
  const distinct = uniques.size;
  let min: number | null = null;
  let max: number | null = null;
  for (const n of values.map(toNumber)) {
    if (n === null) continue;
    if (min === null || n < min) min = n;
    if (max === null || n > max) max = n;
  }
  const numericRange: readonly [number, number] | null =
    min !== null && max !== null ? [min, max] : null;
  const monotonic = monotonicOf(values.map(toNumber));
  const cleanNums = values.map(toNumber).filter((n): n is number => n !== null);
  let resets = 0;
  for (let i = 1; i < cleanNums.length; i++) {
    if (cleanNums[i]! < cleanNums[i - 1]!) resets++;
  }

  const distinctNonNull = uniques.has('') ? uniques.size - 1 : uniques.size;
  const constant = distinctNonNull <= 1;
  let nearConstant = false;
  if (!constant && present > 0) {
    const top = new Map<string, number>();
    for (const v of values) {
      const k = v === null || v === undefined ? '' : String(v);
      if (k === '') continue;
      top.set(k, (top.get(k) ?? 0) + 1);
    }
    const maxCount = Math.max(0, ...top.values());
    if (maxCount / present >= 0.98) nearConstant = true;
  }

  const sampleValues = [...uniques].filter((s) => s !== '').slice(0, MAX_SAMPLES);
  const candidateChronology = type === 'number' && monotonic === 'non-decreasing' && present > 1;
  const candidateEntityId =
    (type === 'string' || type === 'number') &&
    distinctNonNull >= 2 &&
    distinctNonNull <= present * 0.5;
  const regimeLike =
    distinctNonNull >= 2 && distinctNonNull <= 16 && distinctNonNull < present * 0.5;

  return {
    name, type, count: values.length, missing,
    missingPct: Math.round((missing / values.length) * 1000) / 10,
    unique: distinct, constant, nearConstant, numericRange, monotonic, resets,
    candidateChronology, candidateEntityId, regimeLike, sampleValues
  };
}

