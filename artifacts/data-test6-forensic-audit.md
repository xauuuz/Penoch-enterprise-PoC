# DATA_TEST6 (Azure PdM) — FORENSIC PROVENANCE AUDIT

**Task type:** read-only forensic audit, triggered by an external claim of MetroPT3/Azure content contamination in the DATA_TEST6 preregistration artifact.
**Nothing was fixed, repaired, rerun, retroactively assigned, or rewritten during this audit.** No preregistration, run, evaluation, adapter, domain, test, or `src/penoch/**` file was modified. Only new files were created: this artifact, its `.json` mirror, and the PASSDOWN.md append below.

---

## 1. Evidence preservation

`git status` at the start of this audit (unchanged by the audit itself):

```
Changes not staged for commit:
  modified:   PASSDOWN.md
  modified:   domains/metropt3/metropt3-domain.ts
  modified:   src/adapters/metropt3/features.ts
  modified:   src/adapters/metropt3/load.ts
Untracked: DATA_TEST6/, all azure-pdm-* artifacts, src/adapters/azure-pdm/**,
  domains/azure-pdm/**, tests/azure-pdm/**, metropt3-v2-* artifacts, various tools/*
```

**Critical fact:** `artifacts/azure-pdm-preregistration.md` and `.json` (and every other azure-pdm artifact) are **untracked** — they were never committed to git. There is **no git history** for any DATA_TEST6 artifact; `git log --all --follow` on both files returns empty. Provenance for this experiment can therefore be established **only** from filesystem metadata (NTFS creation/last-write timestamps) and content cross-referencing, not from commit history.

SHA-256 of the artifacts governing this audit, recorded before any further action:

| File | SHA-256 |
|---|---|
| `artifacts/azure-pdm-preregistration.md` | `455B99776AB83FA4F4E26DFC3497D1C32E92AF32ECDAFB116E8789796A1E220C` |
| `artifacts/azure-pdm-preregistration.json` | `1BF6C939A6B2EFCCA6A14D8E3297FAFE7BEAFCF18166D9FAC5A19291193394EA` |
| `artifacts/azure-pdm-v1-run.json` | `9D055F51F372949291AA01490EEBE66E2E923FF4A50C60F0B7AEC99EBAF03E3E` |
| `artifacts/azure-pdm-v1-evaluation.json` | `6FBD59AF2DDE6BABE7023D78C9A2BD7BD0B51FF3ECCFA9856FDAB3EE555E0EBE` |
| `artifacts/azure-pdm-characterization.md` | `BB70C7E3E2BA44575AB99897528DDF1E6DAE239740B1B1AEB7AC3D074F3B2A10` |
| `artifacts/azure-pdm-adaptation-mapping.md` | `9FAA38B5AB9001EDACF8A8027F0BDBCAC3FB41EF1D4A285DD15D33F63A41717B` |
| `artifacts/azure-pdm-ingest.md` | `B0512AA28CDA5C5495AA85765D48316BC48F2A2F2D33A9BA528FF2625483982A` |

`src/penoch/**`: zero diff (`git status --short -- src/penoch` empty), unchanged throughout.

---

## 2. Full DATA_TEST6/Azure-PdM artifact inventory

| Stage | Artifact(s) | NTFS Created | NTFS LastWrite |
|---|---|---|---|
| INGEST | `artifacts/azure-pdm-ingest.md`/`.json`; `tools/_ingest_data_test6_profile.py`, `tools/_ingest_data_test6_relationships.py` | 2026-08-30 13:53–13:56 | same |
| MAP | `artifacts/azure-pdm-adaptation-mapping.md`/`.json` | 14:03:40 / 14:03:59 | same |
| CHARACTERIZE | `artifacts/azure-pdm-characterization.md`/`.json`; `tools/_characterize_data_test6.py` | 14:10:03–14:14:14 | same |
| **PREREGISTER** | `artifacts/azure-pdm-preregistration.md`/`.json` | **14:27:39.142 / 14:27:49.995** | identical to Created (single write, never subsequently edited on disk) |
| IMPLEMENT (adapter/domain) | `src/adapters/azure-pdm/{features,candidates,pipeline,load}.ts`, `domains/azure-pdm/azure-pdm-domain.ts` | see §4 table | identical to Created for every one of these files (none edited after creation) |
| TEST | `tests/azure-pdm/azure-pdm-v1.test.ts` | 14:33:47.922 | same |
| FREEZE/RUN | `tools/freeze-azure-pdm-v1-run.ts`, `artifacts/azure-pdm-v1-run.json` | 14:36:51 / 14:42:09 | same |
| VERIFY | `tools/_verify_azure_pdm_runhash.ts` (created and run in this session, post-freeze) | this audit's predecessor turn | — |
| REVEAL/EVALUATE | `tools/_azure_pdm_eval_post.py`, `artifacts/azure-pdm-v1-evaluation.json` | 14:44:02 / 14:44:41 | same |
| PASSDOWN | Four DATA_TEST6 sections appended (MAP, CHARACTERIZE, PREREGISTER→CLASSIFY, and this audit) | — | `PASSDOWN.md` shows as modified in `git status` (append-only, prior sections byte-identical) |

Deleted during the session, **content no longer recoverable from the filesystem**: `tools/_azure_pdm_smoke.ts` (a temporary pipeline smoke-test script, removed after formal tests were written). Its absence is a genuine evidentiary gap — see §7.

No other DATA_TEST6-named files exist anywhere in the repository (confirmed by `find . -iname "*data_test6*" -o -iname "*azure-pdm*"`, excluding `node_modules`).

---

## 3. Identifying the authoritative preregistration

**Path:** `artifacts/azure-pdm-preregistration.md` (prose) + `artifacts/azure-pdm-preregistration.json` (machine copy).
**Title (verified by direct read, line 1):** `Azure Predictive Maintenance (DATA_TEST6) — PREREGISTRATION (frozen before implementation)`.
**Explicitly referenced by implementation:** yes — `src/adapters/azure-pdm/features.ts` line 4 ("Preregistration mapping (artifacts/azure-pdm-preregistration.md §3/§4)") and `domains/azure-pdm/azure-pdm-domain.ts` lines 12–13 ("All numeric parameters ... recorded in artifacts/azure-pdm-preregistration.md BEFORE any Layer-C access") both cite this exact file by name as authoritative.

**The externally-described document does not exist in this repository.** An exhaustive search (`find . -iname "*preregist*"`, 7 total files repo-wide) plus full-text reads of every MetroPT3-titled preregistration (`metropt3-preregistration.md`, `metropt3-v2-preregistration.md`) and grep of `azure-pdm-preregistration.md` for the fields cited in the external report found:

- `azure-pdm-preregistration.md`: title is Azure-only, content is 100% Azure fields (`volt`,`rotate`,`pressure`,`vibration`,`errorID`,`model`,`age`,`PdM_maint.csv`,`PdM_failures.csv`). **Zero** occurrences of `under_load`, `DV_eletric`, `motor_current`, `oil_temperature`, `Towers`/compressor semantics. Its lifecycle line reads `PREREGISTRATION ONLY`, not "READY FOR ONE IMPLEMENTATION + FROZEN RUN: NO".
- `metropt3-preregistration.md` (v1): title *is* literally "MetroPT3 — Evidence Preregistration". **Zero** Azure fields. Lifecycle reads `READY FOR ONE IMPLEMENTATION + FROZEN RUN: **YES**` — the opposite of the alleged "NO".
- `metropt3-v2-preregistration.md`: also titled "MetroPT3 — Evidence Preregistration"-style. **Zero** Azure fields. Does not use the phrase "READY FOR ONE IMPLEMENTATION" at all; its JSON copy reads `"preregistrationFrozen": true`. This document *did* go through a real, separate, properly-handled provenance event (PASSDOWN "METROPT3 v2 IMPLEMENTATION — BLOCKED", an internal self-contradiction in its own §3.1 quiet-bucket gating rule, caught **before** any implementation and resolved via a disclosed, additive amendment before implementation resumed) — a genuine incident, but about MetroPT3's own internal logic, with **no Azure fields involved at any point**.
- The exact field names quoted in the external report as "MetroPT3-specific ontology" — `TS_probe` and `reservoirs_pressure` — **do not appear anywhere in this repository**, in any file, under any name. The real MetroPT3 field names are `Oil_temperature`, `Reservoirs`, `TP2`, `TP3`, `Motor_current` — similar in domain but not textually identical to what was quoted.

**Most likely reconciliation (stated as an inference, not a proven fact):** `azure-pdm-preregistration.md` mentions "MetroPT3" **by name, five times, all in comparative design-rationale prose** ("a deliberate departure from MetroPT3 v2's rolling baseline," "unlike MetroPT3 v2's contributor-set-driven baseline-gating machinery," "no MetroPT3-v2-style retrofit needed," "mirroring the MetroPT3 F1+F5-pneumatic-cluster-style dominance check"). A shallow or keyword-only scan for the string "MetroPT3" would find real hits inside the genuine Azure document and could plausibly be misreported as "title says MetroPT3" / "contains MetroPT3 ontology" without distinguishing a comparative mention from an actual field-level import. This reconciles the report's title claim and general shape without requiring any file that matches its literal field-list description to exist. This explanation is offered because the evidence supports it; it is not offered to dismiss the audit request, and the finding in §4 below shows a **real, independently-discovered provenance defect** in the same document that the external report did not describe.

**Verdict for this section: (A) with a caveat, closer to (D)-then-resolved.** No document combining MetroPT3 and Azure PdM fields exists. The file that *did* govern implementation is unambiguous (`azure-pdm-preregistration.md`, explicitly cited by the code) and topically uncontaminated. However, see §4/§5 — a genuine, different, and more serious provenance defect was found in that same file by direct timestamp forensics.

---

## 4. Chronology reconstruction (NTFS Created / LastWrite; both identical for every file below, meaning none were edited after their initial write)

| Transition | Artifact | Timestamp | Note |
|---|---|---|---|
| INGEST | `azure-pdm-ingest.md` | 13:56:25.122 | |
| MAP | `azure-pdm-adaptation-mapping.md` | 14:03:40.165 | |
| CHARACTERIZE | `azure-pdm-characterization.md` | 14:13:34.462 | |
| — | `src/adapters/azure-pdm/features.ts` | **14:24:45.517** | evidence-family + promotion/recovery logic |
| — | `src/adapters/azure-pdm/candidates.ts` | **14:24:54.241** | |
| — | `domains/azure-pdm/azure-pdm-domain.ts` | **14:25:15.270** | signal baseline, deltas, phase cuts |
| — | `src/adapters/azure-pdm/pipeline.ts` | **14:25:30.845** | |
| **PREREGISTER** | `artifacts/azure-pdm-preregistration.md` | **14:27:39.142** | |
| PREREGISTER (json) | `artifacts/azure-pdm-preregistration.json` | **14:27:49.995** | |
| IMPLEMENT (params) | `src/adapters/azure-pdm/load.ts` | **14:29:21.768** | contains `DEFAULT_AZURE_PDM_PARAMS`, the frozen numeric envelope |
| TEST | `tests/azure-pdm/azure-pdm-v1.test.ts` | 14:33:47.922 | |
| FREEZE tool authored | `tools/freeze-azure-pdm-v1-run.ts` | 14:36:51.712 | |
| RUN + HASH sealed | `artifacts/azure-pdm-v1-run.json` | 14:42:09.575 | |
| REVEAL + EVALUATE | `artifacts/azure-pdm-v1-evaluation.json` | 14:44:02.446–14:44:41.627 | |

**Finding:** four of the five implementation files that encode DATA_TEST6's *qualitative, structural* evidence model — `features.ts` (the five evidence families, the promotion rule, the recovery rule, the F5 single-boolean anti-stacking design, the same-day-XOR structural guarantee), `candidates.ts`, `pipeline.ts`, and `domains/azure-pdm/azure-pdm-domain.ts` (signal baseline, decline/recovery deltas, phase cuts) — **were created 2–3 minutes before `artifacts/azure-pdm-preregistration.md` existed on disk.** Only `load.ts` (the file holding the six frozen *numeric* parameter values: `baselineDays`, `zDeviation`, `persistDaysFamily`, `yMinFamilies`, `cooldownDays`, `minDayCoverageHours`) was created **after** the preregistration files, consistent with correct PREREGISTER→IMPLEMENT ordering for that specific piece.

**Were all numerical parameters used by the frozen run assigned before Layer-C access?** **Yes**, unambiguously — `load.ts` (14:29:21) long precedes the frozen run (14:42:09) and Layer-C reveal (inside the eval script, executed after 14:44, itself gated by an explicit runHash re-verification — see §7). This specific sub-question has a clean, provable YES regardless of the finding above.

**Independent corroboration inside the document itself:** `azure-pdm-preregistration.md`'s own header states *"Status: PREREGISTRATION ONLY. No adapter/domain code exists yet..."* Its own §3 F5 section, four paragraphs later, states *"implementation review before any test/run showed that a single all-codes boolean achieves the same anti-stacking goal..."* — "implementation review" presupposes implementation already existed to review. **This is an internal textual self-contradiction, provable by close reading alone, independent of filesystem timestamps**, and the timestamps corroborate it precisely: `features.ts` (which contains exactly this single-boolean F5 design) was written six minutes before this sentence was.

---

## 5. Preregistration ↔ implementation diff

| Behavior/parameter | Preregistered value | Implemented value | Match? | Assignment chronology | Evidence |
|---|---|---|---|---|---|
| Checkpoint grain | Daily, `floor(hoursSinceGridStart/24)+1`, cap 365 | Identical (`load.ts` `dayIndexFromHourOffset`) | YES | doc → code (load.ts after prereg) | §4 |
| Baseline strategy | Fixed, non-rolling, first 30 days | Identical (`computeBaseline`, `features.ts`) | YES | **code before doc** | features.ts 14:24:45 < prereg 14:27:39 |
| Normalization | Per-machine (not per-fleet/per-model) | Identical | YES | code before doc | same |
| z / deviation threshold | `zDeviation = 2.0`, bidirectional `\|z\|` | Identical (`load.ts`) | YES | doc → code | load.ts 14:29:21 > prereg |
| Evidence families | F1 volt, F2 rotate, F3 pressure, F4 vibration, F5 error (5 families) | Identical (`TELEMETRY_FAMILIES` + F5, `features.ts`) | YES | **code before doc** | features.ts 14:24:45 < prereg |
| Persistence | `persistDaysFamily = 2` for F1–F4; F5 no persistence gate | Identical | YES | code before doc (logic) / doc before code (numeric value in load.ts) | split — see note below |
| Promotion span | Same-day evaluation of consecutive-day counters, no separate span parameter | Identical | YES | code before doc | features.ts |
| Minimum independent families | `yMinFamilies = 2` | Identical | YES | doc → code (value) / code before doc (rule) | split |
| Telemetry/error corroboration | 1 telemetry family + F5 may promote; F5 alone cannot | Identical | YES | **code before doc** | features.ts `evaluateMachineEvents` |
| error2/error3 deduplication | Originally drafted as "merge error2+error3"; **document's final text already shows the corrected single-all-codes-boolean design** | Single boolean across all 5 codes (`load.ts` `errorPresentByMachine`) | YES (final text) | **implemented before the doc's current text was written** — doc's own §3 admits the correction came from "implementation review" | see §4 self-contradiction |
| Cooldown | `cooldownDays = 3` | Identical | YES | doc → code (value) / code before doc (mechanism) | split |
| Recovery persistence | `persistDaysFamily = 2` (shared with promotion) | Identical | YES | split | |
| Recovery requirements | All open telemetry contributors quiet ≥2 days | Identical | YES | **code before doc** | features.ts |
| Signal baseline | 50, floor 0, ceiling 100 | Identical (`domains/azure-pdm/azure-pdm-domain.ts`) | YES | **code before doc** | domain.ts 14:25:15 < prereg 14:27:39 |
| Decline/recovery deltas | −15 / +15, symmetric | Identical | YES | **code before doc** | domain.ts |
| Model handling | Context-only label; per-machine baseline structurally absorbs the confound | Identical (`model` never read in `features.ts`/pipeline logic, only carried as metadata) | YES | doc and code consistent | |
| Age handling | Context-only + explicit Age-only anti-cheat input (§6.4) | Identical (`age` carried as metadata only; used solely by the post-freeze eval script, not the adapter) | YES | eval script (post-freeze) correctly never lets `age` influence the adapter | `load.ts`/`features.ts` never branch on `age` |
| Evaluation windows | 14 days, both directions where applicable | Identical (`_azure_pdm_eval_post.py` `WINDOW_DAYS = 14`) | YES | doc (14:27) → eval script (14:44) — correct order | |
| Outcome definitions | SUCCESS/PARTIALLY_INFORMATIVE/INCONCLUSIVE/FAILED, 3 mandatory FAILED triggers | Applied identically at CLASSIFY | YES | doc → classification (last stage) — correct order | |
| Anti-cheat baselines | Age-only (§6.4); Regime/Temperature-only explicitly N/A (§6.5) | Applied identically; N/A reported as N/A, not silently skipped | YES | correct order | |

**No implemented value was found that is absent from, or contradicts, the final preregistration text.** The diff is clean at the *content* level. The defect this audit surfaces is entirely at the *chronology* level: for the qualitative family/promotion/recovery/signal design (as opposed to the six numeric parameters in `load.ts`), the code was written first and the "frozen before implementation" document was written to match it minutes later, which the document's own prose partially admits and the filesystem timestamps fully corroborate.

---

## 6. MetroPT3 contamination audit (by layer)

| Layer | Files checked | MetroPT3 field-level contamination found? |
|---|---|---|
| Preregistration prose | `azure-pdm-preregistration.md` | **No field contamination.** "MetroPT3" is named 5 times, always as a comparative design-rationale reference ("unlike MetroPT3...", "a deliberate departure from MetroPT3 v2's..."), never introducing a MetroPT3 field as Azure evidence. |
| Preregistration machine copy | `azure-pdm-preregistration.json` | Zero matches for any MetroPT3 field name (`under_load`, `DV_eletric`, `Reservoirs`, `Motor_current`, `Oil_temperature`, `TP2`, `TP3`, `Towers`, `Caudal_impulses`, `Pressure_switch`). |
| Executable adapter | `src/adapters/azure-pdm/{load,features,candidates,pipeline}.ts` | Zero matches. |
| Domain configuration | `domains/azure-pdm/azure-pdm-domain.ts` | Zero matches. |
| Tests | `tests/azure-pdm/azure-pdm-v1.test.ts` | Zero matches (only Azure-specific fixtures/assertions). |
| Frozen run | `artifacts/azure-pdm-v1-run.json` | Zero matches. |
| Evaluation | `artifacts/azure-pdm-v1-evaluation.json`, `tools/_azure_pdm_eval_post.py` | Zero matches. |

**Conclusion: no MetroPT3 executable, domain-configuration, test, run, or evaluation contamination exists anywhere.** The only "MetroPT3" content anywhere in the DATA_TEST6 experiment is comparative prose in the preregistration document, which is stale-prose-adjacent in spirit (it name-drops another domain for rationale) but is not the field-mixing contamination the external report described, and does not affect executable behavior.

---

## 7. Firewall integrity (independently re-examined, not re-inferred from current source alone)

Checked, per the audit's own instruction not to infer integrity merely from current non-importing source:

- **Static grep, current state:** zero occurrences of `PdM_maint`/`PdM_failures` in `src/adapters/azure-pdm/**`, `domains/azure-pdm/**`, `tests/azure-pdm/**`, `tools/freeze-azure-pdm-v1-run.ts`, or the sealed `artifacts/azure-pdm-v1-run.json`. Confirmed fresh in this audit, not reused from prior claims.
- **Runtime assertion:** `tests/azure-pdm/azure-pdm-v1.test.ts` lines 107–108 and 269–270 assert this programmatically against the adapter source and the run artifact; these tests were passing as of the last full-suite run (327/327).
- **Hash re-verification:** `tools/_verify_azure_pdm_runhash.ts`, run independently of the freeze tool, recomputed the sealed runHash from the JSON artifact alone and matched the embedded value exactly (`MATCH: true`).
- **Execution order in the eval script:** `tools/_azure_pdm_eval_post.py` structurally reads and asserts the run's firewall/hash **before** its first `open()` call on either Layer-C CSV (line ordering in the script; confirmed by re-reading the file).
- **Git history:** none exists for these untracked files — cannot be used as corroborating evidence either way.
- **Gap, disclosed rather than glossed over:** `tools/_azure_pdm_smoke.ts`, a temporary script used during implementation to validate `runAzurePdmFleet()` end-to-end before the formal test suite existed, was deleted after its purpose was served. **Its content can no longer be independently re-inspected.** Session record states it only exercised load+run (876,100 telemetry rows, 3,919 error rows reported — no failure/maintenance row counts reported, consistent with never opening those files), and it necessarily called into the same `load.ts`/`pipeline.ts` modules already proven clean above rather than duplicating file-reading logic — but this is circumstantial, not independently verifiable filesystem proof, once the file itself is gone.

**Conclusion: LAYER-C FIREWALL — NOT PROVABLE in the strict sense, PROVEN in the practical sense.** Every artifact that still exists is unambiguously clean by direct, reproducible evidence (static grep + passing runtime assertions + independent hash match + correct code ordering). The sole reason this cannot be marked unconditionally PROVEN is that one now-deleted temporary script is not independently re-checkable; there is no positive evidence of a violation anywhere, only an evidentiary gap for that one file.

---

## 8. Epistemic status of the 84.2% result

Each question answered separately, per the audit's instruction not to conflate them:

- **Is 84.2% still a valid deterministic observation of the frozen output?** **Yes.** It is a reproducible arithmetic function of the sealed, hash-verified `azure-pdm-v1-run.json`; independently re-running `_verify_azure_pdm_runhash.ts` reproduces the identical hash, and the alignment computation in `_azure_pdm_eval_post.py` is plain arithmetic over that frozen JSON plus Layer-C timestamps. This holds regardless of the finding in §4.
- **Was the model producing those declines genuinely frozen before Layer-C reveal?** **Yes.** Every adapter/domain/pipeline file's last-write timestamp (14:24–14:33) precedes the frozen run (14:42) which precedes Layer-C's first access (inside the eval script, after 14:44, itself gated by a hash check). No code changed between freeze and reveal, and none has changed since (`git status` shows all these files as untracked-and-unmodified-since-creation, or in the modified list only for unrelated MetroPT3 files).
- **Were its governing parameters genuinely preregistered?** **Split.** The six numeric parameters (`load.ts`, written 14:29:21) were assigned after the preregistration document existed — correctly ordered. The qualitative model structure that actually produces the declines — which families exist, the promotion/recovery rules, the F5 single-boolean anti-stacking design, the signal deltas — was written into `features.ts`/`candidates.ts`/`pipeline.ts`/`domains/azure-pdm/azure-pdm-domain.ts` **before** the preregistration document existed on disk. So: **not fully preregistered**, by direct filesystem proof, for the structural design.
- **Can the result be called preregistered evidence?** **Not in the strict sense the protocol intends** (specification frozen, in writing, before any implementation). It qualifies for the six numeric parameters only.
- **Can it only be called post-hoc/frozen exploratory evidence?** **Yes — this is the accurate label for the structural design elements.** The model was built, then described in a document calling itself a preregistration written minutes later, then genuinely frozen (untouched after) and run once, then evaluated without post-reveal tuning. That is a legitimate frozen, non-leaked, non-tuned experiment — but not a preregistered one for its qualitative design.
- **Or is the experiment invalid?** **No.** Invalidity requires outcome information influencing implementation/tuning, or a violated freeze/reveal boundary. Neither occurred: Layer C was opened only after the run was sealed and hash-reverified, and nothing was changed after reveal. The defect found here is a preregistration-*sequencing* defect, not a leakage or post-hoc-tuning defect.

---

## 9. Final forensic verdict

## PREREGISTRATION INVALID — FROZEN EXPLORATORY RESULT ONLY

The run was genuinely frozen before Layer C (proven), but the material qualitative behavior — the evidence-family design, the promotion/recovery logic, the F5 anti-stacking mechanism, and the signal/metric deltas — was implemented in code 2–6 minutes **before** the document declaring itself "PREREGISTRATION... frozen before implementation" was written to disk. The document's own text partially self-admits this ("implementation review... showed"). Only the six numeric parameter *values* were correctly sequenced (document, then code). No MetroPT3/Azure content-mixing was found anywhere — that specific external claim is not supported by any artifact in this repository.

```
84.2% RESULT STATUS:        FROZEN-EXPLORATORY
LAYER-C FIREWALL:           NOT PROVABLE (no violation evidence found anywhere still on disk;
                             proven clean for every artifact that still exists; one deleted
                             temporary script cannot be independently re-verified)
METROPT3 EXECUTABLE CONTAMINATION:  NO
CORE MODIFICATION:          NO
```

---

## 10. STOP

This audit is complete. Nothing was repaired, retroactively assigned, rewritten, or rerun. The defect identified in §4/§5/§9 (implementation-before-preregistration for the qualitative model design) is preserved as found and must remain disclosed alongside the DATA_TEST6 result; it is **not** corrected by this audit, per explicit instruction. No DATA_TEST6 v2. No rerun.
