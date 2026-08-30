/**
 * AZURE PDM ADAPTER — per-machine evidence engine (v1, frozen parameters).
 *
 * Preregistration mapping (artifacts/azure-pdm-preregistration.md §3/§4):
 *   F1 volt · F2 rotate · F3 pressure · F4 vibration — bidirectional |z|
 *     deviation vs a FIXED per-machine baseline (first baselineDays days).
 *   F5 error — deduped (error2+error3 merged) daily presence; no persistence
 *     gate; corroboration-only, can never solo-promote.
 *
 * Promotion: >=yMinFamilies of {F1..F4} active same day, OR exactly 1 of
 * {F1..F4} active AND F5 active same day.
 * Recovery: all telemetry contributors quiet for persistDaysFamily days.
 * Same-day decline+recovery co-occurrence is structurally impossible: each
 * day evaluates promotion XOR recovery depending on whether a decline is
 * already open, never both.
 */
import type { AzurePdmParams, MachineDaily, TelemetryChannel } from './load.js';
import { TELEMETRY_CHANNELS, DEFAULT_AZURE_PDM_PARAMS } from './load.js';

export const AZURE_PDM_ADAPTER_VERSION = 'azure-pdm-adapter-v1';
export const AZURE_PDM_EVIDENCE_RULE_VERSION = 'azure-pdm-evidence-rules-v1';

export type TelemetryFamilyId = 'F1_volt' | 'F2_rotate' | 'F3_pressure' | 'F4_vibration';
export type FamilyId = TelemetryFamilyId | 'F5_error';

const CHANNEL_TO_FAMILY: Record<TelemetryChannel, TelemetryFamilyId> = {
  volt: 'F1_volt',
  rotate: 'F2_rotate',
  pressure: 'F3_pressure',
  vibration: 'F4_vibration'
};
export const TELEMETRY_FAMILIES: readonly TelemetryFamilyId[] = ['F1_volt', 'F2_rotate', 'F3_pressure', 'F4_vibration'];

interface BaselineStat { mean: number; std: number }

export interface MachineEvidence {
  readonly machineId: number;
  readonly lastDayIndex: number;
  readonly baseline: Record<TelemetryFamilyId, BaselineStat>;
  /** z-score per family per day (1-indexed; index 0 unused). null = insufficient coverage. */
  readonly z: Record<TelemetryFamilyId, (number | null)[]>;
  /** raw daily-adverse flag per family per day (|z|>=zDeviation). */
  readonly rawAdverse: Record<TelemetryFamilyId, boolean[]>;
  readonly errorPresent: readonly boolean[];
}

function computeBaseline(values: (number | null)[], baselineDays: number): BaselineStat {
  const xs: number[] = [];
  for (let d = 1; d <= baselineDays && d < values.length; d++) {
    const v = values[d];
    if (v !== null && Number.isFinite(v)) xs.push(v);
  }
  if (xs.length === 0) return { mean: 0, std: 0 };
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  const variance = xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length;
  return { mean, std: Math.sqrt(variance) };
}

export function buildMachineEvidence(
  machine: MachineDaily,
  params: AzurePdmParams = DEFAULT_AZURE_PDM_PARAMS
): MachineEvidence {
  const baseline = {} as Record<TelemetryFamilyId, BaselineStat>;
  const z = {} as Record<TelemetryFamilyId, (number | null)[]>;
  const rawAdverse = {} as Record<TelemetryFamilyId, boolean[]>;

  for (const ch of TELEMETRY_CHANNELS) {
    const fam = CHANNEL_TO_FAMILY[ch];
    const stat = computeBaseline(machine.daily[ch], params.baselineDays);
    baseline[fam] = stat;
    const zArr: (number | null)[] = new Array(machine.lastDayIndex + 1).fill(null);
    const advArr: boolean[] = new Array(machine.lastDayIndex + 1).fill(false);
    for (let d = 1; d <= machine.lastDayIndex; d++) {
      const v = machine.daily[ch][d];
      const coverage = machine.hourCoverage[d] ?? 0;
      if (v === null || coverage < params.minDayCoverageHours || stat.std <= 1e-9) continue;
      const zv = (v - stat.mean) / stat.std;
      zArr[d] = zv;
      advArr[d] = Math.abs(zv) >= params.zDeviation;
    }
    z[fam] = zArr;
    rawAdverse[fam] = advArr;
  }

  return {
    machineId: machine.machineId,
    lastDayIndex: machine.lastDayIndex,
    baseline,
    z,
    rawAdverse,
    errorPresent: machine.errorPresent
  };
}

export type EventKind = 'azure_pdm_structural_decline' | 'azure_pdm_structural_recovery';

export interface AzurePdmEvent {
  readonly machineId: number;
  readonly kind: EventKind;
  readonly dayIndex: number;
  readonly statement: string;
  readonly contributors: readonly FamilyId[];
  readonly metadata: Record<string, unknown>;
}

/**
 * Streaming per-day promotion/recovery scan. At every day the machine is
 * either `open` (a decline is active -> only recovery is evaluated) or not
 * (only promotion is evaluated) -- never both, so same-day co-occurrence
 * cannot occur by construction, not by a post-hoc ordering fix.
 */
export function evaluateMachineEvents(
  evidence: MachineEvidence,
  params: AzurePdmParams = DEFAULT_AZURE_PDM_PARAMS
): AzurePdmEvent[] {
  const events: AzurePdmEvent[] = [];
  const consecutiveAdverse: Record<TelemetryFamilyId, number> = {
    F1_volt: 0, F2_rotate: 0, F3_pressure: 0, F4_vibration: 0
  };
  const consecutiveQuiet: Record<TelemetryFamilyId, number> = {
    F1_volt: 0, F2_rotate: 0, F3_pressure: 0, F4_vibration: 0
  };
  let open = false;
  let openContributors: FamilyId[] = [];
  let lastTransitionDay = -Infinity;

  for (let d = params.baselineDays + 1; d <= evidence.lastDayIndex; d++) {
    // update per-family consecutive-day counters from today's raw state
    for (const fam of TELEMETRY_FAMILIES) {
      const adverse = evidence.rawAdverse[fam][d] ?? false;
      const hasReading = evidence.z[fam][d] !== null;
      if (!hasReading) continue; // insufficient coverage: carry counters unchanged (no info)
      if (adverse) {
        consecutiveAdverse[fam] += 1;
        consecutiveQuiet[fam] = 0;
      } else {
        consecutiveQuiet[fam] += 1;
        consecutiveAdverse[fam] = 0;
      }
    }
    const f5Today = evidence.errorPresent[d] ?? false;

    if (!open) {
      const activeTelemetry: TelemetryFamilyId[] = TELEMETRY_FAMILIES.filter(
        (fam) => consecutiveAdverse[fam] >= params.persistDaysFamily
      );
      const cooldownOk = d - lastTransitionDay >= params.cooldownDays;
      if (!cooldownOk) continue;

      let contributors: FamilyId[] | null = null;
      if (activeTelemetry.length >= params.yMinFamilies) {
        contributors = [...activeTelemetry];
      } else if (activeTelemetry.length >= 1 && f5Today) {
        contributors = [...activeTelemetry, 'F5_error'];
      }
      if (contributors) {
        open = true;
        openContributors = contributors;
        lastTransitionDay = d;
        events.push({
          machineId: evidence.machineId,
          kind: 'azure_pdm_structural_decline',
          dayIndex: d,
          statement:
            `Cross-family structural decline promoted (${contributors.join('+')}) on day ${d}: ` +
            `${activeTelemetry.length} telemetry famil${activeTelemetry.length === 1 ? 'y' : 'ies'} ` +
            `sustained |z|>=${params.zDeviation} for >=${params.persistDaysFamily} days` +
            (contributors.includes('F5_error') ? ', corroborated by an error occurrence.' : '.'),
          contributors,
          metadata: {
            activeTelemetryZ: Object.fromEntries(
              activeTelemetry.map((fam) => [fam, evidence.z[fam][d]])
            ),
            f5Today
          }
        });
      }
    } else {
      const telemetryContributors = openContributors.filter(
        (f): f is TelemetryFamilyId => f !== 'F5_error'
      );
      const allQuiet = telemetryContributors.every(
        (fam) => consecutiveQuiet[fam] >= params.persistDaysFamily
      );
      if (allQuiet) {
        open = false;
        lastTransitionDay = d;
        events.push({
          machineId: evidence.machineId,
          kind: 'azure_pdm_structural_recovery',
          dayIndex: d,
          statement:
            `Structural recovery: all open contributors (${openContributors.join('+')}) returned to ` +
            `|z|<${params.zDeviation} for >=${params.persistDaysFamily} consecutive days as of day ${d}.`,
          contributors: openContributors,
          metadata: {}
        });
        openContributors = [];
      }
    }
  }
  return events;
}

export function buildMachineEvents(
  machine: MachineDaily,
  params: AzurePdmParams = DEFAULT_AZURE_PDM_PARAMS
): { evidence: MachineEvidence; events: AzurePdmEvent[] } {
  const evidence = buildMachineEvidence(machine, params);
  const events = evaluateMachineEvents(evidence, params);
  return { evidence, events };
}
