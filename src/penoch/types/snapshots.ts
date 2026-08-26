import type { SignalState } from './signals.js';
import type { MetricState } from './metrics.js';
import type { PhaseState } from './phases.js';
import type { DirectionState } from './direction.js';

/**
 * Immutable record of one recomputation of canonical state (spec §19).
 * A decision evaluated later must be traceable to exactly this state.
 * All fields that influence reproducibility are captured: engine version,
 * domain model identity (version + content hash), and observation set hash.
 */
export interface StateSnapshot {
  readonly id: string;
  readonly systemId: string;

  readonly engineVersion: string;

  readonly domainModelId: string;
  readonly domainModelVersion: string;
  /** Content hash (FNV-1a 64 over canonical JSON) of the exact DomainModel used. */
  readonly domainModelHash: string;

  /** Content hash of the semantic core of the confirmed observation set. */
  readonly observationSetHash: string;
  readonly confirmedObservationCount: number;

  readonly signals: readonly SignalState[];
  readonly metrics: readonly MetricState[];

  readonly phase: PhaseState;
  readonly direction: DirectionState;

  readonly previousSnapshotId: string | null;
  readonly createdAt: string;
}
