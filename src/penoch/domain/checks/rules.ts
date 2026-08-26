import type { DirectionRule } from '../../types/direction.js';
import type { MaterialChangeRule } from '../../types/changes.js';
import type { DecisionTriggerRule } from '../../types/decisions.js';
import {
  MATERIAL_CHANGE_TYPES,
  ORIENTATIONS,
  SEVERITIES,
  checkModelParameter,
  duplicateErrorsFor,
  isRecord,
  pushError,
  requireNonEmptyString,
  type ValidationContext
} from './helpers.js';

function validateTargetRef(
  ctx: ValidationContext,
  path: string,
  target: unknown
): void {
  if (!isRecord(target) || (target.kind !== 'metric' && target.kind !== 'signal')) {
    pushError(ctx, 'BAD_TARGET_KIND', `${path}.kind`, `must be 'metric'|'signal'`);
    return;
  }
  const id = target.id;
  const pool = target.kind === 'metric' ? ctx.knownMetrics : ctx.knownSignals;
  if (typeof id !== 'string' || !pool.has(id)) {
    pushError(ctx, 'UNKNOWN_TARGET_REFERENCE', path, `unknown ${String(target.kind)} reference '${String(id)}'`);
  }
}

export function validateDirectionRules(ctx: ValidationContext, rules: unknown): void {
  if (!Array.isArray(rules)) return;
  rules.forEach((rule, i) => {
    const path = `$.directionRules[${i}]`;
    if (!isRecord(rule)) {
      pushError(ctx, 'DIRECTION_RULE_NOT_OBJECT', path, 'direction rule must be an object');
      return;
    }
    const def = rule as unknown as DirectionRule;
    requireNonEmptyString(ctx, `${path}.id`, def.id);
    validateTargetRef(ctx, `${path}.target`, def.target);
    if (!ORIENTATIONS.has(String(def.orientation))) {
      pushError(
        ctx,
        'BAD_ORIENTATION',
        `${path}.orientation`,
        `must be POSITIVE or INVERSE, got ${String(def.orientation)}`
      );
    }
    if (isRecord(def.thresholds)) {
      const t = def.thresholds as unknown as Record<string, unknown>;
      if (!isRecord(t['slight']) || !isRecord(t['significant'])) {
        pushError(
          ctx,
          'DIRECTION_THRESHOLDS_MISSING',
          `${path}.thresholds`,
          'thresholds must provide slight and significant ModelParameters'
        );
      } else {
        checkModelParameter(ctx, `${path}.thresholds.slight`, t['slight'], (v) =>
          v > 0 ? null : 'require slight > 0'
        );
        checkModelParameter(ctx, `${path}.thresholds.significant`, t['significant']);
        const sv = (t['slight'] as { value: unknown })['value'];
        const gv = (t['significant'] as { value: unknown })['value'];
        if (typeof sv === 'number' && typeof gv === 'number' && !(gv > sv)) {
          pushError(
            ctx,
            'DIRECTION_THRESHOLDS_INVALID',
            `${path}.thresholds.significant`,
            'require significant > slight (> 0)'
          );
        }
      }
    } else {
      pushError(
        ctx,
        'DIRECTION_THRESHOLDS_MISSING',
        `${path}.thresholds`,
        'thresholds must provide slight and significant ModelParameters'
      );
    }
  });
  duplicateErrorsFor(
    ctx,
    '$.directionRules',
    'directionRule',
    rules.map((r) => (isRecord(r) ? String((r as Record<string, unknown>)['id']) : ''))
  );
}

export function validateMaterialChangeRules(ctx: ValidationContext, rules: unknown): void {
  if (!Array.isArray(rules)) return;
  rules.forEach((rule, i) => {
    const path = `$.materialChangeRules[${i}]`;
    if (!isRecord(rule)) {
      pushError(ctx, 'MATERIAL_CHANGE_RULE_NOT_OBJECT', path, 'rule must be an object');
      return;
    }
    const def = rule as unknown as MaterialChangeRule;
    requireNonEmptyString(ctx, `${path}.id`, def.id);
    if (typeof def.triggerType !== 'string' || !MATERIAL_CHANGE_TYPES.has(def.triggerType)) {
      pushError(
        ctx,
        'MATERIAL_CHANGE_RULE_BAD_TRIGGER',
        `${path}.triggerType`,
        `must be one of ${[...MATERIAL_CHANGE_TYPES].join('|')}`
      );
    }
    if (!SEVERITIES.has(String(def.severity))) {
      pushError(
        ctx,
        'BAD_SEVERITY',
        `${path}.severity`,
        `must be INFO|WARNING|CRITICAL, got ${String(def.severity)}`
      );
    }
    requireNonEmptyString(ctx, `${path}.label`, def.label);

    const isBreach =
      def.triggerType === 'METRIC_THRESHOLD_BREACH' || def.triggerType === 'SIGNAL_THRESHOLD_BREACH';
    if (isBreach) {
      validateTargetRef(ctx, `${path}.targetRef`, def.targetRef);
      if (def.direction !== 'ABOVE' && def.direction !== 'BELOW') {
        pushError(ctx, 'BREACH_RULE_DIRECTION_REQUIRED', `${path}.direction`, `breach rules require direction ABOVE|BELOW`);
      }
      checkModelParameter(ctx, `${path}.threshold`, def.threshold);
    } else if (def.targetRef !== undefined || def.direction !== undefined || def.threshold !== undefined) {
      pushError(
        ctx,
        'PHASE_TRANSITION_RULE_SHAPE',
        path,
        'PHASE_TRANSITION rules must not define targetRef/direction/threshold'
      );
    }
  });
  duplicateErrorsFor(
    ctx,
    '$.materialChangeRules',
    'materialChangeRule',
    rules.map((r) => (isRecord(r) ? String((r as Record<string, unknown>)['id']) : ''))
  );
}

export function validateDecisionTriggerRules(ctx: ValidationContext, rules: unknown): void {
  if (!Array.isArray(rules)) return;
  rules.forEach((rule, i) => {
    const path = `$.decisionTriggerRules[${i}]`;
    if (!isRecord(rule)) {
      pushError(ctx, 'DECISION_RULE_NOT_OBJECT', path, 'decision trigger rule must be an object');
      return;
    }
    const def = rule as unknown as DecisionTriggerRule;
    requireNonEmptyString(ctx, `${path}.id`, def.id);
    if (typeof def.onChangeType !== 'string' || !MATERIAL_CHANGE_TYPES.has(def.onChangeType)) {
      pushError(
        ctx,
        'DECISION_RULE_BAD_ON_CHANGE',
        `${path}.onChangeType`,
        `must be one of ${[...MATERIAL_CHANGE_TYPES].join('|')}`
      );
    }
    if (def.severityAtLeast !== undefined && !SEVERITIES.has(String(def.severityAtLeast))) {
      pushError(ctx, 'BAD_SEVERITY', `${path}.severityAtLeast`, 'must be INFO|WARNING|CRITICAL');
    }
    requireNonEmptyString(ctx, `${path}.questionTemplate`, def.questionTemplate);

    if (isRecord(def.targetRef)) {
      validateTargetRef(ctx, `${path}.targetRef`, def.targetRef);
    }
  });
  duplicateErrorsFor(
    ctx,
    '$.decisionTriggerRules',
    'decisionTriggerRule',
    rules.map((r) => (isRecord(r) ? String((r as Record<string, unknown>)['id']) : ''))
  );
}
