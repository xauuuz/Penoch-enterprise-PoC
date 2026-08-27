/**
 * PENOCH ADAPTATION CONTRACT — validation layer.
 *
 * Enforces the invariant that a contract never silently promotes a field to a
 * meaning, never leaks evaluation/forbidden fields into permitted evidence, and
 * never lets a proposed evidence family carry an auto-assigned signal delta.
 * Py + mirrors PENOCH's own fail-loudly validation convention: nothing is
 * silently repaired or defaulted.
 */
import type {
  AdaptationContract,
  RoleAssignment,
  VariableRole
} from './types.js';
import { VARIABLE_ROLES } from './types.js';

export interface ValidationIssue {
  readonly field: string;
  readonly code: string;
  readonly message: string;
}
export interface ValidationResult {
  readonly ok: boolean;
  readonly issues: readonly ValidationIssue[];
}

const issue = (field: string, code: string, message: string): ValidationIssue => ({ field, code, message });

/** Reserve roles that must never be treated as usable measurement/evidence. */
const LEAKY_ROLES: Readonly<VariableRole[]> = ['EVALUATION_ONLY', 'FORBIDDEN'];

/** A proposed evidence family must never carry a signal delta. */
export function evidenceFamilyDeltaFree(family: { readonly signalDeltaAssigned: boolean }): boolean {
  return family.signalDeltaAssigned === false;
}

export function roleOf(contract: AdaptationContract, field: string): VariableRole | null {
  const a = contract.roles.find((r) => r.field === field);
  return a ? a.role : null;
}

export function validateRoles(roles: readonly RoleAssignment[]): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  for (const r of roles) {
    if (!VARIABLE_ROLES.includes(r.role)) {
      out.push(issue(r.field, 'INVALID_ROLE', `Role '${r.role}' is not a known variable role.`));
    }
  }
  // Duplicate field assignments must not silently override.
  const seen = new Set<string>();
  for (const r of roles) {
    if (seen.has(r.field)) out.push(issue(r.field, 'DUPLICATE_ROLE', 'Field assigned more than once.'));
    seen.add(r.field);
  }
  return out;
}

/** Firewall: leaked roles must never appear as evidence input or permitted fields. */
export function validateFirewall(contract: AdaptationContract): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const leakedFields = contract.roles
    .filter((r) => LEAKY_ROLES.includes(r.role))
    .map((r) => r.field);
  // Evidence families may not draw on leaked fields.
  for (const fam of contract.evidenceFamilies) {
    for (const src of fam.sourceVariables) {
      if (leakedFields.includes(src)) {
        out.push(issue(fam.id, 'LEAKY_EVIDENCE_SOURCE', `Evidence family '${fam.id}' sources leaked field '${src}'.`));
      }
    }
    if (fam.signalDeltaAssigned) {
      out.push(issue(fam.id, 'EVIDENCE_HAS_DELTA', `Evidence family '${fam.id}' carries an auto-assigned signal delta; deltas are experimental/domain parameters only.`));
    }
  }
  const spec = contract.adapterSpec;
  if (spec) {
    for (const f of spec.permittedFields) {
      if (leakedFields.includes(f)) {
        out.push(issue(f, 'LEAKED_PERMITTED_FIELD', `Adapter spec permits leaked field '${f}'.`));
      }
    }
    for (const f of leakedFields) {
      if (!spec.forbiddenOrEvaluationFields.includes(f)) {
        out.push(issue(f, 'MISSING_FIREWALL_LISTING', `Leaked field '${f}' is not listed in forbiddenOrEvaluationFields.`));
      }
    }
  }
  return out;
}

export function validateContract(contract: AdaptationContract): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (contract.version !== 'v1') issues.push(issue('version', 'BAD_VERSION', `Expected contract version 'v1', got '${contract.version}'.`));
  issues.push(...validateRoles(contract.roles));
  issues.push(...validateFirewall(contract));
  // Unresolved fields must remain explicitly UNRESOLVED — never silently reused.
  for (const r of contract.roles) {
    if (r.role === 'UNRESOLVED') {
      // Allowed to exist; just require an explicit rationale so it is not silent.
      if (!r.rationale) issues.push(issue(r.field, 'UNRESOLVED_NO_RATIONALE', `Field '${r.field}' is UNRESOLVED without rationale.`));
    }
  }
  return { ok: issues.length === 0, issues };
}