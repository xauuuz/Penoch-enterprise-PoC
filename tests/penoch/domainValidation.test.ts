import { describe, it, expect } from 'vitest';
import { validateDomainModel } from '../../src/penoch/domain/validate.js';
import { prepareDomain } from '../../src/penoch/domain/prepare.js';
import { TEST_DOMAIN } from '../../domains/test/test-domain.js';

/**
 * DOMAIN VALIDATION (spec §34 tests 1–7, §26).
 * Fail loudly; never silently repair malformed models.
 */

function cloneWith(mutate: (draft: Record<string, unknown>) => void): unknown {
  const draft = structuredClone(TEST_DOMAIN) as unknown as Record<string, unknown>;
  mutate(draft);
  return draft;
}

describe('domain validation', () => {
  it('#1 accepts the valid synthetic domain', () => {
    const result = validateDomainModel(TEST_DOMAIN);
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);

    const prepared = prepareDomain(TEST_DOMAIN);
    expect(prepared.ok).toBe(true);
  });

  it('#2 rejects duplicate IDs (signals)', () => {
    const model = cloneWith((d) => {
      (d['signals'] as unknown[]).push(structuredClone((d['signals'] as unknown[])[0]));
    });
    const result = validateDomainModel(model);
    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.code === 'DUPLICATE_ID' && e.path === '$.signals')).toBe(true);
  });

  it('#3 rejects missing provenance — a naked number is not a ModelParameter', () => {
    // The canonical spec §11 violation: naked `delta: -4`.
    const model = cloneWith((d) => {
      const obsTypes = d['observationTypes'] as Array<Record<string, unknown>>;
      (obsTypes[0]['impacts'] as Array<Record<string, unknown>>)[0]['delta'] = -4;
    });
    const result = validateDomainModel(model);
    expect(result.ok).toBe(false);
    expect(
      result.errors.some(
        (e) => e.code === 'PARAM_NOT_OBJECT' && e.message.includes('NAKED NUMBER REJECTED')
      )
    ).toBe(true);

    // Empty basis is equally rejected.
    const model2 = cloneWith((d) => {
      const obsTypes = d['observationTypes'] as Array<Record<string, unknown>>;
      const delta = (obsTypes[0]['impacts'] as Array<Record<string, unknown>>)[0]['delta'] as Record<string, unknown>;
      delta['basis'] = '   ';
    });
    expect(validateDomainModel(model2).errors.some((e) => e.code === 'PARAM_MISSING_BASIS')).toBe(true);
  });

  it('#4 rejects unknown signal references in impacts and metric inputs', () => {
    const badImpact = cloneWith((d) => {
      const obsTypes = d['observationTypes'] as Array<Record<string, unknown>>;
      (obsTypes[0]['impacts'] as Array<Record<string, unknown>>)[0]['signalId'] = 'ghost_signal';
    });
    expect(
      validateDomainModel(badImpact).errors.some((e) => e.code === 'UNKNOWN_SIGNAL_REFERENCE')
    ).toBe(true);

    const badMetric = cloneWith((d) => {
      const metrics = d['metrics'] as Array<Record<string, unknown>>;
      (metrics[0]['inputs'] as Array<Record<string, unknown>>)[0]['signalId'] = 'ghost_signal';
    });
    expect(
      validateDomainModel(badMetric).errors.some((e) => e.code === 'UNKNOWN_SIGNAL_REFERENCE')
    ).toBe(true);
  });

  it('#5 rejects baselines outside signal bounds', () => {
    const above = cloneWith((d) => {
      const signals = d['signals'] as Array<Record<string, unknown>>;
      ((signals[0]['baseline'] as Record<string, unknown>)['value'] as number) = 101;
    });
    expect(validateDomainModel(above).errors.some((e) => e.code === 'BASELINE_OUT_OF_BOUNDS')).toBe(true);

    const below = cloneWith((d) => {
      const signals = d['signals'] as Array<Record<string, unknown>>;
      ((signals[0]['baseline'] as Record<string, unknown>)['value'] as number) = -1;
    });
    expect(validateDomainModel(below).errors.some((e) => e.code === 'BASELINE_OUT_OF_BOUNDS')).toBe(true);
  });

  it('#6 rejects impossible bounds (minimum > maximum)', () => {
    const model = cloneWith((d) => {
      const signals = d['signals'] as Array<Record<string, unknown>>;
      ((signals[0]['minimum'] as Record<string, unknown>)['value'] as number) = 100;
      ((signals[0]['maximum'] as Record<string, unknown>)['value'] as number) = 0;
    });
    expect(validateDomainModel(model).errors.some((e) => e.code === 'BOUNDS_INVERTED')).toBe(true);
  });

  it('#7 rejects invalid phase rules (unknown target, bad operator, ambiguous priority)', () => {
    const unknownTarget = cloneWith((d) => {
      const phases = d['phases'] as Array<Record<string, unknown>>;
      const nominal = phases.find((p) => p['id'] === 'nominal')!;
      ((nominal['conditions'] as Record<string, unknown>)['targetId'] as string) = undefined as never;
      (nominal['conditions'] as Record<string, unknown>)['targetId'] = 'ghost_metric';
    });
    expect(
      validateDomainModel(unknownTarget).errors.some((e) => e.code === 'CONDITION_UNKNOWN_METRIC')
    ).toBe(true);

    const badOperator = cloneWith((d) => {
      const phases = d['phases'] as Array<Record<string, unknown>>;
      const nominal = phases.find((p) => p['id'] === 'nominal')!;
      (nominal['conditions'] as Record<string, unknown>)['operator'] = '~=';
    });
    expect(
      validateDomainModel(badOperator).errors.some((e) => e.code === 'CONDITION_BAD_OPERATOR')
    ).toBe(true);

    const ambiguous = cloneWith((d) => {
      const phases = d['phases'] as Array<Record<string, unknown>>;
      const nominal = phases.find((p) => p['id'] === 'nominal')!;
      const stressed = phases.find((p) => p['id'] === 'stressed')!;
      nominal['priority'] = stressed['priority']; // (20,20) duplicates (20,20)
      nominal['tieBreaker'] = stressed['tieBreaker'];
    });
    expect(
      validateDomainModel(ambiguous).errors.some((e) => e.code === 'AMBIGUOUS_PHASE_PRIORITY')
    ).toBe(true);
  });
});
