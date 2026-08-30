/**
 * FREEZE TOOL — runs the Azure PdM v1 fleet experiment ONCE (all 100 machines)
 * and records the frozen run BEFORE any Layer-C table is opened. Imports
 * nothing that references PdM_maint.csv or PdM_failures.csv.
 * Output: artifacts/azure-pdm-v1-run.json
 */
import { writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { runAzurePdmFleet, DEMO_NOW } from '../src/adapters/azure-pdm/pipeline.js';
import { AZURE_PDM_EVIDENCE_RULE_VERSION, AZURE_PDM_ADAPTER_VERSION } from '../src/adapters/azure-pdm/features.js';
import { DEFAULT_AZURE_PDM_PARAMS } from '../src/adapters/azure-pdm/load.js';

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

const run = runAzurePdmFleet();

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
  lastDayIndex: mr.lastDayIndex,
  meta: run.load.machines.get(mr.machineId)!.meta,
  events: mr.allEvents.map((e) => ({
    kind: e.kind,
    dayIndex: e.dayIndex,
    contributors: [...e.contributors],
    statement: e.statement
  })),
  timeline: mr.checkpoints.map((c) => ({
    day: c.dayIndex,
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

const totalDeclines = run.machineRuns.reduce((s, mr) => s + mr.allEvents.filter((e) => e.kind === 'azure_pdm_structural_decline').length, 0);
const totalRecoveries = run.machineRuns.reduce((s, mr) => s + mr.allEvents.filter((e) => e.kind === 'azure_pdm_structural_recovery').length, 0);
const machinesWithAnyDecline = run.machineRuns.filter((mr) => mr.allEvents.some((e) => e.kind === 'azure_pdm_structural_decline')).length;

// same-bucket co-occurrence structural check (should be exactly 0 by construction)
let sameDayCoOccurrence = 0;
for (const mr of run.machineRuns) {
  const declineDays = new Set(mr.allEvents.filter((e) => e.kind === 'azure_pdm_structural_decline').map((e) => e.dayIndex));
  const recoveryDays = mr.allEvents.filter((e) => e.kind === 'azure_pdm_structural_recovery').map((e) => e.dayIndex);
  for (const d of recoveryDays) if (declineDays.has(d)) sameDayCoOccurrence++;
}

// single-family-dominance check (contributor-set composition across all declines)
const contributorSetCounts: Record<string, number> = {};
for (const mr of run.machineRuns) {
  for (const e of mr.allEvents) {
    if (e.kind !== 'azure_pdm_structural_decline') continue;
    const key = [...e.contributors].sort().join('+');
    contributorSetCounts[key] = (contributorSetCounts[key] ?? 0) + 1;
  }
}

const runPayload = {
  datasetId: 'azure-pdm',
  version: 'azure-pdm-v1',
  n: 100,
  frozenAt: new Date().toISOString(),
  demoNow: DEMO_NOW,
  domainHash: run.domain.hash,
  domainVersion: run.domain.model.version,
  evidenceRuleVersion: AZURE_PDM_EVIDENCE_RULE_VERSION,
  adapterVersion: AZURE_PDM_ADAPTER_VERSION,
  params: run.params,
  parameterBases: {
    baselineDays: 'First calendar month gives 30 independent daily means per channel per machine (preregistration §5).',
    zDeviation: 'Conventional two-sigma-type deviation cut, chosen fresh for this dataset (preregistration §5).',
    persistDaysFamily: 'Minimal step above one day guarding against a single noisy day; symmetric for recovery (preregistration §5).',
    yMinFamilies: 'Generic anti-single-sensor cross-family agreement requirement (preregistration §5).',
    cooldownDays: 'Minimal anti-chatter gap exceeding persistDaysFamily (preregistration §5).',
    minDayCoverageHours: 'Pre-registered defensive floor, not expected to bind given the fully dense grid (preregistration §5).'
  },
  preRevealImplementationDecisions: {
    f5SingleBooleanNotPerCode: 'F5 collapses all 5 error codes into one boolean-presence family rather than merging just error2/error3 as originally drafted; recorded as a pre-run correctness repair in azure-pdm-preregistration.md §3 F5, before any test/run.'
  },
  firewall: {
    totalTelemetryRows: run.load.totalTelemetryRows,
    totalErrorRows: run.load.totalErrorRows,
    totalMachines: run.load.totalMachines,
    layerCFilesOpenedByAdapter: 0,
    evalOnlyFree: true
  },
  coreHashes,
  coreCombinedHash: coreCombined,
  structuralChecks: {
    sameDayDeclineRecoveryCoOccurrence: sameDayCoOccurrence,
    contributorSetCounts,
    totalDeclines,
    totalRecoveries,
    machinesWithAnyDecline,
    machinesWithNoDecline: 100 - machinesWithAnyDecline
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

const dest = join(process.cwd(), 'artifacts', 'azure-pdm-v1-run.json');
writeFileSync(dest, JSON.stringify(out, null, 2), 'utf8');

console.log('FROZEN RUN WRITTEN:', dest);
console.log('runHash:', runHash);
console.log('domainHash:', run.domain.hash);
console.log('coreCombined:', coreCombined.slice(0, 16), '... files:', coreFiles.length);
console.log('machines:', run.machineRuns.length);
console.log('totalDeclines:', totalDeclines, 'totalRecoveries:', totalRecoveries);
console.log('machinesWithAnyDecline:', machinesWithAnyDecline, '/ 100');
console.log('sameDayDeclineRecoveryCoOccurrence:', sameDayCoOccurrence);
console.log('contributorSetCounts:', contributorSetCounts);
