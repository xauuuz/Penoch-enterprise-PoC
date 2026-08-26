import type { PhaseDefinition } from '../../types/phases.js';
import type { ConditionNode } from '../../types/phases.js';
import { INSUFFICIENT_DATA_PHASE_ID } from '../../types/phases.js';
import {
  MAX_CONDITION_DEPTH,
  OPERATORS,
  checkModelParameter,
  duplicateErrorsFor,
  isRecord,
  pushError,
  requireNonEmptyString,
  type ValidationContext
} from './helpers.js';

function validateConditionNode(
  ctx: ValidationContext,
  path: string,
  node: unknown,
  depth: number
): void {
  if (depth > MAX_CONDITION_DEPTH) {
    pushError(
      ctx,
      'CONDITION_TOO_DEEP',
      path,
      `condition nesting exceeds depth ${MAX_CONDITION_DEPTH}`
    );
    return;
  }
  if (!isRecord(node)) {
    pushError(ctx, 'CONDITION_NOT_OBJECT', path, 'condition node must be an object');
    return;
  }
  switch (node.kind) {
    case 'comparison': {
      const scope = node.scope;
      if (scope !== 'metric' && scope !== 'signal') {
        pushError(
          ctx,
          'CONDITION_BAD_SCOPE',
          `${path}.scope`,
          `must be 'metric'|'signal', got ${String(scope)}`
        );
      }
      const targetId = node.targetId;
      if (typeof targetId !== 'string' || targetId.length === 0) {
        pushError(ctx, 'CONDITION_BAD_TARGET', `${path}.targetId`, 'must be a non-empty string');
      } else if (scope === 'metric' && !ctx.knownMetrics.has(targetId)) {
        pushError(ctx, 'CONDITION_UNKNOWN_METRIC', path, `unknown metric reference '${targetId}'`);
      } else if (scope === 'signal' && !ctx.knownSignals.has(targetId)) {
        pushError(ctx, 'CONDITION_UNKNOWN_SIGNAL', path, `unknown signal reference '${targetId}'`);
      }
      if (typeof node.operator !== 'string' || !OPERATORS.has(node.operator)) {
        pushError(
          ctx,
          'CONDITION_BAD_OPERATOR',
          `${path}.operator`,
          `must be one of ${[...OPERATORS].join('|')}`
        );
      }
      checkModelParameter(ctx, `${path}.operand`, node.operand);
      break;
    }
    case 'and':
    case 'or': {
      const children = node.conditions;
      if (!Array.isArray(children) || children.length === 0) {
        pushError(
          ctx,
          'CONDITION_EMPTY_GROUP',
          `${path}.conditions`,
          `'${node.kind}' requires at least one child condition`
        );
        break;
      }
      children.forEach((child, i) =>
        validateConditionNode(ctx, `${path}.conditions[${i}]`, child, depth + 1)
      );
      break;
    }
    default:
      pushError(ctx, 'CONDITION_BAD_KIND', `${path}.kind`, `unknown condition kind '${String(node.kind)}'`);
  }
}

export function validatePhases(ctx: ValidationContext, phases: unknown): void {
  if (!Array.isArray(phases)) return;
  phases.forEach((phase, i) => {
    const path = `$.phases[${i}]`;
    if (!isRecord(phase)) {
      pushError(ctx, 'PHASE_NOT_OBJECT', path, 'phase definition must be an object');
      return;
    }
    const def = phase as unknown as PhaseDefinition;
    if (requireNonEmptyString(ctx, `${path}.id`, def.id) && def.id === INSUFFICIENT_DATA_PHASE_ID) {
      pushError(
        ctx,
        'PHASE_RESERVED_ID',
        path,
        `'${INSUFFICIENT_DATA_PHASE_ID}' is a core sentinel and may not be redefined`
      );
    }
    requireNonEmptyString(ctx, `${path}.label`, def.label);
    if (typeof def.priority !== 'number' || !Number.isInteger(def.priority)) {
      pushError(
        ctx,
        'PHASE_PRIORITY_NOT_INTEGER',
        `${path}.priority`,
        `priority must be an integer, got ${String(def.priority)}`
      );
    }
    if (def.tieBreaker !== undefined && (typeof def.tieBreaker !== 'number' || !Number.isInteger(def.tieBreaker))) {
      pushError(
        ctx,
        'PHASE_TIEBREAKER_NOT_INTEGER',
        `${path}.tieBreaker`,
        'tieBreaker must be an integer when present'
      );
    }
    if (def.isDefault !== undefined && typeof def.isDefault !== 'boolean') {
      pushError(ctx, 'PHASE_ISDEFAULT_NOT_BOOLEAN', `${path}.isDefault`, 'isDefault must be boolean when present');
    }
    if (def.conditions !== undefined) {
      validateConditionNode(ctx, `${path}.conditions`, def.conditions, 0);
    }
    if (def.isDefault === true && def.conditions !== undefined) {
      pushError(ctx, 'DEFAULT_PHASE_WITH_CONDITIONS', path, 'the default phase must not declare conditions');
    }
    if (def.isDefault !== true && def.conditions === undefined) {
      pushError(ctx, 'NON_DEFAULT_PHASE_WITHOUT_CONDITIONS', path, 'only the default phase may omit conditions');
    }
    if (def.minimumEvidence !== undefined) {
      checkModelParameter(ctx, `${path}.minimumEvidence`, def.minimumEvidence);
    }
  });

  // Ambiguity prohibition: identical (priority, tieBreaker) pairs are unresolvable noise.
  const pairCounts = new Map<string, number>();
  phases.forEach((p) => {
    if (!isRecord(p)) return;
    const priority = (p as Record<string, unknown>)['priority'];
    if (typeof priority !== 'number') return;
    const tieBreaker = (p as Record<string, unknown>)['tieBreaker'];
    const key = `${priority}|${typeof tieBreaker === 'number' ? tieBreaker : 0}`;
    pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1);
  });
  for (const [key, count] of pairCounts) {
    if (count > 1) {
      pushError(
        ctx,
        'AMBIGUOUS_PHASE_PRIORITY',
        '$.phases',
        `${count} phases share priority/tieBreaker '${key}' — resolution would be ambiguous`
      );
    }
  }

  const defaults = phases.filter((p) => isRecord(p) && (p as Record<string, unknown>)['isDefault'] === true).length;
  if (defaults > 1) {
    pushError(ctx, 'MULTIPLE_DEFAULT_PHASES', '$.phases', `at most one default phase allowed, found ${defaults}`);
  }
  duplicateErrorsFor(
    ctx,
    '$.phases',
    'phase',
    phases.map((p) => (isRecord(p) ? String((p as Record<string, unknown>)['id']) : ''))
  );
}
