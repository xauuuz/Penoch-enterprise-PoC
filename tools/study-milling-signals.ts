/**
 * Milestone 4 Phase 1 — raw-signal study across wear stages.
 * Compares windowed statistics for representative runs chosen via VB labels
 * OFFLINE (investigation only; runtime adapter never sees VB).
 */
import { readFileSync } from 'node:fs';
import { loadMatFile } from '../src/adapters/milling/matfile.js';
import type { MatStruct } from '../src/adapters/milling/matfile.js';

const root = loadMatFile('DATA_TEST2/mill.mat');
const runs = (root as Record<string, unknown>)['mill'] as MatStruct[];
const byKey = new Map<string, MatStruct>();
for (const r of runs) byKey.set(`${r['case']}#${r['run']}`, r);

const NWIN = 10;

function windows(x: number[]): number[][] {
  const w = Math.floor(x.length / NWIN);
  const out: number[][] = [];
  for (let i = 0; i < NWIN; i++) out.push(x.slice(i * w, (i + 1) * w));
  return out;
}
function rms(a: number[]): number {
  let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / a.length);
}
function hfRatio(a: number[]): number {
  // High-frequency proxy: energy of first differences / total energy.
  let d = 0; let t = 0;
  for (let i = 1; i < a.length; i++) { const dd = a[i] - a[i - 1]; d += dd * dd; }
  for (const v of a) t += v * v;
  return t === 0 ? 0 : d / t;
}
function kurtosis(a: number[]): number {
  const m = a.reduce((s, v) => s + v, 0) / a.length;
  let m2 = 0, m4 = 0;
  for (const v of a) { const d = v - m; m2 += d * d; m4 += d ** 4; }
  m2 /= a.length; m4 /= a.length;
  return m2 === 0 ? 0 : m4 / (m2 * m2);
}

// Representative selection (VB used offline to pick examples):
const picks: Array<{ label: string; key: string; vb: string }> = [
  { label: 'c13-r4  low-wear   (VB .31)', key: '13#4', vb: '.31' },
  { label: 'c13-r10 mid       (VB .90)', key: '13#10', vb: '.90' },
  { label: 'c13-r15 SEVERE    (VB1.53)', key: '13#15', vb: '1.53' },
  { label: 'c14-r9  v3-MISS   (VB1.14)', key: '14#9', vb: '1.14' },
  { label: 'c14-r6  v3-MISS   (VB .62)', key: '14#6', vb: '.62' },
  { label: 'c11-r20 v3-MISS   (VB .74)', key: '11#20', vb: '.74' },
  { label: 'c2-r3   healthy   (VB .14)', key: '2#3', vb: '.14' },
  { label: 'c16-r5  healthy-ish(VB.40)', key: '16#5', vb: '.40' }
];

const CHANNELS = ['vib_spindle', 'AE_spindle', 'vib_table', 'smcDC'] as const;

console.log('Per-channel windowed stats | columns: winRMSmed / winRMSmax(excur=x) / HFmed / kurtMax / burstWin#');
for (const pick of picks) {
  const r = byKey.get(pick.key);
  if (!r) { console.log(`${pick.label}: MISSING`); continue; }
  console.log(`\n--- ${pick.label} ---`);
  for (const ch of CHANNELS) {
    const sig = Array.isArray(r[ch]) ? (r[ch] as number[]).filter((v) => Number.isFinite(v)) : [];
    if (sig.length < 100) { console.log(`  ${ch.padEnd(12)}: insufficient samples (${sig.length})`); continue; }
    const ws = windows(sig);
    const rmss = ws.map(rms);
    const hfs = ws.map((w) => hfRatio(w));
    const kurts = ws.map((w) => kurtosis(w));
    const med = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const medRms = med(rmss);
    const maxRms = Math.max(...rmss);
    const exc = medRms > 0 ? maxRms / medRms : 0;
    const burst = rmss.filter((v) => v > medRms * 1.35).length;
    console.log(
      `  ${ch.padEnd(12)}: ${med(rmss).toExponential(2)} / ${maxRms.toExponential(2)} (x${exc.toFixed(1)}) | ` +
      `HF ${med(hfs).toFixed(2)} | kurt ${Math.max(...kurts).toFixed(1)} | burstWins=${burst}`
    );
  }
  const dc = Array.isArray(r['smcDC']) ? (r['smcDC'] as number[]) : [];
  console.log(`  smcDC mean  : ${(dc.reduce((s, v) => s + v, 0) / Math.max(dc.length, 1)).toFixed(1)}`);
}
