import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadMatFile } from '../../src/adapters/milling/matfile.js';
import type { MatStruct } from '../../src/adapters/milling/matfile.js';
import {
  extractRunFeatures,
  extractMillingEvidence,
  DEFAULT_MILLING_CONFIG
} from '../../src/adapters/milling/features.js';
import { runMillingLongitudinal } from '../../src/adapters/milling/pipeline.js';
import { prepareMillingDomain } from '../../domains/manufacturing/milling-domain.js';

/** Milestone 3 — adversarial shapes & integration through the frozen core. */

const root = loadMatFile(join(process.cwd(), 'DATA_TEST2/mill.mat'));
const allRuns = (root as Record<string, unknown>)['mill'] as MatStruct[];
const byCase = new Map<number, MatStruct[]>();
for (const r of allRuns) {
  const c = Number(r['case']);
  const l = byCase.get(c) ?? [];
  l.push(r);
  byCase.set(c, l);
}
for (const l of byCase.values()) l.sort((a, b) => Number(a['run']) - Number(b['run']));
const featsFor = (c: number) => extractRunFeatures(byCase.get(c)!);

describe('process-condition confounding (Phase 5)', () => {
  it('#x7 healthy early windows stay silent across ALL condition combos', () => {
    const gate = DEFAULT_MILLING_CONFIG.baselineRuns + 1;
    for (const [, runs] of byCase) {
      const ev = extractMillingEvidence(extractRunFeatures(runs), DEFAULT_MILLING_CONFIG, gate);
      expect(ev.events.filter((e) => e.kind.startsWith('wear'))).toHaveLength(0);
    }
  });
});

describe('adversarial evidence shapes', () => {
  it('#x8 single-channel spike never fakes coherent wear', () => {
    const runs = byCase.get(11)!.map((r, i) =>
      i === 10 ? { ...r, vib_spindle: new Array(9000).fill(1000) } : r
    );
    const ev = extractMillingEvidence(extractRunFeatures(runs));
    expect(ev.events.some((e) => e.kind === 'wear_acceleration')).toBe(false);
  });

  it('#x9 rapid deterioration escalates to acceleration tier', () => {
    const base = featsFor(2);
    const ramped = base.map((f, i) => ({
      ...f,
      smcDcMean: i >= 4 ? f.smcDcMean * 3 : f.smcDcMean,
      rms: Object.fromEntries(Object.entries(f.rms).map(([k, v]) => [k, i >= 4 ? v * (1 + i * 0.6) : v]))
    }));
    expect(extractMillingEvidence(ramped).events.some((e) => e.kind === 'wear_acceleration')).toBe(true);
  });

  it('#x10 one-run tool degrades to silence, not crash', () => {
    const r = extractMillingEvidence(extractRunFeatures([byCase.get(6)![0]]));
    expect(r.events).toHaveLength(0);
    const mrun = runMillingLongitudinal(byCase.get(6)!, 6);
    expect(mrun.checkpoints.every((c) => c.result.snapshot.phase.phaseId === 'insufficient_data')).toBe(true);
  });

  it('#x11 reordering runs cannot create phantom events', () => {
    const fwd = extractMillingEvidence(featsFor(11));
    const rev = extractMillingEvidence([...featsFor(11)].reverse());
    expect(fwd.events.map((e) => [e.run, e.kind])).toEqual(rev.events.map((e) => [e.run, e.kind]));
  });
});

describe('integration through the frozen core', () => {
  it('#x12 milling domain validates with complete provenance', () => {
    const domain = prepareMillingDomain();
    let params = 0;
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) return void node.forEach(walk);
      if (typeof node !== 'object' || node === null) return;
      const rec = node as Record<string, unknown>;
      if ('experimental' in rec && 'basis' in rec && 'modelVersion' in rec) {
        expect(rec['experimental']).toBe(true);
        params++;
      }
      Object.values(rec).forEach(walk);
    };
    walk(domain.model);
    expect(params).toBeGreaterThanOrEqual(18);
  });

  it('#x13 replay determinism + material change + decision on real case 13', () => {
    const a = runMillingLongitudinal(byCase.get(13)!, 13);
    const b = runMillingLongitudinal(byCase.get(13)!, 13);
    expect(JSON.stringify(a.checkpoints)).toBe(JSON.stringify(b.checkpoints));
    expect(a.checkpoints.some((c) => c.result.materialChanges.length > 0)).toBe(true);
    const dcp = a.checkpoints.find((c) => c.result.decisionCandidates.length > 0)!;
    const dc = dcp.result.decisionCandidates[0];
    expect(dc.snapshotId).toBe(dcp.result.snapshot.id);
    expect(dc.supportingEvidence.observationIds.length).toBeGreaterThan(0);
    const obsIds = new Set(
      dcp.result.snapshot.signals.flatMap((s) => s.contributingObservationIds)
    );
    for (const id of dc.supportingEvidence.observationIds) expect(obsIds.has(id)).toBe(true);
  });
});
