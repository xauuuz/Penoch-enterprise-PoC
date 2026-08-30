/**
 * PMV3 ADAPTER — per-machine evidence engine (v1, frozen parameters).
 *
 * Preregistration mapping (artifacts/pmv3-preregistration.md §3):
 *   5 independent bidirectional channels, each z-scored against a FIXED
 *   per-(machine, operating_mode, channel) baseline computed once from the
 *   first `baselineTicksPerMode` valid readings in that mode, then frozen.
 *   A channel becomes a "sustained-adverse contributor" after >=persistTicks
 *   consecutive adverse ticks (|z|>=zDeviation), scored against whichever
 *   mode's baseline is active at each tick -- this IS the regime
 *   conditioning; consecutive counters accumulate across mode switches
 *   because each tick is already regime-normalized via its own baseline.
 *
 * Promotion: >=yMinFamilies channels simultaneously sustained-adverse, and
 * no episode currently open for this machine.
 * Recovery: all of the promoting episode's own contributors return to and
 * remain |z|<zDeviation for >=persistTicks consecutive valid ticks.
 * Same-tick decline+recovery co-occurrence is structurally impossible: a
 * machine is either open (only recovery evaluated) or not (only promotion
 * evaluated), never both.
 */
import type { Channel, MachineSeries, OperatingMode, Tick } from './load.js';
import { CHANNELS } from './load.js';

export const PMV3_ADAPTER_VERSION = 'pmv3-adapter-v1';
export const PMV3_EVIDENCE_RULE_VERSION = 'pmv3-evidence-rules-v1';

export interface Pmv3Params {
  readonly baselineTicksPerMode: number;
  readonly zDeviation: number;
  readonly persistTicks: number;
  readonly yMinFamilies: number;
}

export const DEFAULT_PMV3_PARAMS: Pmv3Params = {
  baselineTicksPerMode: 15,
  zDeviation: 2.0,
  persistTicks: 2,
  yMinFamilies: 2
};

interface BaselineStat { mean: number; std: number }

interface ChannelModeBaseline {
  frozen: boolean;
  warmupValues: number[];
  stat: BaselineStat | null;
}

export interface MachineEvidence {
  readonly machineId: string;
  /** z-score per channel per tick index (1-indexed via array position = tickIndex-1). null = no evidence this tick. */
  readonly z: Readonly<Record<Channel, (number | null)[]>>;
  readonly rawAdverse: Readonly<Record<Channel, boolean[]>>;
}

function emptyModeMap(): Record<OperatingMode, ChannelModeBaseline> {
  return {
    idle: { frozen: false, warmupValues: [], stat: null },
    normal: { frozen: false, warmupValues: [], stat: null },
    peak: { frozen: false, warmupValues: [], stat: null }
  };
}

function freezeIfReady(b: ChannelModeBaseline, baselineTicksPerMode: number): void {
  if (b.frozen || b.warmupValues.length < baselineTicksPerMode) return;
  const xs = b.warmupValues;
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  const variance = xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length;
  const std = Math.sqrt(variance);
  b.stat = { mean, std };
  b.frozen = true;
}

/**
 * Builds fixed per-(mode,channel) baselines from each machine's own earliest
 * valid same-mode readings, then z-scores every subsequent tick against the
 * frozen baseline for its own mode. The tick that completes a baseline's
 * warm-up is used to build that baseline but is not itself scored.
 */
export function buildMachineEvidence(
  machine: MachineSeries,
  params: Pmv3Params = DEFAULT_PMV3_PARAMS
): MachineEvidence {
  const n = machine.ticks.length;
  const baselines: Record<Channel, Record<OperatingMode, ChannelModeBaseline>> = {} as never;
  for (const ch of CHANNELS) baselines[ch] = emptyModeMap();

  const z: Record<Channel, (number | null)[]> = {} as never;
  const rawAdverse: Record<Channel, boolean[]> = {} as never;
  for (const ch of CHANNELS) {
    z[ch] = new Array(n).fill(null);
    rawAdverse[ch] = new Array(n).fill(false);
  }

  for (let i = 0; i < n; i++) {
    const tick = machine.ticks[i]!;
    const mode = tick.operatingMode;
    for (const ch of CHANNELS) {
      const v = tick.values[ch];
      const b = baselines[ch][mode];
      if (v === null || !Number.isFinite(v)) continue;

      if (b.frozen && b.stat) {
        if (b.stat.std > 1e-9) {
          const zv = (v - b.stat.mean) / b.stat.std;
          z[ch]![i] = zv;
          rawAdverse[ch]![i] = Math.abs(zv) >= params.zDeviation;
        }
        // std<=1e-9: degenerate baseline (all warm-up values identical) -- no evidence ever for this (machine,mode,channel).
      } else {
        b.warmupValues.push(v);
        freezeIfReady(b, params.baselineTicksPerMode);
        // the tick that completes warm-up is not itself scored (z stays null).
      }
    }
  }

  return { machineId: machine.machineId, z, rawAdverse };
}

export type EventKind = 'pmv3_structural_decline' | 'pmv3_structural_recovery';

export interface Pmv3Event {
  readonly machineId: string;
  readonly kind: EventKind;
  readonly tickIndex: number;
  readonly timestamp: string;
  readonly statement: string;
  readonly contributors: readonly Channel[];
  readonly metadata: Record<string, unknown>;
}

export function evaluateMachineEvents(
  machine: MachineSeries,
  evidence: MachineEvidence,
  params: Pmv3Params = DEFAULT_PMV3_PARAMS
): Pmv3Event[] {
  const events: Pmv3Event[] = [];
  const consecutiveAdverse: Record<Channel, number> = {
    vibration_rms: 0, temperature_motor: 0, current_phase_avg: 0, pressure_level: 0, rpm: 0
  };
  const consecutiveQuiet: Record<Channel, number> = {
    vibration_rms: 0, temperature_motor: 0, current_phase_avg: 0, pressure_level: 0, rpm: 0
  };
  let open = false;
  let openContributors: Channel[] = [];

  for (let i = 0; i < machine.ticks.length; i++) {
    const tick: Tick = machine.ticks[i]!;
    for (const ch of CHANNELS) {
      const zv = evidence.z[ch]![i];
      if (zv === null) continue; // no info this tick: counters carry unchanged
      if (evidence.rawAdverse[ch]![i]) {
        consecutiveAdverse[ch] += 1;
        consecutiveQuiet[ch] = 0;
      } else {
        consecutiveQuiet[ch] += 1;
        consecutiveAdverse[ch] = 0;
      }
    }

    if (!open) {
      const sustained = CHANNELS.filter((ch) => consecutiveAdverse[ch] >= params.persistTicks);
      if (sustained.length >= params.yMinFamilies) {
        open = true;
        openContributors = [...sustained];
        events.push({
          machineId: machine.machineId,
          kind: 'pmv3_structural_decline',
          tickIndex: tick.tickIndex,
          timestamp: tick.timestamp,
          statement:
            `Cross-family structural decline promoted (${sustained.join('+')}) at tick ${tick.tickIndex}: ` +
            `${sustained.length} of 5 channels sustained |z|>=${params.zDeviation} for >=${params.persistTicks} ticks.`,
          contributors: sustained,
          metadata: {
            operatingMode: tick.operatingMode,
            z: Object.fromEntries(sustained.map((ch) => [ch, evidence.z[ch]![i]]))
          }
        });
      }
    } else {
      const allQuiet = openContributors.every((ch) => consecutiveQuiet[ch] >= params.persistTicks);
      if (allQuiet) {
        open = false;
        events.push({
          machineId: machine.machineId,
          kind: 'pmv3_structural_recovery',
          tickIndex: tick.tickIndex,
          timestamp: tick.timestamp,
          statement:
            `Structural recovery: all open contributors (${openContributors.join('+')}) returned to ` +
            `|z|<${params.zDeviation} for >=${params.persistTicks} consecutive ticks as of tick ${tick.tickIndex}.`,
          contributors: openContributors,
          metadata: { operatingMode: tick.operatingMode }
        });
        openContributors = [];
      }
    }
  }
  return events;
}

export function buildMachineEvents(
  machine: MachineSeries,
  params: Pmv3Params = DEFAULT_PMV3_PARAMS
): { evidence: MachineEvidence; events: Pmv3Event[] } {
  const evidence = buildMachineEvidence(machine, params);
  const events = evaluateMachineEvents(machine, evidence, params);
  return { evidence, events };
}
