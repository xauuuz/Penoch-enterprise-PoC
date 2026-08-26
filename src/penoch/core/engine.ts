import type { ConfirmedObservation } from '../types/observations.js';
import type { MaterialChange } from '../types/changes.js';
import type { DecisionCandidate } from '../types/decisions.js';
import type { StateSnapshot } from '../types/snapshots.js';
import type { ValidatedDomainBranded } from '../types/domain.js';
import { ENGINE_VERSION } from './constants.js';
import type { IdGenerator } from './ids.js';
import { createDefaultIdGenerator } from './ids.js';
import { deepFreeze } from './freeze.js';
import { PenochInputError } from './result.js';
import { assertConfirmedObservations } from '../observations/impacts.js';
import { assertHasProvenance } from '../observations/confirmation.js';
import { computeSignals } from '../signals/computeSignals.js';
import { computeMetrics } from '../metrics/computeMetrics.js';
import { evaluatePhase } from '../phases/evaluatePhase.js';
import { computeDirection } from '../direction/computeDirection.js';
import { checkSnapshotCompatibility } from '../direction/compatibility.js';
import { detectMaterialChanges } from '../changes/detectMaterialChanges.js';
import { evaluateDecisionTriggers } from '../decisions/evaluateDecisionTriggers.js';
import { observationSetHash } from '../snapshots/observationSetHash.js';

/**
 * THE deterministic pipeline (Layer D, spec §2/§27/§30).
 *
 * Given: same DomainModel + same ConfirmedObservation set + same previous
 * compatible snapshot => semantically identical output. IDs/timestamps are
 * injectable; computed state never depends on them.
 *
 * No database, filesystem, HTTP, LLM calls, or global mutable state.
 */
export interface ComputeStateInput {
  readonly systemId: string;
  readonly domain: ValidatedDomainBranded;
  /** ONLY ConfirmedObservation values are accepted (hard invariant, spec §6). */
  readonly confirmedObservations: readonly ConfirmedObservation[];
  readonly previousSnapshot?: StateSnapshot | null;
  /** Injectable ISO-8601 clock for reproducible tests. */
  readonly now?: string;
  /** Injectable id generator for reproducible tests (spec §27). */
  readonly generateId?: IdGenerator;
  readonly changeIdGenerator?: IdGenerator;
  readonly candidateIdGenerator?: IdGenerator;
}

export interface ComputeStateResult {
  readonly snapshot: StateSnapshot;
  readonly materialChanges: readonly MaterialChange[];
  readonly decisionCandidates: readonly DecisionCandidate[];
}

export function computeState(input: ComputeStateInput): ComputeStateResult {
  const { systemId, domain } = input;

  // ---- runtime refusal of non-canonical inputs -----------------------------
  let observations: readonly ConfirmedObservation[];
  try {
    assertConfirmedObservations(input.confirmedObservations);
    observations = input.confirmedObservations;
  } catch (error) {
    throw error instanceof PenochInputError ? error : new PenochInputError(String(error));
  }
  for (const obs of observations) {
    assertHasProvenance(obs.evidenceRefs, obs.id);
  }
  const seenIds = new Set<string>();
  for (const obs of observations) {
    if (seenIds.has(obs.id)) {
      throw new PenochInputError(`Duplicate confirmed observation id '${obs.id}'`);
    }
    seenIds.add(obs.id);
    // Integrity: every confirmed observation must belong to the system being computed.
    if (obs.systemId !== systemId) {
      throw new PenochInputError(
        `Confirmed observation '${obs.id}' has systemId '${obs.systemId}', ` +
          `which does not match ComputeStateInput.systemId '${systemId}'`
      );
    }
  }

  const previous = input.previousSnapshot ?? null;
  // Integrity: a previousSnapshot from a different systemId is incompatible —
  // direction and material-change comparison must not cross systems.
  const compatibility = checkSnapshotCompatibility(
    previous,
    domain.hash,
    domain.model.version,
    systemId
  );
  const comparable = compatibility.compatible && previous !== null;
  const previousSignals = comparable ? previous.signals : null;
  const previousMetrics = comparable ? previous.metrics : null;

  // ---- deterministic computation chain --------------------------------------
  const signalStates = computeSignals(observations, domain, previousSignals);
  const metricStates = computeMetrics(signalStates, domain, previousMetrics);
  const phaseState = evaluatePhase(observations, signalStates, metricStates, domain);
  // Pass systemId so direction reports SYSTEM_ID_MISMATCH rather than silently
  // treating a foreign previousSnapshot as "no previous".
  const directionState = computeDirection(
    signalStates,
    metricStates,
    domain,
    previous,
    systemId
  );

  const now = input.now ?? new Date().toISOString();
  const idGen = input.generateId ?? createDefaultIdGenerator('snapshot');
  const snapshotId = idGen();

  const snapshot: StateSnapshot = deepFreeze({
    id: snapshotId,
    systemId,
    engineVersion: ENGINE_VERSION,
    domainModelId: domain.model.id,
    domainModelVersion: domain.model.version,
    domainModelHash: domain.hash,
    observationSetHash: observationSetHash(observations),
    confirmedObservationCount: observations.length,
    signals: signalStates,
    metrics: metricStates,
    phase: phaseState,
    direction: directionState,
    // Only link a previous snapshot when it is comparable (incl. same systemId).
    previousSnapshotId: comparable ? previous!.id : null,
    createdAt: now
  });

  const materialChanges = detectMaterialChanges(
    previous,
    snapshot,
    domain,
    observations,
    input.changeIdGenerator ?? createDefaultIdGenerator('change')
  );

  const decisionCandidates = evaluateDecisionTriggers(
    materialChanges,
    snapshot,
    domain,
    input.candidateIdGenerator ?? createDefaultIdGenerator('decision'),
    now,
    observations
  );

  return deepFreeze({
    snapshot,
    materialChanges,
    decisionCandidates
  });
}