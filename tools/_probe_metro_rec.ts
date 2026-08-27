
import { buildAllMetroEvents } from '../src/adapters/metropt3/features.js';
import type { MetroLoadResult, MetroSample, LoadClass } from '../src/adapters/metropt3/load.js';

function sample(tSec: number, o: Partial<MetroSample> & { loadClass?: LoadClass } = {}): MetroSample {
  const lc = o.loadClass ?? 'under_load';
  return {
    tSec,
    TP2: o.TP2 ?? 8.5, TP3: o.TP3 ?? 9.0, H1: o.H1 ?? 0.3, DV_pressure: o.DV_pressure ?? 0.4,
    Reservoirs: o.Reservoirs ?? 9.0, Oil_temperature: o.Oil_temperature ?? 66, Motor_current: o.Motor_current ?? 5.7,
    COMP: lc === 'off_or_offload' ? 1 : 0, DV_eletric: lc === 'under_load' ? 1 : 0,
    Towers: 0, LPS: 0, Pressure_switch: 1, Oil_level: 1, Caudal_impulses: 1, loadClass: lc
  };
}
const samples: MetroSample[] = [];
const t0 = 1_580_000_000;
for (let i = 0; i < 10 * 24 * 360; i++) samples.push(sample(t0 + i * 10, { loadClass: 'under_load' }));
const tAdv0 = t0 + 10 * 24 * 3600;
for (let i = 0; i < 2 * 24 * 360; i++) samples.push(sample(tAdv0 + i * 10, { TP2: 5, Motor_current: 8.5, Oil_temperature: 78, H1: 3, DV_pressure: 2, Reservoirs: 9.5, TP3: 8.5, loadClass: 'under_load' }));
const tRec0 = tAdv0 + 2 * 24 * 3600;
for (let i = 0; i < 2 * 24 * 360; i++) samples.push(sample(tRec0 + i * 10, { loadClass: 'under_load' }));
const data: MetroLoadResult = { samples, t0Sec: t0, tLastSec: samples[samples.length-1]!.tSec, sourcePath: 'x', rowCount: samples.length };
const { events, evidence } = buildAllMetroEvents(data);
console.log('declines', events.filter(e=>e.kind==='metro_structural_decline').length);
console.log('recovers', events.filter(e=>e.kind==='metro_structural_improvement').length);
console.log('events', events.map(e=>({k:e.kind,b:e.bucketIndex})));
const last = evidence[evidence.length-1]!;
console.log('last adverse', last.adverse, 'improving', last.improving);
const mid = evidence[Math.floor(evidence.length*0.7)]!;
console.log('mid', mid.bucketIndex, mid.adverse, mid.improving);
