import type {
  ConditionNode,
  ConditionTraceLine,
  PhaseDefinition
} from '../types/phases.js';

export interface EvaluationContext {
  readonly metrics: ReadonlyMap<string, number>;
  readonly signals: ReadonlyMap<string, number>;
}

function compare(left: number, operator: string, right: number): boolean {
  switch (operator) {
    case '>=':
      return left >= right;
    case '>':
      return left > right;
    case '<=':
      return left <= right;
    case '<':
      return left < right;
    case '==':
      return left === right;
    default:
      throw new Error(`Unknown comparison operator: ${String(operator)}`);
  }
}

/**
 * Deterministically evaluate a declarative condition tree against metric/signal
 * values, producing a full evaluation trace for explainability (spec §28).
 */
export function evaluateCondition(
  node: ConditionNode,
  ctx: EvaluationContext
): { matched: boolean; trace: ConditionTraceLine[] } {
  switch (node.kind) {
    case 'comparison': {
      const pool = node.scope === 'metric' ? ctx.metrics : ctx.signals;
      const left = pool.get(node.targetId);
      if (left === undefined) {
        throw new Error(
          `evaluateCondition: unknown ${node.scope} '${node.targetId}' — validation gap`
        );
      }
      const right = node.operand.value;
      const matched = compare(left, node.operator, right);
      const trace: ConditionTraceLine[] = [
        {
          description: `${node.scope}:${node.targetId} ${node.operator} ${right}`,
          leftValue: left,
          operator: node.operator,
          rightValue: right,
          operandProvenance: {
            experimental: node.operand.experimental,
            basis: node.operand.basis,
            modelVersion: node.operand.modelVersion
          },
          matched
        }
      ];
      return { matched, trace };
    }

    case 'and': {
      let allMatched = true;
      const trace: ConditionTraceLine[] = [];
      for (const child of node.conditions) {
        const result = evaluateCondition(child, ctx);
        trace.push(...result.trace);
        if (!result.matched) allMatched = false;
      }
      return { matched: allMatched, trace };
    }

    case 'or': {
      let anyMatched = false;
      const trace: ConditionTraceLine[] = [];
      for (const child of node.conditions) {
        const result = evaluateCondition(child, ctx);
        trace.push(...result.trace);
        if (result.matched) anyMatched = true;
      }
      return { matched: anyMatched, trace };
    }

    default: {
      const exhaustive: never = node;
      throw new Error(`Unknown condition kind: ${(exhaustive as ConditionNode).kind}`);
    }
  }
}

/** Deterministic phase resolution order: priority desc, tieBreaker asc, declaration asc. */
export function resolvePhaseOrder(phases: readonly PhaseDefinition[]): PhaseDefinition[] {
  return phases
    .map((phase, declarationIndex) => ({ phase, declarationIndex }))
    .sort((a, b) => {
      if (b.phase.priority !== a.phase.priority) return b.phase.priority - a.phase.priority;
      const ta = a.phase.tieBreaker ?? 0;
      const tb = b.phase.tieBreaker ?? 0;
      if (ta !== tb) return ta - tb;
      return a.declarationIndex - b.declarationIndex;
    })
    .map((entry) => entry.phase);
}
