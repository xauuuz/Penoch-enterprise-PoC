/**
 * VISUAL LAB — NASA C-MAPSS bridge (FD001–FD004).
 *
 * Wraps the EXISTING manufacturing adapter, including its leakage-safe
 * multi-regime residualization. Ground truth (end-of-life cycle, and therefore
 * RUL) is derived only inside `evaluation()` and never travels on any other
 * payload.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepareManufacturingDomain } from '../../../domains/manufacturing/cmapss-fd001-domain.js';
import { parseCmapssText, rowsForUnit, type CmapssRow } from '../../../src/adapters/manufacturing/parse.js';
import {
  DEFAULT_COHORT_CONFIG,
  extractEvidence
} from '../../../src/adapters/manufacturing/features.js';
import { buildCandidates } from '../../../src/adapters/manufacturing/candidates.js';
import { countRegimes, residualizeByRegime } from '../../../src/adapters/manufacturing/regime.js';
import {
  DEMO_NOW,
  simulateHumanConfirmation,
  systemIdFor,
  type CmapssSubsetId
} from '../../../src/adapters/manufacturing/pipeline.js';
import type { CandidateObservation } from '../../../src/penoch/types/observations.js';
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

export const CMAPSS_DATASET_ID = 'cmapss';
const SUBSETS: readonly CmapssSubsetId[] = ['FD001', 'FD002', 'FD003', 'FD004'];
/** Post-hoc only: the training files run to failure, so the last cycle is EOL. */
const EVALUATION_FIELDS = ['end_of_life_cycle', 'remaining_useful_life'];
/** Chart a readable subset of the 21 sensors; all 21 are profiled. */
const CHART_SENSORS = [2, 3, 4, 7, 8, 11, 12, 15, 20, 21];

const rowCache = new Map<CmapssSubsetId, CmapssRow[]>();

function subsetPath(subset: CmapssSubsetId): string {
  return join(process.cwd(), 'DATA_TEST', `train_${subset}.txt`);
}

export function cmapssAvailable(): boolean {
  return SUBSETS.some((s) => existsSync(subsetPath(s)));
}

function availableSubsets(): CmapssSubsetId[] {
  return SUBSETS.filter((s) => existsSync(subsetPath(s)));
}

function rows(subset: CmapssSubsetId): CmapssRow[] {
  const cached = rowCache.get(subset);
  if (cached) return cached;
  const parsed = parseCmapssText(readFileSync(subsetPath(subset), 'utf8'), `train_${subset}.txt`);
  rowCache.set(subset, parsed);
  return parsed;
}

interface SystemRef {
  readonly subset: CmapssSubsetId;
  readonly unit: number;
}

function parseSystemId(systemId: string): SystemRef {
  // Exactly the canonical form produced by the adapter's own systemIdFor().
  // A near-miss like 'cmapss-fd001-u39' is refused rather than silently driven,
  // which would stamp a non-canonical systemId onto every snapshot.
  const m = /^cmapss-(fd00[1-4])-u(\d{3})$/.exec(systemId);
  if (!m) throw new Error(`Unknown C-MAPSS system id '${systemId}'.`);
  return { subset: m[1]!.toUpperCase() as CmapssSubsetId, unit: Number(m[2]) };
}

function unitsOf(subset: CmapssSubsetId): number[] {
  return [...new Set(rows(subset).map((r) => r.unit))].sort((a, b) => a - b);
}

// ── Candidate plan (mirrors runLongitudinal exactly, confirmation deferred) ──

export interface CandidatePlanEntry {
  readonly chronology: number;
  readonly candidates: readonly CandidateObservation[];
}

export function cmapssCandidatePlan(systemId: string): CandidatePlanEntry[] {
  const { subset, unit } = parseSystemId(systemId);
  const engineRows = rowsForUnit(rows(subset), unit);
  if (engineRows.length === 0) throw new Error(`No rows for ${systemId}.`);
  for (let i = 1; i < engineRows.length; i++) {
    if (engineRows[i]!.cycle !== engineRows[i - 1]!.cycle + 1) {
      throw new Error(
        `Chronology violation in ${systemId}: cycle ${engineRows[i]!.cycle} after ${engineRows[i - 1]!.cycle}.`
      );
    }
  }
  const residualized = countRegimes(engineRows) >= 2;
  const lastCycle = engineRows[engineRows.length - 1]!.cycle;
  const cfg = DEFAULT_COHORT_CONFIG;
  const sourceFile = `DATA_TEST/train_${subset}.txt`;
  const out: CandidatePlanEntry[] = [];

  for (let n = cfg.baseCycles + cfg.window; n <= lastCycle; n += cfg.stride) {
    const gated = engineRows.filter((r) => r.cycle <= n);
    const seriesForEvidence = residualized ? residualizeByRegime(gated) : gated;
    const evidence = extractEvidence(seriesForEvidence, cfg, n);
    const candidates = buildCandidates(unit, evidence.events, DEMO_NOW, sourceFile).map((c) => ({
      ...c,
      systemId
    }));
    out.push({ chronology: n, candidates });
  }
  return out;
}

function benchmarkPlan(systemId: string): CheckpointPlan[] {
  return cmapssCandidatePlan(systemId).map((p) => ({
    chronology: p.chronology,
    candidates: p.candidates,
    confirmed: simulateHumanConfirmation(p.candidates, DEMO_NOW).map((pair) => pair.confirmed)
  }));
}

const PIPELINE: LabPipeline = {
  id: 'cmapss-cohort-v1',
  label: 'robustness pipeline (FD001–FD004)',
  adapterVersion: 'mfg-adapter-v1',
  description:
    'The frozen DEFAULT_COHORT_CONFIG evidence layer used for the FD001->FD004 robustness experiment, ' +
    'including leakage-safe multi-regime residualization (identity on single-regime units).',
  policyNote: null,
  isDefault: true,
  humanRun: { available: true, reason: null },
  policy: NO_POLICY,
  run(systemId: string): PipelineRun {
    return driveCheckpoints({
      systemId,
      domain: prepareManufacturingDomain(),
      plans: benchmarkPlan(systemId),
      policy: NO_POLICY,
      now: DEMO_NOW,
      chronologyUnit: 'cycle',
      adapterVersion: 'mfg-adapter-v1',
      policyNote: null
    });
  }
};

// ── Dataset bridge ──────────────────────────────────────────────────────────

function summary(): DatasetSummary {
  const subsets = availableSubsets();
  let systemCount = 0;
  let maxCycle = 0;
  for (const s of subsets) {
    systemCount += unitsOf(s).length;
    for (const r of rows(s)) if (r.cycle > maxCycle) maxCycle = r.cycle;
  }
  return {
    id: CMAPSS_DATASET_ID,
    name: 'NASA C-MAPSS',
    origin: 'builtin',
    format: 'text',
    sourcePath: `DATA_TEST/train_{${subsets.join(',')}}.txt`,
    entityLabel: 'unit',
    systemCount,
    chronologyUnit: 'cycle',
    chronologyStatus: 'Strictly ascending, +1 per row within each unit (asserted by the parser).',
    chronologyRange: { from: 1, to: maxCycle },
    adapterStatus: 'MAPPED',
    adapterId: 'manufacturing',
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
    evaluationFields: EVALUATION_FIELDS,
    evaluationAvailable: true,
    notes: [
      `Subsets present: ${subsets.join(', ')}. FD002/FD004 carry 6 operating conditions and are residualized.`,
      'Training units run to failure, so end-of-life is the last recorded cycle — a POST-HOC fact.'
    ]
  };
}

function listSystems(): SystemSummary[] {
  const out: SystemSummary[] = [];
  for (const subset of availableSubsets()) {
    const all = rows(subset);
    for (const unit of unitsOf(subset)) {
      const unitRows = all.filter((r) => r.unit === unit);
      out.push({
        id: systemIdFor(unit, subset),
        label: `${subset} unit ${unit}`,
        sampleCount: unitRows.length,
        chronologyFrom: 1,
        chronologyTo: unitRows.length
      });
    }
  }
  return out;
}

function inspect(): DatasetInspection {
  const subsets = availableSubsets();
  const sample = subsets.length ? rows(subsets[0]!) : [];
  const variables: VariableProfile[] = [
    {
      name: 'unit',
      role: 'identifier',
      type: 'number',
      count: sample.length,
      missing: 0,
      unique: new Set(sample.map((r) => r.unit)).size,
      min: 1,
      max: sample.length ? Math.max(...sample.map((r) => r.unit)) : null,
      sampleValues: ['1', '2', '3'],
      potentialChronology: false
    },
    {
      name: 'cycle',
      role: 'chronology',
      type: 'number',
      count: sample.length,
      missing: 0,
      unique: new Set(sample.map((r) => r.cycle)).size,
      min: 1,
      max: sample.length ? Math.max(...sample.map((r) => r.cycle)) : null,
      sampleValues: ['1', '2', '3'],
      potentialChronology: true
    }
  ];
  for (let i = 0; i < 3; i++) {
    const vals = sample.map((r) => r.settings[i]!).filter((n) => Number.isFinite(n));
    variables.push({
      name: `setting_${i + 1}`,
      role: 'condition',
      type: 'number',
      count: sample.length,
      missing: sample.length - vals.length,
      unique: new Set(vals.map((v) => v.toFixed(4))).size,
      min: vals.length ? Math.min(...vals) : null,
      max: vals.length ? Math.max(...vals) : null,
      sampleValues: vals.slice(0, 3).map((v) => String(v)),
      potentialChronology: false
    });
  }
  for (let s = 0; s < 21; s++) {
    const vals = sample.map((r) => r.sensors[s]!).filter((n) => Number.isFinite(n));
    variables.push({
      name: `s${s + 1}`,
      role: 'measurement',
      type: 'number',
      count: sample.length,
      missing: sample.length - vals.length,
      unique: new Set(vals.map((v) => v.toFixed(4))).size,
      min: vals.length ? Math.min(...vals) : null,
      max: vals.length ? Math.max(...vals) : null,
      sampleValues: vals.slice(0, 3).map((v) => String(v)),
      potentialChronology: false
    });
  }
  for (const name of EVALUATION_FIELDS) {
    variables.push({
      name,
      role: 'evaluation',
      type: 'number',
      count: sample.length,
      missing: 0,
      unique: 0,
      min: null,
      max: null,
      sampleValues: [],
      potentialChronology: false
    });
  }

  const gaps: string[] = [];
  const flatSensors = new Set<string>();
  for (let s = 0; s < 21; s++) {
    const vals = sample.map((r) => r.sensors[s]!);
    if (new Set(vals.map((v) => v.toFixed(6))).size === 1) flatSensors.add(`s${s + 1}`);
  }
  if (flatSensors.size > 0) {
    gaps.push(`Constant sensors in ${subsets[0]}: ${[...flatSensors].join(', ')} (no variance across the subset).`);
  }

  return {
    dataset: summary(),
    systems: listSystems(),
    variables,
    samplingNote:
      'One row per operational cycle per unit. Cycles are unit-relative counters, not wall-clock time; ' +
      'the parser rejects any gap or duplicate.',
    gaps
  };
}

function rawSeries(systemId: string): RawSeriesPayload {
  const { subset, unit } = parseSystemId(systemId);
  const unitRows = rowsForUnit(rows(subset), unit);
  const series = CHART_SENSORS.map((s) => ({
    name: `s${s}`,
    unitNote: 'raw sensor reading',
    points: unitRows.map((r) => ({ x: r.cycle, y: r.sensors[s - 1]! }))
  })).filter((s) => new Set(s.points.map((p) => p.y.toFixed(6))).size > 1);
  series.push({
    name: 'setting_1',
    unitNote: 'operational setting',
    points: unitRows.map((r) => ({ x: r.cycle, y: r.settings[0]! }))
  });
  return {
    datasetId: CMAPSS_DATASET_ID,
    systemId,
    chronologyUnit: 'cycle',
    derivationNote:
      'RAW DATA. Sensor values exactly as recorded in the training file. Constant-value sensors are hidden. ' +
      'This chart shows pre-residualization values — the adapter residualizes multi-regime units internally.',
    series
  };
}

function evaluation(systemId: string): EvaluationPayload {
  const { subset, unit } = parseSystemId(systemId);
  const unitRows = rowsForUnit(rows(subset), unit);
  const eol = unitRows.length ? unitRows[unitRows.length - 1]!.cycle : 0;
  return {
    datasetId: CMAPSS_DATASET_ID,
    systemId,
    available: eol > 0,
    unavailableReason: eol > 0 ? null : 'No rows for this unit.',
    banner: 'EVALUATION ONLY — NOT AVAILABLE TO PENOCH',
    fields: [
      {
        name: 'end_of_life_cycle',
        description:
          'The last recorded cycle for this unit. C-MAPSS training units run to failure, so this is the ' +
          'failure cycle — knowable only after the fact.',
        points: [],
        scalar: eol
      },
      {
        name: 'remaining_useful_life',
        description:
          'Cycles remaining until end of life, computed post-hoc as (end_of_life_cycle - cycle). No adapter ' +
          'in this repository reads RUL.',
        points: unitRows.map((r) => ({ x: r.cycle, y: eol - r.cycle })),
        scalar: null
      }
    ]
  };
}

export const cmapssBridge: LabDatasetBridge = {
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
