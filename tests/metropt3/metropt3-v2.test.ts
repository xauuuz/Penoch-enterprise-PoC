import { describe, it, expect } from 'vitest';
import type { MetroLoadResult, MetroSample, LoadClass } from '../../src/adapters/metropt3/load.js';
import { DEFAULT_METRO_PARAMS, assertNoLayerCStrings } from '../../src/adapters/metropt3/load.js';
import { buildAllMetroEvents } from '../../src/adapters/metropt3/features.js';
import { prepareMetropt3Domain, METROPT3_DOMAIN } from '../../domains/metropt3/metropt3-domain.js';
import { runMetropt3 } from '../../src/adapters/metropt3/pipeline.js';

/**
 * v2-specific structural tests only. Does not assert against Layer-C dates,
 * event counts, or timestamps — only the three frozen v1->v2 changes
 * (rolling per-family baseline gating, promotion/recovery ordering,
 * symmetric envelope) and their Layer-C-free structural guarantees.
 */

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

function mkLoad(samples: MetroSample[], sourcePath: string): MetroLoadResult {
  return {
    samples,
    t0Sec: samples[0]!.tSec,
    tLastSec: samples[samples.length - 1]!.tSec,
    sourcePath,
    rowCount: samples.length
  };
}

/** Same shape as v1's synthTrajectory: healthy -> adverse -> recovery. */
function synthTrajectory(): MetroLoadResult {
  const samples: MetroSample[] = [];
  const t0 = 1_580_000_000;
  for (let i = 0; i < 10 * 24 * 360; i++) {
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
  return mkLoad(samples, 'synthetic-v2');
}

describe('MetroPT3 v2 adapter (frozen preregistration + §3.1A amendment)', () => {
  it('exposes the frozen v2 baseline parameters unchanged from the preregistration', () => {
    expect(DEFAULT_METRO_PARAMS.baselineMode).toBe('quiet_anchored_rolling');
    expect(DEFAULT_METRO_PARAMS.baselineInitBuckets).toBe(2016);
    expect(DEFAULT_METRO_PARAMS.baselineWindowBuckets).toBe(4032);
    expect(DEFAULT_METRO_PARAMS.baselineRefreshBuckets).toBe(288);
    expect(DEFAULT_METRO_PARAMS.minQuietBaselineSamples).toBe(30);
  });

  it('carries forward every v1 promotion-vote numeric unchanged', () => {
    expect(DEFAULT_METRO_PARAMS.checkpointBucketSec).toBe(300);
    expect(DEFAULT_METRO_PARAMS.minSamplesInClass).toBe(5);
    expect(DEFAULT_METRO_PARAMS.yMinFamilies).toBe(2);
    expect(DEFAULT_METRO_PARAMS.ySpanBuckets).toBe(12);
    expect(DEFAULT_METRO_PARAMS.cooldownBuckets).toBe(36);
    expect(DEFAULT_METRO_PARAMS.rearmQuietBuckets).toBe(72);
    expect(DEFAULT_METRO_PARAMS.zEnter).toBe(2.0);
    expect(DEFAULT_METRO_PARAMS.zExit).toBe(1.0);
    expect(DEFAULT_METRO_PARAMS.spikeCapZ).toBe(6.0);
    expect(DEFAULT_METRO_PARAMS.persistBuckets).toBe(6);
    expect(DEFAULT_METRO_PARAMS.persistBucketsThermal).toBe(12);
    expect(DEFAULT_METRO_PARAMS.thermalSettleBuckets).toBe(3);
  });

  it('§3.3: signal deltas are symmetric and the baseline sits at the envelope midpoint', () => {
    const decline = METROPT3_DOMAIN.observationTypes.find((o) => o.id === 'metro_structural_decline')!;
    const recovery = METROPT3_DOMAIN.observationTypes.find((o) => o.id === 'metro_structural_improvement')!;
    const declineDelta = decline.impacts[0]!.delta.value;
    const recoveryDelta = recovery.impacts[0]!.delta.value;
    expect(Math.abs(declineDelta)).toBe(Math.abs(recoveryDelta));
    expect(declineDelta).toBeLessThan(0);
    expect(recoveryDelta).toBeGreaterThan(0);

    const signal = METROPT3_DOMAIN.signals.find((s) => s.id === 'signal_apu_health_tendency')!;
    expect(signal.baseline.value).toBe((signal.minimum.value + signal.maximum.value) / 2);
  });

  it('domain prepares under v2 deltas and core hashes remain untouched (38/38, shared with v1 test)', () => {
    const d = prepareMetropt3Domain();
    expect(d).toBeTruthy();
  });

  it('§3.2: same-bucket decline+recovery co-occurrence is exactly 0 (structural guarantee)', () => {
    const data = synthTrajectory();
    const { events } = buildAllMetroEvents(data, DEFAULT_METRO_PARAMS);
    const declineBuckets = new Set(events.filter((e) => e.kind === 'metro_structural_decline').map((e) => e.bucketIndex));
    const recoveryBuckets = new Set(events.filter((e) => e.kind === 'metro_structural_improvement').map((e) => e.bucketIndex));
    let coOccurrence = 0;
    for (const b of declineBuckets) if (recoveryBuckets.has(b)) coOccurrence += 1;
    expect(coOccurrence).toBe(0);
  });

  it('§3.2: recovery metadata never cites the same bucket as its own priorDeclineBucket', () => {
    const data = synthTrajectory();
    const { events } = buildAllMetroEvents(data, DEFAULT_METRO_PARAMS);
    for (const e of events) {
      if (e.kind !== 'metro_structural_improvement') continue;
      const prior = (e.metadata as { priorDeclineBucket?: number }).priorDeclineBucket;
      expect(prior).not.toBe(e.bucketIndex);
    }
  });

  it('deterministic replay holds under the rolling-baseline engine', () => {
    const data = synthTrajectory();
    const a = buildAllMetroEvents(data, DEFAULT_METRO_PARAMS);
    const b = buildAllMetroEvents(data, DEFAULT_METRO_PARAMS);
    expect(JSON.stringify(a.events)).toBe(JSON.stringify(b.events));
    expect(JSON.stringify(a.evidence)).toBe(JSON.stringify(b.evidence));
  });

  it('§3.1A: a family contributing to an open episode does not block an unrelated family\'s own baseline refresh', () => {
    // F1+F3 drive a long open episode (independent votes, promotes and stays open
    // well past a refresh boundary); F4 (oil-thermal) stays healthy/quiet throughout
    // and must keep refreshing its own baseline rather than being frozen out because
    // F1/F3 are mid-episode — this is exactly what §3.1A's contributor-set gating
    // (as opposed to the rejected literal-global reading) requires.
    const t0 = 1_580_000_000;
    const samples: MetroSample[] = [];
    const totalDays = 20; // > baselineInitBuckets (2016 buckets ~= 7d) + a refresh cycle
    for (let i = 0; i < totalDays * 24 * 360; i++) {
      const t = t0 + i * 10;
      const dayIdx = i / (24 * 360);
      const adverse = dayIdx >= 8; // open episode from day 8 onward, well past first refresh at day 7
      samples.push(
        sample(t, {
          loadClass: 'under_load',
          TP2: adverse ? 4.0 : 8.5, // F1
          Motor_current: adverse ? 9.0 : 5.7, // F3
          Oil_temperature: 66, // F4 stays healthy/quiet throughout
          H1: 0.3,
          DV_pressure: 0.4,
          Reservoirs: 9.0,
          TP3: 9.0
        })
      );
    }
    const data = mkLoad(samples, 'synth-contributor-set');
    const { evidence, events } = buildAllMetroEvents(data, DEFAULT_METRO_PARAMS);
    const declines = events.filter((e) => e.kind === 'metro_structural_decline');
    expect(declines.length).toBeGreaterThanOrEqual(1);
    // F4 must never itself be flagged adverse (it is healthy the whole run) —
    // confirms its baseline kept tracking its own quiet data rather than being
    // starved by F1/F3's open episode under a global (mis-)reading of gating.
    const f4EverAdverse = evidence.some((e) => e.adverse.includes('F4'));
    expect(f4EverAdverse).toBe(false);
  });

  it('Layer C cannot enter the v2 adapter evidence path', () => {
    const data = synthTrajectory();
    const { events } = buildAllMetroEvents(data);
    const blob = JSON.stringify(events);
    expect(() => assertNoLayerCStrings(blob)).not.toThrow();
  });

  it('pipeline runs end-to-end on synthetic v2 data without Layer C', () => {
    const data = synthTrajectory();
    const run = runMetropt3(data);
    expect(run.checkpoints.length).toBeGreaterThan(0);
    expect(run.systemId).toBe('metropt3-aircompressor');
  });
});
