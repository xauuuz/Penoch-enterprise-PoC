/** Milestone 3 Phase 11/16 — all-case evaluation; VB used POST-HOC only. */
import { readFileSync } from 'node:fs';
import { loadMatFile } from '../src/adapters/milling/matfile.js';
import type { MatStruct } from '../src/adapters/milling/matfile.js';
import { runMillingLongitudinal } from '../src/adapters/milling/pipeline.js';

const root = loadMatFile('DATA_TEST2/mill.mat');
const allRuns = (root as Record<string, unknown>)['mill'] as MatStruct[];
const byCase = new Map<number, MatStruct[]>();
for (const r of allRuns) {
  const c = Number(r['case']);
  (byCase.get(c) ?? byCase.set(c, []).get(c)!).push(r);
}
for (const l of byCase.values()) l.sort((a, b) => Number(a['run']) - Number(b['run']));

const adverse = new Set(['SLIGHTLY_DETERIORATING', 'DETERIORATING']);
let flapsTotal = 0;
let detected = 0;

console.log('| case | runs | obs | 1st cand | 1st adverse dir | classified | 1st change | 1st decision | maxVB(post-hoc) | adverse@maxVB? | lead |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');

for (const caseId of [...byCase.keys()].sort((a, b) => a - b)) {
  const runs = byCase.get(caseId)!;
  const run = runMillingLongitudinal(runs, caseId);
  const cps = run.checkpoints;
  const firstCand = cps.find((c) => c.confirmedTotal > 0)?.run ?? null;
  const firstDir = cps.find((c) => adverse.has(c.result.snapshot.direction.value))?.run ?? null;
  const firstClass = cps.find((c) => c.result.snapshot.phase.phaseId !== 'insufficient_data')?.run ?? null;
  const firstChange = cps.find((c) => c.result.materialChanges.length > 0)?.run ?? null;
  const firstDecision = cps.find((c) => c.result.decisionCandidates.length > 0)?.run ?? null;

  // Post-hoc ground truth:
  let maxVB = 0; let maxVbRun = 0;
  for (const r of runs) {
    const vb = Number(r['VB']);
    if (Number.isFinite(vb) && vb > maxVB) { maxVB = vb; maxVbRun = Number(r['run']); }
  }
  const dirAtMax = (() => {
    const cp = cps.filter((c) => c.run <= maxVbRun).at(-1);
    return cp ? cp.result.snapshot.direction.value : 'UNKNOWN';
  })();
  const adverseAtMax = adverse.has(dirAtMax) ? 'yes' : 'no';
  if (firstDir !== null) detected++;
  const lead = firstDir === null ? '—' : `${maxVbRun - firstDir}`;

  let prevAdverse = false;
  for (const c of cps) {
    const isAdv = adverse.has(c.result.snapshot.direction.value);
    if (isAdv !== prevAdverse) flapsTotal++;
    prevAdverse = isAdv;
  }

  const f = (v: number | null): string => (v === null ? '—' : String(v));
  console.log(`| ${caseId} | ${runs.length} | ${cps.at(-1)?.confirmedTotal ?? 0} | ${f(firstCand)} | ${f(firstDir)} | ${f(firstClass)} | ${f(firstChange)} | ${f(firstDecision)} | ${maxVB.toFixed(2)} @r${maxVbRun} | ${adverseAtMax} | ${lead} |`);
}
console.log(`\ndetected adverse-before-end: ${detected}/${byCase.size} cases; direction flaps total: ${flapsTotal}`);
