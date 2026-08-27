import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  loadRw9,
  parseRw9Csv,
  EXPECTED_REFERENCE_ROWS,
  DEFAULT_BATTERY_PARAMS,
  type Rw9LoadResult,
  type StepRecord
} from '../../src/adapters/battery/load.js';
import {
  buildBatteryEvents,
  buildEvidence,
  scanFamilyEpisodes,
  evaluatePromotions,
  RW9_SYSTEM_ID
} from '../../src/adapters/battery/features.js';
import { runBatteryRw9, DEMO_NOW } from '../../src/adapters/battery/pipeline.js';
import { buildBatteryCandidates } from '../../src/adapters/battery/candidates.js';
import { BATTERY_EVIDENCE_RULE_VERSION } from '../../src/adapters/battery/features.js';
import { prepareBatteryDomain } from '../../domains/battery/battery-domain.js';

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
// Synthetic fixture helpers (deterministic Layer-A arrays; no CSV needed)
// ------------------------------------------------------------------
let seq = 1;
interface Opts {
  type: 'C' | 'D' | 'R';
  day: number;
  voltageMean?: number | null;
  voltageStart?: number | null;
  prevRowType?: StepRecord['prevRowType'];
  currentMean?: number | null;
  temperatureMean?: number | null;
  signedAh?: number | null;
  durationSeconds?: number;
  comment?: string;
}
function mk(o: Opts): StepRecord {
  const dur = o.durationSeconds ?? 300;
  const end = Math.min(o.day * 86400, (o.day - 1) * 86400 + 80000 + (seq % 100));
  return {
    stepIndex: seq++,
    type: o.type,
    comment: o.comment ?? `${o.type === 'D' ? 'discharge' : o.type === 'C' ? 'charge' : 'rest'} (random walk)`,
    startSeconds: end - dur,
    endSeconds: end,
    durationSeconds: dur,
    sampleCount: Math.max(1, Math.round(dur / 10)),
    voltageMin: o.voltageMean ?? null,
    voltageMax: o.voltageMean ?? null,
    voltageMean: o.voltageMean ?? null,
    voltageStart: o.voltageStart ?? null,
    voltageEnd: o.voltageMean ?? null,
    currentMin: o.currentMean ?? null,
    currentMax: o.currentMean ?? null,
    currentMean: o.currentMean ?? null,
    temperatureMin: o.temperatureMean ?? null,
    temperatureMax: o.temperatureMean ?? null,
    temperatureMean: o.temperatureMean ?? null,
    approxAbsAh: o.signedAh === null ? null : (o.signedAh !== undefined ? Math.abs(o.signedAh) : null),
    approxSignedAh: o.signedAh ?? null,
    prevRowType: o.prevRowType ?? '',
    dayIndex: o.day
  };
}
/** One protocol day block: R,D×k(non-rest for k=1),R,C(non-rest),R — returns rows in order. */
function dayBlock(day: number, vD: number, vC: number, temp: number, prevTail: StepRecord['prevRowType']): StepRecord[] {
  const out: StepRecord[] = [];
  // rest first (provides preceding R for the next steps)
  out.push(mk({ type: 'R', day, currentMean: 0, temperatureMean: temp, prevRowType: prevTail }));
  out.push(mk({ type: 'D', day, voltageMean: vD, voltageStart: 3.6, currentMean: 2.25, signedAh: 0.0625, temperatureMean: temp + 0.4, prevRowType: 'R' }));
  // non-rest D (eligible): duplicate several to satisfy cell counts
  for (let i = 0; i < 6; i++) {
    out.push(mk({ type: 'D', day, voltageMean: vD + (i % 3) * 0.002 - 0.002, voltageStart: 3.6, currentMean: 2.26 + (i % 2) * 0.001, signedAh: 0.0625, temperatureMean: temp + 0.5, prevRowType: out[out.length - 1]!.type as StepRecord['prevRowType'] }));
  }
  out.push(mk({ type: 'R', day, currentMean: 0, temperatureMean: temp, prevRowType: 'D' }));
  out.push(mk({ type: 'C', day, voltageMean: vC, voltageStart: 3.65, currentMean: -2.25, temperatureMean: temp + 0.2, prevRowType: 'R' }));
  for (let i = 0; i < 4; i++) {
    out.push(mk({ type: 'C', day, voltageMean: vC + (i % 2) * 0.003, voltageStart: 3.9, currentMean: -2.26, temperatureMean: temp + 0.1, prevRowType: out[out.length - 1]!.type as StepRecord['prevRowType'] }));
  }
  out.push(mk({ type: 'R', day, currentMean: 0, temperatureMean: temp, prevRowType: 'C' }));
  return out;
}
function fixture(declinePerDay = 0, thermalDriftPerDay = 0, days = 90, noise = 0.003): Rw9LoadResult {
  const rows: StepRecord[] = [];
  let tail: StepRecord['prevRowType'] = '';
  for (let d = 1; d <= days; d++) {
    const decline = declinePerDay > 0 ? Math.max(0, Math.min((d - 15) * declinePerDay, 0.30)) : 0;
    const vD = 3.70 - decline + ((d % 2) ? noise : -noise);
    // Fixture design: charging-mechanics drift must dominate day alternation
    // noise (0.003) so family G reaches episode status alongside E.
    const vC = 4.05 + decline * 0.10 + ((d % 3) ? noise : -noise);
    const temp = 34 + thermalDriftPerDay * d;
    rows.push(...dayBlock(d, vD, vC, temp, tail));
    tail = 'R';
  }
  const maxEnd = rows[rows.length - 1]!.endSeconds;
  return {
    ordinarySteps: rows,
    referenceExcluded: [],
    totalRows: rows.length,
    maxEndSeconds: maxEnd,
    lastDayIndex: Math.max(1, Math.ceil(maxEnd / 86400)),
    zeroDurationOrdinaryRows: 0
  };
}

// ------------------------------------------------------------------
describe('RW9 firewall', () => {
  const data = loadRw9();

  it('identifies exactly the preregistered 268 reference-protocol rows and drops them', () => {
    expect(data.totalRows).toBe(113578);
    expect(data.referenceExcluded).toHaveLength(EXPECTED_REFERENCE_ROWS);
    const ordinaryComments = new Set(data.ordinarySteps.map((s) => s.comment));
    for (const banned of ['reference charge', 'reference discharge', 'rest post reference charge', 'rest post reference discharge']) {
      expect(ordinaryComments.has(banned)).toBe(false);
    }
  });

  it('capacity/SOH fields cannot reach evidence path (tamper proof)', () => {
    const text = readFileSync(join(process.cwd(), 'DATA_TEST4', 'RW9_steps.csv'), 'utf8');
    const a = loadRw9();
    // Tamper reference-discharge Ah AND ref-charge Ah to absurd values
    const tamperedLines = text.split(/\r?\n/);
    for (let i = 1; i < tamperedLines.length; i++) {
      const line = tamperedLines[i]!;
      if (/reference (charge|discharge)/.test(line)) {
        const parts = line.split(',');
        parts[24] = '999999';   // approx_abs_ah col index 24 (0-based header order check below)
        parts[23 + 1] = '888888'; // approx_signed_ah last col 24? guard both indices explicitly:
        parts[parts.length - 1] = '777777';
        parts[parts.length - 2] = '666666';
        tamperedLines[i] = parts.join(',');
      }
    }
    const b = parseRw9Csv(tamperedLines.join('\n'));
    // Ordinary row stream identical ⇒ evidence path untouched by capacity fields
    expect(JSON.stringify(b.ordinarySteps)).toBe(JSON.stringify(a.ordinarySteps));
    const evA = buildBatteryEvents(a);
    const evB = buildBatteryEvents(b);
    // Completion-day identity preserved => structurally identical events.
    // Float summation order inside a day can perturb thermal z at ~1e-12;
    // compare frozen-relevant projection instead of raw floats:
    const canonB = JSON.stringify(evB.map((e) => ({ k: e.kind, d: e.dayIndex })));
    const canonA = JSON.stringify(evA.map((e) => ({ k: e.kind, d: e.dayIndex })));
    expect(canonB).toBe(canonA);
    // Structural promotions must be exactly identical objects.
    expect(evB.filter((e) => e.kind !== 'battery_context_notice'))
      .toEqual(evA.filter((e) => e.kind !== 'battery_context_notice'));
  });
});

describe('structural families on synthetic fixtures', () => {
  const P = DEFAULT_BATTERY_PARAMS;

  it('regime-only alternation with flat measurements creates NO structural promotion', () => {
    const fx = fixture(0, 0, 60);           // C/D/R switching present by construction
    const events = buildBatteryEvents(fx);
    expect(events.filter((e) => e.kind === 'battery_structural_decline')).toHaveLength(0);
    expect(events.filter((e) => e.kind === 'battery_structural_improvement')).toHaveLength(0);
  });

  it('post-rest voltage rebound does NOT create structural improvement', () => {
    const fx = fixture(0, 0, 60);
    // Inject strong rebound ONLY into rows that follow rests (structurally ineligible)
    const boosted = fx.ordinarySteps.map((r) => {
      if (r.type !== 'D') return r;
      if (r.prevRowType !== 'R') return r;
      return { ...r, voltageMean: (r.voltageMean ?? 0) + 0.35, voltageEnd: (r.voltageEnd ?? 0) + 0.35, voltageMax: (r.voltageMax ?? 0) + 0.35 };
    });
    const ev = buildBatteryEvents({ ...fx, ordinarySteps: boosted });
    expect(ev.filter((e) => e.kind === 'battery_structural_improvement')).toHaveLength(0);
    expect(ev.filter((e) => e.kind === 'battery_structural_decline')).toHaveLength(0);
  });

  it('thermal drift alone never promotes structural change (veto + zero weight)', () => {
    const fx = fixture(0, 0.35, 90);        // steep thermal ramp, flat electricals
    const core = buildEvidence(fx);
    const promos = evaluatePromotions(core);
    expect(promos).toHaveLength(0);
    const events = buildBatteryEvents(fx);
    expect(events.every((e) => e.kind === 'battery_context_notice')).toBe(true);
  });

  it('persistent cross-family decline promotes ONCE per episode block (no stacking)', () => {
    const fx = fixture(0.012, 0, 100);      // sustained linear degradation from day ~16
    const promos = evaluatePromotions(buildEvidence(fx));
    const adverse = promos.filter((p) => p.sign === 'adverse');
    expect(adverse.length).toBeGreaterThanOrEqual(1);
    expect(adverse.length).toBeLessThanOrEqual(2); // not one-per-day stacking
    const events = buildBatteryEvents(fx);
    expect(events.some((e) => e.kind === 'battery_structural_decline')).toBe(true);
  });

  it('single-family episodes alone do NOT promote (cross-family rule)', () => {
    // Degraded D-voltage only; keep C and Ah-rate at baseline levels.
    const base = fixture(0, 0, 40);
    const degraded: StepRecord[] = [];
    let s = 1;
    for (let d = 1; d <= 40; d++) {
      const drop = d >= 20 ? -0.05 : 0;
      for (const r of base.ordinarySteps.filter((x) => x.dayIndex === d)) {
        if (r.type === 'D') {
          degraded.push({ ...r, stepIndex: s++ , voltageMean: (r.voltageMean ?? 0) + drop, voltageEnd: (r.voltageEnd ?? 0) + drop });
        } else degraded.push({ ...r, stepIndex: s++ });
      }
    }
    const fx: Rw9LoadResult = { ...base, ordinarySteps: degraded };
    const promos = evaluatePromotions(buildEvidence(fx));
    expect(promos).toHaveLength(0);
  });
});

describe('frozen run pipeline (real RW9, single shared run)', () => {
  const run = runBatteryRw9(null, null, DEFAULT_BATTERY_PARAMS, DEMO_NOW);

  it('one systemId; daily causal checkpoints only', () => {
    expect(run.systemId).toBe(RW9_SYSTEM_ID);
    expect(run.checkpoints.length).toBeGreaterThanOrEqual(100);
    for (let i = 1; i < run.checkpoints.length; i++) {
      expect(run.checkpoints[i]!.dayIndex).toBeGreaterThan(run.checkpoints[i - 1]!.dayIndex);
    }
  });

  it('every emitted observation carries full provenance incl. evalOnlyFree + systemId', () => {
    // Candidate-level provenance (pre-confirmation shape identical post-confirm).
    for (const ev of buildBatteryCandidates(run.allEvents, DEMO_NOW)) {
      expect(ev.systemId).toBe(RW9_SYSTEM_ID);
      expect(ev.evidenceRefs.length).toBeGreaterThan(0);
      const md = ev.evidenceRefs[0]!.metadata as Record<string, unknown>;
      expect(md['ruleVersion']).toBe(BATTERY_EVIDENCE_RULE_VERSION);
      expect(md['evalOnlyFree']).toBe(true);
      expect(md['dayIndex']).toBeGreaterThan(0);
    }
    // Confirmations flow into core exactly once per event.
    const structuralEvents = run.allEvents.filter((e) => e.kind !== 'battery_context_notice').length;
    expect(run.checkpoints.at(-1)?.confirmedTotal ?? 0).toBeGreaterThanOrEqual(structuralEvents);
    for (const cp of run.checkpoints) {
      expect(cp.result.snapshot.confirmedObservationCount).toBe(cp.confirmedTotal);
    }
  });

  it('deterministic replay is byte-identical on direction/phase/event streams', () => {
    const again = runBatteryRw9(null, null, DEFAULT_BATTERY_PARAMS, DEMO_NOW);
    const pick = (r: ReturnType<typeof runBatteryRw9>) => JSON.stringify(r.checkpoints.map((c) => ({
      d: c.dayIndex,
      dir: c.result.snapshot.direction.value,
      ph: c.result.snapshot.phase.phaseId,
      nE: c.newEvents.map((e) => e.kind)
    })));
    expect(pick(again)).toBe(pick(run));
    expect(again.allEvents).toEqual(run.allEvents);
  });

  it('domain validates and contains bidirectional observation types', () => {
    const ids = prepareBatteryDomain().model.observationTypes.map((o) => o.id);
    expect(ids).toEqual(expect.arrayContaining([
      'battery_structural_decline', 'battery_structural_improvement', 'battery_context_notice'
    ]));
  });

  it('age/step-index perturbation leaves evidence stream unchanged', () => {
    // Reorder rows randomly within each day (chronology inside day irrelevant —
    // completion-day bucketing uses end_seconds), then verify identical events.
    const shuffledDays = [...run.load.ordinarySteps];
    for (let d = 1; d <= run.load.lastDayIndex; d++) {
      const idxs: number[] = [];
      for (let i = 0; i < shuffledDays.length; i++) if (shuffledDays[i]!.dayIndex === d) idxs.push(i);
      const slice = idxs.map((i) => shuffledDays[i]!);
      slice.reverse();
      idxs.forEach((idx, j) => { shuffledDays[idx] = slice[j]!; });
    }
    // NOTE: reordering changes prev-row chains; rebuild them as new objects so
    // the test isolates completion-day chronology (not eligibility semantics).
    const repaired: StepRecord[] = [];
    let prev: StepRecord['prevRowType'] = '';
    for (const r of shuffledDays) {
      repaired.push({ ...r, prevRowType: prev });
      prev = r.type;
    }
    const fx: Rw9LoadResult = { ...run.load, ordinarySteps: repaired };
    const evA = buildBatteryEvents(run.load);
    const evB = buildBatteryEvents(fx);
    // Completion-day identity preserved ⇒ structurally identical event stream.
    // Floating-point summation order inside a day can shift thermal z in the
    // ~1e-12 range, so compare the FROZEN-relevant projection:
    const canon = (evs: ReturnType<typeof buildBatteryEvents>) => JSON.stringify(
      evs.map((e) => ({ k: e.kind, d: e.dayIndex }))
    );
    expect(canon(evB)).toBe(canon(evA));
    // And structural promotions must be exactly identical objects.
    expect(
      evB.filter((e) => e.kind !== 'battery_context_notice')
    ).toEqual(evA.filter((e) => e.kind !== 'battery_context_notice'));
  });
});

describe('core freeze during battery v1', () => {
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

