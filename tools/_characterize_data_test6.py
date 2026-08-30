"""
DATA_TEST6 CHARACTERIZE — Layer A/B only.
Reads PdM_machines.csv, PdM_telemetry.csv, PdM_errors.csv ONLY.
Does NOT open PdM_maint.csv or PdM_failures.csv (Layer C, sealed).
"""
import csv
import json
import numpy as np
from scipy import stats
from pathlib import Path

BASE = Path('DATA_TEST6')
OUT = Path(r'C:\Users\paulo\AppData\Local\Temp\claude\D--ORSYN\74119d36-99d9-4ad6-9d9d-ea4ae9843cb4\scratchpad\data_test6_characterize.json')

CHANNELS = ['volt', 'rotate', 'pressure', 'vibration']

# ---------- Load machines.csv ----------
machines = {}  # machineID(int) -> {'model':..., 'age':...}
with (BASE / 'PdM_machines.csv').open('r', encoding='utf-8-sig', newline='') as f:
    r = csv.DictReader(f)
    for row in r:
        machines[int(row['machineID'])] = {'model': row['model'], 'age': int(row['age'])}

machine_ids_sorted = sorted(machines.keys())
assert machine_ids_sorted == list(range(1, 101))

# ---------- Load telemetry.csv (single pass) ----------
n_expected = 876100
dt_strs = [None] * n_expected
mids = np.empty(n_expected, dtype=np.int32)
chan = {c: np.empty(n_expected, dtype=np.float64) for c in CHANNELS}

with (BASE / 'PdM_telemetry.csv').open('r', encoding='utf-8-sig', newline='') as f:
    r = csv.reader(f)
    header = next(r)
    idx = {name: i for i, name in enumerate(header)}
    i = 0
    for row in r:
        dt_strs[i] = row[idx['datetime']]
        mids[i] = int(row[idx['machineID']])
        for c in CHANNELS:
            chan[c][i] = float(row[idx[c]])
        i += 1
assert i == n_expected, f'row count mismatch: {i} vs {n_expected}'

dt64 = np.array([s.replace(' ', 'T') for s in dt_strs], dtype='datetime64[s]')

# ---------- Verify machine-major, time-ascending block structure ----------
mids_2d = mids.reshape(100, 8761)
dt_2d = dt64.reshape(100, 8761)
block_ids_ok = all(np.all(mids_2d[k] == machine_ids_sorted[k]) for k in range(100))
diffs = np.diff(dt_2d.astype('datetime64[s]').astype('int64'), axis=1)
spacing_ok = bool(np.all(diffs == 3600))
same_grid_across_machines = bool(np.all(dt_2d == dt_2d[0:1, :]))

chan_2d = {c: chan[c].reshape(100, 8761) for c in CHANNELS}

structure_checks = {
    'block_ids_ok': block_ids_ok,
    'spacing_ok_3600s': spacing_ok,
    'same_time_grid_across_all_machines': same_grid_across_machines,
    'grid_start': str(dt_2d[0, 0]),
    'grid_end': str(dt_2d[0, -1]),
}

# ---------- Per-machine, per-channel descriptive stats ----------
per_machine_stats = {}
for k, mid in enumerate(machine_ids_sorted):
    per_machine_stats[mid] = {}
    for c in CHANNELS:
        x = chan_2d[c][k]
        per_machine_stats[mid][c] = {
            'mean': float(np.mean(x)), 'std': float(np.std(x)),
            'min': float(np.min(x)), 'max': float(np.max(x)),
            'p05': float(np.percentile(x, 5)), 'p50': float(np.percentile(x, 50)),
            'p95': float(np.percentile(x, 95)),
            'skew': float(stats.skew(x)), 'kurtosis': float(stats.kurtosis(x)),
        }

# ---------- Pooled (global) stats ----------
pooled_stats = {}
for c in CHANNELS:
    x = chan[c]
    pooled_stats[c] = {
        'mean': float(np.mean(x)), 'std': float(np.std(x)),
        'min': float(np.min(x)), 'max': float(np.max(x)),
        'p05': float(np.percentile(x, 5)), 'p50': float(np.percentile(x, 50)),
        'p95': float(np.percentile(x, 95)),
        'skew': float(stats.skew(x)), 'kurtosis': float(stats.kurtosis(x)),
    }

# ---------- Between-machine heterogeneity (ICC-style) ----------
heterogeneity = {}
for c in CHANNELS:
    means = np.array([per_machine_stats[mid][c]['mean'] for mid in machine_ids_sorted])
    within_vars = np.array([per_machine_stats[mid][c]['std'] ** 2 for mid in machine_ids_sorted])
    between_var = float(np.var(means, ddof=1))
    within_var_mean = float(np.mean(within_vars))
    icc = between_var / (between_var + within_var_mean) if (between_var + within_var_mean) > 0 else None
    heterogeneity[c] = {
        'between_machine_variance_of_means': between_var,
        'mean_within_machine_variance': within_var_mean,
        'icc_between_over_total': icc,
        'coefficient_of_variation_of_means': float(np.std(means) / np.mean(means)) if np.mean(means) != 0 else None,
        'machine_mean_min': float(np.min(means)), 'machine_mean_max': float(np.max(means)),
    }

# ---------- Model-level heterogeneity ----------
model_groups = {}
for mid in machine_ids_sorted:
    model_groups.setdefault(machines[mid]['model'], []).append(mid)

model_heterogeneity = {}
for c in CHANNELS:
    means_by_model = {m: np.array([per_machine_stats[mid][c]['mean'] for mid in ids]) for m, ids in model_groups.items()}
    groups = list(means_by_model.values())
    fstat, pval = stats.f_oneway(*groups)
    model_heterogeneity[c] = {
        'per_model_mean_of_machine_means': {m: float(np.mean(v)) for m, v in means_by_model.items()},
        'per_model_std_of_machine_means': {m: float(np.std(v)) for m, v in means_by_model.items()},
        'anova_F': float(fstat), 'anova_p': float(pval),
    }

model_counts = {m: len(ids) for m, ids in model_groups.items()}

# ---------- Temporal stability / non-stationarity ----------
temporal = {}
hour_index = np.arange(8761)
for c in CHANNELS:
    slopes = np.empty(100)
    first_half_means = np.empty(100)
    second_half_means = np.empty(100)
    for k in range(100):
        x = chan_2d[c][k]
        slope, intercept = np.polyfit(hour_index, x, 1)
        slopes[k] = slope
        half = 8761 // 2
        first_half_means[k] = np.mean(x[:half])
        second_half_means[k] = np.mean(x[half:])
    tstat, pval = stats.ttest_rel(first_half_means, second_half_means)
    temporal[c] = {
        'slope_per_hour_mean': float(np.mean(slopes)),
        'slope_per_hour_std': float(np.std(slopes)),
        'slope_over_year_mean_total_change': float(np.mean(slopes) * 8760),
        'first_half_vs_second_half_paired_ttest_t': float(tstat),
        'first_half_vs_second_half_paired_ttest_p': float(pval),
        'first_half_mean_of_means': float(np.mean(first_half_means)),
        'second_half_mean_of_means': float(np.mean(second_half_means)),
    }

# ---------- Autocorrelation / persistence ----------
def acf_at_lag(x, lag):
    x0 = x[:-lag] - np.mean(x)
    x1 = x[lag:] - np.mean(x)
    denom = np.sqrt(np.sum(x0 ** 2) * np.sum(x1 ** 2))
    if denom == 0:
        return 0.0
    return float(np.sum(x0 * x1) / denom)

lags = [1, 6, 24, 168]
autocorr = {}
for c in CHANNELS:
    autocorr[c] = {}
    for lag in lags:
        vals = np.array([acf_at_lag(chan_2d[c][k], lag) for k in range(100)])
        autocorr[c][f'lag_{lag}h'] = {'mean': float(np.mean(vals)), 'std': float(np.std(vals))}

# ---------- Cross-channel relationships ----------
pooled_corr = np.corrcoef(np.vstack([chan[c] for c in CHANNELS]))
pooled_corr_dict = {CHANNELS[i]: {CHANNELS[j]: float(pooled_corr[i, j]) for j in range(4)} for i in range(4)}

per_machine_corr_avg = np.zeros((4, 4))
for k in range(100):
    mat = np.corrcoef(np.vstack([chan_2d[c][k] for c in CHANNELS]))
    per_machine_corr_avg += mat
per_machine_corr_avg /= 100
per_machine_corr_dict = {CHANNELS[i]: {CHANNELS[j]: float(per_machine_corr_avg[i, j]) for j in range(4)} for i in range(4)}

# ---------- Regime / multimodality check (pooled, coarse histogram peak count) ----------
from scipy.signal import find_peaks
regime_check = {}
for c in CHANNELS:
    hist, edges = np.histogram(chan[c], bins=60)
    peaks, props = find_peaks(hist, prominence=hist.max() * 0.05)
    regime_check[c] = {
        'n_histogram_peaks_prominence5pct': int(len(peaks)),
        'peak_bin_centers': [float((edges[p] + edges[p + 1]) / 2) for p in peaks],
    }

# ---------- Age vs baseline variation ----------
ages = np.array([machines[mid]['age'] for mid in machine_ids_sorted])
age_corr = {}
for c in CHANNELS:
    means = np.array([per_machine_stats[mid][c]['mean'] for mid in machine_ids_sorted])
    stds = np.array([per_machine_stats[mid][c]['std'] for mid in machine_ids_sorted])
    pr, pp = stats.pearsonr(ages, means)
    sr, sp = stats.spearmanr(ages, means)
    pr_std, pp_std = stats.pearsonr(ages, stds)
    age_corr[c] = {
        'pearson_r_age_vs_machine_mean': float(pr), 'pearson_p': float(pp),
        'spearman_r_age_vs_machine_mean': float(sr), 'spearman_p': float(sp),
        'pearson_r_age_vs_machine_std': float(pr_std), 'pearson_p_std': float(pp_std),
    }

# ---------- errorID characterization ----------
error_rows = []  # (dt64, machineID, errorID)
with (BASE / 'PdM_errors.csv').open('r', encoding='utf-8-sig', newline='') as f:
    r = csv.DictReader(f)
    for row in r:
        error_rows.append((np.datetime64(row['datetime'].replace(' ', 'T'), 's'), int(row['machineID']), row['errorID']))

error_codes = sorted(set(e[2] for e in error_rows))
vocab_counts = {code: sum(1 for e in error_rows if e[2] == code) for code in error_codes}

total_machine_hours = 100 * 8761
sparsity = {
    'total_error_rows': len(error_rows),
    'total_machine_hours': total_machine_hours,
    'overall_rate_per_machine_hour': len(error_rows) / total_machine_hours,
    'per_code_rate_per_machine_hour': {code: vocab_counts[code] / total_machine_hours for code in error_codes},
}

# per-machine error counts
per_machine_error_count = {mid: 0 for mid in machine_ids_sorted}
per_machine_code_count = {mid: {code: 0 for code in error_codes} for mid in machine_ids_sorted}
by_machine_times = {mid: [] for mid in machine_ids_sorted}
for dt, mid, code in error_rows:
    per_machine_error_count[mid] += 1
    per_machine_code_count[mid][code] += 1
    by_machine_times[mid].append(dt)

counts_arr = np.array(list(per_machine_error_count.values()))
recurrence = {
    'machines_with_zero_errors': int(np.sum(counts_arr == 0)),
    'per_machine_count_mean': float(np.mean(counts_arr)),
    'per_machine_count_std': float(np.std(counts_arr)),
    'per_machine_count_min': int(np.min(counts_arr)),
    'per_machine_count_max': int(np.max(counts_arr)),
    'machines_reporting_each_code': {code: int(sum(1 for mid in machine_ids_sorted if per_machine_code_count[mid][code] > 0)) for code in error_codes},
}

# burst/persistence: inter-arrival gaps in hours, per machine, pooled
all_gaps_hours = []
for mid in machine_ids_sorted:
    times = sorted(by_machine_times[mid])
    for a, b in zip(times[:-1], times[1:]):
        gap_h = (b - a) / np.timedelta64(1, 'h')
        all_gaps_hours.append(float(gap_h))
all_gaps_hours = np.array(all_gaps_hours)
burst = {
    'n_gaps': int(len(all_gaps_hours)),
    'gap_hours_median': float(np.median(all_gaps_hours)) if len(all_gaps_hours) else None,
    'gap_hours_p05': float(np.percentile(all_gaps_hours, 5)) if len(all_gaps_hours) else None,
    'gap_hours_p25': float(np.percentile(all_gaps_hours, 25)) if len(all_gaps_hours) else None,
    'fraction_gaps_le_1h': float(np.mean(all_gaps_hours <= 1.0)) if len(all_gaps_hours) else None,
    'fraction_gaps_le_24h': float(np.mean(all_gaps_hours <= 24.0)) if len(all_gaps_hours) else None,
}

# same-timestamp multi-code co-occurrence matrix (duplicate keys)
from collections import defaultdict
key_codes = defaultdict(list)
for dt, mid, code in error_rows:
    key_codes[(mid, dt)].append(code)
co_matrix = {a: {b: 0 for b in error_codes} for a in error_codes}
n_shared_keys = 0
for key, codes in key_codes.items():
    if len(codes) > 1:
        n_shared_keys += 1
        for a in codes:
            for b in codes:
                if a != b:
                    co_matrix[a][b] += 1

# ---------- error <-> telemetry relationship (Layer A/B only) ----------
# build (machineID,dt) -> row index lookup using the known dense grid
grid_start = dt_2d[0, 0]
def time_to_col(dt):
    delta_h = (dt - grid_start) / np.timedelta64(1, 'h')
    return int(round(delta_h))

error_telemetry_z = {code: {c: [] for c in CHANNELS} for code in error_codes}
matched = 0
unmatched = 0
for dt, mid, code in error_rows:
    k = mid - 1
    col = time_to_col(dt)
    if 0 <= col < 8761 and dt_2d[k, col] == dt:
        matched += 1
        for c in CHANNELS:
            val = chan_2d[c][k, col]
            mu = per_machine_stats[mid][c]['mean']
            sd = per_machine_stats[mid][c]['std']
            z = (val - mu) / sd if sd > 0 else 0.0
            error_telemetry_z[code][c].append(z)
    else:
        unmatched += 1

error_telemetry_summary = {}
for code in error_codes:
    error_telemetry_summary[code] = {}
    for c in CHANNELS:
        zs = np.array(error_telemetry_z[code][c])
        if len(zs) > 0:
            tstat, pval = stats.ttest_1samp(zs, 0.0)
            error_telemetry_summary[code][c] = {
                'n': int(len(zs)), 'mean_z': float(np.mean(zs)), 'std_z': float(np.std(zs)),
                'ttest_vs_0_t': float(tstat), 'ttest_vs_0_p': float(pval),
            }
        else:
            error_telemetry_summary[code][c] = {'n': 0}

error_char = {
    'vocabulary': vocab_counts,
    'sparsity': sparsity,
    'recurrence': recurrence,
    'burst_persistence': burst,
    'co_occurrence_same_timestamp': co_matrix,
    'n_shared_timestamp_keys': n_shared_keys,
    'telemetry_match': {'matched': matched, 'unmatched': unmatched},
    'error_telemetry_z_summary': error_telemetry_summary,
}

# ---------- Assemble ----------
result = {
    'structure_checks': structure_checks,
    'model_counts': model_counts,
    'pooled_stats': pooled_stats,
    'per_machine_stats_sample_first5': {mid: per_machine_stats[mid] for mid in machine_ids_sorted[:5]},
    'heterogeneity_between_machine': heterogeneity,
    'model_heterogeneity': model_heterogeneity,
    'temporal_stability': temporal,
    'autocorrelation': autocorr,
    'pooled_cross_channel_correlation': pooled_corr_dict,
    'per_machine_avg_cross_channel_correlation': per_machine_corr_dict,
    'regime_multimodality_check': regime_check,
    'age_correlation': age_corr,
    'error_characterization': error_char,
}

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(result, indent=2, default=str), encoding='utf-8')

# also dump full per-machine stats separately (larger)
OUT_FULL = OUT.with_name('data_test6_characterize_per_machine_full.json')
OUT_FULL.write_text(json.dumps(per_machine_stats, indent=2, default=str), encoding='utf-8')

print('WROTE', OUT)
print('WROTE', OUT_FULL)
print(json.dumps({k: v for k, v in result.items() if k not in ('per_machine_stats_sample_first5',)}, indent=2, default=str)[:6000])
