import { describe, it, expect } from 'vitest';
import { ENGINE_VERSION } from '../../src/penoch/core/constants.js';
import { transitionDecisionStatus } from '../../src/penoch/decisions/evaluateDecisionTriggers.js';
import { mkConfirmed, runCompute, NOW, LATER } from './fixtures.js';

/**
 * DECISION CANDIDATES (spec §34 tests 47–50, §23/§24).
 * Text + references + human-owned lifecycle. No execution capability exists.
 */
type Obs = ReturnType<typeof mkConfirmed>;

function scenario() {
  const nominal = (): Obs[] => [1, 2, 3, 4, 5].map((i) => mkConfirmed('positive_event', 'HIGH', i));
  const stress = (): Obs[] => [
    mkConfirmed('negative_event', 'HIGH', 10),
    mkConfirmed('negative_event', 'HIGH', 11),
    mkConfirmed('pressure_event', 'HIGH', 12),
    mkConfirmed('pressure_event', 'HIGH', 13),
    mkConfirmed('pressure_event', 'HIGH', 14)
  ];
  const s1 = runCompute(nominal());
  const s2obs = [...nominal(), ...stress()];
  const s2 = runCompute(s2obs, { previousSnapshot: s1.snapshot, startSnapshotIndex: 2 });
  return { s2, s2obs };
}

describe('decision candidates', () => {
  it('#47 material change triggers a PENDING question candidate via the rule', () => {
    const { s2 } = scenario();
    expect(s2.decisionCandidates).toHaveLength(1); // dtr listens only to PHASE_TRANSITION
    const c = s2.decisionCandidates[0];
    expect(c.triggerRuleId).toBe('dtr_intervention_review');
    expect(c.status).toBe('PENDING');
    expect(c.systemId).toBe('test-system-01');
    expect(c.proposedQuestion).toContain('STRESSED');
    expect(c.proposedQuestion).toContain('test-system-01');
    expect(c.proposedQuestion).toContain('PHASE_TRANSITION');
    expect(c.proposedQuestion.endsWith('?')).toBe(true);
    expect(c.createdAt).toBe(NOW);
  });

  it('#48 candidate traces to its exact snapshot, change, observations and evidence', () => {
    const { s2, s2obs } = scenario();
    const c = s2.decisionCandidates[0];
    expect(c.snapshotId).toBe(s2.snapshot.id);
    expect(c.engineVersion).toBe(ENGINE_VERSION);
    expect(c.domainModelVersion).toBe('test-domain-v1');

    const transition = s2.materialChanges.find((x) => x.type === 'PHASE_TRANSITION')!;
    expect(c.changeTypes).toEqual(['PHASE_TRANSITION']);
    expect(c.severities).toEqual([transition.severity]);
    expect(c.supportingEvidence.materialChangeIds).toEqual([transition.id]);
    expect([...c.supportingEvidence.observationIds].sort())
      .toEqual([...transition.supportingObservationIds].sort());

    const allRefIds = new Set(s2obs.flatMap((o) => o.evidenceRefs.map((r) => r.id)));
    expect(c.supportingEvidence.evidenceRefs.length).toBeGreaterThan(0);
    const refIds = c.supportingEvidence.evidenceRefs.map((r) => r.id);
    expect(new Set(refIds).size).toBe(refIds.length); // deduplicated
    for (const id of refIds) expect(allRefIds.has(id)).toBe(true);
  });

  it('#49 candidate is frozen, data-only, and transitions never mutate the original', () => {
    const { s2 } = scenario();
    const c = s2.decisionCandidates[0];

    const ALLOWED_KEYS = new Set([
      'id', 'systemId', 'triggerRuleId', 'proposedQuestion', 'snapshotId',
      'engineVersion', 'domainModelVersion', 'changeTypes', 'severities',
      'supportingEvidence', 'status', 'createdAt', 'history'
    ]);
    for (const key of Object.keys(c)) expect(ALLOWED_KEYS.has(key)).toBe(true);
    for (const value of Object.values(c)) expect(typeof value).not.toBe('function');
    expect(Object.isFrozen(c)).toBe(true);

    const edited = transitionDecisionStatus(c, 'EDITED', 'alice', LATER);
    expect(c.status).toBe('PENDING'); // original untouched
    expect(edited.status).toBe('EDITED');
    expect(edited.history).toHaveLength(1);
    expect(edited.history[0]).toEqual({ from: 'PENDING', to: 'EDITED', actor: 'alice', at: LATER });
  });

  it('#50 human status lifecycle enforces legal transitions only', () => {
    const { s2 } = scenario();
    const c = s2.decisionCandidates[0];

    // Happy path: PENDING -> EDITED -> APPROVED (terminal).
    const approved = transitionDecisionStatus(
      transitionDecisionStatus(c, 'EDITED', 'alice', LATER),
      'APPROVED', 'bob', LATER
    );
    expect(approved.status).toBe('APPROVED');
    expect(approved.history.map((h) => `${h.from}->${h.to}`)).toEqual(['PENDING->EDITED', 'EDITED->APPROVED']);

    // Terminal states reject everything:
    expect(() => transitionDecisionStatus(approved, 'DISMISSED', 'eve', LATER))
      .toThrow(/Illegal decision transition APPROVED -> DISMISSED/);

    // Dismissal path works, then is terminal too:
    const dismissed = transitionDecisionStatus(c, 'DISMISSED', 'carol', LATER);
    expect(dismissed.status).toBe('DISMISSED');
    expect(() => transitionDecisionStatus(dismissed, 'APPROVED', 'eve', LATER))
      .toThrow(/none — terminal/);
  });
});
