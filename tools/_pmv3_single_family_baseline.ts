/**
 * ANTI-CHEAT BASELINE HELPER (preregistration §6.3 / eval Q4c) — NOT the frozen
 * experiment. Re-runs the same Layer-A/B evidence engine with yMinFamilies
 * relaxed to 1 (single channel, still requiring the persistTicks sustained
 * gate) to test whether cross-family agreement adds anything over the best
 * single sensor. Reads no Layer-C column. Does not touch, overwrite, or
 * re-hash artifacts/pmv3-v1-run.json -- writes a separate comparison-only
 * file. This is the preregistered anti-cheat comparison itself, not a
 * rescue rerun of the classified experiment.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPmv3 } from '../src/adapters/pmv3/load.js';
import { buildMachineEvents, DEFAULT_PMV3_PARAMS } from '../src/adapters/pmv3/features.js';

const load = loadPmv3();
const params = { ...DEFAULT_PMV3_PARAMS, yMinFamilies: 1 };

const machineEvents = load.machineIds.map((id) => {
  const machine = load.machines.get(id)!;
  const { events } = buildMachineEvents(machine, params);
  return {
    machineId: id,
    events: events.map((e) => ({ kind: e.kind, tickIndex: e.tickIndex, timestamp: e.timestamp, contributors: [...e.contributors] }))
  };
});

const totalDeclines = machineEvents.reduce((s, m) => s + m.events.filter((e) => e.kind === 'pmv3_structural_decline').length, 0);

const out = { datasetId: 'pmv3', purpose: 'anti-cheat single-family (yMinFamilies=1) comparison baseline, preregistration §6.3', params, machineEvents, totalDeclines };
const dest = join(process.cwd(), 'artifacts', 'pmv3-v1-singlefamily-baseline.json');
writeFileSync(dest, JSON.stringify(out, null, 2), 'utf8');
console.log('WROTE', dest, '-- totalDeclines (yMinFamilies=1):', totalDeclines, 'vs frozen yMinFamilies=2 totalDeclines: 71');
