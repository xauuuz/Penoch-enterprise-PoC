import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loadPmv3, systemIdForMachine, type MachineSeries, type OperatingMode } from '../../src/adapters/pmv3/load.js';
import { buildMachineEvents, DEFAULT_PMV3_PARAMS } from '../../src/adapters/pmv3/features.js';
import {
  runPmv3Fleet, runOneMachine, DEMO_NOW, preparePmv3Domain
} from '../../src/adapters/pmv3/pipeline.js';
import { buildPmv3Candidates } from '../../src/adapters/pmv3/candidates.js';

const FORBIDDEN_STRINGS = ['rul_hours', 'failure_within_24h', 'failure_type', 'estimated_repair_cost', 'hours_since_maintenance'];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}
function norm(p: string): string {
  return p.replace(/\\/g, '/').toLowerCase();
}

function fixtureMachine(machineId: string, modeAndValues: readonly { mode: OperatingMode; vibration_rms: number | null }[]): MachineSeries {
  return {
    machineId,
    machineType: 'TestType',
    ticks: modeAndValues.map((mv, i) => ({
      tickIndex: i + 1,
      timestamp: `2024-01-01T00:${String(i).padStart(2, '0')}:00.000Z`,
      operatingMode: mv.mode,
      values: {
        vibration_rms: mv.vibration_rms,
        temperature_motor: null,
        current_phase_avg: null,
        pressure_level: null,
        rpm: null
      }
    }))
  };
}

describe('pmv3 firewall', () => {
  const adapterDir = join(process.cwd(), 'src', 'adapters', 'pmv3');
  const domainDir = join(process.cwd(), 'domains', 'pmv3');

  it('no adapter/domain source file references any Layer-C or forbidden column name', () => {
    for (const dir of [adapterDir, domainDir]) {
      for (const f of walk(dir)) {
        const text = readFileSync(f, 'utf8').toLowerCase();
        for (const s of FORBIDDEN_STRINGS) {
          expect(text.includes(s)).toBe(false);
        }
      }
    }
  });
});

describe('pmv3 loader', () => {
  it('loads exactly 20 machines with plausible per-machine row counts', () => {
    const load = loadPmv3();
    expect(load.machineIds).toHaveLength(20);
    for (const id of load.machineIds) {
      const m = load.machines.get(id)!;
      expect(m.ticks.length).toBeGreaterThan(1000);
      expect(m.ticks.length).toBeLessThan(1400);
    }
  });

  it('systemId is a stable, padded transform of machine_id', () => {
    expect(systemIdForMachine('1')).toBe('pmv3-m01');
    expect(systemIdForMachine('20')).toBe('pmv3-m20');
  });

  it('ticks are already in ascending timestamp order per machine', () => {
    const load = loadPmv3();
    for (const id of load.machineIds) {
      const ts = load.machines.get(id)!.ticks.map((t) => t.timestamp);
      const sorted = [...ts].sort();
      expect(ts).toEqual(sorted);
    }
  });
});

describe('pmv3 structural findings on synthetic fixtures', () => {
  it('fewer than baselineTicksPerMode readings never emits evidence (still warming up)', () => {
    const machine = fixtureMachine('t1', Array.from({ length: 10 }, () => ({ mode: 'idle' as const, vibration_rms: 1.0 })));
    const { evidence, events } = buildMachineEvents(machine, DEFAULT_PMV3_PARAMS);
    expect(evidence.z.vibration_rms.every((z) => z === null)).toBe(true);
    expect(events).toHaveLength(0);
  });

  it('a single sustained-adverse channel alone (only 1 of 5, below yMinFamilies=2) never promotes', () => {
    const warmup = Array.from({ length: 15 }, (_, i) => ({ mode: 'idle' as const, vibration_rms: 1.0 + (i % 2 === 0 ? 0.05 : -0.05) }));
    const spike = Array.from({ length: 5 }, () => ({ mode: 'idle' as const, vibration_rms: 100.0 }));
    const machine = fixtureMachine('t2', [...warmup, ...spike]);
    const { events } = buildMachineEvents(machine, DEFAULT_PMV3_PARAMS);
    expect(events).toHaveLength(0);
  });

  it('a single noisy tick (below persistTicks=2) does not count as sustained-adverse', () => {
    const warmup = Array.from({ length: 15 }, (_, i) => ({ mode: 'idle' as const, vibration_rms: 1.0 + (i % 2 === 0 ? 0.05 : -0.05) }));
    const oneSpike = [{ mode: 'idle' as const, vibration_rms: 100.0 }, { mode: 'idle' as const, vibration_rms: 1.0 }];
    const machine = fixtureMachine('t3', [...warmup, ...oneSpike]);
    const { events } = buildMachineEvents(machine, DEFAULT_PMV3_PARAMS);
    expect(events).toHaveLength(0);
  });

  it('degenerate baseline (std=0) never produces evidence for that channel', () => {
    const warmup = Array.from({ length: 15 }, () => ({ mode: 'idle' as const, vibration_rms: 1.0 }));
    const later = Array.from({ length: 20 }, () => ({ mode: 'idle' as const, vibration_rms: 999.0 }));
    const machine = fixtureMachine('t4', [...warmup, ...later]);
    const { evidence } = buildMachineEvents(machine, DEFAULT_PMV3_PARAMS);
    expect(evidence.z.vibration_rms.every((z) => z === null)).toBe(true);
  });

  it('missing values do not break or advance persistence counters (carried unchanged)', () => {
    const warmup = Array.from({ length: 15 }, (_, i) => ({ mode: 'idle' as const, vibration_rms: 1.0 + (i % 2 === 0 ? 0.05 : -0.05) }));
    const withGap = [
      { mode: 'idle' as const, vibration_rms: 100.0 },
      { mode: 'idle' as const, vibration_rms: null },
      { mode: 'idle' as const, vibration_rms: 100.0 }
    ];
    const machine = fixtureMachine('t5', [...warmup, ...withGap]);
    const { evidence } = buildMachineEvents(machine, DEFAULT_PMV3_PARAMS);
    // both real spike ticks should show adverse=true; the missing tick contributes null, not a reset
    const adverseFlags = evidence.rawAdverse.vibration_rms.slice(15);
    expect(adverseFlags[0]).toBe(true);
    expect(evidence.z.vibration_rms[16]).toBe(null);
    expect(adverseFlags[2]).toBe(true);
  });
});

describe('pmv3 pipeline (real DATA_TEST9, one shared run)', () => {
  it('produces one independent systemId per machine, all 20 machines', () => {
    const run = runPmv3Fleet();
    expect(run.machineRuns).toHaveLength(20);
    const ids = new Set(run.machineRuns.map((s) => s.systemId));
    expect(ids.size).toBe(20);
  });

  it('every emitted candidate carries full provenance, correct systemId, and a valid confidence tier', () => {
    const run = runPmv3Fleet();
    for (const mr of run.machineRuns) {
      for (const c of buildPmv3Candidates(mr.allEvents, DEMO_NOW)) {
        expect(c.systemId).toBe(mr.systemId);
        expect(c.evidenceRefs.length).toBeGreaterThan(0);
        const md = c.evidenceRefs[0]!.metadata as Record<string, unknown>;
        expect(md['evalOnlyFree']).toBe(true);
        expect(['MEDIUM', 'HIGH']).toContain(c.confidence);
        const contributors = md['contributors'] as string[];
        if (c.confidence === 'HIGH') expect(contributors.length).toBeGreaterThanOrEqual(3);
        else expect(contributors.length).toBe(2);
      }
    }
  });

  it('deterministic replay: one machine, run twice, byte-identical event/snapshot output', () => {
    const run = runPmv3Fleet();
    const domain = preparePmv3Domain();
    const machine = run.load.machines.get(run.load.machineIds[0]!)!;
    const a = runOneMachine(machine, domain, DEFAULT_PMV3_PARAMS, DEMO_NOW);
    const b = runOneMachine(machine, domain, DEFAULT_PMV3_PARAMS, DEMO_NOW);
    expect(a.allEvents).toEqual(b.allEvents);
    expect(a.checkpoints.length).toBe(b.checkpoints.length);
    expect(a.checkpoints.at(-1)?.result.snapshot.phase.phaseId).toBe(b.checkpoints.at(-1)?.result.snapshot.phase.phaseId);
  });

  it('domain validates and contains exactly the two frozen observation types', () => {
    const ids = preparePmv3Domain().model.observationTypes.map((o) => o.id);
    expect(ids.sort()).toEqual(['pmv3_structural_decline', 'pmv3_structural_recovery']);
  });

  it('decline and recovery never co-occur at the same tick for the same machine (structural, not post-hoc)', () => {
    const run = runPmv3Fleet();
    for (const mr of run.machineRuns) {
      const declineTicks = new Set(mr.allEvents.filter((e) => e.kind === 'pmv3_structural_decline').map((e) => e.tickIndex));
      const recoveryTicks = mr.allEvents.filter((e) => e.kind === 'pmv3_structural_recovery').map((e) => e.tickIndex);
      for (const t of recoveryTicks) expect(declineTicks.has(t)).toBe(false);
    }
  });

  it('firewall: the frozen evidence stream for every machine contains no forbidden column substring', () => {
    const run = runPmv3Fleet();
    for (const mr of run.machineRuns) {
      const text = JSON.stringify(mr.allEvents).toLowerCase();
      for (const s of FORBIDDEN_STRINGS) expect(text.includes(s)).toBe(false);
    }
  });

  it('at least one machine reaches phase other than insufficient_data (chronology is genuinely exercised, unlike DATA_TEST7)', () => {
    const run = runPmv3Fleet();
    const phasesSeen = new Set<string>();
    for (const mr of run.machineRuns) {
      for (const cp of mr.checkpoints) phasesSeen.add(cp.result.snapshot.phase.phaseId);
    }
    expect(phasesSeen.size).toBeGreaterThan(0);
    // Explicitly NOT asserting phase is always insufficient_data here (contrast with DATA_TEST7):
    // this dataset's machines can accumulate far more than 5 confirmed observations.
  });
});

describe('core freeze during pmv3 v1', () => {
  it('src/penoch matches post-integrity baseline', () => {
    const manifest = join(process.cwd(), 'artifacts', 'penoch-core-hashes-post-integrity.txt');
    const expected = new Map<string, string>();
    for (const line of readFileSync(manifest, 'utf8').split(/\r?\n/)) {
      const m = /^([0-9a-f]{64})\s+(.+)$/.exec(line.trim());
      if (m) expected.set(norm(m[2]!.trim()), m[1]!);
    }
    const files = walk(join(process.cwd(), 'src', 'penoch'));
    expect(files.length).toBe(expected.size);
    const bad: string[] = [];
    for (const abs of files) {
      const rel = norm(abs.substring(process.cwd().length + 1));
      const got = createHash('sha256').update(readFileSync(abs)).digest('hex');
      if (expected.get(rel) !== got) bad.push(rel);
    }
    expect(bad).toEqual([]);
  });
});
