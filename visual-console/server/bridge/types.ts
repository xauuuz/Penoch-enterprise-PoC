/**
 * VISUAL LAB — bridge contract.
 *
 * A bridge exposes an EXISTING adapter pipeline to the lab without changing
 * it. Every bridge returns the pipeline's own `ComputeStateResult` objects
 * verbatim plus the candidate/confirmed observation sets that produced them.
 * No bridge may recompute signals, metrics, phases, direction, material
 * changes or decision candidates.
 */
import type { CandidateObservation, ConfirmedObservation } from '../../../src/penoch/types/observations.js';
import type { ComputeStateResult } from '../../../src/penoch/core/engine.js';
import type { ValidatedDomainBranded } from '../../../src/penoch/types/domain.js';
import type {
  DatasetSummary,
  DatasetInspection,
  EvaluationPayload,
  HumanRunAvailability,
  PipelineDescriptor,
  RawSeriesPayload,
  SystemSummary
} from '../../shared/types.js';

export interface CheckpointRaw {
  readonly chronology: number;
  /** Every candidate observation visible at this checkpoint (cumulative). */
  readonly candidates: readonly CandidateObservation[];
  readonly newCandidateIds: readonly string[];
  /** The EXACT confirmed set the engine saw at this checkpoint. */
  readonly confirmed: readonly ConfirmedObservation[];
  /** candidateId -> reason it was withheld by an adapter policy. */
  readonly suppressed: ReadonlyMap<string, string>;
  readonly result: ComputeStateResult;
}

export interface PipelineRun {
  readonly systemId: string;
  readonly domain: ValidatedDomainBranded;
  readonly chronologyUnit: string;
  readonly adapterVersion: string;
  readonly policyNote: string | null;
  readonly checkpoints: readonly CheckpointRaw[];
}

/** Post-confirmation adapter policy, applied identically in benchmark + replay. */
export type ConfirmationPolicy = (
  confirmed: readonly ConfirmedObservation[],
  domain: ValidatedDomainBranded
) => { readonly engineObservations: readonly ConfirmedObservation[]; readonly suppressed: ReadonlyMap<string, string> };

export interface LabPipeline extends PipelineDescriptor {
  readonly humanRun: HumanRunAvailability;
  readonly policy: ConfirmationPolicy;
  run(systemId: string): PipelineRun;
}

export interface LabDatasetBridge {
  readonly summary: DatasetSummary;
  listSystems(): readonly SystemSummary[];
  inspect(): DatasetInspection;
  rawSeries(systemId: string): RawSeriesPayload;
  evaluation(systemId: string): EvaluationPayload;
  pipeline(pipelineId: string): LabPipeline | null;
}
