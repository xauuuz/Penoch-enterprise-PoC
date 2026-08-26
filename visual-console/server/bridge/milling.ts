/**
 * VISUAL LAB — NASA Milling bridge.
 *
 * Wraps the EXISTING milling adapters (v3, v4, dependence-v1, dependence+K2).
 * Evidence extraction, thresholds, confirmation and policies are the shipped
 * ones; nothing here re-derives them. `VB` (flank wear) is treated as
 * EVALUATION-ONLY throughout and is served exclusively from `evaluation()`.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { MatStruct } from '../../../src/adapters/milling/matfile.js';
import { loadMatFile } from '../../../src/adapters/milling/matfile.js';
import type { CandidateObservation } from '../../../src/penoch/types/observations.js';
import { prepareMillingDomain } from '../../../domains/manufacturing/milling-domain.js';
import {
  DEFAULT_MILLING_CONFIG_V4,
  extractEvidenceV4,
  extractRunFeaturesV4
} from '../../../src/adapters/milling/featuresV4.js';
import {
  DEMO_NOW,
  buildMillingCandidatesV4,
  simulateHumanConfirmationV4
} from '../../../src/adapters/milling/pipelineV4.js';
import {
  buildMillingCandidates,
  simulateHumanConfirmation as simulateHumanConfirmationV3
} from '../../../src/adapters/milling/pipeline.js';
import {
  DEFAULT_MILLING_CONFIG,
  extractMillingEvidence,
  extractRunFeatures as extractRunFeaturesV3
} from '../../../src/adapters/milling/features.js';
import {
  DEPENDENCE_POLICY_ID,
  applyWearDependencePolicy
} from '../../../src/adapters/milling/pipelineV4Dependence.js';
import {
  PERSIST_K,
  PERSIST_POLICY_ID,
  applyDependenceThenPersistK2
} from '../../../src/adapters/milling/pipelineV4PersistK2.js';
import type {
  DatasetInspection,
  DatasetSummary,
  EvaluationPayload,
  RawSeriesPayload,
  SystemSummary,
  VariableProfile
} from '../../shared/types.js';
import type { ConfirmationPolicy, LabDatasetBridge, LabPipeline, PipelineRun } from './types.js';
import { NO_POLICY, driveCheckpoints, type CheckpointPlan } from './drive.js';

export const MILLING_DATASET_ID = 'milling';
const SOURCE = 'DATA_TEST2/mill.mat';
const DYNAMIC_CHANNELS = ['smcAC', 'smcDC', 'vib_table', 'vib_spindle', 'AE_table', 'AE_spindle'] as const;
/** Post-hoc only. Never reaches an adapter, a candidate, or the engine. */
const EVALUATION_FIELDS = ['VB'];

let cache: MatStruct[] | null = null;

function sourcePath(): string {
  return join(process.cwd(), SOURCE);
}

export function millingAvailable(): boolean {
  return existsSync(sourcePath());
}

function allRuns(): MatStruct[] {
  if (cache) return cache;
  const root = loadMatFile(sourcePath()) as Record<string, unknown>;
  cache = root['mill'] as MatStruct[];
  return cache;
}

function caseIds(): number[] {
  return [...new Set(allRuns().map((r) => Number(r['case'])))].sort((a, b) => a - b);
}

export function systemIdForCase(caseId: number): string {
  return `milling-case-${String(caseId).padStart(2, '0')}`;
}

function caseIdFromSystemId(systemId: string): number {
  const m = /^milling-case-(\d+)$/.exec(systemId);
  if (!m) throw new Error(`Unknown milling system id '${systemId}'.`);
  return Number(m[1]);
}

function runsForCase(caseId: number): MatStruct[] {
  return allRuns()
    .filter((r) => Number(r['case']) === caseId)
    .sort((a, b) => Number(a['run']) - Number(b['run']));
}

function numbers(v: unknown): number[] {
  return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)) : [];
}

function rms(a: readonly number[]): number {
  if (a.length === 0) return NaN;
  let s = 0;
  for (const v of a) s += v * v;
  return Math.sqrt(s / a.length);
}

function round(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 100000) / 100000 : NaN;
}

// ── Adapter policies (the shipped ones, called not reimplemented) ───────────

function dependenceText(run: number): string {
  return (
    `Suppressed by ${DEPENDENCE_POLICY_ID}: only the strongest wear-family observation from source run ` +
    `${run} enters the engine.`
  );
}

const DEPENDENCE_POLICY: ConfirmationPolicy = (confirmed, domain) => {
  const result = applyWearDependencePolicy(confirmed, domain);
  const suppressed = new Map<string, string>();
  for (const s of result.suppressed) {
    suppressed.set(s.observationId.replace(/^confirmed_/, ''), dependenceText(s.run));
  }
  return { engineObservations: result.engineObservations, suppressed };
};

const PERSIST_POLICY: ConfirmationPolicy = (confirmed, domain) => {
  const dep = applyWearDependencePolicy(confirmed, domain);
  const result = applyDependenceThenPersistK2(confirmed, domain, DEFAULT_MILLING_CONFIG_V4.baselineRuns);
  const suppressed = new Map<string, string>();
  for (const s of dep.suppressed) {
    suppressed.set(s.observationId.replace(/^confirmed_/, ''), dependenceText(s.run));
  }
  for (const h of result.held) {
    suppressed.set(
      h.observationId.replace(/^confirmed_/, ''),
      `Held by ${PERSIST_POLICY_ID}: wear evidence enters the engine only once at least K=${PERSIST_K} ` +
        `distinct post-baseline runs carry wear-family evidence (so far: ${h.distinctWearRunsSoFar.join(', ') || 'none'}).`
    );
  }
  return { engineObservations: result.engineObservations, suppressed };
};

// ── Candidate plans (leakage-gated by the shipped extractors) ───────────────

export interface CandidatePlanEntry {
  readonly chronology: number;
  readonly candidates: readonly CandidateObservation[];
}

function candidatePlanV4(caseId: number, now: string): CandidatePlanEntry[] {
  const caseRuns = runsForCase(caseId);
  const features = extractRunFeaturesV4(caseRuns, DEFAULT_MILLING_CONFIG_V4);
  const lastRun = features.length ? features[features.length - 1]!.run : 0;
  const plans: CandidatePlanEntry[] = [];
  for (let run = DEFAULT_MILLING_CONFIG_V4.baselineRuns + 1; run <= lastRun; run++) {
    const evidence = extractEvidenceV4(features, DEFAULT_MILLING_CONFIG_V4, run);
    plans.push({ chronology: run, candidates: buildMillingCandidatesV4(caseId, evidence.events, now) });
  }
  return plans;
}

function candidatePlanV3(caseId: number, now: string): CandidatePlanEntry[] {
  const caseRuns = runsForCase(caseId);
  const features = extractRunFeaturesV3(caseRuns);
  const lastRun = features.length ? features[features.length - 1]!.run : 0;
  const plans: CandidatePlanEntry[] = [];
  for (let run = DEFAULT_MILLING_CONFIG.baselineRuns + 1; run <= lastRun; run++) {
    const evidence = extractMillingEvidence(features, DEFAULT_MILLING_CONFIG, run);
    plans.push({ chronology: run, candidates: buildMillingCandidates(caseId, evidence.events, now) });
  }
  return plans;
}

export function millingCandidatePlan(pipelineId: string, systemId: string): CandidatePlanEntry[] {
  const caseId = caseIdFromSystemId(systemId);
  return pipelineId === 'milling-v3' ? candidatePlanV3(caseId, DEMO_NOW) : candidatePlanV4(caseId, DEMO_NOW);
}

function benchmarkPlan(pipelineId: string, caseId: number): CheckpointPlan[] {
  const isV3 = pipelineId === 'milling-v3';
  const entries = isV3 ? candidatePlanV3(caseId, DEMO_NOW) : candidatePlanV4(caseId, DEMO_NOW);
  return entries.map((p) => ({
    chronology: p.chronology,
    candidates: p.candidates,
    confirmed: isV3
      ? simulateHumanConfirmationV3(p.candidates, DEMO_NOW)
      : simulateHumanConfirmationV4(p.candidates, DEMO_NOW)
  }));
}

// ── Pipelines ───────────────────────────────────────────────────────────────

const HUMAN_RUN_OK = { available: true, reason: null } as const;

function makePipeline(
  id: string,
  label: string,
  adapterVersion: string,
  description: string,
  policyNote: string | null,
  policy: ConfirmationPolicy,
  isDefault = false
): LabPipeline {
  return {
    id,
    label,
    adapterVersion,
    description,
    policyNote,
    isDefault,
    humanRun: HUMAN_RUN_OK,
    policy,
    run(systemId: string): PipelineRun {
      const caseId = caseIdFromSystemId(systemId);
      return driveCheckpoints({
        systemId,
        domain: prepareMillingDomain(),
        plans: benchmarkPlan(id, caseId),
        policy,
        now: DEMO_NOW,
        chronologyUnit: 'run',
        adapterVersion,
        policyNote
      });
    }
  };
}

const PIPELINES: LabPipeline[] = [
  makePipeline(
    'milling-v3',
    'v3',
    'milling-adapter-v1',
    'Milestone-3 whole-run evidence layer (RMS ratios against a 3-run baseline).',
    null,
    NO_POLICY
  ),
  makePipeline(
    'milling-v4',
    'v4',
    'milling-adapter-v4',
    'Milestone-4 windowed evidence layer (adds transient-burst and spectral-shift families).',
    null,
    NO_POLICY,
    true
  ),
  makePipeline(
    'milling-v4-dependence',
    'dependence-v1',
    'milling-adapter-v4-dependence-v1',
    'v4 plus the Milestone-6a adapter-side wear-dependence policy.',
    `${DEPENDENCE_POLICY_ID}: only the strongest wear-family observation per source run enters the engine.`,
    DEPENDENCE_POLICY
  ),
  makePipeline(
    'milling-v4-persist-k2',
    'dependence + K2',
    'milling-adapter-v4-persist-k2-v1',
    'v4 plus dependence-v1 plus Milestone-6b multi-run wear persistence K=2.',
    `${DEPENDENCE_POLICY_ID} then ${PERSIST_POLICY_ID} (K=${PERSIST_K}).`,
    PERSIST_POLICY
  )
];

// ── Dataset bridge ──────────────────────────────────────────────────────────

function summary(): DatasetSummary {
  const cases = caseIds();
  const runNumbers = allRuns().map((r) => Number(r['run']));
  return {
    id: MILLING_DATASET_ID,
    name: 'NASA Milling',
    origin: 'builtin',
    format: 'mat',
    sourcePath: SOURCE,
    entityLabel: 'case',
    systemCount: cases.length,
    chronologyUnit: 'run',
    chronologyStatus: 'Ordered by run index within each case.',
    chronologyRange: { from: Math.min(...runNumbers), to: Math.max(...runNumbers) },
    adapterStatus: 'MAPPED',
    adapterId: 'milling',
    pipelines: PIPELINES.map((p) => ({
      id: p.id,
      label: p.label,
      adapterVersion: p.adapterVersion,
      description: p.description,
      policyNote: p.policyNote,
      isDefault: p.isDefault
    })),
    evaluationFields: EVALUATION_FIELDS,
    evaluationAvailable: true,
    notes: [
      'Each run holds 9,000 samples per dynamic channel; the raw chart shows a per-run RMS summary.',
      'All milling domain parameters are marked EXPERIMENTAL — uncalibrated engineering heuristics.'
    ]
  };
}

function listSystems(): SystemSummary[] {
  return caseIds().map((c) => {
    const runs = runsForCase(c).map((r) => Number(r['run']));
    return {
      id: systemIdForCase(c),
      label: `Case ${c}`,
      sampleCount: runs.length,
      chronologyFrom: runs.length ? Math.min(...runs) : null,
      chronologyTo: runs.length ? Math.max(...runs) : null
    };
  });
}

function inspect(): DatasetInspection {
  const runs = allRuns();
  const variables: VariableProfile[] = [];

  const scalarField = (name: string, role: VariableProfile['role']): VariableProfile => {
    const vals = runs.map((r) => Number(r[name])).filter((n) => Number.isFinite(n));
    const isEval = role === 'evaluation';
    return {
      name,
      role,
      type: 'number',
      count: runs.length,
      missing: runs.length - vals.length,
      unique: new Set(vals).size,
      min: isEval ? null : vals.length ? Math.min(...vals) : null,
      max: isEval ? null : vals.length ? Math.max(...vals) : null,
      sampleValues: isEval ? [] : vals.slice(0, 5).map((v) => String(v)),
      potentialChronology: name === 'run' || name === 'time'
    };
  };

  variables.push(scalarField('case', 'identifier'));
  variables.push(scalarField('run', 'chronology'));
  variables.push(scalarField('time', 'condition'));
  variables.push(scalarField('DOC', 'condition'));
  variables.push(scalarField('feed', 'condition'));
  variables.push(scalarField('material', 'condition'));
  for (const ch of DYNAMIC_CHANNELS) {
    const lengths = runs.map((r) => numbers(r[ch]).length);
    variables.push({
      name: ch,
      role: 'measurement',
      type: 'series',
      count: runs.length,
      missing: lengths.filter((l) => l === 0).length,
      unique: new Set(lengths).size,
      min: null,
      max: null,
      sampleValues: [`${lengths[0] ?? 0} samples/run`],
      potentialChronology: false
    });
  }
  variables.push(scalarField('VB', 'evaluation'));

  const gaps: string[] = [];
  for (const c of caseIds()) {
    const caseRuns = runsForCase(c);
    const rs = caseRuns.map((r) => Number(r['run']));
    for (let i = 1; i < rs.length; i++) {
      if (rs[i] !== rs[i - 1]! + 1) gaps.push(`Case ${c}: run ${rs[i]} follows run ${rs[i - 1]}.`);
    }
    const missingVb = caseRuns.filter((r) => !Number.isFinite(Number(r['VB']))).length;
    if (missingVb > 0) gaps.push(`Case ${c}: ${missingVb} run(s) carry no VB evaluation value.`);
  }

  return {
    dataset: summary(),
    systems: listSystems(),
    variables,
    samplingNote:
      'Dynamic channels are sampled at 250 Hz for 9 s per run (9,000 samples). Chronology is the run ' +
      'index, not wall-clock time.',
    gaps
  };
}

function rawSeries(systemId: string): RawSeriesPayload {
  const caseId = caseIdFromSystemId(systemId);
  const runs = runsForCase(caseId);
  const series = DYNAMIC_CHANNELS.map((ch) => ({
    name: `${ch} (RMS)`,
    unitNote: 'RMS over the run waveform',
    points: runs.map((r) => ({ x: Number(r['run']), y: round(rms(numbers(r[ch]))) }))
  }));
  series.push({
    name: 'DOC',
    unitNote: 'depth of cut (process condition)',
    points: runs.map((r) => ({ x: Number(r['run']), y: Number(r['DOC']) }))
  });
  series.push({
    name: 'feed',
    unitNote: 'feed rate (process condition)',
    points: runs.map((r) => ({ x: Number(r['run']), y: Number(r['feed']) }))
  });
  return {
    datasetId: MILLING_DATASET_ID,
    systemId,
    chronologyUnit: 'run',
    derivationNote:
      'RAW DATA. Channel traces are summarised as the per-run RMS of the recorded waveform — an arithmetic ' +
      'summary of the raw signal only. No baselines, ratios, thresholds or rules are applied.',
    series: series.filter((s) => s.points.some((p) => Number.isFinite(p.y)))
  };
}

function evaluation(systemId: string): EvaluationPayload {
  const caseId = caseIdFromSystemId(systemId);
  const points = runsForCase(caseId)
    .map((r) => ({ x: Number(r['run']), y: Number(r['VB']) }))
    .filter((p) => Number.isFinite(p.y));
  return {
    datasetId: MILLING_DATASET_ID,
    systemId,
    available: points.length > 0,
    unavailableReason: points.length > 0 ? null : 'This case carries no measured VB values.',
    banner: 'EVALUATION ONLY — NOT AVAILABLE TO PENOCH',
    fields: [
      {
        name: 'VB',
        description:
          'Measured flank wear (mm), recorded post-hoc by the dataset authors. No adapter, candidate ' +
          'observation or domain model in this repository reads VB.',
        points,
        scalar: points.length ? Math.max(...points.map((p) => p.y)) : null
      }
    ]
  };
}

export const millingBridge: LabDatasetBridge = {
  get summary(): DatasetSummary {
    return summary();
  },
  listSystems,
  inspect,
  rawSeries,
  evaluation,
  pipeline(pipelineId: string): LabPipeline | null {
    return PIPELINES.find((p) => p.id === pipelineId) ?? null;
  }
};
