/**
 * MILESTONE 5 — SEUS MANUFACTURING ELIGIBILITY.
 *
 * NOT a scorer. Answers exactly one question: "is this approved decision
 * context sufficiently complete and trustworthy to permit a future
 * manufacturing SEUS evaluation?" Produces no score, no verdict, no
 * dimensions, no confidence axes — those belong to a manufacturing SEUS
 * adapter that does not exist yet and is explicitly out of scope here
 * (Milestone 5 audit §16: an unmodified market-domain SEUS fabricates a
 * plausible-looking score on out-of-domain manufacturing input; that
 * failure mode is exactly what this boundary exists to prevent).
 *
 * Input type is `ApprovedDecisionContext`, not `DecisionContextSnapshot` and
 * not `DecisionCandidate` — a PENDING or DISMISSED context, or a bare
 * candidate, cannot reach this function; `assertApprovedContext` enforces
 * that at runtime even against a bad type assertion.
 */
import type { ApprovedDecisionContext } from '../../handoff/types.js';
import { assertApprovedContext } from '../../handoff/types.js';

/**
 * Minimum legitimate variable set for evaluating a maintenance-style action
 * decision (Milestone 5 audit §11/§16): the cost of acting, the consequence
 * of not acting, whether a window exists to act, whether the means to act
 * exist, and whether continued operation carries a safety consequence. This
 * list is intentionally short — it is not a manufacturing ontology, and it
 * does not attempt to cover every conceivable decision variable.
 */
export const REQUIRED_MANUFACTURING_DECISION_VARIABLES: readonly {
  readonly key: string;
  readonly description: string;
}[] = [
  { key: 'action_cost', description: 'Cost of performing the proposed action (e.g. replacement/insert cost).' },
  { key: 'downtime_consequence', description: 'Production/schedule consequence of stopping vs. not stopping now.' },
  { key: 'production_schedule', description: 'Whether a maintenance window exists before the next scheduled stop.' },
  { key: 'spare_availability', description: 'Whether the replacement part/tool is available now.' },
  { key: 'safety_consequence', description: 'Whether continued operation carries a safety consequence.' }
];

export interface EligibilityResult {
  readonly evaluable: boolean;
  readonly missing: readonly string[];
  readonly limitations: readonly string[];
  readonly structuralEvidenceAvailable: boolean;
  readonly structuralEvidenceIndependentlyValidated: boolean;
  readonly decisionVariablesComplete: boolean;
  readonly refusalReason: string | null;
}

export function evaluateManufacturingEligibility(approved: unknown): EligibilityResult {
  assertApprovedContext(approved);
  return evaluateApprovedContext(approved);
}

function evaluateApprovedContext(approved: ApprovedDecisionContext): EligibilityResult {
  const { context } = approved;
  const { evidenceSummary } = context;

  const providedKeys = new Set(context.humanConstraints.map((c) => c.key));
  const missing = REQUIRED_MANUFACTURING_DECISION_VARIABLES.filter((v) => !providedKeys.has(v.key)).map(
    (v) => v.key
  );

  const limitations: string[] = [];
  if (evidenceSummary.dependenceWarning) limitations.push(evidenceSummary.dependenceWarning);
  if (!evidenceSummary.structuralEvidenceIndependentlyValidated) {
    limitations.push(
      'PENOCH has no evidence-independence mechanism: this structural read cannot be assumed to rest ' +
        'on multiple independently corroborating observations, regardless of observation count.'
    );
  }
  if (context.structuralState.phaseId === 'insufficient_data') {
    limitations.push(
      'PENOCH phase classification at the evidence cutoff was insufficient_data — the structural state ' +
        'behind this decision is a proposed direction/change signal, not a confident classified regime.'
    );
  }
  if (context.experimentalParameters.allExperimental && context.experimentalParameters.count > 0) {
    limitations.push(
      `All ${context.experimentalParameters.count} domain parameters behind this state are marked ` +
        'experimental (uncalibrated engineering heuristics, not validated industrial constants).'
    );
  }

  const decisionVariablesComplete = missing.length === 0;
  const structuralEvidenceAvailable = evidenceSummary.structuralEvidenceAvailable;
  const evaluable = decisionVariablesComplete && structuralEvidenceAvailable;

  const refusalReason = evaluable
    ? null
    : 'PENOCH identified a decision-worthy structural change, but the approved context lacks sufficient ' +
      'action-specific information for a defensible SEUS evaluation.' +
      (missing.length > 0 ? ` Missing: ${missing.join(', ')}.` : '');

  return {
    evaluable,
    missing,
    limitations,
    structuralEvidenceAvailable,
    structuralEvidenceIndependentlyValidated: evidenceSummary.structuralEvidenceIndependentlyValidated,
    decisionVariablesComplete,
    refusalReason
  };
}
