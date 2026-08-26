/**
 * Milestone 2 Phase 14/15 — multi-engine evaluation over FD001.
 * Prints a markdown table for artifacts/. Failure cycle (= last train cycle)
 * is used POST-HOC ONLY; it never enters state computation.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCmapssText, rowsForUnit, engineLifetimes } from '../src/adapters/manufacturing/parse.js';
import { runLongitudinal, selectEngines } from '../src/adapters/manufacturing/pipeline.js';

const text = readFileSync(join(process.cwd(), 'DATA_TEST/train_FD001.txt'), 'utf8');
const rows = parseCmapssText(text, 'train_FD001.txt');
const lifetimes = engineLifetimes(rows);
const sel = selectEngines(rows);

// Quartile representatives plus a fixed spread of additional units.
const extras = [24, 57, 70, 83, 92];
const units = [...new Set([sel.shortestUnit, sel.p25Unit, sel.medianUnit, sel.p75Unit, sel.longestUnit, ...extras])];

console.log('| engine | life | #obs | 1st cand | 1st adverse dir | insuff->classified | 1st transition | 1st breach | 1st decision | lead to failure (from 1st adverse dir) |');
console.log('|---|---|---|---|---|---|---|---|---|---|');

let oscillationTotal = 0;
for (const unit of units) {
  const run = runLongitudinal(rows, unit);
  const cps = run.checkpoints;
  const firstCand = cps.find((c) => c.confirmedTotal > 0)?.cycle ?? null;
  const adverse = new Set(['SLIGHTLY_DETERIORATING', 'DETERIORATING']);
  const firstDir = cps.find((c) => adverse.has(c.result.snapshot.direction.value))?.cycle ?? null;
  const firstClassified = cps.find((c) => c.result.snapshot.phase.phaseId !== 'insufficient_data')?.cycle ?? null;
  let firstTransition: number | null = null;
  let firstBreach: number | null = null;
  let firstDecision: number | null = null;
  let oscillations = 0;
  let prevDir: string | null = null;
  let prevWasAdverse = false;
  for (const c of cps) {
    if (firstTransition === null && c.result.materialChanges.some((m) => m.type === 'PHASE_TRANSITION')) firstTransition = c.cycle;
    if (firstBreach === null && c.result.materialChanges.some((m) => m.type === 'SIGNAL_THRESHOLD_BREACH')) firstBreach = c.cycle;
    if (firstDecision === null && c.result.decisionCandidates.length > 0) firstDecision = c.cycle;
    const dir = c.result.snapshot.direction.value;
    const isAdverse = adverse.has(dir);
    if (prevDir !== null && isAdverse !== prevWasAdverse && (isAdverse || prevWasAdverse) && dir !== 'UNKNOWN') oscillations++;
    prevDir = dir;
    prevWasAdverse = isAdverse;
  }
  oscillationTotal += oscillations;
  const life = lifetimes.get(unit)!;
  const lead = firstDir === null ? 'n/a' : `${life - firstDir}`;
  const f = (v: number | null) => (v === null ? '—' : String(v));
  console.log(`| u${unit} | ${life} | ${cps.at(-1)?.confirmedTotal ?? 0} | ${f(firstCand)} | ${f(firstDir)} | ${f(firstClassified)} | ${f(firstTransition)} | ${f(firstBreach)} | ${f(firstDecision)} | ${lead} |`);
}
console.log(`\nadverse-direction flaps across ${units.length} engines: ${oscillationTotal}`);
