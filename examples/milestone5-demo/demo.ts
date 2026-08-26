/**
 * MILESTONE 5 — DECISION CONTEXT + HUMAN GATE + SEUS REFUSAL.
 *
 * Console-only. No UI, no API, no database. Runs the REAL, unmodified v4
 * milling pipeline (Milestone 4) over the real Case 14 dataset, cut off at
 * run 8, builds a DecisionContextSnapshot, walks it through a SIMULATED
 * human gate, and asks the SEUS manufacturing eligibility boundary whether
 * it may be evaluated. It refuses — by design, for named reasons — and no
 * score, verdict, or dimension of any kind is produced anywhere below.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadMatFile } from '../../src/adapters/milling/matfile.js';
import type { MatStruct } from '../../src/adapters/milling/matfile.js';
import {
  runMillingLongitudinalV4,
  DEMO_NOW,
  buildMillingCandidatesV4,
  simulateHumanConfirmationV4
} from '../../src/adapters/milling/pipelineV4.js';
import { extractRunFeaturesV4, extractEvidenceV4, DEFAULT_MILLING_CONFIG_V4 } from '../../src/adapters/milling/featuresV4.js';
import { prepareMillingDomain } from '../../domains/manufacturing/milling-domain.js';
import { createSequentialIdGenerator } from '../../src/penoch/core/ids.js';

import { buildDecisionContext } from '../../src/handoff/buildContext.js';
import { reviewWording, addConstraint, approve, SIMULATED_APPROVAL_LABEL } from '../../src/handoff/humanGate.js';
import { evaluateManufacturingEligibility } from '../../src/adapters/seus-manufacturing/eligibility.js';

const CASE_ID = 14;
const CUTOFF_RUN = 8;

const bar = '='.repeat(64);
const thin = '-'.repeat(64);
function header(title: string): void {
  console.log(`\n${bar}\n${title}\n${bar}`);
}
function section(title: string): void {
  console.log(`\n${thin}\n${title}\n${thin}`);
}

function main(): void {
  header('ORSYN ENTERPRISE POC\nMILESTONE 5 — DECISION CONTEXT + REFUSAL');

  // ── real pipeline, unmodified ──────────────────────────────────────────
  const root = loadMatFile(join(process.cwd(), 'DATA_TEST2/mill.mat')) as Record<string, unknown>;
  const allRuns = root['mill'] as MatStruct[];
  const caseRuns = allRuns.filter((r) => Number(r['case']) === CASE_ID).sort((a, b) => Number(a['run']) - Number(b['run']));

  const run = runMillingLongitudinalV4(caseRuns, CASE_ID);
  const checkpoint = run.checkpoints.find((c) => c.run === CUTOFF_RUN)!;

  const features = extractRunFeaturesV4(caseRuns, DEFAULT_MILLING_CONFIG_V4);
  const evidence = extractEvidenceV4(features, DEFAULT_MILLING_CONFIG_V4, CUTOFF_RUN);
  const candidates = buildMillingCandidatesV4(CASE_ID, evidence.events, DEMO_NOW);
  const confirmed = simulateHumanConfirmationV4(candidates, DEMO_NOW);

  const decisionCandidate = checkpoint.result.decisionCandidates[0];
  const change = checkpoint.result.materialChanges[0];

  section('PENOCH');
  console.log(`System:\nMilling Case ${CASE_ID}`);
  console.log(`\nEvidence cutoff:\nRun ${CUTOFF_RUN}`);
  console.log(`\nPhase:\n${checkpoint.result.snapshot.phase.phaseId} (confidence: ${checkpoint.result.snapshot.phase.confidence})`);
  console.log(`\nDirection:\n${checkpoint.result.snapshot.direction.value}`);
  console.log(`\nMaterial change:\n[${change.severity}] ${change.type} — ${change.label}`);
  console.log(`\nEvidence:\n${confirmed.length} confirmed observations`);

  // ── build context ───────────────────────────────────────────────────────
  const domain = prepareMillingDomain();
  const context = buildDecisionContext({
    computeResult: checkpoint.result,
    decisionCandidate,
    domain,
    evidenceCutoff: { unit: 'run', value: CUTOFF_RUN },
    now: '2026-03-01T00:00:00.000Z',
    generateId: createSequentialIdGenerator('handoff', 1),
    confirmedObservations: confirmed
  });

  console.log(`${context.evidenceSummary.distinctSourceRuns} distinct source runs`);
  console.log(`${context.evidenceSummary.distinctKinds} evidence kinds`);
  console.log(`\nEvidence independence:\nNOT ESTABLISHED`);
  console.log(`\nLimitation:\n${context.evidenceSummary.dependenceWarning}`);

  section('DECISION CANDIDATE');
  console.log(`"${context.machineQuestion}"`);

  // ── human gate (SIMULATED) ─────────────────────────────────────────────
  section('HUMAN GATE');
  console.log(`Original wording:\n"${context.machineQuestion}"`);

  const reviewed = reviewWording(
    context,
    'Operator review: sensor evidence flags case 14 as deteriorating at run 8 — should the insert be inspected before the next scheduled changeover?'
  );
  console.log(`\nReviewed wording:\n"${reviewed.reviewedQuestion}"`);

  console.log(`\nConstraints:\n(none supplied — this dataset carries no cost, schedule, or spare-availability data)`);

  const approved = approve(reviewed, {
    actor: SIMULATED_APPROVAL_LABEL,
    at: '2026-03-01T00:15:00.000Z',
    rationale:
      'Demonstrating the PENOCH-to-SEUS handoff boundary for Milestone 5. This is NOT a manufacturing ' +
      'expert review — no real human has assessed this evidence.',
    observationIdsSeen: confirmed.map((o) => o.id)
  });
  console.log(`\nApproval:\n${approved.approval.actor}`);

  section('APPROVED DECISION CONTEXT');
  console.log(`Snapshot ID:\n${approved.context.snapshotId}`);
  console.log(`\nPayload hash:\n${approved.payloadHash}`);
  console.log(`\nEvidence cutoff:\nRun ${approved.context.evidenceCutoff.value}`);
  console.log(`\nUnknown variables:\n(none declared by the simulated reviewer — see eligibility refusal below for what SEUS itself requires)`);

  // ── eligibility (refusal, not scoring) ─────────────────────────────────
  const eligibility = evaluateManufacturingEligibility(approved);

  section('SEUS MANUFACTURING ELIGIBILITY');
  console.log(`Structural evidence available:\n${eligibility.structuralEvidenceAvailable ? 'YES' : 'NO'}`);
  console.log(`\nStructural evidence independently validated:\n${eligibility.structuralEvidenceIndependentlyValidated ? 'YES' : 'NO'}`);
  console.log(`\nDecision variables complete:\n${eligibility.decisionVariablesComplete ? 'YES' : 'NO'}`);
  console.log(`\nEVALUABLE:\n${eligibility.evaluable ? 'YES' : 'NO'}`);
  console.log(`\nMissing:\n${eligibility.missing.join(', ')}`);
  console.log(`\nLimitations:`);
  for (const l of eligibility.limitations) console.log(`  - ${l}`);

  section('SEUS REFUSAL');
  console.log('No score produced.\n');
  console.log(eligibility.refusalReason);

  header('HUMAN DECISION REQUIRED');
}

main();
