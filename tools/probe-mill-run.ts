/** Milestone 3 calibration probe: run pipeline on selected real cases. */
import { readFileSync } from 'node:fs';
import { loadMatFile } from '../src/adapters/milling/matfile.js';
import type { MatStruct } from '../src/adapters/milling/matfile.js';
import { runMillingLongitudinal } from '../src/adapters/milling/pipeline.js';

const root = loadMatFile('DATA_TEST2/mill.mat');
const runs = (root as Record<string, unknown>)['mill'] as MatStruct[];
const byCase = new Map<number, MatStruct[]>();
for (const r of runs) {
  const c = Number(r['case']);
  const l = byCase.get(c) ?? [];
  l.push(r);
  byCase.set(c, l);
}
for (const c of [...byCase.keys()].sort((a, b) => a - b)) {
  byCase.get(c)!.sort((a, b) => Number(a['run']) - Number(b['run']));
}

for (const caseId of [11, 2, 13]) {
  const run = runMillingLongitudinal(byCase.get(caseId)!, caseId);
  console.log(`\n=== case ${caseId} (runs ${run.lastRun}) ===`);
  for (const cp of run.checkpoints) {
    const wear = cp.result.snapshot.signals[0].value;
    const stab = cp.result.snapshot.signals[1].value;
    const integ = cp.result.snapshot.metrics[0].value;
    console.log(
      `r${String(cp.run).padStart(3)} wear=${String(wear).padStart(5)} stab=${String(stab).padStart(5)} integ=${integ.toFixed(1).padStart(5)} ` +
      `phase=${cp.result.snapshot.phase.phaseId.padEnd(17)} dir=${cp.result.snapshot.direction.value.padEnd(22)} obs=${cp.confirmedTotal}${cp.newCandidates.length ? ' +' + cp.newCandidates.map((x) => x.type).join(',') : ''}`
    );
  }
  const ch = run.checkpoints.flatMap((c) => c.result.materialChanges.map((m) => `r${c.run}:${m.type}/${m.severity}`));
  const dc = run.checkpoints.filter((c) => c.result.decisionCandidates.length > 0).map((c) => `r${c.run}`);
  console.log(`changes=[${ch.join(', ')}] decisions=[${dc.join(', ')}]`);
}
