/**
 * MILLING ADAPTER — v4 evidence layer (Milestone 4).
 *
 * Windowed time-domain + frequency-family proxies so transient and
 * channel-asymmetric wear signatures are not diluted into whole-run RMS.
 * The PENOCH CORE (src/penoch/) is NOT modified. VB never read here —
 * only the post-hoc eval tool. Thresholds fixed AFTER the signal study
 * (artifacts/milling-v4-signal-study.md) and BEFORE the head-to-head.
 */
import type { MatStruct } from './matfile.js';

export const EVIDENCE_RULE_VERSION_V4 = 'milling-evidence-rules-v4';

export interface MillingConfigV4 {
  readonly baselineRuns: number;
  readonly ratioThreshold: number;
  readonly minChannels: number;
  readonly accelerationRatio: number;
  readonly cooldownRuns: number;
  readonly instabilityGap: number;
  readonly strongSingleRatio: number;
  readonly windows: number;
  readonly burstMargin: number;
  readonly burstFrac: number;
    readonly windowRatioThreshold: number;
  readonly hfShiftRatio: number;
  readonly hfShiftFrac: number;
  readonly burstExcursionRatio: number;
}

export const DEFAULT_MILLING_CONFIG_V4: MillingConfigV4 = {
  baselineRuns: 3, ratioThreshold: 1.25, minChannels: 2, accelerationRatio: 1.8,
  cooldownRuns: 1, instabilityGap: 0.9, strongSingleRatio: 2.2,
  windows: 10, burstMargin: 1.35, burstFrac: 0.25,
    windowRatioThreshold: 1.3, hfShiftRatio: 1.8, hfShiftFrac: 0.4,
  burstExcursionRatio: 1.8 // dedicated asymmetric path; coherent path keeps strongSingleRatio
};

const DYNAMIC_CHANNELS = ['vib_spindle', 'vib_table', 'AE_spindle', 'AE_table'] as const;
const NUMBERS = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)) : [];
const round4 = (v: number): number => (Number.isFinite(v) ? Math.round(v * 10000) / 10000 : NaN);

function rms(a: readonly number[]): number {
  if (a.length === 0) return NaN;
  let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i];
  return Math.sqrt(s / a.length);
}
function mean(a: readonly number[]): number {
  return a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN;
}
function median(a: number[]): number {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}
/** HF energy-ratio proxy: energy(first-difference)/total-energy. */
function hfRatio(a: readonly number[]): number {
  let d = 0, t = 0;
  for (let i = 1; i < a.length; i++) { const dd = a[i] - a[i - 1]; d += dd * dd; }
  for (let i = 0; i < a.length; i++) t += a[i] * a[i];
  return t === 0 ? 0 : d / t;
}
function kurtosis(a: readonly number[]): number {
  if (a.length === 0) return NaN;
  const m = mean(a);
  let m2 = 0, m4 = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - m; m2 += d * d; m4 += d ** 4; }
  m2 /= a.length; m4 /= a.length;
  return m2 === 0 ? 0 : m4 / (m2 * m2);
}
function windowSplit<T>(a: readonly T[], n: number): T[][] {
  const w = Math.max(1, Math.floor(a.length / n));
  const out: T[][] = [];
  for (let i = 0; i < n; i++) out.push(a.slice(i * w, (i + 1) * w));
  if (a.length > n * w) out[n - 1] = a.slice((n - 1) * w);
  return out;
}

export interface ChannelWindows {
  readonly medianRMS: number;
  readonly maxWindowRMS: number;
  readonly maxExcursion: number;
  readonly hfMedian: number;
  readonly burstWindows: number;
  readonly persistWindows: number;       // set in evidence step
  readonly persHFWindows: number;        // set in evidence step
  readonly kurtosisMax: number;
  readonly rmsPer: number[];
  readonly hfPer: number[];
}
export interface RunFeaturesV4 {
  readonly caseId: number; readonly run: number; readonly smcDcMean: number;
  readonly perChannel: Readonly<Record<string, ChannelWindows>>;
  readonly ratios: Readonly<Record<string, { rms: number; hf: number }>>;
}
export interface CaseBaselineV4 {
  readonly medians: Readonly<Record<string, number>>;
  readonly hfMed: Readonly<Record<string, number>>;
}
export type BaselinesByCaseV4 = ReadonlyMap<number, CaseBaselineV4>;

export type EvidenceKindV4 =
  | 'wear_coherent_drift' | 'wear_acceleration'
  | 'transient_burst_evidence' | 'spectral_shift_evidence'
  | 'efficiency_drift' | 'process_instability';
export interface EvidenceEventV4 {
  readonly kind: EvidenceKindV4; readonly caseId: number; readonly run: number;
  readonly kChannels: number; readonly medianRatio: number;
  readonly detail: Readonly<Record<string, unknown>>;
}
export interface CheckpointTraceV4 {
  readonly run: number; readonly kChannels: number; readonly medianRatio: number;
  readonly fired: boolean; readonly reason: string;
}
export interface EvidenceResultV4 {
  readonly events: EvidenceEventV4[]; readonly trace: CheckpointTraceV4[];
  readonly firstEvaluableRun: number; readonly lastRun: number;
}

function channelWindows(sig: readonly number[], cfg: MillingConfigV4): ChannelWindows {
  if (sig.length === 0) {
    return { medianRMS: NaN, maxWindowRMS: NaN, maxExcursion: 0, hfMedian: 0,
      burstWindows: 0, persistWindows: 0, persHFWindows: 0, kurtosisMax: 0, rmsPer: [], hfPer: [] };
  }
  const ws = windowSplit(sig, cfg.windows);
  const rmsPer = ws.map(rms);
  const hfPer = ws.map(hfRatio);
  const med = median(rmsPer);
  const maxw = Math.max(...rmsPer);
  return { medianRMS: med, maxWindowRMS: maxw, maxExcursion: med > 0 ? maxw / med : 0,
    hfMedian: median(hfPer), burstWindows: rmsPer.filter((r) => r > med * cfg.burstMargin).length,
    persistWindows: 0, persHFWindows: 0, kurtosisMax: Math.max(...ws.map(kurtosis)), rmsPer, hfPer };
}
export function extractRunFeaturesV4(
  runs: readonly MatStruct[], cfg: MillingConfigV4 = DEFAULT_MILLING_CONFIG_V4
): RunFeaturesV4[] {
  return runs.map((r) => {
    const perChannel: Record<string, ChannelWindows> = {};
    for (const ch of DYNAMIC_CHANNELS) perChannel[ch] = channelWindows(NUMBERS(r[ch]), cfg);
    return { caseId: Number(r['case']), run: Number(r['run']),
      smcDcMean: mean(NUMBERS(r['smcDC'])), perChannel, ratios: {} } as RunFeaturesV4;
  });
}

export function computeBaselinesV4(
  features: readonly RunFeaturesV4[], cfg: MillingConfigV4
): BaselinesByCaseV4 {
  const byCase = new Map<number, RunFeaturesV4[]>();
  for (const f of features) (byCase.get(f.caseId) ?? byCase.set(f.caseId, []).get(f.caseId)!).push(f);
  const out = new Map<number, CaseBaselineV4>();
  for (const [caseId, list] of byCase) {
    const head = list.slice(0, cfg.baselineRuns);
    const medians: Record<string, number> = {}, hfMed: Record<string, number> = {};
    for (const ch of DYNAMIC_CHANNELS) {
      medians[ch] = median(head.map((f) => f.perChannel[ch].medianRMS).filter(Number.isFinite));
      hfMed[ch] = median(head.map((f) => f.perChannel[ch].hfMedian).filter(Number.isFinite));
    }
    out.set(caseId, { medians, hfMed });
  }
  return out;
}

function withPersistence(f: RunFeaturesV4, base: CaseBaselineV4, cfg: MillingConfigV4): RunFeaturesV4 {
  const perChannel: Record<string, ChannelWindows> = {};
  for (const ch of DYNAMIC_CHANNELS) {
    const cw = f.perChannel[ch];
    const bRMS = base.medians[ch] > 0 ? base.medians[ch] : NaN;
    const bHF = base.hfMed[ch] > 0 ? base.hfMed[ch] : NaN;
    perChannel[ch] = { ...cw,
      persistWindows: cw.rmsPer.filter((r) => bRMS > 0 && r > bRMS * cfg.windowRatioThreshold).length,
      persHFWindows: cw.hfPer.filter((h) => bHF > 0 && h > bHF * cfg.hfShiftRatio).length };
  }
  return { ...f, perChannel };
}
export function extractEvidenceV4(
  features: readonly RunFeaturesV4[],
  cfg: MillingConfigV4 = DEFAULT_MILLING_CONFIG_V4,
  upToRun: number = Number.POSITIVE_INFINITY
): EvidenceResultV4 {
  const available = features.filter((f) => Number.isFinite(f.smcDcMean)).sort((a, b) => a.run - b.run);
  if (available.length === 0) {
    return { events: [], trace: [], firstEvaluableRun: cfg.baselineRuns + 1, lastRun: 0 };
  }
  const caseId = available[0].caseId;
  const lastRun = available[available.length - 1].run;
  const base = computeBaselinesV4(available.slice(0, cfg.baselineRuns), cfg).get(caseId);
  if (!base) return { events: [], trace: [], firstEvaluableRun: cfg.baselineRuns + 1, lastRun };

  const aug = available.map((f) => withPersistence(f, base, cfg)).map((f) => {
    const ratios = Object.fromEntries(DYNAMIC_CHANNELS.map((ch) => {
      const rms = base.medians[ch] > 0 ? round4(f.perChannel[ch].medianRMS / base.medians[ch]) : 0;
      const hf = base.hfMed[ch] > 0 ? round4(f.perChannel[ch].hfMedian / base.hfMed[ch]) : 0;
      return [ch, { rms, hf }];
    }));
    return { ...f, ratios };
  });

  const events: EvidenceEventV4[] = [];
  const trace: CheckpointTraceV4[] = [];
  let lastFireRun = Number.NEGATIVE_INFINITY;

  for (let idx = cfg.baselineRuns; idx < available.length; idx++) {
    const f = aug[idx];
    if (f.run > upToRun) break; // leakage gate
    const ratios = f.ratios as Record<string, { rms: number; hf: number }>;
    const rVals = Object.values(ratios).map((r) => r.rms);
    const k = rVals.filter((v) => v >= cfg.ratioThreshold).length;
    const medRatio = [...rVals].sort((a, b) => a - b)[Math.floor(rVals.length / 2)];
    const maxRatio = Math.max(...rVals);
    const worst = k > 0
      ? (Object.entries(ratios) as [string, { rms: number; hf: number }][]).reduce((a, b) => (b[1].rms > a[1].rms ? b : a))
      : (['n/a', { rms: 0, hf: 0 }] as [string, { rms: number; hf: number }]);

    let fired = false; let reason = '';
    if (idx === cfg.baselineRuns) reason = 'warm-up window (calibration adjacent)';
    else if (f.run - lastFireRun < cfg.cooldownRuns) reason = `cooldown (${f.run - lastFireRun} < ${cfg.cooldownRuns})`;
    else {
      const pc = f.perChannel;
      const minWin = Math.ceil(cfg.windows * cfg.burstFrac);

      // (1) ASYMMETRIC-BUT-STRUCTURED single-channel transient burst
      let burstCh = '', burstBest = 0;
      for (const ch of DYNAMIC_CHANNELS) {
                const cw = pc[ch]; const rr = ratios[ch].rms;
        if (rr >= cfg.windowRatioThreshold && cw.persistWindows >= minWin
            && cw.maxExcursion >= cfg.burstExcursionRatio && cw.persistWindows > burstBest) {
          burstBest = cw.persistWindows; burstCh = ch;
        }
      }
      if (burstCh) { fired = true; reason = 'transient_burst_evidence'; lastFireRun = f.run;
        events.push({ kind: 'transient_burst_evidence', caseId, run: f.run, kChannels: k,
          medianRatio: ratios[burstCh].rms,
          detail: { channel: burstCh, persistWindows: burstBest, maxExcursion: round4(pc[burstCh].maxExcursion),
            burstDensity: round4(pc[burstCh].burstWindows / cfg.windows), kurtMax: round4(pc[burstCh].kurtosisMax) } }); }

      // (2) SPECTRAL-SHIFT family (HF energy-proxy)
      let specCh = '', specBest = 0;
      for (const ch of DYNAMIC_CHANNELS) {
        const cw = pc[ch];
        if (ratios[ch].hf >= cfg.hfShiftRatio && cw.persHFWindows >= Math.ceil(cfg.windows * cfg.hfShiftFrac) && cw.persHFWindows > specBest) {
          specBest = cw.persHFWindows; specCh = ch;
        }
      }
            if (specCh) { fired = true; reason = reason || 'spectral_shift_evidence'; lastFireRun = f.run;
        events.push({ kind: 'spectral_shift_evidence', caseId, run: f.run, kChannels: k, medianRatio: round4(medRatio),
          detail: { channel: specCh, hfRatio: ratios[specCh].hf, persHFWindows: specBest } }); }

      // (3) COHERENT / ACCELERATION family (retained)
      if (k >= cfg.minChannels || maxRatio >= cfg.strongSingleRatio) {
        fired = true; reason = reason || (medRatio >= cfg.accelerationRatio ? 'wear_acceleration' : 'wear_coherent_drift'); lastFireRun = f.run;
        const kind = medRatio >= cfg.accelerationRatio ? 'wear_acceleration' : 'wear_coherent_drift';
        events.push({ kind, caseId, run: f.run, kChannels: k, medianRatio: round4(medRatio),
          detail: { worstChannel: worst[0], worstRatio: worst[1].rms, kChannels: k } });
      }

      // (4) process instability (table-vs-spindle disagreement) — retained
      if (Math.abs(ratios['vib_table'].rms - ratios['vib_spindle'].rms) >= cfg.instabilityGap) {
        fired = true; reason = reason || 'process_instability';
                events.push({ kind: 'process_instability', caseId, run: f.run, kChannels: k, medianRatio: round4(medRatio),
          detail: { vibTable: ratios['vib_table'].rms, vibSpindle: ratios['vib_spindle'].rms,
            gap: round4(Math.abs(ratios['vib_table'].rms - ratios['vib_spindle'].rms)) } });
      }
    }
    trace.push({ run: f.run, kChannels: k, medianRatio: round4(medRatio), fired, reason });
  }
  return { events, trace, firstEvaluableRun: cfg.baselineRuns + 1, lastRun };
}


