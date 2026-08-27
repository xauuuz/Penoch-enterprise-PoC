/**
 * PENOCH ADAPTATION CONTRACT — lifecycle state machine.
 *
 * RAW → PROFILED → MAPPED → CHARACTERIZED → EVIDENCE_PROPOSED → HUMAN_APPROVED
 *      → ADAPTER_SPEC_READY → IMPLEMENTED → EVALUATED
 *
 * NOT_READY is a terminal non-runnable marker. The guard is strict: a dataset
 * is PENOCH-runnable only after an adapter is IMPLEMENTED. Parsing columns alone
 * never grants runnability (the whole point of the UNMAPPED / NOT_READY guard).
 */
import type {
  AdaptationContract,
  AdaptationState,
  LifecycleLogEntry,
  RunnableState
} from './types.js';

export const START_STATE: AdaptationState = 'RAW';

/** Legal forward transitions (no skipping the semantic gates that gate human review). */
export const STATE_TRANSITIONS: Readonly<Record<AdaptationState, readonly AdaptationState[]>> = {
  RAW: ['PROFILED', 'NOT_READY'],
  PROFILED: ['MAPPED', 'NOT_READY'],
  MAPPED: ['CHARACTERIZED', 'NOT_READY'],
  CHARACTERIZED: ['EVIDENCE_PROPOSED', 'NOT_READY'],
  EVIDENCE_PROPOSED: ['HUMAN_APPROVED', 'NOT_READY'],
  HUMAN_APPROVED: ['ADAPTER_SPEC_READY', 'NOT_READY'],
  ADAPTER_SPEC_READY: ['IMPLEMENTED', 'NOT_READY'],
  IMPLEMENTED: ['EVALUATED'],
  EVALUATED: [],
  NOT_READY: []
};

const RUNNABLE: ReadonlySet<AdaptationState> = new Set<AdaptationState>(['IMPLEMENTED', 'EVALUATED']);

/** A dataset may be run through PENOCH only once an adapter is implemented. */
export function canRunPENOCH(state: AdaptationState): state is RunnableState {
  return RUNNABLE.has(state);
}

/** Returns a human-readable reason the dataset cannot yet run, or null if it can. */
export function runnabilityBlocker(state: AdaptationState): string | null {
  if (RUNNABLE.has(state)) return null;
  if (state === 'NOT_READY') return 'Dataset is marked NOT_READY and cannot run.';
  if (state === 'RAW' || state === 'PROFILED' || state === 'MAPPED') {
    return `Dataset is in state ${state}: profiling/mapping/characterization/evidence still needs human work.`;
  }
  return `Dataset is in state ${state}: an adapter has not been implemented, so it cannot run PENOCH.`;
}

/** Pure transition validity check — does not mutate anything. */
export function transitionAllowed(from: AdaptationState, to: AdaptationState): boolean {
  if (!(from in STATE_TRANSITIONS)) return false;
  return STATE_TRANSITIONS[from]!.includes(to);
}

/** Returns the contract advanced to `to` with a lifecycle-log append, or throws. */
export function transition(
  contract: AdaptationContract,
  to: AdaptationState,
  by: string,
  now: string
): AdaptationContract {
  const from = contract.state;
  if (from === 'NOT_READY') {
    throw new Error(`adaptation: cannot transition from NOT_READY (${from} -> ${to}).`);
  }
  if (!transitionAllowed(from, to)) {
    throw new Error(`adaptation: disallowed transition ${from} -> ${to}.`);
  }
  const entry: LifecycleLogEntry = { from, to, at: now, by };
  return { ...contract, state: to, lifecycleLog: [...contract.lifecycleLog, entry] };
}