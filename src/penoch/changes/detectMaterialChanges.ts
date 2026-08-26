import type { MaterialChange, MaterialChangeRule } from '../types/changes.js';
import type { ConfirmedObservation } from '../types/observations.js';
import type { ValidatedDomainBranded } from '../types/domain.js';
import type { StateSnapshot } from '../types/snapshots.js';
import { checkSnapshotCompatibility } from '../direction/compatibility.js';

/**
 * MATERIAL CHANGE DETECTION (spec §22).
 *
 * "Something structurally meaningful changed" — NOT automatically a decision.
 * Only deterministic trigger types are supported in this milestone:
 *   - PHASE_TRANSITION            (classified -> classified only)
 *   - METRIC_THRESHOLD_BREACH     (edge-triggered: crossed NOW, not before)
 *   - SIGNAL_THRESHOLD_BREACH     (edge-triggered)
 *
 * Incompatible snapshots NEVER produce changes (no false triggers across model
 * or engine upgrades). Entering the first classification from INSUFFICIENT_DATA
 * is deliberately NOT a phase transition (it is not movement between states).
 */
/**
 * Supporting observations = CONFIRMED observations that actually MOVED values in
 * this recomputation (non-zero deltaFromPrevious). Precise, not noisy.
 */
function movingObservationIds(
  carriers: readonly {
    readonly deltaFromPrevious: number | null;
    readonly contributingObservationIds?: readonly string[];
  }[]
): string[] {
  const ids = new Set<string>();
  for (const carrier of carriers) {
    if (carrier.deltaFromPrevious === null || carrier.deltaFromPrevious === 0) continue;
    for (const id of carrier.contributingObservationIds ?? []) ids.add(id);
  }
  return [...ids];
}

export function detectMaterialChanges(
  previous: StateSnapshot | null | undefined,
  current: StateSnapshot,
  domain: ValidatedDomainBranded,
  _confirmedObservations: readonly ConfirmedObservation[],
  generateId: () => string
): MaterialChange[] {
  // Integrity: previous from a different systemId is incompatible (no cross-system changes).
  const compatibility = checkSnapshotCompatibility(previous, domain.hash, domain.model.version, current.systemId);
  if (!compatibility.compatible) {
    return [];
  }
  void _confirmedObservations; // reserved: future contradiction-detection trigger reads these
  const prev = previous as StateSnapshot;

  const changes: MaterialChange[] = [];
  const rules = domain.model.materialChangeRules as readonly MaterialChangeRule[];

  for (const rule of rules) {
    switch (rule.triggerType) {
      case 'PHASE_TRANSITION': {
        const prevClassified = prev.phase.phaseId !== 'insufficient_data';
        const currClassified = current.phase.phaseId !== 'insufficient_data';
        if (prevClassified && currClassified && prev.phase.phaseId !== current.phase.phaseId) {
          changes.push({
            id: generateId(),
            type: 'PHASE_TRANSITION',
            severity: rule.severity,
            label: rule.label,
            previousSnapshotId: prev.id,
            currentSnapshotId: current.id,
            affectedSignals: [],
            affectedMetrics: [],
            supportingObservationIds: [
              ...new Set([
                ...movingObservationIds(current.signals),
                ...movingObservationIds(current.metrics)
              ])
            ],
            explanation:
              `Structural phase transition detected: '${prev.phase.phaseId}' -> '${current.phase.phaseId}' ` +
              `(rule ${rule.id}, severity ${rule.severity}). Resolution: ${current.phase.resolutionTrace}.`
          });
        }
        break;
      }

      case 'METRIC_THRESHOLD_BREACH':
      case 'SIGNAL_THRESHOLD_BREACH': {
        const isMetric = rule.triggerType === 'METRIC_THRESHOLD_BREACH';
        const targetRef = rule.targetRef;
        const threshold = rule.threshold;
        const direction = rule.direction;
        if (!targetRef || threshold === undefined || !direction || threshold === null) {
          throw new Error(`Validation gap: breach rule '${rule.id}' missing target/threshold/direction`);
        }
        const currentItem = isMetric
          ? current.metrics.find((m) => m.metricId === targetRef.id)
          : current.signals.find((s) => s.signalId === targetRef.id);
        const previousItem = isMetric
          ? prev.metrics.find((m) => m.metricId === targetRef.id)
          : prev.signals.find((s) => s.signalId === targetRef.id);
        if (!currentItem || !previousItem) {
          throw new Error(`Validation gap: breach rule '${rule.id}' target '${targetRef.id}' unresolved`);
        }
        const breachedNow =
          direction === 'ABOVE' ? currentItem.value >= threshold.value : currentItem.value <= threshold.value;
        const breachedBefore =
          direction === 'ABOVE' ? previousItem.value >= threshold.value : previousItem.value <= threshold.value;

        if (breachedNow && !breachedBefore) {
          const affectedSignals = isMetric
            ? (domain.model.metrics.find((m) => m.id === targetRef.id)?.inputs.map((i) => i.signalId) ?? [])
            : [targetRef.id];
          const affectedMetrics = isMetric ? [targetRef.id] : [];
          const supporting = isMetric
            ? movingObservationIds(
                current.metrics.filter((m) => m.metricId === targetRef.id)
              )
            : movingObservationIds(
                current.signals.filter((s) => s.signalId === targetRef.id)
              );
          changes.push({
            id: generateId(),
            type: rule.triggerType,
            severity: rule.severity,
            label: rule.label,
            previousSnapshotId: prev.id,
            currentSnapshotId: current.id,
            affectedSignals,
            affectedMetrics,
            supportingObservationIds: supporting,
            explanation:
              `${isMetric ? 'Metric' : 'Signal'} '${targetRef.id}' breached ${direction} threshold ` +
              `${threshold.value}: ${previousItem.value} -> ${currentItem.value} ` +
              `(edge-triggered; was within bounds previously). Rule ${rule.id}, severity ${rule.severity}, ` +
              `threshold provenance: experimental=${threshold.experimental}, basis="${threshold.basis}", modelVersion=${threshold.modelVersion}.`
          });
        }
        break;
      }

      default: {
        const exhaustive: never = rule.triggerType;
        throw new Error(`Unknown material change trigger type: ${exhaustive}`);
      }
    }
  }

  return changes;
}
