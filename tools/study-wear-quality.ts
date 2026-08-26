/**
 * DIAGNOSTIC â€” VB-blind wear-evidence feature dump for tools 4,7,8,13,14.
 * Uses only adapter-available features. VB printed post-hoc for labels only.
 * Does not modify any pipeline.
 */
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { loadMatFile } from '../src/adapters/milling/matfile.js';
import type { MatStruct } from '../src/adapters/milling/matfile.js';
import {
  extractRunFeaturesV4,
  extractEvidenceV4,
  DEFAULT_MILLING_CONFIG_V4,
  type EvidenceEventV4
} from '../src/adapters/milling/featuresV4.js';
import { prepareMillingDomain } from '../domains/manufacturing/milling-domain.js';
import { CONFIDENCE_MULTIPLIERS } from '../src/penoch/core/constants.js';
import { roundEffectiveImpact } from '../src/penoch/core/rounding.js';
import { WEAR_SIGNAL_ID } from '../domains/manufacturing/milling-domain.js';

const TOOLS = [4, 7, 8, 13, 14] as const;
const WEAR_KINDS = new Set([
  'wear_coherent_drift',
  'wear_acceleration',
  'transient_burst_evidence',
  'spectral_shift_evidence',
  'efficiency_drift'
]);

const root = loadMatFile(join(process.cwd(), 'DATA_TEST2/mill.mat')) as Record<string, unknown>;
const allRuns = (root as Record<string, unknown>)['mill'] as MatStruct[];
const byCase = new Map<number, MatStruct[]>();
for (const r of allRuns) {
  const c = Number(r['case']);
  const l = byCase.get(c) ?? [];
  l.push(r);
  byCase.set(c, l);
}
for (const l of byCase.values()) l.sort((a, b) => Number(a['run']) - Number(b['run']));

const domain = prepareMillingDomain();
const cfg = DEFAULT_MILLING_CONFIG_V4;

function maxVB(c: number): number {
  let m = 0;
  for (const r of byCase.get(c)!) {
    const v = Number(r['VB']);
    if (Number.isFinite(v) && v > m) m = v;
  }
  return m;
}
function vbAt(c: number, run: number): number | null {
  const row = byCase.get(c)!.find((r) => Number(r['run']) === run);
  if (!row) return null;
  const v = Number(row['VB']);
  return Number.isFinite(v) ? v : null;
}

function confidenceFor(ev: EvidenceEventV4): 'HIGH' | 'MEDIUM' | 'LOW' {
  if (ev.kind === 'wear_acceleration') return 'HIGH';
  if (ev.kind === 'transient_burst_evidence' && Number((ev.detail as any).persistWindows) >= 4) return 'HIGH';
  return 'MEDIUM';
}

function effectiveWear(type: string, conf: 'HIGH' | 'MEDIUM' | 'LOW'): number {
  const td = domain.model.observationTypes.find((t) => t.id === type);
  if (!td) return 0;
  const mult = CONFIDENCE_MULTIPLIERS[conf];
  let s = 0;
  for (const imp of td.impacts) {
    if (imp.signalId === WEAR_SIGNAL_ID) s += roundEffectiveImpact(imp.delta.value * mult);
  }
  return s;
}

interface Row {
  tool: number;
  role: string;
  run: number;
  kind: string;
  channel: string;
  medianRatio: number;
  worstRatio: number;
  kChannels: number;
  persistWindows: number | null;
  hfRatio: number | null;
  maxExcursion: number | null;
  confidence: string;
  effectiveWear: number;
  vbPostHoc: number | null;
}

const rows: Row[] = [];

for (const tool of TOOLS) {
  const role = maxVB(tool) >= 0.5 ? (tool === 8 ? 'TP-single-run-FN-under-K2' : 'TP') : 'FP';
  const features = extractRunFeaturesV4(byCase.get(tool)!, cfg);
  // Full life â€” dump every wear emission (no leakage concern for offline study)
  const evidence = extractEvidenceV4(features, cfg, features[features.length - 1].run);
  for (const ev of evidence.events) {
    if (!WEAR_KINDS.has(ev.kind)) continue;
    const d = ev.detail as Record<string, unknown>;
    const conf = confidenceFor(ev);
    rows.push({
      tool,
      role,
      run: ev.run,
      kind: ev.kind,
      channel: String(d.channel ?? d.worstChannel ?? 'n/a'),
      medianRatio: ev.medianRatio,
      worstRatio: Number(d.worstRatio ?? ev.medianRatio),
      kChannels: ev.kChannels,
      persistWindows: d.persistWindows != null ? Number(d.persistWindows) : (d.persHFWindows != null ? Number(d.persHFWindows) : null),
      hfRatio: d.hfRatio != null ? Number(d.hfRatio) : null,
      maxExcursion: d.maxExcursion != null ? Number(d.maxExcursion) : null,
      confidence: conf,
      effectiveWear: effectiveWear(ev.kind, conf),
      vbPostHoc: vbAt(tool, ev.run)
    });
  }
}

// Group by tool
const lines: string[] = [];
lines.push('# Wear-evidence quality study (VB-blind features)');
lines.push('');
lines.push('Adapter-available features only. VB is post-hoc label, never used for gating decisions.');
lines.push(`Config gates (unchanged): ratioThreshold=${cfg.ratioThreshold}, minChannels=${cfg.minChannels}, strongSingleRatio=${cfg.strongSingleRatio}, accelerationRatio=${cfg.accelerationRatio}, windowRatioThreshold=${cfg.windowRatioThreshold}, burstExcursionRatio=${cfg.burstExcursionRatio}, hfShiftRatio=${cfg.hfShiftRatio}`);
lines.push('');
lines.push('## Per-event dump');
lines.push('');
lines.push('| tool | role | run | kind | channel | medianRatio | worstRatio | kChannels | persistWin | hfRatio | maxExcursion | conf | effWear | VB(posthoc) |');
lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) {
  lines.push(
    `| ${r.tool} | ${r.role} | ${r.run} | ${r.kind} | ${r.channel} | ${r.medianRatio.toFixed(3)} | ${r.worstRatio.toFixed(3)} | ${r.kChannels} | ${r.persistWindows ?? '-'} | ${r.hfRatio != null ? r.hfRatio.toFixed(3) : '-'} | ${r.maxExcursion != null ? r.maxExcursion.toFixed(3) : '-'} | ${r.confidence} | ${r.effectiveWear.toFixed(1)} | ${r.vbPostHoc != null ? r.vbPostHoc.toFixed(2) : 'n/a'} |`
  );
}
lines.push('');

// Summary stats by role group: FP tools 4,7 vs TP tools 8,13,14
function stats(subset: Row[], label: string) {
  if (!subset.length) return `${label}: no events`;
  const med = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  const mrs = subset.map((r) => r.medianRatio);
  const wrs = subset.map((r) => r.worstRatio);
  const ks = subset.map((r) => r.kChannels);
  const kinds = new Map<string, number>();
  for (const r of subset) kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + 1);
  return (
    `${label} (n=${subset.length}): ` +
    `medianRatio med=${med(mrs).toFixed(3)} min=${Math.min(...mrs).toFixed(3)} max=${Math.max(...mrs).toFixed(3)}; ` +
    `worstRatio med=${med(wrs).toFixed(3)} min=${Math.min(...wrs).toFixed(3)} max=${Math.max(...wrs).toFixed(3)}; ` +
    `kChannels med=${med(ks)} min=${Math.min(...ks)} max=${Math.max(...ks)}; ` +
    `kinds={${[...kinds.entries()].map(([k, n]) => k + ':' + n).join(', ')}}`
  );
}

const fpRows = rows.filter((r) => r.tool === 4 || r.tool === 7);
const tpRows = rows.filter((r) => r.tool === 8 || r.tool === 13 || r.tool === 14);
// First two wear emissions per tool (what drives K=2 release / first adverse)
function firstN(tool: number, n: number): Row[] {
  return rows.filter((r) => r.tool === tool).slice(0, n);
}

lines.push('## Aggregate (all wear emissions)');
lines.push('');
lines.push(stats(fpRows, 'FP tools 4+7'));
lines.push(stats(tpRows, 'TP tools 8+13+14'));
lines.push('');
lines.push('## First two wear emissions per tool (K=2 release drivers)');
lines.push('');
for (const t of TOOLS) {
  const first = firstN(t, 2);
  lines.push(`### Tool ${t} (maxVB=${maxVB(t).toFixed(2)})`);
  if (!first.length) { lines.push('- no wear emissions'); lines.push(''); continue; }
  for (const r of first) {
    lines.push(
      `- run ${r.run} ${r.kind} ch=${r.channel} medR=${r.medianRatio.toFixed(3)} worstR=${r.worstRatio.toFixed(3)} k=${r.kChannels} ` +
      `persist=${r.persistWindows ?? '-'} hf=${r.hfRatio != null ? r.hfRatio.toFixed(3) : '-'} exc=${r.maxExcursion != null ? r.maxExcursion.toFixed(3) : '-'} ` +
      `conf=${r.confidence} eff=${r.effectiveWear.toFixed(1)}`
    );
  }
  lines.push('');
}

// Separation analysis on FIRST emission only (drives early adverse under dep; second under K2)
lines.push('## Separation analysis â€” FIRST wear emission per tool (VB-blind)');
lines.push('');
lines.push('| tool | role | kind | medianRatio | worstRatio | kChannels |');
lines.push('|---|---|---|---|---|---|');
const firsts: Row[] = [];
for (const t of TOOLS) {
  const f = firstN(t, 1)[0];
  if (!f) continue;
  firsts.push(f);
  lines.push(`| ${f.tool} | ${f.role} | ${f.kind} | ${f.medianRatio.toFixed(3)} | ${f.worstRatio.toFixed(3)} | ${f.kChannels} |`);
}
lines.push('');

const fpFirst = firsts.filter((r) => r.tool === 4 || r.tool === 7);
const tpFirst = firsts.filter((r) => r.tool === 8 || r.tool === 13 || r.tool === 14);

// Check candidate separators among pre-existing features
function checkSeparator(
  name: string,
  getter: (r: Row) => number,
  higherIsStronger: boolean
): string[] {
  const out: string[] = [];
  const fpV = fpFirst.map(getter);
  const tpV = tpFirst.map(getter);
  if (!fpV.length || !tpV.length) return [`${name}: insufficient data`];
  const fpMax = Math.max(...fpV);
  const fpMin = Math.min(...fpV);
  const tpMax = Math.max(...tpV);
  const tpMin = Math.min(...tpV);
  out.push(`${name}: FP range [${fpMin.toFixed(3)}, ${fpMax.toFixed(3)}]  TP range [${tpMin.toFixed(3)}, ${tpMax.toFixed(3)}]`);
  // Clean separation: all FP on weak side of all TP
  let clean = false;
  let gapLow = NaN;
  let gapHigh = NaN;
  if (higherIsStronger) {
    // FP should be lower; clean if fpMax < tpMin
    clean = fpMax < tpMin;
    gapLow = fpMax;
    gapHigh = tpMin;
  } else {
    clean = fpMin > tpMax;
    gapLow = tpMax;
    gapHigh = fpMin;
  }
  if (clean) {
    out.push(`  CLEAN SEPARATION: gap (${gapLow.toFixed(3)}, ${gapHigh.toFixed(3)}) â€” any threshold in between separates FP first-events from TP first-events.`);
  } else {
    out.push(`  NO clean separation â€” ranges overlap.`);
  }
  // Also check if ALL wear events (not just first) separate
  const fpAll = fpRows.map(getter);
  const tpAll = tpRows.map(getter);
  const fpAllMax = Math.max(...fpAll);
  const tpAllMin = Math.min(...tpAll);
  const fpAllMin = Math.min(...fpAll);
  const tpAllMax = Math.max(...tpAll);
  if (higherIsStronger) {
    out.push(`  all-events: FP [${fpAllMin.toFixed(3)}, ${fpAllMax.toFixed(3)}] TP [${tpAllMin.toFixed(3)}, ${tpAllMax.toFixed(3)}] ` +
      (fpAllMax < tpAllMin ? `CLEAN gap (${fpAllMax.toFixed(3)}, ${tpAllMin.toFixed(3)})` : 'OVERLAP'));
  } else {
    out.push(`  all-events: FP [${fpAllMin.toFixed(3)}, ${fpAllMax.toFixed(3)}] TP [${tpAllMin.toFixed(3)}, ${tpAllMax.toFixed(3)}] ` +
      (fpAllMin > tpAllMax ? `CLEAN gap (${tpAllMax.toFixed(3)}, ${fpAllMin.toFixed(3)})` : 'OVERLAP'));
  }
  return out;
}

lines.push('### Candidate separators (pre-existing features only)');
lines.push('');
for (const line of checkSeparator('medianRatio', (r) => r.medianRatio, true)) lines.push('- ' + line);
for (const line of checkSeparator('worstRatio', (r) => r.worstRatio, true)) lines.push('- ' + line);
for (const line of checkSeparator('kChannels', (r) => r.kChannels, true)) lines.push('- ' + line);
for (const line of checkSeparator('effectiveWear', (r) => r.effectiveWear, true)) lines.push('- ' + line);

// Kind-based: do FPs only emit certain kinds?
const fpKinds = new Set(fpRows.map((r) => r.kind));
const tpKinds = new Set(tpRows.map((r) => r.kind));
lines.push('');
lines.push(`FP kinds only: ${[...fpKinds].join(', ')}`);
lines.push(`TP kinds: ${[...tpKinds].join(', ')}`);
lines.push(`Kinds exclusive to FP: ${[...fpKinds].filter((k) => !tpKinds.has(k)).join(', ') || 'none'}`);
lines.push(`Kinds exclusive to TP: ${[...tpKinds].filter((k) => !fpKinds.has(k)).join(', ') || 'none'}`);

// Coherent-only first events: compare medianRatio for coherent kind specifically
const fpCoh = fpFirst.filter((r) => r.kind === 'wear_coherent_drift' || r.kind === 'wear_acceleration');
const tpCoh = tpFirst.filter((r) => r.kind === 'wear_coherent_drift' || r.kind === 'wear_acceleration');
const tpAllCoh = tpRows.filter((r) => r.kind === 'wear_coherent_drift' || r.kind === 'wear_acceleration');
const fpAllCoh = fpRows.filter((r) => r.kind === 'wear_coherent_drift' || r.kind === 'wear_acceleration');
lines.push('');
lines.push('### Coherent-family only');
lines.push(`FP coherent firsts: ${fpCoh.map((r) => `t${r.tool}@r${r.run} medR=${r.medianRatio.toFixed(3)} k=${r.kChannels} worst=${r.worstRatio.toFixed(3)}`).join('; ') || 'none'}`);
lines.push(`TP coherent firsts: ${tpCoh.map((r) => `t${r.tool}@r${r.run} medR=${r.medianRatio.toFixed(3)} k=${r.kChannels} worst=${r.worstRatio.toFixed(3)}`).join('; ') || 'none'}`);
lines.push(`FP all coherent medR: ${fpAllCoh.map((r) => r.medianRatio.toFixed(3)).join(', ') || 'none'}`);
lines.push(`TP all coherent medR: ${tpAllCoh.map((r) => r.medianRatio.toFixed(3)).join(', ') || 'none'}`);

// Decision block for the script consumer
lines.push('');
lines.push('## Separation verdict (computed)');
lines.push('');

// Determine if any clean separator exists on first emissions
type GapInfo = { name: string; lo: number; hi: number; higher: boolean };
let bestGap: GapInfo | undefined = undefined;
function tryGap(name: string, getter: (r: Row) => number, higher: boolean) {
  const fpV = fpFirst.map(getter);
  const tpV = tpFirst.map(getter);
  if (!fpV.length || !tpV.length) return;
  if (higher) {
    const lo = Math.max(...fpV);
    const hi = Math.min(...tpV);
    if (lo < hi) {
      if (!bestGap || (hi - lo) > (bestGap.hi - bestGap.lo)) bestGap = { name, lo, hi, higher };
    }
  } else {
    const lo = Math.max(...tpV);
    const hi = Math.min(...fpV);
    if (lo < hi) {
      if (!bestGap || (hi - lo) > (bestGap.hi - bestGap.lo)) bestGap = { name, lo, hi, higher };
    }
  }
}
tryGap('medianRatio', (r) => r.medianRatio, true);
tryGap('worstRatio', (r) => r.worstRatio, true);
tryGap('kChannels', (r) => r.kChannels, true);
tryGap('effectiveWear', (r) => r.effectiveWear, true);

if (bestGap) {
  const gap: GapInfo = bestGap;
  const mid = (gap.lo + gap.hi) / 2;
  lines.push(`CLEAN VB-blind separator found: **${gap.name}** with gap (${gap.lo.toFixed(4)}, ${gap.hi.toFixed(4)}).`);
  lines.push(`Midpoint threshold (not fitted to VB â€” geometric mid of observed gap): ${mid.toFixed(4)}`);
  lines.push(`Direction: reject wear events with ${gap.name} ${gap.higher ? '<' : '>'} threshold.`);
  lines.push(`RECOMMENDATION: implement quality gate on ${gap.name}.`);
} else {
  lines.push('NO clean VB-blind separator among pre-existing features on first wear emissions.');
  lines.push('FP and TP occupy overlapping feature regions.');
  lines.push('RECOMMENDATION: make no behavioral change.');
}

const dest = join(process.cwd(), 'artifacts', 'milling-wear-quality-study.md');
writeFileSync(dest, lines.join('\n'), 'utf8');
console.log('Wrote', dest);
console.log(stats(fpRows, 'FP'));
console.log(stats(tpRows, 'TP'));
if (bestGap) console.log('SEPARATOR', bestGap);
else console.log('NO_SEPARATOR');
for (const t of TOOLS) {
  const f = firstN(t, 2);
  console.log(`tool ${t}:`, f.map((r) => `${r.kind}@r${r.run} medR=${r.medianRatio.toFixed(2)} k=${r.kChannels} worst=${r.worstRatio.toFixed(2)}`).join(' | ') || 'none');
}
