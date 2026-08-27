/**
 * EVALUATION TOOL — post-freeze only. Reads the frozen run record and ONLY NOW
 * reveals the 80 reference-discharge capacities. No tuning; descriptive eval
 * per preregistration §5–§7. Output: battery-rw9-v1-results.{md,json}
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readReferenceDischargeCapacity } from '../src/adapters/battery/load.js';

interface TimelinePoint { day: number; dir: string; phase: string; health: number | null; integrity: number | null; newEvents: { kind: string; statement: string }[]; confirmedTotal: number; materialChanges: { type: string; severity: string; label: string }[]; decisions: number }
interface RunRecord { systemId: string; frozenAt: string; domainHash: string; runHash: string; params: Record<string, number>; timeline: TimelinePoint[]; allEvents: { kind: string; dayIndex: number; statement: string; anomalyFlags: string[]; metadata: Record<string, unknown> }[]; firewall: Record<string, unknown>; coreCombinedHash: string }

const run: RunRecord = JSON.parse(readFileSync(join(process.cwd(), 'artifacts', 'battery-rw9-v1-run.json'), 'utf8'));
const csvText = readFileSync(join(process.cwd(), 'DATA_TEST4', 'RW9_steps.csv'), 'utf8');

// ---- capacity reveal (evaluation-only zone; first touch in this experiment) ----
const caps = readReferenceDischargeCapacity(csvText);
const first = caps[0]!.capacityAh;
const capPct = caps.map((c) => (c.capacityAh / first) * 100);
const capDay = caps.map((c) => Math.ceil(c.endSeconds / 86400));

// ---- helpers ----
function rank(v: number[]): number[] {
  const idx = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(v.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1]![0] === idx[i]![0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k]![1]!] = avg;
    i = j + 1;
  }
  return r;
}
function pearson(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length);
  const ra = rank(a.slice(0, n)); const rb = rank(b.slice(0, n));
  const ma = ra.reduce((s, x) => s + x, 0) / n; const mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0, da = 0, dbv = 0;
  for (let i = 0; i < n; i++) { const x = ra[i]! - ma; const y = rb[i]! - mb; num += x * y; da += x * x; dbv += y * y; }
  return da && dbv ? num / Math.sqrt(da * dbv) : 0;
}
const spearman = pearson;

const integrityAt = (day: number): number | null => {
  let last: number | null = null;
  for (const t of run.timeline) { if (t.day <= day && t.integrity !== null) last = t.integrity; if (t.day > day) break; }
  return last;
};
const dirAt = (day: number): string => {
  let last = 'UNKNOWN';
  for (const t of run.timeline) { if (t.day <= day && t.dir) last = t.dir; if (t.day > day) break; }
  return last;
};
const ADVERSE = new Set(['SLIGHTLY_DETERIORATING', 'DETERIORATING']);
const IMPROVING = new Set(['SLIGHTLY_IMPROVING', 'IMPROVING']);

// integrity/health at each ref completion
const refIntegrity = capDay.map((d) => integrityAt(d));
const refDir = capDay.map((d) => dirAt(d));

// fade crossings (retrospective)
const crossings: Record<string, number | null> = {};
for (const th of [90, 80, 70, 60, 50, 40]) {
  let cross: number | null = null;
  for (let i = 0; i < capPct.length; i++) if (capPct[i]! < th) { cross = i + 1; break; }
  crossings[`lt${th}pct_at_ref`] = cross;
}

// ---- Q1: adverse before/through fade ----
const firstLt90 = crossings['lt90pct_at_ref'] ?? null;
const firstAdverseRef = refDir.findIndex((d) => ADVERSE.has(d));
const adverseAtRefCount = refDir.filter((d) => ADVERSE.has(d)).length;
const adverseBeforeCrossing = firstLt90 !== null ? refDir.slice(0, firstLt90).filter((d) => ADVERSE.has(d)).length : 0;

// ---- Q6: rebounds ----
const rebounds: { ref: number; day: number; pct: number; prevPct: number; dir: string }[] = [];
for (let i = 1; i < capPct.length; i++) {
  if (capPct[i]! > capPct[i - 1]!) {
    rebounds.push({ ref: i + 1, day: capDay[i]!, pct: capPct[i]!, prevPct: capPct[i - 1]!, dir: refDir[i]! });
  }
}
const reboundsStayedNonImproving = rebounds.filter((r) => !IMPROVING.has(r.dir)).length;

// ---- improvement promos vs capacity ----
const improvePromos = run.allEvents.filter((e) => e.kind === 'battery_structural_improvement');
let improperImprovements = 0;
for (const p of improvePromos) {
  // capacity change over next two refs after promo day
  const idxAfter = capDay.findIndex((d) => d >= (p.dayIndex as number));
  if (idxAfter >= 0 && idxAfter + 2 < capPct.length) {
    const slope = capPct[idxAfter + 2]! - capPct[idxAfter]!;
    if (slope < 0) improperImprovements++;
  }
}

// ---- Q2/Q4 baselines: recompute Layer-A daily aggregates (post-hoc, eval side) ----
// Daily mean temperature z vs first-14-day baseline, from ordinary rows.
const lines = csvText.split(/\r?\n/).filter((l) => l.trim());
const header = lines[0]!.split(',');
const ci = (name: string) => header.indexOf(name);
const dayTemp = new Map<number, { sum: number; n: number }>();
const daySwitch = new Map<number, { switches: number; rows: number }>();
let prevType = '';
let prevDay = -1;
for (let i = 1; i < lines.length; i++) {
  const cols = lines[i]!.split(',');
  const comment = (cols[ci('comment')] ?? '').trim();
  if (comment.startsWith('reference') || comment.startsWith('rest post reference')) continue;
  const endS = Number(cols[ci('end_seconds')]);
  const day = Math.ceil(endS / 86400);
  const type = (cols[ci('type')] ?? '').trim();
  const temp = Number(cols[ci('temperature_mean')]);
  const t = dayTemp.get(day) ?? { sum: 0, n: 0 };
  if (Number.isFinite(temp)) { t.sum += temp; t.n++; }
  dayTemp.set(day, t);
  const sw = daySwitch.get(day) ?? { switches: 0, rows: 0 };
  sw.rows++;
  if (prevDay === day && prevType !== type) sw.switches++;
  daySwitch.set(day, sw);
  prevType = type; prevDay = day;
}
const baseDays = Array.from(dayTemp.entries()).filter(([d]) => d <= 14);
const baseMu = baseDays.reduce((s, [, v]) => s + v.sum / v.n, 0) / baseDays.length;
const baseSd = Math.sqrt(baseDays.reduce((s, [, v]) => { const m = v.sum / v.n; return s + (m - baseMu) ** 2; }, 0) / baseDays.length) || 1e-6;
const thermalZDay = (d: number): number => { const v = dayTemp.get(d); return v && v.n ? ((v.sum / v.n) - baseMu) / baseSd : 0; };

// daily integrity deltas aligned to timeline
const deltas: { day: number; dInt: number; tZ: number; switches: number }[] = [];
for (let i = 1; i < run.timeline.length; i++) {
  const a = run.timeline[i - 1]!; const b = run.timeline[i]!;
  if (a.integrity === null || b.integrity === null) continue;
  if (b.day - a.day > 3) continue; // skip big gaps
  deltas.push({ day: b.day, dInt: b.integrity - a.integrity, tZ: thermalZDay(b.day), switches: daySwitch.get(b.day)?.switches ?? 0 });
}
const rhoThermalDelta = spearman(deltas.map((x) => x.tZ), deltas.map((x) => x.dInt));
const rhoSwitchDelta = spearman(deltas.map((x) => x.switches), deltas.map((x) => x.dInt));

// capacity vs integrity vs age
const pairs = caps.map((c, i) => ({ i, day: capDay[i]!, pct: capPct[i]!, integ: refIntegrity[i] })).filter((p) => p.integ !== null) as { i: number; day: number; pct: number; integ: number }[];
const rhoCapInteg = spearman(pairs.map((p) => p.pct), pairs.map((p) => p.integ));
const rhoAgeInteg = spearman(pairs.map((p) => p.day), pairs.map((p) => p.integ));
const rhoCapAge = spearman(pairs.map((p) => p.pct), pairs.map((p) => p.day));
// first-difference alignment per ref interval (info beyond age: capacity deltas vary, age deltas constant)
const dCap: number[] = []; const dInt: number[] = [];
for (let i = 1; i < pairs.length; i++) { dCap.push(pairs[i]!.pct - pairs[i - 1]!.pct); dInt.push(pairs[i]!.integ - pairs[i - 1]!.integ); }
const rhoDeltaCapInteg = spearman(dCap, dInt);

// material changes vs capacity slope segments
const phaseChanges = run.timeline.filter((t) => t.materialChanges.some((m) => m.type === 'PHASE_TRANSITION'));
const criticalBreaches = run.timeline.filter((t) => t.materialChanges.some((m) => m.severity === 'CRITICAL'));
const decisionsTotal = run.timeline.reduce((s, t) => s + t.decisions, 0);
const materialChangesTotal = run.timeline.reduce((s, t) => s + t.materialChanges.length, 0);

// capacity-leakage static check
const featuresSrc = readFileSync(join(process.cwd(), 'src', 'adapters', 'battery', 'features.ts'), 'utf8');
const pipelineSrc = readFileSync(join(process.cwd(), 'src', 'adapters', 'battery', 'pipeline.ts'), 'utf8');
const candidatesSrc = readFileSync(join(process.cwd(), 'src', 'adapters', 'battery', 'candidates.ts'), 'utf8');
const leakageFree = !featuresSrc.includes('readReferenceDischargeCapacity') && !pipelineSrc.includes('readReferenceDischargeCapacity') && !candidatesSrc.includes('readReferenceDischargeCapacity')
  && !featuresSrc.includes('reference discharge') && !pipelineSrc.includes('reference discharge');

// ---- classification per prereg §7 ----
const declinePromos = run.allEvents.filter((e) => e.kind === 'battery_structural_decline');
const adverseExists = declinePromos.length > 0;
const capInfoBeyondAge = (rhoCapInteg > rhoAgeInteg + 0.15) || (rhoDeltaCapInteg > 0.3);
const regimeIndependent = Math.abs(rhoSwitchDelta) < 0.3;
const tempNotDominant = Math.abs(rhoThermalDelta) < 0.5;
const reboundHandling = rebounds.length === 0 || reboundsStayedNonImproving / rebounds.length >= 0.5;
const noImproper = improperImprovements === 0;

let outcome: 'SUCCESS' | 'PARTIALLY INFORMATIVE' | 'INCONCLUSIVE' | 'FAILED';
const outcomeReasons: string[] = [];
if (!leakageFree) { outcome = 'FAILED'; outcomeReasons.push('capacity-leakage static check failed'); }
else if (!adverseExists) {
  outcome = run.timeline.at(-1)!.dir !== 'UNKNOWN' && (run.timeline.at(-1)!.integrity ?? 100) < 60 ? 'PARTIALLY INFORMATIVE' : 'INCONCLUSIVE';
  outcomeReasons.push('no adverse structural promotion occurred (adapter or data limitation — triage per §8)');
} else if (capInfoBeyondAge && regimeIndependent && tempNotDominant && reboundHandling && noImproper) {
  outcome = 'SUCCESS';
  outcomeReasons.push('adverse promotion exists; capacity ordering info exceeds age-only; regime/temperature decompositions clean; rebound + improvement behavior clean');
} else if (rhoCapInteg <= rhoAgeInteg + 0.05 && Math.abs(rhoDeltaCapInteg) < 0.1) {
  outcome = 'INCONCLUSIVE';
  outcomeReasons.push('outputs correlate with age but cannot be separated from chronology effects');
} else {
  outcome = 'PARTIALLY INFORMATIVE';
  outcomeReasons.push('deterioration detected with partial beyond-age information but some preregistered quality gates not met');
  if (!capInfoBeyondAge) outcomeReasons.push('capacity-ordering info did not clearly exceed age-only');
  if (!regimeIndependent) outcomeReasons.push('integrity deltas correlate with C/D/R switching density');
  if (!tempNotDominant) outcomeReasons.push('integrity deltas correlate with thermal drift');
  if (!reboundHandling) outcomeReasons.push('temporary capacity rebounds not consistently held non-improving');
  if (!noImproper) outcomeReasons.push('improvement promotion(s) not supported by subsequent capacity');
}

// ---- report ----
const md: string[] = [];
md.push('# Battery RW9 v1 — Frozen Run Evaluation (post-reveal)');
md.push('');
md.push(`Frozen run hash: \`${run.runHash}\``);
md.push(`Frozen at: ${run.frozenAt} · domain \`${run.domainHash.slice(0, 16)}…\` · core ${run.coreCombinedHash.slice(0, 16)}…`);
md.push(`Params (frozen): \`${JSON.stringify(run.params)}\``);
md.push(`Firewall: ${run.firewall.totalRows} rows → ${run.firewall.ordinaryRows} ordinary + ${run.firewall.referenceExcludedCount} reference excluded (eval-only). Static leakage check: **${leakageFree ? 'PASS' : 'FAIL'}**.`);
md.push('');
md.push(`## Capacity truth (revealed after freeze)`);
md.push('');
md.push(`- 80 reference discharges: ${first.toFixed(4)} Ah → ${caps.at(-1)!.capacityAh.toFixed(4)} Ah (**${capPct.at(-1)!.toFixed(1)}%** of initial)`);
md.push(`- Retrospective crossings: ${Object.entries(crossings).map(([k, v]) => `${k.replace('lt', '<').replace('_at_ref', '')} @ref#${v ?? '—'}`).join(', ')}`);
md.push(`- Temporary rebounds (cap% > prev ref): ${rebounds.length} occurrences`);
md.push('');
md.push('## Preregistered evaluation questions');
md.push('');
md.push(`**Q1 — adverse DoT before/through fade:** first adverse-ref = ${firstAdverseRef >= 0 ? `#${firstAdverseRef + 1}` : '—'}; first <90% crossing = ref#${firstLt90 ?? '—'}; adverse present at ${adverseAtRefCount}/80 refs (${adverseBeforeCrossing} before the <90% crossing).`);
md.push('');
md.push(`**Q2 — beyond age:** Spearman ρ(capacity%, integrity@ref) = ${rhoCapInteg.toFixed(3)}; ρ(day, integrity) = ${rhoAgeInteg.toFixed(3)}; ρ(capacity%, day) = ${rhoCapAge.toFixed(3)} (context); first-difference alignment ρ(Δcap, Δintegrity) = ${rhoDeltaCapInteg.toFixed(3)}. Age-only explains ordering at ρ=${rhoAgeInteg.toFixed(3)}; capacity adds information beyond age when ρ(cap) > ρ(age)+0.15 or Δ-alignment > 0.3.`);
md.push('');
md.push(`**Q3 — regime-only:** ρ(daily C/D/R switch count, daily integrity Δ) = ${rhoSwitchDelta.toFixed(3)} (|ρ|<0.3 required).`);
md.push('');
md.push(`**Q4 — temperature-only:** ρ(daily thermal z, daily integrity Δ) = ${rhoThermalDelta.toFixed(3)} (|ρ|<0.5 required; structural promotions additionally passed the in-run thermal veto).`);
md.push('');
md.push(`**Q5 — improper structural recovery:** improvement promotions = ${improvePromos.length}; not supported by subsequent capacity = ${improperImprovements}.`);
md.push('');
md.push(`**Q6 — through rebounds:** capacity rebounds: ${rebounds.length}; direction remained non-improving at ${reboundsStayedNonImproving}/${rebounds.length} (${rebounds.length ? ((reboundsStayedNonImproving / rebounds.length) * 100).toFixed(0) : 'n/a'}%).`);
md.push('');
md.push(`**Q7 — material changes:** ${materialChangesTotal} total (phase transitions at days ${phaseChanges.map((p) => p.day).join(', ') || '—'}; CRITICAL breaches at days ${criticalBreaches.map((p) => p.day).join(', ') || '—'}); decision candidates: ${decisionsTotal}.`);
md.push('');
md.push('## Direction / integrity timeline at reference completions');
md.push('');
md.push('| ref | day | capAh | cap% | dir@ref | integrity |');
md.push('|---|---|---|---|---|---|');
for (let i = 0; i < caps.length; i += 2) {
  md.push(`| ${i + 1} | ${capDay[i]} | ${caps[i]!.capacityAh.toFixed(3)} | ${capPct[i]!.toFixed(1)} | ${refDir[i]} | ${refIntegrity[i]?.toFixed(1) ?? '—'} |`);
}
md.push('');
md.push('## Structural promotions');
md.push('');
for (const e of run.allEvents.filter((x) => x.kind !== 'battery_context_notice')) {
  md.push(`- day ${e.dayIndex}: **${e.kind}** — ${e.statement}`);
}
if (improvePromos.length === 0 && declinePromos.length === 0) md.push('- (none)');
md.push('');
md.push('## Outcome');
md.push('');
md.push(`**${outcome}**`);
md.push('');
for (const r of outcomeReasons) md.push(`- ${r}`);
md.push('');
md.push('N=1 limitation applies under every outcome (prereg §7). Evaluation was purely post-freeze; no parameter was tuned after the capacity reveal.');
md.push('');
md.push('**Core modification justified: NO** (prereg §8 — triage order applies to any failure).');
md.push('');
md.push(`Generated: ${new Date().toISOString()}`);
md.push('');

writeFileSync(join(process.cwd(), 'artifacts', 'battery-rw9-v1-results.md'), md.join('\n'), 'utf8');
writeFileSync(join(process.cwd(), 'artifacts', 'battery-rw9-v1-results.json'), JSON.stringify({
  runHash: run.runHash, frozenAt: run.frozenAt, params: run.params,
  capacity: { first, last: caps.at(-1)!.capacityAh, pctLast: capPct.at(-1)!, crossings, rebounds: rebounds.length },
  questions: { firstAdverseRef: firstAdverseRef + 1, adverseAtRefCount, adverseBeforeCrossing, rhoCapInteg, rhoAgeInteg, rhoCapAge, rhoDeltaCapInteg, rhoSwitchDelta, rhoThermalDelta, rebounds, reboundsStayedNonImproving, improvePromos: improvePromos.length, improperImprovements, materialChangesTotal, decisionsTotal, phaseChangeDays: phaseChanges.map((p) => p.day), criticalDays: criticalBreaches.map((p) => p.day) },
  leakageFree, outcome, outcomeReasons
}, null, 2), 'utf8');
console.log('WROTE results. Outcome:', outcome);
console.log('rhoCapInteg', rhoCapInteg.toFixed(3), 'rhoAgeInteg', rhoAgeInteg.toFixed(3), 'rhoDeltaCapInteg', rhoDeltaCapInteg.toFixed(3));
console.log('rhoSwitchDelta', rhoSwitchDelta.toFixed(3), 'rhoThermalDelta', rhoThermalDelta.toFixed(3));
console.log('adverse refs', adverseAtRefCount, '/80; rebounds', rebounds.length, 'stayedNonImproving', reboundsStayedNonImproving);
console.log('declines@', declinePromos.map((e) => e.dayIndex), 'improves@', improvePromos.map((e) => e.dayIndex));
console.log('phaseChanges@', phaseChanges.map((p) => p.day), 'decisions', decisionsTotal, 'mats', materialChangesTotal);
