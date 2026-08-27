/**
 * PENOCH Adaptation Contract v1 - focused tests.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  createRawContract,
  markProfiled,
  applyMapping,
  applyCharacterization,
  proposeEvidence,
  humanApprove,
  finalizeAdapterSpec,
  markImplemented,
  attachAiProposal,
  humanApproveAiProposal,
  createAiProposal,
  profileRows,
  validateContract,
  canRunPENOCH,
  runnabilityBlocker,
  transitionAllowed,
  rowsAtOrBeforeT,
  assertChronologyPresent,
  hasFutureRows,
  adaptationFromManifest,
  addUnresolvedFromProfile
} from '../../src/adaptation/index.js';
import { validateManifest, manifestFromDraft } from '../../visual-console/server/manifest.js';
import type { DatasetManifest } from '../../visual-console/shared/types.js';

const NOW = '2026-08-27T18:00:00.000Z';
const BY = 'tester';

function approvals() {
  return {
    roleAssignmentsBy: BY,
    chronologyBy: BY,
    evidenceInterpretationBy: BY,
    evaluationFirewallBy: BY,
    adapterSpecBy: BY,
    approvedAt: NOW
  };
}

function baseRoles() {
  return [
    { field: 'machine_id', role: 'IDENTITY' as const },
    { field: 't', role: 'CHRONOLOGY' as const },
    { field: 'temp', role: 'MEASUREMENT' as const },
    { field: 'mode', role: 'REGIME' as const },
    { field: 'ambient', role: 'CONTEXT' as const },
    { field: 'failure_label', role: 'EVALUATION_ONLY' as const, rationale: 'held-back GT' },
    { field: 'future_rul', role: 'FORBIDDEN' as const, rationale: 'target leakage' },
    { field: 'notes', role: 'UNRESOLVED' as const, rationale: 'free text, undecided' }
  ];
}

function baseChronology() {
  return {
    timeField: 't',
    kind: 'sequence-index' as const,
    asyncVariables: false,
    samplingNote: 'uniform',
    checkpointPolicy: 'per integer t; rows with t <= checkpoint',
    gapsHandling: 'empty checkpoint',
    duplicateHandling: 'keep first',
    causalityNote: 'State at checkpoint t may consume only information available at or before t.'
  };
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const pth = join(dir, name);
    if (statSync(pth).isDirectory()) out.push(...walk(pth));
    else out.push(pth);
  }
  return out;
}

describe('lifecycle and runnability', () => {
  it('RAW cannot run PENOCH; IMPLEMENTED can', () => {
    const raw = createRawContract({ id: 'ds-x', source: 'x.csv', versionOrHash: 'h0', provenanceNote: 'fixture' });
    expect(canRunPENOCH(raw.state)).toBe(false);
    expect(runnabilityBlocker(raw.state)).toMatch(/RAW|human work/i);
    expect(transitionAllowed('RAW', 'IMPLEMENTED')).toBe(false);
    expect(transitionAllowed('RAW', 'PROFILED')).toBe(true);
  });

  it('constant system identity maps cleanly', () => {
    let c = createRawContract({ id: 'batt', source: 'b.csv', versionOrHash: 'h', provenanceNote: 'n' });
    c = markProfiled(c, BY, NOW);
    c = applyMapping(
      c,
      { mode: 'constant', systemField: null, constantSystemId: 'battery-rw9', multiSystem: false },
      baseChronology(),
      [{ field: 't', role: 'CHRONOLOGY' }, { field: 'v', role: 'MEASUREMENT' }],
      BY,
      NOW
    );
    expect(c.state).toBe('MAPPED');
    expect(c.systemIdentity.mode).toBe('constant');
    expect(c.systemIdentity.constantSystemId).toBe('battery-rw9');
  });

  it('column system identity maps cleanly', () => {
    let c = createRawContract({ id: 'fleet', source: 'f.csv', versionOrHash: 'h', provenanceNote: 'n' });
    c = markProfiled(c, BY, NOW);
    c = applyMapping(
      c,
      { mode: 'column', systemField: 'machine_id', constantSystemId: null, multiSystem: true },
      baseChronology(),
      baseRoles(),
      BY,
      NOW
    );
    expect(c.systemIdentity.mode).toBe('column');
    expect(c.systemIdentity.systemField).toBe('machine_id');
    expect(c.systemIdentity.multiSystem).toBe(true);
  });
});

describe('chronology and causality', () => {
  it('timestamp chronology is accepted at mapping', () => {
    let c = createRawContract({ id: 'ts', source: 't.csv', versionOrHash: 'h', provenanceNote: 'n' });
    c = markProfiled(c, BY, NOW);
    c = applyMapping(
      c,
      { mode: 'constant', systemField: null, constantSystemId: 'unit-1', multiSystem: false },
      { ...baseChronology(), timeField: 'ts', kind: 'timestamp-absolute', checkpointPolicy: 'daily wall clock; ts <= t' },
      [{ field: 'ts', role: 'CHRONOLOGY' }, { field: 'x', role: 'MEASUREMENT' }],
      BY,
      NOW
    );
    expect(c.chronology.kind).toBe('timestamp-absolute');
  });

  it('sequence chronology is accepted', () => {
    let c = createRawContract({ id: 'seq', source: 's.csv', versionOrHash: 'h', provenanceNote: 'n' });
    c = markProfiled(c, BY, NOW);
    c = applyMapping(
      c,
      { mode: 'column', systemField: 'id', constantSystemId: null, multiSystem: true },
      baseChronology(),
      [{ field: 'id', role: 'IDENTITY' }, { field: 't', role: 'CHRONOLOGY' }, { field: 'x', role: 'MEASUREMENT' }],
      BY,
      NOW
    );
    expect(c.chronology.kind).toBe('sequence-index');
  });

  it('missing chronology is rejected', () => {
    expect(() => assertChronologyPresent('')).toThrow(/missing chronology/i);
    expect(() => assertChronologyPresent(null)).toThrow(/missing chronology/i);
    let c = createRawContract({ id: 'bad', source: 'b.csv', versionOrHash: 'h', provenanceNote: 'n' });
    c = markProfiled(c, BY, NOW);
    expect(() =>
      applyMapping(
        c,
        { mode: 'constant', systemField: null, constantSystemId: 'u', multiSystem: false },
        { ...baseChronology(), timeField: '' },
        [{ field: 'x', role: 'MEASUREMENT' }],
        BY,
        NOW
      )
    ).toThrow(/chronology/i);
  });

  it('future timestamps cannot enter state at t', () => {
    const rows = [{ t: 1, x: 10 }, { t: 2, x: 20 }, { t: 5, x: 50 }, { t: 9, x: 90 }];
    const at3 = rowsAtOrBeforeT(rows, 't', 3);
    expect(at3.map((r) => r.t)).toEqual([1, 2]);
    expect(hasFutureRows(rows, 't', 3)).toBe(true);
    expect(hasFutureRows(at3, 't', 3)).toBe(false);
  });
});

describe('roles and leakage firewall', () => {
  it('unresolved fields remain unresolved', () => {
    let c = createRawContract({ id: 'u', source: 'u.csv', versionOrHash: 'h', provenanceNote: 'n' });
    c = markProfiled(c, BY, NOW);
    c = applyMapping(
      c,
      { mode: 'column', systemField: 'machine_id', constantSystemId: null, multiSystem: true },
      baseChronology(),
      baseRoles(),
      BY,
      NOW
    );
    const unresolved = c.roles.filter((r) => r.role === 'UNRESOLVED');
    expect(unresolved).toHaveLength(1);
    expect(unresolved[0]!.field).toBe('notes');
    expect(unresolved[0]!.rationale).toBeTruthy();
  });

  it('evaluation-only and forbidden fields cannot enter adapter evidence', () => {
    let c = createRawContract({ id: 'fw', source: 'f.csv', versionOrHash: 'h', provenanceNote: 'n' });
    c = markProfiled(c, BY, NOW);
    c = applyMapping(
      c,
      { mode: 'column', systemField: 'machine_id', constantSystemId: null, multiSystem: true },
      baseChronology(),
      baseRoles(),
      BY,
      NOW
    );
    c = applyCharacterization(
      c,
      [],
      {
        futureInformationRisk: false,
        targetLeakage: true,
        targetLeakageNote: 'future_rul',
        evaluationProtocolLeakage: true,
        evaluationProtocolNote: 'failure_label',
        ageTimeProxyRisk: false,
        regimeProxyRisk: false,
        derivedVariableLeakage: false
      },
      [],
      BY,
      NOW
    );
    c = proposeEvidence(
      c,
      [{
        id: 'fam_temp',
        sourceVariables: ['temp'],
        behavior: 'sustained_increase',
        measurementNote: 'temp rising',
        domainInterpretation: 'thermal stress (proposed)',
        structuralImpact: 'negative tendency (no delta)',
        signalDeltaAssigned: false
      }],
      BY,
      NOW
    );
    c = humanApprove(c, approvals(), BY, NOW);
    c = finalizeAdapterSpec(
      c,
      {
        adapterVersion: 'test-v1',
        baselineStrategy: 'first N days',
        checkpointRule: 't <= checkpoint',
        systemRule: 'column machine_id',
        regimeConditioning: 'mode cells',
        persistenceRecoverySemantics: null,
        provenanceRequirement: 'row provenance on every observation',
        unresolvedQuestions: ['notes meaning']
      },
      BY,
      NOW
    );
    expect(c.adapterSpec!.permittedFields).not.toContain('failure_label');
    expect(c.adapterSpec!.permittedFields).not.toContain('future_rul');
    expect(c.adapterSpec!.permittedFields).not.toContain('notes');
    expect(c.adapterSpec!.forbiddenOrEvaluationFields).toEqual(
      expect.arrayContaining(['failure_label', 'future_rul', 'notes'])
    );
    expect(validateContract(c).ok).toBe(true);
  });

  it('evidence family sourcing a leaked field fails validation', () => {
    let c = createRawContract({ id: 'leak', source: 'l.csv', versionOrHash: 'h', provenanceNote: 'n' });
    c = markProfiled(c, BY, NOW);
    c = applyMapping(
      c,
      { mode: 'constant', systemField: null, constantSystemId: 'u', multiSystem: false },
      baseChronology(),
      [
        { field: 't', role: 'CHRONOLOGY' },
        { field: 'x', role: 'MEASUREMENT' },
        { field: 'y_true', role: 'EVALUATION_ONLY', rationale: 'gt' }
      ],
      BY,
      NOW
    );
    const bad = {
      ...c,
      state: 'HUMAN_APPROVED' as const,
      approvals: approvals(),
      evidenceFamilies: [{
        id: 'bad',
        sourceVariables: ['y_true'],
        behavior: 'sustained_decrease' as const,
        measurementNote: 'leak',
        domainInterpretation: 'should fail',
        structuralImpact: 'n/a',
        signalDeltaAssigned: false
      }]
    };
    expect(validateContract(bad).issues.map((i) => i.code)).toContain('LEAKY_EVIDENCE_SOURCE');
  });
});

describe('AI proposals never auto-approve', () => {
  it('createAiProposal is always unapproved; AI approval does not mutate roles', () => {
    const pr = createAiProposal('p1', 'role', 'temp is MEASUREMENT', 'name looks sensor-like', 'temp');
    expect(pr.approvedByHuman).toBe(false);
    let c = createRawContract({ id: 'ai', source: 'a.csv', versionOrHash: 'h', provenanceNote: 'n' });
    c = attachAiProposal(c, pr);
    expect(c.aiProposals[0]!.approvedByHuman).toBe(false);
    c = humanApproveAiProposal(c, 'p1', BY);
    expect(c.aiProposals[0]!.approvedByHuman).toBe(true);
    expect(c.roles).toEqual([]);
  });
});

describe('profiler is factual only', () => {
  it('detects monotonic chronology candidates without meaning', () => {
    const rows = [
      { step: 1, unit: 'A', v: 1.0, mode: 'C' },
      { step: 2, unit: 'A', v: 1.1, mode: 'D' },
      { step: 3, unit: 'B', v: 0.9, mode: 'C' },
      { step: 4, unit: 'B', v: 0.8, mode: 'R' }
    ];
    const pr = profileRows(rows);
    expect(pr.rowCount).toBe(4);
    const step = pr.fields.find((f) => f.name === 'step')!;
    expect(step.candidateChronology).toBe(true);
    expect(step.monotonic).toBe('non-decreasing');
    expect(JSON.stringify(pr)).not.toMatch(/degrad/i);
  });

  it('multiple systems appear as entity-id candidates', () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({
      id: i < 10 ? 'S1' : 'S2',
      t: i,
      x: i * 0.1
    }));
    const pr = profileRows(rows);
    const idf = pr.fields.find((f) => f.name === 'id')!;
    expect(idf.candidateEntityId || idf.regimeLike).toBe(true);
    expect(idf.unique).toBe(2);
  });
});

describe('full happy path to IMPLEMENTED', () => {
  it('walks the lifecycle without inventing deltas', () => {
    let c = createRawContract({
      id: 'machine-trial',
      source: 'trial.csv',
      versionOrHash: 'abc',
      provenanceNote: 'synthetic'
    });
    expect(canRunPENOCH(c.state)).toBe(false);
    c = markProfiled(c, BY, NOW);
    c = applyMapping(
      c,
      { mode: 'column', systemField: 'machine_id', constantSystemId: null, multiSystem: true },
      baseChronology(),
      baseRoles(),
      BY,
      NOW
    );
    c = applyCharacterization(
      c,
      [{ pattern: 'sustained_increase', fields: ['temp'], note: 'temp rises over t' }],
      {
        futureInformationRisk: false,
        targetLeakage: true,
        targetLeakageNote: 'future_rul held out',
        evaluationProtocolLeakage: true,
        evaluationProtocolNote: 'failure_label held out',
        ageTimeProxyRisk: false,
        regimeProxyRisk: false,
        derivedVariableLeakage: false
      },
      [{ id: 'ambient_env', kind: 'environmental', fieldRef: 'ambient', note: 'shared ambient' }],
      BY,
      NOW
    );
    c = proposeEvidence(
      c,
      [{
        id: 'temp_trend',
        sourceVariables: ['temp'],
        behavior: 'sustained_increase',
        measurementNote: 'temp residual vs baseline',
        domainInterpretation: 'proposed thermal deterioration',
        structuralImpact: 'negative tendency (delta TBD experimental)',
        signalDeltaAssigned: false
      }],
      BY,
      NOW
    );
    expect(canRunPENOCH(c.state)).toBe(false);
    c = humanApprove(c, approvals(), BY, NOW);
    c = finalizeAdapterSpec(
      c,
      {
        adapterVersion: 'machine-trial-v1',
        baselineStrategy: 'first 5 cycles per system',
        checkpointRule: 'integer t; rows with t <= checkpoint',
        systemRule: 'column machine_id',
        regimeConditioning: 'mode cells',
        persistenceRecoverySemantics: 'multi-day persistence required',
        provenanceRequirement: 'every observation carries source row ids',
        unresolvedQuestions: ['notes field meaning']
      },
      BY,
      NOW
    );
    expect(c.state).toBe('ADAPTER_SPEC_READY');
    expect(canRunPENOCH(c.state)).toBe(false);
    c = markImplemented(c, BY, NOW);
    expect(canRunPENOCH(c.state)).toBe(true);
    expect(c.adapterSpec!.evidenceFamilyIds).toEqual(['temp_trend']);
    expect(c.evidenceFamilies[0]!.signalDeltaAssigned).toBe(false);
  });
});

describe('Visual Lab manifest compatibility', () => {
  it('existing manifest validation still works and seeds a contract', () => {
    const draft = manifestFromDraft(
      {
        id: 'machine-trial-01',
        name: 'Machine Trial 01',
        format: 'csv',
        sourcePath: 'DATA_X/trial.csv',
        systemField: 'machine_id',
        timeField: 'timestamp',
        timeUnit: 'integer-sequence',
        measurements: ['temperature', 'pressure'],
        conditions: ['load'],
        evaluationOnly: ['failure_state'],
        createdBy: 'tester'
      },
      NOW
    );
    expect(validateManifest(draft).ok).toBe(true);
    expect(draft.adapterStatus).toBe('UNMAPPED');
    const contract = adaptationFromManifest(draft, 'hash-1', BY, NOW);
    expect(contract.state).toBe('MAPPED');
    expect(contract.roles.find((r) => r.field === 'failure_state')?.role).toBe('EVALUATION_ONLY');
    expect(contract.roles.find((r) => r.field === 'temperature')?.role).toBe('MEASUREMENT');
    const withExtra = addUnresolvedFromProfile(contract, ['temperature', 'pressure', 'mystery']);
    expect(withExtra.roles.find((r) => r.field === 'mystery')?.role).toBe('UNRESOLVED');
  });

  it('constant-identity manifest seeds multiSystem=false', () => {
    const m: DatasetManifest = {
      id: 'single-cell',
      name: 'Single',
      format: 'csv',
      sourcePath: 'x.csv',
      systemField: '',
      systemIdentity: 'constant',
      constantSystemId: 'battery-rw9',
      timeField: 'cycle',
      timeUnit: 'integer-sequence',
      measurements: ['voltage'],
      conditions: [],
      evaluationOnly: [],
      adapterStatus: 'UNMAPPED',
      adapterId: null,
      createdAt: NOW,
      createdBy: 'tester'
    };
    expect(validateManifest(m).ok).toBe(true);
    const c = adaptationFromManifest(m, 'h', BY, NOW);
    expect(c.systemIdentity.mode).toBe('constant');
    expect(c.systemIdentity.multiSystem).toBe(false);
  });
});

describe('core freeze during adaptation v1', () => {
  it('src/penoch matches post-integrity baseline', () => {
    const manifest = join(process.cwd(), 'artifacts', 'penoch-core-hashes-post-integrity.txt');
    const expected = new Map<string, string>();
    for (const line of readFileSync(manifest, 'utf8').split(/\r?\n/)) {
      const m = /^([0-9a-f]{64})\s+(.+)$/.exec(line.trim());
      if (m) expected.set(m[2]!.trim().replace(/\\/g, '/').toLowerCase(), m[1]!);
    }
    const files = walk(join(process.cwd(), 'src', 'penoch'));
    expect(files.length).toBe(expected.size);
    const bad: string[] = [];
    for (const abs of files) {
      const rel = abs.substring(process.cwd().length + 1).replace(/\\/g, '/').toLowerCase();
      const got = createHash('sha256').update(readFileSync(abs)).digest('hex');
      if (expected.get(rel) !== got) bad.push(rel);
    }
    expect(bad).toEqual([]);
  });
});
