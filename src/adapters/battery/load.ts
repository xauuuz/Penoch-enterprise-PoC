/**
 * BATTERY ADAPTER — RW9 step-table loader + firewall.
 *
 * Parses DATA_TEST4/RW9_steps.csv directly (Layer A measured quantities).
 * Reference firewall per preregistration §1:
 *   - comment in {reference charge, reference discharge,
 *                 rest post reference charge, rest post reference discharge}
 *     are REFERENCE rows and MUST total 268 for RW9 — asserted at load time;
 *   - they are NEVER returned by stepUpTo/evidence windows; only an
 *     exclusion log (step ids) is retained;
 *   - evaluation-only quantities (ref-discharge Ah = capacity) are exposed ONLY
 *     through readReferenceDischargeCapacity(), which lives outside every
 *     evidence path and returns rows tagged with explicit eval markers.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_RW9_CSV = join(process.cwd(), 'DATA_TEST4', 'RW9_steps.csv');
export const EXPECTED_REFERENCE_ROWS = 268; // 80 refC + 80 refD + 54+54 post-ref rests

const REFERENCE_COMMENTS = new Set([
  'reference charge',
  'reference discharge',
  'rest post reference charge',
  'rest post reference discharge'
]);

export interface BatteryParams {
  readonly baselineDays: number;
  readonly cellMinBase: number;
  readonly dayCellMin: number;
  readonly zDeviation: number;
  readonly persistDaysFamily: number;
  readonly ySpanDays: number;
  readonly yMinFamilies: number;
  readonly cooldownDays: number;
  readonly rearmQuietDays: number;
  readonly thermalVetoZ: number;
  readonly cvTailBandVmax: number;
  readonly minStepDurationSec: number;
  readonly tinyCurrentAmp: number;
}

/** Frozen experimental parameter table — recorded pre-evaluation. */
export const DEFAULT_BATTERY_PARAMS: BatteryParams = {
  baselineDays: 14,
  cellMinBase: 40,
  dayCellMin: 3,
  zDeviation: 1.0,
  persistDaysFamily: 4,
  ySpanDays: 6,
  yMinFamilies: 2,
  cooldownDays: 10,
  rearmQuietDays: 20,
  thermalVetoZ: 2.0,
  cvTailBandVmax: 4.15,
  minStepDurationSec: 60,
  tinyCurrentAmp: 0.35
};

export type StepType = 'C' | 'D' | 'R';

/** Layer-A record for ONE protocol row (reference rows excluded upstream). */
export interface StepRecord {
  readonly stepIndex: number;
  readonly type: StepType;
  readonly comment: string;
  /** Elapsed protocol seconds. */
  readonly startSeconds: number;
  readonly endSeconds: number;
  readonly durationSeconds: number;
  readonly sampleCount: number;
  readonly voltageMin: number | null;
  readonly voltageMax: number | null;
  readonly voltageMean: number | null;
  readonly voltageStart: number | null;
  readonly voltageEnd: number | null;
  readonly currentMin: number | null;
  readonly currentMax: number | null;
  readonly currentMean: number | null;
  readonly temperatureMin: number | null;
  readonly temperatureMax: number | null;
  readonly temperatureMean: number | null;
  readonly approxAbsAh: number | null;
  readonly approxSignedAh: number | null;
  /** type of the immediately preceding row in file order ('' for first). */
  readonly prevRowType: StepType | '';
  /** completion-day index on protocol clock: ceil(endSeconds / 86400). */
  readonly dayIndex: number;
}

export interface Rw9LoadResult {
  /** Ordinary (non-reference) steps in file order — the ONLY evidence source. */
  readonly ordinarySteps: readonly StepRecord[];
  /** Exclusion log: step indices of the reference-protocol rows. */
  readonly referenceExcluded: readonly number[];
  readonly totalRows: number;
  readonly maxEndSeconds: number;
  readonly lastDayIndex: number;
  /** provenance counters incl. zero-duration micro-steps kept accounted. */
  readonly zeroDurationOrdinaryRows: number;
}

function num(v: string): number | null {
  if (v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}

function splitCsvLine(line: string): string[] {
  // RW9 CSV contains quoted fields with embedded commas? Observed file uses
  // plain unquoted simple fields; implement tolerant splitter anyway.
  const out: string[] = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (inQ) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = false;
      } else cur += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function parseRw9Csv(csvText: string): Rw9LoadResult {
  const lines = csvText.split(/\r?\n/);
  let header: string[] | null = null;
  const raw: string[][] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    if (header === null) { header = splitCsvLine(line); continue; }
    raw.push(splitCsvLine(line));
  }
  if (!header) throw new Error('battery-rw9: empty CSV');
  const idx = new Map(header.map((h, i) => [h, i]));
  const req = ['step_index','type','comment','start_seconds','end_seconds','duration_seconds',
               'sample_count','voltage_mean','approx_signed_ah'] as const;
  for (const r of req) if (!idx.has(r)) throw new Error(`battery-rw9: missing column ${r}`);
  const g = (row: string[], k: string): number | null => num(row[idx.get(k)!] ?? '');
  const s = (row: string[], k: string): string => (row[idx.get(k)!] ?? '');

  const ordinary: StepRecord[] = [];
  const excluded: number[] = [];
  let zeroDur = 0;
  let maxEnd = 0;
  let prevType: StepType | '' = '';
  for (const row of raw) {
    const si = Math.trunc(g(row, 'step_index') ?? -1);
    const typeRaw = s(row, 'type').trim().toUpperCase();
    const comment = s(row, 'comment').trim();
    const type: StepType = typeRaw as StepType;
    if (!(type === 'C' || type === 'D' || type === 'R')) {
      throw new Error(`battery-rw9: unknown step type '${typeRaw}' at si ${si}`);
    }
    const startS = g(row, 'start_seconds') ?? 0;
    const endS = g(row, 'end_seconds') ?? 0;
    const dur = g(row, 'duration_seconds') ?? (endS - startS);
    const isRef = REFERENCE_COMMENTS.has(comment);
    if (isRef) {
      excluded.push(si);            // FIREWALL: logged then dropped entirely
    } else {
      if (dur === 0) zeroDur++;
      const dayIndex = Math.max(1, Math.ceil(endS / 86400));
      const rec: StepRecord = {
        stepIndex: si,
        type,
        comment,
        startSeconds: startS,
        endSeconds: endS,
        durationSeconds: dur,
        sampleCount: Math.trunc(g(row, 'sample_count') ?? 0),
        voltageMin: g(row, 'voltage_min'),
        voltageMax: g(row, 'voltage_max'),
        voltageMean: g(row, 'voltage_mean'),
        voltageStart: g(row, 'voltage_start'),
        voltageEnd: g(row, 'voltage_end'),
        currentMin: g(row, 'current_min'),
        currentMax: g(row, 'current_max'),
        currentMean: g(row, 'current_mean'),
        temperatureMin: g(row, 'temperature_min'),
        temperatureMax: g(row, 'temperature_max'),
        temperatureMean: g(row, 'temperature_mean'),
        approxAbsAh: g(row, 'approx_abs_ah'),
        approxSignedAh: g(row, 'approx_signed_ah'),
        prevRowType: prevType,
        dayIndex
      };
      ordinary.push(rec);
      if (endS > maxEnd) maxEnd = endS;
    }
    prevType = type;
  }
  if (excluded.length !== EXPECTED_REFERENCE_ROWS) {
    throw new Error(
      `battery-rw9 firewall: expected ${EXPECTED_REFERENCE_ROWS} reference rows, got ${excluded.length}`
    );
  }
  return {
    ordinarySteps: ordinary,
    referenceExcluded: excluded,
    totalRows: raw.length,
    maxEndSeconds: maxEnd,
    lastDayIndex: Math.max(1, Math.ceil(maxEnd / 86400)),
    zeroDurationOrdinaryRows: zeroDur
  };
}

export function loadRw9(csvPath: string = DEFAULT_RW9_CSV): Rw9LoadResult {
  return parseRw9Csv(readFileSync(csvPath, 'utf8'));
}

/** Rows fully completed by checkpoint t AND strictly after previous checkpoint handled upstream. */
export function stepsCompletedBy(steps: readonly StepRecord[], t: number): StepRecord[] {
  return steps.filter((s) => s.endSeconds <= t);
}

// ------------------------------------------------------------------
// EVALUATION-ONLY zone. Nothing above may call anything below.
// Capacity truth is exposed only here, tagged for eval use exclusively.
// ------------------------------------------------------------------
export interface EvalCapacityPoint {
  readonly stepIndex: number;
  readonly endSeconds: number;
  /** Delivered Ah of the reference discharge (positive charge out). */
  readonly capacityAh: number;
  readonly order: number;
}

/** Evaluation-only access to the 80-point capacity trajectory. */
export function readReferenceDischargeCapacity(csvText: string): EvalCapacityPoint[] {
  const lines = csvText.split(/\r?\n/);
  let header: string[] | null = null;
  const pts: EvalCapacityPoint[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    if (header === null) { header = splitCsvLine(line); continue; }
    const cols = splitCsvLine(line);
    const map = new Map((header as string[]).map((h, i) => [h, cols[i] ?? '']));
    if ((map.get('comment') ?? '').trim() !== 'reference discharge') continue;
    const ah = num(map.get('approx_signed_ah') ?? '');
    if (ah === null || ah <= 0) continue;
    pts.push({
      stepIndex: Math.trunc(Number(map.get('step_index'))),
      endSeconds: Number(map.get('end_seconds')),
      capacityAh: ah,
      order: pts.length + 1
    });
  }
  return pts;
}

