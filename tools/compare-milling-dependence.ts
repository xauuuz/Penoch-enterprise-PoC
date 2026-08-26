/**
 * Head-to-head: Milling v4 baseline vs wear-strongest-per-run-v1 dependence variant.
 * Adapter-only. VB used POST-HOC only. No threshold tuning.
 *
 * CRITICAL count = real engine materialChanges with severity===CRITICAL
 * (does NOT double-count via the legacy maxWear>=65 flag used in compare-milling.ts).
 */
import { join } from 'node:path';
import { loadMatFile } from '../src/adapters/milling/matfile.js';
import type { MatStruct } from '../src/adapters/milling/matfile.js';
import { runMillingLongitudinalV4 } from '../src/adapters/milling/pipelineV4.js';
import { runMillingLongitudinalV4Dependence } from '../src/adapters/milling/pipelineV4Dependence.js';
import { DEFAULT_MILLING_CONFIG_V4 } from '../src/adapters/milling/featuresV4.js';

const WEAR_SIGNAL = 'signal_tool_wear_evidence';
const TRUE_WEAR_VB = 0.5;
const ADVISORY_THRESHOLD = 25;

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
  suppressedTotal: number;
}

function maxVB(c: number): number {
  let m = 0;
  for (const r of byCase.get(c)!) {
    const v = Number(r['VB']);
    if (Number.isFinite(v) && v > m) m = v;
  }
  return m;
}

function emptyScore(c: number): ToolScore {
  return {
    tool: c,
    maxVB: maxVB(c),
    trueWear: maxVB(c) >= TRUE_WEAR_VB,
    lastRun: byCase.get(c)!.length,
    adverseRun: null,
    advisoryRun: null,
    decisionRun: null,
    maxWear: 0,
    materialChanges: 0,
    decisions: 0,
    engineCritical: 0,
    candidates: 0,
    suppressedTotal: 0
  };
}

function fill(cps: readonly any[], s: ToolScore): void {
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
      // Advisory = WARNING SIGNAL_THRESHOLD_BREACH on wear (label contains advisory or type breach)
      if (
        s.advisoryRun === null &&
        mc.severity === 'WARNING' &&
        mc.type === 'SIGNAL_THRESHOLD_BREACH'
      ) {
        s.advisoryRun = cp.run;
      }
    }
    if (cp.result.decisionCandidates.length > 0 && s.decisionRun === null) {
      s.decisionRun = cp.run;
    }
    s.decisions += cp.result.decisionCandidates.length;
    s.candidates += cp.newCandidates.length;
    if (cp.suppressedThisCutoff) s.suppressedTotal = cp.suppressedThisCutoff.length;
  }
}

function scoreV4(c: number): ToolScore {
  const r = runMillingLongitudinalV4(byCase.get(c)!, c, DEFAULT_MILLING_CONFIG_V4);
  const s = emptyScore(c);
  fill(r.checkpoints, s);
  return s;
}

function scoreDep(c: number): ToolScore {
  const r = runMillingLongitudinalV4Dependence(byCase.get(c)!, c, DEFAULT_MILLING_CONFIG_V4);
  const s = emptyScore(c);
  fill(r.checkpoints, s);
  return s;
}

function aggregate(scores: ToolScore[]) {
  let TP = 0, FP = 0, FN = 0, TN = 0;
  const leads: number[] = [];
  for (const s of scores) {
    const det = s.adverseRun !== null;
    if (s.trueWear && det) {
      TP++;
      leads.push(s.lastRun - (s.adverseRun as number));
    } else if (!s.trueWear && det) FP++;
    else if (s.trueWear && !det) FN++;
    else TN++;
  }
  const medLead = leads.length
    ? [...leads].sort((a, b) => a - b)[Math.floor(leads.length / 2)]
    : null;
  const positiveRate = (TP + FP) / scores.length;
  return {
    TP, FP, FN, TN,
    positiveRate,
    matTools: scores.filter((s) => s.materialChanges > 0).length,
    decTools: scores.filter((s) => s.decisions > 0).length,
    engineCritical: scores.reduce((a, s) => a + s.engineCritical, 0),
    candidates: scores.reduce((a, s) => a + s.candidates, 0),
    medLead
  };
}

const v4 = cases.map(scoreV4);
const dep = cases.map(scoreDep);
const a4 = aggregate(v4);
const ad = aggregate(dep);

function fmt(n: number | null): string {
  return n === null ? '-' : String(n);
}

console.log('# Milling v4 baseline vs dependence-controlled variant');
console.log('Policy: wear-strongest-per-run-v1 (adapter-only)');
console.log('Post-hoc VB threshold: ≥0.50 mm = true wear');
console.log('CRITICAL = real engine materialChanges severity===CRITICAL (no maxWear double-count)');
console.log('');
console.log('| tool | maxVB | true | v4 adv@ | dep adv@ | v4 wear | dep wear | v4 mats/dec/critE | dep mats/dec/critE | v4 advry/dec | dep advry/dec |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (let i = 0; i < cases.length; i++) {
  const a = v4[i], b = dep[i];
  console.log(
    `| ${a.tool} | ${a.maxVB.toFixed(2)} | ${a.trueWear ? 'Y' : 'n'} | ${fmt(a.adverseRun)} | ${fmt(b.adverseRun)} | ${a.maxWear.toFixed(0)} | ${b.maxWear.toFixed(0)} | ${a.materialChanges}/${a.decisions}/${a.engineCritical} | ${b.materialChanges}/${b.decisions}/${b.engineCritical} | ${fmt(a.advisoryRun)}/${fmt(a.decisionRun)} | ${fmt(b.advisoryRun)}/${fmt(b.decisionRun)} |`
  );
}

console.log('');
console.log('## Summary');
console.log('| metric | v4 baseline | dependence v1 |');
console.log('|---|---|---|');
console.log(`| TP | ${a4.TP} | ${ad.TP} |`);
console.log(`| FP | ${a4.FP} | ${ad.FP} |`);
console.log(`| FN | ${a4.FN} | ${ad.FN} |`);
console.log(`| TN | ${a4.TN} | ${ad.TN} |`);
console.log(`| positive rate | ${(a4.positiveRate * 100).toFixed(1)}% | ${(ad.positiveRate * 100).toFixed(1)}% |`);
console.log(`| material-change coverage (tools) | ${a4.matTools} | ${ad.matTools} |`);
console.log(`| decision coverage (tools) | ${a4.decTools} | ${ad.decTools} |`);
console.log(`| engine CRITICAL events (total) | ${a4.engineCritical} | ${ad.engineCritical} |`);
console.log(`| candidate count (total) | ${a4.candidates} | ${ad.candidates} |`);
console.log(`| median lead (TP, runs) | ${a4.medLead ?? '-'} | ${ad.medLead ?? '-'} |`);

// Case 14 detail
const c14v4 = v4.find((s) => s.tool === 14)!;
const c14dep = dep.find((s) => s.tool === 14)!;
console.log('');
console.log('## Case 14 timing');
console.log('| event | v4 baseline | dependence v1 |');
console.log('|---|---|---|');
console.log(`| first adverse DoT | ${fmt(c14v4.adverseRun)} | ${fmt(c14dep.adverseRun)} |`);
console.log(`| first advisory material change | ${fmt(c14v4.advisoryRun)} | ${fmt(c14dep.advisoryRun)} |`);
console.log(`| first decision candidate | ${fmt(c14v4.decisionRun)} | ${fmt(c14dep.decisionRun)} |`);
console.log(`| max wear index | ${c14v4.maxWear.toFixed(2)} | ${c14dep.maxWear.toFixed(2)} |`);
console.log(`| advisory threshold | ${ADVISORY_THRESHOLD} | ${ADVISORY_THRESHOLD} |`);

// Per-tool FP/FN lists
console.log('');
console.log('## Classification lists');
console.log(`v4 FP tools: ${v4.filter((s) => !s.trueWear && s.adverseRun !== null).map((s) => s.tool).join(',') || '-'}`);
console.log(`dep FP tools: ${dep.filter((s) => !s.trueWear && s.adverseRun !== null).map((s) => s.tool).join(',') || '-'}`);
console.log(`v4 FN tools: ${v4.filter((s) => s.trueWear && s.adverseRun === null).map((s) => s.tool).join(',') || '-'}`);
console.log(`dep FN tools: ${dep.filter((s) => s.trueWear && s.adverseRun === null).map((s) => s.tool).join(',') || '-'}`);
console.log(`v4 TN tools: ${v4.filter((s) => !s.trueWear && s.adverseRun === null).map((s) => s.tool).join(',') || '-'}`);
console.log(`dep TN tools: ${dep.filter((s) => !s.trueWear && s.adverseRun === null).map((s) => s.tool).join(',') || '-'}`);