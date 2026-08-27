/**
 * Provisional ingest: unseen CSV without prior identity/chronology knowledge.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createStore } from '../../visual-console/server/store.js';
import { createUserBridge } from '../../visual-console/server/bridge/user.js';
import {
  isManifestMappingComplete,
  manifestFromDraft,
  mappingReadinessIssues,
  validateManifest,
  applyManifestMapping
} from '../../visual-console/server/manifest.js';
import {
  ensureContract,
  resetAdaptationContract,
  setRoles,
  advanceCharacterization,
  advanceEvidenceProposed,
  approveContract,
  readyAdapterSpec
} from '../../visual-console/server/adaptation.js';
import { canRunPENOCH } from '../../src/adaptation/index.js';

const NOW = '2026-08-27T20:00:00.000Z';
const ACTOR = 'lab-tester';

/** Completely unfamiliar: no system-id column, opaque field names, no prior mapping. */
function writeUnfamiliarCsv(dir: string): string {
  const path = join(dir, 'unfamiliar-widget.csv');
  writeFileSync(
    path,
    [
      'tick,alpha,beta,gamma,omega',
      '1,0.1,10,x,100',
      '2,0.2,11,x,99',
      '3,0.15,12,y,98',
      '4,0.3,9,y,95'
    ].join('\n'),
    'utf8'
  );
  return path;
}

describe('provisional ingest without prior knowledge', () => {
  let root: string;
  let csvPath: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'prov-ingest-'));
    csvPath = writeUnfamiliarCsv(root);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('upload succeeds → dataset opens → fields UNRESOLVED → PENOCH blocked → human maps → contract advances', () => {
    const store = createStore(root);

    // 1. Upload / provisional ingest (no system id, no chronology, no measurements)
    const draft = manifestFromDraft(
      {
        id: 'unfamiliar-widget',
        name: 'Unfamiliar Widget',
        format: 'csv',
        sourcePath: csvPath,
        provisional: true,
        createdBy: ACTOR
      },
      NOW
    );
    const uploadValidation = validateManifest(draft);
    expect(uploadValidation.ok).toBe(true);
    expect(draft.provisional).toBe(true);
    expect(draft.systemField).toBe('');
    expect(draft.timeField).toBe('');
    expect(draft.measurements).toEqual([]);
    expect(isManifestMappingComplete(draft)).toBe(false);
    expect(mappingReadinessIssues(draft).map((i) => i.code)).toEqual(
      expect.arrayContaining(['MISSING_SYSTEM_FIELD', 'MISSING_TIME_FIELD', 'EMPTY_FIELD_LIST'])
    );

    store.writeManifest(draft);

    // 2. Dataset opens (inspect/summary does not throw)
    const bridge = createUserBridge(draft);
    const summary = bridge.summary;
    expect(summary.id).toBe('unfamiliar-widget');
    expect(summary.adapterStatus).toBe('UNMAPPED');
    expect(summary.pipelines).toEqual([]);
    const inspection = bridge.inspect();
    expect(inspection.systems.length).toBeGreaterThanOrEqual(1);

    // 3. Adaptation seed: PROFILED, all fields UNRESOLVED
    const view0 = ensureContract(store, 'unfamiliar-widget', ACTOR, NOW);
    expect(view0.state).toBe('PROFILED');
    expect(view0.canRunPENOCH).toBe(false);
    expect(view0.adapterSpecReady).toBe(false);
    expect(canRunPENOCH(view0.state)).toBe(false);
    for (const r of view0.roles) {
      expect(r.role).toBe('UNRESOLVED');
    }
    expect(view0.leakageFlags.unresolved.length).toBeGreaterThanOrEqual(5);

    // 4. PENOCH run blocked (no pipelines on UNMAPPED bridge)
    expect(bridge.pipeline('anything')).toBeNull();

    // 5. Human resolves identity/chronology/roles in Adaptation
    //    constant system (no id column) + tick as chronology + alpha/beta measurements
    const mapped = applyManifestMapping(draft, {
      systemIdentity: 'constant',
      constantSystemId: 'widget-1',
      timeField: 'tick',
      timeUnit: 'integer-sequence',
      measurements: ['alpha', 'beta'],
      conditions: ['gamma'],
      evaluationOnly: ['omega']
    });
    const complete = isManifestMappingComplete(mapped);
    expect(complete).toBe(true);
    const next = { ...mapped, provisional: false };
    expect(validateManifest(next).ok).toBe(true);
    store.writeManifest(next);
    resetAdaptationContract(store, 'unfamiliar-widget');

    const view1 = ensureContract(store, 'unfamiliar-widget', ACTOR, NOW);
    expect(view1.state).toBe('MAPPED');
    const roles = Object.fromEntries(view1.roles.map((r) => [r.field, r.role]));
    expect(roles.tick).toBe('CHRONOLOGY');
    expect(roles.alpha).toBe('MEASUREMENT');
    expect(roles.beta).toBe('MEASUREMENT');
    expect(roles.gamma).toBe('REGIME');
    expect(roles.omega).toBe('EVALUATION_ONLY');

    // Still cannot run PENOCH until IMPLEMENTED (adapter authoring)
    expect(view1.canRunPENOCH).toBe(false);

    // 6. Contract can advance through human gates to ADAPTER_SPEC_READY
    setRoles(store, 'unfamiliar-widget', view1.roles.map((r) => ({ field: r.field, role: r.role, rationale: r.rationale })));
    advanceCharacterization(store, 'unfamiliar-widget', ACTOR, NOW);
    advanceEvidenceProposed(store, 'unfamiliar-widget', ACTOR, NOW);
    approveContract(store, 'unfamiliar-widget', ACTOR, NOW);
    const ready = readyAdapterSpec(store, 'unfamiliar-widget', ACTOR, NOW);
    expect(ready.state).toBe('ADAPTER_SPEC_READY');
    expect(ready.adapterSpecReady).toBe(true);
    expect(ready.canRunPENOCH).toBe(false);
    expect(ready.adapterSpec!.forbiddenOrEvaluationFields).toContain('omega');
    expect(ready.adapterSpec!.permittedFields).not.toContain('omega');
  });

  it('completed (non-provisional) manifests still require full mapping at validateManifest', () => {
    const m = manifestFromDraft(
      {
        id: 'complete-one',
        name: 'Complete',
        format: 'csv',
        sourcePath: csvPath,
        provisional: false,
        systemField: 'tick',
        timeField: 'tick',
        timeUnit: 'integer-sequence',
        measurements: ['alpha'],
        createdBy: ACTOR
      },
      NOW
    );
    // system equals time should still fail
    expect(validateManifest(m).ok).toBe(false);
  });
});
