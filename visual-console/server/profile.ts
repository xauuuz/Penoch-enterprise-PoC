/**
 * VISUAL LAB — local file profiling for the Add Dataset workflow.
 *
 * Pure structural profiling: types, missingness, uniqueness, ranges, samples
 * and *candidate* chronology fields. It never infers domain meaning and never
 * decides which column is the chronology — that is a human mapping decision.
 */
import { readFileSync } from 'node:fs';
import type { FieldProfile, FileProfile } from '../shared/types.js';

const MAX_SAMPLE_VALUES = 5;
const MAX_PROFILE_ROWS = 50_000;

export class ProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProfileError';
  }
}

/** RFC4180-ish CSV splitter: handles quoted fields and escaped quotes. */
export function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delimiter) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function detectDelimiter(headerLine: string): string {
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestCount = -1;
  for (const d of candidates) {
    const count = splitCsvLine(headerLine, d).length;
    if (count > bestCount) {
      bestCount = count;
      best = d;
    }
  }
  return best;
}

export type Row = Record<string, unknown>;

export function parseCsvRows(text: string): { rows: Row[]; warnings: string[]; truncated: boolean } {
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) throw new ProfileError('File contains no non-empty lines.');
  const delimiter = detectDelimiter(lines[0]!);
  const header = splitCsvLine(lines[0]!, delimiter);
  if (header.length < 2) {
    throw new ProfileError(
      `Header row parsed to ${header.length} column(s) using delimiter '${delimiter}'. A tabular file needs at least 2 columns.`
    );
  }
  const seen = new Set<string>();
  header.forEach((h, i) => {
    if (h.length === 0) warnings.push(`Column ${i + 1} has an empty header name.`);
    if (seen.has(h)) warnings.push(`Duplicate column name '${h}'.`);
    seen.add(h);
  });

  const rows: Row[] = [];
  let truncated = false;
  for (let i = 1; i < lines.length; i++) {
    if (rows.length >= MAX_PROFILE_ROWS) {
      truncated = true;
      break;
    }
    const parts = splitCsvLine(lines[i]!, delimiter);
    if (parts.length !== header.length) {
      warnings.push(`Row ${i + 1}: expected ${header.length} fields, found ${parts.length}.`);
      if (warnings.length > 25) break;
      continue;
    }
    const row: Row = {};
    header.forEach((h, c) => {
      row[h] = parts[c];
    });
    rows.push(row);
  }
  if (rows.length === 0) throw new ProfileError('No parseable data rows found after the header.');
  return { rows, warnings, truncated };
}

export function parseJsonRows(text: string): { rows: Row[]; warnings: string[]; truncated: boolean } {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (err) {
    throw new ProfileError(`Not valid JSON: ${(err as Error).message}`);
  }
  let arr: unknown[];
  if (Array.isArray(doc)) arr = doc;
  else if (doc && typeof doc === 'object') {
    // Accept a single wrapper key holding the record array.
    const values = Object.values(doc as Record<string, unknown>).filter(Array.isArray);
    if (values.length !== 1) {
      throw new ProfileError(
        'JSON must be an array of records, or an object with exactly one array property holding them.'
      );
    }
    arr = values[0] as unknown[];
  } else throw new ProfileError('JSON root must be an array or object.');

  const rows: Row[] = [];
  let truncated = false;
  for (const item of arr) {
    if (rows.length >= MAX_PROFILE_ROWS) {
      truncated = true;
      break;
    }
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new ProfileError('Every JSON element must be a flat object record.');
    }
    rows.push(item as Row);
  }
  if (rows.length === 0) throw new ProfileError('JSON array is empty.');
  return { rows, warnings: [], truncated };
}

function isMissing(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase();
    return t === '' || t === 'na' || t === 'n/a' || t === 'null' || t === 'nan';
  }
  return typeof v === 'number' && !Number.isFinite(v);
}

function numericValue(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const t = v.trim();
    if (t.length === 0) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const DATE_LIKE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})?|^\d{1,2}\/\d{1,2}\/\d{2,4}/;

function looksDateLike(v: unknown): boolean {
  return typeof v === 'string' && DATE_LIKE.test(v.trim()) && !Number.isNaN(Date.parse(v));
}

export function profileFields(rows: readonly Row[]): FieldProfile[] {
  const names: string[] = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!names.includes(k)) names.push(k);

  return names.map((name) => {
    const values = rows.map((r) => r[name]);
    let missing = 0;
    let numeric = 0;
    let boolCount = 0;
    let strCount = 0;
    let dateLike = 0;
    let min: number | null = null;
    let max: number | null = null;
    const uniques = new Set<string>();
    const samples: string[] = [];

    for (const v of values) {
      if (isMissing(v)) {
        missing++;
        continue;
      }
      const key = typeof v === 'object' ? JSON.stringify(v) : String(v);
      uniques.add(key);
      if (samples.length < MAX_SAMPLE_VALUES && !samples.includes(key)) samples.push(key);
      if (typeof v === 'boolean' || key === 'true' || key === 'false') boolCount++;
      const n = numericValue(v);
      if (n !== null) {
        numeric++;
        min = min === null || n < min ? n : min;
        max = max === null || n > max ? n : max;
      } else {
        strCount++;
        if (looksDateLike(v)) dateLike++;
      }
    }

    const present = values.length - missing;
    let type: FieldProfile['type'] = 'empty';
    if (present === 0) type = 'empty';
    else if (boolCount === present) type = 'boolean';
    else if (numeric === present) type = 'number';
    else if (strCount === present) type = 'string';
    else type = 'mixed';

    // A CHRONOLOGY CANDIDATE is a hint for the human, never an inference.
    let potentialChronology = false;
    let chronologyHint: string | null = null;
    if (type === 'number' && present > 1) {
      const nums = values.map(numericValue).filter((n): n is number => n !== null);
      const allInt = nums.every((n) => Number.isInteger(n));
      // A "reset" is a position where the value drops — the signature of a
      // per-entity counter restarting for the next entity.
      let resets = 0;
      let ascendingWithinRuns = true;
      for (let i = 1; i < nums.length; i++) {
        if (nums[i]! < nums[i - 1]!) resets++;
        else if (nums[i]! === nums[i - 1]!) ascendingWithinRuns = false;
      }
      if (resets === 0) {
        potentialChronology = true;
        chronologyHint = allInt
          ? 'non-decreasing integers in file order'
          : 'non-decreasing numeric in file order';
      } else if (allInt && ascendingWithinRuns && resets < nums.length / 4) {
        potentialChronology = true;
        chronologyHint = `ascending integer counter that resets ${resets} time(s) — likely a per-entity counter`;
      } else if (allInt && uniques.size > present * 0.5) {
        potentialChronology = true;
        chronologyHint = 'high-cardinality integers';
      }
    }
    if (dateLike === present && present > 0) {
      potentialChronology = true;
      chronologyHint = 'parseable date/time strings';
    }

    return {
      name,
      type,
      count: values.length,
      missing,
      missingPct: values.length === 0 ? 0 : Math.round((missing / values.length) * 1000) / 10,
      unique: uniques.size,
      min,
      max,
      sampleValues: samples,
      potentialChronology,
      chronologyHint
    };
  });
}

export function profileFile(path: string): FileProfile {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (err) {
    throw new ProfileError(`Cannot read '${path}': ${(err as Error).message}`);
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const lower = path.toLowerCase();
  const format: 'csv' | 'json' = lower.endsWith('.json') ? 'json' : 'csv';
  if (!lower.endsWith('.json') && !lower.endsWith('.csv') && !lower.endsWith('.tsv') && !lower.endsWith('.txt')) {
    throw new ProfileError(
      `Unsupported extension for '${path}'. Visual Lab v1 profiles .csv, .tsv, .txt (delimited) and .json only.`
    );
  }

  const parsed = format === 'json' ? parseJsonRows(text) : parseCsvRows(text);
  const warnings = [...parsed.warnings];
  if (parsed.truncated) {
    warnings.push(`Profiled the first ${MAX_PROFILE_ROWS.toLocaleString()} rows only.`);
  }
  return {
    path,
    format,
    rowCount: parsed.rows.length,
    fields: profileFields(parsed.rows),
    warnings
  };
}

export function loadRows(path: string, format: 'csv' | 'json'): Row[] {
  let text = readFileSync(path, 'utf8');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return (format === 'json' ? parseJsonRows(text) : parseCsvRows(text)).rows;
}
