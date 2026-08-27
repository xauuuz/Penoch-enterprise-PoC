/**
 * PENOCH ADAPTATION CONTRACT — seed from an existing Visual Lab DatasetManifest.
 *
 * Read-only consumer of the lab manifest. Existing manifests remain compatible.
 * Does not rewrite completed experiment contracts. Does not invent thresholds.
 */
import type { DatasetManifest } from '../../visual-console/shared/types.js';
import type {
  AdaptationContract,
  ChronologyKind,
  RoleAssignment,
  SystemIdentity
} from './types.js';
import { ADAPTATION_CONTRACT_VERSION } from './types.js';

function chronologyKindFromUnit(unit: DatasetManifest['timeUnit']): ChronologyKind {
  switch (unit) {
    case 'datetime':
      return 'timestamp-absolute';
    case 'elapsed-numeric':
      return 'timestamp-relative';
    case 'integer-sequence':
    default:
      return 'sequence-index';
  }
}

/**
 * Builds a contract in state MAPPED from a validated Visual Lab manifest.
 * Roles come only from the human-declared manifest buckets. Unclassified
 * columns are NOT silently assumed MEASUREMENT — callers must add them as
 * UNRESOLVED if they appear in a profile but not in the manifest.
 */
export function adaptationFromManifest(
  manifest: DatasetManifest,
  datasetHash: string,
  by: string,
  now: string
): AdaptationContract {
  const isConstant = manifest.systemIdentity === 'constant';
  const systemIdentity: SystemIdentity = isConstant
    ? {
        mode: 'constant',
        systemField: null,
        constantSystemId: manifest.constantSystemId ?? null,
        multiSystem: false
      }
    : {
        mode: 'column',
        systemField: manifest.systemField || null,
        constantSystemId: null,
        multiSystem: true
      };

  const roles: RoleAssignment[] = [];
  if (!isConstant && manifest.systemField) {
    roles.push({ field: manifest.systemField, role: 'IDENTITY' });
  }
  if (manifest.timeField) {
    roles.push({ field: manifest.timeField, role: 'CHRONOLOGY' });
  }
  for (const m of manifest.measurements) {
    if (m === manifest.systemField || m === manifest.timeField) continue;
    roles.push({ field: m, role: 'MEASUREMENT' });
  }
  for (const c of manifest.conditions ?? []) {
    if (roles.some((r) => r.field === c)) continue;
    roles.push({
      field: c,
      role: 'REGIME',
      rationale: 'Declared as a condition in the Visual Lab manifest.'
    });
  }
  for (const e of manifest.evaluationOnly ?? []) {
    if (roles.some((r) => r.field === e)) continue;
    roles.push({
      field: e,
      role: 'EVALUATION_ONLY',
      rationale: 'Declared evaluation-only in the Visual Lab manifest; must never enter evidence.'
    });
  }

  const mappingComplete =
    Boolean(manifest.timeField && String(manifest.timeField).trim()) &&
    (isConstant
      ? Boolean(manifest.constantSystemId && String(manifest.constantSystemId).trim())
      : Boolean(manifest.systemField && String(manifest.systemField).trim())) &&
    manifest.provisional !== true;

  const state = mappingComplete ? 'MAPPED' : 'PROFILED';

  return {
    version: ADAPTATION_CONTRACT_VERSION,
    state,
    dataset: {
      id: manifest.id,
      source: manifest.sourcePath,
      versionOrHash: datasetHash,
      provenanceNote: manifest.provisional
        ? `Provisional ingest from Visual Lab by ${manifest.createdBy}; mapping deferred to Adaptation.`
        : `Seeded from Visual Lab manifest declared by ${manifest.createdBy}.`
    },
    systemIdentity,
    chronology: {
      timeField: manifest.timeField,
      kind: chronologyKindFromUnit(manifest.timeUnit),
      asyncVariables: false,
      samplingNote: mappingComplete
        ? 'Unknown until characterized; async sampling not yet assessed.'
        : 'Chronology not yet human-declared (provisional ingest).',
      checkpointPolicy: 'Not yet chosen; causality rule: state at t consumes only information <= t.',
      gapsHandling: 'Not yet decided.',
      duplicateHandling: 'Not yet decided.',
      causalityNote: 'State at checkpoint t may consume only information available at or before t.'
    },
    roles,
    leakage: {
      futureInformationRisk: false,
      targetLeakage: false,
      evaluationProtocolLeakage: false,
      ageTimeProxyRisk: false,
      regimeProxyRisk: false,
      derivedVariableLeakage: false,
      note: 'Not yet assessed by a human; defaults are provisional.'
    },
    behaviors: [],
    evidenceFamilies: [],
    confounders: [],
    approvals: null,
    aiProposals: [],
    adapterSpec: null,
    lifecycleLog: [{ from: 'RAW', to: state, at: now, by }]
  };
}

/**
 * Merge profile-discovered field names that the manifest never classified.
 * Each becomes UNRESOLVED (never silently MEASUREMENT).
 */
export function addUnresolvedFromProfile(
  contract: AdaptationContract,
  profileFieldNames: readonly string[]
): AdaptationContract {
  const known = new Set(contract.roles.map((r) => r.field));
  const extra: RoleAssignment[] = [];
  for (const name of profileFieldNames) {
    if (known.has(name)) continue;
    extra.push({
      field: name,
      role: 'UNRESOLVED',
      rationale: 'Present in factual profile but not declared in the Visual Lab manifest.'
    });
  }
  if (extra.length === 0) return contract;
  return { ...contract, roles: [...contract.roles, ...extra] };
}
