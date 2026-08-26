import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loadAlgaeRaw, seriesUpTo, finiteUpTo, type AlgaeRawExport, type TimedSeries } from '../../src/adapters/algae/load.js';
import {
  DEFAULT_ALGAE_EVIDENCE_CONFIG,
  extractEvidenceAtDay,
  asOfSnapshot,
  checkpointDays
} from '../../src/adapters/algae/features.js';
import { runAlgaeRaceway, DEMO_NOW } from '../../src/adapters/algae/pipeline.js';
import { prepareAlgaeDomain } from '../../domains/algae/algae-domain.js';
import { systemIdForRaceway } from '../../src/adapters/algae/candidates.js';

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}
function norm(p: string): string {
  return p.replace(/\\/g, '/').toLowerCase();
}
function cloneData(d: AlgaeRawExport): AlgaeRawExport {
  return JSON.parse(JSON.stringify(d)) as AlgaeRawExport;
}

describe('algae load + isolation', () => {
  const data = loadAlgaeRaw();
  it('loads 3 raceways from raw export only', () => {
    expect(data.numRaceways).toBe(3);
    expect(data.raceways).toHaveLength(3);
    expect(data.sharedEnvironment.irradiance.time_num.length).toBeGreaterThan(1000);
    expect(data.raceways[0]!.series.density.time_num.length).toBe(122);
  });
  it('raceway isolation: systemIds differ and biological series differ', () => {
    expect(systemIdForRaceway(0)).toBe('algae-rw0');
    expect(systemIdForRaceway(1)).toBe('algae-rw1');
    expect(data.raceways[0]!.series.density.data).not.toEqual(data.raceways[1]!.series.density.data);
  });
});

describe('algae chronology + leakage', () => {
  const data = loadAlgaeRaw();
  const rw = data.raceways[0]!;
  it('seriesUpTo never includes future timestamps', () => {
    const t = 50;
    const pts = seriesUpTo(rw.series.density, t);
    expect(pts.every((p) => p.t <= t)).toBe(true);
    expect(pts.length).toBe(rw.series.density.time_num.filter((x) => x <= t).length);
  });
  it('future density tampering does not change evidence at earlier day', () => {
    const day = 80;
    const base = extractEvidenceAtDay(rw, data.sharedEnvironment, day, []);
    const tampered = cloneData(data);
    const s = tampered.raceways[0]!.series.density;
    const data2 = s.data.map((v, i) => (s.time_num[i]! > day ? (v ?? 0) * 50 + 10 : v));
    (tampered.raceways[0] as { series: Record<string, TimedSeries> }).series.density = {
      time_num: [...s.time_num],
      data: data2
    };
    const after = extractEvidenceAtDay(tampered.raceways[0]!, tampered.sharedEnvironment, day, []);
    expect(JSON.stringify(after.events)).toBe(JSON.stringify(base.events));
  });
  it('checkpoint days are strictly ascending', () => {
    const days = checkpointDays();
    for (let i = 1; i < days.length; i++) expect(days[i]!).toBeGreaterThan(days[i - 1]!);
  });
});

describe('asynchronous + stale/missing', () => {
  const data = loadAlgaeRaw();
  const rw = data.raceways[0]!;
  it('PAM before start is null not zero', () => {
    const snap = asOfSnapshot(rw, data.sharedEnvironment, 10);
    expect(snap.pam0Last).toBeNull();
    expect(snap.pam0Age).toBeNull();
    expect(snap.densityLast).not.toBeNull();
  });
  it('stale series does not fabricate biomass observations', () => {
    const synthetic = cloneData(data);
    const r0 = synthetic.raceways[0]!;
    (r0 as { series: Record<string, TimedSeries> }).series.density = {
      time_num: [1, 3, 5, 7, 9],
      data: [0.1, 0.12, 0.15, 0.18, 0.2]
    };
    const { events } = extractEvidenceAtDay(r0, synthetic.sharedEnvironment, 40, []);
    expect(events.filter((e) => e.family === 'biomass')).toHaveLength(0);
  });
  it('missing values are dropped by finiteUpTo (not zero-filled)', () => {
    const s: TimedSeries = { time_num: [1, 2, 3], data: [1, null, 3] };
    expect(finiteUpTo(s, 3).map((p) => p.v)).toEqual([1, 3]);
  });
});

describe('anomaly + shared env + bidirectional + replay', () => {
  const data = loadAlgaeRaw();
  it('PAM16 anomaly exists on RW2 and photo events stay in valid PAM range', () => {
    const pam16 = data.raceways[2]!.series.PAM16;
    expect(pam16.data.some((v) => v !== null && v > 100)).toBe(true);
    const run = runAlgaeRaceway(data, 2);
    for (const e of run.allEvents.filter((x) => x.family === 'photo')) {
      expect(e.endValue).toBeLessThanOrEqual(1.2);
      expect(e.startValue).toBeGreaterThanOrEqual(0);
    }
  });
  it('domain has bidirectional observation types', () => {
    const ids = prepareAlgaeDomain().model.observationTypes.map((o) => o.id);
    expect(ids).toEqual(expect.arrayContaining([
      'biomass_growth', 'biomass_decline', 'nutrient_depletion', 'nutrient_relief',
      'photo_stress', 'photo_recovery', 'env_context_notice'
    ]));
  });
  it('emits biomass_growth on at least one raceway', () => {
    const kinds = new Set(
      [0, 1, 2].flatMap((i) => runAlgaeRaceway(data, i).allEvents.map((e) => e.kind))
    );
    expect(kinds.has('biomass_growth')).toBe(true);
  });
  it('env notices carry shared-env flag', () => {
    const env = runAlgaeRaceway(data, 0).allEvents.filter((e) => e.kind === 'env_context_notice');
    for (const e of env) expect(e.anomalyFlags).toContain('SHARED_ENV_NOT_RACEWAY_SPECIFIC');
  });
  it('deterministic replay', () => {
    const a = runAlgaeRaceway(data, 1, DEFAULT_ALGAE_EVIDENCE_CONFIG, DEMO_NOW);
    const b = runAlgaeRaceway(data, 1, DEFAULT_ALGAE_EVIDENCE_CONFIG, DEMO_NOW);
    expect(a.allEvents).toEqual(b.allEvents);
    expect(a.checkpoints.map((c) => c.result.snapshot.direction.value)).toEqual(
      b.checkpoints.map((c) => c.result.snapshot.direction.value)
    );
  });
});

describe('core freeze during algae v1', () => {
  it('src/penoch matches post-integrity baseline', () => {
    const manifest = join(process.cwd(), 'artifacts', 'penoch-core-hashes-post-integrity.txt');
    const expected = new Map<string, string>();
    for (const line of readFileSync(manifest, 'utf8').split(/\r?\n/)) {
      const m = /^([0-9a-f]{64})\s+(.+)$/.exec(line.trim());
      if (m) expected.set(norm(m[2]!.trim()), m[1]!);
    }
    const files = walk(join(process.cwd(), 'src', 'penoch'));
    expect(files.length).toBe(expected.size);
    const bad: string[] = [];
    for (const abs of files) {
      const rel = norm(abs.substring(process.cwd().length + 1));
      const got = createHash('sha256').update(readFileSync(abs)).digest('hex');
      if (expected.get(rel) !== got) bad.push(rel);
    }
    expect(bad).toEqual([]);
  });
});
