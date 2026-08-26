/**
 * MILLING M4 head-to-head + ablation engine.
 * Runs v3 AND v4 longitudinal pipelines over all 16 tools (leakage-safe
 * per-model), scored against POST-HOC VB max flank wear (>=0.50 mm).
 * VB is NOT read by either pipeline; only used to label outcomes here.
 *
 * Usage: node node_modules/tsx/dist/cli.mjs tools/compare-milling.ts [mode]
 *   mode = full | nofreq | norel | notrans | nocoh   (full = default)
 */
import { join } from 'node:path';
import { loadMatFile } from '../src/adapters/milling/matfile.js';
import type { MatStruct } from '../src/adapters/milling/matfile.js';
import { runMillingLongitudinal as runV3 } from '../src/adapters/milling/pipeline.js';
import { runMillingLongitudinalV4 } from '../src/adapters/milling/pipelineV4.js';
import { DEFAULT_MILLING_CONFIG_V4, type MillingConfigV4 } from '../src/adapters/milling/featuresV4.js';

const root = loadMatFile(join(process.cwd(), 'DATA_TEST2/mill.mat')) as Record<string, unknown>;
const allRuns = (root as Record<string, unknown>)['mill'] as MatStruct[];
const byCase = new Map<number, MatStruct[]>();
for (const r of allRuns) { const c = Number(r['case']); const l = byCase.get(c) ?? []; l.push(r); byCase.set(c, l); }
for (const l of byCase.values()) l.sort((a, b) => Number(a['run']) - Number(b['run']));
const cases = Array.from(byCase.keys()).sort((a, b) => a - b);

interface ToolScore {
  tool: number; maxVB: number; trueWear: boolean;
  adverseRun: number | null; maxWear: number; materialChanges: number;
  decisions: number; critFlags: number; events: number;
}
function maxVB(c: number): number {
  let m = 0; for (const r of byCase.get(c)!) { const v = Number(r['VB']); if (Number.isFinite(v) && v > m) m = v; }
  return m;
}

const TRUE_WEAR_VB = 0.5;

function scoreV3(c: number): ToolScore {
  const r = runV3(byCase.get(c)!, c);
  const s = emptyScore(c);
  fillFromCheckpoints(r.checkpoints, s);
  return s;
}
function cfgFor(mode: string): MillingConfigV4 {
  const d = DEFAULT_MILLING_CONFIG_V4;
  const b: MillingConfigV4 = {
    ...d,
    hfShiftRatio: mode === 'nofreq' ? 999 : d.hfShiftRatio,
    instabilityGap: mode === 'norel' ? 999 : d.instabilityGap,
    burstExcursionRatio: mode === 'notrans' ? 999 : d.burstExcursionRatio,
    minChannels: mode === 'nocoh' ? 99 : d.minChannels,
    strongSingleRatio: mode === 'nocoh' ? 999 : d.strongSingleRatio
  };
  return b;
}
function scoreV4(c: number, mode: string): ToolScore {
  const r = runMillingLongitudinalV4(byCase.get(c)!, c, cfgFor(mode));
  const s = emptyScore(c);
  fillFromCheckpoints(r.checkpoints, s);
  return s;
}
function emptyScore(c: number): ToolScore {
  return { tool: c, maxVB: maxVB(c), trueWear: maxVB(c) >= TRUE_WEAR_VB,
    adverseRun: null, maxWear: 0, materialChanges: 0, decisions: 0, critFlags: 0, events: 0 };
}
function fillFromCheckpoints(cps: Array<{ run: number; result: any; newCandidates: readonly unknown[] }>, s: ToolScore) {
  const WEAR_SIGNAL = 'signal_tool_wear_evidence';
  for (const cp of cps) {
    const d = cp.result.snapshot.direction.value;
    if ((d === 'DETERIORATING' || d === 'SLIGHTLY_DETERIORATING') && s.adverseRun === null) s.adverseRun = cp.run;
    for (const sig of cp.result.snapshot.signals) { if (sig.signalId === WEAR_SIGNAL) s.maxWear = Math.max(s.maxWear, sig.value); }
    s.materialChanges += cp.result.materialChanges.length;
    s.decisions += cp.result.decisionCandidates.length;
    s.critFlags += cp.result.materialChanges.filter((m: any) => m.severity === 'CRITICAL').length;
    s.events += cp.newCandidates.length;
  }
  if (s.maxWear >= 65) s.critFlags++;
}

function aggregate(scores: ToolScore[], lastRunBy: Map<number, number>) {
  let TP = 0, FP = 0, FN = 0, late = 0; const leads: number[] = [];
  for (const s of scores) {
        const det = s.adverseRun !== null;
    if (s.trueWear && det) { TP++; const lr = lastRunBy.get(s.tool)!; const lead = lr - (s.adverseRun as number); leads.push(lead); if (lead <= 0) late++; }
    if (!s.trueWear && det) FP++;
    if (s.trueWear && !det) FN++;
  }
  const medLead = leads.length ? [...leads].sort((a, b) => a - b)[Math.floor(leads.length / 2)] : 0;
  return { TP, FP, FN, late, mat: scores.filter((s) => s.materialChanges > 0).length,
    dec: scores.filter((s) => s.decisions > 0).length,
    crit: scores.reduce((a, s) => a + s.critFlags, 0),
    events: scores.reduce((a, s) => a + s.events, 0), medLead };
}

const mode = process.argv[2] ?? 'full';
const lastRunBy = new Map<number, number>();
for (const c of cases) lastRunBy.set(c, byCase.get(c)!.length);

const v3 = cases.map(scoreV3);
const v4 = cases.map((c) => scoreV4(c, mode));
const a3 = aggregate(v3, lastRunBy);
const a4 = aggregate(v4, lastRunBy);

if (mode !== 'full') {
  console.log(`ABLATION ${mode}: v4 detection ${a4.TP}/${v3.length} (FP ${a4.FP} FN ${a4.FN}) medLead ${a4.medLead}`);
  process.exit(0);
}

console.log('# Milling v3 vs v4 — Head-to-Head (16 tools, post-hoc VB threshold ≥0.50mm)');
console.log('');
console.log('| tool | maxVB | true-wear | v3 adverse@r | v4 adverse@r | v3 wearIdx | v4 wearIdx | v3 mats/dec/crit | v4 mats/dec/crit |');
console.log('|---|---|---|---|---|---|---|---|---|');
for (let i = 0; i < cases.length; i++) {
  const a = v3[i], b = v4[i];
  console.log(`| ${a.tool} | ${a.maxVB.toFixed(2)} | ${a.trueWear ? 'YES' : 'no'} | ${a.adverseRun ?? '-'} | ${b.adverseRun ?? '-'} | ${a.maxWear.toFixed(0)} | ${b.maxWear.toFixed(0)} | ${a.materialChanges}/${a.decisions}/${a.critFlags} | ${b.materialChanges}/${b.decisions}/${b.critFlags} |`);
}
console.log('');
console.log('## Summary (post-hoc VB ≥0.50mm)');
console.log('| metric | v3 | v4 |');
console.log('|---|---|---|');
console.log(`| TRUE POSITIVES | ${a3.TP} | ${a4.TP} |`);
console.log(`| FALSE POSITIVES | ${a3.FP} | ${a4.FP} |`);
console.log(`| FALSE NEGATIVES | ${a3.FN} | ${a4.FN} |`);
console.log(`| LATE (lead≤0) | ${a3.late} | ${a4.late} |`);
console.log(`| material-change coverage | ${a3.mat} | ${a4.mat} |`);
console.log(`| decision coverage | ${a3.dec} | ${a4.dec} |`);
console.log(`| CRITICAL flags | ${a3.crit} | ${a4.crit} |`);
console.log(`| candidate events total | ${a3.events} | ${a4.events} |`);
const v3fn = v3.filter((s) => s.trueWear && s.adverseRun === null).map((s) => s.tool);
const recovered = v3fn.filter((t) => v4.find((s) => s.tool === t && s.adverseRun !== null));
console.log(`| v3 FN recovered by v4 | ${recovered.join(',') || '-'} |`);
const fn4new = v4.filter((s) => s.trueWear && s.adverseRun === null && v3.find((t) => t.tool === s.tool && t.adverseRun !== null)).map((s) => s.tool);
console.log(`| NEW FN (v3 had TP, v4 lost) | ${fn4new.join(',') || '-'} |`);
console.log(`| v4 FN tools | ${v4.filter((s) => s.trueWear && s.adverseRun === null).map((s) => s.tool).join(',') || '-'} |`);
console.log(`| median lead (TP) | ${a3.medLead} | ${a4.medLead} |`);

