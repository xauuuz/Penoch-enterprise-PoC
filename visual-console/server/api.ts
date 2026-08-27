/**
 * VISUAL LAB — JSON API.
 *
 * Layer discipline enforced here:
 *   - `/api/datasets/*`         RAW DATA + structure. Never evaluation values.
 *   - `/api/runs`               PENOCH state. Never evaluation values.
 *   - `/api/evaluation/reveal`  the ONLY route that emits evaluation values,
 *                               and it records the reveal so every later human
 *                               judgment is stamped server-side.
 *   - `/api/reviews/*`          human judgment persistence.
 *   - `/api/decisions/*`        the real Milestone-5 handoff + SEUS boundary.
 */
import { isAbsolute, join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Registry } from './bridge/index.js';
import type { LabStore } from './store.js';
import { latestEvidenceJudgments } from './store.js';
import { ProfileError, profileFile } from './profile.js';
import {
  applyManifestMapping,
  isManifestMappingComplete,
  manifestFromDraft,
  mappingReadinessIssues,
  validateManifest
} from './manifest.js';
import {
  RunRefusal,
  executeBenchmark,
  executeHumanRun,
  getCachedRun,
  humanRunReadiness,
  runKeyFor
} from './runs.js';
import {
  DecisionRefusal,
  approveDecision,
  buildContextFor,
  dismissDecision,
  eligibilityUnavailableReason
} from './decisions.js';
import type {
  DecisionReviewRecord,
  EvidenceJudgment,
  EvidenceReviewRecord
} from '../shared/types.js';
import {
  AdaptationLabError,
  advanceCharacterization,
  advanceEvidenceProposed,
  approveContract,
  assertKnownDataset,
  ensureContract,
  getAdaptationView,
  readyAdapterSpec,
  resetAdaptationContract,
  setRoles
} from './adaptation.js';

export interface ApiContext {
  readonly registry: Registry;
  readonly store: LabStore;
  readonly now: () => string;
}

interface Handled {
  readonly status: number;
  readonly body: unknown;
}

function ok(body: unknown): Handled {
  return { status: 200, body };
}

function fail(status: number, error: string, detail?: string): Handled {
  return { status, body: detail === undefined ? { error } : { error, detail } };
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > 8 * 1024 * 1024) throw new Error('Request body exceeds 8 MB.');
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  const text = Buffer.concat(chunks).toString('utf8');
  if (text.trim().length === 0) return {};
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null) throw new Error('Body must be a JSON object.');
  return parsed as Record<string, unknown>;
}

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function actorOf(body: Record<string, unknown>): string {
  const a = str(body.actor).trim();
  return a.length > 0 ? a : 'local-lab-user';
}

export async function handleApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: ApiContext
): Promise<boolean> {
  if (!url.pathname.startsWith('/api/')) return false;

  let result: Handled;
  try {
    result = await route(req, url, ctx);
  } catch (err) {
    if (err instanceof RunRefusal) result = fail(err.status, 'REFUSED', err.message);
    else if (err instanceof DecisionRefusal) result = fail(err.status, 'REFUSED', err.message);
    else if (err instanceof ProfileError) result = fail(400, 'PROFILE_ERROR', err.message);
    else if (err instanceof AdaptationLabError) result = fail(err.status, err.code, err.message);
    else result = fail(500, 'INTERNAL_ERROR', (err as Error).message);
  }

  const payload = JSON.stringify(result.body);
  res.writeHead(result.status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  });
  res.end(payload);
  return true;
}

async function route(req: IncomingMessage, url: URL, ctx: ApiContext): Promise<Handled> {
  const path = url.pathname;
  const method = req.method ?? 'GET';

  // ── Datasets ──────────────────────────────────────────────────────────────
  if (path === '/api/datasets' && method === 'GET') {
    return ok({ datasets: ctx.registry.list().map((b) => b.summary) });
  }

  const inspectMatch = /^\/api\/datasets\/([^/]+)$/.exec(path);
  if (inspectMatch && method === 'GET') {
    const bridge = ctx.registry.get(decodeURIComponent(inspectMatch[1]!));
    if (!bridge) return fail(404, 'UNKNOWN_DATASET');
    return ok(bridge.inspect());
  }

  const seriesMatch = /^\/api\/datasets\/([^/]+)\/series$/.exec(path);
  if (seriesMatch && method === 'GET') {
    const bridge = ctx.registry.get(decodeURIComponent(seriesMatch[1]!));
    if (!bridge) return fail(404, 'UNKNOWN_DATASET');
    const systemId = url.searchParams.get('system');
    if (!systemId) return fail(400, 'MISSING_SYSTEM');
    return ok(bridge.rawSeries(systemId));
  }

  // ── Ground truth (the only evaluation-value route) ────────────────────────
  if (path === '/api/evaluation/reveal' && method === 'POST') {
    const body = await readBody(req);
    const datasetId = str(body.datasetId);
    const systemId = str(body.systemId);
    const bridge = ctx.registry.get(datasetId);
    if (!bridge) return fail(404, 'UNKNOWN_DATASET');
    const payload = bridge.evaluation(systemId);
    // The reveal is recorded even when nothing exists to reveal: the reviewer
    // asked for labels, and that fact belongs in their review record.
    ctx.store.recordReveal({ datasetId, systemId, actor: actorOf(body), at: ctx.now() });
    return ok(payload);
  }

  if (path === '/api/evaluation/status' && method === 'GET') {
    const datasetId = url.searchParams.get('dataset') ?? '';
    const systemId = url.searchParams.get('system') ?? '';
    return ok({ revealed: ctx.store.isRevealed(datasetId, systemId) });
  }

  // ── Runs ──────────────────────────────────────────────────────────────────
  if (path === '/api/runs' && method === 'POST') {
    const body = await readBody(req);
    const datasetId = str(body.datasetId);
    const bridge = ctx.registry.get(datasetId);
    if (!bridge) return fail(404, 'UNKNOWN_DATASET');
    const systemId = str(body.systemId);
    const pipelineId = str(body.pipelineId);
    const mode = str(body.mode, 'BENCHMARK');

    if (mode === 'HUMAN') {
      const result = executeHumanRun(
        bridge,
        systemId,
        pipelineId,
        ctx.store.listEvidenceReviews(),
        actorOf(body)
      );
      return ok({ run: result.entry.labRun });
    }
    return ok({ run: executeBenchmark(bridge, systemId, pipelineId).labRun });
  }

  if (path === '/api/runs/human-readiness' && method === 'GET') {
    const bridge = ctx.registry.get(url.searchParams.get('dataset') ?? '');
    if (!bridge) return fail(404, 'UNKNOWN_DATASET');
    return ok(
      humanRunReadiness(
        bridge,
        url.searchParams.get('system') ?? '',
        url.searchParams.get('pipeline') ?? '',
        ctx.store.listEvidenceReviews()
      )
    );
  }

  // ── Human evidence review ─────────────────────────────────────────────────
  if (path === '/api/reviews/evidence' && method === 'GET') {
    const datasetId = url.searchParams.get('dataset') ?? '';
    const systemId = url.searchParams.get('system') ?? '';
    const pipelineId = url.searchParams.get('pipeline') ?? '';
    const latest = latestEvidenceJudgments(ctx.store.listEvidenceReviews(), datasetId, systemId, pipelineId);
    return ok({ reviews: [...latest.values()] });
  }

  if (path === '/api/reviews/evidence' && method === 'POST') {
    const body = await readBody(req);
    const judgment = str(body.judgment) as EvidenceJudgment;
    if (judgment !== 'CONFIRM' && judgment !== 'REJECT' && judgment !== 'UNSURE') {
      return fail(400, 'INVALID_JUDGMENT', "judgment must be CONFIRM, REJECT or UNSURE.");
    }
    const datasetId = str(body.datasetId);
    const systemId = str(body.systemId);
    const record: EvidenceReviewRecord = {
      datasetId,
      systemId,
      pipelineId: str(body.pipelineId),
      checkpoint: num(body.checkpoint, -1),
      observationId: str(body.observationId),
      judgment,
      notes: str(body.notes),
      actor: actorOf(body),
      at: ctx.now(),
      // Server-authoritative: the client cannot claim it had not seen labels.
      groundTruthRevealed: ctx.store.isRevealed(datasetId, systemId)
    };
    if (record.observationId.length === 0) return fail(400, 'MISSING_OBSERVATION_ID');
    ctx.store.appendEvidenceReview(record);
    return ok({ recorded: record });
  }

  if (path === '/api/reviews/decisions' && method === 'GET') {
    return ok({ reviews: ctx.store.listDecisionReviews() });
  }

  // ── Decision review + SEUS eligibility ───────────────────────────────────
  if (path === '/api/decisions/context' && method === 'POST') {
    const body = await readBody(req);
    const entry = getCachedRun(str(body.runKey));
    if (!entry) return fail(404, 'UNKNOWN_RUN', 'Run the pipeline again before reviewing a decision.');
    const context = buildContextFor({
      entry,
      checkpointIndex: num(body.checkpointIndex, -1),
      decisionCandidateId: str(body.decisionCandidateId),
      now: ctx.now()
    });
    return ok({
      context,
      eligibilityUnavailableReason: eligibilityUnavailableReason(entry.labRun.datasetId)
    });
  }

  if ((path === '/api/decisions/approve' || path === '/api/decisions/dismiss') && method === 'POST') {
    const body = await readBody(req);
    const entry = getCachedRun(str(body.runKey));
    if (!entry) return fail(404, 'UNKNOWN_RUN', 'Run the pipeline again before reviewing a decision.');
    const at = ctx.now();
    const input = {
      entry,
      checkpointIndex: num(body.checkpointIndex, -1),
      decisionCandidateId: str(body.decisionCandidateId),
      now: at,
      reviewedQuestion: typeof body.reviewedQuestion === 'string' ? body.reviewedQuestion : null,
      constraints: Array.isArray(body.constraints)
        ? (body.constraints as unknown[]).map((c) => ({
            key: str((c as Record<string, unknown>).key),
            value: str((c as Record<string, unknown>).value)
          }))
        : [],
      unknowns: Array.isArray(body.unknowns)
        ? (body.unknowns as unknown[]).map((u) => ({
            key: str((u as Record<string, unknown>).key),
            description: str((u as Record<string, unknown>).description)
          }))
        : [],
      actor: actorOf(body),
      rationale: str(body.rationale),
      at
    };

    const outcome =
      path === '/api/decisions/approve'
        ? approveDecision(input, entry.labRun.datasetId)
        : dismissDecision(input);

    const record: DecisionReviewRecord = {
      datasetId: entry.labRun.datasetId,
      systemId: entry.labRun.systemId,
      pipelineId: entry.labRun.pipelineId,
      checkpoint: entry.labRun.checkpoints[input.checkpointIndex]?.chronology ?? -1,
      decisionCandidateId: input.decisionCandidateId,
      contextSnapshotId: outcome.context.snapshotId,
      outcome: outcome.outcome,
      reviewedQuestion: outcome.context.reviewedQuestion,
      constraints: input.constraints,
      unknowns: input.unknowns,
      rationale: input.rationale,
      actor: input.actor,
      at,
      payloadHash: outcome.payloadHash,
      groundTruthRevealed: ctx.store.isRevealed(entry.labRun.datasetId, entry.labRun.systemId)
    };
    ctx.store.appendDecisionReview(record);
    return ok({ outcome, recorded: record });
  }

  // ── Add Dataset workflow ──────────────────────────────────────────────────
  if (path === '/api/datasets/profile' && method === 'POST') {
    const body = await readBody(req);
    const raw = str(body.path).trim();
    if (raw.length === 0) return fail(400, 'MISSING_PATH', 'Supply a path to a local .csv/.tsv/.txt/.json file.');
    const resolved = isAbsolute(raw) ? raw : join(process.cwd(), raw);
    return ok(profileFile(resolved));
  }

  if (path === '/api/datasets' && method === 'POST') {
    const body = await readBody(req);
    // Default to provisional ingest unless client explicitly completes mapping.
    const draftBody = {
      ...body,
      provisional: body.provisional === false ? false : true
    };
    const manifest = manifestFromDraft(draftBody, ctx.now());
    const validation = validateManifest(manifest);
    if (!validation.ok) return { status: 400, body: { error: 'INVALID_MANIFEST', validation } };
    if (ctx.registry.get(manifest.id)) {
      return fail(409, 'DUPLICATE_DATASET_ID', `A dataset with id '${manifest.id}' already exists.`);
    }
    ctx.store.writeManifest(manifest);
    // Seed Adaptation contract immediately (PROFILED + UNRESOLVED fields).
    let adaptation = null;
    try {
      adaptation = ensureContract(ctx.store, manifest.id, actorOf(body), ctx.now());
    } catch {
      /* profile may be unreadable; dataset still exists */
    }
    return ok({
      manifest,
      dataset: ctx.registry.get(manifest.id)?.summary ?? null,
      adaptation,
      mappingComplete: isManifestMappingComplete(manifest),
      mappingBlockers: mappingReadinessIssues(manifest)
    });
  }

  // Apply human mapping from Adaptation tab onto an existing (often provisional) manifest.
  const mapMatch = /^\/api\/datasets\/([^/]+)\/mapping$/.exec(path);
  if (mapMatch && method === 'POST') {
    const datasetId = decodeURIComponent(mapMatch[1]!);
    const existing = ctx.store.readManifest(datasetId);
    if (!existing) return fail(404, 'NO_MANIFEST', `No manifest for '${datasetId}'.`);
    const body = await readBody(req);
    const actor = actorOf(body);
    const patched = applyManifestMapping(existing, {
      systemIdentity: body.systemIdentity === 'constant' ? 'constant' : body.systemIdentity === 'column' ? 'column' : undefined,
      systemField: typeof body.systemField === 'string' ? body.systemField : undefined,
      constantSystemId:
        typeof body.constantSystemId === 'string'
          ? body.constantSystemId
          : body.constantSystemId === null
            ? null
            : undefined,
      timeField: typeof body.timeField === 'string' ? body.timeField : undefined,
      timeUnit:
        typeof body.timeUnit === 'string' && body.timeUnit.length > 0
          ? (body.timeUnit as 'integer-sequence' | 'datetime' | 'elapsed-numeric')
          : undefined,
      measurements: Array.isArray(body.measurements)
        ? (body.measurements as unknown[]).filter((x): x is string => typeof x === 'string')
        : undefined,
      conditions: Array.isArray(body.conditions)
        ? (body.conditions as unknown[]).filter((x): x is string => typeof x === 'string')
        : undefined,
      evaluationOnly: Array.isArray(body.evaluationOnly)
        ? (body.evaluationOnly as unknown[]).filter((x): x is string => typeof x === 'string')
        : undefined
    });
    const complete = isManifestMappingComplete(patched);
    const next = { ...patched, provisional: complete ? false : true };
    const validation = validateManifest(next);
    if (!validation.ok) return { status: 400, body: { error: 'INVALID_MANIFEST', validation } };
    ctx.store.writeManifest(next);
    // Drop prior contract so ensure re-seeds from the updated mapping.
    resetAdaptationContract(ctx.store, datasetId);
    const adaptation = ensureContract(ctx.store, datasetId, actor, ctx.now());
    return ok({
      manifest: next,
      adaptation,
      mappingComplete: complete,
      mappingBlockers: mappingReadinessIssues(next),
      dataset: ctx.registry.get(datasetId)?.summary ?? null
    });
  }


  // ── Adaptation Contract (thin controller over src/adaptation/) ─────────────
  const adaptMatch = /^\/api\/adaptation\/([^/]+)$/.exec(path);
  if (adaptMatch && method === 'GET') {
    const datasetId = decodeURIComponent(adaptMatch[1]!);
    assertKnownDataset(ctx.registry, ctx.store, datasetId);
    try {
      return ok({ adaptation: getAdaptationView(ctx.store, datasetId) });
    } catch (err) {
      if (err instanceof AdaptationLabError && err.code === 'NO_CONTRACT') {
        return ok({ adaptation: ensureContract(ctx.store, datasetId, actorOf({}), ctx.now()) });
      }
      throw err;
    }
  }

  if (adaptMatch && method === 'POST') {
    const datasetId = decodeURIComponent(adaptMatch[1]!);
    assertKnownDataset(ctx.registry, ctx.store, datasetId);
    const body = await readBody(req);
    const actor = actorOf(body);
    return ok({ adaptation: ensureContract(ctx.store, datasetId, actor, ctx.now()) });
  }

  const adaptRoles = /^\/api\/adaptation\/([^/]+)\/roles$/.exec(path);
  if (adaptRoles && method === 'POST') {
    const datasetId = decodeURIComponent(adaptRoles[1]!);
    assertKnownDataset(ctx.registry, ctx.store, datasetId);
    const body = await readBody(req);
    const roles = Array.isArray(body.roles)
      ? (body.roles as { field: string; role: string; rationale?: string }[])
      : [];
    return ok({ adaptation: setRoles(ctx.store, datasetId, roles) });
  }

  const adaptAdvance = /^\/api\/adaptation\/([^/]+)\/advance$/.exec(path);
  if (adaptAdvance && method === 'POST') {
    const datasetId = decodeURIComponent(adaptAdvance[1]!);
    assertKnownDataset(ctx.registry, ctx.store, datasetId);
    const body = await readBody(req);
    const actor = actorOf(body);
    const step = str(body.step);
    const now = ctx.now();
    let adaptation;
    if (step === 'characterize') adaptation = advanceCharacterization(ctx.store, datasetId, actor, now);
    else if (step === 'propose-evidence') adaptation = advanceEvidenceProposed(ctx.store, datasetId, actor, now);
    else if (step === 'approve') adaptation = approveContract(ctx.store, datasetId, actor, now);
    else if (step === 'adapter-spec') adaptation = readyAdapterSpec(ctx.store, datasetId, actor, now);
    else return fail(400, 'BAD_STEP', 'step must be one of: characterize | propose-evidence | approve | adapter-spec');
    return ok({ adaptation });
  }

  // ── Meta ──────────────────────────────────────────────────────────────────
  if (path === '/api/meta' && method === 'GET') {
    return ok({
      storeRoot: ctx.store.root,
      cwd: process.cwd(),
      runKeyExample: runKeyFor('milling', 'milling-case-14', 'milling-v4', 'BENCHMARK')
    });
  }

  return fail(404, 'UNKNOWN_ROUTE', `${method} ${path}`);
}
