/**
 * PENOCH MANUFACTURING DEMO — real NASA C-MAPSS FD001 data (Milestone 2).
 *
 * Engine selection method (no cherry-picking): lifetime-quartile
 * representatives computed from the parsed train file itself
 * (ties -> lowest unit id). Primary narrative engine = MEDIAN lifetime unit.
 * Uses only train trajectories; RUL/test files are never read. The known
 * failure cycle of a TRAIN engine is its last recorded cycle and is used
 * ONLY in the closing post-hoc summary.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCmapssText } from '../../src/adapters/manufacturing/parse.js';
import {
  runLongitudinal,
  selectEngines,
  SIMULATED_REVIEWER
} from '../../src/adapters/manufacturing/pipeline.js';

const line = '='.repeat(78);
const thin = '-'.repeat(78);
const section = (t: string): void => { console.log(`\n${line}\n${t}\n${line}`); };

const text = readFileSync(join(process.cwd(), 'DATA_TEST/train_FD001.txt'), 'utf8');
const rows = parseCmapssText(text, 'train_FD001.txt');
const sel = selectEngines(rows);

section('PENOCH MANUFACTURING DEMO — NASA C-MAPSS');
console.log('subset      : FD001 (ONE operating condition, ONE fault mode — verified)');
console.log(`data        : DATA_TEST/train_FD001.txt (${rows.length} rows parsed)`);
console.log('engines     : 100 run-to-failure train trajectories');
console.log(`selection   : lifetime quartiles -> shortest=u${sel.shortestUnit} p25=u${sel.p25Unit} MEDIAN=u${sel.medianUnit} p75=u${sel.p75Unit} longest=u${sel.longestUnit}`);
console.log(`confirmation: ${SIMULATED_REVIEWER}`);
console.log('leakage     : each checkpoint N uses only cycles <= N; test/RUL unread');

function summarize(unit: number, verbose: boolean): void {
  const run = runLongitudinal(rows, unit);
  section(`ENGINE u${unit} — lifecycle ${run.lastCycle} cycles (system ${run.systemId})`);
  for (const cp of run.checkpoints) {
    const snap = cp.result.snapshot;
    const sig = snap.signals[0];
    const met = snap.metrics[0];
    if (!verbose) {
      console.log(
        `cycle ${String(cp.cycle).padStart(3)} | deg=${String(sig.value).padStart(5)} health=${met.value.toFixed(0).padStart(3)} | phase=${snap.phase.phaseId.padEnd(17)} | dir=${snap.direction.value.padEnd(22)} | obs=${cp.confirmedTotal}`
      );
      continue;
    }
    console.log(thin);
    const lastTrace = cp.trace.at(-1);
    console.log(`CYCLE ${cp.cycle}  (evidence windows evaluated: ${cp.trace.length})`);
    if (lastTrace) {
      console.log(`evidence : latest window k=${lastTrace.kSensors}/12 medZ=${lastTrace.medZ} -> ${lastTrace.fired ? 'FIRED (' + lastTrace.reason + ')' : 'no event (' + lastTrace.reason + ')'}`);
    }
    if (cp.newCandidates.length > 0) {
      for (const c of cp.newCandidates) {
        console.log(`candidate: [${c.status}] ${c.id} (${c.confidence})`);
        console.log(`           "${c.statement}"`);
        const md = c.evidenceRefs[0].metadata as Record<string, unknown>;
        console.log(`           provenance: rule=${md['ruleVersion']} worst=${md['worstSensor']} z=${md['worstZ']} k=${md['kSensors']}/12`);
      }
    } else {
      console.log('candidate: (none new this checkpoint)');
    }
    console.log(`confirmed: ${cp.confirmedTotal} total (simulated human review)`);

    for (const s of snap.signals) {
      console.log(`signal   : ${s.signalId} = ${s.value} (baseline ${s.baseline}, Δprev=${s.deltaFromPrevious})`);
    }
    console.log(`metric   : ${met.metricId} = ${met.value.toFixed(2)} (inverse-weighted health)`);
    console.log(`phase    : ${snap.phase.phaseId} — ${snap.phase.resolutionTrace}`);
    console.log(`direction: ${snap.direction.value} (policy ${snap.direction.policy}, prev=${snap.direction.previousSnapshotId ?? 'none'})`);
    for (const t of snap.direction.perTarget.filter((x) => x.classification !== 'STABLE')) {
      console.log(`           ${t.targetKind}:${t.targetId} ${t.previousValue}->${t.currentValue} => ${t.classification}`);
    }
    for (const ch of cp.result.materialChanges) {
      console.log(`CHANGE   : [${ch.severity}] ${ch.type} — ${ch.explanation}`);
    }
    for (const dc of cp.result.decisionCandidates) {
      console.log(`DECISION : ${dc.id} [${dc.status}] rule=${dc.triggerRuleId}`);
      console.log(`           Q: ${dc.proposedQuestion}`);
      console.log(`           evidence: changes=${dc.supportingEvidence.materialChangeIds.join(',')} obs=${dc.supportingEvidence.observationIds.length} refs=${dc.supportingEvidence.evidenceRefs.length} snapshot=${dc.snapshotId}`);
    }
  }
}

summarize(sel.medianUnit, true);
summarize(sel.shortestUnit, false);
summarize(sel.longestUnit, false);
summarize(sel.p25Unit, false);
summarize(sel.p75Unit, false);

section('FLEET SUMMARY — quartile representatives (post-hoc failure info marked)');
console.log('engine | life | 1st candidate | 1st adverse dir | 1st classified phase | 1st material change | 1st decision | lead to failure');
for (const unit of [sel.shortestUnit, sel.p25Unit, sel.medianUnit, sel.p75Unit, sel.longestUnit]) {
  const run = runLongitudinal(rows, unit);
  const firstCand = run.checkpoints.find((c) => c.confirmedTotal > 0)?.cycle ?? null;
  const adverse = new Set(['SLIGHTLY_DETERIORATING', 'DETERIORATING']);
  const firstDir = run.checkpoints.find((c) => adverse.has(c.result.snapshot.direction.value))?.cycle ?? null;
  const firstPhase = run.checkpoints.find((c) => c.result.snapshot.phase.phaseId !== 'insufficient_data')?.cycle ?? null;
  const firstChange = run.checkpoints.find((c) => c.result.materialChanges.length > 0)?.cycle ?? null;
  const firstDecision = run.checkpoints.find((c) => c.result.decisionCandidates.length > 0)?.cycle ?? null;
  const lead = firstDir === null ? 'n/a' : String(run.lastCycle - firstDir);
  const f = (v: number | null): string => String(v ?? '-');
  console.log(
    `u${String(unit).padEnd(5)}| ${String(run.lastCycle).padEnd(4)} | ${f(firstCand).padEnd(13)} | ${f(firstDir).padEnd(15)} | ${f(firstPhase).padEnd(20)} | ${f(firstChange).padEnd(19)} | ${f(firstDecision).padEnd(12)} | ${lead}`
  );
}
console.log('\nKNOWN FAILURE / RUL INFORMATION: used only post-hoc: YES');
console.log('(failure cycle of a train engine = its final recorded cycle; RUL/test files never opened)');

