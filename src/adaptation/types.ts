/**
 * PENOCH ADAPTATION CONTRACT v1 — types & schema.
 *
 * Versioned, machine-readable onboarding contract. No domain ontology.
 * Evidence families never carry automatic signal deltas.
 */

export const ADAPTATION_CONTRACT_VERSION = 'v1';

export type AdaptationState =
  | 'RAW'
  | 'PROFILED'
  | 'MAPPED'
  | 'CHARACTERIZED'
  | 'EVIDENCE_PROPOSED'
  | 'HUMAN_APPROVED'
  | 'ADAPTER_SPEC_READY'
  | 'IMPLEMENTED'
  | 'EVALUATED'
  | 'NOT_READY';

export type RunnableState = Extract<AdaptationState, 'IMPLEMENTED' | 'EVALUATED'>;

export interface DatasetIdentity {
  readonly id: string;
  readonly source: string;
  readonly versionOrHash: string;
  readonly provenanceNote: string;
}

export const SYSTEM_IDENTITY_MODES = ['column', 'constant'] as const;
export type SystemIdentityMode = (typeof SYSTEM_IDENTITY_MODES)[number];

export interface SystemIdentity {
  readonly mode: SystemIdentityMode;
  readonly systemField: string | null;
  readonly constantSystemId: string | null;
  readonly multiSystem: boolean;
}

export type ChronologyKind =
  | 'timestamp-absolute'
  | 'timestamp-relative'
  | 'sequence-index'
  | 'mixed';

export interface Chronology {
  readonly timeField: string;
  readonly kind: ChronologyKind;
  readonly asyncVariables: boolean;
  readonly samplingNote: string;
  readonly checkpointPolicy: string;
  readonly gapsHandling: string;
  readonly duplicateHandling: string;
  readonly causalityNote: string;
}

export const VARIABLE_ROLES = [
  'IDENTITY',
  'CHRONOLOGY',
  'MEASUREMENT',
  'REGIME',
  'CONTEXT',
  'EVALUATION_ONLY',
  'FORBIDDEN',
  'UNRESOLVED'
] as const;
export type VariableRole = (typeof VARIABLE_ROLES)[number];

export interface RoleAssignment {
  readonly field: string;
  readonly role: VariableRole;
  readonly rationale?: string;
}
export interface LeakageClassification {
  readonly futureInformationRisk: boolean;
  readonly futureInformationNote?: string;
  readonly targetLeakage: boolean;
  readonly targetLeakageNote?: string;
  readonly evaluationProtocolLeakage: boolean;
  readonly evaluationProtocolNote?: string;
  readonly ageTimeProxyRisk: boolean;
  readonly ageTimeProxyNote?: string;
  readonly regimeProxyRisk: boolean;
  readonly regimeProxyNote?: string;
  readonly derivedVariableLeakage: boolean;
  readonly derivedVariableNote?: string;
  readonly note?: string;
}

export const BEHAVIOR_PATTERNS = [
  'sustained_increase',
  'sustained_decrease',
  'stability',
  'excursion',
  'recovery',
  'persistent_deviation',
  'regime_conditioned_deviation',
  'cross_variable_divergence',
  'cross_variable_agreement'
] as const;
export type BehaviorPattern = (typeof BEHAVIOR_PATTERNS)[number];

export interface ObservedBehavior {
  readonly pattern: BehaviorPattern;
  readonly fields: readonly string[];
  readonly note: string;
}

export interface EvidenceFamily {
  readonly id: string;
  readonly sourceVariables: readonly string[];
  readonly behavior: BehaviorPattern;
  readonly measurementNote: string;
  readonly domainInterpretation: string;
  readonly structuralImpact: string;
  /** MUST stay false until adapter+domain assigns experimental delta. */
  readonly signalDeltaAssigned: boolean;
}

export const CONFOUNDER_KINDS = [
  'environmental',
  'regime',
  'chronology-age',
  'sampling-artifact',
  'intervention',
  'correlated-evidence'
] as const;
export type ConfounderKind = (typeof CONFOUNDER_KINDS)[number];

export interface Confounder {
  readonly id: string;
  readonly kind: ConfounderKind;
  readonly fieldRef?: string;
  readonly note: string;
}

export interface HumanApproval {
  readonly roleAssignmentsBy: string;
  readonly chronologyBy: string;
  readonly evidenceInterpretationBy: string;
  readonly evaluationFirewallBy: string;
  readonly adapterSpecBy: string;
  readonly approvedAt: string;
}

export interface AdapterSpec {
  readonly datasetId: string;
  readonly adapterVersion: string;
  readonly systemRule: string;
  readonly checkpointRule: string;
  readonly permittedFields: readonly string[];
  readonly forbiddenOrEvaluationFields: readonly string[];
  readonly baselineStrategy: string;
  readonly evidenceFamilyIds: readonly string[];
  readonly regimeConditioning: string | null;
  readonly persistenceRecoverySemantics: string | null;
  readonly provenanceRequirement: string;
  readonly knownConfounders: readonly string[];
  readonly unresolvedQuestions: readonly string[];
}

export interface AiProposal {
  readonly id: string;
  readonly kind: 'role' | 'domain-meaning' | 'confounder' | 'evidence-question' | 'documentation';
  readonly targetField?: string;
  readonly proposal: string;
  readonly basis: string;
  readonly approvedByHuman: boolean;
}

export interface LifecycleLogEntry {
  readonly from: AdaptationState;
  readonly to: AdaptationState;
  readonly at: string;
  readonly by: string;
}

export interface AdaptationContract {
  readonly version: typeof ADAPTATION_CONTRACT_VERSION;
  readonly state: AdaptationState;
  readonly dataset: DatasetIdentity;
  readonly systemIdentity: SystemIdentity;
  readonly chronology: Chronology;
  readonly roles: readonly RoleAssignment[];
  readonly leakage: LeakageClassification;
  readonly behaviors: readonly ObservedBehavior[];
  readonly evidenceFamilies: readonly EvidenceFamily[];
  readonly confounders: readonly Confounder[];
  readonly approvals: HumanApproval | null;
  readonly aiProposals: readonly AiProposal[];
  readonly adapterSpec: AdapterSpec | null;
  readonly lifecycleLog: readonly LifecycleLogEntry[];
}

