import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { loadMatFile } from '../../src/adapters/milling/matfile.js';
import type { MatStruct } from '../../src/adapters/milling/matfile.js';
import { runMillingLongitudinalV4, DEMO_NOW } from '../../src/adapters/milling/pipelineV4.js';
import {
  extractRunFeaturesV4,
  extractEvidenceV4,
  DEFAULT_MILLING_CONFIG_V4
} from '../../src/adapters/milling/featuresV4.js';
import { buildMillingCandidatesV4, simulateHumanConfirmationV4 } from '../../src/adapters/milling/pipelineV4.js';
import { prepareMillingDomain } from '../../domains/manufacturing/milling-domain.js';
import { createSequentialIdGenerator } from '../../src/penoch/core/ids.js';
import type { ComputeStateResult } from '../../src/penoch/core/engine.js';

import { buildDecisionContext } from '../../src/handoff/buildContext.js';
import { reviewWording, addConstraint, declareUnknown, dismiss, approve, SIMULATED_APPROVAL_LABEL } from '../../src/handoff/humanGate.js';
import { assertApprovedContext } from '../../src/handoff/types.js';
import type { DecisionContextSnapshot, ApprovedDecisionContext } from '../../src/handoff/types.js';
import { evaluateManufacturingEligibility, REQUIRED_MANUFACTURING_DECISION_VARIABLES } from '../../src/adapters/seus-manufacturing/eligibility.js';

/**
 * MILESTONE 5 — real Case 14 / cutoff run 8, executed through the actual
 * unmodified v4 pipeline (Milestone 4). Nothing here is a hand-authored
 * fixture: `computeResult`/`decisionCandidate` come straight from
 * runMillingLongitudinalV4 over the real DATA_TEST2/mill.mat.
 */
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

const CASE_ID = 14;
const CUTOFF_RUN = 8;

/**
 * Reconstruct the exact confirmed-observation set the pipeline used at the
 * cutoff, using the SAME primitives runMillingLongitudinalV4 uses internally
 * (extractEvidenceV4 -> buildMillingCandidatesV4 -> simulateHumanConfirmationV4).
 * Never re-implements pipeline logic; only re-invokes the exported functions
 * with the same upToRun gate. Verified against `confirmedTotal` below.
 */
function reconstructConfirmedAtCutoff(caseRuns: readonly MatStruct[], caseId: number, cutoffRun: number) {
  const features = extractRunFeaturesV4(caseRuns, DEFAULT_MILLING_CONFIG_V4);
  const evidence = extractEvidenceV4(features, DEFAULT_MILLING_CONFIG_V4, cutoffRun);
  const candidates = buildMillingCandidatesV4(caseId, evidence.events, DEMO_NOW);
  return simulateHumanConfirmationV4(candidates, DEMO_NOW);
}

function runCase14ToCutoff(caseRuns: readonly MatStruct[]) {
  const run = runMillingLongitudinalV4(caseRuns, CASE_ID);
  const checkpoint = run.checkpoints.find((c) => c.run === CUTOFF_RUN);
  if (!checkpoint) throw new Error(`test setup failure: no checkpoint at run ${CUTOFF_RUN}`);
  return checkpoint;
}

function buildContextForCase14(caseRuns: readonly MatStruct[], idSeed = 1): {
  context: DecisionContextSnapshot;
  computeResult: ComputeStateResult;
  confirmedCount: number;
} {
  const checkpoint = runCase14ToCutoff(caseRuns);
  const confirmed = reconstructConfirmedAtCutoff(caseRuns, CASE_ID, CUTOFF_RUN);
  // Cross-check: independently reconstructed evidence must match the
  // pipeline's own internal state exactly (proves no divergence was
  // introduced by re-invoking the exported primitives ourselves).
  expect(confirmed.length).toBe(checkpoint.confirmedTotal);

  const domain = prepareMillingDomain();
  const decisionCandidate = checkpoint.result.decisionCandidates[0];
  if (!decisionCandidate) throw new Error('test setup failure: no decision candidate at cutoff');

  const context = buildDecisionContext({
    computeResult: checkpoint.result,
    decisionCandidate,
    domain,
    evidenceCutoff: { unit: 'run', value: CUTOFF_RUN },
    now: '2026-03-01T00:00:00.000Z',
    generateId: createSequentialIdGenerator('handoff', idSeed),
    confirmedObservations: confirmed
  });

  return { context, computeResult: checkpoint.result, confirmedCount: confirmed.length };
}

describe('Milestone 5 — buildDecisionContext (real Case 14 pipeline)', () => {
  it('reproduces the audited Case 14 @ run 8 state exactly', () => {
    const { context, computeResult } = buildContextForCase14(byCase.get(CASE_ID)!);

    expect(context.systemId).toBe('milling-case-14');
    expect(context.evidenceCutoff).toEqual({ unit: 'run', value: 8 });
    expect(context.structuralState.phaseId).toBe('insufficient_data');
    expect(context.structuralState.phaseConfidence).toBe('NONE');
    expect(context.structuralState.direction).toBe('DETERIORATING');
    expect(context.structuralState.indexSignalId).toBe('signal_tool_wear_evidence');
    expect(context.structuralState.indexValue).toBe(32.4);
    expect(context.materialChange.type).toBe('SIGNAL_THRESHOLD_BREACH');
    expect(context.materialChange.severity).toBe('WARNING');
    expect(context.machineQuestion).toBe(computeResult.decisionCandidates[0].proposedQuestion);
    expect(context.reviewedQuestion).toBeNull();
    expect(context.status).toBe('PENDING');
  });

  it('evidence summary matches the audited independent verification exactly: 4 obs / 2 source runs / 3 kinds', () => {
    const { context, confirmedCount } = buildContextForCase14(byCase.get(CASE_ID)!);
    expect(confirmedCount).toBe(4);
    expect(context.evidenceSummary.observationCount).toBe(4);
    expect(context.evidenceSummary.distinctSourceRuns).toBe(2);
    expect(context.evidenceSummary.distinctKinds).toBe(3);
    expect(context.evidenceSummary.kinds.map((k) => k.kind).sort()).toEqual(
      ['spectral_shift_evidence', 'transient_burst_evidence', 'wear_coherent_drift'].sort()
    );
    expect(context.evidenceSummary.structuralEvidenceAvailable).toBe(true);
    expect(context.evidenceSummary.structuralEvidenceIndependentlyValidated).toBe(false);
    expect(context.evidenceSummary.dependenceWarning).not.toBeNull();
    expect(context.evidenceSummary.dependenceWarning).toContain('4 observation(s)');
    expect(context.evidenceSummary.dependenceWarning).toContain('2 distinct source');
  });

  it('carries no evidence reference beyond the cutoff', () => {
    const { context } = buildContextForCase14(byCase.get(CASE_ID)!);
    for (const ref of context.evidenceRefs) {
      expect(ref.location).not.toMatch(/run=9\b/);
      expect(ref.location).not.toMatch(/run=10\b/);
    }
    expect(context.evidenceRefs.length).toBeGreaterThan(0);
  });

  it('deterministic construction: identical inputs produce byte-identical contexts', () => {
    const a = buildContextForCase14(byCase.get(CASE_ID)!, 1);
    const b = buildContextForCase14(byCase.get(CASE_ID)!, 1);
    expect(JSON.stringify(a.context)).toBe(JSON.stringify(b.context));
  });

  it('leakage protection: tampering with runs 9-10 does not change the context at cutoff run 8', () => {
    const clean = byCase.get(CASE_ID)!;
    const tampered = clean.map((r) => {
      const run = Number(r['run']);
      if (run === 9 || run === 10) {
        const poison = new Array(9000).fill(999999);
        return { ...r, vib_spindle: poison, vib_table: poison, AE_spindle: poison, AE_table: poison, smcDC: poison } as MatStruct;
      }
      return r;
    });

    const cleanCheckpoint = runCase14ToCutoff(clean);
    const tamperedCheckpoint = runCase14ToCutoff(tampered);
    expect(JSON.stringify(cleanCheckpoint.result)).toBe(JSON.stringify(tamperedCheckpoint.result));

    const cleanCtx = buildContextForCase14(clean).context;
    const tamperedCtx = buildContextForCase14(tampered).context;
    expect(JSON.stringify(cleanCtx)).toBe(JSON.stringify(tamperedCtx));
  });

  it('truncation protection: deleting runs 9-10 entirely does not change the context at cutoff run 8', () => {
    const clean = byCase.get(CASE_ID)!;
    const truncated = clean.filter((r) => Number(r['run']) <= 8);
    const cleanCheckpoint = runCase14ToCutoff(clean);
    // truncated data has no rows past run 8; the loop naturally stops there.
    const truncatedRun = runMillingLongitudinalV4(truncated, CASE_ID);
    const truncatedCheckpoint = truncatedRun.checkpoints.find((c) => c.run === CUTOFF_RUN)!;
    expect(JSON.stringify(cleanCheckpoint.result)).toBe(JSON.stringify(truncatedCheckpoint.result));
  });
});

describe('Milestone 5 — human gate lifecycle', () => {
  function pendingContext(): DecisionContextSnapshot {
    return buildContextForCase14(byCase.get(CASE_ID)!).context;
  }

  it('human can edit wording before approval; original machine wording is preserved', () => {
    const ctx = pendingContext();
    const edited = reviewWording(ctx, 'Operator: should the insert on case 14 be swapped at the next changeover?');
    expect(edited.reviewedQuestion).toBe('Operator: should the insert on case 14 be swapped at the next changeover?');
    expect(edited.machineQuestion).toBe(ctx.machineQuestion);
    expect(ctx.reviewedQuestion).toBeNull(); // original untouched (no mutation)
  });

  it('human can add constraints and declare unknowns before approval; both persist', () => {
    const ctx = pendingContext();
    const withConstraint = addConstraint(ctx, {
      key: 'spare_availability',
      value: 'One spare insert in cage inventory',
      providedBy: 'demo-operator',
      providedAt: '2026-03-01T00:05:00.000Z'
    });
    const withUnknown = declareUnknown(withConstraint, {
      key: 'downtime_consequence',
      description: 'Production impact of stopping the line is not recorded in this dataset.'
    });
    expect(withUnknown.humanConstraints).toHaveLength(1);
    expect(withUnknown.humanConstraints[0].key).toBe('spare_availability');
    expect(withUnknown.unknowns).toHaveLength(1);
    expect(withUnknown.unknowns[0].key).toBe('downtime_consequence');
    expect(ctx.humanConstraints).toHaveLength(0); // original untouched
  });

  it('dismissed context is terminal and cannot be edited or approved further', () => {
    const ctx = pendingContext();
    const dismissed = dismiss(ctx, 'Operator judged the tool has already been swapped since this reading.');
    expect(dismissed.status).toBe('DISMISSED');
    expect(dismissed.dismissedReason).toContain('already been swapped');
    expect(() => reviewWording(dismissed, 'x')).toThrow();
    expect(() => addConstraint(dismissed, { key: 'x', value: 'y', providedBy: 'z', providedAt: '2026-01-01T00:00:00.000Z' })).toThrow();
    expect(() => approve(dismissed, { actor: 'a', at: '2026-01-01T00:00:00.000Z', rationale: 'r', observationIdsSeen: [] })).toThrow();
  });

  it('approve() is the sole producer of ApprovedDecisionContext; the runtime mark is enforced', () => {
    const ctx = pendingContext();
    const approved = approve(ctx, {
      actor: SIMULATED_APPROVAL_LABEL,
      at: '2026-03-01T00:10:00.000Z',
      rationale: 'Demonstrating the handoff boundary; no real manufacturing review performed.',
      observationIdsSeen: ['confirmed_candV4_case14_r006_spe']
    });
    expect(() => assertApprovedContext(approved)).not.toThrow();

    // A structurally-shaped but non-approved object must be rejected at RUNTIME,
    // even though TypeScript's compile-time brand cannot stop a bad `as` cast.
    const forged = { context: ctx, approval: approved.approval, payloadHash: approved.payloadHash } as unknown;
    expect(() => assertApprovedContext(forged)).toThrow();
  });

  it('approved payload is frozen; mutation attempts throw', () => {
    const ctx = pendingContext();
    const approved = approve(ctx, {
      actor: SIMULATED_APPROVAL_LABEL,
      at: '2026-03-01T00:10:00.000Z',
      rationale: 'Freeze check.',
      observationIdsSeen: []
    });
    expect(Object.isFrozen(approved)).toBe(true);
    expect(Object.isFrozen(approved.context)).toBe(true);
    expect(() => {
      (approved.context as unknown as { status: string }).status = 'DISMISSED';
    }).toThrow();
  });

  it('approval record is preserved on the approved context', () => {
    const ctx = pendingContext();
    const approved = approve(ctx, {
      actor: SIMULATED_APPROVAL_LABEL,
      at: '2026-03-01T00:10:00.000Z',
      rationale: 'Provenance check.',
      observationIdsSeen: ['confirmed_candV4_case14_r008_tra', 'confirmed_candV4_case14_r006_spe']
    });
    expect(approved.approval.actor).toBe(SIMULATED_APPROVAL_LABEL);
    expect(approved.approval.rationale).toBe('Provenance check.');
    expect(approved.approval.observationIdsSeen).toEqual(
      ['confirmed_candV4_case14_r006_spe', 'confirmed_candV4_case14_r008_tra'] // sorted by approve()
    );
  });

  it('approving requires a non-empty rationale', () => {
    const ctx = pendingContext();
    expect(() =>
      approve(ctx, { actor: SIMULATED_APPROVAL_LABEL, at: '2026-01-01T00:00:00.000Z', rationale: '  ', observationIdsSeen: [] })
    ).toThrow();
  });
});

describe('Milestone 5 — payload hash', () => {
  function approveDefault(ctx: DecisionContextSnapshot) {
    return approve(ctx, {
      actor: SIMULATED_APPROVAL_LABEL,
      at: '2026-03-01T00:10:00.000Z',
      rationale: 'Hash stability check.',
      observationIdsSeen: []
    });
  }

  it('same approved payload produces the same hash across independent builds', () => {
    const a = approveDefault(buildContextForCase14(byCase.get(CASE_ID)!, 1).context);
    const b = approveDefault(buildContextForCase14(byCase.get(CASE_ID)!, 1).context);
    expect(a.payloadHash).toBe(b.payloadHash);
  });

  it('changed reviewed wording changes the hash', () => {
    const base = buildContextForCase14(byCase.get(CASE_ID)!, 1).context;
    const a = approveDefault(base);
    const edited = reviewWording(base, 'Different human wording entirely.');
    const b = approveDefault(edited);
    expect(a.payloadHash).not.toBe(b.payloadHash);
  });

  it('changed constraints change the hash', () => {
    const base = buildContextForCase14(byCase.get(CASE_ID)!, 1).context;
    const a = approveDefault(base);
    const withConstraint = addConstraint(base, {
      key: 'action_cost',
      value: '$40 insert',
      providedBy: 'demo-operator',
      providedAt: '2026-03-01T00:05:00.000Z'
    });
    const b = approveDefault(withConstraint);
    expect(a.payloadHash).not.toBe(b.payloadHash);
  });

  it('tampering with post-cutoff evidence does not change the approved hash', () => {
    const clean = byCase.get(CASE_ID)!;
    const tampered = clean.map((r) => {
      const run = Number(r['run']);
      if (run === 9 || run === 10) {
        const poison = new Array(9000).fill(-123456);
        return { ...r, vib_spindle: poison, vib_table: poison, AE_spindle: poison, AE_table: poison, smcDC: poison } as MatStruct;
      }
      return r;
    });
    const a = approveDefault(buildContextForCase14(clean, 1).context);
    const b = approveDefault(buildContextForCase14(tampered, 1).context);
    expect(a.payloadHash).toBe(b.payloadHash);
  });
});

describe('Milestone 5 — SEUS manufacturing eligibility (refusal boundary)', () => {
  function approvedNoConstraints(): ApprovedDecisionContext {
    const ctx = buildContextForCase14(byCase.get(CASE_ID)!).context;
    return approve(ctx, {
      actor: SIMULATED_APPROVAL_LABEL,
      at: '2026-03-01T00:10:00.000Z',
      rationale: 'Eligibility test — dataset supplies no operational/economic facts.',
      observationIdsSeen: []
    });
  }

  it('PENDING context cannot reach eligibility', () => {
    const ctx = buildContextForCase14(byCase.get(CASE_ID)!).context;
    expect(() => evaluateManufacturingEligibility(ctx)).toThrow();
  });

  it('DISMISSED context cannot reach eligibility', () => {
    const ctx = buildContextForCase14(byCase.get(CASE_ID)!).context;
    const dismissed = dismiss(ctx, 'test dismissal');
    expect(() => evaluateManufacturingEligibility(dismissed)).toThrow();
  });

  it('a bare DecisionCandidate cannot reach eligibility', () => {
    const { computeResult } = buildContextForCase14(byCase.get(CASE_ID)!);
    expect(() => evaluateManufacturingEligibility(computeResult.decisionCandidates[0])).toThrow();
  });

  it('refuses Case 14 @ run 8 with all required decision variables missing (none were ever supplied)', () => {
    const result = evaluateManufacturingEligibility(approvedNoConstraints());
    expect(result.evaluable).toBe(false);
    expect(result.decisionVariablesComplete).toBe(false);
    expect([...result.missing].sort()).toEqual(REQUIRED_MANUFACTURING_DECISION_VARIABLES.map((v) => v.key).sort());
    expect(result.structuralEvidenceAvailable).toBe(true);
    expect(result.structuralEvidenceIndependentlyValidated).toBe(false);
    expect(result.refusalReason).toContain('decision-worthy structural change');
    expect(result.refusalReason).toContain('action_cost');
  });

  it('supplying one required constraint reduces (does not eliminate) the missing list — proves the check is derived, not hard-coded', () => {
    const ctx = buildContextForCase14(byCase.get(CASE_ID)!).context;
    const withOne = addConstraint(ctx, {
      key: 'spare_availability',
      value: 'One spare insert on hand.',
      providedBy: 'demo-operator',
      providedAt: '2026-03-01T00:05:00.000Z'
    });
    const approved = approve(withOne, {
      actor: SIMULATED_APPROVAL_LABEL,
      at: '2026-03-01T00:10:00.000Z',
      rationale: 'Partial-supply check.',
      observationIdsSeen: []
    });
    const result = evaluateManufacturingEligibility(approved);
    expect(result.missing).not.toContain('spare_availability');
    expect(result.missing.length).toBe(REQUIRED_MANUFACTURING_DECISION_VARIABLES.length - 1);
    expect(result.evaluable).toBe(false); // still incomplete
  });

  it('surfaces the evidence-dependence limitation to the eligibility layer', () => {
    const result = evaluateManufacturingEligibility(approvedNoConstraints());
    expect(result.limitations.some((l) => l.includes('4 observation'))).toBe(true);
    expect(result.limitations.some((l) => l.toLowerCase().includes('no evidence-independence mechanism'))).toBe(true);
  });

  it('the eligibility result carries no score, verdict, dimension, or confidence shape', () => {
    const result = evaluateManufacturingEligibility(approvedNoConstraints()) as unknown as Record<string, unknown>;
    for (const forbidden of ['score', 'overallScore', 'verdict', 'dimensions', 'scores', 'confidence', 'analysisConfidence', 'evidenceConfidence']) {
      expect(result).not.toHaveProperty(forbidden);
    }
  });
});
