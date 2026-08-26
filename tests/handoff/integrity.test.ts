import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { loadMatFile } from '../../src/adapters/milling/matfile.js';
import type { MatStruct } from '../../src/adapters/milling/matfile.js';
import { runMillingLongitudinalV4, DEMO_NOW } from '../../src/adapters/milling/pipelineV4.js';
import {
  extractRunFeaturesV4,
  extractEvidenceV4,
  DEFAULT_MILLING_CONFIG_V4
} from '../../src/adapters/milling/featuresV4.js';
import { buildMillingCandidatesV4, simulateHumanConfirmationV4 } from '../../src/adapters/milling/pipelineV4.js';
import { prepareMillingDomain } from '../../domains/manufacturing/milling-domain.js';
import { prepareDomainStrict } from '../../src/penoch/domain/prepare.js';
import { TEST_DOMAIN } from '../../domains/test/test-domain.js';
import { createSequentialIdGenerator } from '../../src/penoch/core/ids.js';
import { buildDecisionContext } from '../../src/handoff/buildContext.js';
import type { ConfirmedObservation } from '../../src/penoch/types/observations.js';

/**
 * INTEGRITY HARDENING — handoff buildContext refuses mismatched evidence/domain.
 *
 * 3. confirmedObservations must hash to snapshot.observationSetHash
 * 4. domain id / version / hash must match the snapshot that produced the state
 *
 * Uses real Case 14 @ run 8 (same setup as Milestone 5) so the happy path is
 * the audited real pipeline, not a hand-authored fixture.
 */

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

const CASE_ID = 14;
const CUTOFF_RUN = 8;

function reconstructConfirmed(caseRuns: readonly MatStruct[], caseId: number, cutoffRun: number) {
  const features = extractRunFeaturesV4(caseRuns, DEFAULT_MILLING_CONFIG_V4);
  const evidence = extractEvidenceV4(features, DEFAULT_MILLING_CONFIG_V4, cutoffRun);
  const candidates = buildMillingCandidatesV4(caseId, evidence.events, DEMO_NOW);
  return simulateHumanConfirmationV4(candidates, DEMO_NOW);
}

function setup() {
  const caseRuns = byCase.get(CASE_ID)!;
  const run = runMillingLongitudinalV4(caseRuns, CASE_ID);
  const checkpoint = run.checkpoints.find((c) => c.run === CUTOFF_RUN);
  if (!checkpoint) throw new Error('setup: no checkpoint at cutoff');
  const decisionCandidate = checkpoint.result.decisionCandidates[0];
  if (!decisionCandidate) throw new Error('setup: no decision candidate at cutoff');
  const confirmed = reconstructConfirmed(caseRuns, CASE_ID, CUTOFF_RUN);
  const domain = prepareMillingDomain();
  return { checkpoint, decisionCandidate, confirmed, domain };
}

describe('integrity: handoff observationSetHash must match', () => {
  it('accepts the exact confirmed set that produced the snapshot', () => {
    const { checkpoint, decisionCandidate, confirmed, domain } = setup();
    const ctx = buildDecisionContext({
      computeResult: checkpoint.result,
      decisionCandidate,
      domain,
      evidenceCutoff: { unit: 'run', value: CUTOFF_RUN },
      now: '2026-03-01T00:00:00.000Z',
      generateId: createSequentialIdGenerator('handoff', 1),
      confirmedObservations: confirmed
    });
    expect(ctx.penochSnapshotId).toBe(checkpoint.result.snapshot.id);
    expect(ctx.evidenceSummary.observationCount).toBe(confirmed.length);
  });

  it('rejects a mutated confirmed set (hash mismatch)', () => {
    const { checkpoint, decisionCandidate, confirmed, domain } = setup();
    // Drop one observation so the set no longer matches the snapshot hash.
    const truncated = confirmed.slice(0, Math.max(0, confirmed.length - 1));
    expect(() =>
      buildDecisionContext({
        computeResult: checkpoint.result,
        decisionCandidate,
        domain,
        evidenceCutoff: { unit: 'run', value: CUTOFF_RUN },
        now: '2026-03-01T00:00:00.000Z',
        generateId: createSequentialIdGenerator('handoff', 1),
        confirmedObservations: truncated
      })
    ).toThrow(/observationSetHash|confirmedObservations hash/i);
  });

  it('rejects an empty confirmed set against a non-empty snapshot', () => {
    const { checkpoint, decisionCandidate, domain } = setup();
    expect(() =>
      buildDecisionContext({
        computeResult: checkpoint.result,
        decisionCandidate,
        domain,
        evidenceCutoff: { unit: 'run', value: CUTOFF_RUN },
        now: '2026-03-01T00:00:00.000Z',
        generateId: createSequentialIdGenerator('handoff', 1),
        confirmedObservations: [] as readonly ConfirmedObservation[]
      })
    ).toThrow(/observationSetHash|confirmedObservations hash/i);
  });
});

describe('integrity: handoff domain id/version/hash must match snapshot', () => {
  it('rejects a domain with a different id', () => {
    const { checkpoint, decisionCandidate, confirmed } = setup();
    // Use the synthetic test domain — different id, version, and hash.
    const foreignDomain = prepareDomainStrict(TEST_DOMAIN);
    expect(() =>
      buildDecisionContext({
        computeResult: checkpoint.result,
        decisionCandidate,
        domain: foreignDomain,
        evidenceCutoff: { unit: 'run', value: CUTOFF_RUN },
        now: '2026-03-01T00:00:00.000Z',
        generateId: createSequentialIdGenerator('handoff', 1),
        confirmedObservations: confirmed
      })
    ).toThrow(/domain id/i);
  });

  it('rejects a domain whose hash was forged while id/version match', () => {
    const { checkpoint, decisionCandidate, confirmed, domain } = setup();
    // Same id/version labels, wrong content hash — must still fail.
    const forged = {
      ...domain,
      hash: '0'.repeat(16)
    } as typeof domain;
    expect(() =>
      buildDecisionContext({
        computeResult: checkpoint.result,
        decisionCandidate,
        domain: forged,
        evidenceCutoff: { unit: 'run', value: CUTOFF_RUN },
        now: '2026-03-01T00:00:00.000Z',
        generateId: createSequentialIdGenerator('handoff', 1),
        confirmedObservations: confirmed
      })
    ).toThrow(/domain hash/i);
  });

  it('rejects a domain whose version was forged while id/hash match', () => {
    const { checkpoint, decisionCandidate, confirmed, domain } = setup();
    const forged = {
      ...domain,
      model: { ...domain.model, version: 'forged-version-99' }
    } as typeof domain;
    expect(() =>
      buildDecisionContext({
        computeResult: checkpoint.result,
        decisionCandidate,
        domain: forged,
        evidenceCutoff: { unit: 'run', value: CUTOFF_RUN },
        now: '2026-03-01T00:00:00.000Z',
        generateId: createSequentialIdGenerator('handoff', 1),
        confirmedObservations: confirmed
      })
    ).toThrow(/domain version/i);
  });
});