/**
 * LAB EXPORT — PENOCH Enterprise (DATA_TEST9-adjacent, C-MAPSS FD001 Milestone 2).
 *
 * Produces a single, deployment-sized JSON fixture for the ORSYN website's
 * /lab/penoch-enterprise interactive port. Calls the EXISTING, frozen
 * manufacturing pipeline (`runLongitudinal`) exactly as Milestone 2 and the
 * Visual Lab's `cmapss` bridge already do — zero modification to
 * `src/penoch/**`, `domains/manufacturing/**`, or `src/adapters/manufacturing/**`.
 *
 * Engine selection is NOT invented here: it is the exact 10-unit set from
 * `artifacts/multi-engine-results.md` (5 lifetime-quartile representatives
 * from `selectEngines()` + 5 additional spot units already evaluated in
 * Milestone 2), so the shipped fixture reproduces already-published,
 * already-reviewed trajectories rather than a fresh, unreviewed selection.
 *
 * Ground truth (end_of_life_cycle / remaining_useful_life) is computed in a
 * separate `evaluationOnly` block per engine, never interleaved into
 * `checkpoints` — mirroring the firewall discipline in
 * `visual-console/server/bridge/cmapss.ts`.
 */
import { writeFileSync, readFileSync, readdirSync, statSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { parseCmapssText, rowsForUnit, type CmapssRow } from '../src/adapters/manufacturing/parse.js';
import { runLongitudinal } from '../src/adapters/manufacturing/pipeline.js';
import { DEFAULT_COHORT_CONFIG } from '../src/adapters/manufacturing/features.js';
import { DEGRADATION_SIGNAL_ID, HEALTH_METRIC_ID, MANUFACTURING_DOMAIN_VERSION, COHORT_RISING, COHORT_FALLING } from '../domains/manufacturing/cmapss-fd001-domain.js';

// Exact set from artifacts/multi-engine-results.md — not re-selected here.
const UNITS = [39, 63, 26, 75, 69, 24, 57, 70, 83, 92] as const;

const SOURCE_FILE = 'DATA_TEST/train_FD001.txt';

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

export function buildFixture() {
  const text = readFileSync(join(process.cwd(), SOURCE_FILE), 'utf8');
  const rows: CmapssRow[] = parseCmapssText(text, SOURCE_FILE);

  const coreDir = join(process.cwd(), 'src', 'penoch');
  const coreFiles = walk(coreDir);
  const coreHashes: Record<string, string> = {};
  for (const f of coreFiles) {
    coreHashes[f.substring(process.cwd().length + 1).replace(/\\/g, '/')] = sha(f);
  }
  const coreCombinedHash = createHash('sha256')
    .update(Object.keys(coreHashes).sort().map((k) => `${k}:${coreHashes[k]}`).join('\n'))
    .digest('hex');

  const engines = UNITS.map((unit) => {
    const run = runLongitudinal(rows, unit, DEFAULT_COHORT_CONFIG);
    const engineRows = rowsForUnit(rows, unit);
    const eol = engineRows[engineRows.length - 1]!.cycle;

    const checkpoints = run.checkpoints.map((cp) => ({
      cycle: cp.cycle,
      evidenceTrace: cp.trace.filter((t) => t.cycle === cp.cycle).map((t) => ({
        kSensors: t.kSensors,
        medZ: t.medZ,
        fired: t.fired,
        reason: t.reason
      }))[0] ?? null,
      newCandidates: cp.newCandidates,
      confirmedTotal: cp.confirmedTotal,
      signals: cp.result.snapshot.signals,
      metrics: cp.result.snapshot.metrics,
      phase: cp.result.snapshot.phase,
      direction: cp.result.snapshot.direction,
      materialChanges: cp.result.materialChanges,
      decisionCandidates: cp.result.decisionCandidates
    }));

    const hasTransition = checkpoints.some((c) => c.materialChanges.some((m) => m.type === 'PHASE_TRANSITION'));
    const hasBreach = checkpoints.some((c) => c.materialChanges.some((m) => m.type === 'SIGNAL_THRESHOLD_BREACH'));
    const hasDecision = checkpoints.some((c) => c.decisionCandidates.length > 0);
    const arcLabel = hasTransition && hasBreach && hasDecision
      ? 'full arc: candidate -> adverse direction -> classified -> phase transition -> critical breach -> decision'
      : checkpoints.some((c) => c.confirmedTotal > 0)
        ? 'partial arc: candidate -> adverse direction (evidence gate exits before classification)'
        : 'no evidence fired';

    return {
      unit,
      systemId: run.systemId,
      life: run.lastCycle,
      arcLabel,
      checkpoints,
      evaluationOnly: {
        banner: 'EVALUATION ONLY — NOT AVAILABLE TO PENOCH',
        description:
          'C-MAPSS training units run to failure, so the last recorded cycle is the failure cycle — ' +
          'knowable only after the fact. No adapter file in this repository reads these fields.',
        endOfLifeCycle: eol,
        remainingUsefulLifeByCheckpoint: checkpoints.map((c) => ({ cycle: c.cycle, remainingUsefulLife: eol - c.cycle }))
      }
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    generator: 'ORSYN_POC tools/export-lab-penoch-enterprise-fixture.ts',
    sourceRepo: 'D:\\ORSYN_POC (PENOCH Enterprise PoC) -- ORSYN production PENOCH is separate and untouched',
    dataset: {
      id: 'cmapss-fd001',
      name: 'NASA C-MAPSS FD001 (train, run-to-failure)',
      sourceFile: SOURCE_FILE,
      totalRows: rows.length,
      totalUnits: new Set(rows.map((r) => r.unit)).size,
      selectedUnits: [...UNITS],
      selectionMethod:
        'Lifetime-quartile representatives (selectEngines()) plus 5 additional spot units, exactly the ' +
        '10-engine set already evaluated and published in artifacts/multi-engine-results.md (Milestone 2). ' +
        'Not re-selected for this export.',
      chronologyUnit: 'cycle',
      operatingConditions: 1,
      faultModes: 1
    },
    domain: {
      id: 'penoch-manufacturing-cmapss-fd001',
      version: MANUFACTURING_DOMAIN_VERSION,
      hash: engines[0] ? undefined : undefined // filled below once we have a run's domain
    },
    cohortConfig: DEFAULT_COHORT_CONFIG,
    cohort: { rising: [...COHORT_RISING], falling: [...COHORT_FALLING] },
    signalId: DEGRADATION_SIGNAL_ID,
    metricId: HEALTH_METRIC_ID,
    coreCombinedHash,
    engines
  };
}

{
  const fixture = buildFixture();
  // domain hash: read from the first engine's run via a second, side-channel call
  // (cheap; domain preparation is cached/singleton).
  const run0 = runLongitudinal(parseCmapssText(readFileSync(join(process.cwd(), SOURCE_FILE), 'utf8'), SOURCE_FILE), UNITS[0]);
  (fixture.domain as { hash?: string }).hash = run0.domain.hash;

  // Split into a small manifest (ships with the page) + one JSON file per
  // engine (fetched only when a visitor selects that engine). Avoids sending
  // all 10 full trajectories (~1.4MB combined) on first load.
  const outDir = join(process.cwd(), 'artifacts', 'lab-penoch-enterprise');
  mkdirSync(outDir, { recursive: true });

  const { engines, ...rest } = fixture;
  const manifest = {
    ...rest,
    engines: engines.map(({ checkpoints, evaluationOnly, ...meta }) => ({
      ...meta,
      checkpointCount: checkpoints.length,
      firstCycle: checkpoints[0]?.cycle ?? null,
      lastCycle: checkpoints[checkpoints.length - 1]?.cycle ?? null
    }))
  };
  const manifestPath = join(outDir, 'manifest.json');
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  console.log('WROTE', manifestPath, `(${(JSON.stringify(manifest).length / 1024).toFixed(1)} KB)`);

  for (const engine of engines) {
    const p = join(outDir, `engine-u${String(engine.unit).padStart(3, '0')}.json`);
    const json = JSON.stringify(engine, null, 2);
    writeFileSync(p, json, 'utf8');
    console.log('WROTE', p, `(${(json.length / 1024).toFixed(0)} KB)`, `arc="${engine.arcLabel}"`);
  }
  console.log('coreCombinedHash:', fixture.coreCombinedHash);
}
