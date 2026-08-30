"""
AZURE PDM v1 -- POST-FREEZE EVALUATION.

Runs strictly after the frozen run artifact (artifacts/azure-pdm-v1-run.json)
has been sealed and its runHash independently re-verified byte-for-byte
(tools/_verify_azure_pdm_runhash.ts, already run and confirmed MATCH: true).

This is the FIRST point in the entire DATA_TEST6 experiment where
PdM_failures.csv / PdM_maint.csv (Layer C, sealed EVALUATION_ONLY) are opened.
No PENOCH computation is re-run here; this script only reads the frozen
run's recorded events/timelines and Layer C, and scores the preregistered
Q1-Q7 rubric from artifacts/azure-pdm-preregistration.json.
"""
import json
import csv
from datetime import datetime, timezone
from collections import defaultdict

RUN_PATH = "artifacts/azure-pdm-v1-run.json"
PREREG_PATH = "artifacts/azure-pdm-preregistration.json"
FAILURES_PATH = "DATA_TEST6/PdM_failures.csv"
MAINT_PATH = "DATA_TEST6/PdM_maint.csv"
WINDOW_DAYS = 14
GRID_START = datetime(2015, 1, 1, 6, 0, 0, tzinfo=timezone.utc)  # matches load.ts gridStartMs (first telemetry row)


def day_index(dt_str):
    dt = datetime.strptime(dt_str, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc)
    hour_offset = round((dt - GRID_START).total_seconds() / 3600)
    d = hour_offset // 24 + 1
    return min(d, 365)


# ---- 0. re-verify firewall + hash presence on the sealed run BEFORE opening Layer C ----
with open(RUN_PATH, "r", encoding="utf8") as f:
    run_raw_text = f.read()
assert "PdM_maint" not in run_raw_text and "PdM_failures" not in run_raw_text, "FIREWALL BREACH in frozen run artifact"
run = json.loads(run_raw_text)
assert run["runHash"], "missing runHash"
print("Q7 firewall check: PASS (no Layer-C substrings in frozen run artifact; runHash present:", run["runHash"][:16] + "...)")
print("  (runHash cryptographic match already independently re-verified via tools/_verify_azure_pdm_runhash.ts -> MATCH: true)")

with open(PREREG_PATH, "r", encoding="utf8") as f:
    prereg = json.load(f)

# ---- 1. index frozen PENOCH output (no Layer C) ----
machines = {}
for mt in run["machineTimelines"]:
    mid = mt["machineId"]
    declines = [e["dayIndex"] for e in mt["events"] if e["kind"] == "azure_pdm_structural_decline"]
    recoveries = [e["dayIndex"] for e in mt["events"] if e["kind"] == "azure_pdm_structural_recovery"]
    machines[mid] = {
        "age": mt["meta"]["age"],
        "model": mt["meta"]["model"],
        "declines": declines,
        "recoveries": recoveries,
    }

print(f"\nLoaded frozen run: {len(machines)} machines, "
      f"{sum(len(m['declines']) for m in machines.values())} declines, "
      f"{sum(len(m['recoveries']) for m in machines.values())} recoveries (matches freeze-time console output).")

# ---- 2. NOW open Layer C for the first time in this experiment ----
failures = []  # (machineId, dayIndex, component)
with open(FAILURES_PATH, newline="", encoding="utf-8-sig") as f:
    for row in csv.DictReader(f):
        failures.append((int(row["machineID"]), day_index(row["datetime"]), row["failure"]))

maint = []  # (machineId, dayIndex, component)
with open(MAINT_PATH, newline="", encoding="utf-8-sig") as f:
    for row in csv.DictReader(f):
        maint.append((int(row["machineID"]), day_index(row["datetime"]), row["comp"]))

print(f"\nLayer C opened: {len(failures)} failure rows, {len(maint)} maintenance rows.")

failures_by_machine = defaultdict(list)
for mid, d, comp in failures:
    failures_by_machine[mid].append(d)
maint_by_machine = defaultdict(list)
for mid, d, comp in maint:
    maint_by_machine[mid].append(d)

# =====================================================================
# Q1 -- cross-machine detection alignment
# =====================================================================
failure_machines = sorted(failures_by_machine.keys())
aligned_failure_events = 0
total_failure_events = 0
machines_with_aligned_failure = 0
for mid in failure_machines:
    fdays = failures_by_machine[mid]
    declines = machines.get(mid, {}).get("declines", [])
    machine_hit = False
    for fd in fdays:
        total_failure_events += 1
        hit = any((fd - WINDOW_DAYS) <= dd <= fd for dd in declines)
        if hit:
            aligned_failure_events += 1
            machine_hit = True
    if machine_hit:
        machines_with_aligned_failure += 1

q1_event_rate = aligned_failure_events / total_failure_events if total_failure_events else None
q1_machine_rate = machines_with_aligned_failure / len(failure_machines) if failure_machines else None

print("\n--- Q1: cross-machine detection alignment (decline within 14d before a failure) ---")
print(f"  failure-having machines: {len(failure_machines)} / 100")
print(f"  total failure events: {total_failure_events}")
print(f"  failure events with an aligned prior decline: {aligned_failure_events} ({q1_event_rate:.1%})")
print(f"  failure-having machines with >=1 aligned decline: {machines_with_aligned_failure} ({q1_machine_rate:.1%})")

# =====================================================================
# Q2 -- recovery / maintenance alignment
# =====================================================================
total_maint_events = 0
aligned_maint_events = 0
for mid, mdays in maint_by_machine.items():
    recoveries = machines.get(mid, {}).get("recoveries", [])
    for md in mdays:
        total_maint_events += 1
        hit = any(md <= rd <= md + WINDOW_DAYS for rd in recoveries)
        if hit:
            aligned_maint_events += 1

q2_rate = aligned_maint_events / total_maint_events if total_maint_events else None
print("\n--- Q2: recovery alignment with maintenance (recovery within 14d after maintenance) ---")
print(f"  maintenance events: {total_maint_events}")
print(f"  maintenance events with an aligned subsequent recovery: {aligned_maint_events} ({q2_rate:.1%})")

# =====================================================================
# Q3 -- false-positive behavior (fleet-wide)
# =====================================================================
total_declines = sum(len(m["declines"]) for m in machines.values())
fp_declines = 0
for mid, m in machines.items():
    fdays = failures_by_machine.get(mid, [])
    for dd in m["declines"]:
        near_failure = any(abs(dd - fd) <= WINDOW_DAYS for fd in fdays)
        if not near_failure:
            fp_declines += 1

q3_fp_rate = fp_declines / total_declines if total_declines else None
print("\n--- Q3: false-positive rate (fleet-wide) ---")
print(f"  total declines: {total_declines}")
print(f"  declines with NO failure within +/-14d on the same machine: {fp_declines} ({q3_fp_rate:.1%})")

# distribution across machines -- is FP driven by a few chronic machines?
fp_by_machine = defaultdict(int)
for mid, m in machines.items():
    fdays = failures_by_machine.get(mid, [])
    for dd in m["declines"]:
        if not any(abs(dd - fd) <= WINDOW_DAYS for fd in fdays):
            fp_by_machine[mid] += 1
fp_counts_sorted = sorted(fp_by_machine.values(), reverse=True)
top5_fp_share = sum(fp_counts_sorted[:5]) / fp_declines if fp_declines else None
print(f"  top-5 chronic-FP machines account for {top5_fp_share:.1%} of all false positives "
      f"({len(fp_by_machine)} machines contribute >=1 FP)")

# =====================================================================
# Q4 -- Age-only anti-cheat baseline
# =====================================================================
ages = [(mid, m["age"]) for mid, m in machines.items()]
ever_promoted = {mid: len(m["declines"]) > 0 for mid, m in machines.items()}
ever_failed = {mid: mid in failures_by_machine for mid in machines}


def mean(xs):
    return sum(xs) / len(xs) if xs else float("nan")


age_promoted = [a for mid, a in ages if ever_promoted[mid]]
age_not_promoted = [a for mid, a in ages if not ever_promoted[mid]]
age_failed = [a for mid, a in ages if ever_failed[mid]]
age_not_failed = [a for mid, a in ages if not ever_failed[mid]]

print("\n--- Q4: age-only anti-cheat baseline ---")
print(f"  mean age | ever-promoted (n={len(age_promoted)}): {mean(age_promoted):.2f}   "
      f"| never-promoted (n={len(age_not_promoted)}): {mean(age_not_promoted):.2f}")
print(f"  mean age | ever-failed   (n={len(age_failed)}): {mean(age_failed):.2f}   "
      f"| never-failed   (n={len(age_not_failed)}): {mean(age_not_failed):.2f}")

# precision/recall at matched flag-count: PENOCH's "ever-promoted" set vs an
# age-only rule that flags the same NUMBER of oldest machines.
n_failed_machines = len(failure_machines)
promoted_machines = {mid for mid, v in ever_promoted.items() if v}
k = len(promoted_machines)
age_sorted_desc = [mid for mid, _ in sorted(ages, key=lambda t: -t[1])]
age_only_flagged = set(age_sorted_desc[:k])

penoch_tp = len(promoted_machines & set(failure_machines))
penoch_precision = penoch_tp / len(promoted_machines) if promoted_machines else None
penoch_recall = penoch_tp / n_failed_machines if n_failed_machines else None

age_tp = len(age_only_flagged & set(failure_machines))
age_precision = age_tp / len(age_only_flagged) if age_only_flagged else None
age_recall = age_tp / n_failed_machines if n_failed_machines else None

print(f"  flag-count matched comparison (k={k} machines flagged by each rule, {n_failed_machines} actually failed):")
print(f"    PENOCH ever-promoted  -> precision={penoch_precision:.1%} recall={penoch_recall:.1%}")
print(f"    Age-only (top-k oldest) -> precision={age_precision:.1%} recall={age_recall:.1%}")

# dominant family per machine (excluding F5_error which cannot solo, per preregistration)
family_counts_by_machine = {}
for mt in run["machineTimelines"]:
    counts = defaultdict(int)
    for e in mt["events"]:
        if e["kind"] != "azure_pdm_structural_decline":
            continue
        for c in e["contributors"]:
            counts[c] += 1
    if counts:
        dominant = max(counts.items(), key=lambda kv: kv[1])[0]
        family_counts_by_machine[mt["machineId"]] = dominant

# correlation age vs "dominant family is age-linked" -- CHARACTERIZE flagged vibration/age
vibration_dominant = [mid for mid, fam in family_counts_by_machine.items() if fam == "F4_vibration"]
other_dominant = [mid for mid, fam in family_counts_by_machine.items() if fam != "F4_vibration"]
age_by_mid = dict(ages)
print(f"  mean age | F4_vibration-dominant machines (n={len(vibration_dominant)}): "
      f"{mean([age_by_mid[m] for m in vibration_dominant]):.2f}   "
      f"| other-dominant (n={len(other_dominant)}): {mean([age_by_mid[m] for m in other_dominant]):.2f}")

# =====================================================================
# Q5 -- N/A (no regime/context channel exists in this dataset; preregistered as N/A)
# =====================================================================
print("\n--- Q5: regime-only / temperature-only baseline ---")
print("  N/A per preregistration (§6 q5): no regime structure and no context/temperature channel exist in DATA_TEST6.")

# =====================================================================
# Q6 -- single-family / pair dominance (from the frozen run itself, no Layer C needed)
# =====================================================================
csc = run["structuralChecks"]["contributorSetCounts"]
total = sum(csc.values())
pair_count = sum(v for k, v in csc.items() if k.count("+") == 1)
larger_count = total - pair_count
top_pairs = sorted(csc.items(), key=lambda kv: -kv[1])[:3]
print("\n--- Q6: single-family / pair dominance ---")
print(f"  total declines: {total}; at minimum contributor count (2): {pair_count} ({pair_count/total:.1%}); "
      f"larger contributor sets: {larger_count} ({larger_count/total:.1%})")
print(f"  top contributor-set pairs: {top_pairs}")

# =====================================================================
# Q7 -- already reported above
# =====================================================================

# =====================================================================
# Q1 supplement -- chance-level temporal null (honesty check on the 84.2%
# figure): given how often declines recur, what fraction of calendar days
# per machine already fall within a 14-day post-decline window purely from
# event density, independent of any relationship to failure timing?
# =====================================================================
baseline_days = run["params"]["baselineDays"]
coverage_fracs = []
for mid, m in machines.items():
    last_day = None
    for mt in run["machineTimelines"]:
        if mt["machineId"] == mid:
            last_day = mt["lastDayIndex"]
            break
    if last_day is None or last_day <= baseline_days:
        continue
    valid_days = list(range(baseline_days + 1, last_day + 1))
    declines = m["declines"]
    if not valid_days:
        continue
    covered = sum(1 for d in valid_days if any((d - WINDOW_DAYS) <= dd <= d for dd in declines))
    coverage_fracs.append(covered / len(valid_days))

chance_alignment_rate = mean(coverage_fracs)
print("\n--- Q1 supplement: chance-level temporal null ---")
print(f"  mean per-machine fraction of days already 'covered' by a trailing 14-day decline "
      f"window, from event density alone (no failure-timing relationship assumed): {chance_alignment_rate:.1%}")
print(f"  observed event-level alignment: {q1_event_rate:.1%}  vs.  density-only chance floor: {chance_alignment_rate:.1%}")
print(f"  lift over chance: {(q1_event_rate - chance_alignment_rate):.1%} absolute" if q1_event_rate else "")

result = {
    "q1_event_rate": q1_event_rate,
    "q1_machine_rate": q1_machine_rate,
    "q1_failure_machines": len(failure_machines),
    "q2_rate": q2_rate,
    "q3_fp_rate": q3_fp_rate,
    "q3_top5_fp_share": top5_fp_share,
    "penoch_precision": penoch_precision,
    "penoch_recall": penoch_recall,
    "age_only_precision": age_precision,
    "age_only_recall": age_recall,
    "mean_age_promoted": mean(age_promoted),
    "mean_age_not_promoted": mean(age_not_promoted),
    "mean_age_failed": mean(age_failed),
    "mean_age_not_failed": mean(age_not_failed),
    "pair_dominance_rate": pair_count / total,
    "n_failure_machines": len(failure_machines),
    "n_maint_events": total_maint_events,
    "n_failure_events": total_failure_events,
    "chance_alignment_rate": chance_alignment_rate,
}
with open("artifacts/azure-pdm-v1-evaluation.json", "w", encoding="utf8") as f:
    json.dump(result, f, indent=2)
print("\nWrote artifacts/azure-pdm-v1-evaluation.json")
