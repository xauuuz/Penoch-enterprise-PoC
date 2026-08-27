from pathlib import Path

Path('src/adapters/metropt3/candidates.ts').write_text(r'''/** METROPT3 — events → CandidateObservation */
import type { CandidateObservation, Polarity } from '../../penoch/types/observations.js';
import type { MetroEvent } from './features.js';
import { METRO_ADAPTER_VERSION, METRO_EVIDENCE_RULE_VERSION, METROPT3_SYSTEM_ID } from './load.js';

function polarityFor(kind: MetroEvent['kind']): Polarity {
  if (kind === 'metro_structural_improvement') return 'POSITIVE';
  return 'NEGATIVE';
}

export function buildMetroCandidates(
  events: readonly MetroEvent[],
  now: string,
  sourceFile: string = 'DATA_TEST5/MetroPT3(AirCompressor).csv'
): CandidateObservation[] {
  return events.map((ev) => {
    const id = `cand_metro_b${String(ev.bucketIndex).padStart(6, '0')}_${ev.kind}`;
    return {
      id,
      systemId: METROPT3_SYSTEM_ID,
      type: ev.kind,
      statement: ev.statement,
      polarity: polarityFor(ev.kind),
      confidence: ev.kind === 'metro_context_notice' ? 'LOW' : 'MEDIUM',
      evidenceRefs: [
        {
          id: `ev_${id}`,
          sourceType: 'metropt3-csv',
          sourceId: sourceFile,
          location: `bucket=${ev.bucketIndex};tEnd=${ev.tEndSec}`,
          timestamp: now,
          metadata: {
            ruleVersion: METRO_EVIDENCE_RULE_VERSION,
            systemId: METROPT3_SYSTEM_ID,
            bucketIndex: ev.bucketIndex,
            tEndSec: ev.tEndSec,
            anomalyFlags: [...ev.anomalyFlags],
            layerCFree: true,
            ...ev.metadata
          }
        }
      ],
      createdAt: now,
      adapterVersion: METRO_ADAPTER_VERSION,
      status: 'PENDING'
    };
  });
}
''', encoding='utf-8')

Path('src/adapters/metropt3/pipeline.ts').write_text(r'''/**
 * METROPT3 ADAPTER — longitudinal pipeline (5-min causal checkpoints).
 * Frozen PENOCH core; simulated human confirmation; one systemId.
 */
import { confirmCandidate } from '../../penoch/observations/confirmation.js';
import type { ConfirmedObservation } from '../../penoch/types/observations.js';
import type { ComputeStateResult } from '../../penoch/core/engine.js';
import { computeState } from '../../penoch/core/engine.js';
import type { ValidatedDomainBranded } from '../../penoch/types/domain.js';
import { prepareMetropt3Domain } from '../../../domains/metropt3/metropt3-domain.js';
import {
  loadMetroCsv,
  DEFAULT_METRO_PARAMS,
  type MetroLoadResult,
  type MetroParams,
  METROPT3_SYSTEM_ID
} from './load.js';
import { buildAllMetroEvents, type MetroEvent, type BucketEvidence } from './features.js';
import { buildMetroCandidates } from './candidates.js';

export const DEMO_NOW = '2026-08-27T20:00:00.000Z';
export const SIMULATED_REVIEWER = 'AUTO-CONFIRMED FOR DEMONSTRATION (simulated human review)';

export interface MetroCheckpoint {
  readonly bucketIndex: number;
  readonly tEndSec: number;
  readonly newEvents: readonly MetroEvent[];
  readonly confirmedTotal: number;
  readonly result: ComputeStateResult;
}

export interface MetroRun {
  readonly systemId: typeof METROPT3_SYSTEM_ID;
  readonly domain: ValidatedDomainBranded;
  readonly params: MetroParams;
  readonly load: MetroLoadResult;
  readonly evidence: readonly BucketEvidence[];
  readonly allEvents: readonly MetroEvent[];
  readonly checkpoints: readonly MetroCheckpoint[];
}

export function runMetropt3(
  loadOverride: MetroLoadResult | null = null,
  params: MetroParams = DEFAULT_METRO_PARAMS,
  now: string = DEMO_NOW
): MetroRun {
  const data = loadOverride ?? loadMetroCsv();
  const domain = prepareMetropt3Domain();
  const { evidence, events } = buildAllMetroEvents(data, params);

  const byBucket = new Map<number, MetroEvent[]>();
  for (const e of events) {
    const list = byBucket.get(e.bucketIndex) ?? [];
    list.push(e);
    byBucket.set(e.bucketIndex, list);
  }

  const checkpoints: MetroCheckpoint[] = [];
  const confirmedAccum: ConfirmedObservation[] = [];
  let prevSnapshot: ComputeStateResult['snapshot'] | null = null;
  let snapshotIdx = 1;
  let candIdx = 1;

  // Emit checkpoint only when events fire or periodically for trajectory density
  const eventBuckets = [...byBucket.keys()].sort((a, b) => a - b);
  // Also include last bucket for terminal state
  const lastBi = evidence.length ? evidence[evidence.length - 1]!.bucketIndex : -1;
  const emitSet = new Set(eventBuckets);
  if (lastBi >= 0) emitSet.add(lastBi);
  // sparse spine every ~288 buckets (~1 day) for trajectory
  for (let bi = 0; bi <= lastBi; bi += 288) emitSet.add(bi);

  const ordered = [...emitSet].sort((a, b) => a - b);
  for (const bi of ordered) {
    const evs = byBucket.get(bi) ?? [];
    // gather all events up to this bucket already in accum — only add new at bi
    const cands = buildMetroCandidates(evs, now, data.sourcePath).map((c) => ({
      ...c,
      id: `cand_metro_${String(candIdx++).padStart(5, '0')}_${evs[0]?.kind ?? 'x'}`
    }));
    for (const c of cands) {
      confirmedAccum.push(
        confirmCandidate(c, { confirmedBy: SIMULATED_REVIEWER, confirmedAt: now })
      );
    }
    const tEnd = evidence.find((e) => e.bucketIndex === bi)?.tEndSec ?? data.t0Sec + (bi + 1) * params.checkpointBucketSec;
    const result = computeState({
      systemId: METROPT3_SYSTEM_ID,
      domain,
      observations: confirmedAccum,
      previousSnapshot: prevSnapshot,
      now,
      snapshotId: `snap_metro_${String(snapshotIdx++).padStart(5, '0')}`
    });
    prevSnapshot = result.snapshot;
    checkpoints.push({
      bucketIndex: bi,
      tEndSec: tEnd,
      newEvents: evs,
      confirmedTotal: confirmedAccum.length,
      result
    });
  }

  return {
    systemId: METROPT3_SYSTEM_ID,
    domain,
    params,
    load: data,
    evidence,
    allEvents: events,
    checkpoints
  };
}
''', encoding='utf-8')
print('cand+pipe ok', Path('src/adapters/metropt3/candidates.ts').stat().st_size, Path('src/adapters/metropt3/pipeline.ts').stat().st_size)
