/**
 * METROPT3 ADAPTER — causal evidence engine (v1, frozen preregistration).
 *
 * Families F1-F6, 5-min buckets, load-class baselines, Y promotion, recovery.
 * Layer C never referenced.
 */
import type { LoadClass, MetroLoadResult, MetroParams, MetroSample } from './load.js';
import { DEFAULT_METRO_PARAMS, METROPT3_SYSTEM_ID } from './load.js';

export type FamilyId = 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6';
export type Sign = 'adverse' | 'improving' | 'neutral';

export interface BucketAgg {
  readonly bucketIndex: number;
  readonly tEndSec: number;
  readonly nUnder: number;
  readonly nOff: number;
  readonly nOther: number;
  readonly meanTP2_under: number | null;
  readonly meanMot_under: number | null;
  readonly meanMot_off: number | null;
  readonly meanOil_under: number | null;
  readonly meanOil_off: number | null;
  readonly meanH1_under: number | null;
  readonly meanDVp_under: number | null;
  readonly meanResMinusTp3: number | null;
  readonly nResTp3: number;
  readonly lpsRate: number;
  readonly hardGapBefore: boolean;
  readonly softGapBefore: boolean;
  readonly loadOnTransition: boolean;
}

interface W {
  n: number;
  sum: number;
}
const wNew = (): W => ({ n: 0, sum: 0 });
const wAdd = (w: W, v: number): void => {
  w.n += 1;
  w.sum += v;
};
const wMean = (w: W): number | null => (w.n > 0 ? w.sum / w.n : null);

interface Cell {
  n: number;
  mean: number;
  m2: number;
}
const cNew = (): Cell => ({ n: 0, mean: 0, m2: 0 });
function cPush(c: Cell, v: number): void {
  c.n += 1;
  const d = v - c.mean;
  c.mean += d / c.n;
  c.m2 += d * (v - c.mean);
}
const cStd = (c: Cell): number => (c.n > 1 ? Math.sqrt(c.m2 / (c.n - 1)) : 0);

function cap(v: number, z: number, mean: number, std: number): number {
  if (std <= 1e-12) return v;
  const lo = mean - z * std;
  const hi = mean + z * std;
  return Math.min(hi, Math.max(lo, v));
}

export function buildBuckets(
  data: MetroLoadResult,
  params: MetroParams = DEFAULT_METRO_PARAMS
): BucketAgg[] {
  const { samples, t0Sec } = data;
  const B = params.checkpointBucketSec;
  const buckets: BucketAgg[] = [];
  if (samples.length === 0) return buckets;

  let bi = 0;
  let i = 0;
  let prevT = samples[0]!.tSec;
  let prevClass: LoadClass = samples[0]!.loadClass;

  while (i < samples.length) {
    const tEnd = t0Sec + (bi + 1) * B;
    const u = wNew();
    const o = wNew();
    const tp2u = wNew();
    const motu = wNew();
    const moto = wNew();
    const oilu = wNew();
    const oilo = wNew();
    const h1u = wNew();
    const dvu = wNew();
    const rtp = wNew();
    let lpsN = 0;
    let nSamp = 0;
    let hard = false;
    let soft = false;
    let loadOn = false;

    while (i < samples.length && samples[i]!.tSec <= tEnd) {
      const s = samples[i]!;
      const dt = s.tSec - prevT;
      if (i > 0 || bi > 0) {
        if (dt > params.hardGapSec) hard = true;
        else if (dt > params.softGapSec) soft = true;
      }
      if (prevClass !== 'under_load' && s.loadClass === 'under_load') loadOn = true;
      prevT = s.tSec;
      prevClass = s.loadClass;
      nSamp += 1;
      if (s.LPS >= 0.5) lpsN += 1;
      wAdd(rtp, s.Reservoirs - s.TP3);
      if (s.loadClass === 'under_load') {
        wAdd(u, 1);
        wAdd(tp2u, s.TP2);
        wAdd(motu, s.Motor_current);
        wAdd(oilu, s.Oil_temperature);
        wAdd(h1u, s.H1);
        wAdd(dvu, s.DV_pressure);
      } else if (s.loadClass === 'off_or_offload') {
        wAdd(o, 1);
        wAdd(moto, s.Motor_current);
        wAdd(oilo, s.Oil_temperature);
      }
      i += 1;
    }

    if (nSamp > 0) {
      buckets.push({
        bucketIndex: bi,
        tEndSec: tEnd,
        nUnder: u.n,
        nOff: o.n,
        nOther: Math.max(0, nSamp - u.n - o.n),
        meanTP2_under: wMean(tp2u),
        meanMot_under: wMean(motu),
        meanMot_off: wMean(moto),
        meanOil_under: wMean(oilu),
        meanOil_off: wMean(oilo),
        meanH1_under: wMean(h1u),
        meanDVp_under: wMean(dvu),
        meanResMinusTp3: wMean(rtp),
        nResTp3: rtp.n,
        lpsRate: nSamp > 0 ? lpsN / nSamp : 0,
        hardGapBefore: hard,
        softGapBefore: soft,
        loadOnTransition: loadOn
      });
    }
    bi += 1;
    // skip empty calendar buckets with no samples — do not fabricate
    if (i < samples.length && samples[i]!.tSec > t0Sec + (bi + 1) * B) {
      // jump bi forward to next sample's bucket
      const nextBi = Math.floor((samples[i]!.tSec - t0Sec) / B);
      bi = Math.max(bi, nextBi);
    }
    if (i >= samples.length) break;
  }
  return buckets;
}

export interface FamilyZ {
  readonly family: FamilyId;
  readonly z: number | null;
  readonly eligible: boolean;
  readonly settleExcluded: boolean;
}

export interface BucketEvidence {
  readonly bucketIndex: number;
  readonly tEndSec: number;
  readonly hardGapBefore: boolean;
  readonly families: readonly FamilyZ[];
  readonly adverse: readonly FamilyId[];
  readonly improving: readonly FamilyId[];
}

function zOf(v: number | null, cell: Cell, spikeCap: number, minN: number): number | null {
  if (v === null || cell.n < minN) return null;
  const std = cStd(cell);
  if (std <= 1e-9) {
    // flat baseline: any material offset counts as large z if |v-mean| significant relative to scale
    const d = v - cell.mean;
    if (Math.abs(d) < 1e-6) return 0;
    return Math.sign(d) * Math.min(spikeCap, Math.abs(d) / Math.max(1e-3, Math.abs(cell.mean) * 0.01 + 1e-3));
  }
  const capped = cap(v, spikeCap, cell.mean, std);
  return (capped - cell.mean) / std;
}

/** Build per-bucket family z-scores with early baseline. */
export function buildBucketEvidence(
  buckets: readonly BucketAgg[],
  params: MetroParams = DEFAULT_METRO_PARAMS
): BucketEvidence[] {
  const baseTP2u = cNew();
  const baseMotU = cNew();
  const baseMotO = cNew();
  const baseOilU = cNew();
  const baseOilO = cNew();
  const baseH1u = cNew();
  const baseDVu = cNew();
  const baseRtp = cNew();
  const baseLps = cNew();

  const nBase = Math.min(params.baselineBuckets, buckets.length);
  for (let i = 0; i < nBase; i++) {
    const b = buckets[i]!;
    if (b.meanTP2_under !== null && b.nUnder >= params.minSamplesInClass) cPush(baseTP2u, b.meanTP2_under);
    if (b.meanMot_under !== null && b.nUnder >= params.minSamplesInClass) cPush(baseMotU, b.meanMot_under);
    if (b.meanMot_off !== null && b.nOff >= params.minSamplesInClass) cPush(baseMotO, b.meanMot_off);
    if (b.meanOil_under !== null && b.nUnder >= params.minSamplesInClass) cPush(baseOilU, b.meanOil_under);
    if (b.meanOil_off !== null && b.nOff >= params.minSamplesInClass) cPush(baseOilO, b.meanOil_off);
    if (b.meanH1_under !== null && b.nUnder >= params.minSamplesInClass) cPush(baseH1u, b.meanH1_under);
    if (b.meanDVp_under !== null && b.nUnder >= params.minSamplesInClass) cPush(baseDVu, b.meanDVp_under);
    if (b.meanResMinusTp3 !== null && b.nResTp3 >= params.minSamplesInClass) cPush(baseRtp, Math.abs(b.meanResMinusTp3));
    cPush(baseLps, b.lpsRate);
  }

  // thermal settle: track buckets since load-on
  let sinceLoadOn = 999;
  const out: BucketEvidence[] = [];

  for (let i = 0; i < buckets.length; i++) {
    const b = buckets[i]!;
    if (b.loadOnTransition) sinceLoadOn = 0;
    else sinceLoadOn += 1;
    const settle = sinceLoadOn < params.thermalSettleBuckets;

    // F1: low TP2 under load is adverse (negative z if lower than baseline)
    const z1raw = zOf(b.meanTP2_under, baseTP2u, params.spikeCapZ, 3);
    const z1 = z1raw === null || b.nUnder < params.minSamplesInClass ? null : -z1raw; // invert: low pressure => +adverse

    // F2: high |Res-TP3| adverse
    const z2 =
      b.nResTp3 < params.minSamplesInClass || b.meanResMinusTp3 === null
        ? null
        : zOf(Math.abs(b.meanResMinusTp3), baseRtp, params.spikeCapZ, 3);

    // F3: motor — under load prefer near baseline; large |z| adverse either way but high current under load less adverse than collapse
    // Use absolute residual as stress; sign adverse when |z| high
    let z3: number | null = null;
    if (b.nUnder >= params.minSamplesInClass && b.meanMot_under !== null) {
      const zu = zOf(b.meanMot_under, baseMotU, params.spikeCapZ, 3);
      z3 = zu === null ? null : Math.abs(zu);
    } else if (b.nOff >= params.minSamplesInClass && b.meanMot_off !== null) {
      const zo = zOf(b.meanMot_off, baseMotO, params.spikeCapZ, 3);
      z3 = zo === null ? null : Math.abs(zo);
    }

    // F4: high oil temp adverse
    let z4: number | null = null;
    let settleEx = false;
    if (settle && b.nUnder >= params.minSamplesInClass) {
      settleEx = true;
      z4 = null;
    } else if (b.nUnder >= params.minSamplesInClass && b.meanOil_under !== null) {
      z4 = zOf(b.meanOil_under, baseOilU, params.spikeCapZ, 3);
    } else if (b.nOff >= params.minSamplesInClass && b.meanOil_off !== null) {
      z4 = zOf(b.meanOil_off, baseOilO, params.spikeCapZ, 3);
    }

    // F5: combine H1 (under load low H1 is normal per char — use abs residual) + DV_pressure
    let z5: number | null = null;
    if (b.nUnder >= params.minSamplesInClass) {
      const zh = zOf(b.meanH1_under, baseH1u, params.spikeCapZ, 3);
      const zd = zOf(b.meanDVp_under, baseDVu, params.spikeCapZ, 3);
      const parts = [zh, zd].filter((x): x is number => x !== null).map((x) => Math.abs(x));
      z5 = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
    }

    // F6: LPS rate elevation (context)
    const z6 = zOf(b.lpsRate, baseLps, params.spikeCapZ, 3);

    const fams: FamilyZ[] = [
      { family: 'F1', z: z1, eligible: z1 !== null, settleExcluded: false },
      { family: 'F2', z: z2, eligible: z2 !== null, settleExcluded: false },
      { family: 'F3', z: z3, eligible: z3 !== null, settleExcluded: false },
      { family: 'F4', z: z4, eligible: z4 !== null, settleExcluded: settleEx },
      { family: 'F5', z: z5, eligible: z5 !== null, settleExcluded: false },
      { family: 'F6', z: z6, eligible: z6 !== null, settleExcluded: false }
    ];

    const adverse: FamilyId[] = [];
    const improving: FamilyId[] = [];
    for (const f of fams) {
      if (f.z === null) continue;
      // F1 inverted already: +z adverse
      // F2,F3,F5,F6: +z adverse (magnitude)
      // F4: +z (hot) adverse; -z improving cool
      if (f.family === 'F1') {
        if (f.z >= params.zEnter) adverse.push('F1');
        else if (f.z < params.zExit) improving.push('F1');
      } else if (f.family === 'F4') {
        if (f.z >= params.zEnter) adverse.push('F4');
        else if (f.z < params.zExit) improving.push('F4');
      } else if (f.family === 'F6') {
        if (f.z >= params.zEnter) adverse.push('F6');
      } else {
        // F2 F3 F5 magnitude-style: high z adverse; near-baseline is improving-eligible
        if (f.z >= params.zEnter) adverse.push(f.family);
        else if (f.z < params.zExit) improving.push(f.family);
      }
    }

    out.push({
      bucketIndex: b.bucketIndex,
      tEndSec: b.tEndSec,
      hardGapBefore: b.hardGapBefore,
      families: fams,
      adverse,
      improving
    });
  }
  return out;
}

export type MetroEventKind =
  | 'metro_structural_decline'
  | 'metro_structural_improvement'
  | 'metro_context_notice';

export interface MetroEvent {
  readonly kind: MetroEventKind;
  readonly bucketIndex: number;
  readonly tEndSec: number;
  readonly statement: string;
  readonly anomalyFlags: readonly string[];
  readonly metadata: Record<string, unknown>;
}

function independentVotes(families: readonly FamilyId[]): FamilyId[] {
  // F1+F5 pneumatic cluster => count as F1 only for independence
  const set = new Set(families.filter((f) => f !== 'F6'));
  if (set.has('F1') && set.has('F5')) set.delete('F5');
  return [...set];
}

function persistOk(
  evidence: readonly BucketEvidence[],
  endIdx: number,
  family: FamilyId,
  need: number,
  adverse: boolean
): boolean {
  let run = 0;
  for (let i = endIdx; i >= 0 && run < need; i--) {
    const e = evidence[i]!;
    if (e.hardGapBefore && i !== endIdx) break;
    const hit = adverse ? e.adverse.includes(family) : e.improving.includes(family);
    if (hit) run += 1;
    else break;
  }
  return run >= need;
}

/** Y-promotion + recovery + F6 context notices + anti-stack. */
export function buildMetroEvents(
  evidence: readonly BucketEvidence[],
  params: MetroParams = DEFAULT_METRO_PARAMS
): MetroEvent[] {
  const events: MetroEvent[] = [];
  let lastPromoteBi = -99999;
  let lastQuietStart = 0;
  let openDeteriorationBi: number | null = null;
  let lastRecoveryBi = -99999;

  // episode open flags per family for context
  for (let i = 0; i < evidence.length; i++) {
    const e = evidence[i]!;
    if (e.hardGapBefore) {
      // break continuity
      openDeteriorationBi = null;
    }
    // Rearm after long quiet without recovery (new material opportunity)
    if (
      openDeteriorationBi !== null &&
      e.bucketIndex - lastPromoteBi >= params.rearmQuietBuckets &&
      independentVotes(e.adverse.filter((f) => f !== 'F6')).length === 0
    ) {
      // still in quiet relative to last promote; allow future re-promote only after cooldown path
      // Keep block closed until full rearm quiet of non-adverse
    }
    if (
      openDeteriorationBi !== null &&
      e.bucketIndex - lastPromoteBi >= params.rearmQuietBuckets
    ) {
      // After rearm window, clear open block so a fresh multi-family meet can promote once
      let quietRun = true;
      for (let j = Math.max(0, i - params.rearmQuietBuckets + 1); j <= i; j++) {
        if (independentVotes(evidence[j]!.adverse.filter((f) => f !== 'F6')).length > 0) {
          quietRun = false;
          break;
        }
      }
      if (quietRun) openDeteriorationBi = null;
    }

    // F6 context notice (non-structural) — sparse: only on new adverse LPS episode start
    if (e.adverse.includes('F6') && persistOk(evidence, i, 'F6', Math.min(3, params.persistBuckets), true)) {
      const prev = i > 0 ? evidence[i - 1]!.adverse.includes('F6') : false;
      if (!prev) {
        events.push({
          kind: 'metro_context_notice',
          bucketIndex: e.bucketIndex,
          tEndSec: e.tEndSec,
          statement: 'F6 LPS context elevated at bucket ' + String(e.bucketIndex),
          anomalyFlags: ['f6_context'],
          metadata: { families: ['F6'], layerCFree: true }
        });
      }
    }

    // structural decline promotion
    const cand = e.adverse.filter((f) => f !== 'F6');
    const indep = independentVotes(cand).filter((f) => {
      const need = f === 'F4' ? params.persistBucketsThermal : params.persistBuckets;
      return persistOk(evidence, i, f, need, true);
    });
    // thermal solo ban
    const nonThermal = indep.filter((f) => f !== 'F4');
    const votes = indep.length >= 2 && nonThermal.length >= 1 ? indep : [];

    // span check: votes must appear within ySpanBuckets
    let spanOk = false;
    if (votes.length >= params.yMinFamilies) {
      const window: FamilyId[] = [];
      for (let j = Math.max(0, i - params.ySpanBuckets + 1); j <= i; j++) {
        const ej = evidence[j]!;
        if (ej.hardGapBefore && j > Math.max(0, i - params.ySpanBuckets + 1)) {
          // gap inside span invalidates
          window.length = 0;
        }
        for (const f of independentVotes(ej.adverse.filter((x) => x !== 'F6'))) {
          if (!window.includes(f) && persistOk(evidence, j, f, f === 'F4' ? params.persistBucketsThermal : params.persistBuckets, true)) {
            window.push(f);
          }
        }
      }
      const wNonTh = window.filter((f) => f !== 'F4');
      spanOk = window.length >= params.yMinFamilies && wNonTh.length >= 1;
    }

    const sincePromote = e.bucketIndex - lastPromoteBi;
    // While a deterioration block is open, do NOT stack additional decline promotes.
    // Re-promote only after recovery cleared openDeteriorationBi, with cooldown.
    const canPromote =
      spanOk &&
      openDeteriorationBi === null &&
      sincePromote >= params.cooldownBuckets;

    if (canPromote && votes.length >= params.yMinFamilies) {
      const used = independentVotes(
        (() => {
          const w: FamilyId[] = [];
          for (let j = Math.max(0, i - params.ySpanBuckets + 1); j <= i; j++) {
            for (const f of evidence[j]!.adverse) if (f !== 'F6' && !w.includes(f)) w.push(f);
          }
          return w;
        })()
      );
      events.push({
        kind: 'metro_structural_decline',
        bucketIndex: e.bucketIndex,
        tEndSec: e.tEndSec,
        statement: 'Structural decline promoted at bucket ' + String(e.bucketIndex) + ' families=' + used.join('+'),
        anomalyFlags: ['y_promote_decline', ...used.map((u) => 'fam_' + u)],
        metadata: {
          families: used,
          pneumaticCluster: used.includes('F1') || used.includes('F5'),
          layerCFree: true
        }
      });
      lastPromoteBi = e.bucketIndex;
      openDeteriorationBi = e.bucketIndex;
      lastQuietStart = e.bucketIndex;
    }

    // recovery: need prior deterioration, multi-family improving, comparable load (improving lists)
    // While deterioration block is open, recovery remains eligible (lookback applies only after block cleared).
    if (openDeteriorationBi !== null) {
      const imp = independentVotes(e.improving.filter((f) => f !== 'F6')).filter((f) =>
        persistOk(evidence, i, f, params.recoverPersistBuckets, false)
      );
      const impNonTh = imp.filter((f) => f !== 'F4');
      const recoverOk =
        imp.length >= params.yMinFamilies &&
        impNonTh.length >= 1 &&
        e.bucketIndex - lastRecoveryBi >= params.cooldownBuckets &&
        !e.hardGapBefore;
      // ensure improving persist window has no hard gap
      let gapInRecover = false;
      for (let j = Math.max(0, i - params.recoverPersistBuckets + 1); j <= i; j++) {
        if (j > Math.max(0, i - params.recoverPersistBuckets + 1) && evidence[j]!.hardGapBefore) gapInRecover = true;
      }
      if (recoverOk && !gapInRecover) {
        events.push({
          kind: 'metro_structural_improvement',
          bucketIndex: e.bucketIndex,
          tEndSec: e.tEndSec,
          statement: 'Structural recovery promoted at bucket ' + String(e.bucketIndex) + ' families=' + imp.join('+'),
          anomalyFlags: ['y_promote_recovery', ...imp.map((u) => 'fam_' + u)],
          metadata: { families: imp, priorDeclineBucket: openDeteriorationBi, layerCFree: true }
        });
        lastRecoveryBi = e.bucketIndex;
        openDeteriorationBi = null;
        lastQuietStart = e.bucketIndex;
      }
    }

    // quiet tracking: no adverse structural families
    if (independentVotes(e.adverse.filter((f) => f !== 'F6')).length === 0) {
      // keep lastQuietStart if already quiet; if was noisy, set
      if (i === 0 || independentVotes(evidence[i - 1]!.adverse.filter((f) => f !== 'F6')).length > 0) {
        lastQuietStart = e.bucketIndex;
      }
    }
  }
  return events;
}

export function buildAllMetroEvents(
  data: MetroLoadResult,
  params: MetroParams = DEFAULT_METRO_PARAMS
): { buckets: BucketAgg[]; evidence: BucketEvidence[]; events: MetroEvent[] } {
  const buckets = buildBuckets(data, params);
  const evidence = buildBucketEvidence(buckets, params);
  const events = buildMetroEvents(evidence, params);
  return { buckets, evidence, events };
}
