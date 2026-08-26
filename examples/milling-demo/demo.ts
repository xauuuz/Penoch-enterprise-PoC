/**
 * PENOCH MILLING DEMO — real NASA Milling data (Milestone 3).
 * Case selection method (no outcome peeking): condition-corner
 * representatives across feed/DOC/material plus the longest-life case.
 * VB wear labels are read ONLY in the closing post-hoc summary.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadMatFile } from '../../src/adapters/milling/matfile.js';
import type { MatStruct } from '../../src/adapters/milling/matfile.js';
import { runMillingLongitudinal, SIMULATED_REVIEWER } from '../../src/adapters/milling/pipeline.js';

const line = '='.repeat(78);
const thin = '-'.repeat(78);
const section = (t: string): void => console.log(`\n${line}\n${t}\n${line}`);

const root = loadMatFile(join(process.cwd(), 'DATA_TEST2/mill.mat'));
const allRuns = (root as Record<string, unknown>)['mill'] as MatStruct[];
const byCase = new Map<number, MatStruct[]>();
for (const r of allRuns) {
  const c = Number(r['case']);
  const l = byCase.get(c) ?? [];
  l.push(r);
  byCase.set(c, l);
}
for (const l of byCase.values()) l.sort((a, b) => Number(a['run']) - Number(b['run']));

section('PENOCH MILLING DEMO — NASA Milling / Tool Wear');
console.log(`data        : DATA_TEST2/mill.mat (${allRuns.length} runs, ${byCase.size} tools/cases)`);
console.log('channels    : smcAC, smcDC, vib_table, vib_spindle, AE_table, AE_spindle');
console.log('selection   : condition corners {case 2, 16} + steep-wear corner {case 13} + longest life {case 11}');
console.log(`confirmation: ${SIMULATED_REVIEWER}`);
console.log('leakage     : state after run N uses runs <= N only; VB labels post-hoc only');

function vbAt(caseId: number, run: number): string {
  const recs = byCase.get(caseId)!;
  let best: MatStruct | null = null;
  for (const r of recs) {
    const rn = Number(r['run']);
    const vb = Number(r['VB']);
    if (rn <= run && Number.isFinite(vb) && vb > 0) best = r;
  }
  if (!best) return 'n/a (not yet measured)';
  return `VB=${Number(best['VB']).toFixed(2)}mm @run ${best['run']}`;
}

function summarize(caseId: number, verbose: boolean): void {
  const run = runMillingLongitudinal(byCase.get(caseId)!, caseId);
  section(`CASE ${caseId} — ${run.lastRun} runs (system ${run.systemId})`);
  for (const cp of run.checkpoints) {
    const snap = cp.result.snapshot;
    if (!verbose && cp.newCandidates.length === 0 && cp.result.materialChanges.length === 0) continue;
    console.log(thin);
    console.log(`RUN ${cp.run}`);
    if (verbose) {
      const lastFired = [...cp.trace].reverse().find((t) => t.fired);
      console.log(lastFired ? `evidence : last fired window k=${lastFired.kChannels}/4 medianRatio=${lastFired.medianRatio}` : 'evidence : no fired windows yet');
      for (const c of cp.newCandidates) {
        console.log(`candidate: [${c.status}] (${c.confidence}) ${c.type}`);
        console.log(`           "${c.statement}"`);
      }
      console.log(`confirmed: ${cp.confirmedTotal} total`);
      for (const s of snap.signals) console.log(`signal   : ${s.signalId} = ${s.value} (Δprev=${s.deltaFromPrevious})`);
    }
    const met = snap.metrics[0];
    console.log(`integrity: ${met.value.toFixed(1)} | phase=${snap.phase.phaseId} | direction=${snap.direction.value}`);
    for (const ch of cp.result.materialChanges)
      console.log(`CHANGE   : [${ch.severity}] ${ch.type} — ${ch.explanation.slice(0, 110)}...`);
    for (const dc of cp.result.decisionCandidates) {
      console.log(`DECISION : [${dc.status}] rule=${dc.triggerRuleId} obs=${dc.supportingEvidence.observationIds.length} refs=${dc.supportingEvidence.evidenceRefs.length}`);
      console.log(`           Q: ${dc.proposedQuestion}`);
    }
  }
}

summarize(13, true);
summarize(2, false);
summarize(16, false);
summarize(11, false);

section('POST-HOC SUMMARY (ground truth used HERE only)');
const adverse = new Set(['SLIGHTLY_DETERIORATING', 'DETERIORATING']);
for (const caseId of [13, 2, 16, 11]) {
  const run = runMillingLongitudinal(byCase.get(caseId)!, caseId);
  const firstCand = run.checkpoints.find((c) => c.confirmedTotal > 0)?.run ?? null;
  const firstDir = run.checkpoints.find((c) => adverse.has(c.result.snapshot.direction.value))?.run ?? null;
  const firstChange = run.checkpoints.find((c) => c.result.materialChanges.length > 0)?.run ?? null;
  const firstDecision = run.checkpoints.find((c) => c.result.decisionCandidates.length > 0)?.run ?? null;
  const f = (v: number | null): string => String(v ?? '-');
  console.log(
    `case ${String(caseId).padStart(2)} | 1st cand r${f(firstCand)} | 1st adverse r${f(firstDir)} | 1st change r${f(firstChange)} | 1st decision r${f(firstDecision)} | wear-at-1st-decision: ${firstDecision === null ? 'n/a' : vbAt(caseId, firstDecision)}`
  );
}
console.log('\nWear information used only post-hoc: YES');
