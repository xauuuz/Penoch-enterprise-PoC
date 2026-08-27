# PENOCH Adaptation Contract v1

**Status:** infrastructure complete — READY FOR UNSEEN DATASET #5  
**Module:** `src/adaptation/`  
**Does not modify:** PENOCH core, C-MAPSS/Milling/Algae/Battery results, Visual Lab manifests, existing adapters.

---

## Purpose

Standardize the manual process repeated across C-MAPSS, Milling, Algae, and Battery RW9:

```
raw dataset → profile → chronology → system identity → variable roles
  → measurable behavior → candidate evidence → human approval
  → adapter/domain specification → PENOCH
```

This is **not** an automatic domain-understanding system and **not** an LLM-generated ontology.

---

## What was learned from prior domains (generic only)

| Decision | Generic requirement | Domain-specific (kept out of contract) |
|---|---|---|
| System identity | column **or** constant; multi-system support | engine unit / raceway / single cell labels |
| Chronology | absolute/relative/sequence; causal `<= t` | cycle, end_seconds day, lab day |
| Variable roles | IDENTITY/CHRONOLOGY/MEASUREMENT/REGIME/CONTEXT/EVALUATION_ONLY/FORBIDDEN/UNRESOLVED | sensor names, Ah capacity, OD density |
| Leakage firewall | future, target, eval-protocol, age-proxy, regime-proxy, derived | RUL, ref-discharge Ah, failure labels |
| Evidence | measurable behaviors → proposed families **without** deltas | E/X/G/Y battery families, biomass growth |
| Human gate | roles, chronology, evidence, firewall, adapter spec | domain ontology parameters |
| Runnability | only after IMPLEMENTED | pipeline code |

---

## Lifecycle

```
RAW → PROFILED → MAPPED → CHARACTERIZED → EVIDENCE_PROPOSED
  → HUMAN_APPROVED → ADAPTER_SPEC_READY → IMPLEMENTED → EVALUATED
```

Also: **NOT_READY** (terminal non-runnable).

**Hard rule:** parsing columns never makes a dataset PENOCH-runnable.  
`canRunPENOCH(state)` is true only for `IMPLEMENTED` | `EVALUATED`.

---

## Automatic vs human-controlled

| Automatic (factual) | Human-controlled (semantic) |
|---|---|
| Row/column counts, missingness, uniqueness | Field role assignment |
| Numeric ranges, monotonic hints | Chronology *meaning* and checkpoint policy |
| Candidate chronology / entity / regime *hints* | Domain interpretation of behaviors |
| Duplicate/gap warnings | Evidence family approval |
| Causality filter `rowsAtOrBeforeT` | Evaluation firewall content |
| AdapterSpec field lists from roles | Thresholds, deltas, weights, phase cuts (**never auto**) |
| AI *proposals* (marked unapproved) | AI proposal approval; all five approval actors |

---

## Leakage protections

1. **Role firewall:** EVALUATION_ONLY / FORBIDDEN / UNRESOLVED cannot enter `AdapterSpec.permittedFields`.
2. **Evidence source check:** families sourcing leaked fields fail `validateContract` (`LEAKY_EVIDENCE_SOURCE`).
3. **No auto deltas:** `signalDeltaAssigned` must stay `false` at proposal; validation rejects `true`.
4. **Causality:** `rowsAtOrBeforeT` drops future rows; missing chronology rejected.
5. **AI:** `createAiProposal` always `approvedByHuman: false`; `assertNoUnapprovedApplied` blocks silent consume.
6. **Runnability gate:** ADAPTER_SPEC_READY still cannot run PENOCH.

---

## Visual Lab integration

- `adaptationFromManifest(manifest, hash, by, now)` seeds a **MAPPED** contract from an existing `DatasetManifest`.
- Existing manifests remain valid (`validateManifest` unchanged).
- `adapterStatus: UNMAPPED` on lab manifests is preserved; the Adaptation Contract adds a richer lifecycle **alongside** the lab, not instead of it.
- Profile extras not in the manifest → `addUnresolvedFromProfile` marks **UNRESOLVED** (never silent MEASUREMENT).

Intended workflow:

```
Add Dataset (lab) → Profile → Map Identity & Chronology → Classify Variables
  → Inspect Longitudinal Behavior → Propose Evidence → Human Approve
  → Adapter Spec Ready → Implement/Test Domain → Run PENOCH
```

---

## Module map

| File | Role |
|---|---|
| `types.ts` | Versioned schema |
| `lifecycle.ts` | State machine + runnability |
| `profiler.ts` | Deterministic Layer-A profiler |
| `validation.ts` | Contract + firewall validation |
| `ai-proposal.ts` | Proposal create/approve guards |
| `adapter-spec.ts` | Spec builder (no invented numerics) |
| `causality.ts` | `<= t` row filter |
| `contract.ts` | Factory + gated mutators |
| `manifest-seed.ts` | Lab manifest bridge |
| `index.ts` | Public export |

---

## Known limitations (v1)

- No UI wizard yet (API/types + tests only).
- Profiler is in-memory tabular only (CSV/JSON rows); `.mat` must be exported first (as algae did).
- Does not auto-implement adapters.
- Does not select Dataset #5.
- AI layer is proposal-only stubs; no LLM call wired.
- Manifest seed jumps RAW→MAPPED in one log entry (lab already did human mapping).

---

## READY FOR UNSEEN DATASET #5: **YES**

Next task should onboard Dataset #5 **through this contract** without writing a custom adapter first. Do not bake #5 properties into this infrastructure.
