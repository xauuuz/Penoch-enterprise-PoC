/**
 * MILESTONE 5 — PURE DECISION-CONTEXT BUILDER.
 *
 * (ComputeStateResult, DecisionCandidate, evidenceCutoff) → DecisionContextSnapshot
 *
 * Pure. Deterministic. No network, no LLM, no `Date.now()` (clock/id are
 * injected, matching the PENOCH core's own idiom). Never reads anything the
 * caller did not already leakage-gate — this module trusts `computeResult` to
 * already reflect only evidence up to `evidenceCutoff` (the same `upToRun`/
 * `upToCycle` gate the adapters already enforce and the existing test suite
 * already verifies); it adds no new leakage surface of its own.
 *
 * Does NOT mutate the PENOCH ComputeStateResult, the DecisionCandidate, or
 * any confirmed observation. Does NOT modify src/penoch/.
 */
import type { ComputeStateResult } from '../penoch/core/engine.js';
import type { DecisionCandidate } from '../penoch/types/decisions.js';
import type { ConfirmedObservation, ConfidenceLevel } from '../penoch/types/observations.js';
import type { MaterialChange } from '../penoch/types/changes.js';
import type { IdGenerator } from '../penoch/core/ids.js';
import { observationSetHash } from '../penoch/snapshots/observationSetHash.js';
import type { ValidatedDomainBranded } from '../penoch/types/domain.js';
import type {
  DecisionContextSnapshot,
  EvidenceCutoff,
  EvidenceSummary,
  EvidenceKindCount,
  StructuralState,
  TriggeringMaterialChange,
  EvidenceReferenceLite,
  ExperimentalParameterSummary
} from './types.js';

export interface BuildDecisionContextInput {
  readonly computeResult: ComputeStateResult;
  readonly decisionCandidate: DecisionCandidate;
  readonly domain: ValidatedDomainBranded;
  readonly evidenceCutoff: EvidenceCutoff;
  /** Injected ISO-8601 clock — never read internally (spec-of-this-module §determinism). */
  readonly now: string;
  readonly generateId: IdGenerator;
  /** The confirmed observations actually used to compute `computeResult` (for
   *  the evidence-dependence descriptor). Must be the exact set the engine saw. */
  readonly confirmedObservations: readonly ConfirmedObservation[];
}

/**
 * Best-effort, adapter-agnostic "what physical source did this observation
 * come from" derivation. Prefers structured metadata (`run`, `evaluationCycle`)
 * used by the shipped adapters; falls back to the raw evidence location.
 *
 * Falling back to location UNDERSTATES correlation (each observation then
 * looks like a distinct source) rather than fabricating a grouping no adapter
 * declared — an honest degrade, not a guess.
 */
function sourceIdentityOf(obs: ConfirmedObservation): string {
  const meta = (obs.evidenceRefs[0]?.metadata ?? {}) as Record<string, unknown>;
  if (typeof meta.run === 'number' && Number.isFinite(meta.run)) return `run:${meta.run}`;
  if (typeof meta.evaluationCycle === 'number' && Number.isFinite(meta.evaluationCycle)) {
    return `cycle:${meta.evaluationCycle}`;
  }
  return obs.evidenceRefs[0]?.location ?? obs.id;
}

function buildEvidenceSummary(observations: readonly ConfirmedObservation[]): EvidenceSummary {
  const kindCounts = new Map<string, number>();
  const sourceIds = new Set<string>();
  const confidenceMix: Record<ConfidenceLevel, number> = { HIGH: 0, MEDIUM: 0, LOW: 0 };

  for (const obs of observations) {
    kindCounts.set(obs.type, (kindCounts.get(obs.type) ?? 0) + 1);
    sourceIds.add(sourceIdentityOf(obs));
    confidenceMix[obs.confidence] += 1;
  }

  const kinds: EvidenceKindCount[] = [...kindCounts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));

  const observationCount = observations.length;
  const distinctSourceRuns = sourceIds.size;

  // Detected correlation: strictly fewer distinct sources than observations
  // means at least one source produced more than one observation. This is a
  // DETECTION, not a computation of "how independent" the evidence is —
  // structuralEvidenceIndependentlyValidated stays false regardless.
  const dependenceWarning =
    observationCount > 0 && distinctSourceRuns < observationCount
      ? `${observationCount} observation(s) across ${kinds.length} evidence kind(s) originate from only ` +
        `${distinctSourceRuns} distinct source(s); PENOCH has no mechanism to distinguish this from ` +
        `${observationCount} independently corroborating observations (Milestone 5 audit §3).`
      : null;

  return {
    observationCount,
    distinctSourceRuns,
    distinctKinds: kinds.length,
    kinds,
    confidenceMix,
    structuralEvidenceAvailable: observationCount > 0,
    structuralEvidenceIndependentlyValidated: false,
    dependenceWarning
  };
}

/** Locate the material change this DecisionCandidate was actually raised for. */
function resolveTriggeringChange(
  computeResult: ComputeStateResult,
  candidate: DecisionCandidate
): MaterialChange {
  const changeId = candidate.supportingEvidence.materialChangeIds[0];
  const change = computeResult.materialChanges.find((c) => c.id === changeId);
  if (!change) {
    throw new Error(
      `HANDOFF BUILD ERROR: decision candidate '${candidate.id}' references material change ` +
        `'${changeId}' which is not present in the supplied ComputeStateResult.`
    );
  }
  return change;
}

function buildStructuralState(
  computeResult: ComputeStateResult,
  change: MaterialChange
): StructuralState {
  const { snapshot } = computeResult;
  // The "relevant index" is whatever the triggering change actually names —
  // never an adapter-specific guess (e.g. "the wear signal"). PHASE_TRANSITION
  // changes name no single target, so indexSignalId is honestly null there.
  const signalId = change.affectedSignals[0];
  const metricId = signalId ? undefined : change.affectedMetrics[0];

  let indexSignalId: string | null = null;
  let indexValue: number | null = null;
  let indexScale: { minimum: number; maximum: number } | null = null;

  if (signalId) {
    const sig = snapshot.signals.find((s) => s.signalId === signalId);
    if (sig) {
      indexSignalId = sig.signalId;
      indexValue = sig.value;
      indexScale = { ...sig.explanation.bounds };
    }
  } else if (metricId) {
    const met = snapshot.metrics.find((m) => m.metricId === metricId);
    if (met) {
      indexSignalId = met.metricId;
      indexValue = met.value;
      indexScale = { ...met.explanation.bounds };
    }
  }

  return {
    phaseId: snapshot.phase.phaseId,
    phaseConfidence: snapshot.phase.confidence,
    direction: snapshot.direction.value,
    indexSignalId,
    indexValue,
    indexScale
  };
}

/** Count ModelParameter-shaped leaves in the domain model (mirrors the pattern
 *  already used by tests/manufacturing/*.test.ts — not new domain knowledge). */
function summarizeExperimentalParameters(domain: ValidatedDomainBranded): ExperimentalParameterSummary {
  let count = 0;
  let allExperimental = true;
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node !== 'object' || node === null) return;
    const rec = node as Record<string, unknown>;
    if ('experimental' in rec && 'basis' in rec && 'modelVersion' in rec) {
      count += 1;
      if (rec.experimental !== true) allExperimental = false;
      return; // parameter leaves are not descended into further
    }
    for (const value of Object.values(rec)) walk(value);
  };
  walk(domain.model);
  return { count, allExperimental };
}

export function buildDecisionContext(input: BuildDecisionContextInput): DecisionContextSnapshot {
  const { computeResult, decisionCandidate, domain, evidenceCutoff, now, generateId, confirmedObservations } = input;

  if (decisionCandidate.snapshotId !== computeResult.snapshot.id) {
    throw new Error(
      `HANDOFF BUILD ERROR: decision candidate '${decisionCandidate.id}' was raised against snapshot ` +
        `'${decisionCandidate.snapshotId}', not the supplied snapshot '${computeResult.snapshot.id}'.`
    );
  }

  // Integrity: supplied confirmedObservations must be the exact set that produced the snapshot.
  const suppliedObsHash = observationSetHash(confirmedObservations);
  if (suppliedObsHash !== computeResult.snapshot.observationSetHash) {
    throw new Error(
      `HANDOFF BUILD ERROR: confirmedObservations hash '${suppliedObsHash}' does not match ` +
        `snapshot.observationSetHash '${computeResult.snapshot.observationSetHash}'. ` +
        `The supplied observations are not the set that produced this structural state.`
    );
  }

  // Integrity: supplied domain must be the exact model that produced the snapshot.
  if (domain.model.id !== computeResult.snapshot.domainModelId) {
    throw new Error(
      `HANDOFF BUILD ERROR: domain id '${domain.model.id}' does not match ` +
        `snapshot.domainModelId '${computeResult.snapshot.domainModelId}'.`
    );
  }
  if (domain.model.version !== computeResult.snapshot.domainModelVersion) {
    throw new Error(
      `HANDOFF BUILD ERROR: domain version '${domain.model.version}' does not match ` +
        `snapshot.domainModelVersion '${computeResult.snapshot.domainModelVersion}'.`
    );
  }
  if (domain.hash !== computeResult.snapshot.domainModelHash) {
    throw new Error(
      `HANDOFF BUILD ERROR: domain hash '${domain.hash}' does not match ` +
        `snapshot.domainModelHash '${computeResult.snapshot.domainModelHash}'.`
    );
  }

  const change = resolveTriggeringChange(computeResult, decisionCandidate);
  const structuralState = buildStructuralState(computeResult, change);
  const evidenceSummary = buildEvidenceSummary(confirmedObservations);

  const evidenceRefs: EvidenceReferenceLite[] = decisionCandidate.supportingEvidence.evidenceRefs.map((ref) => ({
    id: ref.id,
    sourceType: ref.sourceType,
    sourceId: ref.sourceId,
    location: ref.location
  }));

  const materialChange: TriggeringMaterialChange = {
    id: change.id,
    type: change.type,
    severity: change.severity,
    label: change.label
  };

  return {
    snapshotId: generateId(),
    status: 'PENDING',

    domainId: domain.model.id,
    domainModelVersion: computeResult.snapshot.domainModelVersion,
    domainModelHash: computeResult.snapshot.domainModelHash,
    engineVersion: computeResult.snapshot.engineVersion,

    systemId: computeResult.snapshot.systemId,
    penochSnapshotId: computeResult.snapshot.id,
    decisionCandidateId: decisionCandidate.id,
    evidenceCutoff,

    machineQuestion: decisionCandidate.proposedQuestion,
    reviewedQuestion: null,

    structuralState,
    materialChange,
    evidenceSummary,
    evidenceRefs,
    experimentalParameters: summarizeExperimentalParameters(domain),

    humanConstraints: [],
    unknowns: [],

    createdAt: now,
    dismissedReason: null
  };
}
