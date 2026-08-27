/**
 * FREEZE MetroPT3 v1 run — NO Layer C access.
 */
import { createHash } from 'node:crypto';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runMetropt3 } from '../src/adapters/metropt3/pipeline.js';
import { DEFAULT_METRO_PARAMS, METRO_ADAPTER_VERSION, METRO_EVIDENCE_RULE_VERSION } from '../src/adapters/metropt3/load.js';
import { METROPT3_DOMAIN_VERSION } from '../domains/metropt3/metropt3-domain.js';

console.log('Loading and running MetroPT3 full chronology (pre-Layer-C)...');
const run = runMetropt3();
console.log('samples', run.load.rowCount, 'events', run.allEvents.length, 'checkpoints', run.checkpoints.length);

const declines = run.allEvents.filter((e) => e.kind === 'metro_structural_decline');
const recovers = run.allEvents.filter((e) => e.kind === 'metro_structural_improvement');
const contexts = run.allEvents.filter((e) => e.kind === 'metro_context_notice');

const trajectory = run.checkpoints.map((c) => {
  const snap = c.result.snapshot;
  const metric = snap.metrics.find((m) => m.metricId === 'metric_apu_integrity' || (m as { id?: string }).id === 'metric_apu_integrity');
  const phase = snap.phase;
  const direction = (snap as { direction?: unknown }).direction ?? null;
  return {
    bucketIndex: c.bucketIndex,
    tEndSec: c.tEndSec,
    tEndIso: new Date(c.tEndSec * 1000).toISOString(),
    newEventKinds: c.newEvents.map((e) => e.kind),
    confirmedTotal: c.confirmedTotal,
    integrity: (metric as { value?: number } | undefined)?.value ?? null,
    phase: typeof phase === 'string' ? phase : (phase as { id?: string })?.id ?? phase,
    direction: typeof direction === 'string' ? direction : direction,
    materialChanges: c.result.materialChanges.map((m) => m.id ?? (m as { changeId?: string }).changeId),
    decisionCandidates: c.result.decisionCandidates.map((d) => d.id)
  };
});

const frozen = {
  version: 'metropt3-v1-run',
  frozenAt: new Date().toISOString(),
  layerCAccessed: false,
  systemId: run.systemId,
  domainVersion: METROPT3_DOMAIN_VERSION,
  adapterVersion: METRO_ADAPTER_VERSION,
  evidenceRuleVersion: METRO_EVIDENCE_RULE_VERSION,
  params: DEFAULT_METRO_PARAMS,
  sourcePath: run.load.sourcePath,
  rowCount: run.load.rowCount,
  t0Sec: run.load.t0Sec,
  tLastSec: run.load.tLastSec,
  eventCounts: {
    decline: declines.length,
    recovery: recovers.length,
    context: contexts.length,
    total: run.allEvents.length
  },
  events: run.allEvents.map((e) => ({
    kind: e.kind,
    bucketIndex: e.bucketIndex,
    tEndSec: e.tEndSec,
    tEndIso: new Date(e.tEndSec * 1000).toISOString(),
    statement: e.statement,
    anomalyFlags: e.anomalyFlags,
    metadata: e.metadata
  })),
  trajectory,
  preRevealImplementationDecisions: {
    declineDelta: -16,
    recoveryDelta: 10,
    contextDelta: 0,
    phaseCuts: { degraded: 38, healthy: 72, watch: 58 },
    directionThresholds: { slight: 3, significant: 8 },
    basis: 'Assigned once pre-reveal from PENOCH battery/algae conventions + MetroPT characterization; experimental:true; not tuned to Layer C.'
  },
  preRevealCorrectnessRepairs: [
    {
      defect: 'Recovery lookback window expired while deterioration block still open, blocking genuine multi-family normalization recovery.',
      violation: 'Prereg §5 requires recovery eligibility after prior structural adverse while block open; lookback must not strand open blocks.',
      before: 'openDeteriorationBi && bucket - open <= recoverLookbackBuckets',
      after: 'openDeteriorationBi !== null (eligible while block open)',
      layerCAvailable: false,
      numericParamsChanged: false
    },
    {
      defect: 'Decline promotes stacked every cooldown while block remained open.',
      violation: 'Prereg repeated-evidence / anti-stack: one promote per open deterioration block.',
      before: 'could re-promote with open block after cooldown',
      after: 'canPromote requires openDeteriorationBi === null; rearm clears after quiet rearmQuietBuckets',
      layerCAvailable: false,
      numericParamsChanged: false
    }
  ]
};

const body = JSON.stringify(frozen, null, 2);
const hash = createHash('sha256').update(body).digest('hex');
const out = { ...frozen, runHash: hash };
const outPath = join(process.cwd(), 'artifacts', 'metropt3-v1-run.json');
writeFileSync(outPath, JSON.stringify(out, null, 2), 'utf8');
console.log('FROZEN', outPath);
console.log('runHash', hash);
console.log('declines', declines.length, 'recoveries', recovers.length);
console.log(
  'decline times',
  declines.slice(0, 10).map((e) => new Date(e.tEndSec * 1000).toISOString())
);
console.log(
  'recovery times',
  recovers.slice(0, 10).map((e) => new Date(e.tEndSec * 1000).toISOString())
);
