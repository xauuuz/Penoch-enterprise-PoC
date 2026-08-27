/** VISUAL LAB — application state. Plain object + subscriber list. */
import type {
  AdaptationView,
  DatasetInspection,
  DatasetSummary,
  EvaluationPayload,
  EvidenceReviewRecord,
  LabRun,
  RawSeriesPayload
} from '../shared/types.js';

export type Tab = 'datasets' | 'inspector' | 'run' | 'decision' | 'adaptation';

export interface AppState {
  tab: Tab;
  actor: string;
  datasets: DatasetSummary[];
  selectedDatasetId: string | null;
  inspection: DatasetInspection | null;
  selectedSystemId: string | null;
  rawSeries: RawSeriesPayload | null;
  selectedPipelineId: string | null;
  run: LabRun | null;
  benchmarkRun: LabRun | null;
  selectedCheckpoint: number;
  reviews: Map<string, EvidenceReviewRecord>;
  evaluation: EvaluationPayload | null;
  evaluationRevealed: boolean;
  humanReadiness: {
    available: boolean;
    reason: string | null;
    totalObservations: number;
    reviewed: number;
    confirmed: number;
    rejected: number;
    unsure: number;
  } | null;
  decisionTarget: { checkpointIndex: number; candidateId: string } | null;
  adaptation: AdaptationView | null;
  busy: string | null;
}

const ACTOR_KEY = 'orsyn.lab.actor';

export const state: AppState = {
  tab: 'datasets',
  actor: readActor(),
  datasets: [],
  selectedDatasetId: null,
  inspection: null,
  selectedSystemId: null,
  rawSeries: null,
  selectedPipelineId: null,
  run: null,
  benchmarkRun: null,
  selectedCheckpoint: 0,
  reviews: new Map(),
  evaluation: null,
  evaluationRevealed: false,
  humanReadiness: null,
  decisionTarget: null,
  adaptation: null,
  busy: null
};

function readActor(): string {
  try {
    return localStorage.getItem(ACTOR_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setActor(name: string): void {
  state.actor = name;
  try {
    localStorage.setItem(ACTOR_KEY, name);
  } catch {
    /* private mode — the actor simply is not remembered */
  }
}

/** The reviewer identity every persisted judgment is attributed to. */
export function actorOrDefault(): string {
  return state.actor.trim().length > 0 ? state.actor.trim() : 'local-lab-user';
}

type Listener = () => void;
const listeners: Listener[] = [];

export function subscribe(fn: Listener): void {
  listeners.push(fn);
}

export function notify(): void {
  for (const fn of listeners) fn();
}

export function patch(changes: Partial<AppState>): void {
  Object.assign(state, changes);
  notify();
}
