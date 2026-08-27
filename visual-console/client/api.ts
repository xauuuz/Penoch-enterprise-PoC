/** VISUAL LAB — typed client for the local API. */
import type {
  AdaptationView,
  ApprovalOutcome,
  DatasetInspection,
  DatasetSummary,
  EvaluationPayload,
  EvidenceJudgment,
  EvidenceReviewRecord,
  FileProfile,
  LabDecisionContext,
  LabRun,
  ManifestValidationResult,
  RawSeriesPayload,
  RunMode
} from '../shared/types.js';

export class ApiFailure extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiFailure';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.body ? { 'content-type': 'application/json' } : undefined
  });
  const text = await res.text();
  const body = text.length > 0 ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    throw new ApiFailure(
      res.status,
      typeof body.error === 'string' ? body.error : 'ERROR',
      typeof body.detail === 'string' ? body.detail : String(body.error ?? res.statusText)
    );
  }
  return body as T;
}

const post = <T>(path: string, payload: unknown): Promise<T> =>
  request<T>(path, { method: 'POST', body: JSON.stringify(payload) });

export const api = {
  datasets: (): Promise<{ datasets: DatasetSummary[] }> => request('/api/datasets'),

  inspect: (id: string): Promise<DatasetInspection> => request(`/api/datasets/${encodeURIComponent(id)}`),

  series: (id: string, systemId: string): Promise<RawSeriesPayload> =>
    request(`/api/datasets/${encodeURIComponent(id)}/series?system=${encodeURIComponent(systemId)}`),

  revealEvaluation: (datasetId: string, systemId: string, actor: string): Promise<EvaluationPayload> =>
    post('/api/evaluation/reveal', { datasetId, systemId, actor }),

  evaluationStatus: (datasetId: string, systemId: string): Promise<{ revealed: boolean }> =>
    request(
      `/api/evaluation/status?dataset=${encodeURIComponent(datasetId)}&system=${encodeURIComponent(systemId)}`
    ),

  run: (
    datasetId: string,
    systemId: string,
    pipelineId: string,
    mode: RunMode,
    actor: string
  ): Promise<{ run: LabRun }> => post('/api/runs', { datasetId, systemId, pipelineId, mode, actor }),

  humanReadiness: (
    datasetId: string,
    systemId: string,
    pipelineId: string
  ): Promise<{
    available: boolean;
    reason: string | null;
    totalObservations: number;
    reviewed: number;
    confirmed: number;
    rejected: number;
    unsure: number;
  }> =>
    request(
      `/api/runs/human-readiness?dataset=${encodeURIComponent(datasetId)}&system=${encodeURIComponent(
        systemId
      )}&pipeline=${encodeURIComponent(pipelineId)}`
    ),

  evidenceReviews: (
    datasetId: string,
    systemId: string,
    pipelineId: string
  ): Promise<{ reviews: EvidenceReviewRecord[] }> =>
    request(
      `/api/reviews/evidence?dataset=${encodeURIComponent(datasetId)}&system=${encodeURIComponent(
        systemId
      )}&pipeline=${encodeURIComponent(pipelineId)}`
    ),

  recordEvidenceReview: (payload: {
    datasetId: string;
    systemId: string;
    pipelineId: string;
    checkpoint: number;
    observationId: string;
    judgment: EvidenceJudgment;
    notes: string;
    actor: string;
  }): Promise<{ recorded: EvidenceReviewRecord }> => post('/api/reviews/evidence', payload),

  decisionContext: (payload: {
    runKey: string;
    checkpointIndex: number;
    decisionCandidateId: string;
  }): Promise<{ context: LabDecisionContext; eligibilityUnavailableReason: string | null }> =>
    post('/api/decisions/context', payload),

  approveDecision: (payload: unknown): Promise<{ outcome: ApprovalOutcome }> =>
    post('/api/decisions/approve', payload),

  dismissDecision: (payload: unknown): Promise<{ outcome: ApprovalOutcome }> =>
    post('/api/decisions/dismiss', payload),

  profileFile: (path: string): Promise<FileProfile> => post('/api/datasets/profile', { path }),

  createDataset: (draft: unknown): Promise<{
    dataset: DatasetSummary | null;
    adaptation?: AdaptationView | null;
    mappingComplete?: boolean;
    mappingBlockers?: ManifestValidationResult['issues'];
    validation?: ManifestValidationResult;
  }> => post('/api/datasets', draft),

  applyDatasetMapping: (
    datasetId: string,
    mapping: {
      systemIdentity?: 'column' | 'constant';
      systemField?: string;
      constantSystemId?: string | null;
      timeField?: string;
      timeUnit?: string;
      measurements?: readonly string[];
      conditions?: readonly string[];
      evaluationOnly?: readonly string[];
      actor?: string;
    }
  ): Promise<{
    adaptation: AdaptationView;
    mappingComplete: boolean;
    mappingBlockers: ManifestValidationResult['issues'];
    dataset: DatasetSummary | null;
  }> => post(`/api/datasets/${encodeURIComponent(datasetId)}/mapping`, mapping),

  adaptation: (datasetId: string): Promise<{ adaptation: AdaptationView }> =>
    request(`/api/adaptation/${encodeURIComponent(datasetId)}`),

  ensureAdaptation: (datasetId: string, actor: string): Promise<{ adaptation: AdaptationView }> =>
    post(`/api/adaptation/${encodeURIComponent(datasetId)}`, { actor }),

  setAdaptationRoles: (
    datasetId: string,
    roles: readonly { field: string; role: string; rationale?: string }[]
  ): Promise<{ adaptation: AdaptationView }> =>
    post(`/api/adaptation/${encodeURIComponent(datasetId)}/roles`, { roles }),

  advanceAdaptation: (
    datasetId: string,
    step: string,
    actor: string
  ): Promise<{ adaptation: AdaptationView }> =>
    post(`/api/adaptation/${encodeURIComponent(datasetId)}/advance`, { step, actor })
};
