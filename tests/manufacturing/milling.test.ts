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
import { buildMillingCandidates, simulateHumanConfirmation } from '../../src/adapters/milling/pipeline.js';

/** Milestone 3 — milling parsing, determinism, leakage, candidates. */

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

describe('mill.mat parsing & structure', () => {
  it('#x1 parses the real MATLAB file into 167 runs across 16 cases', () => {
    expect(allRuns.length).toBe(167);
    expect(byCase.size).toBe(16);
    expect(typeof allRuns[0]['vib_spindle']).toBe('object');
  });

  it('#x2 garbage channel payload becomes NaN feature, never evidence', () => {
    const bad = { ...allRuns[0], vib_spindle: 'not-an-array' };
    const feats = extractRunFeatures([bad]);
    expect(Number.isNaN(feats[0].rms['vib_spindle'])).toBe(true);
    const ev = extractMillingEvidence(feats);
    expect(ev.events.filter((e) => e.kind.startsWith('wear'))).toHaveLength(0);
  });
});

describe('determinism & target-leakage isolation', () => {
  it('#x3 extraction is byte-deterministic', () => {
    const f = featsFor(13);
    expect(JSON.stringify(extractMillingEvidence(f))).toBe(JSON.stringify(extractMillingEvidence(f)));
  });

  it('#x4 state after run N is invariant to future runs and to VB labels', () => {
    const cfg = DEFAULT_MILLING_CONFIG;
    const f13 = featsFor(13);
    const trunc = extractMillingEvidence(f13, cfg, 12);
    const fullPrefix = extractMillingEvidence(f13, cfg).events.filter((e) => e.run <= 12);
    expect(trunc.events.map((e) => [e.run, e.kind])).toEqual(fullPrefix.map((e) => [e.run, e.kind]));

    const tampered = f13.map((f) =>
      f.run > 12
        ? { ...f, smcDcMean: f.smcDcMean * 7, rms: Object.fromEntries(Object.entries(f.rms).map(([k, v]) => [k, v * 5])) }
        : f
    );
    expect(JSON.stringify(extractMillingEvidence(tampered, cfg, 12))).toBe(JSON.stringify(trunc));
    expect('VB' in (f13[0] as unknown as Record<string, unknown>)).toBe(false); // labels never enter features
  });
});

describe('candidates, provenance & human boundary', () => {
  it('#x5 candidates are sparse, interpretable, fully provenanced', () => {
    const cands = buildMillingCandidates(13, extractMillingEvidence(featsFor(13)).events);
    expect(cands.length).toBeGreaterThan(0);
    expect(cands.length).toBeLessThan(featsFor(13).length);
    for (const c of cands) {
      expect(c.status).toBe('PENDING');
      expect(c.type).toMatch(/^(wear_coherent_drift|wear_acceleration|efficiency_drift|process_instability)$/);
      expect(c.statement.length).toBeGreaterThan(40);
      const md = c.evidenceRefs[0].metadata as Record<string, unknown>;
      for (const k of ['ruleVersion', 'caseId', 'run', 'kChannels', 'medianRatio', 'ratiosByChannel']) {
        expect(md).toHaveProperty(k);
      }
      expect(String(c.evidenceRefs[0].location)).toMatch(/^case=\d+;run=\d+$/);
    }
  });

  it('#x6 explicit simulated confirmation through the real Layer C factory', () => {
    const cands = buildMillingCandidates(13, extractMillingEvidence(featsFor(13)).events).slice(0, 3);
    expect(cands.every((c) => c.status === 'PENDING')).toBe(true);
    const confirmed = simulateHumanConfirmation(cands);
    expect(confirmed).toHaveLength(3);
    expect(confirmed[0].kind).toBe('penoch.confirmed-observation');
    expect(confirmed[0].confirmedBy).toContain('AUTO-CONFIRMED FOR DEMONSTRATION');
  });
});
