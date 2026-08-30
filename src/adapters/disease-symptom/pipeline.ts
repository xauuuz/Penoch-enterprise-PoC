/**
 * DISEASE/SYMPTOM ADAPTER — pipeline (single checkpoint per system).
 * Frozen PENOCH core; simulated human confirmation; one shared domain,
 * ONE independent computeState call per system, previousSnapshot always
 * null (preregistration §0/§2 -- no chronology, no second observation).
 */
import { confirmCandidate } from '../../penoch/observations/confirmation.js';
import type { ConfirmedObservation } from '../../penoch/types/observations.js';
import type { ComputeStateResult } from '../../penoch/core/engine.js';
import { computeState } from '../../penoch/core/engine.js';
import { createSequentialIdGenerator } from '../../penoch/core/ids.js';
import type { ValidatedDomainBranded } from '../../penoch/types/domain.js';
import { prepareDiseaseSymptomDomain } from '../../../domains/disease-symptom/disease-symptom-domain.js';
import {
  loadDiseaseSymptomRows,
  DEFAULT_DATA_PATH,
  type DiseaseSymptomRow
} from './load.js';
import {
  buildRowEvents,
  DEFAULT_DISEASE_SYMPTOM_PARAMS,
  type DiseaseSymptomEvent,
  type DiseaseSymptomParams,
  type RowEvidence
} from './features.js';
import { buildDiseaseSymptomCandidates } from './candidates.js';

export const NOMINAL_NOW = '2026-01-01T00:00:00.000Z';
export const SIMULATED_REVIEWER = 'AUTO-CONFIRMED FOR DEMONSTRATION (simulated human review)';

export interface SystemRun {
  readonly systemId: string;
  readonly evidence: RowEvidence;
  readonly events: readonly DiseaseSymptomEvent[];
  readonly result: ComputeStateResult;
}

export function runOneSystem(
  row: DiseaseSymptomRow,
  domain: ValidatedDomainBranded,
  params: DiseaseSymptomParams,
  now: string
): SystemRun {
  const { evidence, events } = buildRowEvents(row, params);
  const cands = buildDiseaseSymptomCandidates(events, now).map((c, i) => ({
    ...c,
    id: `${c.id}_${String(i + 1).padStart(2, '0')}`,
    evidenceRefs: c.evidenceRefs.map((er) => ({ ...er, id: `ev_${c.id}_${String(i + 1).padStart(2, '0')}` }))
  }));
  const confirmed: ConfirmedObservation[] = cands.map(
    (c) => confirmCandidate(c, { confirmedBy: SIMULATED_REVIEWER, confirmedAt: now }).confirmed
  );
  const result = computeState({
    systemId: row.systemId,
    domain,
    confirmedObservations: confirmed,
    previousSnapshot: null,
    now,
    generateId: createSequentialIdGenerator('snapshot', 1),
    changeIdGenerator: createSequentialIdGenerator('change', 1),
    candidateIdGenerator: createSequentialIdGenerator('decision', 1)
  });
  return { systemId: row.systemId, evidence, events, result };
}

export interface DiseaseSymptomRun {
  readonly domain: ValidatedDomainBranded;
  readonly params: DiseaseSymptomParams;
  readonly rows: readonly DiseaseSymptomRow[];
  readonly systemRuns: readonly SystemRun[];
}

export function runDiseaseSymptomFleet(
  path: string = DEFAULT_DATA_PATH,
  params: DiseaseSymptomParams = DEFAULT_DISEASE_SYMPTOM_PARAMS,
  now: string = NOMINAL_NOW
): DiseaseSymptomRun {
  const rows = loadDiseaseSymptomRows(path);
  const domain = prepareDiseaseSymptomDomain();
  const systemRuns = rows.map((row) => runOneSystem(row, domain, params, now));
  return { domain, params, rows, systemRuns };
}

export { loadDiseaseSymptomRows, DEFAULT_DISEASE_SYMPTOM_PARAMS, prepareDiseaseSymptomDomain };
