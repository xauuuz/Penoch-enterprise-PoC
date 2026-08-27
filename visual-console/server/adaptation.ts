/**
 * VISUAL LAB — thin controller over src/adaptation/.
 * Does NOT reimplement lifecycle, profiling, leakage, or adapter-spec logic.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import type { LabStore } from './store.js';
import type { Registry } from './bridge/index.js';
import { ProfileError, loadRows, profileFile } from './profile.js';
import type { DatasetManifest, FileProfile } from '../shared/types.js';
import {
  adaptationFromManifest,
  addUnresolvedFromProfile,
  applyCharacterization,
  canRunPENOCH,
  finalizeAdapterSpec,
  humanApprove,
  profileRows,
  proposeEvidence,
  runnabilityBlocker,
  updateRoles,
  validateContract,
  VARIABLE_ROLES,
  type AdaptationContract,
  type AdaptationState,
  type HumanApproval,
  type RoleAssignment,
  type VariableRole,
  type ValidationIssue
} from '../../src/adaptation/index.js';

export const LIFECYCLE_STATES: readonly AdaptationState[] = [
  'RAW', 'PROFILED', 'MAPPED', 'CHARACTERIZED', 'EVIDENCE_PROPOSED',
  'HUMAN_APPROVED', 'ADAPTER_SPEC_READY', 'IMPLEMENTED', 'EVALUATED', 'NOT_READY'
];

export interface AdaptationView {
  readonly datasetId: string;
  readonly state: AdaptationState;
  readonly lifecycle: readonly AdaptationState[];
  readonly canRunPENOCH: boolean;
  readonly runnabilityBlocker: string | null;
  readonly adapterSpecReady: boolean;
  readonly profile: {
    readonly rowCount: number;
    readonly fields: readonly {
      readonly name: string;
      readonly type: string;
      readonly missing: number;
      readonly missingPct: number;
      readonly unique: number;
      readonly candidateChronology: boolean;
      readonly candidateEntityId: boolean;
      readonly regimeLike: boolean;
      readonly chronologyHint: string | null;
      readonly sampleValues: readonly string[];
    }[];
    readonly warnings: readonly string[];
  } | null;
  readonly roles: readonly RoleAssignment[];
  readonly leakageFlags: {
    readonly evaluationOnly: readonly string[];
    readonly forbidden: readonly string[];
    readonly unresolved: readonly string[];
  };
  readonly validationIssues: readonly ValidationIssue[];
  readonly approvals: HumanApproval | null;
  readonly aiProposals: readonly {
    readonly id: string;
    readonly kind: string;
    readonly proposal: string;
    readonly basis: string;
    readonly approvedByHuman: boolean;
    readonly status: 'PROPOSED' | 'HUMAN_APPROVED';
  }[];
  readonly adapterSpec: AdaptationContract['adapterSpec'];
  readonly evidenceFamilies: AdaptationContract['evidenceFamilies'];
  readonly contract: AdaptationContract;
}

export class AdaptationLabError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AdaptationLabError';
    this.status = status;
    this.code = code;
  }
}

function ensureDir(path: string): void {
  if (!existsSync(path)) mkdirSync(path, { recursive: true });
}

function resolveSourcePath(sourcePath: string): string {
  return isAbsolute(sourcePath) ? sourcePath : join(process.cwd(), sourcePath);
}

function hashSource(sourcePath: string): string {
  try {
    const abs = resolveSourcePath(sourcePath);
    if (!existsSync(abs)) return `missing:${sourcePath}`;
    return createHash('sha256').update(readFileSync(abs)).digest('hex').slice(0, 16);
  } catch {
    return `unreadable:${sourcePath}`;
  }
}

export function readContract(store: LabStore, datasetId: string): AdaptationContract | null {
  const path = join(store.root, 'adaptation', `${datasetId}.json`);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as AdaptationContract;
  } catch {
    return null;
  }
}

export function writeContract(store: LabStore, contract: AdaptationContract): void {
  const dir = join(store.root, 'adaptation');
  ensureDir(dir);
  writeFileSync(
    join(dir, `${contract.dataset.id}.json`),
    `${JSON.stringify(contract, null, 2)}\n`,
    'utf8'
  );
}

function requireManifest(store: LabStore, datasetId: string): DatasetManifest {
  const m = store.readManifest(datasetId);
  if (!m) {
    throw new AdaptationLabError(
      404,
      'NO_MANIFEST',
      `No Visual Lab manifest for '${datasetId}'. Adaptation UI supports user-added datasets. Builtin adapters already have completed experiment contracts.`
    );
  }
  return m;
}

function tryFileProfile(sourcePath: string): FileProfile | null {
  try {
    return profileFile(resolveSourcePath(sourcePath));
  } catch (err) {
    if (err instanceof ProfileError) return null;
    throw err;
  }
}

type ProfileProj = NonNullable<AdaptationView['profile']>;

function baseProfile(fp: FileProfile): ProfileProj {
  return {
    rowCount: fp.rowCount,
    fields: fp.fields.map((f) => ({
      name: f.name,
      type: f.type,
      missing: f.missing,
      missingPct: f.missingPct,
      unique: f.unique,
      candidateChronology: f.potentialChronology,
      candidateEntityId: false,
      regimeLike: f.type === 'string' && f.unique >= 2 && f.unique <= 16,
      chronologyHint: f.chronologyHint,
      sampleValues: f.sampleValues.map(String)
    })),
    warnings: [...fp.warnings]
  };
}

function enrichWithAdaptationProfiler(
  sourcePath: string,
  format: 'csv' | 'json',
  base: ProfileProj | null
): ProfileProj | null {
  try {
    const rows = loadRows(resolveSourcePath(sourcePath), format);
    const rp = profileRows(rows);
    const byName = new Map(rp.fields.map((f) => [f.name, f]));
    if (!base) {
      return {
        rowCount: rp.rowCount,
        fields: rp.fields.map((f) => ({
          name: f.name,
          type: f.type,
          missing: f.missing,
          missingPct: f.missingPct,
          unique: f.unique,
          candidateChronology: f.candidateChronology,
          candidateEntityId: f.candidateEntityId,
          regimeLike: f.regimeLike,
          chronologyHint: f.monotonic ? `monotonic: ${f.monotonic}` : null,
          sampleValues: f.sampleValues
        })),
        warnings: [...rp.warnings]
      };
    }
    return {
      rowCount: rp.rowCount,
      fields: base.fields.map((f) => {
        const a = byName.get(f.name);
        if (!a) return f;
        return {
          ...f,
          candidateChronology: a.candidateChronology || f.candidateChronology,
          candidateEntityId: a.candidateEntityId,
          regimeLike: a.regimeLike || f.regimeLike,
          chronologyHint: a.monotonic ? `monotonic: ${a.monotonic}` : f.chronologyHint,
          sampleValues: a.sampleValues.length > 0 ? a.sampleValues : f.sampleValues
        };
      }),
      warnings: [...new Set([...base.warnings, ...rp.warnings])]
    };
  } catch {
    return base;
  }
}

export function toView(contract: AdaptationContract, fileProfile: FileProfile | null): AdaptationView {
  const validation = validateContract(contract);
  const evaluationOnly = contract.roles.filter((r) => r.role === 'EVALUATION_ONLY').map((r) => r.field);
  const forbidden = contract.roles.filter((r) => r.role === 'FORBIDDEN').map((r) => r.field);
  const unresolved = contract.roles.filter((r) => r.role === 'UNRESOLVED').map((r) => r.field);
  let profile: ProfileProj | null = fileProfile ? baseProfile(fileProfile) : null;
  if (fileProfile) {
    profile = enrichWithAdaptationProfiler(contract.dataset.source, fileProfile.format, profile);
  }
  return {
    datasetId: contract.dataset.id,
    state: contract.state,
    lifecycle: LIFECYCLE_STATES,
    canRunPENOCH: canRunPENOCH(contract.state),
    runnabilityBlocker: runnabilityBlocker(contract.state),
    adapterSpecReady:
      contract.state === 'ADAPTER_SPEC_READY' ||
      contract.state === 'IMPLEMENTED' ||
      contract.state === 'EVALUATED',
    profile,
    roles: contract.roles,
    leakageFlags: { evaluationOnly, forbidden, unresolved },
    validationIssues: validation.issues,
    approvals: contract.approvals,
    aiProposals: contract.aiProposals.map((p) => ({
      id: p.id,
      kind: p.kind,
      proposal: p.proposal,
      basis: p.basis,
      approvedByHuman: p.approvedByHuman,
      status: p.approvedByHuman ? ('HUMAN_APPROVED' as const) : ('PROPOSED' as const)
    })),
    adapterSpec: contract.adapterSpec,
    evidenceFamilies: contract.evidenceFamilies,
    contract
  };
}

export function ensureContract(
  store: LabStore,
  datasetId: string,
  by: string,
  now: string
): AdaptationView {
  const existing = readContract(store, datasetId);
  const manifest = requireManifest(store, datasetId);
  const fileProfile = tryFileProfile(manifest.sourcePath);
  if (existing) return toView(existing, fileProfile);

  const hash = hashSource(manifest.sourcePath);
  let contract = adaptationFromManifest(manifest, hash, by, now);
  if (fileProfile) {
    contract = addUnresolvedFromProfile(
      contract,
      fileProfile.fields.map((f) => f.name)
    );
  }
  writeContract(store, contract);
  return toView(contract, fileProfile);
}

export function getAdaptationView(store: LabStore, datasetId: string): AdaptationView {
  const contract = readContract(store, datasetId);
  if (!contract) {
    throw new AdaptationLabError(
      404,
      'NO_CONTRACT',
      `No adaptation contract for '${datasetId}'. Open Adaptation and create first.`
    );
  }
  const manifest = store.readManifest(datasetId);
  const fileProfile = manifest ? tryFileProfile(manifest.sourcePath) : null;
  return toView(contract, fileProfile);
}

export function setRoles(
  store: LabStore,
  datasetId: string,
  rolesInput: readonly { field: string; role: string; rationale?: string }[]
): AdaptationView {
  const contract = readContract(store, datasetId);
  if (!contract) throw new AdaptationLabError(404, 'NO_CONTRACT', 'Contract not found.');
  if (contract.approvals) {
    throw new AdaptationLabError(409, 'ALREADY_APPROVED', 'Roles are frozen after human approval.');
  }
  const roles: RoleAssignment[] = rolesInput.map((r) => {
    if (!VARIABLE_ROLES.includes(r.role as VariableRole)) {
      throw new AdaptationLabError(400, 'INVALID_ROLE', `Invalid role '${r.role}' for '${r.field}'.`);
    }
    const role = r.role as VariableRole;
    if (role === 'UNRESOLVED') {
      return {
        field: r.field,
        role,
        rationale: r.rationale?.trim() || 'Unclassified in Lab UI; remains UNRESOLVED.'
      };
    }
    return { field: r.field, role, rationale: r.rationale };
  });
  const next = updateRoles(contract, roles);
  writeContract(store, next);
  return getAdaptationView(store, datasetId);
}

export function advanceCharacterization(
  store: LabStore,
  datasetId: string,
  by: string,
  now: string
): AdaptationView {
  let contract = readContract(store, datasetId);
  if (!contract) throw new AdaptationLabError(404, 'NO_CONTRACT', 'Contract not found.');
  if (contract.state !== 'MAPPED') {
    throw new AdaptationLabError(409, 'BAD_STATE', `Needs MAPPED (current: ${contract.state}).`);
  }
  contract = applyCharacterization(
    contract,
    contract.behaviors,
    {
      ...contract.leakage,
      note: contract.leakage.note ?? 'Lab: evaluation-only/forbidden listed as leakage flags.'
    },
    contract.confounders,
    by,
    now
  );
  writeContract(store, contract);
  return getAdaptationView(store, datasetId);
}

export function advanceEvidenceProposed(
  store: LabStore,
  datasetId: string,
  by: string,
  now: string
): AdaptationView {
  let contract = readContract(store, datasetId);
  if (!contract) throw new AdaptationLabError(404, 'NO_CONTRACT', 'Contract not found.');
  if (contract.state !== 'CHARACTERIZED') {
    throw new AdaptationLabError(409, 'BAD_STATE', `Needs CHARACTERIZED (current: ${contract.state}).`);
  }
  contract = proposeEvidence(contract, contract.evidenceFamilies, by, now);
  writeContract(store, contract);
  return getAdaptationView(store, datasetId);
}

export function approveContract(
  store: LabStore,
  datasetId: string,
  actor: string,
  now: string
): AdaptationView {
  let contract = readContract(store, datasetId);
  if (!contract) throw new AdaptationLabError(404, 'NO_CONTRACT', 'Contract not found.');
  if (contract.state !== 'EVIDENCE_PROPOSED') {
    throw new AdaptationLabError(
      409,
      'BAD_STATE',
      `Approval needs EVIDENCE_PROPOSED (current: ${contract.state}).`
    );
  }
  const approvals: HumanApproval = {
    roleAssignmentsBy: actor,
    chronologyBy: actor,
    evidenceInterpretationBy: actor,
    evaluationFirewallBy: actor,
    adapterSpecBy: actor,
    approvedAt: now
  };
  try {
    contract = humanApprove(contract, approvals, actor, now);
  } catch (err) {
    throw new AdaptationLabError(400, 'APPROVAL_FAILED', (err as Error).message);
  }
  writeContract(store, contract);
  return getAdaptationView(store, datasetId);
}

export function readyAdapterSpec(
  store: LabStore,
  datasetId: string,
  actor: string,
  now: string
): AdaptationView {
  let contract = readContract(store, datasetId);
  if (!contract) throw new AdaptationLabError(404, 'NO_CONTRACT', 'Contract not found.');
  if (contract.state !== 'HUMAN_APPROVED') {
    throw new AdaptationLabError(409, 'BAD_STATE', `Needs HUMAN_APPROVED (current: ${contract.state}).`);
  }
  try {
    contract = finalizeAdapterSpec(
      contract,
      {
        adapterVersion: `${datasetId}-spec-v1`,
        baselineStrategy: 'To be chosen at implementation (experimental).',
        checkpointRule: contract.chronology.checkpointPolicy,
        systemRule:
          contract.systemIdentity.mode === 'constant'
            ? `constant:${contract.systemIdentity.constantSystemId}`
            : `column:${contract.systemIdentity.systemField}`,
        regimeConditioning: null,
        persistenceRecoverySemantics: null,
        provenanceRequirement: 'Every observation must carry source field provenance.',
        unresolvedQuestions: contract.roles
          .filter((r) => r.role === 'UNRESOLVED')
          .map((r) => r.field)
      },
      actor,
      now
    );
  } catch (err) {
    throw new AdaptationLabError(400, 'SPEC_FAILED', (err as Error).message);
  }
  writeContract(store, contract);
  return getAdaptationView(store, datasetId);
}

export function assertKnownDataset(registry: Registry, store: LabStore, datasetId: string): void {
  if (registry.get(datasetId)) return;
  if (store.readManifest(datasetId)) return;
  throw new AdaptationLabError(404, 'UNKNOWN_DATASET', `Unknown dataset '${datasetId}'.`);
}

/** Delete persisted contract so the next ensureContract re-seeds from the current manifest. */
export function resetAdaptationContract(store: LabStore, datasetId: string): void {
  const path = join(store.root, 'adaptation', `${datasetId}.json`);
  if (existsSync(path)) unlinkSync(path);
}

