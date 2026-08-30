/**
 * AZURE PDM ADAPTER — DATA_TEST6 loader + firewall.
 *
 * Reads ONLY the three Layer A/B source tables (machine dimension, dense
 * hourly telemetry, sparse error log). The two Layer-C outcome tables are
 * never opened anywhere in this module — they are opened exclusively by
 * evaluation tooling, after the frozen run + hash exist. See the firewall
 * test suite for a static grep assertion of this property.
 *
 * Preregistration: artifacts/azure-pdm-preregistration.md (§2 checkpoint,
 * §5 frozen envelope). Per-machine daily aggregation with a FIXED (non-rolling)
 * baseline — CHARACTERIZE found no fleet-average drift, unlike MetroPT3.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_DATA_DIR = join(process.cwd(), 'DATA_TEST6');
export const HOURS_PER_DAY = 24;
export const MAX_DAY_INDEX = 365;

export interface AzurePdmParams {
  readonly baselineDays: number;
  readonly zDeviation: number;
  readonly persistDaysFamily: number;
  readonly yMinFamilies: number;
  readonly cooldownDays: number;
  readonly minDayCoverageHours: number;
}

/** Frozen experimental parameter table — recorded pre-run (preregistration §5). */
export const DEFAULT_AZURE_PDM_PARAMS: AzurePdmParams = {
  baselineDays: 30,
  zDeviation: 2.0,
  persistDaysFamily: 2,
  yMinFamilies: 2,
  cooldownDays: 3,
  minDayCoverageHours: 20
};

export type TelemetryChannel = 'volt' | 'rotate' | 'pressure' | 'vibration';
export const TELEMETRY_CHANNELS: readonly TelemetryChannel[] = ['volt', 'rotate', 'pressure', 'vibration'];

export interface MachineMeta {
  readonly machineId: number;
  readonly model: string;
  readonly age: number;
}

export interface MachineDaily {
  readonly machineId: number;
  readonly meta: MachineMeta;
  readonly lastDayIndex: number;
  /** index 1..lastDayIndex; value = daily mean; hourCoverage tracked for defensiveness. */
  readonly daily: Record<TelemetryChannel, (number | null)[]>;
  readonly hourCoverage: number[];
  /** deduped error presence per day (error2+error3 merged into 'error23'). */
  readonly errorPresent: boolean[];
}

export interface AzurePdmLoadResult {
  readonly machines: ReadonlyMap<number, MachineDaily>;
  readonly machineIds: readonly number[];
  readonly gridStartIso: string;
  readonly totalTelemetryRows: number;
  readonly totalErrorRows: number;
  readonly totalMachines: number;
}

function parseGridTimestamp(s: string): number {
  // Format: "YYYY-MM-DD HH:MM:SS" -- parsed as UTC for consistent, deterministic
  // arithmetic (absolute timezone meaning is irrelevant; only relative offsets matter).
  return Date.parse(s.replace(' ', 'T') + 'Z');
}

function dayIndexFromHourOffset(hourOffset: number): number {
  const d = Math.floor(hourOffset / HOURS_PER_DAY) + 1;
  return d > MAX_DAY_INDEX ? MAX_DAY_INDEX : d;
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function stripQuotes(field: string): string {
  return field.length >= 2 && field[0] === '"' && field[field.length - 1] === '"'
    ? field.slice(1, -1)
    : field;
}

/** All three source files use plain comma delimiting with no embedded commas;
 * some fields (header names, and some string cells like model/errorID) are
 * quoted, some are not -- this splits and normalizes both. */
function splitCsvRow(line: string): string[] {
  return line.split(',').map(stripQuotes);
}

function loadMachinesMeta(dataDir: string): Map<number, MachineMeta> {
  const text = stripBom(readFileSync(join(dataDir, 'PdM_machines.csv'), 'utf8'));
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const header = splitCsvRow(lines[0]!);
  const idx = {
    machineID: header.indexOf('machineID'),
    model: header.indexOf('model'),
    age: header.indexOf('age')
  };
  const out = new Map<number, MachineMeta>();
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvRow(lines[i]!);
    const machineId = Number(cols[idx.machineID]);
    out.set(machineId, {
      machineId,
      model: cols[idx.model]!.trim(),
      age: Number(cols[idx.age])
    });
  }
  return out;
}

/**
 * Loads DATA_TEST6 Layer A/B tables and produces per-machine daily aggregates.
 * Firewall: this function opens exactly the three Layer A/B files; the two
 * Layer-C outcome tables are never referenced anywhere in this module.
 */
export function loadAzurePdm(dataDir: string = DEFAULT_DATA_DIR): AzurePdmLoadResult {
  const metas = loadMachinesMeta(dataDir);
  const machineIds = [...metas.keys()].sort((a, b) => a - b);

  // ---- telemetry: single pass, machine-major, time-ascending (verified below) ----
  const telemetryText = stripBom(readFileSync(join(dataDir, 'PdM_telemetry.csv'), 'utf8'));
  const telLines = telemetryText.split(/\r?\n/).filter((l) => l.length > 0);
  const telHeader = splitCsvRow(telLines[0]!);
  const telIdx = {
    datetime: telHeader.indexOf('datetime'),
    machineID: telHeader.indexOf('machineID'),
    volt: telHeader.indexOf('volt'),
    rotate: telHeader.indexOf('rotate'),
    pressure: telHeader.indexOf('pressure'),
    vibration: telHeader.indexOf('vibration')
  };

  let gridStartMs: number | null = null;
  const daySum: Map<number, Record<TelemetryChannel, number[]>> = new Map();
  const dayCount: Map<number, number[]> = new Map();
  let lastMachineSeen = -1;

  const ensureMachineBuckets = (machineId: number): void => {
    if (daySum.has(machineId)) return;
    const rec: Record<TelemetryChannel, number[]> = {
      volt: new Array(MAX_DAY_INDEX + 1).fill(0),
      rotate: new Array(MAX_DAY_INDEX + 1).fill(0),
      pressure: new Array(MAX_DAY_INDEX + 1).fill(0),
      vibration: new Array(MAX_DAY_INDEX + 1).fill(0)
    };
    daySum.set(machineId, rec);
    dayCount.set(machineId, new Array(MAX_DAY_INDEX + 1).fill(0));
  };

  let totalTelemetryRows = 0;
  for (let i = 1; i < telLines.length; i++) {
    const cols = telLines[i]!.split(',');
    const machineId = Number(cols[telIdx.machineID]);
    if (machineId !== lastMachineSeen) {
      ensureMachineBuckets(machineId);
      lastMachineSeen = machineId;
    }
    const ms = parseGridTimestamp(cols[telIdx.datetime]!);
    if (gridStartMs === null) gridStartMs = ms;
    const hourOffset = Math.round((ms - gridStartMs) / 3_600_000);
    const dayIndex = dayIndexFromHourOffset(hourOffset);

    const rec = daySum.get(machineId)!;
    rec.volt[dayIndex]! += Number(cols[telIdx.volt]);
    rec.rotate[dayIndex]! += Number(cols[telIdx.rotate]);
    rec.pressure[dayIndex]! += Number(cols[telIdx.pressure]);
    rec.vibration[dayIndex]! += Number(cols[telIdx.vibration]);
    dayCount.get(machineId)![dayIndex]! += 1;
    totalTelemetryRows++;
  }
  if (gridStartMs === null) throw new Error('azure-pdm: empty telemetry file');
  const gridStartIso = new Date(gridStartMs).toISOString();

  // ---- errors: dedupe error2+error3, mark per-machine per-day presence ----
  const errorsText = stripBom(readFileSync(join(dataDir, 'PdM_errors.csv'), 'utf8'));
  const errLines = errorsText.split(/\r?\n/).filter((l) => l.length > 0);
  const errHeader = splitCsvRow(errLines[0]!);
  const errIdx = {
    datetime: errHeader.indexOf('datetime'),
    machineID: errHeader.indexOf('machineID'),
    errorID: errHeader.indexOf('errorID')
  };
  // NOTE: errIdx.errorID is intentionally unused below. F5 (preregistration §3)
  // is a single boolean "did any error occur this machine-day" family, not a
  // per-code lane -- this is a stronger anti-stacking design than merging just
  // error2/error3, since it structurally collapses ALL five codes into one
  // corroboration signal (see azure-pdm-preregistration.md §3 F5 for the
  // pre-run correctness note explaining this vs. the originally-drafted text).
  const errorPresentByMachine = new Map<number, boolean[]>();
  const ensureErrArr = (machineId: number): boolean[] => {
    let a = errorPresentByMachine.get(machineId);
    if (!a) { a = new Array(MAX_DAY_INDEX + 1).fill(false); errorPresentByMachine.set(machineId, a); }
    return a;
  };
  let totalErrorRows = 0;
  for (let i = 1; i < errLines.length; i++) {
    const cols = splitCsvRow(errLines[i]!);
    const machineId = Number(cols[errIdx.machineID]);
    const ms = parseGridTimestamp(cols[errIdx.datetime]!);
    const hourOffset = Math.round((ms - gridStartMs) / 3_600_000);
    const dayIndex = dayIndexFromHourOffset(hourOffset);
    ensureErrArr(machineId)[dayIndex] = true;
    totalErrorRows++;
  }

  // ---- assemble per-machine daily means ----
  const machines = new Map<number, MachineDaily>();
  for (const machineId of machineIds) {
    const sums = daySum.get(machineId);
    const counts = dayCount.get(machineId);
    const meta = metas.get(machineId);
    if (!sums || !counts || !meta) throw new Error(`azure-pdm: missing data for machine ${machineId}`);
    let lastDayIndex = 0;
    for (let d = 1; d <= MAX_DAY_INDEX; d++) if ((counts[d] ?? 0) > 0) lastDayIndex = d;

    const daily: Record<TelemetryChannel, (number | null)[]> = {
      volt: new Array(lastDayIndex + 1).fill(null),
      rotate: new Array(lastDayIndex + 1).fill(null),
      pressure: new Array(lastDayIndex + 1).fill(null),
      vibration: new Array(lastDayIndex + 1).fill(null)
    };
    const hourCoverage: number[] = new Array(lastDayIndex + 1).fill(0);
    for (let d = 1; d <= lastDayIndex; d++) {
      const n = counts[d] ?? 0;
      hourCoverage[d] = n;
      if (n > 0) {
        for (const ch of TELEMETRY_CHANNELS) daily[ch][d] = sums[ch][d]! / n;
      }
    }
    const errArr = errorPresentByMachine.get(machineId) ?? new Array(MAX_DAY_INDEX + 1).fill(false);
    const errorPresent = errArr.slice(0, lastDayIndex + 1);

    machines.set(machineId, { machineId, meta, lastDayIndex, daily, hourCoverage, errorPresent });
  }

  return {
    machines,
    machineIds,
    gridStartIso,
    totalTelemetryRows,
    totalErrorRows,
    totalMachines: machineIds.length
  };
}
