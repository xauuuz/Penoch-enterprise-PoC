/**
 * VISUAL LAB — shared view model (server <-> client).
 *
 * This file is a PROJECTION LAYER ONLY. It contains no thresholds, no
 * classification, no aggregation policy and no domain semantics. Every value
 * that appears here was produced by the frozen PENOCH core, by an existing
 * domain adapter, or by the existing Milestone-5 handoff layer — the lab
 * never recomputes any of it.
 */

// ── Datasets ────────────────────────────────────────────────────────────────

export type DatasetOrigin = 'builtin' | 'user';
export type DatasetFormat = 'csv' | 'json' | 'mat' | 'text';
/** UNMAPPED datasets can be inspected but can NEVER be run through PENOCH. */
export type AdapterStatus = 'MAPPED' | 'UNMAPPED';

export interface PipelineDescriptor {
  readonly id: string;
  readonly label: string;
  readonly adapterVersion: string;
  readonly description: string;
  /** Post-confirmation adapter policy applied inside the pipeline, if any. */
  readonly policyNote: string | null;
  /** The pipeline the lab pre-selects for this dataset. */
  readonly isDefault: boolean;
}

export interface DatasetSummary {
  readonly id: string;
  readonly name: string;
  readonly origin: DatasetOrigin;
  readonly format: DatasetFormat;
  readonly sourcePath: string;
  readonly entityLabel: string;
  readonly systemCount: number;
  readonly chronologyUnit: string;
  readonly chronologyStatus: string;
  readonly chronologyRange: { readonly from: number; readonly to: number } | null;
  readonly adapterStatus: AdapterStatus;
  readonly adapterId: string | null;
  readonly pipelines: readonly PipelineDescriptor[];
  /** NAMES ONLY. Evaluation VALUES never travel on this payload. */
  readonly evaluationFields: readonly string[];
  readonly evaluationAvailable: boolean;
  readonly notes: readonly string[];
}

export type VariableRole =
  | 'identifier'
  | 'chronology'
  | 'measurement'
  | 'condition'
  | 'evaluation'
  | 'unmapped';

export interface VariableProfile {
  readonly name: string;
  readonly role: VariableRole;
  readonly type: 'number' | 'string' | 'boolean' | 'series' | 'mixed' | 'empty';
  readonly count: number;
  readonly missing: number;
  readonly unique: number;
  readonly min: number | null;
  readonly max: number | null;
  /** Suppressed (empty) for evaluation-only fields. */
  readonly sampleValues: readonly string[];
  readonly potentialChronology: boolean;
}

export interface SystemSummary {
  readonly id: string;
  readonly label: string;
  readonly sampleCount: number;
  readonly chronologyFrom: number | null;
  readonly chronologyTo: number | null;
}

export interface DatasetInspection {
  readonly dataset: DatasetSummary;
  readonly systems: readonly SystemSummary[];
  readonly variables: readonly VariableProfile[];
  readonly samplingNote: string;
  readonly gaps: readonly string[];
}

/** RAW measured values only. Never carries evaluation-only fields. */
export interface RawSeries {
  readonly name: string;
  readonly unitNote: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

export interface RawSeriesPayload {
  readonly datasetId: string;
  readonly systemId: string;
  readonly chronologyUnit: string;
  readonly derivationNote: string;
  readonly series: readonly RawSeries[];
}

// ── PENOCH run projection ───────────────────────────────────────────────────

export type RunMode = 'BENCHMARK' | 'HUMAN';

export interface LabSignalDef {
  readonly id: string;
  readonly label: string;
  readonly minimum: number;
  readonly maximum: number;
  readonly baseline: number;
}

export interface LabMetricDef {
  readonly id: string;
  readonly label: string;
  readonly minimum: number;
  readonly maximum: number;
}

export interface LabSignalState {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly baseline: number;
  readonly deltaFromBaseline: number;
  readonly deltaFromPrevious: number | null;
  readonly minimum: number;
  readonly maximum: number;
  readonly clamped: boolean;
}

export interface LabMetricState {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly deltaFromPrevious: number | null;
  readonly minimum: number;
  readonly maximum: number;
}

export interface LabPhaseState {
  readonly id: string;
  readonly label: string;
  readonly confidence: string;
  readonly confidenceMethod: string;
  readonly gate: { readonly required: number; readonly actual: number } | null;
}

export interface LabDirectionState {
  readonly value: string;
  readonly compatible: boolean;
  readonly incompatibilityReasons: readonly string[];
  readonly explanation: string;
  readonly policy: string;
}

export interface LabMaterialChange {
  readonly id: string;
  readonly type: string;
  readonly severity: string;
  readonly label: string;
  readonly explanation: string;
  readonly affectedSignals: readonly string[];
  readonly affectedMetrics: readonly string[];
  readonly supportingObservationIds: readonly string[];
}

export interface LabDecisionCandidate {
  readonly id: string;
  readonly triggerRuleId: string;
  readonly proposedQuestion: string;
  readonly snapshotId: string;
  readonly status: string;
  readonly changeTypes: readonly string[];
  readonly severities: readonly string[];
  readonly materialChangeIds: readonly string[];
  readonly observationIds: readonly string[];
}

export interface LabEffectiveImpact {
  readonly signalId: string;
  readonly signalLabel: string;
  readonly configuredDelta: number;
  readonly multiplier: number;
  readonly effectiveImpact: number;
}

export interface LabObservation {
  /** CandidateObservation id — the identity human review is recorded against. */
  readonly id: string;
  readonly type: string;
  readonly typeLabel: string;
  readonly statement: string;
  readonly polarity: string;
  readonly confidence: string;
  readonly adapterVersion: string;
  readonly chronology: number | null;
  /** DISPLAY-ONLY correlation grouping key derived from evidence provenance. */
  readonly sourceKey: string;
  readonly sourceLabel: string;
  readonly evidenceRefs: readonly {
    readonly id: string;
    readonly sourceType: string;
    readonly sourceId: string;
    readonly location: string;
  }[];
  /** Empty when the observation did not enter the engine at this checkpoint. */
  readonly effectiveImpacts: readonly LabEffectiveImpact[];
  readonly enteredEngine: boolean;
  readonly suppressionReason: string | null;
  readonly firstSeenAtCheckpoint: number;
}

export interface LabCheckpoint {
  readonly index: number;
  readonly chronology: number;
  readonly snapshotId: string;
  readonly signals: readonly LabSignalState[];
  readonly metrics: readonly LabMetricState[];
  readonly phase: LabPhaseState;
  readonly direction: LabDirectionState;
  readonly materialChanges: readonly LabMaterialChange[];
  readonly decisionCandidates: readonly LabDecisionCandidate[];
  readonly observations: readonly LabObservation[];
  readonly newObservationIds: readonly string[];
  readonly observationsEnteringEngine: number;
  readonly confirmedObservationCount: number;
}

export interface HumanRunAvailability {
  readonly available: boolean;
  readonly reason: string | null;
}

export interface LabRun {
  readonly runKey: string;
  readonly mode: RunMode;
  readonly datasetId: string;
  readonly systemId: string;
  readonly pipelineId: string;
  readonly pipelineLabel: string;
  readonly adapterVersion: string;
  readonly engineVersion: string;
  readonly domainId: string;
  readonly domainModelVersion: string;
  readonly domainModelHash: string;
  readonly chronologyUnit: string;
  readonly policyNote: string | null;
  readonly signalDefs: readonly LabSignalDef[];
  readonly metricDefs: readonly LabMetricDef[];
  readonly checkpoints: readonly LabCheckpoint[];
  readonly humanRun: HumanRunAvailability;
  /** Present on HUMAN runs: how the replay was constrained. */
  readonly humanRunNote: string | null;
}

// ── Evaluation-only data (ground truth) ─────────────────────────────────────

export interface EvaluationPayload {
  readonly datasetId: string;
  readonly systemId: string;
  readonly available: boolean;
  readonly unavailableReason: string | null;
  readonly banner: string;
  readonly fields: readonly {
    readonly name: string;
    readonly description: string;
    readonly points: readonly { readonly x: number; readonly y: number }[];
    readonly scalar: number | null;
  }[];
}

// ── Human review ────────────────────────────────────────────────────────────

export type EvidenceJudgment = 'CONFIRM' | 'REJECT' | 'UNSURE';

export interface EvidenceReviewRecord {
  readonly datasetId: string;
  readonly systemId: string;
  readonly pipelineId: string;
  readonly checkpoint: number;
  readonly observationId: string;
  readonly judgment: EvidenceJudgment;
  readonly notes: string;
  readonly actor: string;
  readonly at: string;
  /** Server-determined from the reveal log — never supplied by the client. */
  readonly groundTruthRevealed: boolean;
}

export interface DecisionReviewRecord {
  readonly datasetId: string;
  readonly systemId: string;
  readonly pipelineId: string;
  readonly checkpoint: number;
  readonly decisionCandidateId: string;
  readonly contextSnapshotId: string;
  readonly outcome: 'APPROVED' | 'DISMISSED';
  readonly reviewedQuestion: string | null;
  readonly constraints: readonly { readonly key: string; readonly value: string }[];
  readonly unknowns: readonly { readonly key: string; readonly description: string }[];
  readonly rationale: string;
  readonly actor: string;
  readonly at: string;
  readonly payloadHash: string | null;
  readonly groundTruthRevealed: boolean;
}

// ── Decision review + SEUS eligibility ──────────────────────────────────────

export interface LabDecisionContext {
  readonly snapshotId: string;
  readonly status: string;
  readonly systemId: string;
  readonly penochSnapshotId: string;
  readonly decisionCandidateId: string;
  readonly engineVersion: string;
  readonly domainId: string;
  readonly domainModelVersion: string;
  readonly domainModelHash: string;
  readonly evidenceCutoff: { readonly unit: string; readonly value: number };
  readonly machineQuestion: string;
  readonly reviewedQuestion: string | null;
  readonly structuralState: {
    readonly phaseId: string;
    readonly phaseConfidence: string;
    readonly direction: string;
    readonly indexSignalId: string | null;
    readonly indexValue: number | null;
    readonly indexScale: { readonly minimum: number; readonly maximum: number } | null;
  };
  readonly materialChange: {
    readonly id: string;
    readonly type: string;
    readonly severity: string;
    readonly label: string;
  };
  readonly evidenceSummary: {
    readonly observationCount: number;
    readonly distinctSourceRuns: number;
    readonly distinctKinds: number;
    readonly kinds: readonly { readonly kind: string; readonly count: number }[];
    readonly confidenceMix: Readonly<Record<string, number>>;
    readonly structuralEvidenceAvailable: boolean;
    readonly structuralEvidenceIndependentlyValidated: boolean;
    readonly dependenceWarning: string | null;
  };
  readonly evidenceRefs: readonly {
    readonly id: string;
    readonly sourceType: string;
    readonly sourceId: string;
    readonly location: string;
  }[];
  readonly experimentalParameters: { readonly count: number; readonly allExperimental: boolean };
  readonly requiredDecisionVariables: readonly {
    readonly key: string;
    readonly description: string;
  }[];
}

export interface LabEligibility {
  readonly evaluable: boolean;
  readonly missing: readonly string[];
  readonly limitations: readonly string[];
  readonly structuralEvidenceAvailable: boolean;
  readonly structuralEvidenceIndependentlyValidated: boolean;
  readonly decisionVariablesComplete: boolean;
  readonly refusalReason: string | null;
}

export interface ApprovalOutcome {
  readonly outcome: 'APPROVED' | 'DISMISSED';
  readonly payloadHash: string | null;
  readonly approvalActor: string | null;
  readonly approvalAt: string | null;
  readonly dismissedReason: string | null;
  readonly eligibility: LabEligibility | null;
  readonly context: LabDecisionContext;
}

// ── Add-dataset workflow ────────────────────────────────────────────────────

export interface FieldProfile {
  readonly name: string;
  readonly type: 'number' | 'string' | 'boolean' | 'mixed' | 'empty';
  readonly count: number;
  readonly missing: number;
  readonly missingPct: number;
  readonly unique: number;
  readonly min: number | null;
  readonly max: number | null;
  readonly sampleValues: readonly string[];
  readonly potentialChronology: boolean;
  readonly chronologyHint: string | null;
}

export interface FileProfile {
  readonly path: string;
  readonly format: 'csv' | 'json';
  readonly rowCount: number;
  readonly fields: readonly FieldProfile[];
  readonly warnings: readonly string[];
}

export type ChronologyType = 'integer-sequence' | 'datetime' | 'elapsed-numeric';

/**
 * How a row's system/entity id is determined.
 * 'column'   — read from `systemField` on each row (the original, still-default behavior).
 * 'constant' — every row belongs to the single system named by `constantSystemId`
 *              (for single-system datasets, e.g. one raceway or one machine with no id column).
 */
export type SystemIdentityMode = 'column' | 'constant';

export interface DatasetManifest {
  readonly id: string;
  readonly name: string;
  readonly format: 'csv' | 'json';
  readonly sourcePath: string;
  /** Only meaningful when systemIdentity is 'column'; '' in 'constant' mode. */
  readonly systemField: string;
  readonly timeField: string;
  readonly timeUnit: ChronologyType;
  readonly measurements: readonly string[];
  readonly conditions: readonly string[];
  readonly evaluationOnly: readonly string[];
  readonly adapterStatus: AdapterStatus;
  readonly adapterId: string | null;
  readonly createdAt: string;
  readonly createdBy: string;
  /** Absent on manifests written before this field existed — treat as 'column'. */
  readonly systemIdentity?: SystemIdentityMode;
  /** Required (non-empty) when systemIdentity is 'constant'; null otherwise. */
  readonly constantSystemId?: string | null;
  /**
   * When true, identity/chronology/roles are not yet human-declared.
   * Missing mappings are Adaptation blockers, not ingest errors.
   * Absent/false on completed manifests (backward compatible).
   */
  readonly provisional?: boolean;
}

export interface ManifestValidationIssue {
  readonly field: string;
  readonly code: string;
  readonly message: string;
}

export interface ManifestValidationResult {
  readonly ok: boolean;
  readonly issues: readonly ManifestValidationIssue[];
}

export interface ApiError {
  readonly error: string;
  readonly detail?: string;
}

// ── Adaptation Contract (Lab projection over src/adaptation/) ─────────────────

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

export type AdaptationVariableRole =
  | 'IDENTITY'
  | 'CHRONOLOGY'
  | 'MEASUREMENT'
  | 'REGIME'
  | 'CONTEXT'
  | 'EVALUATION_ONLY'
  | 'FORBIDDEN'
  | 'UNRESOLVED';

export interface AdaptationRoleAssignment {
  readonly field: string;
  readonly role: AdaptationVariableRole;
  readonly rationale?: string;
}

export interface AdaptationView {
  readonly datasetId: string;
  readonly state: AdaptationState;
  readonly lifecycle: readonly AdaptationState[];
  readonly canRunPENOCH: boolean;
  readonly runnabilityBlocker: string | null;
  readonly adapterSpecReady: boolean;
  readonly profile: {
    readonly rowCount: number;
    readonly fields: readonly {
      readonly name: string;
      readonly type: string;
      readonly missing: number;
      readonly missingPct: number;
      readonly unique: number;
      readonly candidateChronology: boolean;
      readonly candidateEntityId: boolean;
      readonly regimeLike: boolean;
      readonly chronologyHint: string | null;
      readonly sampleValues: readonly string[];
    }[];
    readonly warnings: readonly string[];
  } | null;
  readonly roles: readonly AdaptationRoleAssignment[];
  readonly leakageFlags: {
    readonly evaluationOnly: readonly string[];
    readonly forbidden: readonly string[];
    readonly unresolved: readonly string[];
  };
  readonly validationIssues: readonly { readonly field: string; readonly code: string; readonly message: string }[];
  readonly approvals: {
    readonly roleAssignmentsBy: string;
    readonly chronologyBy: string;
    readonly evidenceInterpretationBy: string;
    readonly evaluationFirewallBy: string;
    readonly adapterSpecBy: string;
    readonly approvedAt: string;
  } | null;
  readonly aiProposals: readonly {
    readonly id: string;
    readonly kind: string;
    readonly proposal: string;
    readonly basis: string;
    readonly approvedByHuman: boolean;
    readonly status: 'PROPOSED' | 'HUMAN_APPROVED';
  }[];
  readonly adapterSpec: {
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
  } | null;
  readonly evidenceFamilies: readonly unknown[];
  readonly contract: unknown;
}

