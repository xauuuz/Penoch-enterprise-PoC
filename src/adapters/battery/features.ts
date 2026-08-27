/**
 * BATTERY ADAPTER — causal evidence engine (v1, frozen parameters).
 *
 * Preregistration mapping:
 *   Family E — electrical deviation (D rows), class×SoC-position conditioning
 *   Family X — delivery behavior (rate-normalized Ah per class; possibly inert)
 *   Family G — charging mechanics (C rows)
 *   Family T — thermal context (zero structural weight)
 *   Family Y — cross-family persistence gate (>=2 of E/X/G agree in sign across
 *              a ySpanDays window; dominant thermal explanation vetoes)
 *
 * Repeated-evidence integrity (adapter-level): same-sign episodes are grouped
 * into BLOCKS — a block is a maximal chain of episodes whose consecutive
 * start-days are separated by <= ySpanDays. ONE promotion per block. A truly
 * persistent condition therefore cannot stack; re-emergence requires a genuine
 * interlude longer than the Y span.
 */
import type { Rw9LoadResult, StepRecord, StepType, BatteryParams } from './load.js';
import { DEFAULT_BATTERY_PARAMS } from './load.js';

export const BATTERY_EVIDENCE_RULE_VERSION = 'battery-evidence-rules-v1';
export const BATTERY_ADAPTER_VERSION = 'battery-adapter-v1';
export const RW9_SYSTEM_ID = 'battery-rw9';
export const SECONDS_PER_DAY = 86400;

export type DirectionSign = 'adverse' | 'improving';
export type StructuralFamilyId = 'E' | 'X' | 'G';

export interface DailyFamilyState {
  readonly family: StructuralFamilyId;
  readonly dayIndex: number;
  readonly residualZ: number | null;
  readonly sampleCount: number;
  /** True when every contributing sample on this day followed a rest. */
  readonly postRestOnly: boolean;
}

interface CellStats { n: number; mean: number; m2: number }
function emptyCell(): CellStats { return { n: 0, mean: 0, m2: 0 }; }
function pushStat(c: CellStats, v: number): void {
  c.n += 1;
  const d = v - c.mean;
  c.mean += d / c.n;
  c.m2 += d * (v - c.mean);
}
const statStd = (c: CellStats): number => (c.n > 1 ? Math.sqrt(c.m2 / (c.n - 1)) : 0);
const statMean = (c: CellStats): number => c.mean;

export function currentClass(row: StepRecord, params: BatteryParams): string | null {
  if (!row.currentMean || !Number.isFinite(row.currentMean)) return null;
  const a = Math.abs(row.currentMean);
  if (a < params.tinyCurrentAmp) return null;
  const grid = [0.75, 1.5, 2.25, 3.0, 3.75, 4.5];
  let best = grid[0]!;
  for (const g of grid) if (Math.abs(a - g) < Math.abs(a - best)) best = g;
  return `I${best.toFixed(2)}`;
}

function socBand(vStart: number | null, type: StepType): number {
  if (vStart === null || !Number.isFinite(vStart)) return -1;
  if (type === 'D') return vStart < 3.4 ? 0 : vStart <= 3.75 ? 1 : 2;
  return vStart < 3.7 ? 0 : vStart <= 4.05 ? 1 : 2;
}

export interface EvidenceCore {
  readonly perDayFamily: Map<number, Map<StructuralFamilyId, DailyFamilyState>>;
  readonly dayThermal: Map<number, number>;
  readonly lastDayIndex: number;
}

interface DayAcc { sum: number; w: number; prW: number }

export function buildEvidence(
  data: Rw9LoadResult,
  params: BatteryParams = DEFAULT_BATTERY_PARAMS
): EvidenceCore {
  const steps = data.ordinarySteps;

  // ---- baselines over first baselineDays ordinary days ----
  const baseCells = new Map<string, CellStats>();
  const ensure = (k: string): CellStats => {
    let c = baseCells.get(k);
    if (!c) { c = emptyCell(); baseCells.set(k, c); }
    return c;
  };
  const baseTemp = emptyCell();
  const restFlag = (r: StepRecord): 'PR' | 'NR' => (r.prevRowType === 'R' ? 'PR' : 'NR');
  for (const r of steps) {
    if (r.dayIndex > params.baselineDays) continue;
    if (r.temperatureMean !== null && Number.isFinite(r.temperatureMean)) pushStat(baseTemp, r.temperatureMean);
    if (r.durationSeconds < params.minStepDurationSec) continue;
    const cls = currentClass(r, params);
    if (cls === null) continue;
    const band = socBand(r.voltageStart, r.type);
    if (band < 0) continue;
    const pr = restFlag(r);
    if (r.type === 'D' && r.voltageMean !== null) {
      pushStat(ensure(`E|${cls}|${band}|${pr}`), r.voltageMean);
      if (r.approxSignedAh !== null && r.durationSeconds > 0) {
        pushStat(ensure(`X|${cls}|${band}|${pr}`), r.approxSignedAh / r.durationSeconds);
      }
    } else if (r.type === 'C' && r.voltageMean !== null) {
      pushStat(ensure(`G|${cls}|${band}|${pr}`), r.voltageMean);
    }
  }
  const eligibleCells = new Map<string, CellStats>();
  for (const [k, s] of baseCells) if (s.n >= params.cellMinBase && statStd(s) > 1e-6) eligibleCells.set(k, s);
  const tempMu = statMean(baseTemp);
  const tempSd = statStd(baseTemp) || 1e-6;

  // ---- daily residuals (post-rest rows are segregated into PR cells; they may
  //      meter ADVERSE/decline but are barred from IMPROVING in the Y gate) ----
  const accs = new Map<string, DayAcc>();
  const thermalAcc = new Map<number, DayAcc>();
  for (const r of steps) {
    if (r.dayIndex > data.lastDayIndex) continue;
    if (r.temperatureMean !== null && Number.isFinite(r.temperatureMean)) {
      let t = thermalAcc.get(r.dayIndex);
      if (!t) { t = { sum: 0, w: 0, prW: 0 }; thermalAcc.set(r.dayIndex, t); }
      t.sum += (r.temperatureMean - tempMu) / tempSd;
      t.w += 1;
    }
    if (r.durationSeconds < params.minStepDurationSec) continue;
    const cls = currentClass(r, params);
    if (cls === null) continue;
    const band = socBand(r.voltageStart, r.type);
    if (band < 0) continue;
    const pr = restFlag(r);
    const emit = (kind: StructuralFamilyId, value: number | null): void => {
      if (value === null || !Number.isFinite(value)) return;
      const st = eligibleCells.get(`${kind}|${cls}|${band}|${pr}`);
      if (!st) return;
      const key = `${kind}|${r.dayIndex}`;
      let a = accs.get(key);
      if (!a) { a = { sum: 0, w: 0, prW: 0 }; accs.set(key, a); }
      a.sum += (value - statMean(st)) / statStd(st);
      a.w += 1;
      if (pr === 'PR') a.prW += 1;
    };
    if (r.type === 'D') {
      emit('E', r.voltageMean);
      if (r.approxSignedAh !== null && r.durationSeconds > 0) emit('X', r.approxSignedAh / r.durationSeconds);
    } else if (r.type === 'C') {
      emit('G', r.voltageMean);
    }
  }

  const perDayFamily = new Map<number, Map<StructuralFamilyId, DailyFamilyState>>();
  const dayThermal = new Map<number, number>();
  for (let d = 1; d <= data.lastDayIndex; d++) {
    const dayMap = new Map<StructuralFamilyId, DailyFamilyState>();
    for (const kind of ['E', 'X', 'G'] as const) {
      const a = accs.get(`${kind}|${d}`);
      dayMap.set(kind, {
        family: kind,
        dayIndex: d,
        residualZ: a && a.w >= params.dayCellMin ? a.sum / a.w : null,
        sampleCount: a?.w ?? 0,
        postRestOnly: !!a && a.prW === a.w && a.w > 0
      });
    }
    perDayFamily.set(d, dayMap);
    const th = thermalAcc.get(d);
    dayThermal.set(d, th && th.w > 0 ? th.sum / th.w : 0);
  }
  return { perDayFamily, dayThermal, lastDayIndex: data.lastDayIndex };
}

// ------------------------------------------------------------------
// Episode scanning
// ------------------------------------------------------------------
export interface FamilyEpisode {
  readonly family: StructuralFamilyId;
  readonly sign: DirectionSign;
  readonly startDay: number;
  readonly endDay: number;
  readonly days: number;
  readonly meanResidualZ: number;
}

export function scanFamilyEpisodes(
  core: EvidenceCore,
  family: StructuralFamilyId,
  params: BatteryParams = DEFAULT_BATTERY_PARAMS
): FamilyEpisode[] {
  // Family-specific polarity (prereg §3-G): charge-side voltage residual is
  // interpreted INVERSELY — charging signature RISE above frozen baseline
  // (overpotential / earlier high-V dwell) maps to ADVERSE, fall maps to
  // improving. Families E/X keep POSITIVE orientation.
  const orientInv = family === 'G';
  const eps: FamilyEpisode[] = [];
  let sign: DirectionSign | null = null;
  let start = 0;
  let sum = 0;
  let days = 0;
  let episodeAllPostRest = true;
  const flush = (endDay: number): void => {
    if (sign !== null && days >= params.persistDaysFamily) {
      // orientInv: effective polarity after family interpretation.
      const effSign: DirectionSign = orientInv ? (sign === 'adverse' ? 'improving' : 'adverse') : sign;
      // Anti-rebound (prereg §4): a structural IMPROVING claim sourced entirely
      // from post-rest samples is barred (rest-induced rebound must never be read
      // as structural recovery). G's ADVERSE output (charge rise = overpotential)
      // is unaffected even when post-rest.
      if (!(effSign === 'improving' && episodeAllPostRest)) {
        eps.push({ family, sign: effSign, startDay: start, endDay, days, meanResidualZ: sum / days });
      }
    }
    sign = null; sum = 0; days = 0; episodeAllPostRest = true;
  };
  for (let d = params.baselineDays + 1; d <= core.lastDayIndex; d++) {
    const st = core.perDayFamily.get(d)?.get(family);
    const z = st?.residualZ ?? null;
    let s: DirectionSign | null = null;
    if (z !== null) {
      if (z <= -params.zDeviation) s = 'adverse';
      else if (z >= params.zDeviation) s = 'improving';
    }
    if (s !== null && s === sign) {
      sum += z as number;
      days += 1;
      if (!(st?.postRestOnly ?? false)) episodeAllPostRest = false;
    } else {
      flush(d - 1);
      if (s !== null) { sign = s; start = d; sum = z as number; days = 1; episodeAllPostRest = !!(st?.postRestOnly && st.residualZ !== null); }
    }
  }
  flush(core.lastDayIndex);
  return eps;
}

// ------------------------------------------------------------------
// Y gate: cross-family blocks -> one promotion per block
// ------------------------------------------------------------------
export interface YPromotion {
  readonly kind: 'battery_structural_decline' | 'battery_structural_improvement';
  readonly sign: DirectionSign;
  readonly dayIndex: number;
  readonly startDay: number;
  readonly families: readonly StructuralFamilyId[];
  readonly statement: string;
}

function coversOn(eps: readonly FamilyEpisode[], sign: DirectionSign, d: number): Set<StructuralFamilyId> {
  const s = new Set<StructuralFamilyId>();
  for (const e of eps) if (e.sign === sign && e.startDay <= d && e.endDay >= d) s.add(e.family);
  return s;
}

export function evaluatePromotions(
  core: EvidenceCore,
  params: BatteryParams = DEFAULT_BATTERY_PARAMS
): YPromotion[] {
  const eps = [
    ...scanFamilyEpisodes(core, 'E', params),
    ...scanFamilyEpisodes(core, 'X', params),
    ...scanFamilyEpisodes(core, 'G', params)
  ];
  const out: YPromotion[] = [];
  const lastPromotedEndBySign = new Map<DirectionSign, number>();
  for (const sign of ['adverse', 'improving'] as const) {
    const mine = eps.filter((e) => e.sign === sign).sort((a, b) => a.startDay - b.startDay);
    // group into blocks: new block when gap from previous block end exceeds ySpanDays
    const blocks: { minStart: number; maxEnd: number }[] = [];
    for (const e of mine) {
      const last = blocks[blocks.length - 1];
      if (last && e.startDay <= last.maxEnd + params.ySpanDays) {
        last.maxEnd = Math.max(last.maxEnd, e.endDay);
      } else {
        blocks.push({ minStart: e.startDay, maxEnd: e.endDay });
      }
    }
    for (let bi = 0; bi < blocks.length; bi++) {
      const block = blocks[bi]!;
      // Rearm only against a block that ACTUALLY promoted for this sign. A
      // lead-in block that produced no promotion (e.g. single-family, vetoed or
      // sub-threshold) must not silence a later genuine multi-family block: the
      // "same condition, don't re-report" rule applies only after evidence was
      // actually emitted.
      if (lastPromotedEndBySign.has(sign) && block.minStart - lastPromotedEndBySign.get(sign)! < params.rearmQuietDays) continue;
      // earliest day inside block where dual-family holds with span satisfied
      let promoted = false;
      for (let d = block.minStart + params.ySpanDays - 1; d <= block.maxEnd; d++) {
        if (coversOn(mine, sign, d).size < params.yMinFamilies) continue;
        const spanStart = d - params.ySpanDays + 1;
        // thermal veto over the span
        let hot = 0;
        for (let dd = spanStart; dd <= d; dd++) {
          if (Math.abs(core.dayThermal.get(dd) ?? 0) >= params.thermalVetoZ) hot++;
        }
        if (hot > params.ySpanDays / 2) continue;
        // global cooldown between promotions (either sign)
        const lastOut = out[out.length - 1];
        if (lastOut && d - lastOut.dayIndex < params.cooldownDays) continue;
        const fams = [...coversOn(mine, sign, d)].sort();
        out.push({
          kind: sign === 'adverse' ? 'battery_structural_decline' : 'battery_structural_improvement',
          sign,
          dayIndex: d,
          startDay: spanStart,
          families: fams,
          statement:
            `${sign} cross-family structural tendency (${fams.join('+')}) sustained ` +
            `≥${params.ySpanDays} protocol-days (family residual z threshold ${params.zDeviation}), ` +
            `thermal veto clear; block days ${block.minStart}–${block.maxEnd}.`
        });
        promoted = true;
        lastPromotedEndBySign.set(sign, block.maxEnd);
        break;
      }
      void promoted;
    }
  }
  return out.sort((a, b) => a.dayIndex - b.dayIndex);
}

// ------------------------------------------------------------------
// Events for pipeline
// ------------------------------------------------------------------
export interface BatteryEvent {
  readonly kind: 'battery_structural_decline' | 'battery_structural_improvement' | 'battery_context_notice';
  readonly dayIndex: number;
  readonly statement: string;
  readonly anomalyFlags: readonly string[];
  readonly metadata: Record<string, unknown>;
}

export function buildBatteryEvents(
  data: Rw9LoadResult,
  params: BatteryParams = DEFAULT_BATTERY_PARAMS
): BatteryEvent[] {
  const core = buildEvidence(data, params);
  const events: BatteryEvent[] = evaluatePromotions(core, params).map((p) => ({
    kind: p.kind,
    dayIndex: p.dayIndex,
    statement: p.statement,
    anomalyFlags: [],
    metadata: { families: p.families, startDay: p.startDay, sign: p.sign, evalOnlyFree: true }
  }));
  let lastNotice = -99;
  for (let d = params.baselineDays + 1; d <= core.lastDayIndex; d++) {
    const tz = core.dayThermal.get(d) ?? 0;
    if (Math.abs(tz) >= params.thermalVetoZ && d - lastNotice >= 7) {
      lastNotice = d;
      events.push({
        kind: 'battery_context_notice',
        dayIndex: d,
        statement: `Context: protocol-day mean temperature residual z=${tz.toFixed(2)} outside frozen baseline band (non-structural, zero impact).`,
        anomalyFlags: ['CONTEXT_ONLY_ZERO_IMPACT'],
        metadata: { thermalZ: tz, evalOnlyFree: true }
      });
    }
  }
  return events.sort((a, b) => a.dayIndex - b.dayIndex);
}

export { DEFAULT_BATTERY_PARAMS };

