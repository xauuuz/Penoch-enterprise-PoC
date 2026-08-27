# PENOCH Experimental Protocol (canonical)

**Status:** DEFAULT OPERATING CONTRACT for future dataset experiments  
**Version:** 1.0  
**Nature:** Documentation only — consolidates rules already established by C-MAPSS, Milling, Algae, Battery RW9, Adaptation Contract v1, Visual Lab provisional ingest, and MetroPT3.  
**Does not invent a new methodology.**

| Related | Path |
|---|---|
| Architecture map | ARCHITECTURE_INDEX.md |
| Chronological history | PASSDOWN.md |
| Onboarding schema | rtifacts/adaptation-contract-v1.md · src/adaptation/ |
| Lab | isual-console/ |

---

## 0. Purpose

Every new longitudinal dataset experiment follows the same discipline so that:

- **evidence generation never sees ground truth** used for scoring;
- **one implementation and one frozen run** precede any outcome reveal;
- **poor results are preserved**, not tuned away;
- **PENOCH core stays frozen** unless a domain-independent invariant failure is proven and escalated separately;
- prior domains remain **regression-stable**.

This protocol is the **default**. Domain preregistrations may only *specialize* it; they may not silently weaken permanent rules.

---

## 1. Standard workflow (lifecycle)

`
INGEST → PROFILE → MAP → CHARACTERIZE → PREREGISTER
  → IMPLEMENT ONCE → TEST → FREEZE RUN + HASH
  → REVEAL GT → EVALUATE → CLASSIFY → STOP
`

Aligned Adaptation Contract / Lab states (when using src/adaptation/):

| Protocol stage | Typical contract state | PENOCH-runnable? |
|---|---|---|
| INGEST | RAW / provisional manifest | **No** |
| PROFILE | PROFILED | **No** |
| MAP | MAPPED | **No** |
| CHARACTERIZE | CHARACTERIZED | **No** |
| PREREGISTER | EVIDENCE_PROPOSED (+ human gates toward ADAPTER_SPEC_READY) | **No** |
| IMPLEMENT ONCE | IMPLEMENTED (after code exists) | Only after implement |
| FREEZE RUN | run artifact + hash (pre-GT) | Run complete; immutable |
| REVEAL GT → EVALUATE | EVALUATED (scoring only) | Eval tooling only |
| STOP | — | No further change to that experiment version |

**A dataset is never PENOCH-runnable merely because columns parse.**  
Parsing → UNMAPPED / NOT_READY / provisional. Runnability requires an implemented adapter under a frozen contract.

**Mandatory STOP** after CLASSIFY for that experiment version. No post-reveal parameter loop. A new version (v2) requires a **new** preregistration, not silent edits to v1.

---

## 2. Agent startup procedure

Before any experiment work:

1. **Read EXPERIMENT_PROTOCOL.md** (this file) — permanent rules and command vocabulary.
2. **Read ARCHITECTURE_INDEX.md** — where code and artifacts live; what must not be touched.
3. **Read the relevant latest PASSDOWN.md section(s)** for the dataset / stage in play.
4. **Inspect only files relevant to the current stage and domain** (do not re-audit completed frozen experiments unless the task says so).
5. **Continue from the recorded lifecycle state** (Adaptation contract, prereg artifact, or PASSDOWN). Do not skip gates (e.g. do not IMPLEMENT before PREREGISTER is frozen).

If the lifecycle state is unclear → report STATUS and STOP rather than guessing.


---

## 3. Permanent protocol rules

These apply to **every** future dataset experiment unless an explicit, documented protocol amendment supersedes them.

### 3.1 Causal chronology

- **State at checkpoint t may consume only information available at or before t.**
- No future rows, future windows, centered smoothers that use future samples, or retrospective labels in the evidence path.
- Chronology must be unambiguous (timestamp and/or monotonic sequence). Missing chronology → reject runnability, not silent invent.
- Checkpoint policy must be justified by **sampling structure and physical operation**, not by alignment to held-out events.
- Age, calendar day index, step count, and pure life counters must **not** be used as structural evidence (FORBIDDEN / age-proxy risk).

### 3.2 System identity

- Every observation belongs to an explicit **systemId**.
- Identity modes: **column** or **constant** (single asset); multi-system supported when a real entity column exists.
- No cross-system leakage in baselines or residuals unless the preregistration explicitly allows shared *context* (and still not as independent multi-system corroboration when systems are not independent).

### 3.3 Variable roles

Every relevant field is classified as exactly one of:

| Role | Meaning |
|---|---|
| IDENTITY | System/entity key |
| CHRONOLOGY | Time / order for causality |
| MEASUREMENT | Allowed ordinary telemetry for evidence |
| REGIME | Operating-condition conditioner (not health GT) |
| CONTEXT | Context only; structural weight only if prereg says so (usually zero alone) |
| EVALUATION_ONLY | Held-out scoring; never adapter input |
| FORBIDDEN | Must not enter evidence (e.g. pure age proxy) |
| UNRESOLVED | Not yet decided; **never silently treated as MEASUREMENT** |

- New/unclassified fields default to **UNRESOLVED**.
- Role assignment is **human-controlled**. Profilers and AI may only *propose*.

### 3.4 Evidence vs context vs evaluation-only

| Layer | Content | May enter PENOCH evidence? |
|---|---|---|
| **A — Ordinary telemetry** | MEASUREMENT (+ allowed REGIME conditioning, CONTEXT as preregistered) | **Yes** (per contract) |
| **B — Domain interpretation** | Families, promotion rules, experimental ontology | Yes, as adapter/domain under frozen prereg |
| **C — Ground truth / outcomes** | Failure times, RUL, capacity SOH, maintenance labels, phase labels used for scoring | **Never** in adapter/run |

### 3.5 Ground-truth / evaluation firewall

- Layer C is **evaluation-only** until a **frozen run hash** exists.
- Adapter, domain, thresholds, checkpoint design, family definitions, and promotion rules must be fixed **without** Layer C.
- Eval tooling that reads Layer C must be a **separate path** from load/features/pipeline.
- Runtime/tests should assert forbidden fields and outcome strings cannot enter the evidence path where practical (Battery RW9 / MetroPT3 pattern).

### 3.6 Human approval boundaries

- The system may **propose** roles, chronology, confounders, and evidence questions.
- The system may **not** silently approve domain semantics, invent signal deltas, or auto-mark IMPLEMENTED.
- Required human gates (Adaptation Contract): role assignments, chronology, evidence interpretation, evaluation firewall, adapter specification.
- AI proposals remain **PROPOSED** until explicit human approval; they never auto-apply to PENOCH state.

### 3.7 Domain interpretation

- Path is always: **raw measurement → physical/operational interpretation → candidate evidence question → (later) structural impact**.
- Do **not** jump **measurement → degradation** without an intermediate, preregistered interpretation.
- Do **not** force Milling/C-MAPSS/Battery/Algae/Metro ontologies onto a new domain by default.
- Bidirectional evidence (development, stability, deterioration, recovery) is allowed when the data support it (Algae lesson).

### 3.8 Confounders and regime conditioning

- Operating regimes, environmental drivers, interventions, sampling artifacts, and age must be listed as confounders where relevant.
- Ordinary regime transitions (load/offload, C/D/R, etc.) must **not** themselves equal structural evidence.
- Strongly dependent conditioners must not be double-counted (e.g. MPG≈COMP).
- Shared environment across systems is **context**, not independent multi-system corroboration (Algae).

### 3.9 Evidence independence and anti-stacking

- Correlated families/variables that measure the same underlying channel count as **one** independent vote for structural promotion when the prereg says so.
- Cross-family / persistent agreement is preferred over single-sensor spikes.
- **Repeated observations of one persistent condition must not manufacture unbounded independent structural events** — solve at **adapter/evidence** level (cooldown, rearm, open-block rules). Do **not** modify generic PENOCH accumulation to fix stacking for one domain.

### 3.10 Recovery / improvement semantics

- Temporary normalization, off periods, cooling, rest rebound, single in-band bucket, or gap credit must **not** automatically equal structural recovery.
- Genuine recovery requires preregistered **persistence** under **comparable operating conditions**, preferably **cross-family**, after a prior structural adverse state (MetroPT3 / Battery lessons).
- Positive development (growth) is first-class when justified (Algae); it is not inverse degradation by default.

### 3.11 Experimental parameters

- Every newly chosen numeric (window, threshold, z-cut, delta, weight, phase cut, staleness, cooldown, etc.) must carry:
  - `experimental: true`
  - explicit **basis** string
  - **model_version** / domain version
- Parameters are frozen **before** Layer C reveal.
- **No post-reveal tuning.** Poor results are preserved.

### 3.12 Pre-reveal correctness fixes

Allowed **before** Layer C reveal if they fix genuine coding/semantic mismatches with the **already frozen** preregistration.

For each repair record: defect; why it violates preregistered semantics; before/after; Layer C unavailable; whether any frozen numeric changed (**prefer no**).

**Forbidden:** silently reinterpreting the contract because the trajectory looks bad.

### 3.13 Deterministic runs

- Same inputs + same params → byte-stable or hash-stable evidence/run artifacts.
- Tests must cover deterministic replay for the domain adapter.

### 3.14 Frozen-run hashing

- Produce exactly **one** completed pre-reveal run for experiment version vN.
- Persist trajectory and a **cryptographic hash** of the frozen artifact.
- After the hash exists, the **vN trajectory is immutable**. No rerun with changed parameters after GT reveal for that version.

### 3.15 Post-reveal no-tuning rule

- Layer C may be used **only** for evaluation of the frozen trajectory.
- No threshold, family, checkpoint, delta, or weight changes after reveal for vN.
- Disagreement between an automated labeler and preregistered criteria → **preregistered criteria win** (RW9 / MetroPT3). Record the discrepancy.

### 3.16 Anti-cheat / trivial baselines

Preregister and report at least where applicable:

| Baseline | Question |
|---|---|
| **Age-only** | Does the result collapse to chronology / life index? |
| **Regime-only** | Is structure just operating-mode switching? |
| **Temperature-only / single-driver** | Is one context channel explaining deterioration? |
| **Single-family / single-sensor** | Is multi-family promotion real or decorative? |

**Success requires information beyond these trivial explanations**, not merely an alert near an event.

### 3.17 Honest outcome classification

| Class | Meaning (generic) |
|---|---|
| **SUCCESS** | Structural signal beyond age/regime/trivial drivers; firewall clean; recovery/adverse discipline per prereg; N-limitation stated if N small |
| **PARTIALLY INFORMATIVE** | Some real signal; important prereg bars only partly met |
| **INCONCLUSIVE** | Cannot separate from age/regime/thermal/chatter/saturation; or insufficient independent systems |
| **FAILED** | Leakage; post-reveal tuning; direction dominated by age or regime switching in a disqualifying way; false recovery from ordinary context; stacking unbounded; or core changed to make this domain pass |

Mandatory failure modes include: evaluation leakage; post-reveal tuning; core modification required specifically so this domain passes.

**N=1 (or small N) remains a limitation under every outcome.**

### 3.18 Core-change escalation

- A poor domain result does **not** justify changing `src/penoch/**`.
- Attribute failure first to: dataset limits → evidence adapter → domain ontology → chronology/checkpoint design → only then generic core invariant.
- If a **domain-independent** core invariant failure appears: **document it and STOP**. Do not patch core inside the domain experiment.
- Core changes are a **separate** integrity/architecture task with explicit hash baseline updates — never smuggled into a dataset run.

### 3.19 Preservation and regression

- Do not modify completed experiment artifacts, frozen runs, or historical results to improve a narrative.
- Do not break existing adapters/domains when adding a new one.
- Run relevant prior-domain regressions and **core hash verification** (38/38 post-integrity baseline unless a separate core task updated it).
- PASSDOWN is **append-only** for experiment completion records.

### 3.20 Ingest without prior knowledge

- Provisional ingest is allowed: profile + UNRESOLVED fields + NOT_READY / pre-mapping state (Visual Lab).
- Missing identity/chronology/roles are **Adaptation blockers**, not upload errors.
- UNMAPPED / provisional datasets **cannot run PENOCH**.


---

## 4. Domain-specific decisions (not protocol)

The following are **chosen per dataset in that dataset preregistration / domain**. Copying them as the PENOCH default is a protocol violation.

| Kind | Examples (do **not** reuse blindly) |
|---|---|
| Checkpoint grain | C-MAPSS cycle; Algae lab day; Battery daily end_seconds; MetroPT 5-minute wall-clock buckets |
| Regime grammar | C/D/R; load/offload COMP–DV; milling speed/feed; algae shared irradiance |
| Evidence family IDs | Battery E/X/G/T/Y; MetroPT F1–F6; algae biomass/nutrient/photo; C-MAPSS sensor cohort residuals |
| Numeric envelopes | z-cuts, persist days/buckets, cooldowns, phase metric cuts, impact deltas |
| Promotion vote rules | yMinFamilies, pneumatic cluster, thermal veto specifics |
| GT definition | RUL, reference-discharge Ah, milling wear proxy, MetroPT failure table, algae process metrics only |
| System count assumptions | Fleet FD00x vs N=1 RW9 vs N=3 raceways |

**Protocol says:** freeze *some* causal checkpoint, *some* firewall, *some* families, *some* anti-cheat — not *which* numbers Battery or MetroPT used.

---

## 5. Stage definitions (detail)

### 5.1 INGEST
Provisional ingest + parse; no forced complete mapping. **STOP:** openable provisional dataset; not runnable.

### 5.2 PROFILE
Deterministic factual profiler only (hints, not degradation conclusions). **STOP:** PROFILED facts; roles still human.

### 5.3 MAP
Human-supported identity, chronology, roles. Unsupported → UNRESOLVED/FORBIDDEN. EVALUATION_ONLY only with real scoring reason. **STOP:** MAPPED; no PENOCH run.

### 5.4 CHARACTERIZE
Physical meaning from schema + allowed docs + regime-conditioned telemetry. If docs mix sensors with failure chronology: sensor/architecture only; record outcomes excluded. No failure-window slicing when firewalled. Confounders + evidence *questions* only — no deltas/weights/phase cuts. **STOP:** CHARACTERIZED.

### 5.5 PREREGISTER
Freeze experimental question, checkpoint/gaps, regimes, families, independence, promotion, recovery, context, parameters (or defer deltas with assign-once-pre-run), anti-cheat, eval questions, outcome classes, firewall, core-change rule. No Layer C. **STOP:** PREREGISTRATION FROZEN; no adapter unless user also commands RUN.

### 5.6 IMPLEMENT ONCE
Smallest adapter/domain honoring frozen contract. Assign remaining experimental numerics once pre-reveal with basis; freeze. Correctness repairs only per §3.12. **STOP (before run):** code+tests green; params frozen; no Layer C.

### 5.7 TEST
Causality, firewall, determinism, regime≠structure, context≠solo structure, anti-stack, recovery discipline, core hashes, regressions. **STOP:** pass/fail reported; no GT retune.

### 5.8 FREEZE RUN + HASH
One full chronology run; artifact + cryptographic hash; immutable. **STOP:** hash exists; Layer C sealed.

### 5.9 REVEAL GT
Separate eval tooling reads Layer C; record source and post-hash access. **STOP:** GT for scoring only.

### 5.10 EVALUATE
Prereg questions; baselines; GT tables; FP/false-recovery analysis. **STOP:** eval artifact; no param changes.

### 5.11 CLASSIFY
SUCCESS / PARTIALLY INFORMATIVE / INCONCLUSIVE / FAILED per prereg + §3.17. CORE MODIFICATION JUSTIFIED YES/NO. PASSDOWN append. **STOP:** experiment version closed.

---

## 6. Command vocabulary

Future instructions may use these short commands. Each maps to this protocol and includes a **mandatory STOP**.

| Command | Means | Produces / advances | Mandatory STOP |
|---|---|---|---|
| **INGEST \<dataset\>** | Provisional ingest + profile hooks; no forced full mapping | Dataset record; PROFILED/RAW facts; UNRESOLVED fields | After openable provisional dataset; **not** mapped-complete unless already known |
| **MAP \<dataset\>** | Human-supported identity, chronology, roles only | MAPPED contract; role table | After MAPPED; **no** characterize force-fit |
| **CHARACTERIZE \<dataset\>** | Physical meaning, regimes, confounders, evidence questions; firewall docs | CHARACTERIZED artifact + contract | After CHARACTERIZED; **no** prereg numbers from GT; **no** adapter |
| **PREREGISTER \<dataset\>** | Freeze experimental contract without Layer C | Prereg MD/JSON; EVIDENCE_PROPOSED (+ gates as appropriate) | After **PREREGISTRATION FROZEN**; **no** implement unless user also issues RUN |
| **RUN FROZEN EXPERIMENT \<dataset\>** | Implement once + test + one pre-reveal run + hash (**no** GT in path) | Adapter/domain; tests; frozen run + **runHash** | After hash; **do not** reveal GT until hash sealed |
| **EVALUATE \<dataset\>** | Post-hash Layer C reveal + score + classify | Eval artifact; outcome class; PASSDOWN | After CLASSIFY; **no** tuning; **STOP** |
| **STATUS \<dataset\>** | Report lifecycle, blockers, hashes, firewall, last outcome | Read-only report | Immediately after status (no mutations) |

**Composition rule:** `RUN FROZEN EXPERIMENT` must complete **FREEZE RUN + HASH** before any GT read. If a single user message says run and evaluate, still **hash first**, then evaluate — never tune between.

**Refusal rule:** If asked to skip firewall, tune after reveal, or patch core to pass a domain → refuse, cite this protocol, STOP.

---

## 7. Deliverables checklist (per experiment version)

| Stage | Typical artifacts |
|---|---|
| Profile/Map | Lab manifest; Adaptation contract; optional `artifacts/<id>-*-mapping.md` |
| Characterize | `artifacts/<id>-characterization.md` (+ json) |
| Preregister | `artifacts/<id>-preregistration.md` (+ json) |
| Implement | `domains/<id>/`, `src/adapters/<id>/`, `tests/<id>/` |
| Freeze | `artifacts/<id>-vN-run.json` with **runHash** |
| Evaluate | `artifacts/<id>-vN-evaluation.json`, `artifacts/<id>-vN-results.md` |
| Close | PASSDOWN append |

---

## 8. What this protocol is not

- Not an automatic scientist or LLM ontology generator.
- Not a license to maximize benchmark accuracy.
- Not a reason to rewrite C-MAPSS/Milling/Algae/Battery/MetroPT history.
- Not a substitute for domain preregistration detail.

---

## 9. Amendment rule

Permanent rules change only by an explicit protocol version bump (this file) plus PASSDOWN note.  
Domain preregs do not amend permanent rules by implication.

---

## 10. Source experiments (consolidation map)

| Source | What it contributed to permanent rules |
|---|---|
| C-MAPSS FD001–FD004 | Causal unit→cycle; eval-only RUL; shared preprocessing vs per-subset tuning ban; core frozen across complexity |
| Milling | Cross-domain portability; adapter-depth without core change; handoff/SEUS boundary discipline |
| Algae | Bidirectional development/recovery; async multi-rate; missing≠zero; shared env not multi-system proof; process eval without phase GT |
| Battery RW9 | Prereg before implement; Layer C capacity firewall; age/regime/temp baselines; prereg criteria beat auto-labeler; N=1 limit |
| Adaptation Contract v1 | Lifecycle gates; roles; human approval; UNRESOLVED; profiler≠interpretation |
| Visual Lab provisional ingest | Ingest without prior knowledge; mapping as readiness gate |
| MetroPT3 | Doc firewall (sensors vs failure table); regime conditioning; cross-family promotion; strict recovery; freeze-hash-then-reveal; honest INCONCLUSIVE |

---

**End of EXPERIMENT_PROTOCOL.md v1.0**
