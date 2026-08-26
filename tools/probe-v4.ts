import { loadMatFile } from '../src/adapters/milling/matfile.js';
import type { MatStruct } from '../src/adapters/milling/matfile.js';
import { extractRunFeaturesV4, extractEvidenceV4, computeBaselinesV4, DEFAULT_MILLING_CONFIG_V4 } from '../src/adapters/milling/featuresV4.js';

const root = loadMatFile('DATA_TEST2/mill.mat') as Record<string, unknown>;
const allRuns = root['mill'] as MatStruct[];
const byCase = new Map<number, MatStruct[]>();
for (const r of allRuns) { const c = Number(r['case']); const l = byCase.get(c) ?? []; l.push(r); byCase.set(c, l); }
for (const l of byCase.values()) l.sort((a, b) => Number(a['run']) - Number(b['run']));
const feats = extractRunFeaturesV4(byCase.get(13)!);
const base = computeBaselinesV4(feats, DEFAULT_MILLING_CONFIG_V4).get(13)!;
const cfg = DEFAULT_MILLING_CONFIG_V4;
for (const f of feats) {
  if (f.run < 6) continue;
  const pc = f.perChannel;
  const ae = pc.AE_spindle;
  const bRMS = base.medians.AE_spindle;
  const persist = ae.rmsPer.filter((r) => r > bRMS * cfg.windowRatioThreshold).length;
  const bHF = base.hfMed.AE_spindle;
  const persHF = ae.hfPer.filter((h) => h > bHF * cfg.hfShiftRatio).length;
  const ratio = bRMS > 0 ? ae.medianRMS / bRMS : 0;
  console.log(`r${f.run} AE: rmsRatio=${ratio.toFixed(3)} persistW=${persist} persHF=${persHF} maxExc=${ae.maxExcursion.toFixed(2)} burstW=${ae.burstWindows} hfRatioMed=${ae.hfMedian.toFixed(4)} baseHF=${bHF.toFixed(4)}`);
}
const ev = extractEvidenceV4(feats, cfg, Number.POSITIVE_INFINITY);
console.log('KIND counts:', ev.events.reduce((m, e) => { m[e.kind] = (m[e.kind] ?? 0) + 1; return m; }, {} as Record<string, number>));
console.log('events runs:', ev.events.map((e) => `${e.kind}@r${e.run}`));
