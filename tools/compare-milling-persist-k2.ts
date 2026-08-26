/**
 * Three-way: v4 baseline | dependence-v1 | dependence-v1 + persist K=2.
 * Adapter-only. VB post-hoc. No tuning. Real engine CRITICAL only.
 */
import { join } from 'node:path';
import { loadMatFile } from '../src/adapters/milling/matfile.js';
import type { MatStruct } from '../src/adapters/milling/matfile.js';
import { runMillingLongitudinalV4 } from '../src/adapters/milling/pipelineV4.js';
import { runMillingLongitudinalV4Dependence } from '../src/adapters/milling/pipelineV4Dependence.js';
import { runMillingLongitudinalV4PersistK2 } from '../src/adapters/milling/pipelineV4PersistK2.js';
import { DEFAULT_MILLING_CONFIG_V4 } from '../src/adapters/milling/featuresV4.js';

const WEAR_SIGNAL = 'signal_tool_wear_evidence';
const TRUE_WEAR_VB = 0.5;
const FOCUS = [4, 7, 13, 14] as const;

const root = loadMatFile(join(process.cwd(), 'DATA_TEST2/mill.mat')) as Record<string, unknown>;
const allRuns = (root as Record<string, unknown>)['mill'] as MatStruct[];
const byCase = new Map<number, MatStruct[]>();
for (const r of allRuns) {
  const c = Number(r['case']);
  const l = byCase.get(c) ?? [];
  l.push(r);
  byCase.set(c, l);
}
for (const l of byCase.values()) l.sort((a, b) => Number(a['run']) - Number(b['run']));
const cases = Array.from(byCase.keys()).sort((a, b) => a - b);

interface ToolScore {
  tool: number;
  maxVB: number;
  trueWear: boolean;
  lastRun: number;
  adverseRun: number | null;
  advisoryRun: number | null;
  decisionRun: number | null;
  maxWear: number;
  materialChanges: number;
  decisions: number;
  engineCritical: number;
  candidates: number;
  releasedRun: number | null;
}

function maxVB(c: number): number {
  let m = 0;
  for (const r of byCase.get(c)!) {
    const v = Number(r['VB']);
    if (Number.isFinite(v) && v > m) m = v;
  }
  return m;
}
function empty(c: number): ToolScore {
  return {
    tool: c, maxVB: maxVB(c), trueWear: maxVB(c) >= TRUE_WEAR_VB,
    lastRun: byCase.get(c)!.length,
    adverseRun: null, advisoryRun: null, decisionRun: null,
    maxWear: 0, materialChanges: 0, decisions: 0, engineCritical: 0,
    candidates: 0, releasedRun: null
  };
}
function fill(cps: readonly any[], s: ToolScore, trackRelease = false): void {
  for (const cp of cps) {
    const d = cp.result.snapshot.direction.value;
    if ((d === 'DETERIORATING' || d === 'SLIGHTLY_DETERIORATING') && s.adverseRun === null) {
      s.adverseRun = cp.run;
    }
    for (const sig of cp.result.snapshot.signals) {
      if (sig.signalId === WEAR_SIGNAL) s.maxWear = Math.max(s.maxWear, sig.value);
    }
    for (const mc of cp.result.materialChanges) {
      s.materialChanges += 1;
      if (mc.severity === 'CRITICAL') s.engineCritical += 1;
      if (
        s.advisoryRun === null &&
        mc.severity === 'WARNING' &&
        mc.type === 'SIGNAL_THRESHOLD_BREACH'
      ) s.advisoryRun = cp.run;
    }
    if (cp.result.decisionCandidates.length > 0 && s.decisionRun === null) {
      s.decisionRun = cp.run;
    }
    s.decisions += cp.result.decisionCandidates.length;
    s.candidates += cp.newCandidates.length;
    if (trackRelease && cp.persistenceReleased && s.releasedRun === null) {
      s.releasedRun = cp.run;
    }
  }
}

function scoreV4(c: number): ToolScore {
  const r = runMillingLongitudinalV4(byCase.get(c)!, c, DEFAULT_MILLING_CONFIG_V4);
  const s = empty(c); fill(r.checkpoints, s); return s;
}
function scoreDep(c: number): ToolScore {
  const r = runMillingLongitudinalV4Dependence(byCase.get(c)!, c, DEFAULT_MILLING_CONFIG_V4);
  const s = empty(c); fill(r.checkpoints, s); return s;
}
function scoreK2(c: number): ToolScore {
  const r = runMillingLongitudinalV4PersistK2(byCase.get(c)!, c, DEFAULT_MILLING_CONFIG_V4);
  const s = empty(c); fill(r.checkpoints, s, true); return s;
}

function aggregate(scores: ToolScore[]) {
  let TP = 0, FP = 0, FN = 0, TN = 0;
  const leads: number[] = [];
  for (const s of scores) {
    const det = s.adverseRun !== null;
    if (s.trueWear && det) { TP++; leads.push(s.lastRun - (s.adverseRun as number)); }
    else if (!s.trueWear && det) FP++;
    else if (s.trueWear && !det) FN++;
    else TN++;
  }
  const medLead = leads.length
    ? [...leads].sort((a, b) => a - b)[Math.floor(leads.length / 2)]
    : null;
  return {
    TP, FP, FN, TN,
    positiveRate: (TP + FP) / scores.length,
    matTools: scores.filter((s) => s.materialChanges > 0).length,
    decTools: scores.filter((s) => s.decisions > 0).length,
    engineCritical: scores.reduce((a, s) => a + s.engineCritical, 0),
    candidates: scores.reduce((a, s) => a + s.candidates, 0),
    medLead
  };
}

const v4 = cases.map(scoreV4);
const dep = cases.map(scoreDep);
const k2 = cases.map(scoreK2);
const a4 = aggregate(v4);
const ad = aggregate(dep);
const ak = aggregate(k2);

function fmt(n: number | null | undefined): string {
  return n === null || n === undefined ? '-' : String(n);
}

console.log('# Milling three-way: v4 | dependence-v1 | dependence-v1 + persist K=2');
console.log('Policy stack for K2: wear-strongest-per-run-v1 THEN wear-persist-k2-v1');
console.log('Post-hoc VB ≥0.50 mm = true wear. CRITICAL = engine materialChanges only.');
console.log('K=2 fixed a-priori (not tuned).');
console.log('');
console.log('| tool | maxVB | true | v4 adv@ | dep adv@ | k2 adv@ | v4 wear | dep wear | k2 wear | v4 cE | dep cE | k2 cE | k2 released@ |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (let i = 0; i < cases.length; i++) {
  const a = v4[i], b = dep[i], c = k2[i];
  console.log(
    `| ${a.tool} | ${a.maxVB.toFixed(2)} | ${a.trueWear ? 'Y' : 'n'} | ${fmt(a.adverseRun)} | ${fmt(b.adverseRun)} | ${fmt(c.adverseRun)} | ${a.maxWear.toFixed(0)} | ${b.maxWear.toFixed(0)} | ${c.maxWear.toFixed(0)} | ${a.engineCritical} | ${b.engineCritical} | ${c.engineCritical} | ${fmt(c.releasedRun)} |`
  );
}

console.log('');
console.log('## Summary');
console.log('| metric | v4 baseline | dependence-v1 | dep+persist K=2 |');
console.log('|---|---|---|---|');
console.log(`| TP | ${a4.TP} | ${ad.TP} | ${ak.TP} |`);
console.log(`| FP | ${a4.FP} | ${ad.FP} | ${ak.FP} |`);
console.log(`| FN | ${a4.FN} | ${ad.FN} | ${ak.FN} |`);
console.log(`| TN | ${a4.TN} | ${ad.TN} | ${ak.TN} |`);
console.log(`| positive rate | ${(a4.positiveRate * 100).toFixed(1)}% | ${(ad.positiveRate * 100).toFixed(1)}% | ${(ak.positiveRate * 100).toFixed(1)}% |`);
console.log(`| material-change coverage (tools) | ${a4.matTools} | ${ad.matTools} | ${ak.matTools} |`);
console.log(`| decision coverage (tools) | ${a4.decTools} | ${ad.decTools} | ${ak.decTools} |`);
console.log(`| engine CRITICAL events (total) | ${a4.engineCritical} | ${ad.engineCritical} | ${ak.engineCritical} |`);
console.log(`| candidate count (total) | ${a4.candidates} | ${ad.candidates} | ${ak.candidates} |`);
console.log(`| median lead (TP, runs) | ${a4.medLead ?? '-'} | ${ad.medLead ?? '-'} | ${ak.medLead ?? '-'} |`);

console.log('');
console.log('## Classification lists (K=2)');
console.log(`k2 FP tools: ${k2.filter((s) => !s.trueWear && s.adverseRun !== null).map((s) => s.tool).join(',') || '-'}`);
console.log(`k2 FN tools: ${k2.filter((s) => s.trueWear && s.adverseRun === null).map((s) => s.tool).join(',') || '-'}`);
console.log(`k2 TN tools: ${k2.filter((s) => !s.trueWear && s.adverseRun === null).map((s) => s.tool).join(',') || '-'}`);
console.log(`dep FP tools: ${dep.filter((s) => !s.trueWear && s.adverseRun !== null).map((s) => s.tool).join(',') || '-'}`);
console.log(`v4 FP tools: ${v4.filter((s) => !s.trueWear && s.adverseRun !== null).map((s) => s.tool).join(',') || '-'}`);

console.log('');
console.log('## Focus timelines (cases 4 / 7 / 13 / 14)');
console.log('| case | role | maxVB | v4 firstAdverse | dep firstAdverse | k2 firstAdverse | k2 released@ | k2 firstAdvisory | k2 firstDecision | k2 maxWear | lastRun |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const t of FOCUS) {
  const a = v4.find((s) => s.tool === t)!;
  const b = dep.find((s) => s.tool === t)!;
  const c = k2.find((s) => s.tool === t)!;
  const role = c.trueWear ? 'TP-expect' : 'FP-expect';
  console.log(
    `| ${t} | ${role} | ${c.maxVB.toFixed(2)} | ${fmt(a.adverseRun)} | ${fmt(b.adverseRun)} | ${fmt(c.adverseRun)} | ${fmt(c.releasedRun)} | ${fmt(c.advisoryRun)} | ${fmt(c.decisionRun)} | ${c.maxWear.toFixed(1)} | ${c.lastRun} |`
  );
}

// Pre-registered check
const c4 = k2.find((s) => s.tool === 4)!;
const c7 = k2.find((s) => s.tool === 7)!;
const c13 = k2.find((s) => s.tool === 13)!;
const c14 = k2.find((s) => s.tool === 14)!;
const fp4ok = c4.adverseRun === null || (c4.adverseRun !== null && (dep.find((s) => s.tool === 4)!.adverseRun !== null) && c4.adverseRun > (dep.find((s) => s.tool === 4)!.adverseRun as number));
const fp7ok = c7.adverseRun === null || (c7.adverseRun !== null && c7.adverseRun > (dep.find((s) => s.tool === 7)!.adverseRun as number));
const tp13ok = c13.adverseRun !== null && c13.adverseRun < c13.lastRun;
const tp14ok = c14.adverseRun !== null && c14.adverseRun < c14.lastRun;

console.log('');
console.log('## Pre-registered expectation check');
console.log(`FP4 lose-or-delay adverse: ${fp4ok ? 'PASS' : 'FAIL'} (adv@ ${fmt(c4.adverseRun)}; dep was ${fmt(dep.find((s) => s.tool === 4)!.adverseRun)})`);
console.log(`FP7 lose-or-delay adverse: ${fp7ok ? 'PASS' : 'FAIL'} (adv@ ${fmt(c7.adverseRun)}; dep was ${fmt(dep.find((s) => s.tool === 7)!.adverseRun)})`);
console.log(`TP13 adverse before EOL: ${tp13ok ? 'PASS' : 'FAIL'} (adv@ ${fmt(c13.adverseRun)} / last ${c13.lastRun})`);
console.log(`TP14 adverse before EOL: ${tp14ok ? 'PASS' : 'FAIL'} (adv@ ${fmt(c14.adverseRun)} / last ${c14.lastRun})`);