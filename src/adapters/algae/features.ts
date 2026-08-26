/**
 * ALGAE ADAPTER — leakage-safe causal evidence (v1).
 *
 * Four separate families (never collapsed):
 *   biomass trajectory | photo physiology | nutrient resource | shared env context
 *
 * All windows/thresholds EXPERIMENTAL (see DEFAULT_ALGAE_EVIDENCE_CONFIG).
 * Missing/stale => no observation (never treated as zero/normal).
 */
import type { TimedSeries, AlgaeRawExport, RacewayRaw } from './load.js';
import { finiteUpTo, seriesUpTo } from './load.js';

export const ALGAE_EVIDENCE_RULE_VERSION = 'algae-evidence-rules-v1';
export const ALGAE_ADAPTER_VERSION = 'algae-adapter-v1';

export interface AlgaeEvidenceConfig {
  /** EXPERIMENTAL: min finite samples in trailing window. */
  readonly windowSamples: number;
  /** EXPERIMENTAL: min relative change |end-start|/max(|start|,eps) to fire trajectory. */
  readonly relChangeMin: number;
  /** EXPERIMENTAL: min absolute OD change for biomass. */
  readonly densityAbsMin: number;
  /** EXPERIMENTAL: min absolute nitrate change. */
  readonly nitrateAbsMin: number;
  /** EXPERIMENTAL: min absolute PAM0 change. */
  readonly pamAbsMin: number;
  /** EXPERIMENTAL: days since last sample beyond which series is stale (no fire). */
  readonly staleDays: number;
  /** EXPERIMENTAL: cooldown days between same-family fires. */
  readonly cooldownDays: number;
  /** EXPERIMENTAL: PAM valid range (outside => anomaly, skip value). */
  readonly pamMin: number;
  readonly pamMax: number;
  /** EXPERIMENTAL: daily mean irradiance above this (W/m2) => context notice. */
  readonly irradianceDayMeanHigh: number;
  /** Checkpoint stride in days. */
  readonly checkpointStrideDays: number;
  readonly firstCheckpointDay: number;
  readonly lastCheckpointDay: number;
}

/** Frozen experimental config — do not tune after evaluation. */
export const DEFAULT_ALGAE_EVIDENCE_CONFIG: AlgaeEvidenceConfig = {
  windowSamples: 5,
  relChangeMin: 0.08,
  densityAbsMin: 0.03,
  nitrateAbsMin: 0.8,
  pamAbsMin: 0.04,
  staleDays: 14,
  cooldownDays: 10,
  pamMin: 0.0,
  pamMax: 1.2,
  irradianceDayMeanHigh: 250,
  checkpointStrideDays: 2,
  firstCheckpointDay: 5,
  lastCheckpointDay: 260
};

export type AlgaeEventKind =
  | 'biomass_growth'
  | 'biomass_decline'
  | 'nutrient_depletion'
  | 'nutrient_relief'
  | 'photo_stress'
  | 'photo_recovery'
  | 'env_context_notice';

export interface AlgaeEvidenceEvent {
  readonly kind: AlgaeEventKind;
  readonly family: 'biomass' | 'nutrient' | 'photo' | 'environment';
  readonly checkpointDay: number;
  readonly sampleTimeNum: number;
  readonly staleDays: number;
  readonly startValue: number;
  readonly endValue: number;
  readonly relChange: number;
  readonly windowN: number;
  readonly anomalyFlags: readonly string[];
  readonly statement: string;
}

export interface CheckpointAsOf {
  readonly day: number;
  readonly densityAge: number | null;
  readonly nitrateAge: number | null;
  readonly pam0Age: number | null;
  readonly densityLast: number | null;
  readonly nitrateLast: number | null;
  readonly pam0Last: number | null;
  readonly envDayMeanIrradiance: number | null;
  readonly envDayMeanTemp: number | null;
}

function lastFinite(pts: { t: number; v: number }[]): { t: number; v: number } | null {
  return pts.length ? pts[pts.length - 1]! : null;
}

function trailing(pts: { t: number; v: number }[], n: number): { t: number; v: number }[] {
  if (pts.length < n) return [];
  return pts.slice(pts.length - n);
}

function relChange(start: number, end: number): number {
  const denom = Math.max(Math.abs(start), 1e-6);
  return (end - start) / denom;
}

function filterPam(
  pts: { t: number; v: number }[],
  cfg: AlgaeEvidenceConfig
): { pts: { t: number; v: number }[]; flags: string[] } {
  const flags: string[] = [];
  const out: { t: number; v: number }[] = [];
  for (const p of pts) {
    if (p.v < cfg.pamMin || p.v > cfg.pamMax) {
      flags.push(`PAM_OUT_OF_RANGE t=${p.t.toFixed(2)} v=${p.v}`);
      continue; // skip anomalous value; do not impute
    }
    out.push(p);
  }
  return { pts: out, flags };
}

function meanInDay(series: TimedSeries, day: number): number | null {
  // causal day window [day-1, day]
  const lo = day - 1;
  const hi = day;
  let sum = 0;
  let n = 0;
  for (let i = 0; i < series.time_num.length; i++) {
    const t = series.time_num[i]!;
    if (t > hi) break;
    if (t <= lo) continue;
    const v = series.data[i];
    if (v !== null && Number.isFinite(v)) {
      // irradiance: ignore small negatives as sensor noise (still not imputed as zero biology)
      const use = v < 0 ? 0 : v;
      sum += use;
      n++;
    }
  }
  return n > 0 ? sum / n : null;
}

export function asOfSnapshot(
  raceway: RacewayRaw,
  sharedEnv: AlgaeRawExport['sharedEnvironment'],
  day: number,
  cfg: AlgaeEvidenceConfig = DEFAULT_ALGAE_EVIDENCE_CONFIG
): CheckpointAsOf {
  const dens = finiteUpTo(raceway.series['density']!, day);
  const nit = finiteUpTo(raceway.series['nitrate']!, day);
  const pamRaw = finiteUpTo(raceway.series['PAM0']!, day);
  const pam = filterPam(pamRaw, cfg).pts;
  const dL = lastFinite(dens);
  const nL = lastFinite(nit);
  const pL = lastFinite(pam);
  return {
    day,
    densityAge: dL ? day - dL.t : null,
    nitrateAge: nL ? day - nL.t : null,
    pam0Age: pL ? day - pL.t : null,
    densityLast: dL?.v ?? null,
    nitrateLast: nL?.v ?? null,
    pam0Last: pL?.v ?? null,
    envDayMeanIrradiance: meanInDay(sharedEnv['irradiance']!, day),
    envDayMeanTemp: meanInDay(sharedEnv['temperature']!, day)
  };
}

function tryTrajectory(
  kindPos: AlgaeEventKind,
  kindNeg: AlgaeEventKind,
  family: AlgaeEvidenceEvent['family'],
  pts: { t: number; v: number }[],
  day: number,
  absMin: number,
  cfg: AlgaeEvidenceConfig,
  label: string,
  anomalyFlags: readonly string[]
): AlgaeEvidenceEvent | null {
  const win = trailing(pts, cfg.windowSamples);
  if (win.length < cfg.windowSamples) return null;
  const last = win[win.length - 1]!;
  const age = day - last.t;
  if (age > cfg.staleDays) return null; // stale => unknown, not zero
  const start = win[0]!.v;
  const end = last.v;
  const abs = Math.abs(end - start);
  const rc = relChange(start, end);
  if (abs < absMin && Math.abs(rc) < cfg.relChangeMin) return null;
  if (Math.abs(rc) < cfg.relChangeMin && abs < absMin * 2) return null;
  const growing = end > start;
  if (!growing && !(end < start)) return null;
  const kind = growing ? kindPos : kindNeg;
  // require consistent direction sign with magnitude
  if (growing && rc < cfg.relChangeMin && abs < absMin) return null;
  if (!growing && rc > -cfg.relChangeMin && abs < absMin) return null;
  if (growing && end <= start) return null;
  if (!growing && end >= start) return null;
  // final gate: need either rel or abs
  const strong = Math.abs(rc) >= cfg.relChangeMin || abs >= absMin;
  if (!strong) return null;
  const dir = growing ? 'increase' : 'decrease';
  return {
    kind,
    family,
    checkpointDay: day,
    sampleTimeNum: last.t,
    staleDays: age,
    startValue: start,
    endValue: end,
    relChange: rc,
    windowN: win.length,
    anomalyFlags,
    statement:
      `${label} ${dir} over last ${win.length} causal samples ` +
      `(${start.toFixed(4)} → ${end.toFixed(4)}, rel=${rc.toFixed(3)}, ` +
      `age=${age.toFixed(2)}d, sample_t=${last.t.toFixed(2)}).`
  };
}

export interface EvidenceExtractResult {
  readonly events: readonly AlgaeEvidenceEvent[];
  readonly asOf: CheckpointAsOf;
}

/**
 * Extract NEW evidence events at checkpoint day, applying family cooldowns
 * against previously emitted events (caller accumulates).
 */
export function extractEvidenceAtDay(
  raceway: RacewayRaw,
  sharedEnv: AlgaeRawExport['sharedEnvironment'],
  day: number,
  priorEvents: readonly AlgaeEvidenceEvent[],
  cfg: AlgaeEvidenceConfig = DEFAULT_ALGAE_EVIDENCE_CONFIG
): EvidenceExtractResult {
  const asOf = asOfSnapshot(raceway, sharedEnv, day, cfg);
  const events: AlgaeEvidenceEvent[] = [];

  const lastFire = (family: AlgaeEvidenceEvent['family']): number => {
    let m = -Infinity;
    for (const e of priorEvents) if (e.family === family) m = Math.max(m, e.checkpointDay);
    for (const e of events) if (e.family === family) m = Math.max(m, e.checkpointDay);
    return m;
  };
  const cooled = (family: AlgaeEvidenceEvent['family']): boolean =>
    day - lastFire(family) >= cfg.cooldownDays || lastFire(family) === -Infinity;

  // Biomass
  if (cooled('biomass')) {
    const dens = finiteUpTo(raceway.series['density']!, day);
    const ev = tryTrajectory(
      'biomass_growth',
      'biomass_decline',
      'biomass',
      dens,
      day,
      cfg.densityAbsMin,
      cfg,
      'Biomass (OD density)',
      []
    );
    if (ev) events.push(ev);
  }

  // Nutrients (nitrate primary)
  if (cooled('nutrient')) {
    const nit = finiteUpTo(raceway.series['nitrate']!, day);
    // depletion = decrease => kindNeg path but mapped: decrease => nutrient_depletion
    const win = trailing(nit, cfg.windowSamples);
    if (win.length >= cfg.windowSamples) {
      const last = win[win.length - 1]!;
      const age = day - last.t;
      if (age <= cfg.staleDays) {
        const start = win[0]!.v;
        const end = last.v;
        const abs = Math.abs(end - start);
        const rc = relChange(start, end);
        const strong = Math.abs(rc) >= cfg.relChangeMin || abs >= cfg.nitrateAbsMin;
        if (strong && end < start) {
          events.push({
            kind: 'nutrient_depletion',
            family: 'nutrient',
            checkpointDay: day,
            sampleTimeNum: last.t,
            staleDays: age,
            startValue: start,
            endValue: end,
            relChange: rc,
            windowN: win.length,
            anomalyFlags: [],
            statement:
              `Nitrate depletion over last ${win.length} causal samples ` +
              `(${start.toFixed(3)} → ${end.toFixed(3)}, rel=${rc.toFixed(3)}, age=${age.toFixed(2)}d).`
          });
        } else if (strong && end > start) {
          events.push({
            kind: 'nutrient_relief',
            family: 'nutrient',
            checkpointDay: day,
            sampleTimeNum: last.t,
            staleDays: age,
            startValue: start,
            endValue: end,
            relChange: rc,
            windowN: win.length,
            anomalyFlags: [],
            statement:
              `Nitrate relief/rebound over last ${win.length} causal samples ` +
              `(${start.toFixed(3)} → ${end.toFixed(3)}, rel=${rc.toFixed(3)}, age=${age.toFixed(2)}d).`
          });
        }
      }
    }
  }

  // Photo (PAM0 only — PAM16 anomaly excluded by range filter if used later)
  if (cooled('photo')) {
    const pamRaw = finiteUpTo(raceway.series['PAM0']!, day);
    const { pts: pam, flags } = filterPam(pamRaw, cfg);
    // Also surface PAM16 anomaly provenance without using it as evidence value
    const pam16 = seriesUpTo(raceway.series['PAM16']!, day);
    const anomalyFlags = [...flags];
    for (const p of pam16) {
      if (p.v !== null && (p.v < cfg.pamMin || p.v > cfg.pamMax)) {
        anomalyFlags.push(`PAM16_ANOMALY_IGNORED t=${p.t.toFixed(2)} v=${p.v}`);
      }
    }
    const win = trailing(pam, cfg.windowSamples);
    if (win.length >= cfg.windowSamples) {
      const last = win[win.length - 1]!;
      const age = day - last.t;
      if (age <= cfg.staleDays) {
        const start = win[0]!.v;
        const end = last.v;
        const abs = Math.abs(end - start);
        const rc = relChange(start, end);
        const strong = Math.abs(rc) >= cfg.relChangeMin || abs >= cfg.pamAbsMin;
        if (strong && end < start) {
          events.push({
            kind: 'photo_stress',
            family: 'photo',
            checkpointDay: day,
            sampleTimeNum: last.t,
            staleDays: age,
            startValue: start,
            endValue: end,
            relChange: rc,
            windowN: win.length,
            anomalyFlags,
            statement:
              `PAM0 photosynthetic yield decline over last ${win.length} causal samples ` +
              `(${start.toFixed(3)} → ${end.toFixed(3)}, rel=${rc.toFixed(3)}, age=${age.toFixed(2)}d).`
          });
        } else if (strong && end > start) {
          events.push({
            kind: 'photo_recovery',
            family: 'photo',
            checkpointDay: day,
            sampleTimeNum: last.t,
            staleDays: age,
            startValue: start,
            endValue: end,
            relChange: rc,
            windowN: win.length,
            anomalyFlags,
            statement:
              `PAM0 photosynthetic yield recovery over last ${win.length} causal samples ` +
              `(${start.toFixed(3)} → ${end.toFixed(3)}, rel=${rc.toFixed(3)}, age=${age.toFixed(2)}d).`
          });
        }
      }
    }
  }

  // Shared environment context — at most one notice per cooldown, zero structural weight in domain
  if (cooled('environment')) {
    const meanIrr = asOf.envDayMeanIrradiance;
    if (meanIrr !== null && meanIrr >= cfg.irradianceDayMeanHigh) {
      events.push({
        kind: 'env_context_notice',
        family: 'environment',
        checkpointDay: day,
        sampleTimeNum: day,
        staleDays: 0,
        startValue: meanIrr,
        endValue: meanIrr,
        relChange: 0,
        windowN: 1,
        anomalyFlags: ['SHARED_ENV_NOT_RACEWAY_SPECIFIC'],
        statement:
          `Shared environmental context: day-mean irradiance ${meanIrr.toFixed(1)} W/m² ` +
          `on causal day window ending ${day} (not independent raceway corroboration).`
      });
    }
  }

  return { events, asOf };
}

export function checkpointDays(cfg: AlgaeEvidenceConfig = DEFAULT_ALGAE_EVIDENCE_CONFIG): number[] {
  const days: number[] = [];
  for (let d = cfg.firstCheckpointDay; d <= cfg.lastCheckpointDay; d += cfg.checkpointStrideDays) {
    days.push(d);
  }
  return days;
}
