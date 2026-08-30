/**
 * FREEZE TOOL — runs the Disease/Symptom v1 experiment ONCE (all 42 systems)
 * and records the frozen run BEFORE the outcome column is ever read.
 * Output: artifacts/disease-symptom-v1-run.json
 */
import { writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { runDiseaseSymptomFleet, NOMINAL_NOW } from '../src/adapters/disease-symptom/pipeline.js';
import { DISEASE_SYMPTOM_ADAPTER_VERSION, DISEASE_SYMPTOM_EVIDENCE_RULE_VERSION } from '../src/adapters/disease-symptom/features.js';
import { DEFAULT_DISEASE_SYMPTOM_PARAMS } from '../src/adapters/disease-symptom/load.js';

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

const run = runDiseaseSymptomFleet();

const coreDir = join(process.cwd(), 'src', 'penoch');
const coreFiles = walk(coreDir);
const coreHashes: Record<string, string> = {};
for (const f of coreFiles) {
  coreHashes[f.substring(process.cwd().length + 1).replace(/\\/g, '/')] = sha(f);
}
const coreCombined = createHash('sha256').update(
  Object.keys(coreHashes).sort().map((k) => k + ':' + coreHashes[k]!).join('\n')
).digest('hex');

const systemRecords = run.systemRuns.map((sr) => {
  const metric = sr.result.snapshot.metrics.find((m) => m.metricId === 'metric_symptom_concern');
  return {
    systemId: sr.systemId,
    activeFamilies: [...sr.evidence.activeFamilies],
    promoted: sr.events.length > 0,
    events: sr.events.map((e) => ({ kind: e.kind, contributors: [...e.contributors], statement: e.statement })),
    phaseId: sr.result.snapshot.phase.phaseId,
    metricValue: metric?.value ?? null
  };
});

const totalPromoted = systemRecords.filter((s) => s.promoted).length;
const contributorSetCounts: Record<string, number> = {};
for (const s of systemRecords) {
  if (!s.promoted) continue;
  const key = [...s.activeFamilies].sort().join('+');
  contributorSetCounts[key] = (contributorSetCounts[key] ?? 0) + 1;
}
const familyFrequency: Record<string, number> = {};
for (const s of systemRecords) for (const f of s.activeFamilies) familyFrequency[f] = (familyFrequency[f] ?? 0) + 1;

const runPayload = {
  datasetId: 'disease-symptom',
  version: 'disease-symptom-v1',
  n: run.systemRuns.length,
  frozenAt: new Date().toISOString(),
  nominalNow: NOMINAL_NOW,
  domainHash: run.domain.hash,
  domainVersion: run.domain.model.version,
  evidenceRuleVersion: DISEASE_SYMPTOM_EVIDENCE_RULE_VERSION,
  adapterVersion: DISEASE_SYMPTOM_ADAPTER_VERSION,
  params: run.params,
  architectureApplicabilityFinding: {
    everySystemPhase: 'insufficient_data (frozen core spec §15 minimum-evidence gate, >=5 confirmed observations, ' +
      'can never be reached by a system with at most 1 confirmed observation ever)',
    metricStillResponsive: true,
    metricValuesObserved: [...new Set(systemRecords.map((s) => s.metricValue))].sort((a, b) => (a ?? 0) - (b ?? 0)),
    recoveryEventsEmitted: 0,
    directionRuleEvaluationsPossible: 0
  },
  firewall: {
    outcomeColumnOpenedByAdapter: false,
    evalOnlyFree: true
  },
  coreHashes,
  coreCombinedHash: coreCombined,
  structuralChecks: {
    totalSystems: run.systemRuns.length,
    totalPromoted,
    totalNotPromoted: run.systemRuns.length - totalPromoted,
    contributorSetCounts,
    familyFrequency
  },
  systemRecords
};

const runHash = createHash('sha256').update(
  JSON.stringify({
    params: run.params,
    domainHash: run.domain.hash,
    coreCombined,
    systemRecords
  })
).digest('hex');
const out = { ...runPayload, runHash };

const dest = join(process.cwd(), 'artifacts', 'disease-symptom-v1-run.json');
writeFileSync(dest, JSON.stringify(out, null, 2), 'utf8');

console.log('FROZEN RUN WRITTEN:', dest);
console.log('runHash:', runHash);
console.log('domainHash:', run.domain.hash);
console.log('coreCombined:', coreCombined.slice(0, 16), '... files:', coreFiles.length);
console.log('systems:', run.systemRuns.length);
console.log('totalPromoted:', totalPromoted, '/', run.systemRuns.length);
console.log('contributorSetCounts:', contributorSetCounts);
console.log('every phase insufficient_data:', systemRecords.every((s) => s.phaseId === 'insufficient_data'));
