/**
 * FREEZE MetroPT3 v2 run — NO Layer C access.
 * Implements exactly the frozen metropt3-v2-preregistration.md/.json + §3.1A
 * amendment. v1's frozen artifacts (metropt3-v1-run.json etc.) are untouched.
 */
import { createHash } from 'node:crypto';
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runMetropt3 } from '../src/adapters/metropt3/pipeline.js';
import { DEFAULT_METRO_PARAMS, METRO_ADAPTER_VERSION, METRO_EVIDENCE_RULE_VERSION } from '../src/adapters/metropt3/load.js';
import { METROPT3_DOMAIN_VERSION } from '../domains/metropt3/metropt3-domain.js';

console.log('Loading and running MetroPT3 v2 full chronology (pre-Layer-C)...');
const run = runMetropt3();
console.log('samples', run.load.rowCount, 'events', run.allEvents.length, 'checkpoints', run.checkpoints.length);

const declines = run.allEvents.filter((e) => e.kind === 'metro_structural_decline');
const recovers = run.allEvents.filter((e) => e.kind === 'metro_structural_improvement');
const contexts = run.allEvents.filter((e) => e.kind === 'metro_context_notice');

// v2 §3.2 structural guarantee, checkable pre-reveal: same-bucket decline+recovery
// co-occurrence must be exactly 0.
const declineBuckets = new Set(declines.map((e) => e.bucketIndex));
const sameBucketCoOccurrence = recovers.filter((e) => declineBuckets.has(e.bucketIndex)).length;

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

const floorOrCeiling = trajectory.filter((t) => t.integrity === 0 || t.integrity === 100).length;

const frozen = {
  version: 'metropt3-v2-run',
  frozenAt: new Date().toISOString(),
  layerCAccessed: false,
  priorExperiment: {
    id: 'metropt3-v1',
    status: 'FROZEN',
    outcome: 'INCONCLUSIVE',
    runHash: 'dad6cd2ec1c19903fdd394eb49231da6eacf2e343c61f11a371a55d9e1d88e2e'
  },
  preregistration: {
    md: 'artifacts/metropt3-v2-preregistration.md',
    json: 'artifacts/metropt3-v2-preregistration.json',
    amendments: 1,
    amendmentNote: '§3.1A quiet-bucket gating clarification, made pre-implementation/pre-runHash/pre-Layer-C'
  },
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
  v2StructuralChecks: {
    sameBucketDeclineRecoveryCoOccurrence: sameBucketCoOccurrence,
    expectedZeroPerSection32: true,
    trajectoryPointsAtFloorOrCeiling: floorOrCeiling,
    trajectoryPointsTotal: trajectory.length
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
  v1ToV2ImplementationDelta: {
    'v2-change-1-baseline-mechanism': {
      layer: 'executable_adapter',
      file: 'src/adapters/metropt3/features.ts',
      before: 'baseline computed once from the first baselineBuckets=2016 buckets, fixed for the entire run',
      after:
        'baseline bootstrapped from the first baselineInitBuckets=2016 buckets (unfiltered, same as v1, necessity: no baseline exists yet to filter against), then refreshed every baselineRefreshBuckets=288 buckets from a trailing baselineWindowBuckets=4032 window containing only per-family quiet buckets (§3.1A contributor-set gating); a refresh is skipped (previous baseline retained) if fewer than minQuietBaselineSamples=30 qualifying samples are available'
    },
    'v2-change-1a-amendment-quiet-gating': {
      layer: 'executable_adapter',
      file: 'src/adapters/metropt3/features.ts',
      before: 'N/A (v1 had no quiet-gating concept; §3.1 as originally frozen was self-contradictory between a global openDeteriorationBi read and a per-family requirement)',
      after:
        'per-family gating via a derived open-episode contributor set: captured at promotion from the families whose votes actually counted (after F1+F5 dedup and thermal veto), held fixed for the episode lifetime, cleared at recovery or rearm-expiry; a family not in the contributor set remains independently eligible for its own baseline refresh'
    },
    'v2-change-2-promotion-ordering': {
      layer: 'executable_adapter',
      file: 'src/adapters/metropt3/features.ts',
      before: 'recovery eligibility read openDeteriorationBi after promotion had already set it in the same loop iteration, allowing a same-bucket decline+recovery pair',
      after: 'recovery eligibility reads the pre-promotion snapshot of openDeteriorationBi for that bucket; structurally guarantees zero same-bucket co-occurrence (verified in v2StructuralChecks above)'
    },
    'v2-change-3-envelope-symmetry': {
      layer: 'domain_configuration',
      file: 'domains/metropt3/metropt3-domain.ts',
      before: 'declineDelta=-16, recoveryDelta=+10, baselineSignalValue=60 on [0,100]',
      after: 'declineDelta=-13, recoveryDelta=+13 (symmetric magnitude, assigned pre-reveal from the mean of v1\'s own two frozen magnitudes, not from v2\'s event count or Layer C), baselineSignalValue=50 (envelope midpoint)'
    }
  },
  preRevealImplementationDecisions: {
    signalDeltaMagnitude: 13,
    signalDeltaMagnitudeBasis:
      'Mean of v1\'s own pre-reveal-assigned magnitudes (|-16| and |+10| => 13), symmetrized per §3.3; not derived from v2\'s own event count and not from Layer C.',
    baselineSignalValue: 50,
    baselineSignalValueBasis: '(minimum+maximum)/2 = (0+100)/2 = 50 per §3.3, frozen exactly.',
    phaseCutsAndDirectionThresholds: 'unchanged from v1 (degraded<=38, healthy>=72, watch<=58, slight=3, significant=8) — not listed as a §3 change, carried forward.'
  },
  notChangedConfirmation: [
    'F1-F6 raw definitions, conditioning, interpretation: unchanged',
    'F1+F5 pneumatic-cluster de-duplication: unchanged',
    'thermal veto: unchanged',
    'promotion-vote numerics (yMinFamilies, ySpanBuckets, cooldownBuckets, rearmQuietBuckets, minSamplesInClass, zEnter, zExit, spikeCapZ, persistBuckets, persistBucketsThermal, thermalSettleBuckets): unchanged',
    'recovery-semantics rulebook: unchanged (only same-bucket promotion/recovery ordering was fixed, per §3.2)',
    'checkpoint grain (checkpointBucketSec=300): unchanged',
    'gap handling (hardGapSec, softGapSec): unchanged',
    'F6 context family (zero structural weight): unchanged',
    'evaluation firewall (assertNoLayerCStrings, Layer A/B/C separation): unchanged',
    'anti-cheat baseline set: unchanged (evaluated post-freeze, not in this artifact)',
    'outcome rubric (SUCCESS/PARTIALLY INFORMATIVE/INCONCLUSIVE/FAILED): unchanged',
    'generic PENOCH core (src/penoch/**): untouched, verified by the shared 38/38 hash test in tests/metropt3/metropt3-v1.test.ts'
  ]
};

const body = JSON.stringify(frozen, null, 2);
const hash = createHash('sha256').update(body).digest('hex');
const out = { ...frozen, runHash: hash };
const outPath = join(process.cwd(), 'artifacts', 'metropt3-v2-run.json');
writeFileSync(outPath, JSON.stringify(out, null, 2), 'utf8');
console.log('FROZEN', outPath);
console.log('runHash', hash);
console.log('declines', declines.length, 'recoveries', recovers.length, 'context', contexts.length);
console.log('same-bucket decline+recovery co-occurrence (must be 0):', sameBucketCoOccurrence);
console.log('trajectory points at floor/ceiling:', floorOrCeiling, '/', trajectory.length);
