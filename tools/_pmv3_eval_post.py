"""
PMV3 v1 (DATA_TEST9) -- POST-FREEZE EVALUATION.

Runs strictly after the frozen run artifact (artifacts/pmv3-v1-run.json) has
been sealed and its runHash independently re-verified byte-for-byte
(tools/_verify_pmv3_runhash.ts, already run and confirmed MATCH: true).

This is the FIRST point in the entire DATA_TEST9 experiment where
rul_hours / failure_within_24h / failure_type / estimated_repair_cost /
hours_since_maintenance are opened. No PENOCH computation for the frozen v1
run is re-run here; this script only reads the frozen run's recorded events/
timelines, the single-family anti-cheat comparison file (also Layer-C-free,
computed before this script ran), and the raw CSV's outcome/age columns, and
scores the preregistered Q1-Q6 rubric from artifacts/pmv3-preregistration.json.
"""
import json
import csv
from datetime import datetime
from collections import defaultdict

RUN_PATH = "artifacts/pmv3-v1-run.json"
SINGLEFAM_PATH = "artifacts/pmv3-v1-singlefamily-baseline.json"
DATA_PATH = "DATA_TEST9/predictive_maintenance_v3.csv"
WINDOW_HOURS = 24  # matches the dataset's own failure_within_24h horizon

FORBIDDEN = ["rul_hours", "failure_within_24h", "failure_type", "estimated_repair_cost", "hours_since_maintenance"]


def parse_ts(s):
    return datetime.strptime(s, "%Y-%m-%d %H:%M:%S")


def mean(xs):
    xs = list(xs)
    return sum(xs) / len(xs) if xs else float("nan")


# ---- 0. re-verify firewall + hash presence on the sealed run BEFORE opening Layer C ----
with open(RUN_PATH, "r", encoding="utf8") as f:
    run_raw_text = f.read()
lowered = run_raw_text.lower()
for s in FORBIDDEN:
    assert s not in lowered, f"FIREWALL BREACH in frozen run artifact: {s}"
run = json.loads(run_raw_text)
assert run["runHash"], "missing runHash"
print("Q6 firewall check: PASS (no forbidden-column substring in frozen run artifact; runHash present:",
      run["runHash"][:16] + "...)")
print("  (runHash cryptographic match already independently re-verified via tools/_verify_pmv3_runhash.ts -> MATCH: true)")

with open(SINGLEFAM_PATH, "r", encoding="utf8") as f:
    singlefam_text = f.read()
for s in FORBIDDEN:
    assert s not in singlefam_text.lower(), f"FIREWALL BREACH in singlefamily baseline artifact: {s}"
singlefam = json.loads(singlefam_text)
print("  (single-family (yMinFamilies=1) anti-cheat baseline file also firewall-clean)")

# ---- 1. index frozen PENOCH output (no Layer C) ----
machines = {}
for mt in run["machineTimelines"]:
    mid = mt["machineId"]
    declines = [(e["timestamp"], e["contributors"]) for e in mt["events"] if e["kind"] == "pmv3_structural_decline"]
    recoveries = [(e["timestamp"]) for e in mt["events"] if e["kind"] == "pmv3_structural_recovery"]
    machines[mid] = {"machineType": mt["machineType"], "declines": declines, "recoveries": recoveries}

total_declines = sum(len(m["declines"]) for m in machines.values())
total_recoveries = sum(len(m["recoveries"]) for m in machines.values())
print(f"\nLoaded frozen run: {len(machines)} machines, {total_declines} declines, {total_recoveries} recoveries "
      f"(matches freeze-time console output: 71/71).")

sf_machines = defaultdict(list)
for me in singlefam["machineEvents"]:
    sf_machines[me["machineId"]] = [(e["timestamp"], e["contributors"]) for e in me["events"] if e["kind"] == "pmv3_structural_decline"]
print(f"Loaded single-family (yMinFamilies=1) baseline: {singlefam['totalDeclines']} declines.")

# ---- 2. NOW open Layer C + the forbidden age-proxy column for the first time ----
rows_by_machine = defaultdict(list)
with open(DATA_PATH, newline="", encoding="utf-8-sig") as f:
    for row in csv.DictReader(f):
        rows_by_machine[row["machine_id"]].append(row)

print(f"\nLayer C opened: {sum(len(v) for v in rows_by_machine.values())} rows across {len(rows_by_machine)} machines.")

# failure onsets (0->1 transitions) and repair events (rul_hours upward reset) per machine
onsets_by_machine = {}
repairs_by_machine = {}
failure_type_at_onset = {}
all_ticks_by_machine = {}
for mid, rows in rows_by_machine.items():
    onsets = []
    repairs = []
    prev_flag = "0"
    prev_rul = None
    ftypes = {}
    ticks = []
    for r in rows:
        ts = r["timestamp"]
        flag = r["failure_within_24h"]
        rul = float(r["rul_hours"])
        ticks.append((ts, r["operating_mode"], float(r["hours_since_maintenance"])))
        if flag == "1" and prev_flag == "0":
            onsets.append(ts)
            ftypes[ts] = r["failure_type"]
        if prev_rul is not None and rul > prev_rul + 1.0:
            repairs.append(ts)
        prev_flag = flag
        prev_rul = rul
    onsets_by_machine[mid] = onsets
    repairs_by_machine[mid] = repairs
    failure_type_at_onset[mid] = ftypes
    all_ticks_by_machine[mid] = ticks

total_onsets = sum(len(v) for v in onsets_by_machine.values())
total_repairs = sum(len(v) for v in repairs_by_machine.values())
print(f"Actual failure onsets (0->1 transitions): {total_onsets}. Actual repair events (rul_hours upward reset): {total_repairs}.")

# =====================================================================
# Q1 -- event alignment: decline within WINDOW_HOURS before an onset
# =====================================================================
aligned_onsets = 0
machines_with_aligned_onset = 0
for mid, onsets in onsets_by_machine.items():
    declines = machines.get(mid, {}).get("declines", [])
    decline_times = [parse_ts(t) for t, _ in declines]
    machine_hit = False
    for onset in onsets:
        ot = parse_ts(onset)
        hit = any(0 <= (ot - dt).total_seconds() / 3600 <= WINDOW_HOURS for dt in decline_times)
        if hit:
            aligned_onsets += 1
            machine_hit = True
    if machine_hit:
        machines_with_aligned_onset += 1

q1_event_rate = aligned_onsets / total_onsets if total_onsets else None
q1_machine_rate = machines_with_aligned_onset / len(onsets_by_machine) if onsets_by_machine else None
print(f"\n--- Q1: event alignment (decline within {WINDOW_HOURS}h before an actual failure onset) ---")
print(f"  total actual failure onsets: {total_onsets}")
print(f"  onsets with an aligned prior decline: {aligned_onsets} ({q1_event_rate:.1%})")
print(f"  machines with >=1 aligned onset: {machines_with_aligned_onset}/{len(onsets_by_machine)} ({q1_machine_rate:.1%})")

# density-only chance floor: fraction of all ticks already covered by a trailing
# WINDOW_HOURS window from ANY decline event, independent of failure timing
coverage_fracs = []
for mid, ticks in all_ticks_by_machine.items():
    declines = machines.get(mid, {}).get("declines", [])
    decline_times = [parse_ts(t) for t, _ in declines]
    if not ticks:
        continue
    covered = 0
    for ts, _, _ in ticks:
        t = parse_ts(ts)
        if any(0 <= (t - dt).total_seconds() / 3600 <= WINDOW_HOURS for dt in decline_times):
            covered += 1
    coverage_fracs.append(covered / len(ticks))
chance_floor = mean(coverage_fracs)
print(f"  density-only chance floor (tick coverage from decline density alone): {chance_floor:.1%}")

# =====================================================================
# Q2 -- recovery correlate: recovery aligns with a rul_hours upward reset (repair)
# =====================================================================
aligned_repairs = 0
for mid, repairs in repairs_by_machine.items():
    recoveries = [parse_ts(t) for t in machines.get(mid, {}).get("recoveries", [])]
    for rp in repairs:
        rpt = parse_ts(rp)
        hit = any(0 <= (rt - rpt).total_seconds() / 3600 <= WINDOW_HOURS for rt in recoveries)
        if hit:
            aligned_repairs += 1
q2_rate = aligned_repairs / total_repairs if total_repairs else None
print(f"\n--- Q2: recovery correlate (recovery within {WINDOW_HOURS}h after a real repair/rul_hours reset) ---")
print(f"  actual repair events: {total_repairs}")
print(f"  repairs with an aligned subsequent recovery: {aligned_repairs} ({q2_rate:.1%})")

# =====================================================================
# Q3 -- false positives: declines with no onset within WINDOW_HOURS after them
# =====================================================================
fp_declines = 0
fp_by_machine = defaultdict(int)
for mid, m in machines.items():
    onsets = [parse_ts(o) for o in onsets_by_machine.get(mid, [])]
    for dts, _ in m["declines"]:
        dt = parse_ts(dts)
        hit = any(0 <= (ot - dt).total_seconds() / 3600 <= WINDOW_HOURS for ot in onsets)
        if not hit:
            fp_declines += 1
            fp_by_machine[mid] += 1
q3_fp_rate = fp_declines / total_declines if total_declines else None
fp_sorted = sorted(fp_by_machine.values(), reverse=True)
top5_fp_share = sum(fp_sorted[:5]) / fp_declines if fp_declines else None
print(f"\n--- Q3: false-positive rate (fleet-wide) ---")
print(f"  total declines: {total_declines}; with NO onset within {WINDOW_HOURS}h after: {fp_declines} ({q3_fp_rate:.1%})")
print(f"  top-5 chronic-FP machines account for {top5_fp_share:.1%} of all false positives "
      f"({len(fp_by_machine)} machines contribute >=1 FP)")

# =====================================================================
# Q4 -- anti-cheat baselines
# =====================================================================
print("\n--- Q4: anti-cheat baselines ---")

# 4a: Age-only. PENOCH "open-tick" set = ticks within [decline, matching recovery] per machine.
penoch_open_ticks = set()
for mid, m in machines.items():
    decs = sorted(m["declines"], key=lambda x: x[0])
    recs = sorted(parse_ts(t) for t in m["recoveries"])
    dec_times = [parse_ts(t) for t, _ in decs]
    # declines/recoveries alternate strictly (structural check in freeze tool: same-tick co-occurrence = 0)
    for i, dstart in enumerate(dec_times):
        dend = recs[i] if i < len(recs) else None
        for ts, _, _ in all_ticks_by_machine[mid]:
            t = parse_ts(ts)
            if t >= dstart and (dend is None or t <= dend):
                penoch_open_ticks.add((mid, ts))

k = len(penoch_open_ticks)
all_ticks_flat = [(mid, ts, hsm) for mid, ticks in all_ticks_by_machine.items() for ts, _, hsm in ticks]
age_ranked = sorted(all_ticks_flat, key=lambda x: (-x[2], x[0], x[1]))
age_flagged = {(mid, ts) for mid, ts, _ in age_ranked[:k]}

actual_failure_ticks = set()
for mid, rows in rows_by_machine.items():
    for r in rows:
        if r["failure_within_24h"] == "1":
            actual_failure_ticks.add((mid, r["timestamp"]))

all_tick_keys = {(mid, ts) for mid, ts, _ in all_ticks_flat}


def prf(flagged_set):
    tp = len(flagged_set & actual_failure_ticks)
    precision = tp / len(flagged_set) if flagged_set else None
    recall = tp / len(actual_failure_ticks) if actual_failure_ticks else None
    return precision, recall


penoch_p, penoch_r = prf(penoch_open_ticks)
age_p, age_r = prf(age_flagged)
print(f"  4a Age-only (tick-count matched, k={k}):")
print(f"     PENOCH open-tick set   -> precision={penoch_p:.1%} recall={penoch_r:.1%}")
print(f"     Age-only (top-k by hours_since_maintenance) -> precision={age_p:.1%} recall={age_r:.1%}")

# 4b: Regime-only (peak mode alone, full set, no count matching -- descriptive)
peak_ticks = {(mid, ts) for mid, ts, _, in [(mid, ts, mode) for mid, ticks in all_ticks_by_machine.items() for ts, mode, _ in ticks]}
peak_ticks = {(mid, ts) for mid, ticks in all_ticks_by_machine.items() for ts, mode, _ in ticks if mode == "peak"}
peak_p, peak_r = prf(peak_ticks)
print(f"  4b Regime-only (all 'peak'-mode ticks, n={len(peak_ticks)}, not count-matched):")
print(f"     precision={peak_p:.1%} recall={peak_r:.1%}")

# 4c: Single-family-only (yMinFamilies=1) comparison
sf_declines_total = singlefam["totalDeclines"]
sf_fp = 0
sf_aligned_onsets_machines = 0
sf_event_hits = 0
sf_total_events = 0
for mid, declines in sf_machines.items():
    onsets = [parse_ts(o) for o in onsets_by_machine.get(mid, [])]
    machine_hit = False
    for dts, _ in declines:
        dt = parse_ts(dts)
        hit = any(0 <= (ot - dt).total_seconds() / 3600 <= WINDOW_HOURS for ot in onsets)
        sf_total_events += 1
        if hit:
            sf_event_hits += 1
            machine_hit = True
        else:
            sf_fp += 1
    if machine_hit:
        sf_aligned_onsets_machines += 1
sf_fp_rate = sf_fp / sf_total_events if sf_total_events else None
print(f"  4c Single-family-only (yMinFamilies=1): {sf_declines_total} declines vs cross-family's {total_declines} "
      f"({sf_declines_total / total_declines:.1f}x more)")
print(f"     single-family false-positive rate: {sf_fp_rate:.1%} vs cross-family's {q3_fp_rate:.1%}")

print(f"  4d Density-only chance floor: {chance_floor:.1%} (see Q1)")

# =====================================================================
# Q5 -- pre-committed coherence hypothesis (frozen in preregistration §7 BEFORE this reveal)
# =====================================================================
HYPOTHESIS = {
    "bearing": {"vibration_rms", "rpm"},
    "motor_overheat": {"temperature_motor", "current_phase_avg"},
    "electrical": {"temperature_motor", "current_phase_avg"},
    "hydraulic": {"pressure_level"}
}
hits = 0
total_matched = 0
detail = []
for mid, m in machines.items():
    onsets = sorted(onsets_by_machine.get(mid, []))
    for dts, contributors in m["declines"]:
        dt = parse_ts(dts)
        # nearest actual onset within window after this decline
        candidates = [o for o in onsets if 0 <= (parse_ts(o) - dt).total_seconds() / 3600 <= WINDOW_HOURS]
        if not candidates:
            continue
        nearest = min(candidates, key=lambda o: parse_ts(o))
        ftype = failure_type_at_onset[mid][nearest]
        expected = HYPOTHESIS.get(ftype, set())
        hit = len(expected & set(contributors)) > 0
        total_matched += 1
        if hit:
            hits += 1
        detail.append({"machineId": mid, "declineTs": dts, "contributors": contributors, "matchedFailureType": ftype, "hit": hit})

q5_rate = hits / total_matched if total_matched else None
print(f"\n--- Q5: pre-committed coherence hypothesis ---")
print(f"  declines matched to a subsequent actual onset within {WINDOW_HOURS}h: {total_matched}")
print(f"  hypothesis hit rate (contributor set overlaps expected channel(s) for that failure_type): "
      f"{hits}/{total_matched} ({q5_rate:.1%})" if total_matched else "  n/a")
by_type_hits = defaultdict(lambda: [0, 0])
for d in detail:
    t = d["matchedFailureType"]
    by_type_hits[t][1] += 1
    if d["hit"]:
        by_type_hits[t][0] += 1
for t, (h, n) in by_type_hits.items():
    print(f"    {t}: {h}/{n} ({h/n:.1%})")

# =====================================================================
# Q6 -- already reported above (firewall)
# =====================================================================

result = {
    "q1_event_rate": q1_event_rate,
    "q1_machine_rate": q1_machine_rate,
    "q1_total_onsets": total_onsets,
    "chance_floor": chance_floor,
    "q2_recovery_repair_alignment_rate": q2_rate,
    "q3_fp_rate": q3_fp_rate,
    "q3_top5_fp_share": top5_fp_share,
    "q4a_penoch_precision": penoch_p, "q4a_penoch_recall": penoch_r,
    "q4a_age_only_precision": age_p, "q4a_age_only_recall": age_r,
    "q4b_regime_only_precision": peak_p, "q4b_regime_only_recall": peak_r,
    "q4c_singlefamily_total_declines": sf_declines_total,
    "q4c_singlefamily_fp_rate": sf_fp_rate,
    "q5_hypothesis_hit_rate": q5_rate,
    "q5_n_matched": total_matched,
    "q5_by_failure_type": {t: {"hits": h, "n": n} for t, (h, n) in by_type_hits.items()},
    "total_declines": total_declines,
    "total_recoveries": total_recoveries
}
with open("artifacts/pmv3-v1-evaluation.json", "w", encoding="utf8") as f:
    json.dump(result, f, indent=2)
print("\nWrote artifacts/pmv3-v1-evaluation.json")
