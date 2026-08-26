/**
 * VISUAL LAB — algae raceway bridge (fourth-domain v1).
 *
 * Wraps the EXISTING algae adapter. The algae dataset carries NO phase or
 * crash ground truth (see artifacts/algae-dataset-audit.md), so `evaluation()`
 * reports that honestly and returns nothing. The lab never invents a label.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { prepareAlgaeDomain } from '../../../domains/algae/algae-domain.js';
import {
  DEFAULT_EXPORT_PATH,
  finiteUpTo,
  loadAlgaeRaw,
  type AlgaeRawExport,
  type RacewayRaw
} from '../../../src/adapters/algae/load.js';
import {
  DEFAULT_ALGAE_EVIDENCE_CONFIG,
  checkpointDays,
  extractEvidenceAtDay,
  type AlgaeEvidenceEvent
} from '../../../src/adapters/algae/features.js';
import { buildAlgaeCandidates, systemIdForRaceway } from '../../../src/adapters/algae/candidates.js';
import { DEMO_NOW, simulateHumanConfirmation } from '../../../src/adapters/algae/pipeline.js';
import type { CandidateObservation, ConfirmedObservation } from '../../../src/penoch/types/observations.js';
import type {
  DatasetInspection,
  DatasetSummary,
  EvaluationPayload,
  RawSeriesPayload,
  SystemSummary,
  VariableProfile
} from '../../shared/types.js';
import type { LabDatasetBridge, LabPipeline, PipelineRun } from './types.js';
import { NO_POLICY, driveCheckpoints, type CheckpointPlan } from './drive.js';

export const ALGAE_DATASET_ID = 'algae';
const BIOLOGY_SERIES = ['density', 'nitrate', 'PAM0'];
const ENV_SERIES = ['irradiance', 'temperature'];

let cache: AlgaeRawExport | null = null;

export function algaeAvailable(): boolean {
  return existsSync(DEFAULT_EXPORT_PATH);
}

function data(): AlgaeRawExport {
  if (cache) return cache;
  cache = loadAlgaeRaw();
  return cache;
}

function racewayIndexFromSystemId(systemId: string): number {
  const m = /^algae-rw(\d+)$/.exec(systemId);
  if (!m) throw new Error(`Unknown algae system id '${systemId}'.`);
  return Number(m[1]);
}

function raceway(index: number): RacewayRaw {
  const rw = data().raceways[index];
  if (!rw) throw new Error(`Missing raceway ${index}.`);
  return rw;
}

// ── Candidate plan (mirrors runAlgaeRaceway; confirmation deferred) ─────────

export interface CandidatePlanEntry {
  readonly chronology: number;
  readonly candidates: readonly CandidateObservation[];
}

/**
 * The algae adapter accumulates events across checkpoints (family cooldowns
 * are computed against previously emitted events), so the cumulative candidate
 * set at day D is the union of everything emitted at days <= D.
 */
export function algaeCandidatePlan(systemId: string): CandidatePlanEntry[] {
  const index = racewayIndexFromSystemId(systemId);
  const rw = raceway(index);
  const doc = data();
  const allEvents: AlgaeEvidenceEvent[] = [];
  const cumulative: CandidateObservation[] = [];
  const out: CandidatePlanEntry[] = [];

  for (const day of checkpointDays(DEFAULT_ALGAE_EVIDENCE_CONFIG)) {
    const { events } = extractEvidenceAtDay(
      rw,
      doc.sharedEnvironment,
      day,
      allEvents,
      DEFAULT_ALGAE_EVIDENCE_CONFIG
    );
    for (const e of events) allEvents.push(e);
    for (const c of buildAlgaeCandidates(index, events, DEMO_NOW)) cumulative.push(c);
    out.push({ chronology: day, candidates: [...cumulative] });
  }
  return out;
}

function benchmarkPlan(systemId: string): CheckpointPlan[] {
  return algaeCandidatePlan(systemId).map((p) => ({
    chronology: p.chronology,
    candidates: p.candidates,
    confirmed: simulateHumanConfirmation(p.candidates, DEMO_NOW).map(
      (pair): ConfirmedObservation => pair.confirmed
    )
  }));
}

const PIPELINE: LabPipeline = {
  id: 'algae-v1',
  label: 'algae-v1',
  adapterVersion: 'algae-adapter-v1',
  description:
    'Fourth-domain evidence layer: biomass / nutrient / photo families kept separate, shared-environment ' +
    'notices carry zero signal delta, causal daily checkpoints on a 2-day stride.',
  policyNote: null,
  isDefault: true,
  humanRun: { available: true, reason: null },
  policy: NO_POLICY,
  run(systemId: string): PipelineRun {
    return driveCheckpoints({
      systemId,
      domain: prepareAlgaeDomain(),
      plans: benchmarkPlan(systemId),
      policy: NO_POLICY,
      now: DEMO_NOW,
      chronologyUnit: 'day',
      adapterVersion: 'algae-adapter-v1',
      policyNote: null
    });
  }
};

// ── Dataset bridge ──────────────────────────────────────────────────────────

function summary(): DatasetSummary {
  const days = checkpointDays(DEFAULT_ALGAE_EVIDENCE_CONFIG);
  return {
    id: ALGAE_DATASET_ID,
    name: 'Algae raceways',
    origin: 'builtin',
    format: 'json',
    sourcePath: 'artifacts/algae-raw-export.json (lossless extract of DATA_TEST3/algae.mat)',
    entityLabel: 'raceway',
    systemCount: data().numRaceways,
    chronologyUnit: 'day',
    chronologyStatus: `Days since ${data().baselineDate}; highly asynchronous sampling across variables.`,
    chronologyRange: { from: days[0] ?? 0, to: days[days.length - 1] ?? 0 },
    adapterStatus: 'MAPPED',
    adapterId: 'algae',
    pipelines: [
      {
        id: PIPELINE.id,
        label: PIPELINE.label,
        adapterVersion: PIPELINE.adapterVersion,
        description: PIPELINE.description,
        policyNote: PIPELINE.policyNote,
        isDefault: PIPELINE.isDefault
      }
    ],
    evaluationFields: [],
    evaluationAvailable: false,
    notes: [
      'NO phase or crash ground truth exists in this dataset. The lab does not fabricate one.',
      'Environment (irradiance, temperature) is SHARED across all three raceways; biology diverges.',
      'The derived `algae_ts` container is never read — it is non-causal display preprocessing.'
    ]
  };
}

function listSystems(): SystemSummary[] {
  const days = checkpointDays(DEFAULT_ALGAE_EVIDENCE_CONFIG);
  return data().raceways.map((rw) => {
    const counts = BIOLOGY_SERIES.reduce((n, k) => n + (rw.series[k]?.data.length ?? 0), 0);
    return {
      id: systemIdForRaceway(rw.index),
      label: `Raceway ${rw.index}`,
      sampleCount: counts,
      chronologyFrom: days[0] ?? null,
      chronologyTo: days[days.length - 1] ?? null
    };
  });
}

function inspect(): DatasetInspection {
  const doc = data();
  const rw0 = doc.raceways[0]!;
  const variables: VariableProfile[] = [];

  const seriesVar = (name: string, role: VariableProfile['role'], shared: boolean): VariableProfile => {
    const s = shared ? doc.sharedEnvironment[name] : rw0.series[name];
    const vals = (s?.data ?? []).filter((v): v is number => v !== null && Number.isFinite(v));
    return {
      name: shared ? `${name} (shared env)` : name,
      role,
      type: 'series',
      count: s?.data.length ?? 0,
      missing: (s?.data.length ?? 0) - vals.length,
      unique: new Set(vals.map((v) => v.toFixed(4))).size,
      min: vals.length ? Math.min(...vals) : null,
      max: vals.length ? Math.max(...vals) : null,
      sampleValues: vals.slice(0, 3).map((v) => String(Math.round(v * 1000) / 1000)),
      potentialChronology: false
    };
  };

  variables.push({
    name: 'raceway',
    role: 'identifier',
    type: 'number',
    count: doc.numRaceways,
    missing: 0,
    unique: doc.numRaceways,
    min: 0,
    max: doc.numRaceways - 1,
    sampleValues: doc.raceways.map((r) => String(r.index)),
    potentialChronology: false
  });
  variables.push({
    name: 'time_num',
    role: 'chronology',
    type: 'number',
    count: rw0.series['density']?.time_num.length ?? 0,
    missing: 0,
    unique: new Set(rw0.series['density']?.time_num ?? []).size,
    min: 0,
    max: Math.max(...(rw0.series['density']?.time_num ?? [0])),
    sampleValues: (rw0.series['density']?.time_num ?? []).slice(0, 3).map((v) => String(v)),
    potentialChronology: true
  });
  for (const name of Object.keys(rw0.series)) {
    variables.push(seriesVar(name, BIOLOGY_SERIES.includes(name) ? 'measurement' : 'unmapped', false));
  }
  for (const name of Object.keys(doc.sharedEnvironment)) {
    variables.push(seriesVar(name, 'condition', true));
  }

  const gaps: string[] = [];
  for (const rw of doc.raceways) {
    for (const name of BIOLOGY_SERIES) {
      const s = rw.series[name];
      if (!s) {
        gaps.push(`Raceway ${rw.index}: series '${name}' missing entirely.`);
        continue;
      }
      let maxGap = 0;
      for (let i = 1; i < s.time_num.length; i++) {
        maxGap = Math.max(maxGap, s.time_num[i]! - s.time_num[i - 1]!);
      }
      if (maxGap > 14) {
        gaps.push(`Raceway ${rw.index}: '${name}' has a ${Math.round(maxGap)}-day sampling gap.`);
      }
    }
    const dic = rw.series['DIC'];
    if (dic && dic.time_num.length > 0) {
      const last = dic.time_num[dic.time_num.length - 1]!;
      gaps.push(`Raceway ${rw.index}: 'DIC' stops at day ${Math.round(last)} (not measured for the full study).`);
    }
  }

  return {
    dataset: summary(),
    systems: listSystems(),
    variables,
    samplingNote:
      'Highly asynchronous: irradiance and temperature are sampled roughly every 5 minutes; density, ' +
      'nitrate, pH and PAM roughly every 2 days. The adapter uses causal as-of reads with a staleness ' +
      'limit — missing is never treated as zero.',
    gaps
  };
}

function rawSeries(systemId: string): RawSeriesPayload {
  const index = racewayIndexFromSystemId(systemId);
  const rw = raceway(index);
  const doc = data();
  const lastDay = checkpointDays(DEFAULT_ALGAE_EVIDENCE_CONFIG).at(-1) ?? 0;

  const series = BIOLOGY_SERIES.filter((n) => rw.series[n]).map((name) => ({
    name,
    unitNote: 'measured value',
    points: finiteUpTo(rw.series[name]!, Number.POSITIVE_INFINITY).map((p) => ({
      x: Math.round(p.t * 100) / 100,
      y: p.v
    }))
  }));

  // Environment is shared across raceways — downsample to daily means for the chart.
  for (const name of ENV_SERIES) {
    const s = doc.sharedEnvironment[name];
    if (!s) continue;
    const buckets = new Map<number, { sum: number; n: number }>();
    for (const p of finiteUpTo(s, lastDay)) {
      const day = Math.floor(p.t);
      const b = buckets.get(day) ?? { sum: 0, n: 0 };
      b.sum += p.v;
      b.n += 1;
      buckets.set(day, b);
    }
    series.push({
      name: `${name} (shared, daily mean)`,
      unitNote: 'shared environment — identical across all raceways',
      points: [...buckets.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([day, b]) => ({ x: day, y: Math.round((b.sum / b.n) * 1000) / 1000 }))
    });
  }

  return {
    datasetId: ALGAE_DATASET_ID,
    systemId,
    chronologyUnit: 'day',
    derivationNote:
      'RAW DATA. Biology series are plotted at their native (irregular) sample times. The shared ' +
      'environment traces are ~5-minute samples reduced to daily means purely so they can be drawn; ' +
      'no thresholds or rules are applied.',
    series
  };
}

function evaluation(systemId: string): EvaluationPayload {
  return {
    datasetId: ALGAE_DATASET_ID,
    systemId,
    available: false,
    unavailableReason:
      'This dataset carries NO authoritative phase, crash or health ground truth. The audit ' +
      '(artifacts/algae-dataset-audit.md) found only measured series and one operational comment. ' +
      'The Visual Lab will not fabricate a label to fill this gap.',
    banner: 'NO EVALUATION DATA EXISTS FOR THIS DATASET',
    fields: []
  };
}

export const algaeBridge: LabDatasetBridge = {
  get summary(): DatasetSummary {
    return summary();
  },
  listSystems,
  inspect,
  rawSeries,
  evaluation,
  pipeline(pipelineId: string): LabPipeline | null {
    return pipelineId === PIPELINE.id ? PIPELINE : null;
  }
};
