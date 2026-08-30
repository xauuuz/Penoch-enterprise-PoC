/**
 * PMV3 ADAPTER (DATA_TEST9) — loader + firewall.
 *
 * Reads ONLY the identity/chronology/regime/telemetry columns of the single
 * source file, selected by an explicit named allowlist (ALLOWED_COLUMNS
 * below). The four Layer-C outcome columns and the FORBIDDEN-but-not-secret
 * age-proxy life-counter column (see artifacts/pmv3-preregistration.md §4
 * for the full list and rationale) are never looked up by header name here,
 * never parsed, and never assigned to any variable in this module or any
 * other file in this adapter -- they are opened exclusively by evaluation
 * tooling (a separate Python script), after the frozen run + hash exist.
 *
 * Preregistration: artifacts/pmv3-preregistration.md (§2-§4).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_DATA_PATH = join(process.cwd(), 'DATA_TEST9', 'predictive_maintenance_v3.csv');

export type Channel = 'vibration_rms' | 'temperature_motor' | 'current_phase_avg' | 'pressure_level' | 'rpm';
export const CHANNELS: readonly Channel[] = [
  'vibration_rms', 'temperature_motor', 'current_phase_avg', 'pressure_level', 'rpm'
];

export type OperatingMode = 'idle' | 'normal' | 'peak';

/** Columns this adapter is allowed to read. Layer-C and FORBIDDEN column names are
 * deliberately absent from this list -- their indices are never looked up. */
const ALLOWED_COLUMNS = [
  'timestamp', 'machine_id', 'machine_type',
  'vibration_rms', 'temperature_motor', 'current_phase_avg', 'pressure_level', 'rpm',
  'operating_mode'
] as const;

export interface Tick {
  readonly tickIndex: number; // 1-based, per machine
  readonly timestamp: string;
  readonly operatingMode: OperatingMode;
  readonly values: Readonly<Record<Channel, number | null>>;
}

export interface MachineSeries {
  readonly machineId: string;
  readonly machineType: string;
  readonly ticks: readonly Tick[];
}

export interface Pmv3LoadResult {
  readonly machines: ReadonlyMap<string, MachineSeries>;
  readonly machineIds: readonly string[];
  readonly totalRows: number;
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Loads DATA_TEST9's identity/chronology/regime/telemetry columns only.
 * Firewall: this function looks up column indices ONLY for ALLOWED_COLUMNS;
 * every other column in the source file -- Layer-C and FORBIDDEN alike -- is
 * never indexed, read, or referenced (see the module-level comment above).
 */
export function loadPmv3(path: string = DEFAULT_DATA_PATH): Pmv3LoadResult {
  const text = stripBom(readFileSync(path, 'utf8'));
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const header = lines[0]!.split(',');

  const idx: Record<(typeof ALLOWED_COLUMNS)[number], number> = {} as never;
  for (const col of ALLOWED_COLUMNS) {
    const i = header.indexOf(col);
    if (i < 0) throw new Error(`pmv3 loader: required column missing: ${col}`);
    (idx as Record<string, number>)[col] = i;
  }

  const order: string[] = [];
  const byMachine = new Map<string, { machineType: string; ticks: Tick[] }>();

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i]!.split(',');
    const machineId = cols[idx.machine_id]!;
    let bucket = byMachine.get(machineId);
    if (!bucket) {
      bucket = { machineType: cols[idx.machine_type]!, ticks: [] };
      byMachine.set(machineId, bucket);
      order.push(machineId);
    }
    const values: Record<Channel, number | null> = {} as never;
    for (const ch of CHANNELS) {
      const raw = cols[idx[ch]]!;
      values[ch] = raw === '' ? null : Number(raw);
    }
    bucket.ticks.push({
      tickIndex: bucket.ticks.length + 1,
      timestamp: cols[idx.timestamp]!,
      operatingMode: cols[idx.operating_mode] as OperatingMode,
      values
    });
  }

  const machines = new Map<string, MachineSeries>();
  for (const machineId of order) {
    const b = byMachine.get(machineId)!;
    machines.set(machineId, { machineId, machineType: b.machineType, ticks: b.ticks });
  }

  return { machines, machineIds: order, totalRows: lines.length - 1 };
}

export function systemIdForMachine(machineId: string): string {
  return `pmv3-m${machineId.padStart(2, '0')}`;
}
