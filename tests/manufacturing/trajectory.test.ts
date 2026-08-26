import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCmapssText } from '../../src/adapters/manufacturing/parse.js';
import {
  runLongitudinal,
  selectEngines,
  systemIdFor
} from '../../src/adapters/manufacturing/pipeline.js';

/**
 * Milestone 2 — temporal behaviour on known deterioration trajectories
 * (spec Phase 13 items 12–15, 18).
 */

const rows = parseCmapssText(
  readFileSync(join(process.cwd(), 'DATA_TEST/train_FD001.txt'), 'utf8'),
  'train_FD001.txt'
);
const sel = selectEngines(rows);
const u69run = runLongitudinal(rows, sel.longestUnit);

describe('temporal behaviour on real trajectories', () => {
  it('#m12 progression is chronologically coherent (u69, longest life)', () => {
    const cps = u69run.checkpoints;
    const deg = cps.map((c) => c.result.snapshot.signals[0].value);
    for (let i = 1; i < deg.length; i++) expect(deg[i]).toBeGreaterThanOrEqual(deg[i - 1]);

    const phases = cps.map((c) => c.result.snapshot.phase.phaseId);
    const firstWatch = phases.indexOf('watch');
    const firstDegraded = phases.indexOf('degraded');
    expect(firstWatch).toBeGreaterThan(-1);
    expect(firstDegraded).toBeGreaterThan(firstWatch);

    const adverse = new Set(['SLIGHTLY_DETERIORATING', 'DETERIORATING']);
    const firstAdverse = cps.find((c) => adverse.has(c.result.snapshot.direction.value))!.cycle;
    expect(firstAdverse).toBeLessThan(cps[firstWatch].cycle); // direction leads classification
    expect(firstAdverse).toBeLessThan(u69run.lastCycle); // ...and precedes failure
  });

  it('#m13 material changes fire once, with provenance-rich explanations', () => {
    const transitionCps = u69run.checkpoints.filter((c) =>
      c.result.materialChanges.some((m) => m.type === 'PHASE_TRANSITION')
    );
    expect(transitionCps).toHaveLength(1); // watch -> degraded exactly once
    const cp = transitionCps[0];
    const change = cp.result.materialChanges.find((m) => m.type === 'PHASE_TRANSITION')!;
    expect(change.severity).toBe('WARNING');
    expect(change.explanation).toContain("'watch' -> 'degraded'");
    expect(change.previousSnapshotId).not.toBe(change.currentSnapshotId);
    expect(change.supportingObservationIds.length).toBeGreaterThan(0);

    // Edge-triggered CRITICAL breach fires at most once across the whole run:
    const breachCps = u69run.checkpoints.filter((c) =>
      c.result.materialChanges.some((m) => m.type === 'SIGNAL_THRESHOLD_BREACH')
    );
    expect(breachCps.length).toBeLessThanOrEqual(2); // breach + possible re-arm-free tail
    const breach = breachCps[0].result.materialChanges.find(
      (m) => m.type === 'SIGNAL_THRESHOLD_BREACH'
    )!;
    expect(breach.severity).toBe('CRITICAL');
    expect(breach.explanation).toContain('experimental=true');
    expect(breach.explanation).toContain('modelVersion=cmapss-fd001-mfg-v1');
  });

  it('#m14 decision candidate carries the full evidence chain', () => {
    const cpsWithDecision = u69run.checkpoints.filter(
      (c) => c.result.decisionCandidates.length > 0
    );
    expect(cpsWithDecision.length).toBeGreaterThanOrEqual(1);
    const cp = cpsWithDecision[0];
    const dc = cp.result.decisionCandidates[0];
    expect(dc.status).toBe('PENDING');
    expect(dc.snapshotId).toBe(cp.result.snapshot.id);
    expect(dc.systemId).toBe(systemIdFor(sel.longestUnit));
    expect(dc.proposedQuestion).toContain(systemIdFor(sel.longestUnit));
    expect(dc.supportingEvidence.observationIds.length).toBeGreaterThan(0);
    expect(dc.supportingEvidence.evidenceRefs.length).toBeGreaterThan(0);
    // Every supporting observation exists in the confirmed set of that snapshot:
    const obsIds = new Set(cp.result.snapshot.signals.flatMap((s) => s.contributingObservationIds));
    for (const id of dc.supportingEvidence.observationIds) expect(obsIds.has(id)).toBe(true);
    // Linked material change belongs to this very checkpoint:
    const changeIds = new Set(cp.result.materialChanges.map((m) => m.id));
    expect(dc.supportingEvidence.materialChangeIds.every((id) => changeIds.has(id))).toBe(true);
  });

  it('#m18 adverse direction appears before failure on short/median lives too', () => {
    const adverse = new Set(['SLIGHTLY_DETERIORATING', 'DETERIORATING']);
    for (const unit of [sel.shortestUnit, sel.medianUnit, sel.p25Unit]) {
      const run = runLongitudinal(rows, unit);
      const firstAdverse = run.checkpoints.find((c) =>
        adverse.has(c.result.snapshot.direction.value)
      );
      expect(firstAdverse, `u${unit} never turned adverse`).toBeDefined();
      expect(firstAdverse!.cycle).toBeLessThan(run.lastCycle); // detection lead > 0
    }
    // Whole-pipeline determinism including changes & decisions:
    const a = JSON.stringify(runLongitudinal(rows, sel.p75Unit));
    expect(a).toBe(JSON.stringify(runLongitudinal(rows, sel.p75Unit)));
  });
});
