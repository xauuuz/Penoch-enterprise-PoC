/** Milestone 3 probe v2: summarize the 167-run milling experiment structure. */
import { loadMatFile } from '../src/adapters/milling/matfile.js';
import type { MatStruct } from '../src/adapters/milling/matfile.js';

const root = loadMatFile('DATA_TEST2/mill.mat');
console.log('top-level:', Object.keys(root).join(', '));
const raw = (root as Record<string, unknown>)['mill'];
const runs = (Array.isArray(raw) ? raw : [raw]) as MatStruct[];
console.log(`total runs parsed: ${runs.length}`);

interface CaseInfo {
  count: number; firstRun: number; lastRun: number;
  feeds: Set<number>; docs: Set<number>; materials: Set<string>;
  vbMeasured: { run: number; vb: number }[];
}
const byCase = new Map<number, CaseInfo>();
const chAgg = new Map<string, { min: number; max: number; missing: number }>();
const CHANNELS = ['time', 'smcAC', 'smcDC', 'vib_table', 'vib_spindle', 'AE_table', 'AE_spindle'];

for (let i = 0; i < runs.length; i++) {
  const r = runs[i];
  const c = Number(r['case']);
  let info = byCase.get(c);
  if (!info) {
    info = { count: 0, firstRun: Number(r['run']), lastRun: Number(r['run']), feeds: new Set(), docs: new Set(), materials: new Set(), vbMeasured: [] };
    byCase.set(c, info);
  }
  info.count++;
  const runId = Number(r['run']);
  info.firstRun = Math.min(info.firstRun, runId);
  info.lastRun = Math.max(info.lastRun, runId);
  info.feeds.add(Number(r['feed']));
  info.docs.add(Number(r['DOC']));
  info.materials.add(String(r['material'] ?? '?'));
  const vb = Number(r['VB']);
  if (Number.isFinite(vb) && vb > 0) info.vbMeasured.push({ run: runId, vb });
  for (const ch of CHANNELS) {
    const v = r[ch];
    const len = Array.isArray(v) ? v.length : typeof v === 'number' ? 1 : -1;
    const cur = chAgg.get(ch) ?? { min: Number.MAX_SAFE_INTEGER, max: 0, missing: 0 };
    if (len < 0) { cur.missing++; cur.min = 0; }
    else { cur.min = Math.min(cur.min, len); cur.max = Math.max(cur.max, len); }
    chAgg.set(ch, cur);
  }
}

console.log(`\ncase | #runs | run ids     | feed     | DOC      | material | VBmeas -> maxVB`);
const sorted = [...byCase.entries()].sort((a, b) => a[0] - b[0]);
let totalVb = 0;
for (const [c, info] of sorted) {
  totalVb += info.vbMeasured.length;
  console.log(
    `${String(c).padStart(4)} | ${String(info.count).padStart(5)} | ${`${info.firstRun}-${info.lastRun}`.padEnd(11)} | ` +
    [...info.feeds].join('/').padEnd(8) + ' | ' + [...info.docs].join('/').padEnd(8) + ' | ' +
    [...info.materials].join(',').slice(0, 8).padEnd(8) + ` | ${String(info.vbMeasured.length).padStart(4)} -> ${info.vbMeasured.length ? Math.max(...info.vbMeasured.map((v) => v.vb)).toFixed(4) : '-'}`
  );
}
console.log(`cases=${sorted.length} totalRuns=${runs.length} VB measurements=${totalVb}`);

console.log('\nchannel sample-length ranges:');
for (const k of CHANNELS) {
  const v = chAgg.get(k);
  console.log(`  ${k.padEnd(12)}: ${v ? `${v.min}..${v.max} samples${v.missing ? `, missing/empty on ${v.missing} runs` : ''}` : 'n/a'}`);
}

for (const c of [2, 6, 16]) {
  const info = byCase.get(c);
  if (!info || info.vbMeasured.length === 0) continue;
  const pts = info.vbMeasured.map((v) => `${v.run}:${v.vb.toFixed(3)}`).join(' ');
  console.log(`\ncase ${c} VB trajectory:\n  ${pts}`);
}
