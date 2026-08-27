/**
 * Visual Lab — Adaptation Contract UI wiring tests.
 * Exercises server controller over src/adaptation/ only (no core/domain changes).
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createStore } from '../../visual-console/server/store.js';
import {
  ensureContract,
  setRoles,
  advanceCharacterization,
  advanceEvidenceProposed,
  approveContract,
  readyAdapterSpec,
  readContract,
  getAdaptationView
} from '../../visual-console/server/adaptation.js';
import type { DatasetManifest } from '../../visual-console/shared/types.js';

const NOW = '2026-08-27T12:00:00.000Z';
const ACTOR = 'lab-tester';

function writeFixtureCsv(dir: string): string {
  const path = join(dir, 'sample.csv');
  writeFileSync(
    path,
    [
      'unit_id,cycle,sensor_a,regime,capacity_rul',
      'u1,1,10,A,100',
      'u1,2,11,A,99',
      'u1,3,12,B,98',
      'u2,1,9,A,100',
      'u2,2,8,A,97'
    ].join('\n'),
    'utf8'
  );
  return path;
}

function seedManifest(storeRoot: string, csvPath: string): DatasetManifest {
  const manifest: DatasetManifest = {
    id: 'lab-adapt-fixture',
    name: 'Lab Adapt Fixture',
    format: 'csv',
    sourcePath: csvPath,
    systemField: 'unit_id',
    timeField: 'cycle',
    timeUnit: 'integer-sequence',
    measurements: ['sensor_a'],
    conditions: ['regime'],
    evaluationOnly: ['capacity_rul'],
    adapterStatus: 'UNMAPPED',
    adapterId: null,
    createdAt: NOW,
    createdBy: ACTOR,
    systemIdentity: 'column',
    constantSystemId: null
  };
  const store = createStore(storeRoot);
  store.writeManifest(manifest);
  return manifest;
}

describe('Lab Adaptation Contract wiring', () => {
  let root: string;
  let csvPath: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'lab-adapt-'));
    csvPath = writeFixtureCsv(root);
    seedManifest(root, csvPath);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('existing manifest → Adaptation Contract works through Lab ensure', () => {
    const store = createStore(root);
    const view = ensureContract(store, 'lab-adapt-fixture', ACTOR, NOW);
    expect(view.datasetId).toBe('lab-adapt-fixture');
    expect(view.state).toBe('MAPPED');
    expect(view.lifecycle).toContain('ADAPTER_SPEC_READY');
    expect(view.canRunPENOCH).toBe(false);
    expect(view.adapterSpecReady).toBe(false);
    expect(view.runnabilityBlocker).toBeTruthy();

    const roles = Object.fromEntries(view.roles.map((r) => [r.field, r.role]));
    expect(roles.unit_id).toBe('IDENTITY');
    expect(roles.cycle).toBe('CHRONOLOGY');
    expect(roles.sensor_a).toBe('MEASUREMENT');
    expect(roles.regime).toBe('REGIME');
    expect(roles.capacity_rul).toBe('EVALUATION_ONLY');
  });

  it('unmapped fields display as UNRESOLVED (never silent MEASUREMENT)', () => {
    // Add an extra column to the CSV that the manifest did not classify.
    writeFileSync(
      csvPath,
      [
        'unit_id,cycle,sensor_a,regime,capacity_rul,mystery_col',
        'u1,1,10,A,100,1',
        'u1,2,11,A,99,2'
      ].join('\n'),
      'utf8'
    );
    const store = createStore(root);
    const view = ensureContract(store, 'lab-adapt-fixture', ACTOR, NOW);
    const mystery = view.roles.find((r) => r.field === 'mystery_col');
    expect(mystery).toBeTruthy();
    expect(mystery!.role).toBe('UNRESOLVED');
    expect(view.leakageFlags.unresolved).toContain('mystery_col');
  });

  it('role changes persist correctly', () => {
    const store = createStore(root);
    ensureContract(store, 'lab-adapt-fixture', ACTOR, NOW);
    const roles = [
      { field: 'unit_id', role: 'IDENTITY' },
      { field: 'cycle', role: 'CHRONOLOGY' },
      { field: 'sensor_a', role: 'MEASUREMENT' },
      { field: 'regime', role: 'CONTEXT' },
      { field: 'capacity_rul', role: 'EVALUATION_ONLY' }
    ];
    const view = setRoles(store, 'lab-adapt-fixture', roles);
    expect(view.roles.find((r) => r.field === 'regime')!.role).toBe('CONTEXT');

    const disk = readContract(store, 'lab-adapt-fixture');
    expect(disk!.roles.find((r) => r.field === 'regime')!.role).toBe('CONTEXT');

    const again = getAdaptationView(store, 'lab-adapt-fixture');
    expect(again.roles.find((r) => r.field === 'regime')!.role).toBe('CONTEXT');
  });

  it('EVALUATION_ONLY / FORBIDDEN cannot become evidence (adapter spec firewall)', () => {
    const store = createStore(root);
    ensureContract(store, 'lab-adapt-fixture', ACTOR, NOW);
    setRoles(store, 'lab-adapt-fixture', [
      { field: 'unit_id', role: 'IDENTITY' },
      { field: 'cycle', role: 'CHRONOLOGY' },
      { field: 'sensor_a', role: 'MEASUREMENT' },
      { field: 'regime', role: 'REGIME' },
      { field: 'capacity_rul', role: 'EVALUATION_ONLY' },
      { field: 'secret', role: 'FORBIDDEN', rationale: 'must not enter evidence' }
    ]);

    advanceCharacterization(store, 'lab-adapt-fixture', ACTOR, NOW);
    advanceEvidenceProposed(store, 'lab-adapt-fixture', ACTOR, NOW);
    approveContract(store, 'lab-adapt-fixture', ACTOR, NOW);
    const view = readyAdapterSpec(store, 'lab-adapt-fixture', ACTOR, NOW);

    expect(view.state).toBe('ADAPTER_SPEC_READY');
    expect(view.adapterSpecReady).toBe(true);
    expect(view.adapterSpec).toBeTruthy();
    const permitted = view.adapterSpec!.permittedFields;
    const blocked = view.adapterSpec!.forbiddenOrEvaluationFields;
    expect(permitted).not.toContain('capacity_rul');
    expect(permitted).not.toContain('secret');
    expect(blocked).toContain('capacity_rul');
    expect(blocked).toContain('secret');
  });

  it('human approval is explicit (no silent auto-approve)', () => {
    const store = createStore(root);
    const v0 = ensureContract(store, 'lab-adapt-fixture', ACTOR, NOW);
    expect(v0.approvals).toBeNull();
    expect(v0.state).toBe('MAPPED');

    // Cannot skip to approve
    expect(() => approveContract(store, 'lab-adapt-fixture', ACTOR, NOW)).toThrow(/EVIDENCE_PROPOSED|BAD_STATE/);

    advanceCharacterization(store, 'lab-adapt-fixture', ACTOR, NOW);
    advanceEvidenceProposed(store, 'lab-adapt-fixture', ACTOR, NOW);
    const approved = approveContract(store, 'lab-adapt-fixture', ACTOR, NOW);
    expect(approved.state).toBe('HUMAN_APPROVED');
    expect(approved.approvals).toBeTruthy();
    expect(approved.approvals!.roleAssignmentsBy).toBe(ACTOR);
    expect(approved.approvals!.evaluationFirewallBy).toBe(ACTOR);
    expect(approved.approvals!.approvedAt).toBe(NOW);
  });

  it('lifecycle/readiness displayed from contract state', () => {
    const store = createStore(root);
    let v = ensureContract(store, 'lab-adapt-fixture', ACTOR, NOW);
    expect(v.state).toBe('MAPPED');
    expect(v.adapterSpecReady).toBe(false);
    expect(v.canRunPENOCH).toBe(false);

    v = advanceCharacterization(store, 'lab-adapt-fixture', ACTOR, NOW);
    expect(v.state).toBe('CHARACTERIZED');
    v = advanceEvidenceProposed(store, 'lab-adapt-fixture', ACTOR, NOW);
    expect(v.state).toBe('EVIDENCE_PROPOSED');
    v = approveContract(store, 'lab-adapt-fixture', ACTOR, NOW);
    expect(v.state).toBe('HUMAN_APPROVED');
    v = readyAdapterSpec(store, 'lab-adapt-fixture', ACTOR, NOW);
    expect(v.state).toBe('ADAPTER_SPEC_READY');
    expect(v.adapterSpecReady).toBe(true);
    // Still not PENOCH-runnable — implementation is a separate step.
    expect(v.canRunPENOCH).toBe(false);
    expect(v.runnabilityBlocker).toMatch(/adapter has not been implemented/i);
  });

  it('AI proposals remain PROPOSED status in view (never silently applied)', () => {
    const store = createStore(root);
    ensureContract(store, 'lab-adapt-fixture', ACTOR, NOW);
    // Manually attach an unapproved proposal on disk to verify projection.
    const c = readContract(store, 'lab-adapt-fixture')!;
    const withAi = {
      ...c,
      aiProposals: [
        {
          id: 'p1',
          kind: 'role',
          proposal: 'Maybe sensor_a is temperature',
          basis: 'name heuristic',
          approvedByHuman: false,
        }
      ]
    };
    writeFileSync(join(root, 'adaptation', 'lab-adapt-fixture.json'), JSON.stringify(withAi, null, 2));
    const view = getAdaptationView(store, 'lab-adapt-fixture');
    expect(view.aiProposals).toHaveLength(1);
    expect(view.aiProposals[0]!.status).toBe('PROPOSED');
    expect(view.aiProposals[0]!.approvedByHuman).toBe(false);
  });
});
