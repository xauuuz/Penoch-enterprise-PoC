import {
  TEST_DOMAIN_VALIDATED,
  mkCandidate,
  mkConfirmed,
  runCompute,
  SYSTEM_ID,
  NOW
} from '../../tests/penoch/fixtures.js';
import { confirmCandidate } from '../../src/penoch/observations/confirmation.js';
import { ENGINE_VERSION } from '../../src/penoch/core/constants.js';

/**
 * PENOCH LONGITUDINAL DEMO — synthetic domain, three snapshots.
 * NOMINAL -> TRANSITIONAL (DETERIORATING) -> STRESSED (+ threshold breach,
 * material changes, decision candidates). Pure computation; no I/O beyond log.
 */

const line = '='.repeat(78);
const thin = '-'.repeat(78);
function section(t: string): void {
  console.log(`\n${line}\n${t}\n${line}`);
}

function main(): void {
  section(`PENOCH v${ENGINE_VERSION} — structural-state intelligence (deterministic core)`);
  console.log(`domain      : ${TEST_DOMAIN_VALIDATED.model.id} @ ${TEST_DOMAIN_VALIDATED.model.version}`);
  console.log(`content hash: ${TEST_DOMAIN_VALIDATED.hash} (FNV-1a64 over canonical JSON)`);
  console.log(`system      : ${SYSTEM_ID}   clock: ${NOW} (injected)`);

  // ---- Layer B/C audit chain sample ---------------------------------------
  section('LAYER B/C — adapter proposes, human disposes (audit chain intact)');
  const raw = mkCandidate('negative_event', 'HIGH', 901);
  console.log(`candidate      : ${raw.id} "${raw.statement}" [${raw.confidence}] status=${raw.status}`);
  console.log(`evidence       : ${raw.evidenceRefs[0].sourceType}://${raw.evidenceRefs[0].sourceId}#${raw.evidenceRefs[0].location}`);
  const { confirmed } = confirmCandidate(raw, { confirmedBy: 'demo-reviewer', confirmedAt: NOW });
  console.log(`confirmed as   : ${confirmed.id} (originalCandidateId=${confirmed.originalCandidateId})`);

  // ---- Observation sets for three snapshots -------------------------------
  const pos = (type: string, conf: 'HIGH' | 'MEDIUM' | 'LOW', start: number, n: number) =>
    Array.from({ length: n }, (_, i) => mkConfirmed(type, conf, start + i));

  const s1obs = [mkConfirmed('positive_event', 'HIGH', 1), ...pos('positive_event', 'MEDIUM', 2, 4)];
  const s2extra = [...pos('negative_event', 'MEDIUM', 10, 2), ...pos('pressure_event', 'LOW', 20, 1)];
  const s3extra = [...pos('negative_event', 'HIGH', 30, 3)];

  const s1 = runCompute(s1obs);
  const s2 = runCompute([...s1obs, ...s2extra], { previousSnapshot: s1.snapshot, startSnapshotIndex: 2 });
  const s3 = runCompute([...s1obs, ...s2extra, ...s3extra], { previousSnapshot: s2.snapshot, startSnapshotIndex: 3 });

  for (const [name, r] of [['SNAPSHOT 1', s1], ['SNAPSHOT 2', s2], ['SNAPSHOT 3', s3]] as const) {
    const snap = r.snapshot;
    section(`${name} — ${snap.id} (previous=${snap.previousSnapshotId ?? 'none'})`);
    console.log(`inputs: ${snap.confirmedObservationCount} confirmed | obsSetHash=${snap.observationSetHash}`);

    for (const s of snap.signals) {
      const e = s.explanation;
      console.log(
        `signal ${s.signalId.padEnd(16)} value=${String(s.value).padEnd(7)} ` +
        `(baseline ${e.baseline}, Σeff ${e.totalEffectiveImpact}${e.clampedApplied ? ', CLAMPED' : ''})` +
        `${s.deltaFromPrevious === null ? '' : ` Δprev=${s.deltaFromPrevious}`}`
      );
      for (const step of e.impacts.slice(0, 3)) {
        console.log(
          `   · ${step.observationId} ${step.observationType} x${step.multiplier}: ` +
          `${step.configuredDelta} -> ${step.effectiveImpact}`
        );
      }
      if (e.impacts.length > 3) console.log(`   · … ${e.impacts.length - 3} more impact steps`);
    }

    for (const m of snap.metrics) {
      const parts = m.explanation.inputs.map(
        (i) => `${i.signalId}${i.orientation === 'INVERSE' ? '⁻¹' : ''}(${i.rawSignalValue}->${i.transformedValue})x${i.weight}`
      );
      console.log(`metric ${m.metricId.padEnd(16)} value=${m.value}  = ${parts.join(' + ')} (denominator ${m.explanation.normalizationDenominator})`);
    }

    const ph = snap.phase;
    console.log(`phase : ${ph.phaseId.toUpperCase()} [${ph.label}] confidence=${ph.confidence} (${ph.confidenceMethod})`);
    if (ph.gate) console.log(`gate  : INSUFFICIENT EVIDENCE ${ph.gate.actual}/${ph.gate.required}`);
    console.log(`trace : ${ph.resolutionTrace}`);

    const d = snap.direction;
    console.log(`travel: ${d.value} (policy ${d.policy}, prev=${d.previousSnapshotId ?? 'none'})`);
    for (const t of d.perTarget) {
      console.log(`   · ${t.targetKind}:${t.targetId} ${t.previousValue}->${t.currentValue} adjΔ=${t.adjustedDelta} => ${t.classification}`);
    }
    if (d.incompatibilityReasons.length > 0 && d.value === 'UNKNOWN') {
      console.log(`   reasons: ${d.incompatibilityReasons.join('; ')}`);
    }

    for (const c of r.materialChanges) {
      console.log(`CHANGE [${c.severity}] ${c.type}: ${c.explanation}`);
    }
    for (const cand of r.decisionCandidates) {
      console.log(`DECISION CANDIDATE ${cand.id} (${cand.triggerRuleId}, status=${cand.status})`);
      console.log(`  Q: ${cand.proposedQuestion}`);
      console.log(
        `  evidence: ${cand.supportingEvidence.observationIds.length} observations, ` +
        `${cand.supportingEvidence.evidenceRefs.length} evidence refs -> snapshot ${cand.snapshotId}`
      );
    }
  }

  // ---- Determinism echo ----------------------------------------------------
  section('DETERMINISM ECHO — same inputs, fresh injected ids/clock');
  const s3again = runCompute([...s1obs, ...s2extra, ...s3extra], { previousSnapshot: s2.snapshot, startSnapshotIndex: 3 });
  const identical = JSON.stringify(s3) === JSON.stringify(s3again);
  console.log(`byte-identical recomputation of SNAPSHOT 3: ${identical ? 'YES' : 'NO'}`);
  console.log(`observationSetHash stable: ${s3.snapshot.observationSetHash === s3again.snapshot.observationSetHash}`);
  console.log(
    '\nBoundary: PENOCH proposes questions over material changes; decisions and execution stay human.'
  );
}

main();
