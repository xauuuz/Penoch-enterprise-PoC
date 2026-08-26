import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCmapssText, rowsForUnit } from '../../src/adapters/manufacturing/parse.js';
import {
  runLongitudinal,
  selectEngines,
  simulateHumanConfirmation,
  DEMO_NOW
} from '../../src/adapters/manufacturing/pipeline.js';
import { buildCandidates } from '../../src/adapters/manufacturing/candidates.js';
import {
  DEFAULT_COHORT_CONFIG,
  extractEvidence
} from '../../src/adapters/manufacturing/features.js';
import {
  MANUFACTURING_DOMAIN,
  MANUFACTURING_DOMAIN_VERSION,
  prepareManufacturingDomain
} from '../../domains/manufacturing/cmapss-fd001-domain.js';
import { validateDomainModel } from '../../src/penoch/domain/validate.js';
import { computeState } from '../../src/penoch/core/engine.js';

/** Milestone 2 — manufacturing DomainModel through the frozen core (items 8–11). */

const rows = parseCmapssText(
  readFileSync(join(process.cwd(), 'DATA_TEST/train_FD001.txt'), 'utf8'),
  'train_FD001.txt'
);
const sel = selectEngines(rows);
const u69run = runLongitudinal(rows, sel.longestUnit);

describe('manufacturing DomainModel', () => {
  it('#m9 validates, carries full provenance, and is hash-stable', () => {
    const domain = prepareManufacturingDomain();
    expect(domain.model.version).toBe(MANUFACTURING_DOMAIN_VERSION);
    expect(domain.hash).toBe(prepareManufacturingDomain().hash);

    const walk = (node: unknown): number => {
      if (Array.isArray(node)) return node.reduce<number>((s, x) => s + walk(x), 0);
      if (typeof node !== 'object' || node === null) return 0;
      const rec = node as Record<string, unknown>;
      let count = 0;
      if ('experimental' in rec && 'basis' in rec && 'modelVersion' in rec) {
        expect(rec['experimental']).toBe(true);
        expect(String(rec['basis']).length).toBeGreaterThan(20);
        expect(rec['modelVersion']).toBe(MANUFACTURING_DOMAIN_VERSION);
        count++;
      }
      for (const v of Object.values(rec)) count += walk(v);
      return count;
    };
    expect(walk(MANUFACTURING_DOMAIN)).toBeGreaterThanOrEqual(12);

    const bad = structuredClone(MANUFACTURING_DOMAIN) as unknown as Record<string, unknown>;
    const obsTypes = bad['observationTypes'] as Array<Record<string, unknown>>;
    (obsTypes[0]['impacts'] as Array<Record<string, unknown>>)[0]['delta'] = -8;
    const verdict = validateDomainModel(bad);
    expect(verdict.ok).toBe(false);
    expect(verdict.errors.some((e) => e.code === 'PARAM_NOT_OBJECT')).toBe(true);
  });
});

describe('deterministic computation through the frozen core', () => {
  it('#m10 signal/metric values reproduce identically across runs', () => {
    const core = (unit: number) =>
      runLongitudinal(rows, unit).checkpoints.map((c) => ({
        cycle: c.cycle,
        signals: c.result.snapshot.signals.map((s) => s.value),
        metrics: c.result.snapshot.metrics.map((m) => m.value),
        obsHash: c.result.snapshot.observationSetHash
      }));
    expect(JSON.stringify(core(sel.medianUnit))).toBe(JSON.stringify(core(sel.medianUnit)));
  });

  it('#m11 snapshots chain compatibly; forged engines are refused', () => {
    const cps = u69run.checkpoints;
    const domain = prepareManufacturingDomain();
    expect(cps[0].result.snapshot.previousSnapshotId).toBeNull();
    for (let i = 1; i < cps.length; i++) {
      expect(cps[i].result.snapshot.previousSnapshotId).toBe(cps[i - 1].result.snapshot.id);
      expect(cps[i].result.snapshot.domainModelHash).toBe(domain.hash);
      expect(cps[i].result.snapshot.direction.compatible).toBe(true);
    }
    expect(cps[0].result.snapshot.direction.incompatibilityReasons).toEqual(['NO_PREVIOUS_SNAPSHOT']);

    // Forged engine version blocks comparison with REAL manufacturing data:
    const forgedPrev = { ...cps[3].result.snapshot, engineVersion: '0.0.9' };
    const atCycle = cps[4].cycle;
    const events = extractEvidence(
      rowsForUnit(rows, sel.longestUnit),
      DEFAULT_COHORT_CONFIG,
      atCycle
    ).events;
    const confirmed = simulateHumanConfirmation(
      buildCandidates(sel.longestUnit, events, DEMO_NOW)
    ).map((p) => p.confirmed);
    const r = computeState({
      systemId: u69run.systemId,
      domain,
      confirmedObservations: confirmed,
      previousSnapshot: forgedPrev,
      now: DEMO_NOW,
      generateId: () => 'snapshot_forge'
    });
    expect(r.snapshot.direction.value).toBe('UNKNOWN');
    expect(r.snapshot.direction.incompatibilityReasons[0]).toContain('ENGINE_VERSION_MISMATCH');
    expect(r.materialChanges).toEqual([]); // suppression holds on real data too
  });
});
