/**
 * VISUAL LAB — decision review service.
 *
 * Wires the EXISTING Milestone-5 handoff:
 *   buildDecisionContext -> reviewWording / addConstraint / declareUnknown
 *   -> approve | dismiss -> evaluateManufacturingEligibility
 *
 * There is NO parallel approval system here. `ApprovedDecisionContext` is
 * produced only by `humanGate.approve()`, and eligibility is only ever asked
 * of that object. The lab adds no scorer, no verdict and no dimensions.
 */
import { createSequentialIdGenerator } from '../../src/penoch/core/ids.js';
import { buildDecisionContext } from '../../src/handoff/buildContext.js';
import {
  addConstraint,
  approve,
  declareUnknown,
  dismiss,
  reviewWording
} from '../../src/handoff/humanGate.js';
import type { DecisionContextSnapshot } from '../../src/handoff/types.js';
import {
  REQUIRED_MANUFACTURING_DECISION_VARIABLES,
  evaluateManufacturingEligibility
} from '../../src/adapters/seus-manufacturing/eligibility.js';
import type { ApprovalOutcome, LabDecisionContext, LabEligibility } from '../shared/types.js';
import type { RunCacheEntry } from './runs.js';

export class DecisionRefusal extends Error {
  readonly status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.name = 'DecisionRefusal';
    this.status = status;
  }
}

/** Only the manufacturing boundary exists. Other domains are refused, not faked. */
const ELIGIBILITY_DOMAINS = new Set(['milling', 'cmapss']);

export function eligibilityUnavailableReason(datasetId: string): string | null {
  if (ELIGIBILITY_DOMAINS.has(datasetId)) return null;
  return (
    `No SEUS eligibility boundary exists for dataset '${datasetId}'. The only implemented boundary is ` +
    'the manufacturing one (src/adapters/seus-manufacturing/eligibility.ts). The Visual Lab will not ' +
    'route a non-manufacturing context through it, and does not contain a scorer of its own.'
  );
}

function projectContext(context: DecisionContextSnapshot): LabDecisionContext {
  return {
    snapshotId: context.snapshotId,
    status: context.status,
    systemId: context.systemId,
    penochSnapshotId: context.penochSnapshotId,
    decisionCandidateId: context.decisionCandidateId,
    engineVersion: context.engineVersion,
    domainId: context.domainId,
    domainModelVersion: context.domainModelVersion,
    domainModelHash: context.domainModelHash,
    evidenceCutoff: { ...context.evidenceCutoff },
    machineQuestion: context.machineQuestion,
    reviewedQuestion: context.reviewedQuestion,
    structuralState: { ...context.structuralState },
    materialChange: { ...context.materialChange },
    evidenceSummary: {
      observationCount: context.evidenceSummary.observationCount,
      distinctSourceRuns: context.evidenceSummary.distinctSourceRuns,
      distinctKinds: context.evidenceSummary.distinctKinds,
      kinds: context.evidenceSummary.kinds.map((k) => ({ ...k })),
      confidenceMix: { ...context.evidenceSummary.confidenceMix },
      structuralEvidenceAvailable: context.evidenceSummary.structuralEvidenceAvailable,
      structuralEvidenceIndependentlyValidated:
        context.evidenceSummary.structuralEvidenceIndependentlyValidated,
      dependenceWarning: context.evidenceSummary.dependenceWarning
    },
    evidenceRefs: context.evidenceRefs.map((r) => ({ ...r })),
    experimentalParameters: { ...context.experimentalParameters },
    requiredDecisionVariables: REQUIRED_MANUFACTURING_DECISION_VARIABLES.map((v) => ({ ...v }))
  };
}

export interface BuildContextInput {
  readonly entry: RunCacheEntry;
  readonly checkpointIndex: number;
  readonly decisionCandidateId: string;
  readonly now: string;
}

function locate(input: BuildContextInput): {
  context: DecisionContextSnapshot;
  chronologyUnit: string;
} {
  const { entry, checkpointIndex, decisionCandidateId } = input;
  const raw = entry.pipelineRun.checkpoints[checkpointIndex];
  if (!raw) {
    throw new DecisionRefusal(`Checkpoint index ${checkpointIndex} is out of range for this run.`, 404);
  }
  const candidate = raw.result.decisionCandidates.find((d) => d.id === decisionCandidateId);
  if (!candidate) {
    throw new DecisionRefusal(
      `Decision candidate '${decisionCandidateId}' was not raised at this checkpoint.`,
      404
    );
  }
  const context = buildDecisionContext({
    computeResult: raw.result,
    decisionCandidate: candidate,
    domain: entry.pipelineRun.domain,
    evidenceCutoff: { unit: entry.pipelineRun.chronologyUnit, value: raw.chronology },
    now: input.now,
    generateId: createSequentialIdGenerator(`handoff_${checkpointIndex}`, 1),
    confirmedObservations: raw.confirmed
  });
  return { context, chronologyUnit: entry.pipelineRun.chronologyUnit };
}

export function buildContextFor(input: BuildContextInput): LabDecisionContext {
  return projectContext(locate(input).context);
}

export interface HumanDecisionInput extends BuildContextInput {
  readonly reviewedQuestion: string | null;
  readonly constraints: readonly { readonly key: string; readonly value: string }[];
  readonly unknowns: readonly { readonly key: string; readonly description: string }[];
  readonly actor: string;
  readonly rationale: string;
  readonly at: string;
}

function applyHumanEdits(base: DecisionContextSnapshot, input: HumanDecisionInput): DecisionContextSnapshot {
  let context = base;
  if (input.reviewedQuestion !== null && input.reviewedQuestion.trim().length > 0) {
    context = reviewWording(context, input.reviewedQuestion);
  }
  for (const c of input.constraints) {
    if (c.key.trim().length === 0 || c.value.trim().length === 0) continue;
    context = addConstraint(context, {
      key: c.key.trim(),
      value: c.value.trim(),
      providedBy: input.actor,
      providedAt: input.at
    });
  }
  for (const u of input.unknowns) {
    if (u.key.trim().length === 0) continue;
    context = declareUnknown(context, { key: u.key.trim(), description: u.description });
  }
  return context;
}

function projectEligibility(result: ReturnType<typeof evaluateManufacturingEligibility>): LabEligibility {
  return {
    evaluable: result.evaluable,
    missing: [...result.missing],
    limitations: [...result.limitations],
    structuralEvidenceAvailable: result.structuralEvidenceAvailable,
    structuralEvidenceIndependentlyValidated: result.structuralEvidenceIndependentlyValidated,
    decisionVariablesComplete: result.decisionVariablesComplete,
    refusalReason: result.refusalReason
  };
}

export function approveDecision(input: HumanDecisionInput, datasetId: string): ApprovalOutcome {
  if (input.rationale.trim().length === 0) {
    throw new DecisionRefusal('An approval rationale is required — the human gate refuses an empty one.', 400);
  }
  const { context: base } = locate(input);
  const edited = applyHumanEdits(base, input);
  const raw = input.entry.pipelineRun.checkpoints[input.checkpointIndex]!;

  const approved = approve(edited, {
    actor: input.actor,
    at: input.at,
    rationale: input.rationale,
    observationIdsSeen: raw.confirmed.map((o) => o.id)
  });

  const unavailable = eligibilityUnavailableReason(datasetId);
  const eligibility = unavailable
    ? null
    : projectEligibility(evaluateManufacturingEligibility(approved));

  return {
    outcome: 'APPROVED',
    payloadHash: approved.payloadHash,
    approvalActor: approved.approval.actor,
    approvalAt: approved.approval.at,
    dismissedReason: null,
    eligibility,
    context: projectContext(approved.context)
  };
}

export function dismissDecision(input: HumanDecisionInput): ApprovalOutcome {
  if (input.rationale.trim().length === 0) {
    throw new DecisionRefusal('A dismissal reason is required — the human gate refuses an empty one.', 400);
  }
  const { context: base } = locate(input);
  const edited = applyHumanEdits(base, input);
  const dismissed = dismiss(edited, input.rationale);
  return {
    outcome: 'DISMISSED',
    payloadHash: null,
    approvalActor: null,
    approvalAt: null,
    dismissedReason: dismissed.dismissedReason,
    eligibility: null,
    context: projectContext(dismissed)
  };
}

export { REQUIRED_MANUFACTURING_DECISION_VARIABLES };
