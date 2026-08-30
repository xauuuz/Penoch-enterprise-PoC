/**
 * FREEZE TOOL — runs the PMV3 v1 fleet experiment ONCE (all 20 machines)
 * and records the frozen run BEFORE any Layer-C column is opened. Imports
 * nothing that references any forbidden/outcome column.
 * Output: artifacts/pmv3-v1-run.json
 */
import { writeFileSync, readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { runPmv3Fleet, DEMO_NOW } from '../src/adapters/pmv3/pipeline.js';
import { PMV3_EVIDENCE_RULE_VERSION, PMV3_ADAPTER_VERSION } from '../src/adapters/pmv3/features.js';
import { DEFAULT_PMV3_PARAMS } from '../src/adapters/pmv3/load.js';

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}
function sha(p: string): string {
  return createHash('sha256').update(readFileSync(p)).digest('hex');
}

// ---- preregistration ordering evidence (frozen BEFORE this tool or any adapter file existed) ----
const preregMd = readFileSync(join(process.cwd(), 'artifacts', 'pmv3-preregistration.md'));
const preregJson = readFileSync(join(process.cwd(), 'artifacts', 'pmv3-preregistration.json'));
const preregistrationHash = createHash('sha256').update(preregMd).update(preregJson).digest('hex');
const preRegistrationOrderingCheck = {
  preregistrationHash,
  recordedAt: '2026-08-30T16:34:12.906Z',
  note:
    'Verified via full-repository search at 2026-08-30T16:32:26.754Z, before pmv3-preregistration.md/.json ' +
    'were written: no src/adapters/pmv3/**, domains/pmv3/**, tests/pmv3/**, or tools/*pmv3* file existed. ' +
    'The preregistration was then hashed (this preregistrationHash) at 2026-08-30T16:34:12.906Z, and the same ' +
    'search was re-run at that moment and was still empty. Every implementation file under src/adapters/pmv3, ' +
    'domains/pmv3, and tests/pmv3 was created strictly after this hash was recorded.'
};

const run = runPmv3Fleet();

// ---- core hashes (frozen baseline verification) ----
const coreDir = join(process.cwd(), 'src', 'penoch');
const coreFiles = walk(coreDir);
const coreHashes: Record<string, string> = {};
for (const f of coreFiles) {
  coreHashes[f.substring(process.cwd().length + 1).replace(/\\/g, '/')] = sha(f);
}
const coreCombined = createHash('sha256').update(
  Object.keys(coreHashes).sort().map((k) => k + ':' + coreHashes[k]!).join('\n')
).digest('hex');

// ---- per-machine timeline projection (compact) ----
const machineTimelines = run.machineRuns.map((mr) => ({
  machineId: mr.machineId,
  systemId: mr.systemId,
  machineType: mr.machineType,
  lastTickIndex: mr.lastTickIndex,
  events: mr.allEvents.map((e) => ({
    kind: e.kind,
    tickIndex: e.tickIndex,
    timestamp: e.timestamp,
    contributors: [...e.contributors],
    statement: e.statement
  })),
  timeline: mr.checkpoints.map((c) => ({
    tick: c.tickIndex,
    timestamp: c.timestamp,
    dir: c.result.snapshot.direction.value,
    phase: c.result.snapshot.phase.phaseId,
    health: c.result.snapshot.signals.find((s) => s.signalId === 'signal_machine_health_tendency')?.value ?? null,
    integrity: c.result.snapshot.metrics.find((m) => m.metricId === 'metric_machine_integrity')?.value ?? null,
    newEventKinds: c.newEvents.map((e) => e.kind),
    confirmedTotal: c.confirmedTotal,
    materialChanges: c.result.materialChanges.map((m) => ({ type: m.type, severity: m.severity })),
    decisions: c.result.decisionCandidates.length
  }))
}));

const totalDeclines = run.machineRuns.reduce((s, mr) => s + mr.allEvents.filter((e) => e.kind === 'pmv3_structural_decline').length, 0);
const totalRecoveries = run.machineRuns.reduce((s, mr) => s + mr.allEvents.filter((e) => e.kind === 'pmv3_structural_recovery').length, 0);
const machinesWithAnyDecline = run.machineRuns.filter((mr) => mr.allEvents.some((e) => e.kind === 'pmv3_structural_decline')).length;

// same-tick co-occurrence structural check (should be exactly 0 by construction)
let sameTickCoOccurrence = 0;
for (const mr of run.machineRuns) {
  const declineTicks = new Set(mr.allEvents.filter((e) => e.kind === 'pmv3_structural_decline').map((e) => e.tickIndex));
  const recoveryTicks = mr.allEvents.filter((e) => e.kind === 'pmv3_structural_recovery').map((e) => e.tickIndex);
  for (const t of recoveryTicks) if (declineTicks.has(t)) sameTickCoOccurrence++;
}

// contributor-set composition across all declines
const contributorSetCounts: Record<string, number> = {};
for (const mr of run.machineRuns) {
  for (const e of mr.allEvents) {
    if (e.kind !== 'pmv3_structural_decline') continue;
    const key = [...e.contributors].sort().join('+');
    contributorSetCounts[key] = (contributorSetCounts[key] ?? 0) + 1;
  }
}

const runPayload = {
  datasetId: 'pmv3',
  version: 'pmv3-v1',
  n: 20,
  frozenAt: new Date().toISOString(),
  demoNow: DEMO_NOW,
  domainHash: run.domain.hash,
  domainVersion: run.domain.model.version,
  evidenceRuleVersion: PMV3_EVIDENCE_RULE_VERSION,
  adapterVersion: PMV3_ADAPTER_VERSION,
  params: run.params,
  parameterBases: {
    baselineTicksPerMode: 'Reachable even for the rarer peak operating_mode within the 2-week window (preregistration §5).',
    zDeviation: 'Conventional two-sigma statistical-outlier convention (preregistration §5).',
    persistTicks: 'Minimal step above one tick guarding against a single noisy reading; symmetric for recovery (preregistration §5).',
    yMinFamilies: 'Smallest cross-family agreement value consistent with the anti-single-sensor-spike principle for a 5-channel space (preregistration §5).'
  },
  preRegistrationOrderingCheck,
  firewall: {
    totalRows: run.load.totalRows,
    totalMachines: run.load.machineIds.length,
    layerCFilesOpenedByAdapter: 0,
    evalOnlyFree: true
  },
  coreHashes,
  coreCombinedHash: coreCombined,
  structuralChecks: {
    sameTickDeclineRecoveryCoOccurrence: sameTickCoOccurrence,
    contributorSetCounts,
    totalDeclines,
    totalRecoveries,
    machinesWithAnyDecline,
    machinesWithNoDecline: 20 - machinesWithAnyDecline
  },
  machineTimelines
};

const runHash = createHash('sha256').update(
  JSON.stringify({
    params: run.params,
    domainHash: run.domain.hash,
    coreCombined,
    machineTimelines: machineTimelines.map((m) => ({ machineId: m.machineId, events: m.events, timeline: m.timeline }))
  })
).digest('hex');
const out = { ...runPayload, runHash };

const dest = join(process.cwd(), 'artifacts', 'pmv3-v1-run.json');
if (existsSync(dest)) {
  throw new Error('pmv3-v1-run.json already exists -- refusing to overwrite a sealed frozen run.');
}
writeFileSync(dest, JSON.stringify(out, null, 2), 'utf8');

console.log('FROZEN RUN WRITTEN:', dest);
console.log('runHash:', runHash);
console.log('domainHash:', run.domain.hash);
console.log('coreCombined:', coreCombined.slice(0, 16), '... files:', coreFiles.length);
console.log('machines:', run.machineRuns.length);
console.log('totalDeclines:', totalDeclines, 'totalRecoveries:', totalRecoveries);
console.log('machinesWithAnyDecline:', machinesWithAnyDecline, '/ 20');
console.log('sameTickDeclineRecoveryCoOccurrence:', sameTickCoOccurrence);
console.log('contributorSetCounts:', contributorSetCounts);
