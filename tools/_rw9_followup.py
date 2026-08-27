# RW9 follow-up: unparseable date, V anomalies, thermal excursions, cap traj detail
import csv, json, math
from collections import Counter
from datetime import datetime
from pathlib import Path
from statistics import mean, median, stdev

CSV = Path(r'D:/Orsyn_POC/DATA_TEST4/RW9_steps.csv')
with CSV.open('r', encoding='utf-8', newline='') as f:
    rdr = csv.reader(f)
    header = next(rdr)
    rows = list(rdr)
cols = {c:i for i,c in enumerate(header)}
def num(v):
    try:
        x=float(v)
        return x if math.isfinite(x) else None
    except: return None
parsed=[]
for r in rows:
    d={'si':int(float(r[cols['step_index']])),'type':r[cols['type']],'comment':r[cols['comment']],
       'date':r[cols['date']],
       'ss':num(r[cols['start_seconds']]),'es':num(r[cols['end_seconds']]),
       'dur':num(r[cols['duration_seconds']]),'sc':num(r[cols['sample_count']])}
    for c in header:
        if c not in ('type','comment','date','step_index','start_seconds','end_seconds','duration_seconds','sample_count'):
            d[c]=num(r[cols[c]])
    try:
        d['_dt']=datetime.strptime(d['date'],'%d-%b-%Y %H:%M:%S')
    except Exception:
        d['_dt']=None
    parsed.append(d)

# 1 unparseable date
bad=[r for r in parsed if r['_dt'] is None]
out={}
out['bad_date_rows']=[{k:str(v)[:60] for k,v in r.items()} for r in bad]

# position of bad date among neighbors
if bad:
    i=parsed.index(bad[0])
    out['bad_date_context']=[{ 'si':p['si'],'type':p['type'],'date':p['date'],'dt_ok':p['_dt'] is not None,'ss':p['ss']} 
                              for p in parsed[max(0,i-2):i+3]]

# voltage anomalies by type
out['v_over_425']={t:sum(1 for r in parsed if r['type']==t and r['voltage_max'] is not None and r['voltage_max']>4.25) for t in ('C','D','R')}
vv=[(r['si'],r['type'],r['comment'][:30],round(r['voltage_max'],3)) for r in parsed if r['voltage_max'] and r['voltage_max']>4.6]
out['v_over_46']=vv[:20]; out['v_over_46_n']=len(vv)
vlo=[(r['si'],r['type'],round(r['voltage_min'],3)) for r in parsed if r['voltage_min'] is not None and r['voltage_min']<2.5]
out['v_under_25']=vlo[:20]; out['v_under_25_n']=len(vlo)
vhi_c=[r['voltage_max'] for r in parsed if r['type']=='C' and r['voltage_max']]
out['C_vmax_top10']=sorted(vhi_c)[-10:]
# D zero-duration / tiny steps
zd=sum(1 for r in parsed if r['dur']==0)
out['zero_duration_steps']=zd
byc=Counter((r['type']) for r in parsed if r['dur']==0)
out['zero_dur_by_type']=dict(byc)
# longest durations
longest=sorted(parsed,key=lambda r:(r['dur'] if r['dur'] is not None else 0))[-8:]
out['longest_steps']=[{'si':r['si'],'type':r['type'],'cmt':r['comment'][:40],'dur_s':round(r['dur'] or 0,1),'sc':r['sc']} for r in longest]
# thermal excursions: steps with tmax>45
hot=[(r['si'],r['type'],round(r['temperature_max'] or 0,2)) for r in parsed if (r['temperature_max'] or 0)>45]
out['temp_over45_n']=len(hot); out['temp_over45_firstlast']= (hot[:5], hot[-5:]) if hot else []
# temperature timeline blocks (per 20 ref-dis index?)
refs=[r for r in parsed if r['comment']=='reference discharge']
rcaps=[(r['si'],r['approx_signed_ah'],r['voltage_mean'],r['temperature_mean'],(r['es']/86400) if r['es'] else None,r['date']) for r in refs]
out['ref_dis_cap_all']=[[si,None if ah is None else round(ah,4),None if vm is None else round(vm,4),None if tm is None else round(tm,2),dd,dte] for si,ah,vm,tm,dd,dte in rcaps]
# decay curve shape: ratio to first
first=rcaps[0][1]
ratio=[(round((ah/first)*100,1)) for _,ah,_,_,_,_ in rcaps]
out['cap_pct_of_initial']=ratio
# where does capacity cross thresholds
for th in (90,80,70,60,50,40):
    cross=None
    for k,v in enumerate(ratio):
        if v<th: cross=k+1; break
    out[f'ref_cycle_cross_{th}pct']=cross
# rest share & alternation between refs
out['ref_dis_gap_steps']=[b[0]-a[0] for a,b in zip(rcaps,rcaps[1:])][:12]
# random walk: distinct current levels
levs=Counter(round(r['current_mean'],2) for r in parsed if r['type']=='D' and 'random walk' in r['comment'] and r['current_mean'] is not None)
out['rw_dis_current_levels_top']=levs.most_common(12)
levc=Counter(round(-r['current_mean'],2) for r in parsed if r['type']=='C' and 'random walk' in r['comment'] and r['current_mean'] is not None)
out['rw_chg_current_levels_top']=levc.most_common(12)
# phase plan guess: pattern of reference blocks count
out['ref_pairs']=len(refs)
out['ref_first_step']=rcaps[0][0] if rcaps else None
out['ref_last_step']=rcaps[-1][0] if rcaps else None
Path(r'D:/Orsyn_POC/artifacts/_rw9_audit_followup.json').write_text(json.dumps(out,indent=1,default=str),encoding='utf-8')
print('bad_dates',out['bad_date_rows'])
print('bad_ctx',out.get('bad_date_context'))
print('v_over_425',out['v_over_425']); print('v_over_46_n',out['v_over_46_n']); print('v_over_46',out['v_over_46'][:5])
print('v_under_25_n',out['v_under_25_n'])
print('zero_duration',out['zero_duration_steps'],out['zero_dur_by_type'])
print('longest',out['longest_steps'])
print('temp_over45_n',out['temp_over45_n'],out['temp_over45_firstlast'])
print('cross', {k:v for k,v in out.items() if str(k).startswith('ref_cycle')})
print('cap_pct_head',ratio[:14]); print('cap_pct_tail',ratio[-14:])
print('ref_pairs',len(refs),'gap steps head',out['ref_dis_gap_steps'])
print('wrote followup')
