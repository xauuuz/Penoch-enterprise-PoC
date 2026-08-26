import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import {
  parseCmapssText,
  rowsForUnit,
  engineLifetimes,
  type CmapssRow
} from '../../src/adapters/manufacturing/parse.js';
import {
  DEFAULT_COHORT_CONFIG,
  extractEvidence
} from '../../src/adapters/manufacturing/features.js';
import {
  runLongitudinal,
  systemIdFor,
  DEMO_NOW
} from '../../src/adapters/manufacturing/pipeline.js';
import {
  residualizeByRegime,
  countRegimes,
  regimeKey
} from '../../src/adapters/manufacturing/regime.js';

const TRAIN = (subset: string) =>
  readFileSync(join(process.cwd(), 'DATA_TEST', `train_${subset}.txt`), 'utf8');

function normPath(p: string): string {
  return p.replace(/\\/g, '/').toLowerCase();
}
function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walkFiles(p));
    else out.push(p);
  }
  return out;
}

describe('C-MAPSS multi-subset structure', () => {
  it('parses all four train files with expected unit counts', () => {
    const fd001 = parseCmapssText(TRAIN('FD001'), 'train_FD001.txt');
    const fd002 = parseCmapssText(TRAIN('FD002'), 'train_FD002.txt');
    const fd003 = parseCmapssText(TRAIN('FD003'), 'train_FD003.txt');
    const fd004 = parseCmapssText(TRAIN('FD004'), 'train_FD004.txt');
    expect(engineLifetimes(fd001).size).toBe(100);
    expect(engineLifetimes(fd002).size).toBe(260);
    expect(engineLifetimes(fd003).size).toBe(100);
    expect(engineLifetimes(fd004).size).toBeGreaterThanOrEqual(248);
    expect(fd001.length).toBe(20631);
  });

  it('unit isolation: rowsForUnit never mixes units', () => {
    const rows = parseCmapssText(TRAIN('FD001'), 'train_FD001.txt');
    const u1 = rowsForUnit(rows, 1);
    expect(u1.every((r) => r.unit === 1)).toBe(true);
    expect(u1[0].cycle).toBe(1);
    for (let i = 1; i < u1.length; i++) {
      expect(u1[i].cycle).toBe(u1[i - 1].cycle + 1);
    }
  });

  it('cycle chronology: rowsForUnit sorts ascending even if input is shuffled', () => {
    const rows = parseCmapssText(TRAIN('FD001'), 'train_FD001.txt');
    const u5 = rowsForUnit(rows, 5);
    const shuffled = [...u5].sort(() => Math.random() - 0.5);
    const resorted = rowsForUnit(shuffled, 5);
    expect(resorted.map((r) => r.cycle)).toEqual(u5.map((r) => r.cycle));
    for (let i = 1; i < resorted.length; i++) {
      expect(resorted[i].cycle).toBe(resorted[i - 1].cycle + 1);
    }
  });

  it('shuffled cycles produce identical longitudinal state (chronology contract)', () => {
    const rows = parseCmapssText(TRAIN('FD001'), 'train_FD001.txt');
    const unit = 1;
    const normal = runLongitudinal(rows, unit);
    const uRows = rowsForUnit(rows, unit);
    const shuffledUnit = [...uRows].reverse();
    // Inject shuffled unit rows among other units
    const others = rows.filter((r) => r.unit !== unit);
    const mixed: CmapssRow[] = [...others, ...shuffledUnit];
    const fromShuffled = runLongitudinal(mixed, unit);
    expect(JSON.stringify(fromShuffled.checkpoints.map((c) => ({
      cycle: c.cycle,
      dir: c.result.snapshot.direction.value,
      phase: c.result.snapshot.phase.phaseId,
      deg: c.result.snapshot.signals.find((s) => s.signalId === 'signal_degradation_index')?.value
    })))).toBe(JSON.stringify(normal.checkpoints.map((c) => ({
      cycle: c.cycle,
      dir: c.result.snapshot.direction.value,
      phase: c.result.snapshot.phase.phaseId,
      deg: c.result.snapshot.signals.find((s) => s.signalId === 'signal_degradation_index')?.value
    }))));
  });
});

describe('leakage and RUL isolation', () => {
  it('no future-cycle leakage in evidence at cutoff N', () => {
    const rows = parseCmapssText(TRAIN('FD002'), 'train_FD002.txt');
    const u = rowsForUnit(rows, 1);
    const cfg = DEFAULT_COHORT_CONFIG;
    const n = 80;
    const a = extractEvidence(u, cfg, n);
    const tampered = u.map((r) =>
      r.cycle > n ? { ...r, sensors: r.sensors.map((v) => v * 10 + 999) } : r
    );
    const b = extractEvidence(tampered, cfg, n);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('adapter modules never import or read RUL files', () => {
    const files = [
      'src/adapters/manufacturing/parse.ts',
      'src/adapters/manufacturing/features.ts',
      'src/adapters/manufacturing/candidates.ts',
      'src/adapters/manufacturing/pipeline.ts',
      'src/adapters/manufacturing/regime.ts'
    ];
    for (const f of files) {
      const text = readFileSync(join(process.cwd(), f), 'utf8');
      expect(text).not.toMatch(/RUL_FD/i);
      expect(text).not.toMatch(/readFileSync\([^)]*RUL/i);
    }
  });
});

describe('operating-regime residualization', () => {
  it('is identity on single-regime FD001 units (FD001 bit-path)', () => {
    const rows = parseCmapssText(TRAIN('FD001'), 'train_FD001.txt');
    const u = rowsForUnit(rows, 69);
    expect(countRegimes(u)).toBe(1);
    const out = residualizeByRegime(u);
    expect(JSON.stringify(out)).toBe(JSON.stringify(u));
  });

  it('is identity on FD003 (single OC)', () => {
    const rows = parseCmapssText(TRAIN('FD003'), 'train_FD003.txt');
    const u = rowsForUnit(rows, 1);
    expect(countRegimes(u)).toBeLessThan(2);
    expect(JSON.stringify(residualizeByRegime(u))).toBe(JSON.stringify(u));
  });

  it('FD002 units are multi-regime and residualization changes sensors', () => {
    const rows = parseCmapssText(TRAIN('FD002'), 'train_FD002.txt');
    const u = rowsForUnit(rows, 1);
    expect(countRegimes(u)).toBeGreaterThanOrEqual(2);
    const out = residualizeByRegime(u);
    expect(out.length).toBe(u.length);
    // At least some sensor values must differ after residualization
    let differed = false;
    for (let i = 0; i < u.length; i++) {
      for (let j = 0; j < u[i].sensors.length; j++) {
        if (u[i].sensors[j] !== out[i].sensors[j]) { differed = true; break; }
      }
      if (differed) break;
    }
    expect(differed).toBe(true);
    // Cycle/unit/settings preserved
    expect(out.map((r) => r.cycle)).toEqual(u.map((r) => r.cycle));
    expect(out.every((r, i) => regimeKey(r.settings) === regimeKey(u[i].settings))).toBe(true);
  });

  it('residualization is deterministic', () => {
    const rows = parseCmapssText(TRAIN('FD002'), 'train_FD002.txt');
    const u = rowsForUnit(rows, 2);
    expect(JSON.stringify(residualizeByRegime(u))).toBe(JSON.stringify(residualizeByRegime(u)));
  });

  it('FD001 longitudinal path does not mark residualized', () => {
    const rows = parseCmapssText(TRAIN('FD001'), 'train_FD001.txt');
    const run = runLongitudinal(rows, 1);
    expect(run.residualized).toBe(false);
    expect(run.subset).toBe('FD001');
    expect(run.systemId).toBe(systemIdFor(1, 'FD001'));
    expect(run.systemId).toBe('cmapss-fd001-u001');
  });
});

describe('same methodology / deterministic replay', () => {
  it('identical config object used conceptually (DEFAULT_COHORT_CONFIG frozen values)', () => {
    expect(DEFAULT_COHORT_CONFIG).toEqual({
      baseCycles: 20,
      window: 15,
      stride: 10,
      zThreshold: 0.75,
      minSensors: 7,
      accelerationZ: 2.0,
      cooldown: 15
    });
  });

  it('deterministic replay on FD001 unit', () => {
    const rows = parseCmapssText(TRAIN('FD001'), 'train_FD001.txt');
    const a = runLongitudinal(rows, 69, DEFAULT_COHORT_CONFIG, DEMO_NOW);
    const b = runLongitudinal(rows, 69, DEFAULT_COHORT_CONFIG, DEMO_NOW);
    expect(JSON.stringify(a.checkpoints)).toBe(JSON.stringify(b.checkpoints));
  });

  it('deterministic replay on residualized FD002 unit', () => {
    const rows = parseCmapssText(TRAIN('FD002'), 'train_FD002.txt');
    const a = runLongitudinal(rows, 1, DEFAULT_COHORT_CONFIG, DEMO_NOW, {
      subset: 'FD002', sourceFile: 'DATA_TEST/train_FD002.txt'
    });
    const b = runLongitudinal(rows, 1, DEFAULT_COHORT_CONFIG, DEMO_NOW, {
      subset: 'FD002', sourceFile: 'DATA_TEST/train_FD002.txt'
    });
    expect(a.residualized).toBe(true);
    expect(JSON.stringify(a.checkpoints)).toBe(JSON.stringify(b.checkpoints));
  });
});

describe('core hash freeze during cmapss robustness work', () => {
  it('src/penoch matches post-integrity baseline', () => {
    const manifestPath = join(process.cwd(), 'artifacts', 'penoch-core-hashes-post-integrity.txt');
    const lines = readFileSync(manifestPath, 'utf8').split(/\r?\n/);
    const expected = new Map<string, string>();
    for (const line of lines) {
      const m = /^([0-9a-f]{64})\s+(.+)$/.exec(line.trim());
      if (!m) continue;
      expected.set(normPath(m[2].trim()), m[1]);
    }
    const files = walkFiles(join(process.cwd(), 'src', 'penoch'));
    expect(files.length).toBe(expected.size);
    const mismatches: string[] = [];
    for (const abs of files) {
      const rel = normPath(abs.substring(process.cwd().length + 1));
      const got = createHash('sha256').update(readFileSync(abs)).digest('hex');
      if (expected.get(rel) !== got) mismatches.push(rel);
    }
    expect(mismatches).toEqual([]);
  });
});