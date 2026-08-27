/**
 * FREEZE TOOL — runs the RW9 v1 experiment ONCE and records the frozen run
 * BEFORE any reference-discharge capacity is read. Imports nothing from the
 * evaluation-only zone of load.ts. Output: artifacts/battery-rw9-v1-run.json
 */
import { writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { loadRw9, DEFAULT_BATTERY_PARAMS } from '../src/adapters/battery/load.js';
import { runBatteryRw9, DEMO_NOW } from '../src/adapters/battery/pipeline.js';
import { BATTERY_EVIDENCE_RULE_VERSION, BATTERY_ADAPTER_VERSION } from '../src/adapters/battery/features.js';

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

const run = runBatteryRw9(null, null, DEFAULT_BATTERY_PARAMS, DEMO_NOW);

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

// ---- run timeline projection ----
const timeline = run.checkpoints.map((c) => ({
  day: c.dayIndex,
  dir: c.result.snapshot.direction.value,
  phase: c.result.snapshot.phase.phaseId,
  health: c.result.snapshot.signals.find((s) => s.signalId === 'signal_technical_health_tendency')?.value ?? null,
  integrity: c.result.snapshot.metrics.find((m) => m.metricId === 'metric_asset_integrity')?.value ?? null,
  newEvents: c.newEvents.map((e) => ({ kind: e.kind, statement: e.statement })),
  confirmedTotal: c.confirmedTotal,
  materialChanges: c.result.materialChanges.map((m) => ({ type: m.type, severity: m.severity, label: m.label })),
  decisions: c.result.decisionCandidates.length
}));

const runPayload = {
  systemId: run.systemId,
  frozenAt: new Date().toISOString(),
  demoNow: DEMO_NOW,
  domainHash: run.domain.hash,
  domainVersion: run.domain.model.version,
  evidenceRuleVersion: BATTERY_EVIDENCE_RULE_VERSION,
  adapterVersion: BATTERY_ADAPTER_VERSION,
  params: DEFAULT_BATTERY_PARAMS,
  parameterBases: {
    baselineDays: 'Frozen early-window baseline per prereg §2; immutable after start.',
    cellMinBase: 'Minimum baseline samples per conditioning cell (class×SoC-band).',
    dayCellMin: 'Minimum same-cell samples for a day residual to count.',
    zDeviation: 'Family episode entry |z| threshold vs frozen cell envelope.',
    persistDaysFamily: 'Consecutive qualifying days required per family episode.',
    ySpanDays: 'Y cross-family qualification span (prereg §3-Y).',
    yMinFamilies: 'Y minimum agreeing families (prereg: >=2 of E/X/G).',
    cooldownDays: 'Global minimum days between promotions (either sign).',
    rearmQuietDays: 'Same-sign block merge guard: gap below this = same persistent condition.',
    thermalVetoZ: 'Day thermal |z| counted as thermally-explained for the veto.',
    cvTailBandVmax: 'Reserved CV-tail band marker (charge upper band context).',
    minStepDurationSec: 'Minimum step duration for residual eligibility.',
    tinyCurrentAmp: 'Current below this is the tiny-current sparsity-excluded class.'
  },
  firewall: {
    totalRows: run.load.totalRows,
    ordinaryRows: run.load.ordinarySteps.length,
    referenceExcludedCount: run.load.referenceExcluded.length,
    zeroDurationOrdinaryRows: run.load.zeroDurationOrdinaryRows,
    evalOnlyFree: true
  },
  coreHashes,
  coreCombinedHash: coreCombined,
  allEvents: run.allEvents,
  timeline
};

const runHash = createHash('sha256').update(
  JSON.stringify({
    params: DEFAULT_BATTERY_PARAMS,
    domainHash: run.domain.hash,
    coreCombined,
    allEvents: run.allEvents,
    timeline
  })
).digest('hex');
const out = { ...runPayload, runHash };

const dest = join(process.cwd(), 'artifacts', 'battery-rw9-v1-run.json');
writeFileSync(dest, JSON.stringify(out, null, 2), 'utf8');

const last = timeline[timeline.length - 1]!;
console.log('FROZEN RUN WRITTEN:', dest);
console.log('runHash:', runHash);
console.log('domainHash:', run.domain.hash);
console.log('coreCombined:', coreCombined.slice(0, 16), '... files:', coreFiles.length);
console.log('checkpoints:', timeline.length, 'events:', run.allEvents.length);
console.log('final: dir=' + last.dir, 'phase=' + last.phase, 'integrity=' + last.integrity, 'confirmed=' + last.confirmedTotal);
const declines = run.allEvents.filter((e) => e.kind === 'battery_structural_decline');
const improves = run.allEvents.filter((e) => e.kind === 'battery_structural_improvement');
const notices = run.allEvents.filter((e) => e.kind === 'battery_context_notice');
console.log('decline promos:', declines.map((e) => e.dayIndex));
console.log('improvement promos:', improves.map((e) => e.dayIndex));
console.log('context notices:', notices.length);
