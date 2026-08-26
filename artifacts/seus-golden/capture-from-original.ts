/**
 * MILESTONE 5 / PASS 1 — ORIGINAL-SEUS GOLDEN BASELINE CAPTURE (audit artifact).
 *
 * Reads the ORIGINAL production SEUS implementation at D:\ORSYN (READ-ONLY,
 * never modified, never copied into this repo) and records its deterministic
 * outputs as JSON fixtures under artifacts/seus-golden/.
 *
 * Purpose: establish parity expectations BEFORE any adaptation exists, so a
 * future POC copy of SEUS can be proven behaviourally identical to the
 * original. Expected values therefore come from ORIGINAL ORSYN only — no
 * POC re-implementation is consulted, and none exists.
 *
 * Determinism notes (verified during the audit):
 *   - buildReport() performs NO network I/O and NO LLM calls.
 *   - Providers (trends/competitors) are omitted => "modeled" degradation path.
 *   - The ONLY non-deterministic field is `generatedAt` (date-only), which is
 *     stripped from every fixture below.
 *
 * Usage (from D:\ORSYN_POC):
 *   npx.cmd tsx artifacts/seus-golden/capture-from-original.ts
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
// Extensionless specifiers: resolved by both `tsc --noEmit` (moduleResolution
// "bundler") and tsx. The target files are OUTSIDE this repo and are READ-ONLY.
import { buildReport } from '../../../ORSYN/ORSYN/lib/seus/report';
import {
  SCORE_DEFS,
  MODULE_WEIGHTS,
  computeModuleResult,
  computeOverallScore,
  determineVerdict,
  evaluateOverrides,
  computeAnalysisConfidence,
  computeEvidenceConfidence,
  mapScoreToVerdict
} from '../../../ORSYN/ORSYN/lib/seus/engine';

const OUT_DIR = join(process.cwd(), 'artifacts', 'seus-golden');
mkdirSync(OUT_DIR, { recursive: true });

const stable = (v: unknown): string => JSON.stringify(v, null, 2);

/** Strip the only clock-dependent field so fixtures are byte-stable. */
function project(report: Record<string, unknown>): Record<string, unknown> {
  const r = report as Record<string, any>;
  return {
    engineVersion: r.engineVersion,
    subject: r.subject,
    subjectType: r.subjectType,
    reportDomain: r.reportDomain,
    decisionType: r.decisionType,
    decisionTypeLabel: r.decisionTypeLabel,
    promptIntent: r.promptIntent,
    evidenceSourceCount: r.evidenceSourceCount,
    scores: (r.scores ?? []).map((s: any) => ({
      id: s.id, name: s.name, module: s.module, weight: s.weight,
      isAdverse: s.isAdverse, value: s.value,
      evidenceTier: s.evidenceTier ?? null, evidenceSource: s.evidenceSource ?? null
    })),
    moduleResults: r.moduleResults,
    overallScore: r.overallScore,
    verdict: r.verdict,
    verdictDriver: r.verdictDriver,
    activeOverrides: (r.activeOverrides ?? []).map((o: any) => ({
      id: o.id, name: o.name, triggerScore: o.triggerScore,
      triggerValue: o.triggerValue, threshold: o.threshold,
      verdictCeiling: o.verdictCeiling, effective: o.effective
    })),
    confidence: r.confidence,
    evidenceAttribution: r.evidenceAttribution
  };
}

// ── CASE SET ────────────────────────────────────────────────────────────────
// Each prompt targets one behaviour named in the Milestone 5 audit brief.
const CASES: Array<{ file: string; covers: string; prompt: string }> = [
  {
    file: 'g01-ordinary-scoring.json',
    covers: 'ordinary scoring path, dimension calculation, module aggregation, verdict',
    prompt:
      'A subscription coffee brand selling single-origin beans to UK offices. 40 paying customers, ' +
      '6000 GBP MRR, founder is an ex-barista with 8 years in specialty coffee. Sourcing from one ' +
      'importer in Colombia. Pricing is 30 GBP per office per week.'
  },
  {
    file: 'g02-missing-opportunity-evidence.json',
    covers: 'missing-signal defaults (NEUTRAL_ABSENT=40) on the opportunity side',
    prompt: 'An app for people.'
  },
  {
    file: 'g03-unknown-risk.json',
    covers: 'unknown-risk defaults (absent risk signal = 50, not risk-free)',
    prompt:
      'A hardware startup building a new consumer device. We have a working prototype and a team of four. ' +
      'No further detail is available at this stage.'
  },
  {
    file: 'g04-rich-validated.json',
    covers: 'high-evidence path, Analysis + Evidence Confidence upper range',
    prompt:
      'B2B SaaS for dental clinics. 120 paying clinics, 48000 USD MRR growing 9% month over month, ' +
      '1.2M USD seed raised, team of 7, founders spent 10 years building practice-management software. ' +
      'Pricing 399 USD per clinic per month. Acquisition via partnerships with dental suppliers and outbound.'
  },
  {
    file: 'g05-platform-and-supplier-concentration.json',
    covers: 'risk-family behaviour under explicit concentration language',
    prompt:
      'A dropshipping store that sells exclusively through Amazon FBA. 100% of our traffic and sales come ' +
      'from Amazon; we have no website, no email list, and no other channel. One supplier in Shenzhen makes ' +
      'every SKU. Two customers account for most B2B revenue.'
  },
  {
    file: 'g06-declining-category.json',
    covers: 'declining-demand language, low-score verdict path',
    prompt:
      'We want to launch a DVD rental kiosk business. Demand for physical DVD rental is in steep decline ' +
      'year after year and the category is shrinking fast. Single supplier, single platform.'
  },
  {
    file: 'g07-out-of-domain-manufacturing.json',
    covers:
      'OUT-OF-DOMAIN CONTROL: a faithful description of the Milling case-14 decision. ' +
      'Records what UNMODIFIED market SEUS does with manufacturing input.',
    prompt:
      'Should we replace the milling tool insert on machine case 14? Sensor evidence shows persistent ' +
      'acoustic-emission bursts and rising high-frequency energy across 9 machining runs; wear evidence ' +
      'index 70.8 of 100, tool integrity 50.4, phase serviceable, direction deteriorating, one CRITICAL ' +
      'threshold breach.'
  }
];

const index: Array<Record<string, unknown>> = [];

for (const c of CASES) {
  const report = buildReport(c.prompt) as unknown as Record<string, unknown>;
  const projected = project(report);
  writeFileSync(
    join(OUT_DIR, c.file),
    stable({ source: 'ORIGINAL D:\\ORSYN (read-only)', covers: c.covers, prompt: c.prompt, expected: projected }) + '\n',
    'utf8'
  );
  index.push({
    file: c.file,
    covers: c.covers,
    overallScore: (projected as any).overallScore,
    verdict: (projected as any).verdict,
    analysis: (projected as any).confidence?.analysis,
    evidence: (projected as any).confidence?.evidence,
    activeOverrides: ((projected as any).activeOverrides ?? []).length
  });
}

// ── UNIT-LEVEL FIXTURES ─────────────────────────────────────────────────────
// The structural-override layer proved UNREACHABLE through buildReport() with
// the current signal-driven scoring (missing-signal floors of 40/50 keep every
// dimension far above the 10–25 override floors). It is therefore captured
// directly at the engine-function level with synthetic dimension values, which
// is still ORIGINAL SEUS behaviour.
const synthetic = SCORE_DEFS.map((d) => ({
  id: d.id, name: d.name, module: d.module, weight: d.weight, isAdverse: d.isAdverse,
  // Drive platform_dependency and supplier_dependency below their override floors.
  value: d.id === 'platform_dependency' ? 8 : d.id === 'supplier_dependency' ? 18 : 60
})) as any[];

const modules = {
  opportunity: computeModuleResult(synthetic, 'opportunity'),
  risk: computeModuleResult(synthetic, 'risk'),
  positioning: computeModuleResult(synthetic, 'positioning')
};
const overall = computeOverallScore(modules as any);
const verdictOut = determineVerdict(overall, synthetic, modules as any);
const overridesOut = evaluateOverrides(synthetic, verdictOut.preOverrideVerdict);

writeFileSync(
  join(OUT_DIR, 'g08-structural-override-unit.json'),
  stable({
    source: 'ORIGINAL D:\\ORSYN (read-only) — engine-level, synthetic dimension values',
    covers: 'structural override firing, verdict ceilings, module aggregation arithmetic',
    note:
      'Captured at engine-function level because overrides are unreachable through buildReport() ' +
      'under the current signal-driven scoring (see audit §7).',
    input: { dimensionValues: Object.fromEntries(synthetic.map((s) => [s.id, s.value])) },
    expected: {
      moduleWeights: MODULE_WEIGHTS,
      modules,
      overallScore: overall,
      mapScoreToVerdict: mapScoreToVerdict(overall),
      preOverrideVerdict: verdictOut.preOverrideVerdict,
      verdict: verdictOut.verdict,
      driver: verdictOut.driver,
      activeOverrides: overridesOut.map((o: any) => ({
        id: o.id, name: o.name, triggerScore: o.triggerScore, triggerValue: o.triggerValue,
        threshold: o.threshold, verdictCeiling: o.verdictCeiling, effective: o.effective
      }))
    }
  }) + '\n',
  'utf8'
);

writeFileSync(
  join(OUT_DIR, 'g09-confidence-unit.json'),
  stable({
    source: 'ORIGINAL D:\\ORSYN (read-only) — engine-level',
    covers: 'Analysis Confidence + Evidence Confidence formulas at their boundaries',
    expected: {
      analysis: [
        { input: { contextRichness: 0, signalCoverage: 0 }, out: computeAnalysisConfidence({ contextRichness: 0, signalCoverage: 0 }) },
        { input: { contextRichness: 50, signalCoverage: 30 }, out: computeAnalysisConfidence({ contextRichness: 50, signalCoverage: 30 }) },
        { input: { contextRichness: 100, signalCoverage: 100 }, out: computeAnalysisConfidence({ contextRichness: 100, signalCoverage: 100 }) }
      ],
      evidence: [
        { input: { externalCount: 0, userCount: 0, marketValidationCount: 0 }, out: computeEvidenceConfidence({ externalCount: 0, userCount: 0, marketValidationCount: 0 }) },
        { input: { externalCount: 0, userCount: 5, marketValidationCount: 0 }, out: computeEvidenceConfidence({ externalCount: 0, userCount: 5, marketValidationCount: 0 }) },
        { input: { externalCount: 3, userCount: 0, marketValidationCount: 1 }, out: computeEvidenceConfidence({ externalCount: 3, userCount: 0, marketValidationCount: 1 }) },
        { input: { externalCount: 3, userCount: 0, marketValidationCount: 2 }, out: computeEvidenceConfidence({ externalCount: 3, userCount: 0, marketValidationCount: 2 }) },
        { input: { externalCount: 0, userCount: 0, marketValidationCount: 0, attachedCount: 2 }, out: computeEvidenceConfidence({ externalCount: 0, userCount: 0, marketValidationCount: 0, attachedCount: 2 }) }
      ]
    }
  }) + '\n',
  'utf8'
);

writeFileSync(join(OUT_DIR, 'index.json'), stable({ capturedFrom: 'D:\\ORSYN (original, read-only)', cases: index }) + '\n', 'utf8');
console.log(`[golden] wrote ${CASES.length + 2} fixtures + index to ${OUT_DIR}`);
for (const i of index) console.log(`  ${i.file}: overall=${i.overallScore} verdict=${i.verdict}`);
