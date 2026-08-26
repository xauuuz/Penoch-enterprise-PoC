import { describe, it, expect } from 'vitest';
import { mkConfirmed, runCompute } from './fixtures.js';

/**
 * MATERIAL CHANGE DETECTION (spec §34 tests 43–46, §22).
 * Edge-triggered breaches, classified->classified transitions only,
 * precise supporting-observation attribution.
 */
type Obs = ReturnType<typeof mkConfirmed>;

const NOMINAL_OBS = (): Obs[] =>
  [1, 2, 3, 4, 5].map((i) => mkConfirmed('positive_event', 'HIGH', i));

/** Pushes the synthetic system into STRESSED while breaching pressure (>55). */
const STRESS_EXTRA = (): Obs[] => [
  mkConfirmed('negative_event', 'HIGH', 10),
  mkConfirmed('negative_event', 'HIGH', 11),
  mkConfirmed('pressure_event', 'HIGH', 12),
  mkConfirmed('pressure_event', 'HIGH', 13),
  mkConfirmed('pressure_event', 'HIGH', 14)
];

function stressedScenario() {
  const s1 = runCompute(NOMINAL_OBS()); // h80 p25 stab78 NOMINAL
  const s2obs = [...NOMINAL_OBS(), ...STRESS_EXTRA()];
  const s2 = runCompute(s2obs, { previousSnapshot: s1.snapshot, startSnapshotIndex: 2 }); // h44 p79 stab34.8 STRESSED
  return { s1, s2, s2obs };
}

describe('material changes', () => {
  it('#43 detects classified -> classified phase transitions with full context', () => {
    const { s1, s2 } = stressedScenario();
    const transitions = s2.materialChanges.filter((c) => c.type === 'PHASE_TRANSITION');
    expect(transitions).toHaveLength(1);
    const t = transitions[0];
    expect(t.severity).toBe('WARNING');
    expect(t.label).toBe('Structural phase changed');
    expect(t.previousSnapshotId).toBe(s1.snapshot.id);
    expect(t.currentSnapshotId).toBe(s2.snapshot.id);
    expect(t.explanation).toContain("'nominal' -> 'stressed'");
    expect(t.explanation).toContain('mcr_phase_transition');
  });

  it('#44 edge-triggers threshold breaches exactly once (no re-fire while breached)', () => {
    const { s2 } = stressedScenario();
    const breaches = s2.materialChanges.filter((c) => c.type === 'SIGNAL_THRESHOLD_BREACH');
    expect(breaches).toHaveLength(1);
    const b = breaches[0];
    expect(b.severity).toBe('CRITICAL');
    expect(b.affectedSignals).toEqual(['signal_pressure']);
    expect(b.affectedMetrics).toEqual([]);
    expect(b.explanation).toContain('ABOVE threshold 55');
    expect(b.explanation).toContain('25 -> 79');

    // Next snapshot stays above the threshold -> NO new breach event.
    const s3 = runCompute(
      [...NOMINAL_OBS(), ...STRESS_EXTRA(), mkConfirmed('pressure_event', 'HIGH', 15)],
      { previousSnapshot: s2.snapshot, startSnapshotIndex: 3 }
    );
    // Same phase (stressed), pressure still above 55 => nothing material happened.
    expect(s3.materialChanges).toEqual([]);
    expect(s3.decisionCandidates).toEqual([]);
    expect(s3.snapshot.phase.phaseId).toBe('stressed');
  });

  it('#45 small within-phase drift produces NO material changes or candidates', () => {
    const s1 = runCompute(NOMINAL_OBS());
    const s1b = runCompute([...NOMINAL_OBS(), mkConfirmed('positive_event', 'LOW', 10)], {
      previousSnapshot: s1.snapshot,
      startSnapshotIndex: 2
    });
    expect(s1b.snapshot.phase.phaseId).toBe('nominal'); // 79.08 still nominal
    expect(s1b.materialChanges).toEqual([]);
    expect(s1b.decisionCandidates).toEqual([]);
  });

  it('#46 attributes changes to the exact observations that moved state', () => {
    const { s2, s2obs } = stressedScenario();
    const allIds = s2obs.map((o) => o.id).sort();
    const pressIds = ['obs_012', 'obs_013', 'obs_014'];

    const breach = s2.materialChanges.find((c) => c.type === 'SIGNAL_THRESHOLD_BREACH')!;
    // Breach support = movers OF THE TARGET SIGNAL ONLY:
    expect([...breach.supportingObservationIds].sort()).toEqual(allIds); // every obs moves pressure here
    const transition = s2.materialChanges.find((c) => c.type === 'PHASE_TRANSITION')!;
    // Transition support = union over ALL moving targets:
    expect(transition.supportingObservationIds.length).toBeGreaterThan(0);
    for (const id of [...breach.supportingObservationIds, ...transition.supportingObservationIds]) {
      expect(allIds).toContain(id);
    }
    for (const id of pressIds) {
      expect(breach.supportingObservationIds).toContain(id);
      expect(transition.supportingObservationIds).toContain(id);
    }
  });
});
