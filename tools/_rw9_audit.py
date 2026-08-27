# RW9_steps.csv FULL audit (all rows) - no pandas, stdlib + statistics
import csv, json, math
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path
from statistics import mean, median, stdev

CSV = Path(r'D:/Orsyn_POC/DATA_TEST4/RW9_steps.csv')
OUT = Path(r'D:/Orsyn_POC/artifacts/_rw9_audit_full.json')
LOG = Path(r'D:/Orsyn_POC/artifacts/_rw9_audit.log')
logf = open(LOG, 'w', encoding='utf-8')
def log(*a):
    s = ' '.join(str(x) for x in a)
    print(s); print(s, file=logf, flush=True)

with CSV.open('r', encoding='utf-8', newline='') as f:
    rdr = csv.reader(f)
    header = next(rdr)
    rows = list(rdr)

log('HEADER:', header)
log('ROW COUNT (data rows):', len(rows))

cols = {name: i for i, name in enumerate(header)}
num_cols = [c for c in header if c not in ('type', 'comment', 'date')]

def num(v):
    if v is None or v == '' : return None
    try:
        x = float(v)
        return x if math.isfinite(x) else None
    except ValueError:
        return None

rows_parsed = []
for r in rows:
    d = {}
    for c in ('type','comment','date'):
        d[c] = r[cols[c]]
    for c in num_cols:
        d[c] = num(r[cols[c]])
    # parse date as ordinal-time for cross-check with start_seconds
    try:
        dt = datetime.strptime(d['date'], '%d-%b-%Y %H:%M:%S')
        d['_dt'] = dt
        d['_epoch'] = dt.timestamp()
    except Exception:
        dt = None
        try:
            dt2 = datetime.strptime(d['date'], '%m/%d/%Y %H:%M:%S')
            d['_dt'] = dt2; d['_epoch'] = dt2.timestamp()
        except Exception:
            d['_dt'] = None; d['_epoch'] = None
    rows_parsed.append(d)

# ---- column-level stats ----
col_stats = {}
for c in num_cols:
    vals = [r[c] for r in rows_parsed if r[c] is not None]
    n_missing = len(rows_parsed) - len(vals)
    if vals:
        col_stats[c] = {
            'missing': n_missing,
            'min': min(vals), 'max': max(vals),
            'mean': round(mean(vals),6),
            'median': round(median(vals),6),
            'std': round(stdev(vals),6) if len(vals)>1 else 0.0,
            'unique': len(set(vals)),
            'zeros': sum(1 for v in vals if v==0)
        }
    else:
        col_stats[c] = {'missing': n_missing}
for c in ('type','comment','date'):
    vals=[r[c] for r in rows_parsed]
    col_stats[c]={'missing':sum(1 for v in vals if not str(v).strip()),'unique':len(set(vals))}

# type distribution
type_counts = Counter(r['type'] for r in rows_parsed)
comment_by_type = {}
for t in type_counts:
    cs = Counter(r['comment'] for r in rows_parsed if r['type']==t)
    comment_by_type[t] = dict(cs.most_common(12))
log('TYPE COUNTS:', dict(type_counts))
log('COMMENTS BY TYPE:', json.dumps(comment_by_type, indent=1))

# step_index checks
sidx = [r['step_index'] for r in rows_parsed]
nonint = [v for v in sidx if v is None or abs(v-round(v))>1e-9]
ints = [round(v) for v in sidx if v is not None and abs(v-round(v))<=1e-9]
dup_sidx = [k for k,cnt in Counter(ints).items() if cnt>1]
monotonic_strict = all(b>a for a,b in zip(ints, ints[1:]))
sorted_ok = ints == sorted(ints)
gaps = [(a,b,b-a) for a,b in zip(ints,ints[1:]) if b!=a+1]
log('step_index: noninteger=',len(nonint),'dup_count=',len(dup_sidx),
    'strict_increasing=',monotonic_strict,'sorted_as_read=',sorted_ok,
    'range=',(min(ints),max(ints)) if ints else None,'expected_n=',len(ints))
log('gaps_vs_+1 count:', len(gaps), gaps[:20])

# duplicates by full tuple
full_dupes = 0
seen=set()
for r in rows:
    k=tuple(r)
    if k in seen: full_dupes+=1
    else: seen.add(k)
log('duplicate full rows:', full_dupes)

# date vs seconds cross-check
deltas=[]; bad_dt=0
prev=None
for r in rows_parsed:
    if r['_dt'] is None: bad_dt+=1
log('unparseable date strings:', bad_dt)
# compare elapsed calendar time to end_seconds-start_seconds per row
sec_mismatch=[]
for i,r in enumerate(rows_parsed):
    s,e,dur = r['start_seconds'], r['end_seconds'], r['duration_seconds']
    if s is None or e is None or dur is None: continue
    if abs((e-s)-dur) > max(1.0, 0.02*abs(dur)):
        sec_mismatch.append((r['step_index'], round(e-s,3), round(dur,3)))
log('rows where end-start != duration (>1% dev):', len(sec_mismatch), sec_mismatch[:10])

# date-based day offsets relative to first row -> secondary chronology check
t0=None
day_offsets=[]
for r in rows_parsed:
    if r['_dt']:
        off=(r['_dt'].timestamp()-(rows_parsed[0]['_dt'].timestamp()))/3600/24 if rows_parsed[0]['_dt'] else None
        day_offsets.append(off)
log('calendar span days:', day_offsets[-1] if day_offsets else None)

# calendar monotonicity of date strings
dts=[r['_dt'] for r in rows_parsed if r['_dt']]
nonmono_date=sum(1 for a,b in zip(dts,dts[1:]) if b<a)
log('date non-monotonic steps:', nonmono_date)

# per-type numeric summaries + duration/sample distributions
per_type={}
for t in sorted(type_counts):
    sub=[r for r in rows_parsed if r['type']==t]
    res={'n':len(sub)}
    for c in ('duration_seconds','sample_count','approx_abs_ah','approx_signed_ah',
              'voltage_mean','voltage_min','voltage_max','current_mean','current_min','current_max',
              'temperature_mean','temperature_min','temperature_max'):
        vv=[r[c] for r in sub if r[c] is not None]
        if vv:
            res[c]={'min':round(min(vv),4),'median':round(median(vv),4),'max':round(max(vv),4),'mean':round(mean(vv),4)}
    per_type[t]=res
    log('PER-TYPE',t,json.dumps(res))

# gaps between consecutive rows in wall-clock (days) using start_seconds deltas
gap_big=[]
for i in range(1,len(rows_parsed)):
    prev=rows_parsed[i-1]; cur=rows_parsed[i]
    if prev['end_seconds'] is not None and cur['start_seconds'] is not None:
        g=cur['start_seconds']-prev['end_seconds']
        if g<0 or g>3600*24*7:
            gap_big.append((cur['step_index'],round(g/3600,2)))
log('steps with negative or >7d gap after previous end:',len(gap_big),gap_big[:20])

# C/D/R pattern: cycles & alternation
cycles=0; seq=''.join(r['type'][0] for r in rows_parsed)
# count D after C pairs roughly
pat_freq=Counter(seq[i:i+3] for i in range(len(seq)-2))
log('C/D/R trigram top:', pat_freq.most_common(10))
nD=sum(1 for ch in seq if ch=='D'); nC=sum(1 for ch in seq if ch=='C'); nR=sum(1 for ch in seq if ch=='R')
log('counts C,D,R:',nC,nD,nR)

# reference discharge capacity proxy per cycle from approx_abs_ah on type=D with comment containing 'reference discharge'
ref_dis=[r for r in rows_parsed if r['type']=='D' and 'reference discharge' in (r['comment'] or '')]
imp_dis=[r for r in rows_parsed if r['type']=='D' and 'reference discharge' not in (r['comment'] or '')]
log('discharge steps total:',nD,'ref_dis:',len(ref_dis),'other_dis:',len(imp_dis))
if ref_dis:
    caps=[r['approx_signed_ah'] for r in ref_dis]
    caps=[c for c in caps if c is not None]
    log('REF DISCHARGE CAPACITY TRAJ: n=',len(caps),'first10=',[round(c,4) for c in caps[:10]],'last10=',[round(c,4) for c in caps[-10:]])
    log('CAP range', min(caps), max(caps))
    # linear trend
    n=len(caps)
    xs=list(range(n)); mx=mean(xs); my=mean(caps)
    slope=sum((x-mx)*(y-my) for x,y in zip(xs,caps))/ (sum((x-mx)**2 for x in xs) or 1)
    log('capacity slope per ref-cycle:', slope)
if imp_dis:
    amps=Counter(round(r['current_max'],2) for r in imp_dis if r['current_max'] is not None)
    log('OTHER-discharge current magnitudes top:', amps.most_common(10))
    others_cap=[r['approx_signed_ah'] for r in imp_dis if r['approx_signed_ah'] is not None]
    if others_cap:
        log('OTHER dis cap range:', min(others_cap), max(others_cap), 'mean', round(mean(others_cap),4))
# pulse/discharge variants sample comments across all types
com_top=Counter(r['comment'] for r in rows_parsed).most_common(30)
log('TOP COMMENTS:', com_top)

# per 50-step blocks voltage/current/temp trend on C and D separately (structure without assuming degradation)
def block_trend(t, field):
    sub=[r[field] for r in rows_parsed if r['type']==t and r[field] is not None]
    if not sub: return None
    blk=[]
    B=max(10,len(sub)//20)
    for i in range(0,len(sub),B):
        chunk=sub[i:i+B]
        blk.append(round(mean(chunk),5))
    return {'blocks':blk,'block_size':B}
blockres={}
for t in ('C','D','R'):
    blockres[t]={f:block_trend(t,f) for f in ('voltage_mean','current_mean','temperature_mean','duration_seconds','sample_count','approx_abs_ah')}
    log('BLOCKTREND',t,json.dumps(blockres[t],default=str)[:600])

report={
 'file':str(CSV), 'bytes':CSV.stat().st_size,
 'data_rows':len(rows),'header':header,
 'col_stats':col_stats,
 'type_counts':dict(type_counts),
 'comments_by_type':comment_by_type,
 'step_index':{'non_integer':len(nonint),'dups':len(dup_sidx),'strictly_increasing':monotonic_strict,
               'min':min(ints),'max':max(ints),'gaps_vs_plus1':len(gaps)},
 'dup_full_rows':full_dupes,
 'unparseable_dates':bad_dt,
 'sec_mismatch_rows':len(sec_mismatch),
 'calendar_span_days':day_offsets[-1] if day_offsets else None,
 'date_non_monotonic':nonmono_date,
 'per_type':per_type,
 'big_gaps_after_prev_end':gap_big[:30],
 'big_gap_count':len(gap_big),
 'ref_discharge_capacity':[{'i':i+1,'step':r['step_index'],'cap_ah':r['approx_signed_ah'],
                            'volt_start':r['voltage_start'],'temp_max':r['temperature_max']} 
                           for i,r in enumerate(ref_dis)],
 'capacity_slope_per_refcycle':slope if ref_dis else None,
 'trigram_top':[(p,c) for p,c in pat_freq.most_common(8)],
 'top_comments':[(c,n) for c,n in com_top],
 'block_trends':blockres
}
OUT.write_text(json.dumps(report,indent=1,default=str),encoding='utf-8')
log('WROTE',OUT)
logf.close()
