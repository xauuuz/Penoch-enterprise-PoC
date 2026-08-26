import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  parseCmapssText,
  rowsForUnit,
  engineLifetimes,
  CmapssParseError,
  type CmapssRow
} from '../../src/adapters/manufacturing/parse.js';
import {
  DEFAULT_COHORT_CONFIG,
  extractEvidence,
  computeBaseline
} from '../../src/adapters/manufacturing/features.js';
import {
  runLongitudinal,
  selectEngines,
  simulateHumanConfirmation,
  DEMO_NOW
} from '../../src/adapters/manufacturing/pipeline.js';

/** Milestone 2 — adapter-layer behaviour (spec Phase 13 items 1–7, 17). */

const REAL_TRAIN = (): string => readFileSync(join(process.cwd(), 'DATA_TEST/train_FD001.txt'), 'utf8');

describe('C-MAPSS parsing', () => {
  it('#m1 parses the real supplied train file cleanly', () => {
    const rows = parseCmapssText(REAL_TRAIN(), 'train_FD001.txt');
    expect(rows.length).toBe(20631);
    expect(engineLifetimes(rows).size).toBe(100);
    expect(rows[0]).toMatchObject({ unit: 1, cycle: 1 });
  });

  it('#m2 rejects malformed input with precise errors', () => {
    const good = Array.from({ length: 3 }, (_, i) =>
      Array.from({ length: 26 }, (_, c) => (c === 0 ? 1 : c === 1 ? i + 1 : 5)).join(' ')
    ).join('\n');

    expect(() => parseCmapssText('1 2 3\n', 'x')).toThrow(CmapssParseError);
    expect(() => parseCmapssText(`${good}\n${Array(26).fill('NaN').join(' ')}`, 'x')).toThrow(/not a finite number/);
    expect(() => parseCmapssText(`${good}\n${good}`, 'x')).toThrow(/duplicate \(unit,cycle\)/);
    const jump = Array.from({ length: 26 }, (_, c) => (c === 0 ? 1 : c === 1 ? 9 : 5)).join(' ');
    expect(() => parseCmapssText(`${good}\n${jump}`, 'x')).toThrow(/does not follow cycle/);
    expect(() => parseCmapssText('   \n', 'x')).toThrow(/no data rows/);
  });
});

describe('deterministic preprocessing & features', () => {
  const rows = parseCmapssText(REAL_TRAIN(), 'train_FD001.txt');
  const u69 = rowsForUnit(rows, 69);

  it('#m3 feature extraction is deterministic (deep-equal runs)', () => {
    expect(JSON.stringify(extractEvidence(u69))).toBe(JSON.stringify(extractEvidence(u69)));
  });

  it('#m4 leakage isolation: knowledge at cycle N ignores everything after N', () => {
    const cfg = DEFAULT_COHORT_CONFIG;
    const truncated = extractEvidence(u69, cfg, 255);
    const full = extractEvidence(u69, cfg);
    const fullPrefix = full.events.filter((e) => e.cycle <= 255);
    expect(truncated.events.map((e) => e.cycle)).toEqual(fullPrefix.map((e) => e.cycle));
    expect(JSON.stringify(truncated)).toBe(
      JSON.stringify({
        events: fullPrefix,
        trace: full.trace.filter((t) => t.cycle <= 255),
        firstEvaluableCycle: full.firstEvaluableCycle,
        lastCycle: 255
      })
    );
    // Tampering with FUTURE rows must not change knowledge at 255:
    const tampered = u69.map((r) =>
      r.cycle > 260 ? { ...r, sensors: r.sensors.map((v) => v * 3 + 1000) } : r
    );
    expect(JSON.stringify(extractEvidence(tampered, cfg, 255))).toBe(JSON.stringify(truncated));
  });

  it('#m5 baselines honour their window; dead sensors are excluded from the cohort', () => {
    const b20 = computeBaseline(u69, 20);
    const b200 = computeBaseline(u69, 200);
    expect(b20.get('s11')!.sigma).toBeGreaterThan(0);
    expect(b20.get('s11')).not.toEqual(b200.get('s11')); // window actually matters
    // Dead sensors (s1, s5, ...) are absent from the baseline map entirely —
    // that exclusion is exactly how "unusable as evidence" is represented:
    expect(b20.has('s1')).toBe(false);
    expect(b20.has('s11')).toBe(true);
  });
});

describe('candidate generation, provenance & human boundary', () => {
  const rows = parseCmapssText(REAL_TRAIN(), 'train_FD001.txt');
  const sel = selectEngines(rows);
  const mkRun = (): ReturnType<typeof runLongitudinal> => runLongitudinal(rows, sel.longestUnit);

  it('#m6 generates interpretable candidates with complete provenance', () => {
    const allCandidates = mkRun().checkpoints.flatMap((c) => c.newCandidates);
    expect(allCandidates.length).toBeGreaterThanOrEqual(5);
    for (const cand of allCandidates) {
      expect(cand.status).toBe('PENDING'); // never pre-confirmed
      expect(cand.type).toMatch(/^sensor_cohort_(drift|acceleration)$/);
      expect(cand.statement).toMatch(/Persistent deterioration detected across \d+\/12 .*cycles \d+-\d+/);
      const ref = cand.evidenceRefs[0];
      expect(ref.sourceType).toBe('cmapss-train-text');
      expect(ref.location).toMatch(/^unit=\d+;cycles=\d+-\d+$/);
      const md = ref.metadata as Record<string, unknown>;
      for (const key of ['ruleVersion', 'engineUnit', 'cycleWindowStart', 'cycleWindowEnd', 'kSensors', 'medZ', 'worstSensor', 'worstZ', 'zBySensor', 'cohortRising', 'cohortFalling']) {
        expect(md).toHaveProperty(key);
      }
      expect(Object.keys(md['zBySensor'] as object)).toHaveLength(12);
    }
    expect(new Set(allCandidates.map((c) => c.type)).size).toBe(2); // both tiers occur
  });

  it('#m7 human confirmation boundary is mandatory and explicit', () => {
    const first = mkRun().checkpoints.flatMap((c) => c.newCandidates).slice(0, 2);
    expect(first.every((c) => c.status === 'PENDING')).toBe(true);

    for (const p of simulateHumanConfirmation(first, DEMO_NOW)) {
      expect(p.candidate.status).toBe('CONFIRMED');
      expect(p.confirmed.kind).toBe('penoch.confirmed-observation');
      expect(p.confirmed.originalCandidateId).toBe(p.candidate.id);
      expect(p.confirmed.confirmedBy).toContain('AUTO-CONFIRMED FOR DEMONSTRATION');
    }
  });

  it('#m8 longitudinal runs are reproducible byte-for-byte', () => {
    expect(JSON.stringify(mkRun().checkpoints)).toBe(JSON.stringify(mkRun().checkpoints));
  });
});
