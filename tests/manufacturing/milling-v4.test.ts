import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { loadMatFile } from '../../src/adapters/milling/matfile.js';
import type { MatStruct } from '../../src/adapters/milling/matfile.js';
import {
  extractRunFeaturesV4, extractEvidenceV4, computeBaselinesV4,
  DEFAULT_MILLING_CONFIG_V4, EVIDENCE_RULE_VERSION_V4
} from '../../src/adapters/milling/featuresV4.js';
import { runMillingLongitudinalV4, buildMillingCandidatesV4 } from '../../src/adapters/milling/pipelineV4.js';
import { extractRunFeatures, extractMillingEvidence } from '../../src/adapters/milling/features.js';

const root = loadMatFile(join(process.cwd(), 'DATA_TEST2/mill.mat'));
const allRuns = (root as Record<string, unknown>)['mill'] as MatStruct[];
const byCase = new Map<number, MatStruct[]>();
for (const r of allRuns) { const c = Number(r['case']); const l = byCase.get(c) ?? []; l.push(r); byCase.set(c, l); }
for (const l of byCase.values()) l.sort((a, b) => Number(a['run']) - Number(b['run']));
const featsV4 = (c: number) => extractRunFeaturesV4(byCase.get(c)!);

describe('v4 deterministic windowing & frequency features', () => {
  it('run features are pure functions of input bytes', () => {
    const a = featsV4(13), b = featsV4(13);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a[0].perChannel.vib_spindle.rmsPer).toHaveLength(DEFAULT_MILLING_CONFIG_V4.windows);
    expect(a[0].perChannel.AE_spindle.hfPer).toHaveLength(DEFAULT_MILLING_CONFIG_V4.windows);
  });
  it('frequency-proxy family is populated across wear stages', () => {
    const f13 = featsV4(13);
    const sorted = [...f13].sort((x, y) => Number(y.run) - Number(x.run));
    const vals = [f13[0].perChannel.AE_spindle.hfMedian, sorted[0].perChannel.AE_spindle.hfMedian];
    expect(vals.every((v) => Number.isFinite(v))).toBe(true);
  });
  it('baselines come from first baselineRuns only', () => {
    const feats = featsV4(14); const base = computeBaselinesV4(feats, DEFAULT_MILLING_CONFIG_V4);
    const first3 = feats.slice(0, DEFAULT_MILLING_CONFIG_V4.baselineRuns);
    for (const ch of ['vib_spindle', 'AE_spindle'] as const) {
      const med = [first3[0].perChannel[ch].medianRMS, first3[1].perChannel[ch].medianRMS, first3[2].perChannel[ch].medianRMS].sort((a, b) => a - b)[1];
      expect(base.get(14)!.medians[ch]).toBe(med);
      expect(feats.slice(feats.length - 3).every((f) => f.perChannel[ch].medianRMS !== base.get(14)!.medians[ch])).toBe(true);
    }
  });
});

describe('v4 leakage isolation', () => {
  it('upToRun never emits evidence beyond the gate', () => {
    const feats = featsV4(13);
    for (const gate of [4, 6, 9, 12]) {
      const ev = extractEvidenceV4(feats, DEFAULT_MILLING_CONFIG_V4, gate);
      expect(ev.events.every((e) => e.run <= gate)).toBe(true);
    }
  });
  it('future-run tampering cannot create past events', () => {
    const feats = featsV4(14);
    const base = extractEvidenceV4(feats, DEFAULT_MILLING_CONFIG_V4, Number.POSITIVE_INFINITY);
    const tampered = feats.map((f) => (f.run > 10 ? { ...f, smcDcMean: f.smcDcMean * 100 } : f));
    const gate = extractEvidenceV4(tampered, DEFAULT_MILLING_CONFIG_V4, 9);
    expect(gate.events).toEqual(base.events.filter((e) => e.run <= 9));
  });
});

describe('v4 asymmetric evidence (Phase 4)', () => {
  it('case 13 severe wear surfaces a single-channel transient burst in AE', () => {
    const feats = featsV4(13); let found = false;
    for (const gate of [10, 12, 15]) {
      const ev = extractEvidenceV4(feats, DEFAULT_MILLING_CONFIG_V4, gate);
      if (ev.events.some((e) => e.kind === 'transient_burst_evidence')) { found = true; break; }
    }
    expect(found).toBe(true);
  });
  it('single-window spike is rejected (persistence required)', () => {
    const runs = byCase.get(2)!.map((r, i) => {
      if (i === 2) {
        const arr = Array.isArray(r['AE_spindle']) ? [...(r['AE_spindle'] as number[])] : [];
        const third = Math.floor(arr.length / 3);
        for (let j = 0; j < third; j++) arr[j] = (arr[j] ?? 0) * 50;
        return { ...r, AE_spindle: arr } as unknown as MatStruct;
      }
      return r;
    });
    const ev = extractEvidenceV4(extractRunFeaturesV4(runs), DEFAULT_MILLING_CONFIG_V4, Number.POSITIVE_INFINITY);
    expect(ev.events.some((e) => e.kind === 'transient_burst_evidence')).toBe(false);
  });
  it('persistent whole-run burst IS admitted', () => {
    const runs = byCase.get(2)!.map((r, i) => {
            if (i >= 4) { // AFTER the 3-run baseline
        const arr = Array.isArray(r['AE_spindle']) ? [...(r['AE_spindle'] as number[])] : [];
        const w = Math.floor(arr.length / 10);
        for (let j = 0; j < 4 * w; j++) arr[j] = (arr[j] ?? 0) * 5; // 4 persistent windows elevated
        return { ...r, AE_spindle: arr } as unknown as MatStruct;
      }
      return r;
    });
    const ev = extractEvidenceV4(extractRunFeaturesV4(runs), DEFAULT_MILLING_CONFIG_V4, Number.POSITIVE_INFINITY);
    expect(ev.events.some((e) => e.kind === 'transient_burst_evidence')).toBe(true);
  });
});

describe('v4 process-condition safety (Phase 5 regression)', () => {
  it('healthy gate run never surfaces wear-family evidence across all 16 tools', () => {
    const gate = DEFAULT_MILLING_CONFIG_V4.baselineRuns + 1;
    const forbidden = ['wear_coherent_drift', 'wear_acceleration', 'transient_burst_evidence', 'spectral_shift_evidence'];
    for (const c of Array.from(byCase.keys())) {
      const ev = extractEvidenceV4(featsV4(c), DEFAULT_MILLING_CONFIG_V4, gate);
      expect(ev.events.filter((e) => forbidden.includes(e.kind))).toHaveLength(0);
    }
  });
});

describe('v4 candidate compression & provenance', () => {
  it('dedups same run+kind into one candidate', () => {
    const feats = featsV4(13);
    const ev = extractEvidenceV4(feats, DEFAULT_MILLING_CONFIG_V4, Number.POSITIVE_INFINITY);
    const dupEvents = [...ev.events, ...ev.events];
    const cands = buildMillingCandidatesV4(13, dupEvents);
    expect(cands).toHaveLength(new Set(ev.events.map((e) => `${e.run}:${e.kind}`)).size);
  });
  it('every candidate carries provenance', () => {
    const ev = extractEvidenceV4(featsV4(13), DEFAULT_MILLING_CONFIG_V4, 15);
    for (const c of buildMillingCandidatesV4(13, ev.events)) {
      for (const ref of c.evidenceRefs) {
        expect(ref.sourceType && ref.sourceId && ref.location).toBeTruthy();
        expect(ref.metadata?.ruleVersion).toBe(EVIDENCE_RULE_VERSION_V4);
      }
    }
  });
});

describe('v4 PENOCH integration (Phase 2 determinism)', () => {
  it('full longitudinal run replays byte-identical', () => {
    const a = runMillingLongitudinalV4(byCase.get(13)!, 13);
    const b = runMillingLongitudinalV4(byCase.get(13)!, 13);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it('exports v4 version string', () => {
    expect(EVIDENCE_RULE_VERSION_V4).toBe('milling-evidence-rules-v4');
  });
});

describe('v3 regression isolation (control untouched)', () => {
  it('v3 evidence still deterministic; firstEvaluableRun=4', () => {
    const feats = extractRunFeatures(byCase.get(13)!);
    const a = extractMillingEvidence(feats); const b = extractMillingEvidence(feats);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.firstEvaluableRun).toBe(4);
  });
});

