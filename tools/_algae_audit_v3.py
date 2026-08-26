import json, sys
from pathlib import Path
from datetime import datetime, timedelta
import numpy as np
import scipy.io as sio

MAT = Path(r'D:/Orsyn_POC/DATA_TEST3/algae.mat')
OUT = Path(r'D:/Orsyn_POC/artifacts/_algae_audit_deep.json')
LOG = Path(r'D:/Orsyn_POC/artifacts/_algae_phase2.log')
logf = open(LOG, 'w', encoding='utf-8')
def log(*a):
    print(*a)
    print(*a, file=logf, flush=True)

log('loading...')
raw = sio.loadmat(str(MAT), struct_as_record=False, squeeze_me=True)
num_rw = int(np.array(raw['num_raceways']).ravel()[0])
log('num_raceways', num_rw)

FMTS = ['%m/%d/%Y %I:%M:%S %p','%m/%d/%Y %H:%M:%S','%Y-%m-%d %H:%M:%S','%m/%d/%Y']

def parse_t(x):
    if x is None: return np.nan
    if isinstance(x, (float,int,np.floating,np.integer)):
        v=float(x); return v if np.isfinite(v) else np.nan
    if isinstance(x, str):
        s=x.strip()
        if not s: return np.nan
        for f in FMTS:
            try:
                dt=datetime.strptime(s,f)
                return float(dt.toordinal()+366+(dt.hour*3600+dt.minute*60+dt.second)/86400.0)
            except ValueError: pass
        return np.nan
    if isinstance(x, np.ndarray):
        return parse_t(x.ravel()[0]) if x.size else np.nan
    if isinstance(x, datetime):
        return float(x.toordinal()+366+(x.hour*3600+x.minute*60+x.second)/86400.0)
    try: return float(x)
    except: return np.nan

def arr_t(obj):
    a=np.asarray(obj, dtype=object).ravel()
    return np.array([parse_t(el) for el in a], dtype=float)

def arr_v(obj):
    a=np.asarray(obj)
    if a.dtype==object:
        out=np.empty(a.size,float)
        for i,el in enumerate(a.ravel()):
            try:
                if el is None or (isinstance(el,str) and not str(el).strip()): out[i]=np.nan
                else: out[i]=float(np.asarray(el).ravel()[0])
            except: out[i]=np.nan
        return out
    return a.astype(float).ravel()

def dn_iso(dn):
    try:
        dn=float(dn)
        if not np.isfinite(dn): return None
        return (datetime.fromordinal(int(dn))+timedelta(days=dn%1)-timedelta(days=366)).isoformat(sep=' ')
    except: return None

def extract_tv(obj):
    if not hasattr(obj,'_fieldnames'):
        a=np.asarray(obj)
        if a.ndim==2 and a.shape[1]>=2:
            return arr_t(a[:,0]), arr_v(a[:,1]), 'c0','c1'
        return None,None,None,None
    fields=list(obj._fieldnames)
    t=v=tn=vn=None
    for name in ('time','t','Time','timestamp','datetime','date'):
        if name in fields:
            t=arr_t(getattr(obj,name)); tn=name; break
    for name in ('data','value','values','y','val','measurement','x'):
        if name in fields:
            v=arr_v(getattr(obj,name)); vn=name; break
    if t is None:
        for f in fields:
            ta=arr_t(getattr(obj,f)); fin=ta[np.isfinite(ta)]
            if fin.size and np.nanmedian(fin)>1e5:
                t=ta; tn=f; break
    if v is None and t is not None:
        for f in fields:
            if f==tn: continue
            try:
                va=arr_v(getattr(obj,f))
                if va.size==t.size:
                    v=va; vn=f; break
            except: pass
    return t,v,tn,vn

def stats(t,v):
    t=np.asarray(t,float).ravel(); v=np.asarray(v,float).ravel()
    m=np.isfinite(t); t2=t[m];
    if t2.size==0: return {'empty':True}
    o=np.argsort(t2); ts=t2[o]
    s={'n':int(t.size),'n_finite_t':int(m.sum()),'dup_t':int(t2.size-np.unique(t2).size)}
    if ts.size>1:
        d=np.diff(ts); pos=d[d>0]
        s['n_nonpos_dt']=int((d<=0).sum())
        s['strict_inc']=bool(np.all(d>0))
        if pos.size:
            s['dt_med_min']=float(np.median(pos)*24*60)
            s['dt_min_min']=float(pos.min()*24*60)
            s['dt_max_h']=float(pos.max()*24)
            med=np.median(pos)
            gaps=pos[pos>5*med] if med>0 else pos*0
            s['n_gaps_5x']=int(gaps.size)
            if gaps.size: s['largest_gap_h']=float(gaps.max()*24)
    s['t0']=dn_iso(ts[0]); s['t1']=dn_iso(ts[-1]); s['span_d']=float(ts[-1]-ts[0])
    if v.size==t.size:
        vv=v[m][o]; fin=np.isfinite(vv)
        s['n_fin_v']=int(fin.sum()); s['miss']=float(1-fin.mean()) if vv.size else 1
        if fin.sum()>=2:
            vf=vv[fin]; n=vf.size
            s['vmin']=float(vf.min()); s['vmax']=float(vf.max()); s['vmean']=float(vf.mean()); s['vstd']=float(vf.std())
            s['near_const']=bool(vf.std()<1e-12 or vf.max()==vf.min())
            a=float(vf[:max(1,n//3)].mean()); b=float(vf[-max(1,n//3):].mean())
            s['d3']=b-a
            s['slope']=float(np.polyfit(np.arange(n,dtype=float),vf,1)[0])
            dd=np.diff(vf); sg=np.sign(dd); sg=sg[sg!=0]
            s['sign_chg']=int(np.sum(sg[1:]!=sg[:-1])) if sg.size>1 else 0
            rmax=np.maximum.accumulate(vf); rmin=np.minimum.accumulate(vf)
            s['drawdown']=float((rmax-vf).max()); s['recovery']=float((vf-rmin).max())
            pk=int(np.argmax(vf)); s['peak_frac']=float(pk/max(1,n-1))
            q1,q3=np.percentile(vf,[25,75]); iqr=q3-q1
            s['out_iqr3']=int(((vf<q1-3*iqr)|(vf>q3+3*iqr)).sum()) if iqr>0 else 0
    return s

def analyze(name, cell):
    arr=np.asarray(cell,dtype=object).ravel()
    races=[]
    for ri in range(arr.size):
        rw=arr[ri]; fields=list(rw._fieldnames)
        r={'idx':ri,'fields':fields,'series':{}}
        tmap={}
        for f in fields:
            obj=getattr(rw,f)
            if f=='comments':
                try:
                    c=np.asarray(obj,dtype=object).ravel()
                    r['comments']=[str(c[i])[:100] for i in range(min(c.size,10))]
                    r['comments_n']=int(c.size)
                except Exception as e:
                    r['comments_err']=str(e)
                continue
            t,v,tn,vn=extract_tv(obj)
            e={'tf':tn,'vf':vn}
            if t is not None and v is not None and t.size and v.size:
                n=min(t.size,v.size); t2,v2=t[:n],v[:n]
                e['ch']=stats(t2,v2); tmap[f]=t2
            elif t is not None:
                e['ch']=stats(t,np.full_like(t,np.nan)); e['note']='time_only'
            else:
                try:
                    vv=arr_v(obj); e['val_n']=int(vv.size)
                    if np.isfinite(vv).any():
                        fin=vv[np.isfinite(vv)]; e['vmin']=float(fin.min()); e['vmax']=float(fin.max())
                except Exception as ex:
                    e['err']=str(ex)
            r['series'][f]=e
        # grids
        keys=list(tmap); used=set(); grids=[]
        for i,fi in enumerate(keys):
            if fi in used: continue
            g=[fi]; used.add(fi)
            for fj in keys[i+1:]:
                if fj in used: continue
                if tmap[fi].size==tmap[fj].size and np.allclose(tmap[fi],tmap[fj],equal_nan=True):
                    g.append(fj); used.add(fj)
            ti=tmap[fi]; fin=ti[np.isfinite(ti)]
            dt=float(np.median(np.diff(np.sort(fin)))*24*60) if fin.size>1 else None
            grids.append({'n':int(ti.size),'fields':g,'dt_med_min':dt,'t0':dn_iso(np.nanmin(ti)),'t1':dn_iso(np.nanmax(ti)),'span':float(np.nanmax(ti)-np.nanmin(ti))})
        r['n_grids']=len(grids); r['grids']=grids
        if grids:
            r['t0']=min(g['t0'] for g in grids if g['t0']); r['t1']=max(g['t1'] for g in grids if g['t1'])
            r['span']=max(g['span'] for g in grids)
        races.append(r)
        log(f'{name} RW{ri}: grids={len(grids)} span={r.get("span")} {r.get("t0")} -> {r.get("t1")}')
        for g in grids:
            log(f'  n={g["n"]} dt_med_min={g["dt_med_min"]} {g["fields"]}')
        for f,e in r['series'].items():
            ch=e.get('ch') or {}
            if ch.get('n'):
                log(f'  {f}: n={ch.get("n")} miss={ch.get("miss")} d3={ch.get("d3")} peak={ch.get("peak_frac")} dd={ch.get("drawdown")} rec={ch.get("recovery")} nc={ch.get("near_const")} out={ch.get("out_iqr3")} dt={ch.get("dt_med_min")}')
    return races

report={'num_raceways':num_rw,'containers':{}}
for key in ('algae','algae_ts','algae_kg'):
    log('====', key)
    report['containers'][key]=analyze(key, raw[key])

# ans
ans=raw.get('ans')
if hasattr(ans,'_fieldnames'):
    tcell=np.asarray(ans.time,dtype=object).ravel()
    times=[]
    for i in range(tcell.size):
        try:
            a=np.asarray(tcell[i]).ravel(); times.append(str(a[0]) if a.size else None)
        except: times.append(None)
    report['ans']={'fields':list(ans._fieldnames),'time_num':np.asarray(ans.time_num).ravel().tolist(),'time_cells':times}
    log('ans', report['ans'])

# field substructure sample algae RW0 density
rw0=np.asarray(raw['algae'],dtype=object).ravel()[0]
for f in list(rw0._fieldnames)[:3]:
    o=getattr(rw0,f)
    log('sample', f, 'fields', getattr(o,'_fieldnames',None))
    if hasattr(o,'_fieldnames'):
        for sf in o._fieldnames:
            x=getattr(o,sf); a=np.asarray(x)
            log(' ', sf, a.shape, a.dtype, str(a.ravel()[:2])[:80])

OUT.write_text(json.dumps(report, indent=2, default=str), encoding='utf-8')
log('Wrote', OUT, OUT.stat().st_size)
logf.close()
