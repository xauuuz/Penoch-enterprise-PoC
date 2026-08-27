/**
 * PENOCH ADAPTATION CONTRACT — AI-assisted proposal guard.
 *
 * An LLM/AI layer may PROPOSE field roles, possible domain meaning, candidate
 * confounders, candidate evidence questions, or documentation interpretation.
 * Every proposal is:
 *   - visibly marked as proposed,
 *   - accompanied by its evidence/basis,
 *   - unapproved until an explicit human confirmation.
 * AI output never directly modifies PENOCH state or any contract field.
 */
import type { AiProposal } from './types.js';

export type AiProposalKind = AiProposal['kind'];

export function createAiProposal(
  id: string,
  kind: AiProposalKind,
  proposal: string,
  basis: string,
  targetField?: string
): AiProposal {
  if (id.trim() === '') throw new Error('adaptation.ai: proposal id must be non-empty.');
  if (proposal.trim() === '') throw new Error('adaptation.ai: proposal text must be non-empty.');
  if (basis.trim() === '') throw new Error('adaptation.ai: proposal basis must be non-empty.');
  return {
    id,
    kind,
    targetField,
    proposal,
    basis,
    // A brand-new proposal is NEVER auto-approved.
    approvedByHuman: false
  };
}

/**
 * Returns a new proposal marked human-approved, or throws if the approver string
 * is empty — the act of approving requires an int human actor, not an AI/auto flag.
 */
export function approveAiProposal(proposal: AiProposal, approver: string): AiProposal {
  if (approver.trim() === '') {
    throw new Error('adaptation.ai: cannot approve a proposal without an identifying human actor.');
  }
  return { ...proposal, approvedByHuman: true };
}

/**
 * Returns only the proposals that have been explicitly human-approved. Consumers
 * (role mapping, evidence family construction, adapter-spec building) may act on
 * these and these alone — unapproved proposals stay proposed and cannot drive
 * any PENOCH-adjacent state.
 */
export function humanApproved(proposals: readonly AiProposal[]): readonly AiProposal[] {
  return proposals.filter((p) => p.approvedByHuman);
}

/** A guard: no consumer may promote an unapproved proposal as if approved. */
export function assertNoUnapprovedApplied(proposals: readonly AiProposal[], consumedIds: readonly string[]): void {
  const unapproved = new Set(proposals.filter((p) => !p.approvedByHuman).map((p) => p.id));
  for (const id of consumedIds) {
    if (unapproved.has(id)) {
      throw new Error(`adaptation.ai: unapproved proposal '${id}' was consumed by a non-human path.`);
    }
  }
}

/** Proposed evidence questions usable in a contract (documentation only). */
export function evidenceQuestion(kind: AiProposalKind, question: string, sourceField: string, basis: string, id: string): AiProposal {
  return createAiProposal(id, kind, question, basis, sourceField);
}