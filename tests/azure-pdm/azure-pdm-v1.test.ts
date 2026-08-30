import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_AZURE_PDM_PARAMS, type AzurePdmParams, type MachineDaily, type MachineMeta } from '../../src/adapters/azure-pdm/load.js';
import { buildMachineEvents } from '../../src/adapters/azure-pdm/features.js';
import { runAzurePdmFleet, runOneMachine, DEMO_NOW, prepareAzurePdmDomain } from '../../src/adapters/azure-pdm/pipeline.js';
import { buildAzurePdmCandidates, systemIdForMachine } from '../../src/adapters/azure-pdm/candidates.js';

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

// ------------------------------------------------------------------
// Synthetic fixture helper: a machine with a flat baseline and injectable
// per-channel/day overrides -- lets us test family logic without the 80MB CSV.
// ------------------------------------------------------------------
const CHANNEL_BASELINE = { volt: 170, rotate: 450, pressure: 100, vibration: 40 } as const;
const CHANNEL_STD = { volt: 15, rotate: 50, pressure: 10, vibration: 5 } as const;

// Deterministic tiny PRNG so the baseline window has a well-defined non-zero
// std (a perfectly flat baseline would make computeBaseline's std==0, which
// features.ts correctly treats as "insufficient" and never emits a z-score --
// realistic telemetry always has some baseline noise, so the fixture must too).
function mulberry32(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0; s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function seededJitter(rand: () => number, scale: number): number {
  return (rand() * 2 - 1) * scale; // uniform in [-scale, +scale]
}

function fixtureMachine(opts: {
  machineId?: number;
  lastDayIndex?: number;
  overrides?: Partial<Record<'volt' | 'rotate' | 'pressure' | 'vibration', Record<number, number>>>;
  errorDays?: number[];
  meta?: Partial<MachineMeta>;
  baselineDays?: number;
}): MachineDaily {
  const machineId = opts.machineId ?? 1;
  const lastDayIndex = opts.lastDayIndex ?? 120;
  const baselineDays = opts.baselineDays ?? DEFAULT_AZURE_PDM_PARAMS.baselineDays;
  const daily: MachineDaily['daily'] = { volt: [], rotate: [], pressure: [], vibration: [] };
  const hourCoverage: number[] = new Array(lastDayIndex + 1).fill(24);
  for (const ch of ['volt', 'rotate', 'pressure', 'vibration'] as const) {
    const rand = mulberry32(machineId * 1000 + ch.length);
    // Tiny baseline-window jitter (~2% of the channel's real-world std) gives
    // computeBaseline a small, well-defined, non-zero std, while every
    // non-overridden day after the baseline window stays EXACTLY flat
    // (z == 0 deterministically) -- so only explicit overrides can ever
    // trigger adverse, with no risk of incidental noise-driven activation.
    const jitterScale = CHANNEL_STD[ch] * 0.02;
    const arr: (number | null)[] = new Array(lastDayIndex + 1).fill(null);
    for (let d = 1; d <= lastDayIndex; d++) {
      const override = opts.overrides?.[ch]?.[d];
      if (override !== undefined) {
        arr[d] = override;
      } else if (d <= baselineDays) {
        arr[d] = CHANNEL_BASELINE[ch] + seededJitter(rand, jitterScale);
      } else {
        arr[d] = CHANNEL_BASELINE[ch];
      }
    }
    daily[ch] = arr;
  }
  const errorPresent: boolean[] = new Array(lastDayIndex + 1).fill(false);
  for (const d of opts.errorDays ?? []) errorPresent[d] = true;
  return {
    machineId,
    meta: { machineId, model: 'model1', age: 10, ...opts.meta },
    lastDayIndex,
    daily,
    hourCoverage,
    errorPresent
  };
}

function deviate(channel: keyof typeof CHANNEL_BASELINE, days: number[], sigmas: number): Record<number, number> {
  const out: Record<number, number> = {};
  for (const d of days) out[d] = CHANNEL_BASELINE[channel] + sigmas * CHANNEL_STD[channel];
  return out;
}

describe('azure-pdm firewall', () => {
  const adapterDir = join(process.cwd(), 'src', 'adapters', 'azure-pdm');
  const domainDir = join(process.cwd(), 'domains', 'azure-pdm');

  it('no adapter/domain source file references either Layer-C table', () => {
    for (const dir of [adapterDir, domainDir]) {
      for (const f of walk(dir)) {
        const text = readFileSync(f, 'utf8');
        expect(text.includes('PdM_maint')).toBe(false);
        expect(text.includes('PdM_failures')).toBe(false);
      }
    }
  });
});

describe('azure-pdm structural families on synthetic fixtures', () => {
  const P = DEFAULT_AZURE_PDM_PARAMS;

  it('flat baseline with no deviation produces no events', () => {
    const m = fixtureMachine({});
    const { events } = buildMachineEvents(m, P);
    expect(events).toHaveLength(0);
  });

  it('a single deviating telemetry family alone (no error) does NOT promote', () => {
    const days = Array.from({ length: 10 }, (_, i) => P.baselineDays + 5 + i);
    const m = fixtureMachine({ overrides: { volt: deviate('volt', days, 3) } });
    const { events } = buildMachineEvents(m, P);
    expect(events.filter((e) => e.kind === 'azure_pdm_structural_decline')).toHaveLength(0);
  });

  it('two independently-deviating telemetry families promote a decline', () => {
    const days = [P.baselineDays + 5, P.baselineDays + 6, P.baselineDays + 7, P.baselineDays + 8];
    const m = fixtureMachine({
      overrides: {
        volt: deviate('volt', days, 3),
        rotate: deviate('rotate', days, -3)
      }
    });
    const { events } = buildMachineEvents(m, P);
    const declines = events.filter((e) => e.kind === 'azure_pdm_structural_decline');
    expect(declines.length).toBeGreaterThanOrEqual(1);
    expect([...declines[0]!.contributors].sort()).toEqual(['F1_volt', 'F2_rotate']);
  });

  it('one deviating telemetry family PLUS an error occurrence promotes (corroboration)', () => {
    const days = [P.baselineDays + 5, P.baselineDays + 6, P.baselineDays + 7];
    const m = fixtureMachine({
      overrides: { pressure: deviate('pressure', days, 3) },
      errorDays: [P.baselineDays + 6]
    });
    const { events } = buildMachineEvents(m, P);
    const declines = events.filter((e) => e.kind === 'azure_pdm_structural_decline');
    expect(declines).toHaveLength(1);
    expect([...declines[0]!.contributors].sort()).toEqual(['F3_pressure', 'F5_error']);
  });

  it('an error occurrence alone, with no telemetry family active, never promotes (F5 cannot solo)', () => {
    const m = fixtureMachine({ errorDays: [P.baselineDays + 5, P.baselineDays + 6, P.baselineDays + 20, P.baselineDays + 40] });
    const { events } = buildMachineEvents(m, P);
    expect(events).toHaveLength(0);
  });

  it('bidirectional: a negative deviation counts exactly as adverse as a positive one', () => {
    const days = [P.baselineDays + 5, P.baselineDays + 6, P.baselineDays + 7, P.baselineDays + 8];
    const up = fixtureMachine({ overrides: { volt: deviate('volt', days, 3), rotate: deviate('rotate', days, 3) } });
    const down = fixtureMachine({ overrides: { volt: deviate('volt', days, -3), rotate: deviate('rotate', days, -3) } });
    const evUp = buildMachineEvents(up, P).events.filter((e) => e.kind === 'azure_pdm_structural_decline');
    const evDown = buildMachineEvents(down, P).events.filter((e) => e.kind === 'azure_pdm_structural_decline');
    expect(evUp.length).toBe(evDown.length);
    expect(evUp.length).toBeGreaterThanOrEqual(1);
  });

  it('recovery requires ALL telemetry contributors quiet, and never co-occurs with a decline on the same day', () => {
    const declineDays = [P.baselineDays + 5, P.baselineDays + 6, P.baselineDays + 7, P.baselineDays + 8, P.baselineDays + 9, P.baselineDays + 10];
    const m = fixtureMachine({
      overrides: {
        volt: deviate('volt', declineDays, 3),
        rotate: deviate('rotate', declineDays, -3)
      }
    });
    const { events } = buildMachineEvents(m, P);
    const declineDaysOut = events.filter((e) => e.kind === 'azure_pdm_structural_decline').map((e) => e.dayIndex);
    const recoveryDaysOut = events.filter((e) => e.kind === 'azure_pdm_structural_recovery').map((e) => e.dayIndex);
    expect(declineDaysOut.length).toBeGreaterThanOrEqual(1);
    expect(recoveryDaysOut.length).toBeGreaterThanOrEqual(1);
    // structural guarantee: no day appears as both a decline day and a recovery day
    const overlap = declineDaysOut.filter((d) => recoveryDaysOut.includes(d));
    expect(overlap).toEqual([]);
  });

  it('only one decline can be open per machine at a time (no unbounded stacking)', () => {
    // sustained deviation across the whole post-baseline window
    const days = Array.from({ length: 200 }, (_, i) => P.baselineDays + 5 + i).filter((d) => d <= 300);
    const m = fixtureMachine({
      lastDayIndex: 300,
      overrides: { volt: deviate('volt', days, 3), rotate: deviate('rotate', days, -3) }
    });
    const { events } = buildMachineEvents(m, P);
    const declines = events.filter((e) => e.kind === 'azure_pdm_structural_decline');
    // a single sustained joint deviation should promote once, not once per day
    expect(declines.length).toBe(1);
  });

  it('cooldown blocks an immediate re-promotion right after a recovery', () => {
    const P2: AzurePdmParams = { ...P, cooldownDays: 30 };
    const declineDays = [P2.baselineDays + 5, P2.baselineDays + 6, P2.baselineDays + 7];
    const recoveryGapThenAgain = [P2.baselineDays + 12, P2.baselineDays + 13, P2.baselineDays + 14];
    const m = fixtureMachine({
      overrides: {
        volt: { ...deviate('volt', declineDays, 3), ...deviate('volt', recoveryGapThenAgain, 3) },
        rotate: { ...deviate('rotate', declineDays, -3), ...deviate('rotate', recoveryGapThenAgain, -3) }
      }
    });
    const { events } = buildMachineEvents(m, P2);
    const declines = events.filter((e) => e.kind === 'azure_pdm_structural_decline');
    // second episode is too close (within cooldown) to the first recovery -> suppressed
    expect(declines.length).toBe(1);
  });
});

describe('azure-pdm fleet pipeline (real DATA_TEST6, one shared run)', () => {
  it('produces one independent systemId per machine, all 100 machines', () => {
    const run = runAzurePdmFleet();
    expect(run.machineRuns).toHaveLength(100);
    const ids = new Set(run.machineRuns.map((m) => m.systemId));
    expect(ids.size).toBe(100);
    for (const mr of run.machineRuns) {
      expect(mr.systemId).toBe(systemIdForMachine(mr.machineId));
    }
  }, 120_000);

  it('every emitted candidate carries full provenance incl. evalOnlyFree + correct systemId', () => {
    const run = runAzurePdmFleet();
    const sample = run.machineRuns.slice(0, 5);
    for (const mr of sample) {
      for (const c of buildAzurePdmCandidates(mr.allEvents, DEMO_NOW)) {
        expect(c.systemId).toBe(mr.systemId);
        expect(c.evidenceRefs.length).toBeGreaterThan(0);
        const md = c.evidenceRefs[0]!.metadata as Record<string, unknown>;
        expect(md['evalOnlyFree']).toBe(true);
        expect(md['machineId']).toBe(mr.machineId);
      }
    }
  }, 120_000);

  it('deterministic replay: one machine, run twice, byte-identical event/checkpoint stream', () => {
    const run = runAzurePdmFleet();
    const domain = prepareAzurePdmDomain();
    const machine = run.load.machines.get(1)!;
    const a = runOneMachine(machine, domain, DEFAULT_AZURE_PDM_PARAMS, DEMO_NOW);
    const b = runOneMachine(machine, domain, DEFAULT_AZURE_PDM_PARAMS, DEMO_NOW);
    expect(a.allEvents).toEqual(b.allEvents);
    const pick = (r: typeof a) => JSON.stringify(r.checkpoints.map((c) => ({
      d: c.dayIndex,
      health: c.result.snapshot.direction.value,
      phase: c.result.snapshot.phase.phaseId
    })));
    expect(pick(a)).toBe(pick(b));
  }, 120_000);

  it('domain validates and contains exactly the two frozen observation types', () => {
    const ids = prepareAzurePdmDomain().model.observationTypes.map((o) => o.id);
    expect(ids.sort()).toEqual(['azure_pdm_structural_decline', 'azure_pdm_structural_recovery']);
  });

  it('firewall: the frozen evidence stream for every machine contains no Layer-C substring', () => {
    const run = runAzurePdmFleet();
    for (const mr of run.machineRuns) {
      const text = JSON.stringify(mr.allEvents);
      expect(text.includes('PdM_maint')).toBe(false);
      expect(text.includes('PdM_failures')).toBe(false);
    }
  }, 120_000);
});

describe('core freeze during azure-pdm v1', () => {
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
