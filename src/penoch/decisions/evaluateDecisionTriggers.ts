import type { MaterialChange } from '../types/changes.js';
import type {
  DecisionCandidate,
  DecisionStatus,
  DecisionStatusTransition,
  DecisionTriggerRule
} from '../types/decisions.js';
import type { EvidenceReference } from '../types/evidence.js';
import type { ConfirmedObservation } from '../types/observations.js';
import type { ValidatedDomainBranded } from '../types/domain.js';
import type { StateSnapshot } from '../types/snapshots.js';
import { severityMeets } from '../types/parameters.js';

/**
 * DECISION CANDIDATES (spec §23–§24).
 *
 * PENOCH may PROPOSE that a material change deserves human attention.
 * PENOCH DOES NOT MAKE THE DECISION and has NO execution capability:
 * a candidate is text + references + a human-owned status lifecycle. Nothing else.
 */

const ALLOWED_TRANSITIONS: Readonly<Record<DecisionStatus, readonly DecisionStatus[]>> = {
  PENDING: ['APPROVED', 'EDITED', 'DISMISSED'],
  APPROVED: [],
  EDITED: ['APPROVED', 'DISMISSED'],
  DISMISSED: []
};

function renderQuestion(
  template: string,
  vars: Readonly<Record<string, string>>
): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => vars[key] ?? `{${key}}`);
}

export function evaluateDecisionTriggers(
  materialChanges: readonly MaterialChange[],
  snapshot: StateSnapshot,
  domain: ValidatedDomainBranded,
  generateId: () => string,
  now: string,
  confirmedObservations?: readonly ConfirmedObservation[]
): DecisionCandidate[] {
  const candidates: DecisionCandidate[] = [];
  const rules = domain.model.decisionTriggerRules as readonly DecisionTriggerRule[];
  const obsById = new Map(
    (confirmedObservations ?? []).map((o) => [o.id, o] as const)
  );

  for (const change of materialChanges) {
    // Full provenance chain: supporting observations -> their evidence references.
    const evidenceRefs: EvidenceReference[] = [];
    const seenRefs = new Set<string>();
    for (const obsId of change.supportingObservationIds) {
      const obs = obsById.get(obsId);
      if (!obs) continue;
      for (const ref of obs.evidenceRefs) {
        if (!seenRefs.has(ref.id)) {
          seenRefs.add(ref.id);
          evidenceRefs.push(ref);
        }
      }
    }

    for (const rule of rules) {
      if (rule.onChangeType !== change.type) continue;
      if (rule.severityAtLeast && !severityMeets(change.severity, rule.severityAtLeast)) continue;
      if (
        rule.targetRef &&
        !(change.affectedMetrics.includes(rule.targetRef.id) ||
          change.affectedSignals.includes(rule.targetRef.id))
      ) {
        // Targeted rules only fire when their target is actually affected.
        if (change.type !== 'PHASE_TRANSITION') continue;
      }

      const question = renderQuestion(rule.questionTemplate, {
        system: snapshot.systemId,
        phase: snapshot.phase.phaseId.toUpperCase(),
        changeType: change.type
      });

      candidates.push({
        id: generateId(),
        systemId: snapshot.systemId,
        triggerRuleId: rule.id,
        proposedQuestion: question,
        snapshotId: snapshot.id,
        engineVersion: snapshot.engineVersion,
        domainModelVersion: snapshot.domainModelVersion,
        changeTypes: [change.type],
        severities: [change.severity],
        supportingEvidence: {
          materialChangeIds: [change.id],
          observationIds: [...change.supportingObservationIds],
          evidenceRefs
        },
        status: 'PENDING',
        createdAt: now,
        history: []
      });
    }
  }
  return candidates;
}


/**
 * Human status lifecycle. Returns a NEW immutable candidate; invalid
 * transitions throw. There is deliberately no 'EXECUTE' status — execution is
 * outside PENOCH's boundary entirely.
 */
export function transitionDecisionStatus(
  candidate: DecisionCandidate,
  to: DecisionStatus,
  actor: string,
  at: string
): DecisionCandidate {
  const allowed = ALLOWED_TRANSITIONS[candidate.status];
  if (!allowed.includes(to)) {
    throw new Error(
      `Illegal decision transition ${candidate.status} -> ${to} (candidate ${candidate.id}). ` +
        `Allowed from '${candidate.status}': [${allowed.join(', ') || 'none — terminal'}]`
    );
  }
  const transition: DecisionStatusTransition = {
    from: candidate.status,
    to,
    actor,
    at
  };
  return {
    ...candidate,
    status: to,
    reviewedBy: actor,
    reviewedAt: at,
    history: [...candidate.history, transition]
  };
}
