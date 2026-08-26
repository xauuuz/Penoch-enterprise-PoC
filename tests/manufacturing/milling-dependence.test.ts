import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { prepareMillingDomain, WEAR_SIGNAL_ID, STABILITY_SIGNAL_ID } from '../../domains/manufacturing/milling-domain.js';
import { confirmCandidate } from '../../src/penoch/observations/confirmation.js';
import type { CandidateObservation, ConfirmedObservation } from '../../src/penoch/types/observations.js';
import { computeState } from '../../src/penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../src/penoch/core/ids.js';
import {
  applyWearDependencePolicy,
  effectiveWearContribution,
  DEPENDENCE_POLICY_ID,
  DEMO_NOW
} from '../../src/adapters/milling/pipelineV4Dependence.js';

const domain = prepareMillingDomain();
const NOW = DEMO_NOW;
const SYSTEM = 'milling-case-99';

function mkWearCandidate(
  type: string,
  run: number,
  confidence: 'HIGH' | 'MEDIUM' | 'LOW',
  suffix: string
): ConfirmedObservation {
  const cand: CandidateObservation = {
    id: `cand_dep_r${run}_${suffix}`,
    systemId: SYSTEM,
    type,
    statement: `Synthetic ${type} run ${run}`,
    polarity: 'NEGATIVE',
    confidence,
    evidenceRefs: [{
      id: `ev_dep_r${run}_${suffix}`,
      sourceType: 'test',
      sourceId: 'synthetic',
      location: `case=99;run=${run};kind=${type}`,
      timestamp: NOW,
      metadata: { run, caseId: 99, ruleVersion: 'test' }
    }],
    createdAt: NOW,
    adapterVersion: 'test-dep',
    status: 'PENDING'
  };
  return confirmCandidate(cand, { confirmedBy: 'test', confirmedAt: NOW }).confirmed;
}

function wearOf(result: ReturnType<typeof computeState>): number {
  return result.snapshot.signals.find((s) => s.signalId === WEAR_SIGNAL_ID)!.value;
}
function stabilityOf(result: ReturnType<typeof computeState>): number {
  return result.snapshot.signals.find((s) => s.signalId === STABILITY_SIGNAL_ID)!.value;
}

function normPath(p: string): string {
  return p.replace(/\\/g, '/').toLowerCase();
}

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walkFiles(p));
    else out.push(p);
  }
  return out;
}

describe('milling dependence policy wear-strongest-per-run-v1', () => {
  it('same-run wear evidence cannot stack fully — only strongest effective contribution remains', () => {
    const coherent = mkWearCandidate('wear_coherent_drift', 8, 'MEDIUM', 'coh');
    const spectral = mkWearCandidate('spectral_shift_evidence', 8, 'MEDIUM', 'spe');
    const transient = mkWearCandidate('transient_burst_evidence', 8, 'HIGH', 'tra');

    const stacked = [coherent, spectral, transient];
    expect(effectiveWearContribution(coherent, domain)).toBe(6);
    expect(effectiveWearContribution(spectral, domain)).toBe(7.2);
    expect(effectiveWearContribution(transient, domain)).toBe(12);
    expect(6 + 7.2 + 12).toBeCloseTo(25.2, 5);

    const filtered = applyWearDependencePolicy(stacked, domain);
    expect(filtered.policyId).toBe(DEPENDENCE_POLICY_ID);
    expect(filtered.engineObservations).toHaveLength(1);
    expect(filtered.engineObservations[0].type).toBe('transient_burst_evidence');
    expect(filtered.suppressed).toHaveLength(2);

    const full = computeState({
      systemId: SYSTEM, domain, confirmedObservations: stacked, now: NOW,
      generateId: createSequentialIdGenerator('s', 1)
    });
    const dep = computeState({
      systemId: SYSTEM, domain, confirmedObservations: filtered.engineObservations, now: NOW,
      generateId: createSequentialIdGenerator('s', 1)
    });
    expect(wearOf(full)).toBeCloseTo(25.2, 4);
    expect(wearOf(dep)).toBeCloseTo(12, 4);
    expect(wearOf(dep)).toBeLessThan(wearOf(full));
  });

  it('different-run wear evidence still accumulates', () => {
    const r5 = mkWearCandidate('transient_burst_evidence', 5, 'HIGH', 'r5');
    const r6 = mkWearCandidate('transient_burst_evidence', 6, 'HIGH', 'r6');
    const r7 = mkWearCandidate('spectral_shift_evidence', 7, 'MEDIUM', 'r7');

    const filtered = applyWearDependencePolicy([r5, r6, r7], domain);
    expect(filtered.engineObservations).toHaveLength(3);
    expect(filtered.suppressed).toHaveLength(0);

    const result = computeState({
      systemId: SYSTEM, domain,
      confirmedObservations: filtered.engineObservations, now: NOW,
      generateId: createSequentialIdGenerator('s', 1)
    });
    expect(wearOf(result)).toBeCloseTo(31.2, 4);
  });

  it('process_instability still affects stability independently of wear suppression', () => {
    const wearA = mkWearCandidate('transient_burst_evidence', 8, 'HIGH', 'tra');
    const wearB = mkWearCandidate('spectral_shift_evidence', 8, 'MEDIUM', 'spe');
    const instability = mkWearCandidate('process_instability', 8, 'MEDIUM', 'ins');

    const filtered = applyWearDependencePolicy([wearA, wearB, instability], domain);
    expect(filtered.engineObservations).toHaveLength(2);
    expect(filtered.engineObservations.some((o) => o.type === 'process_instability')).toBe(true);
    expect(filtered.engineObservations.some((o) => o.type === 'transient_burst_evidence')).toBe(true);
    expect(filtered.suppressed).toHaveLength(1);
    expect(filtered.suppressed[0].type).toBe('spectral_shift_evidence');

    const result = computeState({
      systemId: SYSTEM, domain,
      confirmedObservations: filtered.engineObservations, now: NOW,
      generateId: createSequentialIdGenerator('s', 1)
    });
    expect(stabilityOf(result)).toBeCloseTo(89.2, 4);
    expect(wearOf(result)).toBeCloseTo(12, 4);
  });

  it('provenance on retained observation identifies suppressed same-run wear evidence', () => {
    const a = mkWearCandidate('transient_burst_evidence', 8, 'HIGH', 'tra');
    const b = mkWearCandidate('spectral_shift_evidence', 8, 'MEDIUM', 'spe');
    const c = mkWearCandidate('wear_coherent_drift', 8, 'MEDIUM', 'coh');

    const filtered = applyWearDependencePolicy([a, b, c], domain);
    expect(filtered.engineObservations).toHaveLength(1);
    const retained = filtered.engineObservations[0];
    const meta = retained.evidenceRefs[0].metadata as Record<string, unknown>;
    expect(meta.dependencePolicy).toBe(DEPENDENCE_POLICY_ID);
    expect(meta.suppressedSameRunWearCount).toBe(2);
    const suppressed = meta.suppressedSameRunWearObservations as Array<{
      observationId: string; type: string; effectiveWearImpact: number; reason: string;
    }>;
    expect(suppressed).toHaveLength(2);
    expect(suppressed.map((s) => s.type).sort()).toEqual([
      'spectral_shift_evidence',
      'wear_coherent_drift'
    ]);
    for (const s of suppressed) {
      expect(s.reason).toBe('weaker-than-retained-same-run');
      expect(s.observationId).toBeTruthy();
      expect(s.effectiveWearImpact).toBeGreaterThan(0);
    }
    expect(filtered.suppressed.map((s) => s.observationId).sort()).toEqual(
      suppressed.map((s) => s.observationId).sort()
    );
  });
});

describe('core hash freeze (post-integrity baseline)', () => {
  it('every src/penoch file matches artifacts/penoch-core-hashes-post-integrity.txt exactly', () => {
    const manifestPath = join(process.cwd(), 'artifacts', 'penoch-core-hashes-post-integrity.txt');
    const lines = readFileSync(manifestPath, 'utf8').split(/\r?\n/);
    const expected = new Map<string, string>();
    for (const line of lines) {
      const m = /^([0-9a-f]{64})\s+(.+)$/.exec(line.trim());
      if (!m) continue;
      expected.set(normPath(m[2].trim()), m[1]);
    }
    expect(expected.size).toBeGreaterThan(30);

    const files = walkFiles(join(process.cwd(), 'src', 'penoch'));
    expect(files.length).toBe(expected.size);

    const mismatches: string[] = [];
    for (const abs of files) {
      const rel = normPath(abs.substring(process.cwd().length + 1));
      const got = createHash('sha256').update(readFileSync(abs)).digest('hex');
      const want = expected.get(rel);
      if (want !== got) mismatches.push(`${rel}: expected ${want ?? 'MISSING'} got ${got}`);
    }
    expect(mismatches).toEqual([]);
  });
});