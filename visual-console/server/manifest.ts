/**
 * VISUAL LAB — dataset manifest validation.
 *
 * A manifest records what a HUMAN declared about a local file. It carries no
 * inferred domain semantics: a manifest alone never makes a dataset
 * PENOCH-compatible. `adapterStatus` starts UNMAPPED and only an explicit
 * adapter assignment (which v1 does not offer for user datasets) can change it.
 *
 * Provisional manifests (ingest without mapping) may omit identity/chronology/
 * measurements. Those gaps are Adaptation readiness blockers, not upload errors.
 */
import type {
  ChronologyType,
  DatasetManifest,
  ManifestValidationIssue,
  ManifestValidationResult
} from '../shared/types.js';

export const CHRONOLOGY_TYPES: readonly ChronologyType[] = [
  'integer-sequence',
  'datetime',
  'elapsed-numeric'
];

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,63}$/;

function issue(field: string, code: string, message: string): ManifestValidationIssue {
  return { field, code, message };
}

function isProvisional(m: Record<string, unknown>): boolean {
  return m.provisional === true;
}

/**
 * Structural validation. Mapping completeness is required only for non-provisional
 * manifests (completed human mapping). Provisional ingest validates identity of the
 * record only — not system/chronology/measurement assignment.
 */
export function validateManifest(input: unknown): ManifestValidationResult {
  const issues: ManifestValidationIssue[] = [];
  if (typeof input !== 'object' || input === null) {
    return { ok: false, issues: [issue('$', 'NOT_AN_OBJECT', 'Manifest must be an object.')] };
  }
  const m = input as Record<string, unknown>;
  const provisional = isProvisional(m);

  if (typeof m.id !== 'string' || !ID_PATTERN.test(m.id)) {
    issues.push(
      issue('id', 'INVALID_ID', 'id must be lowercase kebab-case, 2-64 chars, starting alphanumeric.')
    );
  }
  if (typeof m.name !== 'string' || m.name.trim().length === 0) {
    issues.push(issue('name', 'MISSING_NAME', 'name is required and must be non-empty.'));
  }
  if (m.format !== 'csv' && m.format !== 'json') {
    issues.push(issue('format', 'INVALID_FORMAT', "format must be 'csv' or 'json'."));
  }
  if (typeof m.sourcePath !== 'string' || m.sourcePath.trim().length === 0) {
    issues.push(issue('sourcePath', 'MISSING_SOURCE_PATH', 'sourcePath is required.'));
  }
  if (
    m.systemIdentity !== undefined &&
    m.systemIdentity !== 'column' &&
    m.systemIdentity !== 'constant'
  ) {
    issues.push(
      issue(
        'systemIdentity',
        'INVALID_SYSTEM_IDENTITY',
        "systemIdentity must be 'column' or 'constant' when present."
      )
    );
  }
  const systemIdentity = m.systemIdentity === 'constant' ? 'constant' : 'column';

  if (!provisional) {
    if (systemIdentity === 'constant') {
      if (typeof m.constantSystemId !== 'string' || m.constantSystemId.trim().length === 0) {
        issues.push(
          issue(
            'constantSystemId',
            'MISSING_CONSTANT_SYSTEM_ID',
            'constantSystemId is required and must be non-empty when systemIdentity is constant.'
          )
        );
      }
    } else if (typeof m.systemField !== 'string' || m.systemField.trim().length === 0) {
      issues.push(
        issue('systemField', 'MISSING_SYSTEM_FIELD', 'systemField is required — a human must name the entity id column.')
      );
    }
    if (typeof m.timeField !== 'string' || m.timeField.trim().length === 0) {
      issues.push(
        issue('timeField', 'MISSING_TIME_FIELD', 'timeField is required — a human must name the chronology column.')
      );
    }
    if (typeof m.timeUnit !== 'string' || !CHRONOLOGY_TYPES.includes(m.timeUnit as ChronologyType)) {
      issues.push(
        issue('timeUnit', 'INVALID_TIME_UNIT', `timeUnit must be one of: ${CHRONOLOGY_TYPES.join(', ')}.`) 
      );
    }
  } else {
    // Provisional: timeUnit optional; if present must be valid or empty string.
    if (
      typeof m.timeUnit === 'string' &&
      m.timeUnit.length > 0 &&
      !CHRONOLOGY_TYPES.includes(m.timeUnit as ChronologyType)
    ) {
      issues.push(
        issue('timeUnit', 'INVALID_TIME_UNIT', `timeUnit must be one of: ${CHRONOLOGY_TYPES.join(', ')}.`) 
      );
    }
  }

  const asStringList = (v: unknown, field: string): string[] => {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) {
      issues.push(issue(field, 'INVALID_FIELD_LIST', `${field} must be an array of strings.`));
      return [];
    }
    if (!v.every((x) => typeof x === 'string')) {
      issues.push(issue(field, 'INVALID_FIELD_LIST', `${field} must be an array of strings.`));
      return [];
    }
    return v as string[];
  };

  const measurements = asStringList(m.measurements, 'measurements');
  const conditions = asStringList(m.conditions, 'conditions');
  const evaluationOnly = asStringList(m.evaluationOnly, 'evaluationOnly');

  if (!provisional && measurements.length === 0) {
    issues.push(issue('measurements', 'EMPTY_FIELD_LIST', 'At least one measurement field is required.'));
  }

  const systemField = typeof m.systemField === 'string' ? m.systemField : '';
  const timeField = typeof m.timeField === 'string' ? m.timeField : '';

  for (const name of evaluationOnly) {
    if (measurements.includes(name)) {
      issues.push(
        issue('evaluationOnly', 'EVALUATION_FIELD_ALSO_MEASUREMENT', `'${name}' cannot be both measurement and evaluation-only.`)
      );
    }
    if (conditions.includes(name)) {
      issues.push(
        issue('evaluationOnly', 'EVALUATION_FIELD_ALSO_CONDITION', `'${name}' cannot be both condition and evaluation-only.`)
      );
    }
    if (name === systemField || name === timeField) {
      issues.push(
        issue('evaluationOnly', 'EVALUATION_FIELD_IS_STRUCTURAL', `'${name}' is already the system or chronology field.`)
      );
    }
  }
  if (systemField && systemField === timeField) {
    issues.push(issue('timeField', 'SYSTEM_EQUALS_TIME', 'systemField and timeField must be different columns.'));
  }
  for (const name of measurements) {
    if (name === systemField || name === timeField) {
      issues.push(
        issue('measurements', 'MEASUREMENT_IS_STRUCTURAL', `'${name}' is already the system or chronology field.`)
      );
    }
  }

  if (m.adapterStatus !== 'UNMAPPED' && m.adapterStatus !== 'MAPPED') {
    issues.push(issue('adapterStatus', 'INVALID_ADAPTER_STATUS', "adapterStatus must be 'UNMAPPED' or 'MAPPED'."));
  }
  if (m.adapterStatus === 'MAPPED' && (typeof m.adapterId !== 'string' || m.adapterId.length === 0)) {
    issues.push(
      issue('adapterId', 'MAPPED_WITHOUT_ADAPTER', 'adapterStatus MAPPED requires a non-empty adapterId.')
    );
  }
  if (m.adapterStatus === 'UNMAPPED' && m.adapterId !== null && m.adapterId !== undefined) {
    issues.push(
      issue('adapterId', 'UNMAPPED_WITH_ADAPTER', 'adapterStatus UNMAPPED must not carry an adapterId.')
    );
  }
  if (typeof m.createdAt !== 'string' || Number.isNaN(Date.parse(m.createdAt))) {
    issues.push(issue('createdAt', 'INVALID_CREATED_AT', 'createdAt must be an ISO-8601 timestamp.'));
  }
  if (typeof m.createdBy !== 'string' || m.createdBy.trim().length === 0) {
    issues.push(issue('createdBy', 'MISSING_CREATED_BY', 'createdBy is required.'));
  }

  return { ok: issues.length === 0, issues };
}

/** Readiness issues that block Adaptation/PENOCH — not upload failures. */
export function mappingReadinessIssues(manifest: DatasetManifest): ManifestValidationIssue[] {
  // Re-run full validation as if non-provisional.
  const clone: DatasetManifest = { ...manifest, provisional: false };
  // Ensure empty timeUnit fails when non-provisional
  return validateManifest(clone).issues.filter((i) =>
    [
      'MISSING_SYSTEM_FIELD',
      'MISSING_CONSTANT_SYSTEM_ID',
      'MISSING_TIME_FIELD',
      'INVALID_TIME_UNIT',
      'EMPTY_FIELD_LIST',
      'SYSTEM_EQUALS_TIME',
      'MEASUREMENT_IS_STRUCTURAL',
      'EVALUATION_FIELD_ALSO_MEASUREMENT',
      'EVALUATION_FIELD_ALSO_CONDITION',
      'EVALUATION_FIELD_IS_STRUCTURAL'
    ].includes(i.code)
  );
}

export function isManifestMappingComplete(manifest: DatasetManifest): boolean {
  return mappingReadinessIssues(manifest).length === 0;
}

export interface ManifestDraft {
  readonly id?: unknown;
  readonly name?: unknown;
  readonly format?: unknown;
  readonly sourcePath?: unknown;
  readonly systemField?: unknown;
  readonly systemIdentity?: unknown;
  readonly constantSystemId?: unknown;
  readonly timeField?: unknown;
  readonly timeUnit?: unknown;
  readonly measurements?: unknown;
  readonly conditions?: unknown;
  readonly evaluationOnly?: unknown;
  readonly createdBy?: unknown;
  readonly provisional?: unknown;
}

/**
 * Normalizes a human-supplied draft into a full manifest. adapterStatus is
 * ALWAYS forced to UNMAPPED. When provisional=true, identity/chronology/roles
 * may be empty — Adaptation must complete them before readiness.
 */
export function manifestFromDraft(draft: ManifestDraft, now: string): DatasetManifest {
  const strArray = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  const provisional = draft.provisional === true;
  const systemIdentity =
    draft.systemIdentity === 'constant' ? 'constant' : provisional ? 'column' : 'column';
  const timeUnitRaw = typeof draft.timeUnit === 'string' ? draft.timeUnit : '';
  return {
    id: typeof draft.id === 'string' ? draft.id.trim() : '',
    name: typeof draft.name === 'string' ? draft.name.trim() : '',
    format: draft.format === 'json' ? 'json' : 'csv',
    sourcePath: typeof draft.sourcePath === 'string' ? draft.sourcePath : '',
    systemField: systemIdentity === 'constant' ? '' : typeof draft.systemField === 'string' ? draft.systemField : '',
    systemIdentity,
    constantSystemId:
      systemIdentity === 'constant'
        ? typeof draft.constantSystemId === 'string'
          ? draft.constantSystemId.trim()
          : ''
        : null,
    timeField: typeof draft.timeField === 'string' ? draft.timeField : '',
    timeUnit: (timeUnitRaw || (provisional ? 'integer-sequence' : '')) as ChronologyType,
    measurements: strArray(draft.measurements),
    conditions: strArray(draft.conditions),
    evaluationOnly: strArray(draft.evaluationOnly),
    adapterStatus: 'UNMAPPED',
    adapterId: null,
    createdAt: now,
    createdBy:
      typeof draft.createdBy === 'string' && draft.createdBy.trim().length > 0
        ? draft.createdBy.trim()
        : 'local-lab-user',
    provisional: provisional ? true : undefined
  };
}

/** Apply human mapping from Adaptation onto an existing (often provisional) manifest. */
export function applyManifestMapping(
  existing: DatasetManifest,
  patch: {
    readonly systemIdentity?: 'column' | 'constant';
    readonly systemField?: string;
    readonly constantSystemId?: string | null;
    readonly timeField?: string;
    readonly timeUnit?: ChronologyType;
    readonly measurements?: readonly string[];
    readonly conditions?: readonly string[];
    readonly evaluationOnly?: readonly string[];
  }
): DatasetManifest {
  const systemIdentity = patch.systemIdentity ?? existing.systemIdentity ?? 'column';
  return {
    ...existing,
    systemIdentity,
    systemField:
      systemIdentity === 'constant'
        ? ''
        : patch.systemField !== undefined
          ? patch.systemField
          : existing.systemField,
    constantSystemId:
      systemIdentity === 'constant'
        ? patch.constantSystemId !== undefined
          ? patch.constantSystemId
          : existing.constantSystemId ?? ''
        : null,
    timeField: patch.timeField !== undefined ? patch.timeField : existing.timeField,
    timeUnit: patch.timeUnit !== undefined ? patch.timeUnit : existing.timeUnit,
    measurements: patch.measurements !== undefined ? [...patch.measurements] : [...existing.measurements],
    conditions: patch.conditions !== undefined ? [...patch.conditions] : [...existing.conditions],
    evaluationOnly:
      patch.evaluationOnly !== undefined ? [...patch.evaluationOnly] : [...existing.evaluationOnly],
    // Mapping applied — no longer provisional once mapping is complete (caller may clear).
    provisional: existing.provisional
  };
}
