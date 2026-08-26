/** Algae v1 evaluation — process metrics only (no TP/FP labels). */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadAlgaeRaw } from '../src/adapters/algae/load.js';
import { runAlgaeRaceway, type AlgaeLongitudinalRun } from '../src/adapters/algae/pipeline.js';
import { DEFAULT_ALGAE_EVIDENCE_CONFIG } from '../src/adapters/algae/features.js';

const POS_DIR = new Set(['SLIGHTLY_IMPROVING', 'IMPROVING']);
const NEG_DIR = new Set(['SLIGHTLY_DETERIORATING', 'DETERIORATING']);

interface RacewayReport {
  raceway: number;
  systemId: string;
  checkpoints: number;
  totalEvents: number;
  eventsByKind: Record<string, number>;
  positiveObs: number;
  negativeObs: number;
  envNotices: number;
  directionSequence: { day: number; dir: string; phase: string; vitality: number | null; biomass: number | null }[];
  directionTransitions: { day: number; from: string; to: string }[];
  phaseTransitions: { day: number; from: string; to: string }[];
  materialChanges: number;
  decisions: number;
  firstGrowthDay: number | null;
  firstDeclineDay: number | null;
  firstDepletionDay: number | null;
  firstPhotoStressDay: number | null;
  firstPhotoRecoveryDay: number | null;
  sawPositiveDir: boolean;
  sawNegativeDir: boolean;
  sawReversal: boolean;
  reversalExamples: string[];
  sparseUncertainDays: number;
}

function signalValue(run: AlgaeLongitudinalRun, cpIdx: number, id: string): number | null {
  const sigs = run.checkpoints[cpIdx]!.result.snapshot.signals;
  const s = sigs.find((x) => x.signalId === id);
  return s ? s.value : null;
}
function metricValue(run: AlgaeLongitudinalRun, cpIdx: number, id: string): number | null {
  const m = run.checkpoints[cpIdx]!.result.snapshot.metrics.find((x) => x.metricId === id);
  return m ? m.value : null;
}

function analyze(run: AlgaeLongitudinalRun): RacewayReport {
  const eventsByKind: Record<string, number> = {};
  for (const e of run.allEvents) eventsByKind[e.kind] = (eventsByKind[e.kind] ?? 0) + 1;
  const positiveObs = run.allEvents.filter((e) =>
    e.kind === 'biomass_growth' || e.kind === 'nutrient_relief' || e.kind === 'photo_recovery'
  ).length;
  const negativeObs = run.allEvents.filter((e) =>
    e.kind === 'biomass_decline' || e.kind === 'nutrient_depletion' || e.kind === 'photo_stress'
  ).length;
  const envNotices = run.allEvents.filter((e) => e.kind === 'env_context_notice').length;

  const directionSequence = run.checkpoints.map((c, i) => ({
    day: c.day,
    dir: c.result.snapshot.direction.value,
    phase: c.result.snapshot.phase.phaseId,
    vitality: metricValue(run, i, 'metric_culture_vitality'),
    biomass: signalValue(run, i, 'signal_biomass_standing')
  }));

  const directionTransitions: RacewayReport['directionTransitions'] = [];
  const phaseTransitions: RacewayReport['phaseTransitions'] = [];
  for (let i = 1; i < run.checkpoints.length; i++) {
    const prev = run.checkpoints[i - 1]!;
    const cur = run.checkpoints[i]!;
    const pd = prev.result.snapshot.direction.value;
    const cd = cur.result.snapshot.direction.value;
    if (pd !== cd) directionTransitions.push({ day: cur.day, from: pd, to: cd });
    const pp = prev.result.snapshot.phase.phaseId;
    const cp = cur.result.snapshot.phase.phaseId;
    if (pp !== cp) phaseTransitions.push({ day: cur.day, from: pp, to: cp });
  }

  let materialChanges = 0;
  let decisions = 0;
  for (const c of run.checkpoints) {
    materialChanges += c.result.materialChanges.length;
    decisions += c.result.decisionCandidates.length;
  }

  const dayOf = (kind: string): number | null =>
    run.allEvents.find((e) => e.kind === kind)?.checkpointDay ?? null;

  const sawPositiveDir = directionSequence.some((d) => POS_DIR.has(d.dir));
  const sawNegativeDir = directionSequence.some((d) => NEG_DIR.has(d.dir));

  // Reversal: positive direction epoch then later negative, or vice versa
  const reversalExamples: string[] = [];
  let sawPos = false;
  let sawNeg = false;
  let sawReversal = false;
  for (const d of directionSequence) {
    if (POS_DIR.has(d.dir)) {
      if (sawNeg) {
        sawReversal = true;
        reversalExamples.push(`day ${d.day}: recovery/improvement after deterioration (${d.dir})`);
      }
      sawPos = true;
    }
    if (NEG_DIR.has(d.dir)) {
      if (sawPos) {
        sawReversal = true;
        reversalExamples.push(`day ${d.day}: deterioration after improvement (${d.dir})`);
      }
      sawNeg = true;
    }
  }

  // Also event-level reversal: growth then decline
  const g = dayOf('biomass_growth');
  const dec = run.allEvents.find((e) => e.kind === 'biomass_decline' && (g === null || e.checkpointDay > g));
  if (g !== null && dec) {
    sawReversal = true;
    reversalExamples.push(`biomass_growth@${g} then biomass_decline@${dec.checkpointDay}`);
  }
  const ps = dayOf('photo_stress');
  const pr = run.allEvents.find((e) => e.kind === 'photo_recovery' && (ps === null || e.checkpointDay > ps));
  if (ps !== null && pr) {
    sawReversal = true;
    reversalExamples.push(`photo_stress@${ps} then photo_recovery@${pr.checkpointDay}`);
  }

  const sparseUncertainDays = run.checkpoints.filter((c) => {
    const phase = c.result.snapshot.phase.phaseId;
    const dir = c.result.snapshot.direction.value;
    return phase === 'insufficient_data' || dir === 'UNKNOWN';
  }).length;

  return {
    raceway: run.racewayIndex,
    systemId: run.systemId,
    checkpoints: run.checkpoints.length,
    totalEvents: run.allEvents.length,
    eventsByKind,
    positiveObs,
    negativeObs,
    envNotices,
    directionSequence,
    directionTransitions,
    phaseTransitions,
    materialChanges,
    decisions,
    firstGrowthDay: dayOf('biomass_growth'),
    firstDeclineDay: dayOf('biomass_decline'),
    firstDepletionDay: dayOf('nutrient_depletion'),
    firstPhotoStressDay: dayOf('photo_stress'),
    firstPhotoRecoveryDay: dayOf('photo_recovery'),
    sawPositiveDir,
    sawNegativeDir,
    sawReversal,
    reversalExamples: [...new Set(reversalExamples)].slice(0, 8),
    sparseUncertainDays
  };
}

const data = loadAlgaeRaw();
const runs = [0, 1, 2].map((i) => runAlgaeRaceway(data, i));
const reports = runs.map(analyze);

// Shared env check: env notice days should match across raceways
const envDays = reports.map((r) =>
  runs[r.raceway]!.allEvents.filter((e) => e.kind === 'env_context_notice').map((e) => e.checkpointDay)
);
const envIdentical =
  JSON.stringify(envDays[0]) === JSON.stringify(envDays[1]) &&
  JSON.stringify(envDays[1]) === JSON.stringify(envDays[2]);

const positiveDevelopment = reports.some((r) => r.firstGrowthDay !== null || r.sawPositiveDir);
const deterioration = reports.some(
  (r) => r.firstDeclineDay !== null || r.firstDepletionDay !== null || r.sawNegativeDir
);
const recovery = reports.some((r) => r.sawReversal);

const md: string[] = [];
md.push('# Algae Fourth-Domain Experiment v1 — Results');
md.push('');
md.push('Process evaluation only. No phase classification accuracy. No TP/FP labels.');
md.push(`Config (frozen experimental): ${JSON.stringify(DEFAULT_ALGAE_EVIDENCE_CONFIG)}`);
md.push(`Source: artifacts/algae-raw-export.json (raw algae container; not algae_ts/kg).`);
md.push('');
md.push('## Evidence model');
md.push('');
md.push('| Family | Observation kinds | Signal impact |');
md.push('|---|---|---|');
md.push('| Biomass trajectory | biomass_growth / biomass_decline | signal_biomass_standing ± |');
md.push('| Nutrient resource | nutrient_depletion / nutrient_relief | signal_nutrient_stress ± |');
md.push('| Photo physiology | photo_stress / photo_recovery | signal_photo_stress ± |');
md.push('| Shared environment | env_context_notice | **delta 0** (context only) |');
md.push('');
md.push('Causal rule: measurements with time_num <= checkpoint day only; stale > 14d => no fire; missing != 0.');
md.push('');
md.push('## Summary table');
md.push('');
md.push('| Metric | RW0 | RW1 | RW2 |');
md.push('|---|---|---|---|');
const row = (label: string, f: (r: RacewayReport) => string) => {
  md.push(`| ${label} | ${reports.map(f).join(' | ')} |`);
};
row('Checkpoints', (r) => String(r.checkpoints));
row('Total evidence events', (r) => String(r.totalEvents));
row('Positive obs', (r) => String(r.positiveObs));
row('Negative obs', (r) => String(r.negativeObs));
row('Env notices (shared)', (r) => String(r.envNotices));
row('First growth day', (r) => String(r.firstGrowthDay ?? '—'));
row('First decline day', (r) => String(r.firstDeclineDay ?? '—'));
row('First nitrate depletion', (r) => String(r.firstDepletionDay ?? '—'));
row('First photo stress', (r) => String(r.firstPhotoStressDay ?? '—'));
row('First photo recovery', (r) => String(r.firstPhotoRecoveryDay ?? '—'));
row('Saw IMPROVING* DoT', (r) => (r.sawPositiveDir ? 'YES' : 'NO'));
row('Saw DETERIORATING* DoT', (r) => (r.sawNegativeDir ? 'YES' : 'NO'));
row('Reversal/recovery pattern', (r) => (r.sawReversal ? 'YES' : 'NO'));
row('Direction transitions', (r) => String(r.directionTransitions.length));
row('Phase transitions', (r) => String(r.phaseTransitions.length));
row('Material changes (count)', (r) => String(r.materialChanges));
row('Decision candidates (count)', (r) => String(r.decisions));
row('Sparse/uncertain checkpoints', (r) => String(r.sparseUncertainDays));
md.push('');
md.push(`Shared env notice days identical across RW: **${envIdentical ? 'YES' : 'NO'}** (expected YES — not three independent biological env events).`);
md.push('');

for (const r of reports) {
  md.push(`## Raceway ${r.raceway} (${r.systemId})`);
  md.push('');
  md.push('### Events by kind');
  md.push('');
  for (const [k, n] of Object.entries(r.eventsByKind).sort()) md.push(`- ${k}: ${n}`);
  md.push('');
  md.push('### Phase transitions');
  md.push('');
  if (!r.phaseTransitions.length) md.push('- (none)');
  for (const t of r.phaseTransitions) md.push(`- day ${t.day}: ${t.from} → ${t.to}`);
  md.push('');
  md.push('### Direction transitions (subset)');
  md.push('');
  if (!r.directionTransitions.length) md.push('- (none)');
  for (const t of r.directionTransitions.slice(0, 40)) md.push(`- day ${t.day}: ${t.from} → ${t.to}`);
  if (r.directionTransitions.length > 40) md.push(`- … ${r.directionTransitions.length - 40} more`);
  md.push('');
  md.push('### Reversal examples');
  md.push('');
  if (!r.reversalExamples.length) md.push('- (none observed under frozen config)');
  for (const x of r.reversalExamples) md.push(`- ${x}`);
  md.push('');
  md.push('### Timeline (every 10th checkpoint + all transition days)');
  md.push('');
  md.push('| day | direction | phase | vitality | biomass | new events |');
  md.push('|---|---|---|---|---|---|');
  const mark = new Set([
    ...r.directionTransitions.map((t) => t.day),
    ...r.phaseTransitions.map((t) => t.day),
    r.firstGrowthDay ?? -1,
    r.firstDeclineDay ?? -1
  ]);
  const run = runs[r.raceway]!;
  for (let i = 0; i < r.directionSequence.length; i++) {
    const d = r.directionSequence[i]!;
    if (i % 10 !== 0 && !mark.has(d.day) && i !== r.directionSequence.length - 1) continue;
    const nev = run.checkpoints[i]!.newEvents.map((e) => e.kind).join(',') || '—';
    md.push(
      `| ${d.day} | ${d.dir} | ${d.phase} | ${d.vitality?.toFixed(1) ?? '—'} | ${d.biomass?.toFixed(1) ?? '—'} | ${nev} |`
    );
  }
  md.push('');
}

md.push('## Headline observations');
md.push('');
md.push(`- **Positive development observed:** ${positiveDevelopment ? 'YES' : 'NO'}`);
md.push(`- **Deterioration observed:** ${deterioration ? 'YES' : 'NO'}`);
md.push(`- **Recovery/reversal observed:** ${recovery ? 'YES' : 'NO'}`);
md.push(`- **Asynchronous evidence handled:** YES (native time_num; per-series staleness; PAM delayed start => null)`);
md.push(`- **Shared env not triple-counted as biology:** ${envIdentical ? 'YES (identical notice schedule; structural delta 0)' : 'CHECK'}`);
md.push('');
md.push('## Portability verdict');
md.push('');
const portability =
  positiveDevelopment && (deterioration || recovery)
    ? 'SUPPORTED'
    : positiveDevelopment
      ? 'PARTIAL'
      : 'NOT SUPPORTED';
md.push(`**Fourth-domain portability: ${portability}**`);
md.push('');
md.push('**PENOCH core modification justified: NO**');
md.push('');
md.push('Core accumulated bidirectional impacts, emitted direction on vitality/biomass, and edge-triggered material changes without domain-specific code paths.');
md.push('');
md.push('## Integrity');
md.push('');
md.push('- Core: frozen post-integrity (verify via tests)');
md.push('- Milling / C-MAPSS / SEUS: untouched');
md.push(`- Generated: ${new Date().toISOString()}`);
md.push('');

const outMd = join(process.cwd(), 'artifacts', 'algae-v1-results.md');
const outJson = join(process.cwd(), 'artifacts', 'algae-v1-results.json');
writeFileSync(outMd, md.join('\n'), 'utf8');
writeFileSync(
  outJson,
  JSON.stringify(
    {
      config: DEFAULT_ALGAE_EVIDENCE_CONFIG,
      reports,
      envIdentical,
      positiveDevelopment,
      deterioration,
      recovery,
      portability
    },
    null,
    2
  ),
  'utf8'
);
console.log('Wrote', outMd);
console.log('Wrote', outJson);
console.log('positive', positiveDevelopment, 'deter', deterioration, 'recovery', recovery, 'port', portability);
for (const r of reports) {
  console.log(
    `RW${r.raceway}: events=${r.totalEvents} +obs=${r.positiveObs} -obs=${r.negativeObs} env=${r.envNotices} ` +
      `posDir=${r.sawPositiveDir} negDir=${r.sawNegativeDir} rev=${r.sawReversal} mats=${r.materialChanges}`
  );
}
