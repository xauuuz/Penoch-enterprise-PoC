/**
 * VISUAL LAB — user-added dataset bridge.
 *
 * A dataset described by a human-authored manifest can be PROFILED, INSPECTED
 * and CHARTED. It can NEVER be run through PENOCH: `pipeline()` always returns
 * null and the manifest's adapterStatus is structurally pinned to UNMAPPED.
 *
 * Ingestion is not semantic understanding. A column named `temperature` does
 * not tell PENOCH what a temperature means, which observation types it could
 * support, what impacts those would carry, or what thresholds are defensible —
 * that is a domain model, and writing one is a deliberate human act.
 */
import { isAbsolute, join } from 'node:path';
import type {
  DatasetInspection,
  DatasetManifest,
  DatasetSummary,
  EvaluationPayload,
  RawSeriesPayload,
  SystemSummary,
  VariableProfile
} from '../../shared/types.js';
import type { LabDatasetBridge, LabPipeline } from './types.js';
import { loadRows, profileFields, type Row } from '../profile.js';

export const UNMAPPED_REFUSAL =
  'This dataset has ADAPTER STATUS: UNMAPPED. Ingesting and mapping a file records what a human ' +
  'declared about its columns; it does not give PENOCH an ontology, observation types, impacts, ' +
  'signals or thresholds for that data. A domain model and an evidence adapter must be authored ' +
  'before this dataset can be run.';

function resolvePath(manifest: DatasetManifest): string {
  return isAbsolute(manifest.sourcePath) ? manifest.sourcePath : join(process.cwd(), manifest.sourcePath);
}

function rowsOf(manifest: DatasetManifest): Row[] {
  return loadRows(resolvePath(manifest), manifest.format);
}

function numeric(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const n = Number(v.trim());
    if (Number.isFinite(n)) return n;
    const t = Date.parse(v);
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

function chronologyValue(manifest: DatasetManifest, row: Row): number | null {
  const field = (manifest.timeField ?? '').trim();
  if (!field) return null;
  const raw = row[field];
  if (manifest.timeUnit === 'datetime') {
    const t = typeof raw === 'string' ? Date.parse(raw) : NaN;
    return Number.isNaN(t) ? numeric(raw) : t;
  }
  return numeric(raw);
}

/**
 * The row's system/entity id. 'column' mode reads it off the row (original
 * behavior); 'constant' mode returns the single declared id for every row —
 * so a dataset with no id column still resolves to exactly one system.
 */
function systemIdOf(manifest: DatasetManifest, row: Row): string {
  if (manifest.systemIdentity === 'constant') {
    const id = (manifest.constantSystemId ?? '').trim();
    return id.length > 0 ? id : '__unresolved_system__';
  }
  const field = (manifest.systemField ?? '').trim();
  if (!field) return '__unresolved_system__';
  const v = row[field];
  if (v === undefined || v === null || String(v).trim().length === 0) return '__unresolved_system__';
  return String(v);
}

/** Human-facing name for the identity dimension — a column name, or 'system' when constant. */
function entityLabelOf(manifest: DatasetManifest): string {
  if (manifest.systemIdentity === 'constant') return 'system';
  const f = (manifest.systemField ?? '').trim();
  return f.length > 0 ? f : 'system (unresolved)';
}

function roleOf(manifest: DatasetManifest, name: string): VariableProfile['role'] {
  if (name === manifest.systemField) return 'identifier';
  if (name === manifest.timeField) return 'chronology';
  if (manifest.evaluationOnly.includes(name)) return 'evaluation';
  if (manifest.measurements.includes(name)) return 'measurement';
  if (manifest.conditions.includes(name)) return 'condition';
  return 'unmapped';
}

export function createUserBridge(manifest: DatasetManifest): LabDatasetBridge {
  const summary = (): DatasetSummary => {
    let systemCount = 0;
    let range: { from: number; to: number } | null = null;
    let status = 'Not yet read.';
    try {
      const rows = rowsOf(manifest);
      systemCount = new Set(rows.map((r) => systemIdOf(manifest, r))).size;
      const ts = rows.map((r) => chronologyValue(manifest, r)).filter((n): n is number => n !== null);
      if (ts.length > 0) range = { from: Math.min(...ts), to: Math.max(...ts) };
      status = describeChronology(manifest, rows);
    } catch (err) {
      status = `Unreadable: ${(err as Error).message}`;
    }
    return {
      id: manifest.id,
      name: manifest.name,
      origin: 'user',
      format: manifest.format,
      sourcePath: manifest.sourcePath,
      entityLabel: entityLabelOf(manifest),
      systemCount,
      chronologyUnit: manifest.timeUnit,
      chronologyStatus: status,
      chronologyRange: range,
      adapterStatus: 'UNMAPPED',
      adapterId: null,
      pipelines: [],
      evaluationFields: [...manifest.evaluationOnly],
      evaluationAvailable: manifest.evaluationOnly.length > 0,
      notes: [
        UNMAPPED_REFUSAL,
        ...(manifest.provisional
          ? [
              'PROVISIONAL INGEST: identity/chronology/roles are not yet declared. ' +
                'Open the Adaptation tab to map fields. PENOCH run remains blocked.'
            ]
          : [])
      ]
    };
  };

  const listSystems = (): SystemSummary[] => {
    const rows = rowsOf(manifest);
    const byId = new Map<string, number[]>();
    for (const r of rows) {
      const id = systemIdOf(manifest, r);
      const t = chronologyValue(manifest, r);
      const list = byId.get(id) ?? [];
      if (t !== null) list.push(t);
      byId.set(id, list);
    }
    return [...byId.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([id, ts]) => ({
        id,
        label: manifest.systemIdentity === 'constant' || !(manifest.systemField ?? '').trim() ? id : `${manifest.systemField} ${id}`,
        sampleCount: rows.filter((r) => systemIdOf(manifest, r) === id).length,
        chronologyFrom: ts.length ? Math.min(...ts) : null,
        chronologyTo: ts.length ? Math.max(...ts) : null
      }));
  };

  const inspect = (): DatasetInspection => {
    const rows = rowsOf(manifest);
    const profiled = profileFields(rows);
    const variables: VariableProfile[] = profiled.map((f) => {
      const role = roleOf(manifest, f.name);
      const isEval = role === 'evaluation';
      return {
        name: f.name,
        role,
        type: f.type,
        count: f.count,
        missing: f.missing,
        unique: f.unique,
        min: isEval ? null : f.min,
        max: isEval ? null : f.max,
        // Evaluation values never travel on the inspection payload.
        sampleValues: isEval ? [] : f.sampleValues,
        potentialChronology: f.potentialChronology
      };
    });
    return {
      dataset: summary(),
      systems: listSystems(),
      variables,
      samplingNote: describeSampling(manifest, rows),
      gaps: findGaps(manifest, rows)
    };
  };

  const rawSeries = (systemId: string): RawSeriesPayload => {
    const rows = rowsOf(manifest).filter((r) => systemIdOf(manifest, r) === systemId);
    const plot = [...manifest.measurements, ...manifest.conditions];
    const series = plot
      .map((name) => ({
        name,
        unitNote: manifest.measurements.includes(name) ? 'declared measurement' : 'declared condition',
        points: rows
          .map((r) => ({ x: chronologyValue(manifest, r), y: numeric(r[name]) }))
          .filter((p): p is { x: number; y: number } => p.x !== null && p.y !== null)
          .sort((a, b) => a.x - b.x)
      }))
      .filter((s) => s.points.length > 0);
    return {
      datasetId: manifest.id,
      systemId,
      chronologyUnit: manifest.timeUnit,
      derivationNote:
        'RAW DATA. Values exactly as they appear in the source file, plotted against the human-declared ' +
        'chronology field. No derivation of any kind. Evaluation-only fields are excluded.',
      series
    };
  };

  const evaluation = (systemId: string): EvaluationPayload => {
    if (manifest.evaluationOnly.length === 0) {
      return {
        datasetId: manifest.id,
        systemId,
        available: false,
        unavailableReason: 'No evaluation-only fields were declared for this dataset.',
        banner: 'NO EVALUATION DATA DECLARED',
        fields: []
      };
    }
    const rows = rowsOf(manifest).filter((r) => systemIdOf(manifest, r) === systemId);
    return {
      datasetId: manifest.id,
      systemId,
      available: true,
      unavailableReason: null,
      banner: 'EVALUATION ONLY — NOT AVAILABLE TO PENOCH',
      fields: manifest.evaluationOnly.map((name) => ({
        name,
        description: `Declared evaluation-only by ${manifest.createdBy} when this dataset was mapped.`,
        points: rows
          .map((r) => ({ x: chronologyValue(manifest, r), y: numeric(r[name]) }))
          .filter((p): p is { x: number; y: number } => p.x !== null && p.y !== null)
          .sort((a, b) => a.x - b.x),
        scalar: null
      }))
    };
  };

  return {
    get summary(): DatasetSummary {
      return summary();
    },
    listSystems,
    inspect,
    rawSeries,
    evaluation,
    /** Structural refusal: an UNMAPPED dataset exposes no pipeline, ever. */
    pipeline(): LabPipeline | null {
      return null;
    }
  };
}

function describeChronology(manifest: DatasetManifest, rows: readonly Row[]): string {
  const perSystem = new Map<string, number[]>();
  for (const r of rows) {
    const id = systemIdOf(manifest, r);
    const t = chronologyValue(manifest, r);
    if (t === null) continue;
    perSystem.set(id, [...(perSystem.get(id) ?? []), t]);
  }
  let monotone = 0;
  for (const ts of perSystem.values()) {
    if (ts.every((t, i) => i === 0 || t >= ts[i - 1]!)) monotone++;
  }
  const total = perSystem.size;
  const label = entityLabelOf(manifest);
  if (total === 0) return 'No parseable chronology values.';
  if (monotone === total) return `Non-decreasing within all ${total} ${label} group(s) in file order.`;
  return `NOT ordered in ${total - monotone} of ${total} ${label} group(s) in file order.`;
}

function describeSampling(manifest: DatasetManifest, rows: readonly Row[]): string {
  const perSystem = new Map<string, number[]>();
  for (const r of rows) {
    const id = systemIdOf(manifest, r);
    const t = chronologyValue(manifest, r);
    if (t === null) continue;
    perSystem.set(id, [...(perSystem.get(id) ?? []), t]);
  }
  const deltas: number[] = [];
  for (const ts of perSystem.values()) {
    const sorted = [...ts].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) deltas.push(sorted[i]! - sorted[i - 1]!);
  }
  if (deltas.length === 0) return 'Not enough chronology values to estimate a sampling interval.';
  const sorted = [...deltas].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)]!;
  const unique = new Set(deltas.map((d) => d.toFixed(6))).size;
  const unitName = manifest.timeUnit === 'datetime' ? 'ms' : manifest.timeUnit;
  return unique === 1
    ? `Regular sampling: every ${median} ${unitName} within each ${entityLabelOf(manifest)}.`
    : `Irregular sampling: median interval ${median} ${unitName}, ${unique} distinct intervals observed.`;
}

function findGaps(manifest: DatasetManifest, rows: readonly Row[]): string[] {
  const gaps: string[] = [];
  const profiled = profileFields(rows);
  for (const f of profiled) {
    if (f.missing > 0) {
      gaps.push(`'${f.name}': ${f.missing} of ${f.count} values missing (${f.missingPct}%).`);
    }
  }
  const unmapped = profiled
    .map((f) => f.name)
    .filter((n) => roleOf(manifest, n) === 'unmapped');
  if (unmapped.length > 0) {
    gaps.push(`Columns present in the file but not mapped to any role: ${unmapped.join(', ')}.`);
  }
  return gaps;
}
