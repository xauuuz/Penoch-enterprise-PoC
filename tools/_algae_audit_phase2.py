# algae.mat deep chronology + longitudinal audit (v2)
import json
from pathlib import Path
from collections import defaultdict
from datetime import datetime, timedelta
import numpy as np
import scipy.io as sio

MAT = Path(r'D:\Orsyn_POC\DATA_TEST3\algae.mat')
OUT = Path(r'D:\Orsyn_POC\artifacts\_algae_audit_deep.json')

raw = sio.loadmat(str(MAT), struct_as_record=False, squeeze_me=True)
num_rw = int(np.array(raw['num_raceways']).ravel()[0])
print('num_raceways', num_rw)

DATE_FORMATS = [
    '%m/%d/%Y %I:%M:%S %p',
    '%m/%d/%Y %H:%M:%S',
    '%Y-%m-%d %H:%M:%S',
    '%d-%b-%Y %H:%M:%S',
    '%m/%d/%Y',
]

def parse_time_scalar(x):
    if x is None:
        return np.nan
    if isinstance(x, (float, int, np.floating, np.integer)):
        v = float(x)
        if not np.isfinite(v):
            return np.nan
        # MATLAB datenum roughly 7e5 for 2010
        if v > 1e5:
            return v  # keep as datenum days
        return v
    if isinstance(x, str):
        s = x.strip()
        if not s:
            return np.nan
        for fmt in DATE_FORMATS:
            try:
                dt = datetime.strptime(s, fmt)
                # convert to MATLAB-like datenum for consistency
                ordinal = dt.toordinal() + 366  # approx MATLAB
                frac = (dt.hour*3600 + dt.minute*60 + dt.second) / 86400.0
                return float(ordinal + frac)
            except ValueError:
                continue
        return np.nan
    if isinstance(x, np.ndarray):
        if x.size == 0:
            return np.nan
        return parse_time_scalar(x.ravel()[0])
    # datetime
    if isinstance(x, datetime):
        ordinal = x.toordinal() + 366
        frac = (x.hour*3600 + x.minute*60 + x.second) / 86400.0
        return float(ordinal + frac)
    try:
        return float(x)
    except Exception:
        return np.nan

def to_time_array(obj):
    a = np.asarray(obj, dtype=object).ravel()
    out = np.empty(a.size, dtype=float)
    for i, el in enumerate(a):
        out[i] = parse_time_scalar(el)
    return out

def to_value_array(obj):
    a = np.asarray(obj)
    if a.dtype == object:
        out = np.empty(a.size, dtype=float)
        for i, el in enumerate(a.ravel()):
            try:
                if el is None or (isinstance(el, str) and not el.strip()):
                    out[i] = np.nan
                else:
                    out[i] = float(np.asarray(el).ravel()[0])
            except Exception:
                out[i] = np.nan
        return out
    return a.astype(float).ravel()

def matlab_datenum_to_dt(dn):
    try:
        dn = float(dn)
        if not np.isfinite(dn):
            return None
        return datetime.fromordinal(int(dn)) + timedelta(days=dn % 1) - timedelta(days=366)
    except Exception:
        return None

def extract_tv(obj):
    """Extract (time_datenum, values) from a variable node."""
    if hasattr(obj, '_fieldnames'):
        fields = list(obj._fieldnames)
        t = v = None
        tname = vname = None
        # preferred names
        for tn in ('time', 't', 'Time', 'timestamp', 'datetime', 'date'):
            if tn in fields:
                t = to_time_array(getattr(obj, tn)); tname = tn; break
        for vn in ('data', 'value', 'values', 'y', 'val', 'measurement', 'x', 'density', 'signal'):
            if vn in fields:
                v = to_value_array(getattr(obj, vn)); vname = vn; break
        # remaining numeric-like
        others = []
        for f in fields:
            if f in (tname, vname):
                continue
            fa = getattr(obj, f)
            try:
                arr = to_value_array(fa)
                if arr.size and np.isfinite(arr).any():
                    others.append((f, arr))
            except Exception:
                pass
        if t is None:
            # find time-like among others by parsing as time strings via to_time_array
            for f in fields:
                ta = to_time_array(getattr(obj, f))
                fin = ta[np.isfinite(ta)]
                if fin.size and np.nanmedian(fin) > 1e5:
                    t = ta; tname = f; break
        if v is None and t is not None:
            for f, arr in others:
                if f == tname:
                    continue
                if arr.size == t.size:
                    v = arr; vname = f; break
            if v is None:
                # try any field same length
                for f in fields:
                    if f == tname: continue
                    try:
                        arr = to_value_array(getattr(obj, f))
                        if arr.size == t.size:
                            v = arr; vname = f; break
                    except Exception:
                        pass
        return t, v, tname, vname, fields
    # bare
    a = np.asarray(obj)
    if a.ndim == 2 and a.shape[1] >= 2:
        return to_time_array(a[:, 0]), to_value_array(a[:, 1]), 'col0', 'col1', None
    return None, None, None, None, None

def chrono_stats(t, v):
    t = np.asarray(t, dtype=float).ravel()
    v = np.asarray(v, dtype=float).ravel() if v is not None else None
    s = {}
    if t.size == 0:
        return {'empty': True}
    fin_mask = np.isfinite(t)
    t_f = t[fin_mask]
    order = np.argsort(t_f)
    t_sorted = t_f[order]
    s['n'] = int(t.size)
    s['n_finite_t'] = int(fin_mask.sum())
    s['duplicate_t'] = int(t_f.size - np.unique(t_f).size)
    if t_sorted.size > 1:
        diffs = np.diff(t_sorted)
        s['n_nonpos_dt'] = int((diffs <= 0).sum())
        pos = diffs[diffs > 0]
        if pos.size:
            s['dt_median_days'] = float(np.median(pos))
            s['dt_median_hours'] = float(np.median(pos) * 24)
            s['dt_median_minutes'] = float(np.median(pos) * 24 * 60)
            s['dt_min_minutes'] = float(np.min(pos) * 24 * 60)
            s['dt_max_hours'] = float(np.max(pos) * 24)
            med = np.median(pos)
            gaps = pos[pos > 5 * med] if med > 0 else pos
            s['n_gaps_gt5x_median'] = int(gaps.size)
            if gaps.size:
                s['largest_gap_hours'] = float(gaps.max() * 24)
        s['strictly_increasing'] = bool(np.all(diffs > 0))
        s['non_decreasing'] = bool(np.all(diffs >= 0))
    if v is not None:
        # align finite t
        vv = v[fin_mask][order] if v.size == t.size else v
        if vv.size != t_sorted.size and v.size == t.size:
            vv = v[fin_mask][order]
        finv = np.isfinite(vv) if vv.size == t_sorted.size else np.isfinite(vv)
        s['n_finite_v'] = int(np.isfinite(vv).sum()) if vv is not None else 0
        s['missing_frac'] = float(1 - np.isfinite(vv).mean()) if vv.size else 1.0
        if np.isfinite(vv).sum() >= 2:
            vf = vv[np.isfinite(vv)]
            s['v_min'] = float(vf.min()); s['v_max'] = float(vf.max())
            s['v_mean'] = float(vf.mean()); s['v_std'] = float(vf.std())
            s['near_constant'] = bool(vf.std() < 1e-12 or (vf.max() - vf.min()) == 0)
            n = vf.size
            a = float(vf[: max(1, n//3)].mean()); b = float(vf[-max(1, n//3):].mean())
            s['mean_first_third'] = a; s['mean_last_third'] = b
            s['delta_last_minus_first_third'] = b - a
            s['slope_per_sample'] = float(np.polyfit(np.arange(n, dtype=float), vf, 1)[0])
            d = np.diff(vf); signs = np.sign(d); signs = signs[signs != 0]
            s['n_sign_changes'] = int(np.sum(signs[1:] != signs[:-1])) if signs.size > 1 else 0
            run_max = np.maximum.accumulate(vf); run_min = np.minimum.accumulate(vf)
            s['max_drawdown_from_peak'] = float((run_max - vf).max())
            s['max_recovery_from_trough'] = float((vf - run_min).max())
            # mid-life peak then decline?
            peak_i = int(np.argmax(vf))
            s['peak_frac_along_series'] = float(peak_i / max(1, n-1))
            if peak_i > 2 and peak_i < n - 3:
                s['rise_to_peak'] = float(vf[peak_i] - vf[:peak_i].mean())
                s['fall_after_peak'] = float(vf[peak_i] - vf[peak_i:].mean())
            q1, q3 = np.percentile(vf, [25, 75]); iqr = q3 - q1
            s['n_outliers_iqr3'] = int(((vf < q1 - 3*iqr) | (vf > q3 + 3*iqr)).sum()) if iqr > 0 else 0
    if t_sorted.size:
        d0 = matlab_datenum_to_dt(t_sorted[0]); d1 = matlab_datenum_to_dt(t_sorted[-1])
        s['t_min_iso'] = d0.isoformat() if d0 else None
        s['t_max_iso'] = d1.isoformat() if d1 else None
        s['t_min'] = float(t_sorted[0]); s['t_max'] = float(t_sorted[-1])
        s['span_days'] = float(t_sorted[-1] - t_sorted[0])
    return s

def analyze_container(name, cell):
    arr = np.asarray(cell, dtype=object).ravel()
    races = []
    for ri in range(arr.size):
        rw = arr[ri]
        fields = list(rw._fieldnames)
        r = {'raceway_index': ri, 'fields': fields, 'series': {}}
        tmap = {}
        for f in fields:
            obj = getattr(rw, f)
            if f == 'comments':
                try:
                    c = np.asarray(obj, dtype=object).ravel()
                    r['comments_preview'] = [str(c[i])[:120] for i in range(min(c.size, 8))]
                    r['comments_n'] = int(c.size)
                except Exception as e:
                    r['comments_err'] = str(e)
                continue
            t, v, tn, vn, subf = extract_tv(obj)
            entry = {'time_field': tn, 'value_field': vn, 'subfields': subf}
            if t is not None and v is not None and t.size and v.size:
                # length mismatch
                n = min(t.size, v.size)
                t2, v2 = t[:n], v[:n]
                entry['chrono'] = chrono_stats(t2, v2)
                entry['n_time'] = int(t2.size); entry['n_value'] = int(v2.size)
                entry['t_min_iso'] = entry['chrono'].get('t_min_iso')
                entry['t_max_iso'] = entry['chrono'].get('t_max_iso')
                entry['t_min'] = entry['chrono'].get('t_min')
                entry['t_max'] = entry['chrono'].get('t_max')
                tmap[f] = t2
            elif t is not None:
                entry['chrono'] = chrono_stats(t, None)
                entry['note'] = 'time_only'
            else:
                # maybe bare values
                try:
                    vv = to_value_array(obj)
                    entry['value_only_n'] = int(vv.size)
                    if vv.size:
                        fin = vv[np.isfinite(vv)]
                        if fin.size:
                            entry['v_min'] = float(fin.min()); entry['v_max'] = float(fin.max())
                except Exception as e:
                    entry['err'] = str(e)
            r['series'][f] = entry
        # async grids
        keys = list(tmap.keys())
        used = set(); grids = []
        for i, fi in enumerate(keys):
            if fi in used: continue
            group = [fi]; used.add(fi)
            for fj in keys[i+1:]:
                if fj in used: continue
                if tmap[fi].size == tmap[fj].size and np.allclose(tmap[fi], tmap[fj], equal_nan=True):
                    group.append(fj); used.add(fj)
            ti = tmap[fi]
            fin = ti[np.isfinite(ti)]
            dt = float(np.median(np.diff(np.sort(fin)))*24*60) if fin.size > 1 else None
            grids.append({'n': int(ti.size), 'fields': group, 'dt_med_min': dt,
                          't0': float(np.nanmin(ti)), 't1': float(np.nanmax(ti)),
                          't0_iso': (matlab_datenum_to_dt(np.nanmin(ti)) or datetime.min).isoformat() if np.isfinite(ti).any() else None,
                          't1_iso': (matlab_datenum_to_dt(np.nanmax(ti)) or datetime.min).isoformat() if np.isfinite(ti).any() else None})
        r['n_distinct_time_grids'] = len(grids)
        r['time_grids'] = grids
        if grids:
            r['global_t_min_iso'] = min(g['t0_iso'] for g in grids if g['t0_iso'])
            r['global_t_max_iso'] = max(g['t1_iso'] for g in grids if g['t1_iso'])
            r['span_days'] = max(g['t1'] for g in grids) - min(g['t0'] for g in grids)
        races.append(r)
        print(f'{name} RW{ri}: grids={len(grids)} span={r.get("span_days")} {r.get("global_t_min_iso")} -> {r.get("global_t_max_iso")}')
        for g in grids:
            print(f'  grid n={g["n"]} dt_med_min={g["dt_med_min"]} fields={g["fields"]}')
        for f, e in r['series'].items():
            ch = e.get('chrono') or {}
            if ch.get('n'):
                print(f'  {f}: n={ch.get("n")} miss={ch.get("missing_frac")} d3={ch.get("delta_last_minus_first_third")} peak_frac={ch.get("peak_frac_along_series")} drawdown={ch.get("max_drawdown_from_peak")} recovery={ch.get("max_recovery_from_trough")} near_c={ch.get("near_constant")} outliers={ch.get("n_outliers_iqr3")}')
    return {'name': name, 'n': int(arr.size), 'raceways': races}

report = {'num_raceways': num_rw, 'containers': {}}
for key in ('algae', 'algae_ts', 'algae_kg'):
    print('\n====', key)
    report['containers'][key] = analyze_container(key, raw[key])

# ans
ans = raw.get('ans')
if hasattr(ans, '_fieldnames'):
    report['ans'] = {'fields': list(ans._fieldnames)}
    tn = np.asarray(ans.time_num).ravel().tolist()
    report['ans']['time_num'] = tn
    tcell = np.asarray(ans.time, dtype=object).ravel()
    times = []
    for i in range(tcell.size):
        el = tcell[i]
        try:
            a = np.asarray(el).ravel()
            times.append(str(a[0]) if a.size else None)
        except Exception:
            times.append(None)
    report['ans']['time_cells'] = times
    print('ans time_num', tn, 'time', times[:10])

# units recovery from field names only (no units in mat unless comments)
# compare algae vs algae_ts vs algae_kg for same var lengths
comp = {}
for ri in range(num_rw):
    comp[f'RW{ri}'] = {}
    for key in ('algae', 'algae_ts', 'algae_kg'):
        rw = report['containers'][key]['raceways'][ri]
        comp[f'RW{ri}'][key] = {
            'n_grids': rw.get('n_distinct_time_grids'),
            'span_days': rw.get('span_days'),
            'vars_with_tv': [f for f,e in rw['series'].items() if e.get('chrono', {}).get('n')],
            'density_n': (rw['series'].get('density') or {}).get('chrono', {}).get('n'),
            'density_d3': (rw['series'].get('density') or {}).get('chrono', {}).get('delta_last_minus_first_third'),
            'nitrate_d3': (rw['series'].get('nitrate') or {}).get('chrono', {}).get('delta_last_minus_first_third'),
            'PAM0_d3': (rw['series'].get('PAM0') or {}).get('chrono', {}).get('delta_last_minus_first_third'),
        }
report['container_comparison'] = comp
print('\nCOMPARISON', json.dumps(comp, indent=2))

OUT.write_text(json.dumps(report, indent=2, default=str), encoding='utf-8')
print('Wrote', OUT, 'bytes', OUT.stat().st_size)
