/**
 * MILESTONE 5 — HUMAN GATE.
 *
 * PENOCH MAY PROPOSE. PENOCH MAY NOT AUTHORIZE.
 *
 * Lifecycle:
 *   PENDING -> (reviewWording)* -> (addConstraint | declareUnknown)* -> approve()
 *   PENDING -> dismiss()
 *
 * Every function here returns a NEW `DecisionContextSnapshot` — nothing is
 * mutated in place, matching the PENOCH core's own deep-freeze convention.
 * `approve()` is the ONLY function in this codebase that can produce an
 * `ApprovedDecisionContext`; see types.ts for the two-layer (compile-time +
 * runtime) enforcement of that boundary.
 *
 * No real human review has occurred anywhere in this POC. Any demo/test
 * approval MUST be labelled `SIMULATED HUMAN APPROVAL FOR POC` — never
 * "human validated" and never framed as expert manufacturing review.
 */
import { stableHash } from '../penoch/core/hash.js';
import { deepFreeze } from '../penoch/core/freeze.js';
import type {
  DecisionContextSnapshot,
  HumanConstraint,
  UnknownDecisionVariable,
  ApprovalRecord,
  ApprovedDecisionContext
} from './types.js';
import { APPROVED_RUNTIME_MARK } from './types.js';

export const SIMULATED_APPROVAL_LABEL = 'SIMULATED HUMAN APPROVAL FOR POC';

class HumanGateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HumanGateError';
  }
}

function assertPending(context: DecisionContextSnapshot, action: string): void {
  if (context.status !== 'PENDING') {
    throw new HumanGateError(
      `HUMAN GATE REFUSAL: cannot ${action} on context '${context.snapshotId}' — status is ` +
        `'${context.status}', not 'PENDING'.`
    );
  }
}

/** Human edits the machine-generated question wording. Original is preserved
 *  in `machineQuestion` and is never overwritten. */
export function reviewWording(context: DecisionContextSnapshot, newWording: string): DecisionContextSnapshot {
  assertPending(context, 'edit wording');
  if (newWording.trim().length === 0) {
    throw new HumanGateError('HUMAN GATE REFUSAL: reviewed wording must be non-empty.');
  }
  return { ...context, reviewedQuestion: newWording };
}

/** Human supplies one operational/economic fact the dataset cannot provide. */
export function addConstraint(context: DecisionContextSnapshot, constraint: HumanConstraint): DecisionContextSnapshot {
  assertPending(context, 'add a constraint');
  return { ...context, humanConstraints: [...context.humanConstraints, constraint] };
}

/** Human explicitly names a variable that remains unknown (not silently absent). */
export function declareUnknown(
  context: DecisionContextSnapshot,
  unknown: UnknownDecisionVariable
): DecisionContextSnapshot {
  assertPending(context, 'declare an unknown');
  if (context.unknowns.some((u) => u.key === unknown.key)) return context;
  return { ...context, unknowns: [...context.unknowns, unknown] };
}

/** Terminal. A dismissed context can never reach eligibility or approval. */
export function dismiss(context: DecisionContextSnapshot, reason: string): DecisionContextSnapshot {
  assertPending(context, 'dismiss');
  if (reason.trim().length === 0) {
    throw new HumanGateError('HUMAN GATE REFUSAL: dismissal reason must be non-empty.');
  }
  return { ...context, status: 'DISMISSED', dismissedReason: reason };
}

export interface ApproveInput {
  readonly actor: string;
  readonly at: string;
  readonly rationale: string;
  readonly observationIdsSeen: readonly string[];
}

/**
 * The SOLE producer of ApprovedDecisionContext. Freezes the exact approved
 * payload and stamps it with `payloadHash = stableHash({context, approval})`,
 * using the same canonical-JSON + FNV-1a64 machinery the PENOCH core already
 * uses for domain/observation-set hashing — no new hashing scheme introduced.
 */
export function approve(context: DecisionContextSnapshot, input: ApproveInput): ApprovedDecisionContext {
  assertPending(context, 'approve');
  if (input.rationale.trim().length === 0) {
    throw new HumanGateError('HUMAN GATE REFUSAL: approval rationale must be non-empty.');
  }

  const approval: ApprovalRecord = {
    actor: input.actor,
    at: input.at,
    rationale: input.rationale,
    observationIdsSeen: [...input.observationIdsSeen].sort()
  };

  const frozenContext = deepFreeze({ ...context });
  const payloadHash = stableHash({ context: frozenContext, approval });

  const approved = {
    context: frozenContext,
    approval,
    payloadHash,
    [APPROVED_RUNTIME_MARK]: true as const
  } as ApprovedDecisionContext;

  return deepFreeze(approved);
}
