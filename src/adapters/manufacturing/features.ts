/**
 * MANUFACTURING ADAPTER — leakage-safe trajectory features (Milestone 2).
 *
 * Evidence model (artifacts/cmapss-profile.md):
 *   RAW MEASUREMENT -> per-engine baseline (first BASE_CYCLES cycles)
 *     -> trailing-window deviation z per cohort sensor
 *     -> coherent-cohort evidence event (k-of-12 + median z)
 *
 * HARD LEAKAGE RULE: everything computable at cycle N uses only rows with
 * cycle <= N (`upToCycle` filters FIRST). RUL/test files are unreachable.
 */
import type { CmapssRow } from './parse.js';
import { COHORT_RISING, COHORT_FALLING } from '../../../domains/manufacturing/cmapss-fd001-domain.js';

export const EVIDENCE_RULE_VERSION = 'mfg-evidence-rules-v1';

export interface CohortConfig {
  readonly baseCycles: number;
  readonly window: number;
  readonly stride: number;
  readonly zThreshold: number;
  readonly minSensors: number;
  readonly accelerationZ: number;
  readonly cooldown: number;
}

export const DEFAULT_COHORT_CONFIG: CohortConfig = {
  baseCycles: 20,
  window: 15,
  stride: 10,
  zThreshold: 0.75,
  minSensors: 7,
  accelerationZ: 2.0,
  cooldown: 15
};

const COHORT: ReadonlyArray<{ id: string; index: number; direction: 1 | -1 }> = [
  ...COHORT_RISING.map((id) => ({ id, index: Number(id.slice(1)) - 1, direction: 1 as const })),
  ...COHORT_FALLING.map((id) => ({ id, index: Number(id.slice(1)) - 1, direction: -1 as const }))
];

const mean = (a: readonly number[]): number => a.reduce((s, x) => s + x, 0) / a.length;
const std = (a: readonly number[]): number => {
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length);
};
const median = (a: readonly number[]): number => {
  const s = [...a].sort((x, y) => x - y);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const round4 = (v: number): number => Math.round(v * 10000) / 10000;

export interface SensorBaseline { readonly mean: number; readonly sigma: number }
export type EngineBaseline = ReadonlyMap<string, SensorBaseline>;

/** Baseline uses ONLY cycles <= baseCycles of THIS engine (leakage-safe). */
export function computeBaseline(engineRows: readonly CmapssRow[], baseCycles: number): EngineBaseline {
  const head = engineRows.filter((r) => r.cycle <= baseCycles);
  const map = new Map<string, SensorBaseline>();
  for (const c of COHORT) {
    const vals = head.map((r) => r.sensors[c.index]);
    map.set(c.id, { mean: mean(vals), sigma: std(vals) });
  }
  return map;
}

export interface EvidenceEvent {
  readonly kind: 'drift' | 'acceleration';
  readonly cycle: number;
  readonly windowStart: number;
  readonly windowEnd: number;
  readonly kSensors: number;
  readonly medZ: number;
  readonly worst: { readonly sensorId: string; readonly z: number };
  readonly zBySensor: Readonly<Record<string, number>>;
}

export interface CheckpointTrace {
  readonly cycle: number;
  readonly kSensors: number;
  readonly medZ: number;
  readonly fired: boolean;
  readonly reason: string;
}

export interface EvidenceResult {
  readonly events: readonly EvidenceEvent[];
  readonly trace: readonly CheckpointTrace[];
  readonly firstEvaluableCycle: number;
  readonly lastCycle: number;
}

/**
 * Coherent-cohort evidence for ONE engine. `upToCycle` enforces the leakage
 * boundary ("knowledge at cycle N"); identical to truncating input rows.
 */
export function extractEvidence(
  engineRows: readonly CmapssRow[],
  cfg: CohortConfig = DEFAULT_COHORT_CONFIG,
  upToCycle: number = Number.POSITIVE_INFINITY
): EvidenceResult {
  const available = [...engineRows]
    .sort((a, b) => a.cycle - b.cycle)
    .filter((r) => r.cycle <= upToCycle); // <-- LEAKAGE GATE
  if (available.length === 0) {
    return { events: [], trace: [], firstEvaluableCycle: cfg.baseCycles + cfg.window, lastCycle: 0 };
  }
  const lastCycle = available[available.length - 1].cycle;
  const baseline = computeBaseline(available, cfg.baseCycles);

  const events: EvidenceEvent[] = [];
  const trace: CheckpointTrace[] = [];
  let lastFireCycle = Number.NEGATIVE_INFINITY;
  const firstEvaluableCycle = cfg.baseCycles + cfg.window;

  for (let n = firstEvaluableCycle; n <= lastCycle; n += cfg.stride) {
    const windowRows = available.filter((r) => r.cycle > n - cfg.window && r.cycle <= n);
    const zBySensor: Record<string, number> = {};
    for (const c of COHORT) {
      const b = baseline.get(c.id)!;
      const m = mean(windowRows.map((r) => r.sensors[c.index]));
      zBySensor[c.id] = b.sigma === 0 ? 0 : round4((c.direction * (m - b.mean)) / b.sigma);
    }
    const zs = Object.values(zBySensor);
    const k = zs.filter((z) => z >= cfg.zThreshold).length;
    const medZ = round4(median(zs));

    let fired = false;
    let reason: string;
    if (k < cfg.minSensors) {
      reason = `coherence ${k}/${COHORT.length} < ${cfg.minSensors}`;
    } else if (medZ < cfg.zThreshold) {
      reason = `medZ ${medZ} < ${cfg.zThreshold}`;
    } else if (n - lastFireCycle < cfg.cooldown) {
      reason = `cooldown (${n - lastFireCycle} < ${cfg.cooldown})`;
    } else {
      fired = true;
      reason = medZ >= cfg.accelerationZ ? 'acceleration tier' : 'drift tier';
      lastFireCycle = n;
      const worstId = Object.entries(zBySensor).reduce((a, b) => (b[1] > a[1] ? b : a));
      events.push({
        kind: medZ >= cfg.accelerationZ ? 'acceleration' : 'drift',
        cycle: n,
        windowStart: n - cfg.window + 1,
        windowEnd: n,
        kSensors: k,
        medZ,
        worst: { sensorId: worstId[0], z: worstId[1] },
        zBySensor
      });
    }
    trace.push({ cycle: n, kSensors: k, medZ, fired, reason });
  }

  return { events, trace, firstEvaluableCycle, lastCycle };
}
