/**
 * VISUAL LAB — local persistence.
 *
 * Deliberately the simplest safe mechanism for a local single-user tool:
 * append-only JSONL for review logs, one JSON file per dataset manifest.
 * No database, no migrations, no schema server. Everything lives under
 * `visual-console/data/` and is git-ignored — raw datasets stay where they are.
 */
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import type {
  DatasetManifest,
  DecisionReviewRecord,
  EvidenceReviewRecord
} from '../shared/types.js';

export interface RevealRecord {
  readonly datasetId: string;
  readonly systemId: string;
  readonly actor: string;
  readonly at: string;
}

export interface LabStore {
  readonly root: string;
  listManifests(): DatasetManifest[];
  readManifest(id: string): DatasetManifest | null;
  writeManifest(manifest: DatasetManifest): void;
  appendEvidenceReview(record: EvidenceReviewRecord): void;
  listEvidenceReviews(): EvidenceReviewRecord[];
  appendDecisionReview(record: DecisionReviewRecord): void;
  listDecisionReviews(): DecisionReviewRecord[];
  recordReveal(record: RevealRecord): void;
  /** Server-authoritative: has evaluation data been revealed for this system? */
  isRevealed(datasetId: string, systemId: string): boolean;
}

function ensureDir(path: string): void {
  if (!existsSync(path)) mkdirSync(path, { recursive: true });
}

function readJsonl<T>(path: string): T[] {
  if (!existsSync(path)) return [];
  const out: T[] = [];
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    try {
      out.push(JSON.parse(trimmed) as T);
    } catch {
      // A corrupt line is skipped rather than crashing the lab; the file is
      // append-only so a partial write can only ever affect the last line.
    }
  }
  return out;
}

export function createStore(root: string): LabStore {
  const manifestDir = join(root, 'manifests');
  const evidencePath = join(root, 'evidence-reviews.jsonl');
  const decisionPath = join(root, 'decision-reviews.jsonl');
  const revealPath = join(root, 'evaluation-reveals.jsonl');

  ensureDir(root);
  ensureDir(manifestDir);

  const append = (path: string, value: unknown): void => {
    ensureDir(root);
    appendFileSync(path, `${JSON.stringify(value)}\n`, 'utf8');
  };

  return {
    root,

    listManifests(): DatasetManifest[] {
      ensureDir(manifestDir);
      return readdirSync(manifestDir)
        .filter((f) => f.endsWith('.json'))
        .map((f) => {
          try {
            return JSON.parse(readFileSync(join(manifestDir, f), 'utf8')) as DatasetManifest;
          } catch {
            return null;
          }
        })
        .filter((m): m is DatasetManifest => m !== null)
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    },

    readManifest(id: string): DatasetManifest | null {
      const path = join(manifestDir, `${id}.json`);
      if (!existsSync(path)) return null;
      try {
        return JSON.parse(readFileSync(path, 'utf8')) as DatasetManifest;
      } catch {
        return null;
      }
    },

    writeManifest(manifest: DatasetManifest): void {
      ensureDir(manifestDir);
      writeFileSync(join(manifestDir, `${manifest.id}.json`), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    },

    appendEvidenceReview(record: EvidenceReviewRecord): void {
      append(evidencePath, record);
    },

    listEvidenceReviews(): EvidenceReviewRecord[] {
      return readJsonl<EvidenceReviewRecord>(evidencePath);
    },

    appendDecisionReview(record: DecisionReviewRecord): void {
      append(decisionPath, record);
    },

    listDecisionReviews(): DecisionReviewRecord[] {
      return readJsonl<DecisionReviewRecord>(decisionPath);
    },

    recordReveal(record: RevealRecord): void {
      append(revealPath, record);
    },

    isRevealed(datasetId: string, systemId: string): boolean {
      return readJsonl<RevealRecord>(revealPath).some(
        (r) => r.datasetId === datasetId && r.systemId === systemId
      );
    }
  };
}

/**
 * Latest judgment wins per (dataset, system, pipeline, checkpoint, observation).
 * The full history stays on disk — this is only the current-state projection
 * the UI and the Human-Run replay read.
 */
export function latestEvidenceJudgments(
  records: readonly EvidenceReviewRecord[],
  datasetId: string,
  systemId: string,
  pipelineId: string
): Map<string, EvidenceReviewRecord> {
  const out = new Map<string, EvidenceReviewRecord>();
  for (const r of records) {
    if (r.datasetId !== datasetId || r.systemId !== systemId || r.pipelineId !== pipelineId) continue;
    const existing = out.get(r.observationId);
    if (!existing || existing.at <= r.at) out.set(r.observationId, r);
  }
  return out;
}
