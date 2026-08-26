import type { EvidenceReference } from './evidence.js';
import type { MaterialChangeType } from './changes.js';
import type { Severity } from './parameters.js';

/**
 * Decision trigger rule: maps a MaterialChange to a PROPOSED QUESTION for human
 * review. PENOCH DOES NOT MAKE DECISIONS and has no execution capability — a
 * DecisionCandidate structurally contains only text + references (spec §23).
 */
export interface DecisionTriggerRule {
  readonly id: string;
  readonly onChangeType: MaterialChangeType;
  /** Minimum severity of the material change for this rule to fire. */
  readonly severityAtLeast?: Severity;
  /** Optional: only fire when this metric/signal id appears among affected targets. */
  readonly targetRef?: { readonly kind: 'metric' | 'signal'; readonly id: string };
  /**
   * Template with optional {system} {phase} {changeType} placeholders.
   * The generated question is SYNTHETIC — never an autonomous recommendation.
   */
  readonly questionTemplate: string;
}

export type DecisionStatus = 'PENDING' | 'APPROVED' | 'EDITED' | 'DISMISSED';

export interface DecisionStatusTransition {
  readonly from: DecisionStatus;
  readonly to: DecisionStatus;
  readonly actor: string;
  readonly at: string;
}

export interface SupportingEvidenceBundle {
  readonly materialChangeIds: readonly string[];
  readonly observationIds: readonly string[];
  readonly evidenceRefs: readonly EvidenceReference[];
}

export interface DecisionCandidate {
  readonly id: string;
  readonly systemId: string;
  readonly triggerRuleId: string;
  readonly proposedQuestion: string;
  /** Exact structural state this candidate was derived from (traceability). */
  readonly snapshotId: string;
  readonly engineVersion: string;
  readonly domainModelVersion: string;
  readonly changeTypes: readonly MaterialChangeType[];
  readonly severities: readonly Severity[];
  readonly supportingEvidence: SupportingEvidenceBundle;
  readonly status: DecisionStatus;
  readonly createdAt: string;
  readonly reviewedBy?: string;
  readonly reviewedAt?: string;
  readonly history: readonly DecisionStatusTransition[];
}
