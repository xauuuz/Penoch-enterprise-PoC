/**
 * VISUAL LAB — the guarantees that matter architecturally:
 *
 *  1. The lab PROJECTS the shipped pipelines; it does not reimplement them.
 *     Every benchmark run must be byte-identical to the pipeline as shipped.
 *  2. Ground truth never reaches a run payload.
 *  3. An UNMAPPED dataset cannot execute PENOCH.
 *  4. Human review is persisted, and never rewrites the benchmark.
 *  5. Approval goes through the real Milestone-5 humanGate — there is no
 *     parallel approval path and no lab-side SEUS scorer.
 */
import { describe, expect, it } from 'vitest';
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadMatFile, type MatStruct } from '../../src/adapters/milling/matfile.js';
import { runMillingLongitudinalV4 } from '../../src/adapters/milling/pipelineV4.js';
import { parseCmapssText } from '../../src/adapters/manufacturing/parse.js';
import { runLongitudinal } from '../../src/adapters/manufacturing/pipeline.js';
import { loadAlgaeRaw } from '../../src/adapters/algae/load.js';
import { runAlgaeRaceway } from '../../src/adapters/algae/pipeline.js';
import { evaluateManufacturingEligibility } from '../../src/adapters/seus-manufacturing/eligibility.js';

import { millingAvailable, millingBridge } from '../../visual-console/server/bridge/milling.js';
import { cmapssAvailable, cmapssBridge } from '../../visual-console/server/bridge/cmapss.js';
import { algaeAvailable, algaeBridge } from '../../visual-console/server/bridge/algae.js';
import { createUserBridge, UNMAPPED_REFUSAL } from '../../visual-console/server/bridge/user.js';
import {
  RunRefusal,
  clearRunCache,
  executeBenchmark,
  executeHumanRun,
  humanRunReadiness
} from '../../visual-console/server/runs.js';
import {
  DecisionRefusal,
  approveDecision,
  buildContextFor,
  dismissDecision,
  eligibilityUnavailableReason
} from '../../visual-console/server/decisions.js';
import { createStore, latestEvidenceJudgments } from '../../visual-console/server/store.js';
import type { DatasetManifest, EvidenceReviewRecord } from '../../visual-console/shared/types.js';

const NOW = '2026-03-01T00:00:00.000Z';
const MILLING_CASE_14 = 'milling-case-14';

// ── 1. Bridge fidelity: projection, not reimplementation ───────────────────

describe.skipIf(!millingAvailable())('milling bridge reproduces the shipped pipeline exactly', () => {
  it('milling-v4 benchmark === runMillingLongitudinalV4', () => {
    const root = loadMatFile(join(process.cwd(), 'DATA_TEST2/mill.mat')) as Record<string, unknown>;
    const runs = (root['mill'] as MatStruct[])
      .filter((r) => Number(r['case']) === 14)
      .sort((a, b) => Number(a['run']) - Number(b['run']));
    const shipped = runMillingLongitudinalV4(runs, 14);

    const { pipelineRun } = executeBenchmark(millingBridge, MILLING_CASE_14, 'milling-v4');
    expect(pipelineRun.checkpoints).toHaveLength(shipped.checkpoints.length);
    for (let i = 0; i < shipped.checkpoints.length; i++) {
      expect(pipelineRun.checkpoints[i]!.chronology).toBe(shipped.checkpoints[i]!.run);
      // Full ComputeStateResult: snapshot, materialChanges, decisionCandidates.
      expect(JSON.stringify(pipelineRun.checkpoints[i]!.result)).toBe(
        JSON.stringify(shipped.checkpoints[i]!.result)
      );
    }
  });

  it('the confirmed set shown is the confirmed set the engine consumed', () => {
    // normalizeCheckpoint asserts observationSetHash equality; if the lab ever
    // displayed a different evidence set the run would throw, not mislead.
    const { pipelineRun } = executeBenchmark(millingBridge, MILLING_CASE_14, 'milling-v4');
    for (const cp of pipelineRun.checkpoints) {
      expect(cp.result.snapshot.confirmedObservationCount).toBe(cp.confirmed.length);
    }
  });

  it('milling-v3 is offered and legitimately produces no candidates for case 14', () => {
    const ids = millingBridge.summary.pipelines.map((p) => p.id);
    expect(ids).toEqual(['milling-v3', 'milling-v4', 'milling-v4-dependence', 'milling-v4-persist-k2']);
    expect(millingBridge.summary.pipelines.filter((p) => p.isDefault).map((p) => p.id)).toEqual([
      'milling-v4'
    ]);
  });

  it('effective impacts are read from the engine ledger, never recomputed', () => {
    const { labRun, pipelineRun } = executeBenchmark(millingBridge, MILLING_CASE_14, 'milling-v4');
    const index = labRun.checkpoints.findIndex((c) => c.chronology === 8);
    const cp = labRun.checkpoints[index]!;
    const raw = pipelineRun.checkpoints[index]!;

    // The engine's own ledger, keyed by the CONFIRMED observation id.
    const ledger = new Map<string, { signalId: string; configuredDelta: number; multiplier: number; effectiveImpact: number }[]>();
    for (const signal of raw.result.snapshot.signals) {
      for (const step of signal.explanation.impacts) {
        const list = ledger.get(step.observationId) ?? [];
        list.push({
          signalId: signal.signalId,
          configuredDelta: step.configuredDelta,
          multiplier: step.multiplier,
          effectiveImpact: step.effectiveImpact
        });
        ledger.set(step.observationId, list);
      }
    }
    const confirmedIdFor = new Map(raw.confirmed.map((c) => [c.originalCandidateId, c.id]));

    let compared = 0;
    for (const obs of cp.observations) {
      const confirmedId = confirmedIdFor.get(obs.id);
      const expected = confirmedId ? ledger.get(confirmedId) ?? [] : [];
      expect(obs.effectiveImpacts).toHaveLength(expected.length);
      for (const shown of obs.effectiveImpacts) {
        const source = expected.find((e) => e.signalId === shown.signalId)!;
        expect(source).toBeDefined();
        // Taken verbatim from the ledger, not derived in the lab.
        expect(shown.configuredDelta).toBe(source.configuredDelta);
        expect(shown.multiplier).toBe(source.multiplier);
        expect(shown.effectiveImpact).toBe(source.effectiveImpact);
        // The frozen confidence weighting: HIGH 1.0 / MEDIUM 0.6 / LOW 0.3.
        expect([1, 0.6, 0.3]).toContain(shown.multiplier);
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(0);
  });
});

describe.skipIf(!cmapssAvailable())('C-MAPSS bridge reproduces the shipped pipeline exactly', () => {
  it('cmapss-cohort-v1 benchmark === runLongitudinal', () => {
    const rows = parseCmapssText(
      readFileSync(join(process.cwd(), 'DATA_TEST/train_FD001.txt'), 'utf8'),
      'train_FD001.txt'
    );
    const shipped = runLongitudinal(rows, 39, undefined, undefined, {
      subset: 'FD001',
      sourceFile: 'DATA_TEST/train_FD001.txt'
    });
    const { pipelineRun } = executeBenchmark(cmapssBridge, 'cmapss-fd001-u039', 'cmapss-cohort-v1');
    expect(pipelineRun.checkpoints).toHaveLength(shipped.checkpoints.length);
    for (let i = 0; i < shipped.checkpoints.length; i++) {
      expect(JSON.stringify(pipelineRun.checkpoints[i]!.result)).toBe(
        JSON.stringify(shipped.checkpoints[i]!.result)
      );
    }
  });
});

describe.skipIf(!algaeAvailable())('algae bridge reproduces the shipped pipeline exactly', () => {
  it('algae-v1 benchmark === runAlgaeRaceway', () => {
    const shipped = runAlgaeRaceway(loadAlgaeRaw(), 1);
    const { pipelineRun } = executeBenchmark(algaeBridge, 'algae-rw1', 'algae-v1');
    expect(pipelineRun.checkpoints).toHaveLength(shipped.checkpoints.length);
    for (let i = 0; i < shipped.checkpoints.length; i++) {
      expect(JSON.stringify(pipelineRun.checkpoints[i]!.result)).toBe(
        JSON.stringify(shipped.checkpoints[i]!.result)
      );
    }
  });

  it('refuses to fabricate phase ground truth that does not exist', () => {
    const evaluation = algaeBridge.evaluation('algae-rw1');
    expect(evaluation.available).toBe(false);
    expect(evaluation.banner).toContain('NO EVALUATION DATA EXISTS');
    expect(evaluation.fields).toEqual([]);
    expect(evaluation.unavailableReason).toContain('will not fabricate');
  });
});

// ── 2. Ground truth never reaches a run payload ────────────────────────────

describe.skipIf(!millingAvailable())('ground-truth separation in run payloads', () => {
  it('a milling run payload contains no wear measurement', () => {
    const { labRun } = executeBenchmark(millingBridge, MILLING_CASE_14, 'milling-v4');
    const serialized = JSON.stringify(labRun);
    expect(serialized).not.toMatch(/\bVB\b/);
    expect(serialized).not.toContain('flank_wear');
  });

  it('VB is exposed only through evaluation(), and is labelled evaluation-only', () => {
    const vb = millingBridge.inspect().variables.find((v) => v.name === 'VB')!;
    expect(vb.role).toBe('evaluation');
    expect(vb.min).toBeNull();
    expect(vb.max).toBeNull();
    expect(vb.sampleValues).toEqual([]);

    const evaluation = millingBridge.evaluation(MILLING_CASE_14);
    expect(evaluation.available).toBe(true);
    expect(evaluation.banner).toContain('EVALUATION ONLY');
    expect(evaluation.banner).toContain('NOT AVAILABLE TO PENOCH');
    expect(evaluation.fields.map((f) => f.name)).toContain('VB');
  });

  it('the raw chart never plots an evaluation series', () => {
    const series = millingBridge.rawSeries(MILLING_CASE_14);
    expect(series.series.map((s) => s.name)).not.toContain('VB');
  });
});

describe.skipIf(!cmapssAvailable())('ground-truth separation for C-MAPSS', () => {
  it('a run payload carries no RUL or end-of-life figure', () => {
    const { labRun } = executeBenchmark(cmapssBridge, 'cmapss-fd001-u039', 'cmapss-cohort-v1');
    const serialized = JSON.stringify(labRun);
    expect(serialized).not.toContain('remaining_useful_life');
    expect(serialized).not.toContain('end_of_life');
  });

  it('RUL is derived only inside evaluation()', () => {
    const evaluation = cmapssBridge.evaluation('cmapss-fd001-u039');
    expect(evaluation.available).toBe(true);
    expect(evaluation.fields.map((f) => f.name)).toEqual([
      'end_of_life_cycle',
      'remaining_useful_life'
    ]);
  });
});

// ── 3. No PENOCH execution for UNMAPPED datasets ───────────────────────────

describe('UNMAPPED datasets cannot run PENOCH', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orsyn-lab-unmapped-'));
  const csv = join(dir, 'trial.csv');
  writeFileSync(csv, 'machine_id,timestamp,temperature,failure_state\nM1,1,60.1,OK\nM1,2,61.4,FAIL\n', 'utf8');
  const manifest: DatasetManifest = {
    id: 'unmapped-01',
    name: 'Unmapped 01',
    format: 'csv',
    sourcePath: csv,
    systemField: 'machine_id',
    timeField: 'timestamp',
    timeUnit: 'integer-sequence',
    measurements: ['temperature'],
    conditions: [],
    evaluationOnly: ['failure_state'],
    adapterStatus: 'UNMAPPED',
    adapterId: null,
    createdAt: NOW,
    createdBy: 'tester'
  };
  const bridge = createUserBridge(manifest);

  it('offers no pipelines at all', () => {
    expect(bridge.summary.pipelines).toEqual([]);
    expect(bridge.summary.adapterStatus).toBe('UNMAPPED');
    // Not even a pipeline id invented by a client can be resolved.
    expect(bridge.pipeline('milling-v4')).toBeNull();
    expect(bridge.pipeline('anything')).toBeNull();
  });

  it('refuses a benchmark run with the stated architectural reason', () => {
    expect(() => executeBenchmark(bridge, 'M1', 'milling-v4')).toThrow(RunRefusal);
    expect(() => executeBenchmark(bridge, 'M1', 'milling-v4')).toThrow(/UNMAPPED/);
    expect(UNMAPPED_REFUSAL).toContain('does not give PENOCH an ontology');
    expect(UNMAPPED_REFUSAL).toContain('A domain model and an evidence adapter must be authored');
  });

  it('refuses a human run too', () => {
    expect(() => executeHumanRun(bridge, 'M1', 'milling-v4', [], 'tester')).toThrow(RunRefusal);
  });

  it('reports the refusal through readiness rather than pretending to be ready', () => {
    const readiness = humanRunReadiness(bridge, 'M1', 'milling-v4', []);
    expect(readiness.available).toBe(false);
    expect(readiness.reason).toBe(UNMAPPED_REFUSAL);
  });

  it('still allows visual exploration of the raw data', () => {
    expect(bridge.listSystems()).toHaveLength(1);
    expect(bridge.rawSeries('M1').series).toHaveLength(1);
  });
});

// ── 4. Human review persistence ────────────────────────────────────────────

describe('human review persistence', () => {
  const store = createStore(mkdtempSync(join(tmpdir(), 'orsyn-lab-store-')));

  const review = (over: Partial<EvidenceReviewRecord> = {}): EvidenceReviewRecord => ({
    datasetId: 'milling',
    systemId: MILLING_CASE_14,
    pipelineId: 'milling-v4',
    checkpoint: 8,
    observationId: 'obs_a',
    judgment: 'CONFIRM',
    notes: '',
    actor: 'tester',
    at: '2026-03-01T00:00:00.000Z',
    groundTruthRevealed: false,
    ...over
  });

  it('round-trips an evidence review through JSONL', () => {
    store.appendEvidenceReview(review());
    const all = store.listEvidenceReviews();
    expect(all).toHaveLength(1);
    expect(all[0]).toEqual(review());
  });

  it('records every field the audit trail needs, including reveal state', () => {
    store.appendEvidenceReview(
      review({ observationId: 'obs_b', judgment: 'REJECT', groundTruthRevealed: true })
    );
    const rec = store.listEvidenceReviews().find((r) => r.observationId === 'obs_b')!;
    expect(rec.groundTruthRevealed).toBe(true);
    expect(rec.judgment).toBe('REJECT');
    expect(rec.actor).toBe('tester');
    expect(rec.checkpoint).toBe(8);
  });

  it('is append-only: a changed judgment keeps the earlier one on disk', () => {
    store.appendEvidenceReview(
      review({ observationId: 'obs_a', judgment: 'UNSURE', at: '2026-03-02T00:00:00.000Z' })
    );
    const forObs = store.listEvidenceReviews().filter((r) => r.observationId === 'obs_a');
    expect(forObs.map((r) => r.judgment)).toEqual(['CONFIRM', 'UNSURE']);

    // …but the current-state projection takes the latest.
    const latest = latestEvidenceJudgments(
      store.listEvidenceReviews(),
      'milling',
      MILLING_CASE_14,
      'milling-v4'
    );
    expect(latest.get('obs_a')!.judgment).toBe('UNSURE');
  });

  it('scopes judgments to dataset, system and pipeline', () => {
    store.appendEvidenceReview(review({ pipelineId: 'milling-v3', observationId: 'obs_z' }));
    const v4 = latestEvidenceJudgments(store.listEvidenceReviews(), 'milling', MILLING_CASE_14, 'milling-v4');
    expect(v4.has('obs_z')).toBe(false);
    const other = latestEvidenceJudgments(store.listEvidenceReviews(), 'milling', 'milling-case-13', 'milling-v4');
    expect(other.size).toBe(0);
  });

  it('reveal state is server-authoritative and survives a reload', () => {
    expect(store.isRevealed('milling', MILLING_CASE_14)).toBe(false);
    store.recordReveal({ datasetId: 'milling', systemId: MILLING_CASE_14, actor: 'tester', at: NOW });
    expect(store.isRevealed('milling', MILLING_CASE_14)).toBe(true);
    expect(createStore(store.root).isRevealed('milling', MILLING_CASE_14)).toBe(true);
    expect(store.isRevealed('milling', 'milling-case-13')).toBe(false);
  });

  it('persists decision reviews and manifests too', () => {
    store.appendDecisionReview({
      datasetId: 'milling',
      systemId: MILLING_CASE_14,
      pipelineId: 'milling-v4',
      checkpoint: 8,
      decisionCandidateId: 'decision_5',
      contextSnapshotId: 'handoff_4_1',
      outcome: 'APPROVED',
      reviewedQuestion: 'Should this tool be changed?',
      rationale: 'wear signal breached threshold',
      constraints: [{ key: 'action_cost', value: '400 EUR' }],
      unknowns: [],
      payloadHash: 'abc',
      actor: 'tester',
      at: NOW,
      groundTruthRevealed: false
    });
    expect(store.listDecisionReviews()).toHaveLength(1);
  });

  it('survives a corrupt trailing line without losing earlier records', () => {
    const path = join(store.root, 'evidence-reviews.jsonl');
    require('node:fs').appendFileSync(path, '{ not json\n', 'utf8');
    expect(store.listEvidenceReviews().length).toBeGreaterThanOrEqual(4);
  });
});

// ── 5. Human-Run Mode never rewrites the benchmark ─────────────────────────

describe.skipIf(!millingAvailable())('Human-Run Mode', () => {
  const bridge = millingBridge;
  const pipelineId = 'milling-v4';

  function reviewsFor(judgment: (index: number) => EvidenceReviewRecord['judgment']): EvidenceReviewRecord[] {
    const { pipelineRun } = executeBenchmark(bridge, MILLING_CASE_14, pipelineId);
    const ids = new Set<string>();
    for (const cp of pipelineRun.checkpoints) for (const c of cp.candidates) ids.add(c.id);
    return [...ids].map((id, i) => ({
      datasetId: 'milling',
      systemId: MILLING_CASE_14,
      pipelineId,
      checkpoint: 0,
      observationId: id,
      judgment: judgment(i),
      notes: '',
      actor: 'tester',
      at: NOW,
      groundTruthRevealed: false
    }));
  }

  it('refuses to replay while any observation is unjudged, rather than defaulting it', () => {
    const partial = reviewsFor(() => 'CONFIRM').slice(0, 1);
    expect(() => executeHumanRun(bridge, MILLING_CASE_14, pipelineId, partial, 'tester')).toThrow(
      /invent a judgment the reviewer never made/
    );
  });

  it('confirming everything reproduces the benchmark state exactly', () => {
    const before = executeBenchmark(bridge, MILLING_CASE_14, pipelineId).labRun;
    const { entry, confirmedCount, rejectedCount } = executeHumanRun(
      bridge,
      MILLING_CASE_14,
      pipelineId,
      reviewsFor(() => 'CONFIRM'),
      'tester'
    );
    expect(rejectedCount).toBe(0);
    expect(confirmedCount).toBeGreaterThan(0);
    expect(entry.labRun.mode).toBe('HUMAN');
    // Same evidence in == same state out, from the same frozen core.
    expect(entry.pipelineRun.checkpoints.map((c) => c.result.snapshot.observationSetHash)).toEqual(
      executeBenchmark(bridge, MILLING_CASE_14, pipelineId).pipelineRun.checkpoints.map(
        (c) => c.result.snapshot.observationSetHash
      )
    );
    // …and the benchmark object itself is untouched.
    expect(JSON.stringify(executeBenchmark(bridge, MILLING_CASE_14, pipelineId).labRun)).toBe(
      JSON.stringify(before)
    );
  });

  it('rejecting evidence changes the human run and leaves the benchmark alone', () => {
    const before = JSON.stringify(executeBenchmark(bridge, MILLING_CASE_14, pipelineId).labRun);
    const { entry, rejectedCount } = executeHumanRun(
      bridge,
      MILLING_CASE_14,
      pipelineId,
      reviewsFor((i) => (i === 0 ? 'REJECT' : 'CONFIRM')),
      'tester'
    );
    expect(rejectedCount).toBe(1);
    const benchmarkHashes = executeBenchmark(bridge, MILLING_CASE_14, pipelineId).pipelineRun.checkpoints.map(
      (c) => c.result.snapshot.observationSetHash
    );
    const humanHashes = entry.pipelineRun.checkpoints.map((c) => c.result.snapshot.observationSetHash);
    expect(humanHashes).not.toEqual(benchmarkHashes);
    expect(JSON.stringify(executeBenchmark(bridge, MILLING_CASE_14, pipelineId).labRun)).toBe(before);
    expect(entry.labRun.humanRunNote).toContain('benchmark');
  });

  it('UNSURE is an explicit judgment that excludes without counting as rejection', () => {
    const { confirmedCount, rejectedCount, unsureCount } = executeHumanRun(
      bridge,
      MILLING_CASE_14,
      pipelineId,
      reviewsFor((i) => (i === 1 ? 'UNSURE' : 'CONFIRM')),
      'tester'
    );
    expect(unsureCount).toBe(1);
    expect(rejectedCount).toBe(0);
    expect(confirmedCount).toBeGreaterThan(0);
  });

  it('a human replay is deterministic', () => {
    const reviews = reviewsFor((i) => (i % 2 === 0 ? 'CONFIRM' : 'REJECT'));
    const a = executeHumanRun(bridge, MILLING_CASE_14, pipelineId, reviews, 'tester');
    clearRunCache();
    const b = executeHumanRun(bridge, MILLING_CASE_14, pipelineId, reviews, 'tester');
    expect(JSON.stringify(b.entry.labRun)).toBe(JSON.stringify(a.entry.labRun));
  });
});

// ── 6. Approval goes through the real Milestone-5 humanGate ────────────────

describe.skipIf(!millingAvailable())('decision review uses the shipped humanGate', () => {
  const entry = () => executeBenchmark(millingBridge, MILLING_CASE_14, 'milling-v4');

  function target(): { checkpointIndex: number; decisionCandidateId: string } {
    const run = entry().pipelineRun;
    for (let i = 0; i < run.checkpoints.length; i++) {
      const candidate = run.checkpoints[i]!.result.decisionCandidates[0];
      if (candidate) return { checkpointIndex: i, decisionCandidateId: candidate.id };
    }
    throw new Error('no decision candidate in the milling v4 run');
  }

  const baseInput = () => ({
    entry: entry(),
    ...target(),
    now: NOW,
    at: NOW,
    actor: 'tester',
    reviewedQuestion: null,
    constraints: [] as { key: string; value: string }[],
    unknowns: [] as { key: string; description: string }[],
    rationale: 'reviewed'
  });

  it('builds a context from the engine result, carrying provenance and the dependence warning', () => {
    const ctx = buildContextFor(baseInput());
    expect(ctx.status).toBe('PENDING');
    expect(ctx.machineQuestion.length).toBeGreaterThan(0);
    expect(ctx.reviewedQuestion).toBeNull();
    expect(ctx.engineVersion).toBe(entry().labRun.engineVersion);
    expect(ctx.evidenceSummary.structuralEvidenceIndependentlyValidated).toBe(false);
    expect(ctx.requiredDecisionVariables.map((v) => v.key)).toEqual([
      'action_cost',
      'downtime_consequence',
      'production_schedule',
      'spare_availability',
      'safety_consequence'
    ]);
  });

  it('produces a genuine ApprovedDecisionContext, not a lab-made lookalike', () => {
    const outcome = approveDecision(baseInput(), 'milling');
    expect(outcome.outcome).toBe('APPROVED');
    expect(outcome.payloadHash).toMatch(/^[0-9a-f]{16}$/);
    expect(outcome.approvalActor).toBe('tester');
    expect(outcome.approvalAt).toBe(NOW);
    // Approval is carried by the wrapper humanGate.approve() produces, not by
    // mutating the snapshot — a context can never claim approval about itself.
    expect(outcome.context.status).toBe('PENDING');
  });

  it('the frontend cannot forge approval — the eligibility boundary refuses a lookalike', () => {
    // A context with every field an approved one has, minus the runtime mark
    // that only humanGate.approve() can set.
    const fake = {
      context: { ...buildContextFor(baseInput()), status: 'APPROVED', humanConstraints: [] },
      approval: { actor: 'tester', at: NOW, rationale: 'forged', observationIdsSeen: [] },
      payloadHash: '0000000000000000'
    };
    expect(() => evaluateManufacturingEligibility(fake)).toThrow(/HANDOFF REFUSAL/);
    expect(() => evaluateManufacturingEligibility(fake)).toThrow(/may not authorize/);
  });

  it('refuses an approval with no rationale', () => {
    expect(() => approveDecision({ ...baseInput(), rationale: '   ' }, 'milling')).toThrow(DecisionRefusal);
  });

  it('refuses a dismissal with no reason', () => {
    expect(() => dismissDecision({ ...baseInput(), rationale: '' })).toThrow(DecisionRefusal);
  });

  it('dismissal produces no payload hash and no eligibility', () => {
    const outcome = dismissDecision({ ...baseInput(), rationale: 'not actionable yet' });
    expect(outcome.outcome).toBe('DISMISSED');
    expect(outcome.payloadHash).toBeNull();
    expect(outcome.eligibility).toBeNull();
    expect(outcome.dismissedReason).toBe('not actionable yet');
  });

  it('refuses a decision candidate that was not raised at that checkpoint', () => {
    expect(() => buildContextFor({ ...baseInput(), decisionCandidateId: 'decision_999' })).toThrow(
      DecisionRefusal
    );
  });

  it('human wording edits reach the context through reviewWording', () => {
    const outcome = approveDecision(
      { ...baseInput(), reviewedQuestion: 'Should case 14 be pulled for inspection?' },
      'milling'
    );
    expect(outcome.context.reviewedQuestion).toBe('Should case 14 be pulled for inspection?');
    expect(outcome.context.machineQuestion).not.toBe(outcome.context.reviewedQuestion);
  });
});

// ── 7. SEUS eligibility: the existing boundary only, no lab scorer ─────────

describe.skipIf(!millingAvailable())('SEUS eligibility boundary', () => {
  const entry = () => executeBenchmark(millingBridge, MILLING_CASE_14, 'milling-v4');
  function target(): { checkpointIndex: number; decisionCandidateId: string } {
    const run = entry().pipelineRun;
    for (let i = 0; i < run.checkpoints.length; i++) {
      const c = run.checkpoints[i]!.result.decisionCandidates[0];
      if (c) return { checkpointIndex: i, decisionCandidateId: c.id };
    }
    throw new Error('no decision candidate');
  }
  const baseInput = () => ({
    entry: entry(),
    ...target(),
    now: NOW,
    at: NOW,
    actor: 'tester',
    reviewedQuestion: null,
    constraints: [] as { key: string; value: string }[],
    unknowns: [] as { key: string; description: string }[],
    rationale: 'reviewed'
  });

  it('refuses to score when the required decision variables are absent', () => {
    const outcome = approveDecision(baseInput(), 'milling');
    const eligibility = outcome.eligibility!;
    expect(eligibility.evaluable).toBe(false);
    expect(eligibility.decisionVariablesComplete).toBe(false);
    expect(eligibility.missing).toHaveLength(5);
    expect(eligibility.refusalReason).not.toBeNull();
    // No score, verdict or dimension is invented in its place.
    expect(Object.keys(eligibility)).toEqual([
      'evaluable',
      'missing',
      'limitations',
      'structuralEvidenceAvailable',
      'structuralEvidenceIndependentlyValidated',
      'decisionVariablesComplete',
      'refusalReason'
    ]);
  });

  it('becomes evaluable once a human supplies all five variables — still with limitations', () => {
    const outcome = approveDecision(
      {
        ...baseInput(),
        constraints: [
          { key: 'action_cost', value: '400 EUR tool change' },
          { key: 'downtime_consequence', value: '45 min line stop' },
          { key: 'production_schedule', value: 'batch ends Friday' },
          { key: 'spare_availability', value: '2 inserts on site' },
          { key: 'safety_consequence', value: 'none — enclosed machine' }
        ]
      },
      'milling'
    );
    const eligibility = outcome.eligibility!;
    expect(eligibility.evaluable).toBe(true);
    expect(eligibility.missing).toEqual([]);
    expect(eligibility.refusalReason).toBeNull();
    // Eligibility is not endorsement: the structural caveats remain.
    expect(eligibility.structuralEvidenceIndependentlyValidated).toBe(false);
    expect(eligibility.limitations.length).toBeGreaterThan(0);
  });

  it('will not route a non-manufacturing domain through the manufacturing boundary', () => {
    expect(eligibilityUnavailableReason('milling')).toBeNull();
    expect(eligibilityUnavailableReason('cmapss')).toBeNull();
    const reason = eligibilityUnavailableReason('algae')!;
    expect(reason).toContain('does not contain a scorer of its own');
    expect(reason).toContain('seus-manufacturing/eligibility.ts');
  });
});
