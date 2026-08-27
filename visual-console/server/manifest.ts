/**
 * VISUAL LAB — dataset manifest validation.
 *
 * A manifest records what a HUMAN declared about a local file. It carries no
 * inferred domain semantics: a manifest alone never makes a dataset
 * PENOCH-compatible. `adapterStatus` starts UNMAPPED and only an explicit
 * adapter assignment (which v1 does not offer for user datasets) can change it.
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

/**
 * Structural validation only. Fails loudly with machine-readable codes,
 * mirroring the PENOCH core's own validation convention — nothing is silently
 * repaired or defaulted.
 */
export function validateManifest(input: unknown): ManifestValidationResult {
  const issues: ManifestValidationIssue[] = [];
  if (typeof input !== 'object' || input === null) {
    return { ok: false, issues: [issue('$', 'NOT_AN_OBJECT', 'Manifest must be an object.')] };
  }
  const m = input as Record<string, unknown>;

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
  // Absent (older manifests, written before this field existed) means 'column'.
  const systemIdentity = m.systemIdentity === 'constant' ? 'constant' : 'column';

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

  const arrayField = (key: 'measurements' | 'conditions' | 'evaluationOnly', required: boolean): string[] => {
    const value = m[key];
    if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
      issues.push(issue(key, 'INVALID_FIELD_LIST', `${key} must be an array of strings.`));
      return [];
    }
    if (required && value.length === 0) {
      issues.push(issue(key, 'EMPTY_FIELD_LIST', `${key} must name at least one field.`));
    }
    return value as string[];
  };

  const measurements = arrayField('measurements', true);
  const conditions = arrayField('conditions', false);
  const evaluationOnly = arrayField('evaluationOnly', false);

  const systemField = typeof m.systemField === 'string' ? m.systemField : '';
  const timeField = typeof m.timeField === 'string' ? m.timeField : '';

  // Ground-truth separation is a HARD structural rule, not a warning:
  // an evaluation-only field can never simultaneously be evidence.
  for (const name of evaluationOnly) {
    if (measurements.includes(name)) {
      issues.push(
        issue(
          'evaluationOnly',
          'EVALUATION_FIELD_ALSO_MEASUREMENT',
          `'${name}' is declared evaluation-only AND as a measurement. Evaluation data must never be ` +
            'available as evidence.'
        )
      );
    }
    if (conditions.includes(name)) {
      issues.push(
        issue(
          'evaluationOnly',
          'EVALUATION_FIELD_ALSO_CONDITION',
          `'${name}' is declared evaluation-only AND as a condition. Evaluation data must never be ` +
            'available as evidence.'
        )
      );
    }
    if (name === systemField || name === timeField) {
      issues.push(
        issue(
          'evaluationOnly',
          'EVALUATION_FIELD_IS_STRUCTURAL',
          `'${name}' cannot be evaluation-only: it is the system or chronology field.`
        )
      );
    }
  }

  if (systemField && systemField === timeField) {
    issues.push(
      issue('timeField', 'SYSTEM_EQUALS_TIME', 'systemField and timeField must be different columns.')
    );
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
}

/**
 * Normalizes a human-supplied draft into a full manifest. adapterStatus is
 * ALWAYS forced to UNMAPPED: the Add Dataset workflow cannot grant PENOCH
 * compatibility, no matter what the client sends.
 */
export function manifestFromDraft(draft: ManifestDraft, now: string): DatasetManifest {
  const strArray = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  const systemIdentity = draft.systemIdentity === 'constant' ? 'constant' : 'column';
  return {
    id: typeof draft.id === 'string' ? draft.id.trim() : '',
    name: typeof draft.name === 'string' ? draft.name.trim() : '',
    format: draft.format === 'json' ? 'json' : 'csv',
    sourcePath: typeof draft.sourcePath === 'string' ? draft.sourcePath : '',
    // In constant mode there is no id column — never carry a stale one through.
    systemField: systemIdentity === 'constant' ? '' : typeof draft.systemField === 'string' ? draft.systemField : '',
    systemIdentity,
    constantSystemId:
      systemIdentity === 'constant'
        ? typeof draft.constantSystemId === 'string'
          ? draft.constantSystemId.trim()
          : ''
        : null,
    timeField: typeof draft.timeField === 'string' ? draft.timeField : '',
    timeUnit: (typeof draft.timeUnit === 'string' ? draft.timeUnit : '') as ChronologyType,
    measurements: strArray(draft.measurements),
    conditions: strArray(draft.conditions),
    evaluationOnly: strArray(draft.evaluationOnly),
    adapterStatus: 'UNMAPPED',
    adapterId: null,
    createdAt: now,
    createdBy: typeof draft.createdBy === 'string' && draft.createdBy.trim().length > 0
      ? draft.createdBy.trim()
      : 'local-lab-user'
  };
}
