# Production ORSYN — Hypothesis Queue (from POC observations)

Generated at Milestone 5 / Pass 2. **These are hypotheses for future independent
audit of production `D:\ORSYN`, not findings about production.** Everything
below was observed in the ORSYN_POC sandbox (PENOCH synthetic + real NASA
datasets, or SEUS run read-only in isolation from `D:\ORSYN`). No production
system, production data, or production behavior was inspected, tested, or
modified to produce this list — `D:\ORSYN` was touched only via read-only
imports of `lib/seus/report.ts` and `lib/seus/engine.ts` to capture golden
fixtures (Milestone 5 / Pass 1).

Do not treat any entry below as confirmed. Each is explicitly
**UNVERIFIED IN PRODUCTION** and should be scoped as its own audit task if a
human decides it is worth investigating.

---

## H1 — PENOCH evidence dependence

**POC evidence:** in the Milling v4 adapter, a single physical event (one
sensor excursion) generated up to three additive observation impacts
(`transient_burst_evidence`, `spectral_shift_evidence`, `wear_coherent_drift`)
from the same underlying window statistics, at the same run, on the same
channel. PENOCH's core signal computation treats every confirmed observation
as independent additive evidence; it has no concept of evidence identity,
family, or source-event correlation (Milestone 5 audit §3–4).

**Potential production analogue:** multiple news articles, research notes, or
data-provider updates may describe the same underlying market event (one
funding round, one regulatory ruling, one earnings release). If production
PENOCH ingests each as a separate confirmed observation, the same structural
mechanism observed in the POC would apply.

**Status: UNVERIFIED IN PRODUCTION.**

---

## H2 — PENOCH recovery / reversion

**POC evidence carried forward from Milestone 3/4** (`artifacts/core-change-proposal.md`):
the signal model accumulates signed impacts with no first-class recovery/decay
mechanism; a signal can only move back toward baseline if an adapter invents a
counter-event sized against prior events. Measured on the full Milling fleet:
the `signal_process_stability` signal increased zero times and decreased four
times across all 16 tools — i.e. never recovered even where a domain narrative
implied it should.

**Potential production analogue:** any longitudinal structural read where the
underlying condition can genuinely improve (a risk factor resolves, a metric
normalizes) would show the same one-directional accumulation unless
specifically modeled as a counter-event by the adapter.

**Status: UNVERIFIED IN PRODUCTION.**

---

## H3 — SEUS unsupported input

**POC evidence:** feeding original, unmodified `buildReport()` a faithful
manufacturing decision description (Milling case 14) produced a fully-formed,
plausible-looking result — overall score 40, verdict "High Risk", a named
"binding constraint," and remediation advice — with no indication anywhere in
the output that the input was outside SEUS's designed domain. See
`artifacts/seus-golden/g07-out-of-domain-manufacturing.json`.

**Production question:** can a structurally unsupported or out-of-domain input
receive an authoritative-looking SEUS result, driven primarily by
missing-signal default values (documented at `NEUTRAL_ABSENT = 40` for
opportunity signals, `50` for risk signals) rather than by evidence actually
extracted from the input?

**Status: UNVERIFIED IN PRODUCTION.**

---

## H4 — SEUS override reachability

**Opus audit finding (Milestone 5 / Pass 1, §7):** the seven structural
override rules in `evaluateOverrides()` (platform dependency, supplier
dependency, structural fragility, revenue concentration, declining category)
work correctly when invoked directly at the engine-function level with
synthetic dimension values (`artifacts/seus-golden/g08-structural-override-unit.json`
demonstrates three firing). However, through the normal `buildReport()` path
over seven representative prompts (ordinary, missing-evidence, unknown-risk,
rich-validated, concentration-language, declining-category, out-of-domain),
**zero** overrides fired in any case — the missing-signal floors (40/50) kept
every dimension well above the 10–25 override thresholds in every prompt
tried.

**Production question:** do real production inputs (with real extracted
signals, live provider data, and richer prompts than the POC's seven test
cases) reach these override thresholds in practice, or does the same
floor-vs-threshold gap observed in the POC apply in production traffic too?

**Status: UNVERIFIED IN PRODUCTION.**

---

## H5 — SEUS confidence semantics

**POC evidence:** on the out-of-domain manufacturing prompt (H3), Evidence
Confidence scored **2/100 ("Exploratory")** while Analysis Confidence scored
**45 ("Reasonable")** simultaneously. The two axes are designed to be
independent (`computeAnalysisConfidence` is evidence-independent by design;
see `engine.ts` comments), but the combination — near-zero evidence backing
paired with a "Reasonable" analysis label — is exactly the shape a
downstream consumer or end user could misread as "the read is fine, just
under-evidenced" rather than "this input may be out of domain entirely."

**Production question:** does the same combination (low Evidence Confidence +
"Reasonable"/"Well-formed" Analysis Confidence) occur on real out-of-domain or
malformed production inputs, and if so, is it presented in a way that makes
the distinction clear to the end user?

**Status: UNVERIFIED IN PRODUCTION.**

---

## H6 — Adversarial test quality

**POC evidence:** two Milestone 3/4 milling "adversarial" tests were found
during the Milestone 5 audit to exercise paths other than the one their names
claim:
- `#x7` ("healthy early windows stay silent across ALL condition combos")
  evaluates only the single warm-up checkpoint the implementation
  unconditionally suppresses (`reason = 'warm-up window'`), so it cannot fail
  regardless of the actual evidence logic.
- The v4 "single-window spike is rejected" test mutates **run 3**, which is a
  baseline-computation run, not an evaluated run — so no evidence-detection
  code path executes against the injected spike at all. Applying the same
  injection to an evaluated run instead (verified during the audit) *does*
  fabricate a `transient_burst_evidence` event.

**Production question:** do any production test suites for PENOCH or SEUS
contain tests whose names describe a specific defensive behavior but whose
setup does not actually exercise the code path that behavior depends on?

**Status: UNVERIFIED IN PRODUCTION.**

---

## Scope note

Per the Milestone 5 / Pass 2 boundary, none of H1–H6 were investigated inside
`D:\ORSYN` beyond the already-approved read-only golden-fixture verification
(Pass 1). No production file was read for the purpose of confirming or
refuting these hypotheses in this pass. Each remains open for a future,
explicitly scoped, read-only production audit.
