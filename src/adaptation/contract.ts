/**
 * PENOCH ADAPTATION CONTRACT — contract factory and mutators.
 *
 * Builds empty/raw contracts and applies human-gated updates. AI proposals may
 * be attached but never auto-apply. No domain ontology lives here.
 */
import type {
  AdaptationContract,
  AiProposal,
  Chronology,
  Confounder,
  DatasetIdentity,
  EvidenceFamily,
  HumanApproval,
  LeakageClassification,
  ObservedBehavior,
  RoleAssignment,
  SystemIdentity
} from './types.js';
import { ADAPTATION_CONTRACT_VERSION } from './types.js';
import { transition } from './lifecycle.js';
import { assertChronologyPresent } from './causality.js';
import { validateContract } from './validation.js';
import { buildAdapterSpec, type AdapterSpecContext } from './adapter-spec.js';
import { createAiProposal, approveAiProposal, assertNoUnapprovedApplied } from './ai-proposal.js';

const emptyLeakage = (): LeakageClassification => ({
  futureInformationRisk: false,
  targetLeakage: false,
  evaluationProtocolLeakage: false,
  ageTimeProxyRisk: false,
  regimeProxyRisk: false,
  derivedVariableLeakage: false,
  note: 'Not yet assessed.'
});

const emptyChronology = (): Chronology => ({
  timeField: '',
  kind: 'sequence-index',
  asyncVariables: false,
  samplingNote: 'Not yet assessed.',
  checkpointPolicy: 'Not yet chosen. Causality: state at t consumes only information <= t.',
  gapsHandling: 'Not yet decided.',
  duplicateHandling: 'Not yet decided.',
  causalityNote: 'State at checkpoint t may consume only information available at or before t.'
});

const emptySystem = (): SystemIdentity => ({
  mode: 'column',
  systemField: null,
  constantSystemId: null,
  multiSystem: false
});

/** Create a brand-new contract in RAW state. */
export function createRawContract(dataset: DatasetIdentity): AdaptationContract {
  return {
    version: ADAPTATION_CONTRACT_VERSION,
    state: 'RAW',
    dataset,
    systemIdentity: emptySystem(),
    chronology: emptyChronology(),
    roles: [],
    leakage: emptyLeakage(),
    behaviors: [],
    evidenceFamilies: [],
    confounders: [],
    approvals: null,
    aiProposals: [],
    adapterSpec: null,
    lifecycleLog: []
  };
}
/** Mark PROFILED after a factual profile has been produced (no interpretation). */
export function markProfiled(contract: AdaptationContract, by: string, now: string): AdaptationContract {
  return transition(contract, 'PROFILED', by, now);
}

/** Apply human-declared system identity + chronology + roles → MAPPED. */
export function applyMapping(
  contract: AdaptationContract,
  systemIdentity: SystemIdentity,
  chronology: Chronology,
  roles: readonly RoleAssignment[],
  by: string,
  now: string
): AdaptationContract {
  assertChronologyPresent(chronology.timeField);
  if (systemIdentity.mode === 'column' && !systemIdentity.systemField) {
    throw new Error('adaptation: column system identity requires systemField.');
  }
  if (systemIdentity.mode === 'constant' && !systemIdentity.constantSystemId) {
    throw new Error('adaptation: constant system identity requires constantSystemId.');
  }
  const next: AdaptationContract = {
    ...contract,
    systemIdentity,
    chronology,
    roles: [...roles]
  };
  return transition(next, 'MAPPED', by, now);
}

export function applyCharacterization(
  contract: AdaptationContract,
  behaviors: readonly ObservedBehavior[],
  leakage: LeakageClassification,
  confounders: readonly Confounder[],
  by: string,
  now: string
): AdaptationContract {
  const next: AdaptationContract = {
    ...contract,
    behaviors: [...behaviors],
    leakage,
    confounders: [...confounders]
  };
  return transition(next, 'CHARACTERIZED', by, now);
}

export function proposeEvidence(
  contract: AdaptationContract,
  families: readonly EvidenceFamily[],
  by: string,
  now: string
): AdaptationContract {
  for (const f of families) {
    if (f.signalDeltaAssigned) {
      throw new Error(
        `adaptation: evidence family '${f.id}' must not carry signalDeltaAssigned=true at proposal time.`
      );
    }
  }
  const next: AdaptationContract = { ...contract, evidenceFamilies: [...families] };
  return transition(next, 'EVIDENCE_PROPOSED', by, now);
}

export function attachAiProposal(contract: AdaptationContract, proposal: AiProposal): AdaptationContract {
  if (proposal.approvedByHuman) {
    throw new Error(
      'adaptation: attachAiProposal rejects already-approved proposals; use approve path separately.'
    );
  }
  return { ...contract, aiProposals: [...contract.aiProposals, proposal] };
}

export function humanApproveAiProposal(
  contract: AdaptationContract,
  proposalId: string,
  approver: string
): AdaptationContract {
  const idx = contract.aiProposals.findIndex((p) => p.id === proposalId);
  if (idx < 0) throw new Error(`adaptation: unknown AI proposal id '${proposalId}'.`);
  const approved = approveAiProposal(contract.aiProposals[idx]!, approver);
  const next = [...contract.aiProposals];
  next[idx] = approved;
  return { ...contract, aiProposals: next };
}

export function humanApprove(
  contract: AdaptationContract,
  approvals: HumanApproval,
  by: string,
  now: string
): AdaptationContract {
  if (
    !approvals.roleAssignmentsBy ||
    !approvals.chronologyBy ||
    !approvals.evidenceInterpretationBy ||
    !approvals.evaluationFirewallBy ||
    !approvals.adapterSpecBy
  ) {
    throw new Error('adaptation: human approval requires all five approval actors to be non-empty.');
  }
  assertNoUnapprovedApplied(contract.aiProposals, []);
  const next: AdaptationContract = { ...contract, approvals };
  return transition(next, 'HUMAN_APPROVED', by, now);
}

export function finalizeAdapterSpec(
  contract: AdaptationContract,
  ctx: AdapterSpecContext,
  by: string,
  now: string
): AdaptationContract {
  const spec = buildAdapterSpec(contract, ctx);
  const next: AdaptationContract = { ...contract, adapterSpec: spec };
  const advanced = transition(next, 'ADAPTER_SPEC_READY', by, now);
  const check = validateContract(advanced);
  if (!check.ok) {
    throw new Error(
      `adaptation: adapter-spec validation failed: ${check.issues.map((i) => i.code).join(', ')}`
    );
  }
  return advanced;
}

export function markImplemented(contract: AdaptationContract, by: string, now: string): AdaptationContract {
  if (!contract.adapterSpec) {
    throw new Error('adaptation: cannot mark IMPLEMENTED without an adapterSpec.');
  }
  return transition(contract, 'IMPLEMENTED', by, now);
}

export function markEvaluated(contract: AdaptationContract, by: string, now: string): AdaptationContract {
  return transition(contract, 'EVALUATED', by, now);
}

export function markNotReady(contract: AdaptationContract, by: string, now: string): AdaptationContract {
  return transition(contract, 'NOT_READY', by, now);
}

/**
 * Replace role assignments without inventing meanings. Unresolved fields must
 * stay explicit (rationale required). Does not advance lifecycle by itself —
 * the Lab may call this while the contract remains MAPPED / CHARACTERIZED /
 * EVIDENCE_PROPOSED so humans can edit roles before approval.
 */
export function updateRoles(
  contract: AdaptationContract,
  roles: readonly RoleAssignment[]
): AdaptationContract {
  for (const r of roles) {
    if (r.role === 'UNRESOLVED' && !r.rationale) {
      throw new Error(`adaptation: UNRESOLVED field '${r.field}' requires a rationale.`);
    }
  }
  // Reject duplicate field assignments.
  const seen = new Set<string>();
  for (const r of roles) {
    if (seen.has(r.field)) throw new Error(`adaptation: duplicate role assignment for '${r.field}'.`);
    seen.add(r.field);
  }
  return { ...contract, roles: [...roles], approvals: null };
}

export { createAiProposal, buildAdapterSpec };
export type { AdapterSpecContext };


