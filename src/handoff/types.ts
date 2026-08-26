/**
 * MILESTONE 5 — HANDOFF LAYER TYPES.
 *
 * Lives OUTSIDE src/penoch/ (the frozen core is not touched by this pass).
 * Purpose: carry a single approved decision from PENOCH to a downstream
 * evaluator (SEUS) without (a) requiring free-text human input, (b)
 * fabricating missing operational/economic facts, (c) re-presenting
 * correlated PENOCH evidence as if it were independent, or (d) letting
 * PENOCH itself authorize anything.
 *
 * PENOCH MAY PROPOSE. PENOCH MAY NOT AUTHORIZE.
 *
 * `ApprovedDecisionContext` is producible ONLY by `humanGate.ts:approve()`.
 * The boundary is enforced two ways, deliberately stronger than the core's
 * own `ValidatedDomainBranded` (which is compile-time-only via `as`):
 *   1. a compile-time phantom brand (same idiom as `domain.ts`), AND
 *   2. a real runtime symbol-keyed property that `assertApprovedContext()`
 *      checks, so a stray `as ApprovedDecisionContext` cast still fails at
 *      runtime the moment it reaches `eligibility.ts`.
 */
import type { ConfidenceLevel } from '../penoch/types/observations.js';
import type { MaterialChangeType } from '../penoch/types/changes.js';
import type { Severity } from '../penoch/types/parameters.js';

// ── Evidence cutoff ──────────────────────────────────────────────────────────

/** The adapter-defined temporal unit at which evidence was frozen (e.g. run/cycle). */
export interface EvidenceCutoff {
  readonly unit: string;
  readonly value: number;
}

// ── Evidence summary (dependence made visible, never solved) ───────────────

export interface EvidenceKindCount {
  readonly kind: string;
  readonly count: number;
}

/**
 * Describes the confirmed-observation set behind this decision WITHOUT
 * treating observation count as a proxy for independent corroboration.
 * `structuralEvidenceIndependentlyValidated` is an architectural constant:
 * PENOCH v0.1.0 has no evidence-identity, family, source-event, or
 * dependence-weighting mechanism (Milestone 5 audit §3–4), so it is ALWAYS
 * false — never computed per-case, never something a good case can "earn".
 */
export interface EvidenceSummary {
  readonly observationCount: number;
  readonly distinctSourceRuns: number;
  readonly distinctKinds: number;
  readonly kinds: readonly EvidenceKindCount[];
  readonly confidenceMix: Readonly<Record<ConfidenceLevel, number>>;
  readonly structuralEvidenceAvailable: boolean;
  readonly structuralEvidenceIndependentlyValidated: false;
  /** Non-null when the evidence set exhibits DETECTED correlation (fewer
   *  distinct sources than observations). Null does not mean "independent" —
   *  it means no correlation was detectable from available metadata. */
  readonly dependenceWarning: string | null;
}

// ── Structural state (compressed, not dumped) ───────────────────────────────

/**
 * The minimal PENOCH structural read relevant to one decision. Deliberately
 * excludes the full signal/metric arrays and the impact ledger (Milestone 5
 * audit §7, §13): those are reachable via `penochSnapshotId` for an auditor,
 * but add no information a downstream evaluator should weigh independently.
 */
export interface StructuralState {
  readonly phaseId: string;
  readonly phaseConfidence: ConfidenceLevel | 'NONE';
  readonly direction: string;
  /** The signal or metric the triggering material change was actually about.
   *  Null for PHASE_TRANSITION changes, which name no single target. */
  readonly indexSignalId: string | null;
  readonly indexValue: number | null;
  readonly indexScale: { readonly minimum: number; readonly maximum: number } | null;
}

export interface TriggeringMaterialChange {
  readonly id: string;
  readonly type: MaterialChangeType;
  readonly severity: Severity;
  readonly label: string;
}

// ── Provenance (references only, never re-stated evidence) ─────────────────

export interface EvidenceReferenceLite {
  readonly id: string;
  readonly sourceType: string;
  readonly sourceId: string;
  readonly location: string;
}

// ── Experimental-parameter disclosure ───────────────────────────────────────

export interface ExperimentalParameterSummary {
  readonly count: number;
  readonly allExperimental: boolean;
}

// ── Human-supplied content ──────────────────────────────────────────────────

export interface HumanConstraint {
  readonly key: string;
  readonly value: string;
  readonly providedBy: string;
  readonly providedAt: string;
}

export interface UnknownDecisionVariable {
  readonly key: string;
  readonly description: string;
}

// ── Decision context (PENDING/DISMISSED — never "APPROVED" itself) ─────────

export type DecisionContextStatus = 'PENDING' | 'DISMISSED';

/**
 * The proposed, human-reviewable, NOT-YET-AUTHORIZED handoff payload. Built
 * once by `buildContext.ts` from a real ComputeStateResult + DecisionCandidate;
 * mutated only through the narrow `humanGate.ts` functions (each returns a
 * NEW object — nothing here is ever mutated in place).
 */
export interface DecisionContextSnapshot {
  readonly snapshotId: string;
  readonly status: DecisionContextStatus;

  readonly domainId: string;
  readonly domainModelVersion: string;
  readonly domainModelHash: string;
  readonly engineVersion: string;

  readonly systemId: string;
  readonly penochSnapshotId: string;
  readonly decisionCandidateId: string;
  readonly evidenceCutoff: EvidenceCutoff;

  readonly machineQuestion: string;
  readonly reviewedQuestion: string | null;

  readonly structuralState: StructuralState;
  readonly materialChange: TriggeringMaterialChange;
  readonly evidenceSummary: EvidenceSummary;
  readonly evidenceRefs: readonly EvidenceReferenceLite[];
  readonly experimentalParameters: ExperimentalParameterSummary;

  readonly humanConstraints: readonly HumanConstraint[];
  readonly unknowns: readonly UnknownDecisionVariable[];

  readonly createdAt: string;
  readonly dismissedReason: string | null;
}

// ── Approval ─────────────────────────────────────────────────────────────

export interface ApprovalRecord {
  readonly actor: string;
  readonly at: string;
  readonly rationale: string;
  /** Observation ids the approving actor is attesting they reviewed. */
  readonly observationIdsSeen: readonly string[];
}

declare const APPROVED_DECISION_CONTEXT_BRAND: unique symbol;
/** Runtime-checkable companion to the compile-time brand above. Not exported —
 *  only humanGate.ts (same module graph) can set it via a local symbol value. */
export const APPROVED_RUNTIME_MARK = Symbol('penoch.handoff.approved-decision-context');

export interface ApprovedDecisionContext {
  readonly context: DecisionContextSnapshot;
  readonly approval: ApprovalRecord;
  readonly payloadHash: string;
  readonly [APPROVED_DECISION_CONTEXT_BRAND]: true;
  readonly [APPROVED_RUNTIME_MARK]: true;
}

/**
 * Runtime gate: throws unless `value` actually carries the runtime mark set
 * by `humanGate.ts:approve()`. A bare `as ApprovedDecisionContext` cast
 * satisfies the compiler but NOT this check — the eligibility boundary does
 * not trust the type system alone.
 */
export function assertApprovedContext(value: unknown): asserts value is ApprovedDecisionContext {
  if (
    typeof value !== 'object' ||
    value === null ||
    (value as Record<PropertyKey, unknown>)[APPROVED_RUNTIME_MARK] !== true
  ) {
    throw new Error(
      'HANDOFF REFUSAL: value is not an ApprovedDecisionContext produced by humanGate.approve(). ' +
        'PENOCH may propose; PENOCH may not authorize.'
    );
  }
}
