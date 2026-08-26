import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { prepareMillingDomain, WEAR_SIGNAL_ID, STABILITY_SIGNAL_ID } from '../../domains/manufacturing/milling-domain.js';
import { confirmCandidate } from '../../src/penoch/observations/confirmation.js';
import type { CandidateObservation, ConfirmedObservation } from '../../src/penoch/types/observations.js';
import { computeState } from '../../src/penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../src/penoch/core/ids.js';
import { applyWearDependencePolicy } from '../../src/adapters/milling/pipelineV4Dependence.js';
import {
  applyWearPersistK2,
  applyDependenceThenPersistK2,
  PERSIST_K,
  PERSIST_POLICY_ID,
  DEMO_NOW
} from '../../src/adapters/milling/pipelineV4PersistK2.js';
import { DEFAULT_MILLING_CONFIG_V4 } from '../../src/adapters/milling/featuresV4.js';

const domain = prepareMillingDomain();
const NOW = DEMO_NOW;
const SYSTEM = 'milling-case-99';
const BASELINE = DEFAULT_MILLING_CONFIG_V4.baselineRuns; // 3

function mk(
  type: string,
  run: number,
  confidence: 'HIGH' | 'MEDIUM' | 'LOW',
  suffix: string
): ConfirmedObservation {
  const cand: CandidateObservation = {
    id: `cand_pk2_r${run}_${suffix}`,
    systemId: SYSTEM,
    type,
    statement: `Synthetic ${type} run ${run}`,
    polarity: 'NEGATIVE',
    confidence,
    evidenceRefs: [{
      id: `ev_pk2_r${run}_${suffix}`,
      sourceType: 'test',
      sourceId: 'synthetic',
      location: `case=99;run=${run};kind=${type}`,
      timestamp: NOW,
      metadata: { run, caseId: 99, ruleVersion: 'test' }
    }],
    createdAt: NOW,
    adapterVersion: 'test-pk2',
    status: 'PENDING'
  };
  return confirmCandidate(cand, { confirmedBy: 'test', confirmedAt: NOW }).confirmed;
}

function wearOf(r: ReturnType<typeof computeState>): number {
  return r.snapshot.signals.find((s) => s.signalId === WEAR_SIGNAL_ID)!.value;
}
function stabilityOf(r: ReturnType<typeof computeState>): number {
  return r.snapshot.signals.find((s) => s.signalId === STABILITY_SIGNAL_ID)!.value;
}
function runCompute(obs: readonly ConfirmedObservation[]) {
  return computeState({
    systemId: SYSTEM, domain, confirmedObservations: obs, now: NOW,
    generateId: createSequentialIdGenerator('s', 1)
  });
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

describe('milling persist K=2 (on top of dependence-v1)', () => {
  it('one isolated wear run does not enter state', () => {
    // Single post-baseline wear event — must be held.
    const only = mk('wear_coherent_drift', 6, 'MEDIUM', 'solo');
    const filtered = applyDependenceThenPersistK2([only], domain, BASELINE);
    expect(filtered.released).toBe(false);
    expect(filtered.engineObservations).toHaveLength(0);
    expect(filtered.held).toHaveLength(1);
    expect(filtered.held[0].reason).toBe('awaiting-multi-run-persistence');
    expect(filtered.supportingWearRuns).toEqual([6]);

    const result = runCompute(filtered.engineObservations);
    expect(wearOf(result)).toBe(0);
  });

  it('second distinct wear run releases persistence and both enter state', () => {
    const r5 = mk('wear_coherent_drift', 5, 'MEDIUM', 'r5');
    const r6 = mk('transient_burst_evidence', 6, 'HIGH', 'r6');
    const filtered = applyDependenceThenPersistK2([r5, r6], domain, BASELINE);
    expect(filtered.released).toBe(true);
    expect(filtered.supportingWearRuns).toEqual([5, 6]);
    expect(filtered.establishingRun).toBe(6);
    expect(filtered.engineObservations).toHaveLength(2);
    expect(filtered.held).toHaveLength(0);

    const result = runCompute(filtered.engineObservations);
    // coherent MEDIUM +6, transient HIGH +12 → 18
    expect(wearOf(result)).toBeCloseTo(18, 4);
  });

  it('repeated same-run events do not satisfy K=2', () => {
    // Three wear kinds on the SAME run — dependence keeps one; persist still sees 1 distinct run.
    const a = mk('transient_burst_evidence', 8, 'HIGH', 'tra');
    const b = mk('spectral_shift_evidence', 8, 'MEDIUM', 'spe');
    const c = mk('wear_coherent_drift', 8, 'MEDIUM', 'coh');

    const depOnly = applyWearDependencePolicy([a, b, c], domain);
    expect(depOnly.engineObservations).toHaveLength(1); // strongest only

    const filtered = applyDependenceThenPersistK2([a, b, c], domain, BASELINE);
    expect(filtered.released).toBe(false);
    expect(filtered.supportingWearRuns).toEqual([8]);
    expect(filtered.engineObservations).toHaveLength(0);
    expect(filtered.held.length).toBeGreaterThanOrEqual(1);

    const result = runCompute(filtered.engineObservations);
    expect(wearOf(result)).toBe(0);
  });

  it('baseline runs do not count toward K', () => {
    // run 2 is inside baseline (baselineRuns=3); run 6 is post-baseline.
    // Distinct wear runs that count = {6} only → not released.
    const baselineWear = mk('wear_coherent_drift', 2, 'MEDIUM', 'base');
    const post = mk('wear_coherent_drift', 6, 'MEDIUM', 'post');
    const filtered = applyDependenceThenPersistK2([baselineWear, post], domain, BASELINE);
    expect(filtered.supportingWearRuns).toEqual([6]);
    expect(filtered.released).toBe(false);
    expect(filtered.engineObservations).toHaveLength(0);
  });

  it('process_instability remains independent of wear persistence', () => {
    const wear = mk('wear_coherent_drift', 6, 'MEDIUM', 'w');
    const inst = mk('process_instability', 6, 'MEDIUM', 'i');
    const filtered = applyDependenceThenPersistK2([wear, inst], domain, BASELINE);
    // wear held (only 1 wear-run); instability passes
    expect(filtered.released).toBe(false);
    expect(filtered.engineObservations).toHaveLength(1);
    expect(filtered.engineObservations[0].type).toBe('process_instability');

    const result = runCompute(filtered.engineObservations);
    expect(wearOf(result)).toBe(0);
    expect(stabilityOf(result)).toBeCloseTo(89.2, 4); // -18 * 0.6
  });

  it('provenance on released observations points to establishing run and earlier supporting run', () => {
    const r5 = mk('spectral_shift_evidence', 5, 'MEDIUM', 'r5');
    const r7 = mk('wear_coherent_drift', 7, 'MEDIUM', 'r7');
    const filtered = applyDependenceThenPersistK2([r5, r7], domain, BASELINE);
    expect(filtered.released).toBe(true);
    expect(filtered.establishingRun).toBe(7);
    expect(filtered.supportingWearRuns).toEqual([5, 7]);

    for (const obs of filtered.engineObservations) {
      const meta = obs.evidenceRefs[0].metadata as Record<string, unknown>;
      expect(meta.persistencePolicy).toBe(PERSIST_POLICY_ID);
      expect(meta.persistenceK).toBe(PERSIST_K);
      expect(meta.establishingRun).toBe(7);
      expect(meta.earlierSupportingRun).toBe(5);
      expect(meta.supportingWearRuns).toEqual([5, 7]);
    }
  });

  it('K constant is 2 and was not tuned', () => {
    expect(PERSIST_K).toBe(2);
  });
});

describe('core hash freeze (post-integrity baseline) under persist-k2 work', () => {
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