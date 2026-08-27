/**
 * VISUAL LAB — dataset manifest validation + chronology mapping + ground-truth
 * separation at the manifest layer.
 */
import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CHRONOLOGY_TYPES, manifestFromDraft, validateManifest } from '../../visual-console/server/manifest.js';
import { profileFields, profileFile, parseCsvRows, splitCsvLine } from '../../visual-console/server/profile.js';
import { createUserBridge } from '../../visual-console/server/bridge/user.js';
import type { DatasetManifest } from '../../visual-console/shared/types.js';

const NOW = '2026-03-01T00:00:00.000Z';

function baseManifest(overrides: Partial<DatasetManifest> = {}): DatasetManifest {
  return {
    id: 'machine-trial-01',
    name: 'Machine Trial 01',
    format: 'csv',
    sourcePath: 'DATA_X/trial.csv',
    systemField: 'machine_id',
    timeField: 'timestamp',
    timeUnit: 'integer-sequence',
    measurements: ['temperature', 'pressure', 'vibration'],
    conditions: [],
    evaluationOnly: ['failure_state'],
    adapterStatus: 'UNMAPPED',
    adapterId: null,
    createdAt: NOW,
    createdBy: 'tester',
    ...overrides
  };
}

const codes = (m: unknown): string[] => validateManifest(m).issues.map((i) => i.code);

describe('manifest validation', () => {
  it('accepts a well-formed manifest', () => {
    const result = validateManifest(baseManifest());
    expect(result.issues).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it('rejects a non-object', () => {
    expect(codes('nope')).toContain('NOT_AN_OBJECT');
    expect(codes(null)).toContain('NOT_AN_OBJECT');
  });

  it('rejects malformed ids', () => {
    for (const id of ['', 'A', 'Has Spaces', 'UPPER', '-leading', 'x'.repeat(65)]) {
      expect(codes(baseManifest({ id: id as string }))).toContain('INVALID_ID');
    }
  });

  it('requires a name, source path, system field and time field (non-provisional)', () => {
    expect(codes(baseManifest({ name: '  ' }))).toContain('MISSING_NAME');
    expect(codes(baseManifest({ sourcePath: '' }))).toContain('MISSING_SOURCE_PATH');
    expect(codes(baseManifest({ systemField: '' }))).toContain('MISSING_SYSTEM_FIELD');
    expect(codes(baseManifest({ timeField: '' }))).toContain('MISSING_TIME_FIELD');
  });

  it('allows provisional ingest without system/time/measurements', () => {
    const m = baseManifest({
      provisional: true,
      systemField: '',
      timeField: '',
      measurements: [],
      timeUnit: 'integer-sequence'
    });
    const result = validateManifest(m);
    expect(result.ok).toBe(true);
    expect(codes(m)).not.toContain('MISSING_SYSTEM_FIELD');
    expect(codes(m)).not.toContain('MISSING_TIME_FIELD');
    expect(codes(m)).not.toContain('EMPTY_FIELD_LIST');
  });

  it('accepts exactly the three declared chronology types and no others', () => {
    for (const unit of CHRONOLOGY_TYPES) {
      expect(codes(baseManifest({ timeUnit: unit }))).not.toContain('INVALID_TIME_UNIT');
    }
    expect(codes(baseManifest({ timeUnit: 'seconds' as never }))).toContain('INVALID_TIME_UNIT');
  });

  it('requires at least one measurement', () => {
    expect(codes(baseManifest({ measurements: [] }))).toContain('EMPTY_FIELD_LIST');
  });

  it('rejects a non-string field list', () => {
    expect(codes(baseManifest({ measurements: [1, 2] as never }))).toContain('INVALID_FIELD_LIST');
  });

  it('rejects the same column as both system and chronology', () => {
    expect(codes(baseManifest({ systemField: 'x', timeField: 'x' }))).toContain('SYSTEM_EQUALS_TIME');
  });

  it('rejects a measurement that is also the system or chronology field', () => {
    expect(codes(baseManifest({ measurements: ['machine_id'] }))).toContain('MEASUREMENT_IS_STRUCTURAL');
    expect(codes(baseManifest({ measurements: ['timestamp'] }))).toContain('MEASUREMENT_IS_STRUCTURAL');
  });

  it('rejects unmapped datasets that carry an adapter id', () => {
    expect(codes(baseManifest({ adapterId: 'milling' }))).toContain('UNMAPPED_WITH_ADAPTER');
  });

  it('rejects mapped datasets with no adapter id', () => {
    expect(codes(baseManifest({ adapterStatus: 'MAPPED', adapterId: null }))).toContain(
      'MAPPED_WITHOUT_ADAPTER'
    );
  });

  it('rejects an invalid adapter status', () => {
    expect(codes(baseManifest({ adapterStatus: 'READY' as never }))).toContain('INVALID_ADAPTER_STATUS');
  });

  it('requires a parseable createdAt and a createdBy', () => {
    expect(codes(baseManifest({ createdAt: 'yesterday' }))).toContain('INVALID_CREATED_AT');
    expect(codes(baseManifest({ createdBy: '' }))).toContain('MISSING_CREATED_BY');
  });
});

describe('ground-truth separation (manifest layer)', () => {
  it('refuses a field declared evaluation-only AND as a measurement', () => {
    const issues = codes(
      baseManifest({ measurements: ['temperature', 'failure_state'], evaluationOnly: ['failure_state'] })
    );
    expect(issues).toContain('EVALUATION_FIELD_ALSO_MEASUREMENT');
  });

  it('refuses a field declared evaluation-only AND as a condition', () => {
    const issues = codes(baseManifest({ conditions: ['failure_state'], evaluationOnly: ['failure_state'] }));
    expect(issues).toContain('EVALUATION_FIELD_ALSO_CONDITION');
  });

  it('refuses the system or chronology field as evaluation-only', () => {
    expect(codes(baseManifest({ evaluationOnly: ['machine_id'] }))).toContain(
      'EVALUATION_FIELD_IS_STRUCTURAL'
    );
    expect(codes(baseManifest({ evaluationOnly: ['timestamp'] }))).toContain(
      'EVALUATION_FIELD_IS_STRUCTURAL'
    );
  });
});

describe('manifestFromDraft', () => {
  it('always forces adapterStatus UNMAPPED regardless of what the client sends', () => {
    const m = manifestFromDraft(
      { ...baseManifest(), adapterStatus: 'MAPPED', adapterId: 'milling' } as never,
      NOW
    );
    expect(m.adapterStatus).toBe('UNMAPPED');
    expect(m.adapterId).toBeNull();
  });

  it('stamps the supplied clock, never a live one', () => {
    expect(manifestFromDraft({ id: 'x-1' }, NOW).createdAt).toBe(NOW);
  });

  it('falls back to a named local actor rather than an empty attribution', () => {
    expect(manifestFromDraft({ createdBy: '   ' }, NOW).createdBy).toBe('local-lab-user');
  });
});

// ── Profiling / chronology mapping ─────────────────────────────────────────

describe('file profiling and chronology candidates', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orsyn-lab-profile-'));

  function write(name: string, text: string): string {
    const path = join(dir, name);
    writeFileSync(path, text, 'utf8');
    return path;
  }

  it('splits quoted CSV fields including escaped quotes', () => {
    expect(splitCsvLine('a,"b,c","he said ""hi""",d', ',')).toEqual(['a', 'b,c', 'he said "hi"', 'd']);
  });

  it('detects a non-comma delimiter from the header', () => {
    const { rows } = parseCsvRows('id;t;v\n1;1;9\n1;2;8\n');
    expect(rows[0]).toEqual({ id: '1', t: '1', v: '9' });
  });

  it('flags a monotone integer column as a chronology candidate', () => {
    const fields = profileFields([{ t: 1 }, { t: 2 }, { t: 3 }, { t: 4 }]);
    expect(fields[0]!.potentialChronology).toBe(true);
    expect(fields[0]!.chronologyHint).toContain('non-decreasing integers');
  });

  it('flags a per-entity counter that resets as a chronology candidate', () => {
    const rows = [
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((t) => ({ id: 'A', t })),
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((t) => ({ id: 'B', t }))
    ];
    const t = profileFields(rows).find((f) => f.name === 't')!;
    expect(t.potentialChronology).toBe(true);
    expect(t.chronologyHint).toContain('resets 1 time(s)');
  });

  it('flags parseable date strings as a chronology candidate', () => {
    const fields = profileFields([{ d: '2026-01-01' }, { d: '2026-01-02' }, { d: '2026-01-03' }]);
    expect(fields[0]!.potentialChronology).toBe(true);
    expect(fields[0]!.chronologyHint).toContain('date/time');
  });

  it('does not flag a measurement column as chronology', () => {
    const fields = profileFields([{ v: 4.2 }, { v: 1.1 }, { v: 9.9 }, { v: 0.3 }]);
    expect(fields[0]!.potentialChronology).toBe(false);
  });

  it('counts missing values including NA / blank / null markers', () => {
    const fields = profileFields([{ v: '1' }, { v: '' }, { v: 'NA' }, { v: 'null' }, { v: '5' }]);
    expect(fields[0]!.missing).toBe(3);
    expect(fields[0]!.min).toBe(1);
    expect(fields[0]!.max).toBe(5);
  });

  it('profiles a real CSV file end to end', () => {
    const path = write(
      'trial.csv',
      'machine_id,timestamp,temperature,failure_state\nM1,1,60.1,OK\nM1,2,60.4,OK\nM2,1,59.8,OK\nM2,2,61.2,FAIL\n'
    );
    const profile = profileFile(path);
    expect(profile.format).toBe('csv');
    expect(profile.rowCount).toBe(4);
    expect(profile.fields.map((f) => f.name)).toEqual([
      'machine_id',
      'timestamp',
      'temperature',
      'failure_state'
    ]);
  });

  it('profiles a JSON record array', () => {
    const path = write('trial.json', JSON.stringify([{ a: 1, b: 'x' }, { a: 2, b: 'y' }]));
    const profile = profileFile(path);
    expect(profile.format).toBe('json');
    expect(profile.rowCount).toBe(2);
  });

  it('refuses an unsupported extension', () => {
    const path = write('trial.mat', 'binary');
    expect(() => profileFile(path)).toThrow(/Unsupported extension/);
  });
});

// ── Ground-truth separation on the user-dataset bridge ─────────────────────

describe('ground-truth separation (user dataset bridge)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'orsyn-lab-user-'));
  const csv = join(dir, 'trial.csv');
  writeFileSync(
    csv,
    'machine_id,timestamp,temperature,failure_state\n' +
      'M1,1,60.1,OK\nM1,2,60.4,OK\nM1,3,63.9,FAIL\nM2,1,59.8,OK\nM2,2,61.2,OK\n',
    'utf8'
  );
  const manifest = baseManifest({ sourcePath: csv, measurements: ['temperature'] });
  const bridge = createUserBridge(manifest);

  it('never plots an evaluation-only field on the raw series', () => {
    const series = bridge.rawSeries('M1');
    expect(series.series.map((s) => s.name)).toEqual(['temperature']);
    expect(JSON.stringify(series)).not.toContain('failure_state');
    expect(JSON.stringify(series)).not.toContain('FAIL');
  });

  it('lists the evaluation field on the inspection but withholds its values', () => {
    const inspection = bridge.inspect();
    const gt = inspection.variables.find((v) => v.name === 'failure_state')!;
    expect(gt.role).toBe('evaluation');
    expect(gt.sampleValues).toEqual([]);
    expect(gt.min).toBeNull();
    expect(gt.max).toBeNull();
    expect(JSON.stringify(inspection)).not.toContain('FAIL');
  });

  it('emits evaluation values only from evaluation()', () => {
    const evaluation = bridge.evaluation('M1');
    expect(evaluation.available).toBe(true);
    expect(evaluation.banner).toContain('EVALUATION ONLY');
    expect(evaluation.fields[0]!.name).toBe('failure_state');
  });

  it('reports chronology ordering per entity group', () => {
    expect(bridge.summary.chronologyStatus).toContain('Non-decreasing within all 2');
  });

  it('lists one system per distinct entity id', () => {
    expect(bridge.listSystems().map((s) => s.id)).toEqual(['M1', 'M2']);
  });
});

// ── Constant system identity ────────────────────────────────────────────────

describe('constant system identity', () => {
  it('existing column-based identity still validates and behaves as before', () => {
    const manifest = baseManifest();
    expect(manifest.systemIdentity).toBeUndefined();
    const result = validateManifest(manifest);
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it('accepts a manifest declaring a constant system id', () => {
    const manifest = baseManifest({
      systemField: '',
      systemIdentity: 'constant',
      constantSystemId: 'battery-rw9'
    });
    const result = validateManifest(manifest);
    expect(result.ok).toBe(true);
    expect(result.issues).toEqual([]);
  });

  it('rejects a missing identity in either mode', () => {
    expect(codes(baseManifest({ systemField: '' }))).toContain('MISSING_SYSTEM_FIELD');
    expect(
      codes(baseManifest({ systemField: '', systemIdentity: 'constant', constantSystemId: '' }))
    ).toContain('MISSING_CONSTANT_SYSTEM_ID');
    expect(
      codes(baseManifest({ systemField: '', systemIdentity: 'constant', constantSystemId: '   ' }))
    ).toContain('MISSING_CONSTANT_SYSTEM_ID');
  });

  it('manifestFromDraft populates systemIdentity/constantSystemId and forces an empty systemField', () => {
    const manifest = manifestFromDraft(
      {
        id: 'single-battery',
        name: 'Single Battery',
        format: 'csv',
        sourcePath: 'DATA_X/battery.csv',
        systemIdentity: 'constant',
        constantSystemId: '  battery-rw9  ',
        timeField: 'cycle',
        timeUnit: 'integer-sequence',
        measurements: ['voltage'],
        createdBy: 'tester'
      },
      NOW
    );
    expect(manifest.systemIdentity).toBe('constant');
    expect(manifest.constantSystemId).toBe('battery-rw9');
    expect(manifest.systemField).toBe('');
    expect(validateManifest(manifest).ok).toBe(true);
  });

  it('resolves every row of a constant-id dataset to the same single system', () => {
    const dir = mkdtempSync(join(tmpdir(), 'orsyn-lab-constant-'));
    const csv = join(dir, 'battery.csv');
    writeFileSync(csv, 'cycle,voltage\n1,3.7\n2,3.6\n3,3.5\n', 'utf8');
    const manifest = baseManifest({
      sourcePath: csv,
      systemField: '',
      systemIdentity: 'constant',
      constantSystemId: 'battery-rw9',
      timeField: 'cycle',
      measurements: ['voltage'],
      evaluationOnly: []
    });
    const bridge = createUserBridge(manifest);
    const systems = bridge.listSystems();
    expect(systems).toHaveLength(1);
    expect(systems[0]!.id).toBe('battery-rw9');
    expect(systems[0]!.sampleCount).toBe(3);
    expect(bridge.summary.systemCount).toBe(1);
    expect(bridge.rawSeries('battery-rw9').series[0]!.points).toHaveLength(3);
  });
});
