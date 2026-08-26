/**
 * Deterministic C-MAPSS FD001 profiler (Milestone 2, Phase 2).
 * Prints statistics used to justify the manufacturing ontology.
 * Reads TRAIN data only. Never touches the test or RUL files.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DATA = 'DATA_TEST/train_FD001.txt';
const BASE_CYCLES = 20;
const TAIL_CYCLES = 20;

interface Row { unit: number; cycle: number; settings: number[]; sensors: number[] }

function parse(path: string): Row[] {
  const text = readFileSync(join(process.cwd(), path), 'utf8');
  const rows: Row[] = [];
  let lineNo = 0;
  for (const raw of text.split(/\r?\n/)) {
    lineNo++;
    const t = raw.trim();
    if (t.length === 0) continue;
    const parts = t.split(/\s+/);
    if (parts.length !== 26) throw new Error(`${path}:${lineNo} expected 26 cols got ${parts.length}`);
    const nums = parts.map(Number);
    if (nums.some((n) => !Number.isFinite(n))) throw new Error(`${path}:${lineNo} non-numeric`);
    rows.push({ unit: nums[0], cycle: nums[1], settings: nums.slice(2, 5), sensors: nums.slice(5, 26) });
  }
  return rows;
}

function mean(a: number[]): number { return a.reduce((s, x) => s + x, 0) / a.length; }
function std(a: number[]): number { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); }
function median(a: number[]): number { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
function quantile(a: number[], q: number): number { const s = [...a].sort((x, y) => x - y); const pos = (s.length - 1) * q; const lo = Math.floor(pos); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (pos - lo); }
function pearson(x: number[], y: number[]): number {
  const mx = mean(x), my = mean(y);
  const num = x.reduce((s, xi, i) => s + (xi - mx) * (y[i] - my), 0);
  const den = Math.sqrt(x.reduce((s, xi) => s + (xi - mx) ** 2, 0) * y.reduce((s, yi) => s + (yi - my) ** 2, 0));
  return den === 0 ? 0 : num / den;
}

const rows = parse(DATA);
const byUnit = new Map<number, Row[]>();
for (const r of rows) { const l = byUnit.get(r.unit) ?? []; l.push(r); byUnit.set(r.unit, l); }
const lifetimes = [...byUnit.entries()].map(([u, rs]) => ({ unit: u, cycles: rs.length }))
  .sort((a, b) => a.cycles - b.cycles);

console.log(`rows=${rows.length} engines=${byUnit.size}`);
console.log(`cycles/engine min=${lifetimes[0].cycles} p25=${quantile(lifetimes.map(l=>l.cycles),0.25)} median=${median(lifetimes.map(l=>l.cycles))} p75=${quantile(lifetimes.map(l=>l.cycles),0.75)} max=${lifetimes[lifetimes.length-1].cycles}`);
console.log(`shortest5=${lifetimes.slice(0,5).map(l=>`u${l.unit}:${l.cycles}`).join(',')}`);
console.log(`longest5=${lifetimes.slice(-5).map(l=>`u${l.unit}:${l.cycles}`).join(',')}`);

for (let c = 0; c < 3; c++) {
  const vals = rows.map((r) => r.settings[c]);
  console.log(`setting${c + 1}: min=${Math.min(...vals)} max=${Math.max(...vals)} std=${std(vals).toExponential(3)}`);
}

interface SensorProfile { id: number; min: number; max: number; gstd: number; upDrift: number; downDrift: number; medAbsDrift: number; baseNoiseMed: number; corrLife: number }
const profiles: SensorProfile[] = [];
for (let s = 0; s < 21; s++) {
  const vals = rows.map((r) => r.sensors[s]);
  const drifts: number[] = []; const noises: number[] = [];
  const zx: number[] = []; const zy: number[] = [];
  for (const [, rs] of byUnit) {
    const sorted = [...rs].sort((a, b) => a.cycle - b.cycle);
    const head = sorted.slice(0, BASE_CYCLES).map((r) => r.sensors[s]);
    const tail = sorted.slice(-TAIL_CYCLES).map((r) => r.sensors[s]);
    const mu = mean(head); const sigma = std(head);
    noises.push(sigma);
    drifts.push(sigma === 0 ? 0 : (mean(tail) - mu) / sigma);
    const n = sorted.length;
    sorted.forEach((r, i) => { zx.push((r.sensors[s] - mu)); zy.push(i / (n - 1)); });
  }
  profiles.push({
    id: s + 1, min: Math.min(...vals), max: Math.max(...vals), gstd: std(vals),
    upDrift: drifts.filter((d) => d > 1).length,
    downDrift: drifts.filter((d) => d < -1).length,
    medAbsDrift: median(drifts.map(Math.abs)),
    baseNoiseMed: median(noises),
    corrLife: pearson(zx, zy)
  });
}
console.log('sensor min max gstd up>1sig down>1sig medAbsDrift baseNoiseMed corrLife');
for (const p of profiles) {
  console.log(`s${String(p.id).padStart(2)} ${p.min.toPrecision(6)} ${p.max.toPrecision(6)} ${p.gstd.toPrecision(6)} ${p.upDrift} ${p.downDrift} ${p.medAbsDrift.toFixed(2)} ${p.baseNoiseMed.toPrecision(4)} ${p.corrLife.toFixed(3)}`);
}
