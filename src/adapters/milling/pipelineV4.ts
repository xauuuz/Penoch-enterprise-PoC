/**
 * MILLING ADAPTER — v4 longitudinal pipeline (Milestone 4).
 * Mirrors pipeline.ts but routes through the windowed v4 evidence layer.
 * PENOCH CORE untouched. Leakage-gated per run (upToRun).
 */
import { confirmCandidate } from '../../penoch/observations/confirmation.js';
import type { CandidateObservation, ConfirmedObservation } from '../../penoch/types/observations.js';
import { EvidenceReference } from '../../penoch/types/evidence.js';
import type { ComputeStateResult } from '../../penoch/core/engine.js';
import { computeState } from '../../penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../penoch/core/ids.js';
import type { MatStruct } from './matfile.js';
import {
  extractRunFeaturesV4, extractEvidenceV4, DEFAULT_MILLING_CONFIG_V4,
  EVIDENCE_RULE_VERSION_V4, type EvidenceEventV4, type MillingConfigV4,
  type CheckpointTraceV4
} from './featuresV4.js';
import { prepareMillingDomain } from '../../../domains/manufacturing/milling-domain.js';

export const DEMO_NOW = '2026-02-10T08:00:00.000Z';
export const SIMULATED_REVIEWER = 'AUTO-CONFIRMED FOR DEMONSTRATION (simulated human review)';
const SOURCE_FILE = 'DATA_TEST2/mill.mat';

const TYPE_BY_KIND: Record<EvidenceEventV4['kind'], string> = {
  wear_coherent_drift: 'wear_coherent_drift',
  wear_acceleration: 'wear_acceleration',
  transient_burst_evidence: 'transient_burst_evidence',
  spectral_shift_evidence: 'spectral_shift_evidence',
  efficiency_drift: 'efficiency_drift',
  process_instability: 'process_instability'
};

export interface MillingCheckpointV4 {
  readonly run: number; readonly trace: readonly CheckpointTraceV4[];
  readonly newCandidates: readonly CandidateObservation[]; readonly confirmedTotal: number;
  readonly result: ComputeStateResult;
}
export interface MillingRunV4 {
  readonly caseId: number; readonly systemId: string; readonly lastRun: number;
  readonly checkpoints: MillingCheckpointV4[];
}

export function buildMillingCandidatesV4(
  caseId: number, events: readonly EvidenceEventV4[], now: string = DEMO_NOW
): CandidateObservation[] {
  const out: CandidateObservation[] = [];
  const seen = new Set<string>();
  for (const ev of events) {
    const key = `${ev.run}:${ev.kind}`; if (seen.has(key)) continue; seen.add(key);
    const id = `candV4_case${String(caseId).padStart(2, '0')}_r${String(ev.run).padStart(3, '0')}_${ev.kind.slice(0, 3)}`;
    const detail = ev.detail as Record<string, unknown>;
    const statement = ev.kind === 'transient_burst_evidence'
      ? `Transient burst during run ${ev.run}: channel ${detail.channel} exceeded baseline in ${detail.persistWindows} windows (max excursion ${detail.maxExcursion}, burst density ${detail.burstDensity}).`
      : ev.kind === 'spectral_shift_evidence'
        ? `Spectral shift during run ${ev.run}: channel ${detail.channel} HF energy-proxy rose ${detail.hfRatio}× baseline across ${detail.persHFWindows} windows.`
        : ev.kind === 'process_instability'
          ? `Process instability during run ${ev.run}: table/spindle ratio gap ${detail.gap} (table ${detail.vibTable}, spindle ${detail.vibSpindle}).`
          : ev.kind === 'efficiency_drift'
            ? `Efficiency drift during run ${ev.run}: ${detail.gap ?? ''}.`
            : `Wear evidence window during runs ${Math.max(ev.run - 2, 1)}-${ev.run}: ${ev.kChannels}/4 channels ratio ${ev.medianRatio}, worst ${detail.worstChannel} ${detail.worstRatio}.`;
    const confidence = ev.kind === 'wear_acceleration' ? 'HIGH' :
      (ev.kind === 'transient_burst_evidence' && Number(detail.persistWindows) >= 4) ? 'HIGH' : 'MEDIUM';
    out.push({
      id,
      systemId: `milling-case-${String(caseId).padStart(2, '0')}`,
      type: TYPE_BY_KIND[ev.kind], statement, polarity: 'NEGATIVE', confidence,
      evidenceRefs: [{
        id: `ev_${id}`, sourceType: 'milling-mat-binary', sourceId: SOURCE_FILE,
        location: `case=${caseId};run=${ev.run};kind=${ev.kind}`, timestamp: DEMO_NOW,
        metadata: { ruleVersion: EVIDENCE_RULE_VERSION_V4, caseId, run: ev.run }
      } as EvidenceReference],
      createdAt: DEMO_NOW, adapterVersion: 'milling-adapter-v4', status: 'PENDING'
    });
  }
  return out;
}
export function simulateHumanConfirmationV4(candidates: readonly CandidateObservation[], now: string = DEMO_NOW): ConfirmedObservation[] {
  return candidates.map((c) => confirmCandidate(c, { confirmedBy: SIMULATED_REVIEWER, confirmedAt: now }).confirmed);
}

export function runMillingLongitudinalV4(
  caseRuns: readonly MatStruct[], caseId: number,
  cfg: MillingConfigV4 = DEFAULT_MILLING_CONFIG_V4, now: string = DEMO_NOW
): MillingRunV4 {
  const features = extractRunFeaturesV4(caseRuns, cfg);
  const domain = prepareMillingDomain();
  const lastRun = features.length ? features[features.length - 1].run : 0;
  const checkpoints: MillingCheckpointV4[] = [];
  let prevSnapshot: ComputeStateResult['snapshot'] | null = null;
  let idx = 1;
  for (let run = cfg.baselineRuns + 1; run <= lastRun; run++) {
    const evidence = extractEvidenceV4(features, cfg, run); // leakage gate: upToRun=run
    const candidates = buildMillingCandidatesV4(caseId, evidence.events, now);
    const confirmed = simulateHumanConfirmationV4(candidates, now);
    const result = computeState({
      systemId: `milling-case-${String(caseId).padStart(2, '0')}`, domain,
      confirmedObservations: confirmed, previousSnapshot: prevSnapshot, now,
      generateId: createSequentialIdGenerator('snapshot', idx),
      changeIdGenerator: createSequentialIdGenerator('change', idx),
      candidateIdGenerator: createSequentialIdGenerator('decision', idx)
    });
    prevSnapshot = result.snapshot;
    const prevCount = checkpoints.at(-1)?.confirmedTotal ?? 0;
    checkpoints.push({
      run, trace: evidence.trace.filter((t) => t.run <= run),
      newCandidates: candidates.slice(prevCount), confirmedTotal: confirmed.length, result
    });
    idx++;
  }
  return { caseId, systemId: `milling-case-${String(caseId).padStart(2, '0')}`, lastRun, checkpoints };
}

