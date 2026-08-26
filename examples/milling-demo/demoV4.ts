/**
 * PENOCH MILLING DEMO v4 — windowed evidence layer (Milestone 4).
 * Demonstrates the evidence chain: RAW channels -> v4 windowed features
 * -> candidate -> confirmation -> PENOCH state -> direction -> change ->
 * decision, on a v3 success (case 13), a v3 false-negative now recovered
 * (case 14), a healthy quiet case (case 2) and a non-wearing tool (case 6).
 * VB labels are read only in the closing post-hoc summary.
 */
import { join } from 'node:path';
import { loadMatFile } from '../../src/adapters/milling/matfile.js';
import type { MatStruct } from '../../src/adapters/milling/matfile.js';
import { runMillingLongitudinalV4, SIMULATED_REVIEWER } from '../../src/adapters/milling/pipelineV4.js';
import { extractEvidenceV4, extractRunFeaturesV4, DEFAULT_MILLING_CONFIG_V4 } from '../../src/adapters/milling/featuresV4.js';

const line = '='.repeat(78);
const thin = '-'.repeat(78);
const section = (t: string): void => console.log(`\n${line}\n${t}\n${line}`);

const root = loadMatFile(join(process.cwd(), 'DATA_TEST2/mill.mat'));
const allRuns = (root as Record<string, unknown>)['mill'] as MatStruct[];
const byCase = new Map<number, MatStruct[]>();
for (const r of allRuns) { const c = Number(r['case']); const l = byCase.get(c) ?? []; l.push(r); byCase.set(c, l); }
for (const l of byCase.values()) l.sort((a, b) => Number(a['run']) - Number(b['run']));

section('PENOCH MILLING DEMO v4 — NASA Milling / Tool Wear (windowed evidence)');
console.log(`data        : DATA_TEST2/mill.mat (${allRuns.length} runs, ${byCase.size} tools)`);
console.log('evidence    : v4 — 10-window RMS/HF/kurtosis + persistence + asymmetric burst');
console.log(`confirmation: ${SIMULATED_REVIEWER}`);
console.log('leakage     : state after run N uses runs <= N only; VB labels post-hoc only');

function vbAt(caseId: number, run: number): string {
  let best: MatStruct | null = null;
  for (const r of byCase.get(caseId)!) {
    const rn = Number(r['run']); const vb = Number(r['VB']);
    if (rn <= run && Number.isFinite(vb) && vb > 0) best = r;
  }
  if (!best) return 'n/a (not yet measured)';
  return `VB=${Number(best['VB']).toFixed(2)}mm @run ${best['run']}`;
}

function summarize(caseId: number, verbose: boolean): void {
  const run = runMillingLongitudinalV4(byCase.get(caseId)!, caseId);
  section(`CASE ${caseId} — ${run.lastRun} runs (system ${run.systemId})`);
  for (const cp of run.checkpoints) {
    const snap = cp.result.snapshot;
    if (!verbose && cp.newCandidates.length === 0 && cp.result.materialChanges.length === 0) continue;
    console.log(thin);
    console.log(`RUN ${cp.run}`);
    if (verbose) {
      const lastFired = [...cp.trace].reverse().find((t) => t.fired);
      console.log(lastFired ? `evidence : last fired window reason=${lastFired.reason} k=${lastFired.kChannels}/4` : 'evidence : no fired windows');
      for (const c of cp.newCandidates) {
        console.log(`candidate: [${c.status}] (${c.confidence}) ${c.type}`);
        console.log(`           "${c.statement}"`);
      }
      console.log(`confirmed: ${cp.confirmedTotal} total`);
            for (const s of snap.signals) console.log(`signal   : ${s.signalId} = ${s.value.toFixed(1)} (Δprev=${(s.deltaFromPrevious ?? 0).toFixed(1)})`);
    }
    console.log(`integrity: ${snap.metrics[0].value.toFixed(1)} | phase=${snap.phase.phaseId} | direction=${snap.direction.value}`);
    for (const ch of cp.result.materialChanges)
      console.log(`CHANGE   : [${ch.severity}] ${ch.type} — ${ch.explanation.slice(0, 110)}...`);
    for (const dc of cp.result.decisionCandidates) {
      console.log(`DECISION : [${dc.status}] rule=${dc.triggerRuleId} obs=${dc.supportingEvidence.observationIds.length}`);
      console.log(`           Q: ${dc.proposedQuestion}`);
    }
  }
}

summarize(13, true);
summarize(14, false);
summarize(2, false);
summarize(6, false);

section('POST-HOC SUMMARY (ground truth used HERE only)');
const adverse = new Set(['SLIGHTLY_DETERIORATING', 'DETERIORATING']);
for (const caseId of [13, 14, 2, 6]) {
  const run = runMillingLongitudinalV4(byCase.get(caseId)!, caseId);
  const firstDir = run.checkpoints.find((c) => adverse.has(c.result.snapshot.direction.value))?.run ?? null;
  const firstChange = run.checkpoints.find((c) => c.result.materialChanges.length > 0)?.run ?? null;
  const firstDecision = run.checkpoints.find((c) => c.result.decisionCandidates.length > 0)?.run ?? null;
  const f = (v: number | null): string => String(v ?? '-');
  console.log(`case ${String(caseId).padStart(2)} | 1st adverse r${f(firstDir)} | 1st CHANGE r${f(firstChange)} | 1st DECISION r${f(firstDecision)} | wear-at-decision: ${firstDecision === null ? 'n/a' : vbAt(caseId, firstDecision)}`);
}
console.log('\nWear information used only post-hoc: YES');
