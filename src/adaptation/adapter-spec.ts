/**
 * PENOCH ADAPTATION CONTRACT — adapter specification builder.
 *
 * Once human-approved, builds a machine-readable AdapterSpec from the contract.
 * It derives permitted/forbidden fields purely from the declared variable roles
 * (firewall-aware) and copies the evidence family ids, baseline strategy and
 * checkpoint rule. It NEVER invents thresholds, impact deltas, metric weights or
 * phase cuts — those stay explicit experimental/domain parameters in the future
 * adapter+domain, not in this onboarding layer.
 */
import type { AdaptationContract, AdapterSpec, VariableRole } from './types.js';

/** Roles that may be consumed as admissible evidence input (Layer A → B). */
const ADMISSIBLE: Readonly<VariableRole[]> = ['MEASUREMENT', 'REGIME', 'CONTEXT'];
/** Roles that are gating or structural but not evidence fuel. */
const STRUCTURAL_ROLES: Readonly<VariableRole[]> = ['IDENTITY', 'CHRONOLOGY'];
/** Roles that are firewall-blocked from evidence. */
const LEAKED_ROLES: Readonly<VariableRole[]> = ['EVALUATION_ONLY', 'FORBIDDEN'];

export interface AdapterSpecContext {
  readonly adapterVersion: string;
  readonly baselineStrategy: string;
  readonly checkpointRule: string;
  readonly systemRule: string;
  readonly regimeConditioning: string | null;
  readonly persistenceRecoverySemantics: string | null;
  readonly provenanceRequirement: string;
  readonly unresolvedQuestions: readonly string[];
}

/**
 * Builds the spec from an approved contract. Throws if the contract has not
 * reached HUMAN_APPROVED or later, so an unapproved contract can never yield a
 * runnable-looking spec.
 */
export function buildAdapterSpec(
  contract: AdaptationContract,
  ctx: AdapterSpecContext
): AdapterSpec {
  if (!['HUMAN_APPROVED', 'ADAPTER_SPEC_READY', 'IMPLEMENTED', 'EVALUATED'].includes(contract.state)) {
    throw new Error(
      `adaptation.adapter-spec: contract must be HUMAN_APPROVED or later to build a spec (state=${contract.state}).`
    );
  }
  const normalize = (fields: readonly string[]): string[] => [...new Set(fields)];

  const permittedFields = normalize(
    contract.roles
      .filter((r) => ADMISSIBLE.includes(r.role) || STRUCTURAL_ROLES.includes(r.role))
      .map((r) => r.field)
  );

  const forbiddenOrEvaluationFields = normalize(
    contract.roles
      .filter((r) => LEAKED_ROLES.includes(r.role) || r.role === 'UNRESOLVED')
      .map((r) => r.field)
  );

  return {
    datasetId: contract.dataset.id,
    adapterVersion: ctx.adapterVersion,
    systemRule: ctx.systemRule,
    checkpointRule: ctx.checkpointRule,
    permittedFields,
    forbiddenOrEvaluationFields,
    baselineStrategy: ctx.baselineStrategy,
    evidenceFamilyIds: contract.evidenceFamilies.map((f) => f.id),
    regimeConditioning: ctx.regimeConditioning,
    persistenceRecoverySemantics: ctx.persistenceRecoverySemantics,
    provenanceRequirement: ctx.provenanceRequirement,
    knownConfounders: contract.confounders.map((c) => c.id),
    unresolvedQuestions: ctx.unresolvedQuestions
  };
}