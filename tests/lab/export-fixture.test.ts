/**
 * ORSYN LAB EXPORT — the guarantee that matters: `buildFixture()` (used to
 * generate the /lab/penoch-enterprise web port's static JSON) PROJECTS the
 * shipped `runLongitudinal()` pipeline; it does not recompute or reimplement
 * PENOCH. Every checkpoint's ComputeStateResult must be byte-identical to a
 * direct call against the same unmodified pipeline, and the whole export
 * must be deterministic run-to-run.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseCmapssText } from '../../src/adapters/manufacturing/parse.js';
import { runLongitudinal } from '../../src/adapters/manufacturing/pipeline.js';
import { buildFixture } from '../../tools/export-lab-penoch-enterprise-fixture.js';

const SOURCE_FILE = 'DATA_TEST/train_FD001.txt';

describe('lab export fixture reproduces the shipped manufacturing pipeline exactly', () => {
  it('every exported engine checkpoint === runLongitudinal ComputeStateResult, unit by unit', () => {
    const rows = parseCmapssText(readFileSync(join(process.cwd(), SOURCE_FILE), 'utf8'), SOURCE_FILE);
    const fixture = buildFixture();

    for (const engine of fixture.engines) {
      const shipped = runLongitudinal(rows, engine.unit);
      expect(engine.checkpoints).toHaveLength(shipped.checkpoints.length);
      for (let i = 0; i < shipped.checkpoints.length; i++) {
        // The export deliberately keeps only signals/metrics/phase/direction
        // from StateSnapshot (drops id/domainModelHash/createdAt/etc. — not
        // needed by the UI, and dropping them shrinks the shipped JSON).
        const shippedSnapshot = shipped.checkpoints[i]!.result.snapshot;
        expect(JSON.stringify(engine.checkpoints[i]!.signals)).toBe(JSON.stringify(shippedSnapshot.signals));
        expect(JSON.stringify(engine.checkpoints[i]!.metrics)).toBe(JSON.stringify(shippedSnapshot.metrics));
        expect(JSON.stringify(engine.checkpoints[i]!.phase)).toBe(JSON.stringify(shippedSnapshot.phase));
        expect(JSON.stringify(engine.checkpoints[i]!.direction)).toBe(JSON.stringify(shippedSnapshot.direction));
        expect(JSON.stringify(engine.checkpoints[i]!.materialChanges)).toBe(
          JSON.stringify(shipped.checkpoints[i]!.result.materialChanges)
        );
        expect(JSON.stringify(engine.checkpoints[i]!.decisionCandidates)).toBe(
          JSON.stringify(shipped.checkpoints[i]!.result.decisionCandidates)
        );
      }
      expect(engine.life).toBe(shipped.lastCycle);
      expect(engine.systemId).toBe(shipped.systemId);
    }
  });

  it('evaluationOnly RUL is never derived from anything PENOCH consumed (separate, post-hoc)', () => {
    const fixture = buildFixture();
    for (const engine of fixture.engines) {
      for (const point of engine.evaluationOnly.remainingUsefulLifeByCheckpoint) {
        expect(point.remainingUsefulLife).toBe(engine.evaluationOnly.endOfLifeCycle - point.cycle);
      }
      // Ground truth is additive metadata alongside checkpoints, never inside them.
      for (const cp of engine.checkpoints) {
        expect(cp).not.toHaveProperty('remainingUsefulLife');
        expect(cp).not.toHaveProperty('endOfLifeCycle');
      }
    }
  });

  it('deterministic replay: two independent builds produce byte-identical engine trajectories', () => {
    const a = buildFixture();
    const b = buildFixture();
    for (let i = 0; i < a.engines.length; i++) {
      expect(JSON.stringify(a.engines[i]!.checkpoints)).toBe(JSON.stringify(b.engines[i]!.checkpoints));
      expect(a.engines[i]!.arcLabel).toBe(b.engines[i]!.arcLabel);
    }
    expect(a.coreCombinedHash).toBe(b.coreCombinedHash);
    expect(a.domain.hash).toBe(b.domain.hash);
  });

  it('selected engines are exactly the published 10-unit quartile set (not re-selected)', () => {
    const fixture = buildFixture();
    expect(fixture.dataset.selectedUnits.sort((x, y) => x - y)).toEqual(
      [24, 26, 39, 57, 63, 69, 70, 75, 83, 92].sort((x, y) => x - y)
    );
  });
});
