/**
 * MANUFACTURING ADAPTER — strict C-MAPSS text parser (Milestone 2).
 * Lives OUTSIDE the frozen PENOCH core. Pure: text in, rows out.
 * Format per supplied DATA_TEST/readme.txt: 26 whitespace-separated numeric
 * columns — unit, cycle, 3 operational settings, sensors s1..s21.
 */

export class CmapssParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CmapssParseError';
  }
}

export interface CmapssRow {
  readonly unit: number;
  readonly cycle: number;
  /** Operational settings 1..3. */
  readonly settings: readonly [number, number, number];
  /** Sensor measurements s1..s21 (index 0 => s1). */
  readonly sensors: readonly number[];
}

export const EXPECTED_COLUMNS = 26;

export function parseCmapssText(text: string, sourceName: string): CmapssRow[] {
  const rows: CmapssRow[] = [];
  const seenPairs = new Set<string>();
  let lineNo = 0;
  let lastCycleByUnit = new Map<number, number>();

  for (const rawLine of text.split(/\r?\n/)) {
    lineNo++;
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length !== EXPECTED_COLUMNS) {
      throw new CmapssParseError(
        `${sourceName}:${lineNo}: expected ${EXPECTED_COLUMNS} columns, got ${parts.length}`
      );
    }
    const nums = parts.map(Number);
    const bad = nums.findIndex((n) => !Number.isFinite(n));
    if (bad >= 0) {
      throw new CmapssParseError(
        `${sourceName}:${lineNo}: column ${bad + 1} is not a finite number ('${parts[bad]}')`
      );
    }
    const unit = nums[0];
    const cycle = nums[1];
    if (!Number.isInteger(unit) || unit <= 0) {
      throw new CmapssParseError(`${sourceName}:${lineNo}: unit must be a positive integer`);
    }
    if (!Number.isInteger(cycle) || cycle <= 0) {
      throw new CmapssParseError(`${sourceName}:${lineNo}: cycle must be a positive integer`);
    }
    const key = `${unit}#${cycle}`;
    if (seenPairs.has(key)) {
      throw new CmapssParseError(`${sourceName}:${lineNo}: duplicate (unit,cycle) pair ${key}`);
    }
    const prev = lastCycleByUnit.get(unit);
    if (prev !== undefined && cycle !== prev + 1) {
      throw new CmapssParseError(
        `${sourceName}:${lineNo}: unit ${unit} cycle ${cycle} does not follow cycle ${prev} (must be +1)`
      );
    }
    seenPairs.add(key);
    lastCycleByUnit.set(unit, cycle);
    rows.push({
      unit,
      cycle,
      settings: [nums[2], nums[3], nums[4]],
      sensors: nums.slice(5, 26)
    });
  }

  if (rows.length === 0) {
    throw new CmapssParseError(`${sourceName}: no data rows found`);
  }
  return rows;
}

/** Rows of a single engine, ascending by cycle. */
export function rowsForUnit(rows: readonly CmapssRow[], unit: number): CmapssRow[] {
  return rows.filter((r) => r.unit === unit).sort((a, b) => a.cycle - b.cycle);
}

export function engineLifetimes(rows: readonly CmapssRow[]): Map<number, number> {
  const last = new Map<number, number>();
  for (const r of rows) {
    const cur = last.get(r.unit) ?? 0;
    if (r.cycle > cur) last.set(r.unit, r.cycle);
  }
  return last;
}
