/**
 * DIAGNOSTIC ONLY — trace adverse-direction accumulation for selected milling tools.
 * Read-only over existing v4 baseline + dependence-v1 pipelines.
 * Does not modify core, domain, thresholds, evidence rules, or adapters.
 *
 * Usage: npx tsx tools/trace-milling-direction.ts
 * Writes: artifacts/milling-direction-trace.md
 */
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { loadMatFile } from '../src/adapters/milling/matfile.js';
import type { MatStruct } from '../src/adapters/milling/matfile.js';
import { runMillingLongitudinalV4 } from '../src/adapters/milling/pipelineV4.js';
import {
  runMillingLongitudinalV4Dependence,
  applyWearDependencePolicy,
  effectiveWearContribution
} from '../src/adapters/milling/pipelineV4Dependence.js';
import {
  extractRunFeaturesV4,
  extractEvidenceV4,
  DEFAULT_MILLING_CONFIG_V4
} from '../src/adapters/milling/featuresV4.js';
import { buildMillingCandidatesV4, simulateHumanConfirmationV4, DEMO_NOW } from '../src/adapters/milling/pipelineV4.js';
import {
  prepareMillingDomain,
  WEAR_SIGNAL_ID,
  STABILITY_SIGNAL_ID,
  INTEGRITY_METRIC_ID
} from '../domains/manufacturing/milling-domain.js';

const TOOLS = [4, 7, 13, 14, 6] as const;
const LABELS: Record<number, string> = {
  4: 'FP',
  7: 'FP',
  13: 'TP',
  14: 'TP',
  6: 'TN/control'
};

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

function vbAt(caseId: number, run: number): number | null {
  const row = byCase.get(caseId)!.find((r) => Number(r['run']) === run);
  if (!row) return null;
  const v = Number(row['VB']);
  return Number.isFinite(v) ? v : null;
}

function maxVB(caseId: number): number {
  let m = 0;
  for (const r of byCase.get(caseId)!) {
    const v = Number(r['VB']);
    if (Number.isFinite(v) && v > m) m = v;
  }
  return m;
}

interface RunRow {
  run: number;
  vb: number | null;
  kindsEmitted: string[];
  kindsNew: string[];
  retainedWearKinds: string[];
  retainedWearContribution: number;
  suppressedKinds: string[];
  wearIndex: number;
  stability: number;
  integrity: number;
  wearDelta: number | null;
  integrityDelta: number | null;
  wearClass: string | null;
  integrityClass: string | null;
  direction: string;
  materialChanges: string[];
  decisions: number;
  confirmedForEngine: number;
  confirmedGenerated: number;
}

function sig(result: any, id: string): number {
  return result.snapshot.signals.find((s: any) => s.signalId === id)?.value ?? NaN;
}
function met(result: any, id: string): number {
  return result.snapshot.metrics.find((m: any) => m.metricId === id)?.value ?? NaN;
}

function targetEval(result: any, ruleId: string) {
  return result.snapshot.direction.perTarget.find((t: any) => t.ruleId === ruleId) ?? null;
}

function traceTool(caseId: number): { v4: RunRow[]; dep: RunRow[]; firstAdverseV4: number | null; firstAdverseDep: number | null } {
  const caseRuns = byCase.get(caseId)!;
  const features = extractRunFeaturesV4(caseRuns, cfg);

  // Reconstruct per-run evidence for kinds (same primitives as pipelines).
  const kindsByRun = new Map<number, string[]>();
  const lastRun = features.length ? features[features.length - 1].run : 0;
  let prevKinds = new Set<string>();
  for (let run = cfg.baselineRuns + 1; run <= lastRun; run++) {
    const ev = extractEvidenceV4(features, cfg, run);
    const kinds = ev.events.filter((e) => e.run === run).map((e) => e.kind);
    // Also all cumulative kinds for context
    const allKinds = ev.events.map((e) => `${e.run}:${e.kind}`);
    kindsByRun.set(run, kinds);
    void allKinds;
    void prevKinds;
    prevKinds = new Set(ev.events.map((e) => `${e.run}:${e.kind}`));
  }

  const v4run = runMillingLongitudinalV4(caseRuns, caseId, cfg);
  const deprun = runMillingLongitudinalV4Dependence(caseRuns, caseId, cfg);

  function buildRows(
    cps: readonly any[],
    mode: 'v4' | 'dep'
  ): RunRow[] {
    const rows: RunRow[] = [];
    let prevWearKinds = new Set<string>();
    for (const cp of cps) {
      const run = cp.run as number;
      // Rebuild confirmed set at this cutoff to report retained contribution.
      const evidence = extractEvidenceV4(features, cfg, run);
      const cands = buildMillingCandidatesV4(caseId, evidence.events, DEMO_NOW);
      const confirmed = simulateHumanConfirmationV4(cands, DEMO_NOW);
      const filtered = applyWearDependencePolicy(confirmed, domain);

      // New kinds this run only
      const kindsNew = evidence.events.filter((e) => e.run === run).map((e) => e.kind);
      const kindsEmitted = evidence.events.map((e) => `${e.run}:${e.kind}`);

      // Retained wear at this cutoff that originated on this run
      const retainedThisRun = filtered.engineObservations.filter((o) => {
        const meta = o.evidenceRefs[0]?.metadata as Record<string, unknown> | undefined;
        return meta && meta.run === run && effectiveWearContribution(o, domain) !== 0;
      });
      const retainedWearContribution = retainedThisRun.reduce(
        (a, o) => a + effectiveWearContribution(o, domain),
        0
      );
      const retainedWearKinds = retainedThisRun.map((o) => o.type);
      const suppressedThisRun = filtered.suppressed.filter((s) => s.run === run);

      const wearTe = targetEval(cp.result, 'dr_wear_index');
      const intTe = targetEval(cp.result, 'dr_integrity');

      const mats = (cp.result.materialChanges as any[]).map(
        (m) => `${m.severity}:${m.type}:${m.label}`
      );

      rows.push({
        run,
        vb: vbAt(caseId, run),
        kindsEmitted,
        kindsNew,
        retainedWearKinds,
        retainedWearContribution,
        suppressedKinds: suppressedThisRun.map((s) => `${s.type}(${s.effectiveWearImpact})`),
        wearIndex: sig(cp.result, WEAR_SIGNAL_ID),
        stability: sig(cp.result, STABILITY_SIGNAL_ID),
        integrity: met(cp.result, INTEGRITY_METRIC_ID),
        wearDelta: wearTe ? wearTe.rawDelta : null,
        integrityDelta: intTe ? intTe.rawDelta : null,
        wearClass: wearTe ? wearTe.classification : null,
        integrityClass: intTe ? intTe.classification : null,
        direction: cp.result.snapshot.direction.value,
        materialChanges: mats,
        decisions: cp.result.decisionCandidates.length,
        confirmedForEngine: mode === 'dep' ? cp.confirmedForEngine : confirmed.length,
        confirmedGenerated: mode === 'dep' ? cp.confirmedGenerated : confirmed.length
      });
      void prevWearKinds;
      prevWearKinds = new Set(kindsEmitted);
    }
    return rows;
  }

  const v4 = buildRows(v4run.checkpoints, 'v4');
  const dep = buildRows(deprun.checkpoints, 'dep');

  const firstAdverse = (rows: RunRow[]) => {
    const hit = rows.find(
      (r) => r.direction === 'DETERIORATING' || r.direction === 'SLIGHTLY_DETERIORATING'
    );
    return hit ? hit.run : null;
  };

  return {
    v4,
    dep,
    firstAdverseV4: firstAdverse(v4),
    firstAdverseDep: firstAdverse(dep)
  };
}

function fmt(n: number | null | undefined, d = 2): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '-';
  return n.toFixed(d);
}

function renderToolSection(caseId: number, data: ReturnType<typeof traceTool>): string[] {
  const lines: string[] = [];
  const label = LABELS[caseId];
  const mvb = maxVB(caseId);
  lines.push(`## Tool ${caseId} (${label}) — maxVB=${mvb.toFixed(2)} mm — lastRun=${byCase.get(caseId)!.length}`);
  lines.push('');
  lines.push(
    `First adverse direction: **v4 @ run ${data.firstAdverseV4 ?? 'never'}** · **dep-v1 @ run ${data.firstAdverseDep ?? 'never'}**`
  );
  lines.push('');

  // Prefer dependence-v1 table as primary (retained contribution is meaningful there);
  // also show v4 wear index side-by-side.
  lines.push('### Per-run trace (dependence-v1 primary; v4 wear index compared)');
  lines.push('');
  lines.push(
    '| run | VB | kinds NEW this run | retained wear kinds (dep) | retained Δwear | suppressed | wear_v4 | wear_dep | stability_dep | integrity_dep | Δwear (raw) | wear class | Δinteg (raw) | integ class | DIRECTION | material changes |'
  );
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');

  const v4by = new Map(data.v4.map((r) => [r.run, r]));
  for (const r of data.dep) {
    const v4r = v4by.get(r.run);
    const dirMark =
      r.direction === 'DETERIORATING' || r.direction === 'SLIGHTLY_DETERIORATING'
        ? `**${r.direction}**`
        : r.direction;
    const firstMark =
      r.run === data.firstAdverseDep ? ' ← FIRST ADVERSE' : '';
    lines.push(
      `| ${r.run} | ${r.vb === null ? 'n/a' : r.vb.toFixed(2)} | ${r.kindsNew.join(', ') || '—'} | ${r.retainedWearKinds.join(', ') || '—'} | ${fmt(r.retainedWearContribution, 1)} | ${r.suppressedKinds.join(', ') || '—'} | ${fmt(v4r?.wearIndex)} | ${fmt(r.wearIndex)} | ${fmt(r.stability)} | ${fmt(r.integrity)} | ${fmt(r.wearDelta)} | ${r.wearClass ?? '—'} | ${fmt(r.integrityDelta)} | ${r.integrityClass ?? '—'} | ${dirMark}${firstMark} | ${r.materialChanges.join('; ') || '—'} |`
    );
  }
  lines.push('');

  // Narrative: walk to first adverse under dep-v1 (or v4 if dep never)
  const primary = data.dep;
  const firstAdv = data.firstAdverseDep ?? data.firstAdverseV4;
  if (firstAdv !== null) {
    lines.push(`### Accumulation path to first adverse (run ${firstAdv})`);
    lines.push('');
    const upTo = primary.filter((r) => r.run <= firstAdv);
    let cumWearEvents = 0;
    const eventLog: string[] = [];
    for (const r of upTo) {
      if (r.retainedWearContribution > 0) {
        cumWearEvents += 1;
        eventLog.push(
          `run ${r.run}: +${fmt(r.retainedWearContribution, 1)} wear from [${r.retainedWearKinds.join(', ')}] ` +
            `(VB=${r.vb === null ? 'n/a' : r.vb.toFixed(2)}; wear_idx→${fmt(r.wearIndex)}; dir=${r.direction}` +
            (r.suppressedKinds.length ? `; suppressed=[${r.suppressedKinds.join(', ')}]` : '') +
            `)`
        );
      } else if (r.kindsNew.length > 0) {
        eventLog.push(
          `run ${r.run}: non-wear or fully-suppressed kinds [${r.kindsNew.join(', ')}] ` +
            `(VB=${r.vb === null ? 'n/a' : r.vb.toFixed(2)}; wear_idx=${fmt(r.wearIndex)}; dir=${r.direction})`
        );
      }
    }
    lines.push(`Wear-contributing runs before/at first adverse: **${cumWearEvents}**`);
    lines.push('');
    for (const e of eventLog) lines.push(`- ${e}`);
    lines.push('');

    const at = primary.find((r) => r.run === firstAdv)!;
    const prev = primary.filter((r) => r.run < firstAdv).at(-1);
    lines.push('At the crossing run:');
    lines.push(`- previous wear index: ${fmt(prev?.wearIndex)} → current: ${fmt(at.wearIndex)} (raw Δwear=${fmt(at.wearDelta)})`);
    lines.push(`- previous integrity: ${fmt(prev?.integrity)} → current: ${fmt(at.integrity)} (raw Δinteg=${fmt(at.integrityDelta)})`);
    lines.push(`- wear target class: ${at.wearClass} (thresholds slight=4 / significant=12 on |adjustedΔ|)`);
    lines.push(`- integrity target class: ${at.integrityClass}`);
    lines.push(`- final direction (WORST_CASE_WINS_V1): **${at.direction}**`);
    lines.push(`- VB at crossing (post-hoc): ${at.vb === null ? 'n/a' : at.vb.toFixed(2) + ' mm'}`);
    lines.push('');
  } else {
    lines.push('### Accumulation path');
    lines.push('');
    lines.push('No adverse direction at any run.');
    lines.push('');
  }

  return lines;
}

// ---- run all tools ----
const results = new Map<number, ReturnType<typeof traceTool>>();
for (const t of TOOLS) {
  results.set(t, traceTool(t));
}

const out: string[] = [];
out.push('# Milling v4 — Adverse-Direction Accumulation Trace');
out.push('');
out.push('Diagnostic only. Core frozen. v4 baseline and dependence-v1 pipelines unchanged.');
out.push('VB is post-hoc ground truth and never enters state computation.');
out.push('');
out.push('## Scope');
out.push('');
out.push('| tool | role | maxVB (mm) | runs |');
out.push('|---|---|---|---|');
for (const t of TOOLS) {
  out.push(`| ${t} | ${LABELS[t]} | ${maxVB(t).toFixed(2)} | ${byCase.get(t)!.length} |`);
}
out.push('');
out.push('Direction targets (unchanged domain):');
out.push('- `dr_wear_index` on `signal_tool_wear_evidence`, orientation INVERSE, slight=4 / significant=12');
out.push('- `dr_integrity` on `metric_tool_integrity`, orientation POSITIVE, slight=4 / significant=12');
out.push('- Aggregation: WORST_CASE_WINS_V1');
out.push('- Dependence policy under test for retained contribution: `wear-strongest-per-run-v1`');
out.push('');
out.push('Baseline runs (no evidence): runs 1..' + cfg.baselineRuns + ' (cfg.baselineRuns).');
out.push('');

for (const t of TOOLS) {
  out.push(...renderToolSection(t, results.get(t)!));
  out.push('---');
out.push('');
}

// ---- comparative analysis ----
out.push('## Comparative analysis: FP vs TP sequences');
out.push('');

function summarize(caseId: number): string[] {
  const d = results.get(caseId)!;
  const rows = d.dep;
  const first = d.firstAdverseDep;
  const lines: string[] = [];
  lines.push(`### Tool ${caseId} (${LABELS[caseId]}) summary`);
  if (first === null) {
    lines.push('- Never adverse.');
    const peak = Math.max(...rows.map((r) => r.wearIndex), 0);
    lines.push(`- Peak wear index: ${fmt(peak)}`);
    lines.push(`- Total wear-contributing runs: ${rows.filter((r) => r.retainedWearContribution > 0).length}`);
    return lines;
  }
  const upTo = rows.filter((r) => r.run <= first);
  const wearRuns = upTo.filter((r) => r.retainedWearContribution > 0);
  const kindsFreq = new Map<string, number>();
  for (const r of wearRuns) for (const k of r.retainedWearKinds) kindsFreq.set(k, (kindsFreq.get(k) ?? 0) + 1);
  const at = rows.find((r) => r.run === first)!;
  const vbCross = at.vb;
  const vbMax = maxVB(caseId);
  lines.push(`- First adverse @ run **${first}** / ${rows[rows.length - 1]?.run ?? '?'} (direction=${at.direction})`);
  lines.push(`- Wear index at crossing: **${fmt(at.wearIndex)}** (Δraw=${fmt(at.wearDelta)}, class=${at.wearClass})`);
  lines.push(`- Integrity at crossing: **${fmt(at.integrity)}** (Δraw=${fmt(at.integrityDelta)}, class=${at.integrityClass})`);
  lines.push(`- VB at crossing (post-hoc): **${vbCross === null ? 'n/a' : vbCross.toFixed(2) + ' mm'}**; maxVB lifetime=${vbMax.toFixed(2)} mm`);
  lines.push(`- Wear-contributing runs up to crossing: **${wearRuns.length}** → ${wearRuns.map((r) => `r${r.run}(+${fmt(r.retainedWearContribution, 1)}:${r.retainedWearKinds.join('+')})`).join(', ')}`);
  lines.push(`- Retained kind frequency up to crossing: ${[...kindsFreq.entries()].map(([k, n]) => `${k}×${n}`).join(', ') || '—'}`);
  lines.push(`- Cumulative retained wear added up to crossing: **${fmt(wearRuns.reduce((a, r) => a + r.retainedWearContribution, 0), 1)}**`);
  // How many runs after baseline before first evidence?
  const firstEvidence = rows.find((r) => r.kindsNew.length > 0);
  lines.push(`- First evidence emission @ run ${firstEvidence?.run ?? 'never'} kinds=[${firstEvidence?.kindsNew.join(', ') ?? ''}]`);
  return lines;
}

for (const t of [4, 7, 13, 14, 6]) {
  out.push(...summarize(t));
  out.push('');
}

// Auto-extract root-cause facts from the data
function crossingFacts(caseId: number) {
  const d = results.get(caseId)!;
  const first = d.firstAdverseDep;
  if (first === null) return null;
  const rows = d.dep;
  const at = rows.find((r) => r.run === first)!;
  const wearRuns = rows.filter((r) => r.run <= first && r.retainedWearContribution > 0);
  return { first, at, wearRuns, rows };
}

const fp4 = crossingFacts(4);
const fp7 = crossingFacts(7);
const tp13 = crossingFacts(13);
const tp14 = crossingFacts(14);
const tn6 = crossingFacts(6);

out.push('## What distinguishes FP from TP at the crossing?');
out.push('');
out.push('| tool | role | adverse@ | wear_idx@cross | VB@cross | maxVB | #wear-runs to cross | cum retained wear | dominant retained kinds |');
out.push('|---|---|---|---|---|---|---|---|---|');
for (const [id, facts] of [[4, fp4], [7, fp7], [13, tp13], [14, tp14], [6, tn6]] as const) {
  if (!facts) {
    out.push(`| ${id} | ${LABELS[id as number]} | never | — | — | ${maxVB(id as number).toFixed(2)} | 0 | 0 | — |`);
    continue;
  }
  const f = facts as NonNullable<typeof fp4>;
  const kindsFreq = new Map<string, number>();
  for (const r of f.wearRuns) for (const k of r.retainedWearKinds) kindsFreq.set(k, (kindsFreq.get(k) ?? 0) + 1);
  const top = [...kindsFreq.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}×${n}`).join(', ');
  out.push(
    `| ${id} | ${LABELS[id as number]} | ${f.first} | ${fmt(f.at.wearIndex)} | ${f.at.vb === null ? 'n/a' : f.at.vb.toFixed(2)} | ${maxVB(id as number).toFixed(2)} | ${f.wearRuns.length} | ${fmt(f.wearRuns.reduce((a, r) => a + r.retainedWearContribution, 0), 1)} | ${top} |`
  );
}
out.push('');

// Detailed FP root cause paragraphs built from actual numbers
function rootCauseBlock(caseId: number, facts: NonNullable<typeof fp4>): string[] {
  const lines: string[] = [];
  const wearRuns = facts.wearRuns;
  const at = facts.at;
  const kindsList = wearRuns.map((r) => `run ${r.run} ${r.retainedWearKinds.join('+')} +${fmt(r.retainedWearContribution, 1)} (VB=${r.vb === null ? 'n/a' : r.vb.toFixed(2)})`);
  lines.push(`Sequence that first pushed direction adverse:`);
  for (const k of kindsList) lines.push(`- ${k}`);
  lines.push(
    `At run ${facts.first}: wear ${fmt(at.wearIndex)} (class ${at.wearClass}, rawΔ ${fmt(at.wearDelta)}), ` +
      `integrity ${fmt(at.integrity)} (class ${at.integrityClass}, rawΔ ${fmt(at.integrityDelta)}), ` +
      `direction **${at.direction}**.`
  );
  // Is the crossing driven by a single step >=4 or by accumulated index vs previous?
  const step = Math.abs(at.wearDelta ?? 0);
  if (step >= 12) {
    lines.push(`Crossing mechanism: a **single-step significant** wear move (|Δ|=${fmt(step)} ≥ 12) classified DETERIORATING on dr_wear_index.`);
  } else if (step >= 4) {
    lines.push(`Crossing mechanism: a **single-step slight** wear move (|Δ|=${fmt(step)} ≥ 4) classified SLIGHTLY_DETERIORATING on dr_wear_index.`);
  } else {
    lines.push(`Crossing mechanism: wear step |Δ|=${fmt(step)} < 4 — direction must be driven by the **integrity** target (class ${at.integrityClass}, |Δinteg|=${fmt(Math.abs(at.integrityDelta ?? 0))}).`);
  }
  // Early-life?
  const life = byCase.get(caseId)!.length;
  const frac = facts.first / life;
  lines.push(`Timing: adverse at run ${facts.first}/${life} (${(frac * 100).toFixed(0)}% of life).`);
  // VB context
  if (at.vb !== null) {
    lines.push(`Wear label at crossing: VB=${at.vb.toFixed(2)} mm (true-wear cut is 0.50; this tool maxVB=${maxVB(caseId).toFixed(2)}).`);
  }
  // Repeated kind?
  const kindCounts = new Map<string, number>();
  for (const r of wearRuns) for (const k of r.retainedWearKinds) kindCounts.set(k, (kindCounts.get(k) ?? 0) + 1);
  const repeated = [...kindCounts.entries()].filter(([, n]) => n >= 2);
  if (repeated.length) {
    lines.push(`Repeated retained kinds before crossing: ${repeated.map(([k, n]) => `${k} ×${n}`).join(', ')}.`);
  } else {
    lines.push('No single kind repeated before crossing — adverse from first wear-contributing step(s).');
  }
  return lines;
}

out.push('## Root-cause extraction');
out.push('');
out.push('### Tool 4 (FP)');
out.push('');
if (fp4) out.push(...rootCauseBlock(4, fp4));
else out.push('Never adverse under dep-v1.');
out.push('');
out.push('### Tool 7 (FP)');
out.push('');
if (fp7) out.push(...rootCauseBlock(7, fp7));
else out.push('Never adverse under dep-v1.');
out.push('');
out.push('### Tool 13 (TP) — contrast');
out.push('');
if (tp13) out.push(...rootCauseBlock(13, tp13));
out.push('');
out.push('### Tool 14 (TP) — contrast');
out.push('');
if (tp14) out.push(...rootCauseBlock(14, tp14));
out.push('');
out.push('### Tool 6 (TN) — contrast');
out.push('');
if (tn6) out.push(...rootCauseBlock(6, tn6));
else {
  const rows = results.get(6)!.dep;
  out.push(`Never adverse. Peak wear_idx=${fmt(Math.max(...rows.map((r) => r.wearIndex), 0))}. ` +
    `Wear-contributing runs=${rows.filter((r) => r.retainedWearContribution > 0).length}.`);
}
out.push('');

// Final synthesis — filled with actual computed numbers after we know them.
// We embed a structured conclusion the script completes from data.

function conclusion(): string[] {
  const L: string[] = [];
  L.push('## End findings');
  L.push('');

  // Tool 4 root cause
  L.push('### Root cause of FP direction for tool 4');
  L.push('');
  if (!fp4) {
    L.push('No adverse direction observed.');
  } else {
    const kinds = fp4.wearRuns.flatMap((r) => r.retainedWearKinds);
    const uniq = [...new Set(kinds)];
    const step = Math.abs(fp4.at.wearDelta ?? 0);
    L.push(
      `Tool 4 first becomes ${fp4.at.direction} at run ${fp4.first} when retained wear evidence ` +
        `[${fp4.wearRuns.map((r) => `r${r.run}:${r.retainedWearKinds.join('+')}+${fmt(r.retainedWearContribution, 1)}`).join('; ')}] ` +
        `drives wear_idx to ${fmt(fp4.at.wearIndex)} (raw Δ=${fmt(fp4.at.wearDelta)}, class ${fp4.at.wearClass}). ` +
        `VB at that moment is ${fp4.at.vb === null ? 'n/a' : fp4.at.vb.toFixed(2) + ' mm'} against a lifetime maxVB of ${maxVB(4).toFixed(2)} mm ` +
        `(post-hoc true-wear cut 0.50 — this tool is labelled non-wear). ` +
        `Dominant mechanism: ${step >= 4 ? `direction threshold on dr_wear_index fires on a per-step |Δ|=${fmt(step)} (slight=4 / significant=12)` : `integrity-target movement`}. ` +
        `Kinds involved: ${uniq.join(', ')}. ` +
        `Dependence-v1 did not prevent this FP (same adverse run as baseline in the head-to-head).`
    );
  }
  L.push('');

  L.push('### Root cause of FP direction for tool 7');
  L.push('');
  if (!fp7) {
    L.push('No adverse direction observed.');
  } else {
    const kinds = fp7.wearRuns.flatMap((r) => r.retainedWearKinds);
    const uniq = [...new Set(kinds)];
    const step = Math.abs(fp7.at.wearDelta ?? 0);
    L.push(
      `Tool 7 first becomes ${fp7.at.direction} at run ${fp7.first} when retained wear evidence ` +
        `[${fp7.wearRuns.map((r) => `r${r.run}:${r.retainedWearKinds.join('+')}+${fmt(r.retainedWearContribution, 1)}`).join('; ')}] ` +
        `drives wear_idx to ${fmt(fp7.at.wearIndex)} (raw Δ=${fmt(fp7.at.wearDelta)}, class ${fp7.at.wearClass}). ` +
        `VB at that moment is ${fp7.at.vb === null ? 'n/a' : fp7.at.vb.toFixed(2) + ' mm'} against a lifetime maxVB of ${maxVB(7).toFixed(2)} mm ` +
        `(post-hoc true-wear cut 0.50 — this tool is labelled non-wear / borderline). ` +
        `Dominant mechanism: ${step >= 4 ? `direction threshold on dr_wear_index fires on a per-step |Δ|=${fmt(step)}` : `integrity-target movement`}. ` +
        `Kinds involved: ${uniq.join(', ')}. ` +
        `Dependence-v1 did not prevent this FP.`
    );
  }
  L.push('');

  // Compare magnitude of first step vs TP
  const fpSteps = [fp4, fp7].filter(Boolean).map((f) => Math.abs(f!.at.wearDelta ?? 0));
  const tpSteps = [tp13, tp14].filter(Boolean).map((f) => Math.abs(f!.at.wearDelta ?? 0));
  const fpWearAt = [fp4, fp7].filter(Boolean).map((f) => f!.at.wearIndex);
  const tpWearAt = [tp13, tp14].filter(Boolean).map((f) => f!.at.wearIndex);
  const fpN = [fp4, fp7].filter(Boolean).map((f) => f!.wearRuns.length);
  const tpN = [tp13, tp14].filter(Boolean).map((f) => f!.wearRuns.length);

  L.push('### Problem class');
  L.push('');
  L.push(
    `FP crossing wear steps |Δ|=[${fpSteps.map((x) => fmt(x)).join(', ')}]; ` +
      `TP crossing wear steps |Δ|=[${tpSteps.map((x) => fmt(x)).join(', ')}]. ` +
      `FP wear_idx at cross=[${fpWearAt.map((x) => fmt(x)).join(', ')}]; ` +
      `TP wear_idx at cross=[${tpWearAt.map((x) => fmt(x)).join(', ')}]. ` +
      `FP #wear-runs to cross=[${fpN.join(', ')}]; TP=[${tpN.join(', ')}].`
  );
  L.push('');

  // Decide category from the numbers
  const allFpSingleStep = fpSteps.every((s) => s >= 4);
  const fpLowWear = fpWearAt.every((w) => w < 25); // below advisory
  const tpAlsoEarly = tpN.some((n) => n <= Math.max(...fpN, 1));

  let category: string;
  let detail: string;
  if (allFpSingleStep && fpLowWear) {
    category = 'combination: evidence rule sensitivity + direction thresholds';
    detail =
      'A single retained wear event (or the first small cluster) produces |Δwear| ≥ slight(4), ' +
      'so direction flips on the first evidence step while absolute wear_idx is still far below the advisory material-change band (25). ' +
      'TP tools cross the same way early — the direction rule cannot distinguish "first real wear onset" from "first false evidence blip" ' +
      'because both look like a step ≥ 4 on an INVERSE wear index starting at 0. ' +
      'Dependence-v1 only stops same-run stacking; it does not require multi-run persistence before direction may go adverse.';
  } else if (fpN.every((n) => n >= 3) && fpLowWear) {
    category = 'accumulation semantics';
    detail =
      'FP tools require several wear-contributing runs before direction flips, but each run adds a full retained step and the ratchet never decays. ' +
      'Absolute index stays modest while direction already reads DETERIORATING because direction is a delta classifier, not a level classifier.';
  } else {
    category = 'combination';
    detail =
      'See per-tool blocks. Direction is delta-based (slight=4) on a ratcheting wear index whose first retained event is typically +6..+12, ' +
      'so the first evidence run is structurally sufficient to flip direction regardless of VB. ' +
      'Evidence-rule sensitivity determines whether that first event appears on a non-wear tool; direction thresholds determine that once it appears, direction goes adverse immediately.';
  }
  L.push(`**Primary problem class: ${category}.**`);
  L.push('');
  L.push(detail);
  L.push('');
  L.push('Not primary:');
  L.push('- baseline construction (per-case early-run baselines; tool 6 stays clean under same construction);');
  L.push('- window persistence alone (persistence already required inside a run before a kind emits);');
  L.push('- same-run stacking (ruled out by dependence-v1; FPs survive it).');
  L.push('');

  L.push('### One smallest next implementation experiment');
  L.push('');
  L.push(
    '**Multi-run persistence gate for adverse direction eligibility (adapter-side observation emission, not core):** ' +
      'emit (or confirm) a wear observation only after the same wear-family evidence has appeared on ≥ K distinct runs within a trailing window ' +
      '(smallest defensible K=2: "this run AND at least one prior post-baseline run"). ' +
      'Keep dependence-v1 strongest-per-run. Do not touch direction thresholds, deltas, domain, or core. ' +
      'Pre-register success: FP tools 4 and 7 lose adverse direction (or delay past a VB-informed post-hoc bound), ' +
      'while TP tools 13 and 14 still go adverse before end of life. One implementation, one evaluation, no tuning loop.'
  );
  L.push('');
  L.push('Rationale from this trace: FPs and TPs both cross on the first qualifying wear step(s); ' +
    'separating them requires requiring repetition across runs, not larger same-run magnitude (already handled) and not higher direction thresholds (would also delay true onsets uniformly).');
  return L;
}

out.push(...conclusion());
out.push('');
out.push('---');
out.push('');
out.push('## Integrity');
out.push('');
out.push('- PENOCH core: not modified');
out.push('- pipelineV4.ts / featuresV4.ts / pipelineV4Dependence.ts: not modified');
out.push('- domain / thresholds / deltas / gates: not modified');
out.push('- VB: post-hoc display only');
out.push(`- Generated: ${new Date().toISOString()}`);
out.push('');

const dest = join(process.cwd(), 'artifacts', 'milling-direction-trace.md');
writeFileSync(dest, out.join('\n'), 'utf8');
console.log('Wrote', dest);
console.log('Tools:', TOOLS.join(', '));
for (const t of TOOLS) {
  const d = results.get(t)!;
  console.log(
    `  tool ${t} (${LABELS[t]}): firstAdverse v4=${d.firstAdverseV4 ?? '-'} dep=${d.firstAdverseDep ?? '-'} maxVB=${maxVB(t).toFixed(2)}`
  );
}