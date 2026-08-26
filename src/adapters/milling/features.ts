/**
 * MILLING ADAPTER — deterministic run-level features (Milestone 3).
 *
 * Evidence model derived from DATA_TEST2 structure (milling-profile.md):
 *   RAW high-rate channels -> per-run summary features
 *     -> per-CASE baseline (first BASELINE_RUNS runs, leakage-safe)
 *     -> ratio deviations -> coherent / relational evidence events
 *
 * HARD LEAKAGE RULE: at run N only runs <= N are used (`upToRun` filters
 * FIRST). VB wear labels are NEVER read here — only by the post-hoc
 * evaluation tool.
 */
import type { MatStruct } from './matfile.js';

export const EVIDENCE_RULE_VERSION = 'milling-evidence-rules-v3';

export interface MillingConfig {
  readonly baselineRuns: number;
  readonly ratioThreshold: number;
  readonly minChannels: number;
  readonly accelerationRatio: number;
  readonly cooldownRuns: number;
  readonly instabilityGap: number;
  /** v3: a SINGLE channel this elevated constitutes evidence by itself
   *  (milling channels are heterogeneous; uniform co-motion is not expected). */
  readonly strongSingleRatio: number;
}

export const DEFAULT_MILLING_CONFIG: MillingConfig = {
  baselineRuns: 3,
  ratioThreshold: 1.25,
  minChannels: 3,
  accelerationRatio: 1.8,
  cooldownRuns: 2,
  instabilityGap: 0.9,
  strongSingleRatio: 2.2
};

const DYNAMIC_CHANNELS = ['vib_spindle', 'vib_table', 'AE_spindle', 'AE_table'] as const;

const rms = (a: readonly number[]): number => {
  if (a.length === 0) return NaN;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * a[i];
  return Math.sqrt(s / a.length);
};
const mean = (a: readonly number[]): number => {
  if (a.length === 0) return NaN;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s / a.length;
};
const numbersOf = (v: unknown): number[] =>
  Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)) : [];
const round4 = (v: number): number => Math.round(v * 10000) / 10000;

export interface RunFeatures {
  readonly caseId: number;
  readonly run: number;
  readonly smcDcMean: number;
  readonly rms: Readonly<Record<string, number>>;
}

export function extractRunFeatures(runs: readonly MatStruct[]): RunFeatures[] {
  const out: RunFeatures[] = [];
  for (const r of runs) {
    const rmsMap: Record<string, number> = {};
    for (const ch of DYNAMIC_CHANNELS) rmsMap[ch] = rms(numbersOf(r[ch]));
    out.push({
      caseId: Number(r['case']),
      run: Number(r['run']),
      smcDcMean: mean(numbersOf(r['smcDC'])),
      rms: rmsMap
    });
  }
  return out;
}

export interface CaseBaseline { readonly medians: Readonly<Record<string, number>> }
export type BaselinesByCase = ReadonlyMap<number, CaseBaseline>;

/** Medians use ONLY the first baselineRuns of each case (leakage-safe). */
export function computeBaselines(features: readonly RunFeatures[], cfg: MillingConfig): BaselinesByCase {
  const byCase = new Map<number, RunFeatures[]>();
  for (const f of features) {
    const l = byCase.get(f.caseId) ?? [];
    l.push(f);
    byCase.set(f.caseId, l);
  }
  const out = new Map<number, CaseBaseline>();
  for (const [caseId, list] of byCase) {
    const head = list.slice(0, cfg.baselineRuns);
    const keys = ['smcDcMean', ...DYNAMIC_CHANNELS.map((c) => `rms:${c}`)];
    const medians: Record<string, number> = {};
    for (const key of keys) {
      const vals = head
        .map((f) => (key === 'smcDcMean' ? f.smcDcMean : f.rms[key.slice(4)]))
        .filter((v) => Number.isFinite(v))
        .sort((a, b) => a - b);
      medians[key] = vals.length ? vals[Math.floor(vals.length / 2)] : NaN;
    }
    out.set(caseId, { medians });
  }
  return out;
}
export interface EvidenceEvent {
  readonly kind: 'wear_coherent_drift' | 'wear_acceleration' | 'efficiency_drift' | 'process_instability';
  readonly caseId: number;
  readonly run: number;
  readonly kChannels: number;
  readonly medianRatio: number;
  readonly worstChannel?: string;
  readonly worstRatio?: number;
  readonly dcRatio?: number;
  readonly detail: Readonly<Record<string, number>>;
}

export interface CheckpointTrace {
  readonly run: number;
  readonly kChannels: number;
  readonly medianRatio: number;
  readonly fired: boolean;
  readonly reason: string;
}

export interface EvidenceResult {
  readonly events: EvidenceEvent[];
  readonly trace: CheckpointTrace[];
  readonly firstEvaluableRun: number;
  readonly lastRun: number;
}

/**
 * Coherent + relational milling evidence for ONE tool's run sequence.
 * `upToRun` enforces the target-leakage boundary ("state after run N").
 */
export function extractMillingEvidence(
  features: readonly RunFeatures[],
  cfg: MillingConfig = DEFAULT_MILLING_CONFIG,
  upToRun: number = Number.POSITIVE_INFINITY
): EvidenceResult {
  const available = features
    .filter((f) => Number.isFinite(f.smcDcMean))
    .sort((a, b) => a.run - b.run); // canonicalize: run order defines time
  if (available.length === 0) {
    return { events: [], trace: [], firstEvaluableRun: cfg.baselineRuns + 1, lastRun: 0 };
  }
  const caseId = available[0].caseId;
  const lastRun = available[available.length - 1].run;
  const base = computeBaselines(available.slice(0, cfg.baselineRuns), cfg).get(caseId)!;

  const events: EvidenceEvent[] = [];
  const trace: CheckpointTrace[] = [];
  let lastFireRun = Number.NEGATIVE_INFINITY;
  let prevRatios: Record<string, number> | null = null;

  for (let idx = cfg.baselineRuns; idx < available.length; idx++) {
    const f = available[idx];
    if (f.run > upToRun) break; // <-- TARGET-LEAKAGE GATE

    const ratios: Record<string, number> = {};
    for (const ch of DYNAMIC_CHANNELS) {
      ratios[ch] = base.medians[`rms:${ch}`] > 0 ? round4(f.rms[ch] / base.medians[`rms:${ch}`]) : 0;
    }
    const vals = Object.values(ratios);
    const k = vals.filter((v) => v >= cfg.ratioThreshold).length;
    const sortedVals = [...vals].sort((a, b) => a - b);
    const medRatio = sortedVals[Math.floor(sortedVals.length / 2)];
    const dcr = base.medians['smcDcMean'] > 0 ? round4(f.smcDcMean / base.medians['smcDcMean']) : NaN;

    let fired = false;
    let reason: string;
    const maxRatio = Math.max(...vals);
    if (idx === cfg.baselineRuns) reason = 'warm-up window (calibration adjacent)';
    else if (f.run - lastFireRun < cfg.cooldownRuns) reason = `cooldown (${f.run - lastFireRun} < ${cfg.cooldownRuns})`;
    else if (k < cfg.minChannels && maxRatio < cfg.strongSingleRatio)
      reason = `coherence ${k}/4 < ${cfg.minChannels} and max ${maxRatio} < ${cfg.strongSingleRatio}`;
    else {
      fired = true;
      const kind = medRatio >= cfg.accelerationRatio ? 'wear_acceleration' : 'wear_coherent_drift';
      reason = kind;
      lastFireRun = f.run;
      const worst = Object.entries(ratios).reduce((a, b) => (b[1] > a[1] ? b : a));
      events.push({ kind, caseId, run: f.run, kChannels: k, medianRatio: medRatio, worstChannel: worst[0], worstRatio: worst[1], dcRatio: dcr, detail: { ...ratios } });

      // RELATIONAL EVIDENCE — machining-efficiency drift:
      // spindle current and vibration diverge while both clearly elevated.
      if (Number.isFinite(dcr) && dcr >= cfg.ratioThreshold && Math.abs(dcr - medRatio) >= 0.5) {
        events.push({
          kind: 'efficiency_drift', caseId, run: f.run, kChannels: k, medianRatio: medRatio,
          dcRatio: dcr, detail: { vibSpindleRatio: ratios['vib_spindle'], gap: round4(Math.abs(dcr - medRatio)) }
        });
      }
    }

    // RELATIONAL EVIDENCE — process instability (vib_table vs vib_spindle
    // disagree); may fire independently and may RECOVER (non-monotonic).
    if (prevRatios && Math.abs(ratios['vib_table'] - ratios['vib_spindle']) >= cfg.instabilityGap) {
      events.push({
        kind: 'process_instability', caseId, run: f.run, kChannels: k, medianRatio: medRatio,
        detail: { vibTable: ratios['vib_table'], vibSpindle: ratios['vib_spindle'], gap: round4(Math.abs(ratios['vib_table'] - ratios['vib_spindle'])) }
      });
    }
    prevRatios = ratios;

    trace.push({ run: f.run, kChannels: k, medianRatio: medRatio, fired, reason });
  }

  return { events, trace, firstEvaluableRun: cfg.baselineRuns + 1, lastRun };
}

