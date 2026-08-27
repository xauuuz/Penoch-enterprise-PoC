import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  parseMetroCsv,
  DEFAULT_METRO_PARAMS,
  assertNoLayerCStrings,
  type MetroLoadResult,
  type MetroSample,
  type LoadClass
} from '../../src/adapters/metropt3/load.js';
import {
  buildBuckets,
  buildBucketEvidence,
  buildMetroEvents,
  buildAllMetroEvents
} from '../../src/adapters/metropt3/features.js';
import { runMetropt3 } from '../../src/adapters/metropt3/pipeline.js';
import { prepareMetropt3Domain } from '../../domains/metropt3/metropt3-domain.js';
import { readFileSync as rfs } from 'node:fs';

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

function sample(
  tSec: number,
  o: Partial<MetroSample> & { loadClass?: LoadClass } = {}
): MetroSample {
  const lc = o.loadClass ?? 'under_load';
  return {
    tSec,
    TP2: o.TP2 ?? 8.5,
    TP3: o.TP3 ?? 9.0,
    H1: o.H1 ?? 0.3,
    DV_pressure: o.DV_pressure ?? 0.4,
    Reservoirs: o.Reservoirs ?? 9.0,
    Oil_temperature: o.Oil_temperature ?? 66,
    Motor_current: o.Motor_current ?? 5.7,
    COMP: lc === 'off_or_offload' ? 1 : 0,
    DV_eletric: lc === 'under_load' ? 1 : 0,
    Towers: o.Towers ?? 0,
    LPS: o.LPS ?? 0,
    Pressure_switch: o.Pressure_switch ?? 1,
    Oil_level: o.Oil_level ?? 1,
    Caudal_impulses: o.Caudal_impulses ?? 1,
    loadClass: lc
  };
}

/** Build synthetic load: baseline healthy under_load then adverse multi-family then recovery. */
function synthTrajectory(): MetroLoadResult {
  const samples: MetroSample[] = [];
  const t0 = 1_580_000_000; // fixed epoch
  // 10 days baseline under load, healthy
  for (let i = 0; i < 10 * 24 * 360; i++) {
    // every 10s
    const t = t0 + i * 10;
    samples.push(
      sample(t, {
        TP2: 8.5 + Math.sin(i / 50) * 0.05,
        Motor_current: 5.7 + Math.sin(i / 40) * 0.05,
        Oil_temperature: 66 + Math.sin(i / 80) * 0.3,
        H1: 0.3 + Math.sin(i / 60) * 0.02,
        DV_pressure: 0.4 + Math.sin(i / 55) * 0.02,
        Reservoirs: 9.0 + Math.sin(i / 70) * 0.01,
        TP3: 9.0,
        loadClass: 'under_load'
      })
    );
  }
  const tAdv0 = t0 + 10 * 24 * 3600;
  // 2 days adverse: low TP2, high |res-tp3|, motor shift, oil high, H1 shift
  for (let i = 0; i < 2 * 24 * 360; i++) {
    const t = tAdv0 + i * 10;
    samples.push(
      sample(t, {
        TP2: 5.0,
        Motor_current: 8.5,
        Oil_temperature: 78,
        H1: 3.0,
        DV_pressure: 2.0,
        Reservoirs: 9.5,
        TP3: 8.5,
        loadClass: 'under_load'
      })
    );
  }
  const tRec0 = tAdv0 + 2 * 24 * 3600;
  // 2 days recovery back to baseline
  for (let i = 0; i < 2 * 24 * 360; i++) {
    const t = tRec0 + i * 10;
    samples.push(
      sample(t, {
        TP2: 8.5,
        Motor_current: 5.7,
        Oil_temperature: 66,
        H1: 0.3,
        DV_pressure: 0.4,
        Reservoirs: 9.0,
        TP3: 9.0,
        loadClass: 'under_load'
      })
    );
  }
  return {
    samples,
    t0Sec: samples[0]!.tSec,
    tLastSec: samples[samples.length - 1]!.tSec,
    sourcePath: 'synthetic',
    rowCount: samples.length
  };
}

describe('MetroPT3 v1 adapter', () => {
  it('parses CSV header and never requires row_index as evidence', () => {
    const csv =
      ',timestamp,TP2,TP3,H1,DV_pressure,Reservoirs,Oil_temperature,Motor_current,COMP,DV_eletric,Towers,MPG,LPS,Pressure_switch,Oil_level,Caudal_impulses\n' +
      '0,2020-02-01 00:00:00,8.5,9.0,0.3,0.4,9.0,66,5.7,0,1,0,0,0,1,1,1\n' +
      '10,2020-02-01 00:00:10,8.4,9.0,0.3,0.4,9.0,66,5.6,0,1,0,0,0,1,1,1\n';
    const data = parseMetroCsv(csv);
    expect(data.rowCount).toBe(2);
    expect(data.samples[0]!.loadClass).toBe('under_load');
  });

  it('Layer C cannot enter adapter evidence path (firewall list is detection-only)', () => {
    // The loader may list forbidden date tokens for runtime detection; evidence events must not carry them.
    const data = synthTrajectory();
    const { events } = buildAllMetroEvents(data);
    const blob = JSON.stringify(events);
    expect(() => assertNoLayerCStrings(blob)).not.toThrow();
    // Domain/adapter must not import evaluate Layer-C tooling
    for (const f of walk(join(process.cwd(), 'src/adapters/metropt3'))) {
      if (!f.endsWith('.ts')) continue;
      const src = readFileSync(f, 'utf8');
      expect(/evaluate-metropt3-v1/.test(src)).toBe(false);
      expect(src.includes('Layer C reveal')).toBe(false);
    }
  });

  it('domain prepares and core hashes remain 38/38', () => {
    const d = prepareMetropt3Domain();
    expect(d).toBeTruthy();
    const lines = readFileSync(
      join(process.cwd(), 'artifacts/penoch-core-hashes-post-integrity.txt'),
      'utf8'
    )
      .split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#'));
    let ok = 0;
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 2) continue;
      const [h, p] = parts[0]!.length === 64 ? [parts[0]!, parts[1]!] : [parts[1]!, parts[0]!];
      const dig = createHash('sha256').update(readFileSync(p)).digest('hex');
      expect(dig.toLowerCase()).toBe(h.toLowerCase());
      ok += 1;
    }
    expect(ok).toBe(38);
  });

  it('deterministic replay on synthetic data', () => {
    const data = synthTrajectory();
    const a = buildAllMetroEvents(data, DEFAULT_METRO_PARAMS);
    const b = buildAllMetroEvents(data, DEFAULT_METRO_PARAMS);
    expect(JSON.stringify(a.events)).toBe(JSON.stringify(b.events));
  });

  it('regime transitions alone do not create structural decline', () => {
    const t0 = 1_580_000_000;
    const samples: MetroSample[] = [];
    // alternate load/off every hour but keep healthy analogues in-class
    for (let i = 0; i < 5 * 24 * 360; i++) {
      const t = t0 + i * 10;
      const under = Math.floor(i / 360) % 2 === 0;
      samples.push(
        sample(t, {
          loadClass: under ? 'under_load' : 'off_or_offload',
          TP2: under ? 8.5 : -0.01,
          Motor_current: under ? 5.7 : 1.3,
          Oil_temperature: under ? 66 : 62,
          H1: under ? 0.3 : 9.0,
          DV_pressure: under ? 0.4 : -0.02,
          Reservoirs: 9.0,
          TP3: 9.0
        })
      );
    }
    const data: MetroLoadResult = {
      samples,
      t0Sec: samples[0]!.tSec,
      tLastSec: samples[samples.length - 1]!.tSec,
      sourcePath: 'synth-regime',
      rowCount: samples.length
    };
    const { events } = buildAllMetroEvents(data);
    expect(events.filter((e) => e.kind === 'metro_structural_decline')).toHaveLength(0);
  });

  it('thermal-only deviation cannot solo-promote', () => {
    const t0 = 1_580_000_000;
    const samples: MetroSample[] = [];
    for (let i = 0; i < 12 * 24 * 360; i++) {
      const t = t0 + i * 10;
      const hot = i > 10 * 24 * 360;
      samples.push(
        sample(t, {
          loadClass: 'under_load',
          TP2: 8.5,
          Motor_current: 5.7,
          Oil_temperature: hot ? 85 : 66,
          H1: 0.3,
          DV_pressure: 0.4,
          Reservoirs: 9.0,
          TP3: 9.0
        })
      );
    }
    const data: MetroLoadResult = {
      samples,
      t0Sec: t0,
      tLastSec: samples[samples.length - 1]!.tSec,
      sourcePath: 'synth-thermal',
      rowCount: samples.length
    };
    const { events } = buildAllMetroEvents(data);
    expect(events.filter((e) => e.kind === 'metro_structural_decline')).toHaveLength(0);
  });

  it('F1 and F5 count as one pneumatic cluster for promotion independence', () => {
    // only F1+F5 adverse (same cluster) + no other family => should NOT promote (need 2 independent)
    const t0 = 1_580_000_000;
    const samples: MetroSample[] = [];
    for (let i = 0; i < 12 * 24 * 360; i++) {
      const t = t0 + i * 10;
      const adv = i > 10 * 24 * 360;
      samples.push(
        sample(t, {
          loadClass: 'under_load',
          TP2: adv ? 4.0 : 8.5,
          H1: adv ? 4.0 : 0.3,
          DV_pressure: adv ? 3.0 : 0.4,
          Motor_current: 5.7,
          Oil_temperature: 66,
          Reservoirs: 9.0,
          TP3: 9.0
        })
      );
    }
    const data: MetroLoadResult = {
      samples,
      t0Sec: t0,
      tLastSec: samples[samples.length - 1]!.tSec,
      sourcePath: 'synth-cluster',
      rowCount: samples.length
    };
    const { events } = buildAllMetroEvents(data);
    // F1+F5 only => independent votes = 1 => no decline promote
    expect(events.filter((e) => e.kind === 'metro_structural_decline')).toHaveLength(0);
  });

  it('F6 cannot solo-promote structural decline', () => {
    const t0 = 1_580_000_000;
    const samples: MetroSample[] = [];
    for (let i = 0; i < 12 * 24 * 360; i++) {
      const t = t0 + i * 10;
      const adv = i > 10 * 24 * 360;
      samples.push(
        sample(t, {
          loadClass: 'under_load',
          LPS: adv ? 1 : 0,
          TP2: 8.5,
          Motor_current: 5.7,
          Oil_temperature: 66,
          H1: 0.3,
          DV_pressure: 0.4,
          Reservoirs: 9.0,
          TP3: 9.0
        })
      );
    }
    const data: MetroLoadResult = {
      samples,
      t0Sec: t0,
      tLastSec: samples[samples.length - 1]!.tSec,
      sourcePath: 'synth-f6',
      rowCount: samples.length
    };
    const { events } = buildAllMetroEvents(data);
    expect(events.filter((e) => e.kind === 'metro_structural_decline')).toHaveLength(0);
  });

  it('hard gaps break episode continuity', () => {
    const t0 = 1_580_000_000;
    const samples: MetroSample[] = [];
    // baseline
    for (let i = 0; i < 8 * 24 * 360; i++) {
      samples.push(sample(t0 + i * 10, { loadClass: 'under_load' }));
    }
    // adverse short
    const t1 = t0 + 8 * 24 * 3600;
    for (let i = 0; i < 2 * 360; i++) {
      samples.push(
        sample(t1 + i * 10, {
          loadClass: 'under_load',
          TP2: 4,
          Motor_current: 8.5,
          Oil_temperature: 80,
          Reservoirs: 9.5,
          TP3: 8.5
        })
      );
    }
    // hard gap 2h then healthy — must not glue episodes
    const t2 = t1 + 2 * 3600 + 7200;
    for (let i = 0; i < 2 * 24 * 360; i++) {
      samples.push(sample(t2 + i * 10, { loadClass: 'under_load' }));
    }
    const data: MetroLoadResult = {
      samples,
      t0Sec: t0,
      tLastSec: samples[samples.length - 1]!.tSec,
      sourcePath: 'synth-gap',
      rowCount: samples.length
    };
    const buckets = buildBuckets(data);
    expect(buckets.some((b) => b.hardGapBefore)).toBe(true);
  });

  it('repeated persistent condition does not stack indefinitely', () => {
    const data = synthTrajectory();
    // extend adverse for many days
    const t0 = data.tLastSec + 10;
    const extra: MetroSample[] = [];
    for (let i = 0; i < 10 * 24 * 360; i++) {
      extra.push(
        sample(t0 + i * 10, {
          loadClass: 'under_load',
          TP2: 5.0,
          Motor_current: 8.5,
          Oil_temperature: 78,
          H1: 3.0,
          DV_pressure: 2.0,
          Reservoirs: 9.5,
          TP3: 8.5
        })
      );
    }
    const long: MetroLoadResult = {
      samples: [...data.samples, ...extra],
      t0Sec: data.t0Sec,
      tLastSec: extra[extra.length - 1]!.tSec,
      sourcePath: 'synth-stack',
      rowCount: data.rowCount + extra.length
    };
    const { events } = buildAllMetroEvents(long);
    const declines = events.filter((e) => e.kind === 'metro_structural_decline');
    // cooldown/rearm should keep count modest vs bucket count
    expect(declines.length).toBeLessThan(8);
  });

  it('ordinary offload/cooling cannot create recovery without prior adverse', () => {
    const t0 = 1_580_000_000;
    const samples: MetroSample[] = [];
    for (let i = 0; i < 5 * 24 * 360; i++) {
      const under = i < 2 * 24 * 360;
      samples.push(
        sample(t0 + i * 10, {
          loadClass: under ? 'under_load' : 'off_or_offload',
          TP2: under ? 8.5 : -0.01,
          Motor_current: under ? 5.7 : 0.04,
          Oil_temperature: under ? 66 : 55,
          H1: under ? 0.3 : 9.0,
          Reservoirs: 9.0,
          TP3: 9.0
        })
      );
    }
    const data: MetroLoadResult = {
      samples,
      t0Sec: t0,
      tLastSec: samples[samples.length - 1]!.tSec,
      sourcePath: 'synth-cool',
      rowCount: samples.length
    };
    const { events } = buildAllMetroEvents(data);
    expect(events.filter((e) => e.kind === 'metro_structural_improvement')).toHaveLength(0);
  });

  it('synthetic multi-family adverse then normalization can produce decline and recovery', () => {
    const data = synthTrajectory();
    const { events } = buildAllMetroEvents(data);
    const declines = events.filter((e) => e.kind === 'metro_structural_decline');
    const recovers = events.filter((e) => e.kind === 'metro_structural_improvement');
    expect(declines.length).toBeGreaterThanOrEqual(1);
    expect(recovers.length).toBeGreaterThanOrEqual(1);
    expect(recovers[0]!.bucketIndex).toBeGreaterThan(declines[0]!.bucketIndex);
  });

  it('pipeline runs on synthetic without Layer C', () => {
    const data = synthTrajectory();
    const run = runMetropt3(data);
    expect(run.checkpoints.length).toBeGreaterThan(0);
    expect(run.systemId).toBe('metropt3-aircompressor');
    const blob = JSON.stringify(run.allEvents);
    expect(() => assertNoLayerCStrings(blob)).not.toThrow();
  });
});
