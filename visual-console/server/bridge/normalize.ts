/**
 * VISUAL LAB — projection of PENOCH output into the shared view model.
 *
 * PURE PROJECTION. Every number here was computed by the frozen core; this
 * module only renames, joins and flattens. It contains no thresholds, no
 * comparisons against thresholds, no severity logic, no direction logic.
 */
import type { CandidateObservation, ConfirmedObservation } from '../../../src/penoch/types/observations.js';
import type { ValidatedDomainBranded } from '../../../src/penoch/types/domain.js';
import { observationSetHash } from '../../../src/penoch/snapshots/observationSetHash.js';
import type {
  LabCheckpoint,
  LabDecisionCandidate,
  LabEffectiveImpact,
  LabMaterialChange,
  LabMetricDef,
  LabMetricState,
  LabObservation,
  LabRun,
  LabSignalDef,
  LabSignalState,
  RunMode
} from '../../shared/types.js';
import type { CheckpointRaw, LabPipeline, PipelineRun } from './types.js';

/**
 * DISPLAY-ONLY correlation key. Mirrors the provenance fields the shipped
 * adapters already stamp on their evidence references. It groups observations
 * for the reviewer's eye; it is NOT a dependence computation and it never
 * feeds the engine. The authoritative dependence statement shown in the
 * Decision Review panel comes from `buildDecisionContext`, not from here.
 */
export function displaySourceKey(obs: CandidateObservation | ConfirmedObservation): {
  key: string;
  label: string;
} {
  const meta = (obs.evidenceRefs[0]?.metadata ?? {}) as Record<string, unknown>;
  if (typeof meta.run === 'number' && Number.isFinite(meta.run)) {
    return { key: `run:${meta.run}`, label: `source run ${meta.run}` };
  }
  if (typeof meta.evaluationCycle === 'number' && Number.isFinite(meta.evaluationCycle)) {
    return { key: `cycle:${meta.evaluationCycle}`, label: `source cycle ${meta.evaluationCycle}` };
  }
  if (typeof meta.checkpointDay === 'number' && Number.isFinite(meta.checkpointDay)) {
    return { key: `day:${meta.checkpointDay}`, label: `source day ${meta.checkpointDay}` };
  }
  const loc = obs.evidenceRefs[0]?.location ?? obs.id;
  return { key: `loc:${loc}`, label: `source ${loc}` };
}

function chronologyOf(obs: CandidateObservation): number | null {
  const meta = (obs.evidenceRefs[0]?.metadata ?? {}) as Record<string, unknown>;
  for (const key of ['run', 'evaluationCycle', 'checkpointDay']) {
    const v = meta[key];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

export function signalDefs(domain: ValidatedDomainBranded): LabSignalDef[] {
  return domain.model.signals.map((s) => ({
    id: s.id,
    label: s.label,
    minimum: s.minimum.value,
    maximum: s.maximum.value,
    baseline: s.baseline.value
  }));
}

export function metricDefs(domain: ValidatedDomainBranded): LabMetricDef[] {
  return domain.model.metrics.map((m) => ({
    id: m.id,
    label: m.label,
    minimum: m.minimum.value,
    maximum: m.maximum.value
  }));
}

function labelForSignal(domain: ValidatedDomainBranded, id: string): string {
  return domain.model.signals.find((s) => s.id === id)?.label ?? id;
}

function labelForType(domain: ValidatedDomainBranded, id: string): string {
  return domain.model.observationTypes.find((t) => t.id === id)?.label ?? id;
}

export function normalizeCheckpoint(
  raw: CheckpointRaw,
  index: number,
  domain: ValidatedDomainBranded
): LabCheckpoint {
  const { snapshot } = raw.result;

  const signals: LabSignalState[] = snapshot.signals.map((s) => ({
    id: s.signalId,
    label: labelForSignal(domain, s.signalId),
    value: s.value,
    baseline: s.baseline,
    deltaFromBaseline: s.deltaFromBaseline,
    deltaFromPrevious: s.deltaFromPrevious,
    minimum: s.explanation.bounds.minimum,
    maximum: s.explanation.bounds.maximum,
    clamped: s.explanation.clampedApplied
  }));

  const metrics: LabMetricState[] = snapshot.metrics.map((m) => {
    const def = domain.model.metrics.find((d) => d.id === m.metricId);
    return {
      id: m.metricId,
      label: def?.label ?? m.metricId,
      value: m.value,
      deltaFromPrevious: m.deltaFromPrevious,
      minimum: m.explanation.bounds.minimum,
      maximum: m.explanation.bounds.maximum
    };
  });

  const materialChanges: LabMaterialChange[] = raw.result.materialChanges.map((c) => ({
    id: c.id,
    type: c.type,
    severity: c.severity,
    label: c.label,
    explanation: c.explanation,
    affectedSignals: [...c.affectedSignals],
    affectedMetrics: [...c.affectedMetrics],
    supportingObservationIds: [...c.supportingObservationIds]
  }));

  const decisionCandidates: LabDecisionCandidate[] = raw.result.decisionCandidates.map((d) => ({
    id: d.id,
    triggerRuleId: d.triggerRuleId,
    proposedQuestion: d.proposedQuestion,
    snapshotId: d.snapshotId,
    status: d.status,
    changeTypes: [...d.changeTypes],
    severities: [...d.severities],
    materialChangeIds: [...d.supportingEvidence.materialChangeIds],
    observationIds: [...d.supportingEvidence.observationIds]
  }));

  // Effective impacts, read straight out of the engine's own signal ledger.
  const impactsByConfirmedId = new Map<string, LabEffectiveImpact[]>();
  for (const s of snapshot.signals) {
    for (const step of s.explanation.impacts) {
      const list = impactsByConfirmedId.get(step.observationId) ?? [];
      list.push({
        signalId: s.signalId,
        signalLabel: labelForSignal(domain, s.signalId),
        configuredDelta: step.configuredDelta,
        multiplier: step.multiplier,
        effectiveImpact: step.effectiveImpact
      });
      impactsByConfirmedId.set(step.observationId, list);
    }
  }
  const confirmedByCandidateId = new Map<string, ConfirmedObservation>();
  for (const c of raw.confirmed) confirmedByCandidateId.set(c.originalCandidateId, c);

  const newIds = new Set(raw.newCandidateIds);
  const observations: LabObservation[] = raw.candidates.map((cand) => {
    const src = displaySourceKey(cand);
    const confirmed = confirmedByCandidateId.get(cand.id);
    const impacts = confirmed ? impactsByConfirmedId.get(confirmed.id) ?? [] : [];
    return {
      id: cand.id,
      type: cand.type,
      typeLabel: labelForType(domain, cand.type),
      statement: cand.statement,
      polarity: cand.polarity,
      confidence: cand.confidence,
      adapterVersion: cand.adapterVersion,
      chronology: chronologyOf(cand),
      sourceKey: src.key,
      sourceLabel: src.label,
      evidenceRefs: cand.evidenceRefs.map((r) => ({
        id: r.id,
        sourceType: r.sourceType,
        sourceId: r.sourceId,
        location: r.location
      })),
      effectiveImpacts: impacts,
      enteredEngine: confirmed !== undefined,
      suppressionReason: raw.suppressed.get(cand.id) ?? null,
      firstSeenAtCheckpoint: newIds.has(cand.id) ? index : -1
    };
  });

  return {
    index,
    chronology: raw.chronology,
    snapshotId: snapshot.id,
    signals,
    metrics,
    phase: {
      id: snapshot.phase.phaseId,
      label: snapshot.phase.label,
      confidence: snapshot.phase.confidence,
      confidenceMethod: snapshot.phase.confidenceMethod,
      gate: snapshot.phase.gate ? { ...snapshot.phase.gate } : null
    },
    direction: {
      value: snapshot.direction.value,
      compatible: snapshot.direction.compatible,
      incompatibilityReasons: [...snapshot.direction.incompatibilityReasons],
      explanation: snapshot.direction.explanation,
      policy: snapshot.direction.policy
    },
    materialChanges,
    decisionCandidates,
    observations,
    newObservationIds: [...raw.newCandidateIds],
    observationsEnteringEngine: raw.confirmed.length,
    confirmedObservationCount: snapshot.confirmedObservationCount
  };
}

export interface NormalizeRunInput {
  readonly runKey: string;
  readonly mode: RunMode;
  readonly datasetId: string;
  readonly pipeline: LabPipeline;
  readonly run: PipelineRun;
  readonly humanRunNote: string | null;
}

export function normalizeRun(input: NormalizeRunInput): LabRun {
  const { run, pipeline } = input;
  const first = run.checkpoints[0];
  return {
    runKey: input.runKey,
    mode: input.mode,
    datasetId: input.datasetId,
    systemId: run.systemId,
    pipelineId: pipeline.id,
    pipelineLabel: pipeline.label,
    adapterVersion: run.adapterVersion,
    engineVersion: first?.result.snapshot.engineVersion ?? '',
    domainId: run.domain.model.id,
    domainModelVersion: run.domain.model.version,
    domainModelHash: run.domain.hash,
    chronologyUnit: run.chronologyUnit,
    policyNote: run.policyNote,
    signalDefs: signalDefs(run.domain),
    metricDefs: metricDefs(run.domain),
    checkpoints: run.checkpoints.map((cp, i) => normalizeCheckpoint(cp, i, run.domain)),
    humanRun: pipeline.humanRun,
    humanRunNote: input.humanRunNote
  };
}

/**
 * INTEGRITY GUARD. The confirmed set a bridge reports must be exactly the set
 * that produced the snapshot — otherwise the decision-context handoff would
 * silently build from a different evidence set than the state it displays.
 * Fails loudly rather than degrading.
 */
export function assertConfirmedSetMatchesSnapshot(raw: CheckpointRaw): void {
  const hash = observationSetHash(raw.confirmed);
  if (hash !== raw.result.snapshot.observationSetHash) {
    throw new Error(
      `LAB BRIDGE INTEGRITY ERROR at chronology ${raw.chronology}: reconstructed observation-set hash ` +
        `'${hash}' does not match snapshot.observationSetHash '${raw.result.snapshot.observationSetHash}'. ` +
        'The lab is not showing the evidence set the engine actually consumed.'
    );
  }
}
