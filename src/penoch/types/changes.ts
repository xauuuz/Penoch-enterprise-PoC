import type { ModelParameter } from './parameters.js';
import type { Severity } from './parameters.js';

/**
 * MaterialChange means "something structurally meaningful changed" — it is NOT
 * automatically a decision (spec §22). First implementation supports only the
 * deterministic trigger types below.
 */
export type MaterialChangeType =
  | 'PHASE_TRANSITION'
  | 'METRIC_THRESHOLD_BREACH'
  | 'SIGNAL_THRESHOLD_BREACH';

export interface MaterialChangeRule {
  readonly id: string;
  readonly triggerType: MaterialChangeType;
  /** Required for *_THRESHOLD_BREACH rules; forbidden on PHASE_TRANSITION rules. */
  readonly targetRef?: { readonly kind: 'metric' | 'signal'; readonly id: string };
  /** Breach direction relative to the threshold. Required for breach rules. */
  readonly direction?: 'ABOVE' | 'BELOW';
  readonly threshold?: ModelParameter<number>;
  readonly severity: Severity;
  readonly label: string;
}

export interface MaterialChange {
  readonly id: string;
  readonly type: MaterialChangeType;
  readonly severity: Severity;
  readonly label: string;
  readonly previousSnapshotId: string | null;
  readonly currentSnapshotId: string;
  readonly affectedSignals: readonly string[];
  readonly affectedMetrics: readonly string[];
  readonly supportingObservationIds: readonly string[];
  readonly explanation: string;
}
