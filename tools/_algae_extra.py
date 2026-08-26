import json
from pathlib import Path
from datetime import datetime, timedelta
import numpy as np
import scipy.io as sio

raw = sio.loadmat(r'D:/Orsyn_POC/DATA_TEST3/algae.mat', struct_as_record=False, squeeze_me=True)
out = {}

# Inspect algae_ts / algae_kg field types deeply
for key in ('algae_ts','algae_kg'):
    arr=np.asarray(raw[key],dtype=object).ravel()
    out[key]=[]
    for ri,rw in enumerate(arr):
        info={'idx':ri,'fields':list(rw._fieldnames)}
        for f in rw._fieldnames:
            o=getattr(rw,f)
            fi={'type':type(o).__name__}
            if hasattr(o,'_fieldnames'):
                fi['subfields']=list(o._fieldnames)
                for sf in o._fieldnames:
                    x=np.asarray(getattr(o,sf))
                    fi[sf]={'shape':list(x.shape),'dtype':str(x.dtype),'preview':str(x.ravel()[:3])[:100]}
            else:
                x=np.asarray(o)
                fi['shape']=list(x.shape); fi['dtype']=str(x.dtype)
                fi['preview']=str(x.ravel()[:5])[:120]
            info[f]=fi
        out[key].append(info)

# comments from algae all RW
comments={}
for ri,rw in enumerate(np.asarray(raw['algae'],dtype=object).ravel()):
    c=getattr(rw,'comments',None)
    if c is None: continue
    ca=np.asarray(c,dtype=object).ravel()
    comments[f'RW{ri}']=[]
    for i in range(ca.size):
        el=ca[i]
        # may be struct with time/text
        if hasattr(el,'_fieldnames'):
            d={sf:str(np.asarray(getattr(el,sf)).ravel()[:3])[:150] for sf in el._fieldnames}
            comments[f'RW{ri}'].append(d)
        else:
            comments[f'RW{ri}'].append(str(el)[:200])
out['comments']=comments

# time_num meaning: compare absolute time vs time_num for density RW0
rw0=np.asarray(raw['algae'],dtype=object).ravel()[0]
dens=rw0.density
print('density fields', dens._fieldnames)
t=np.asarray(dens.time,dtype=object).ravel()
tn=np.asarray(dens.time_num).ravel()
data=np.asarray(dens.data,dtype=float).ravel()
print('density n', len(t), 'first', t[0], tn[0], data[0], 'last', t[-1], tn[-1], data[-1])
print('time_num range', tn.min(), tn.max(), 'unique approx', len(np.unique(tn)))

# irradiance time_num negative - origin?
irr=rw0.irradiance
it=np.asarray(irr.time,dtype=object).ravel()
itn=np.asarray(irr.time_num).astype(float).ravel()
print('irr first', it[0], itn[0], 'last', it[-1], itn[-1])

# Check if raceways share same irradiance timestamps
rw1=np.asarray(raw['algae'],dtype=object).ravel()[1]
rw2=np.asarray(raw['algae'],dtype=object).ravel()[2]
for label, a, b in [('irr01', rw0.irradiance, rw1.irradiance), ('irr02', rw0.irradiance, rw2.irradiance),
                    ('dens01', rw0.density, rw1.density), ('temp01', rw0.temperature, rw1.temperature)]:
    ta=np.asarray(a.time,dtype=object).ravel(); tb=np.asarray(b.time,dtype=object).ravel()
    print(label, 'same_len', ta.size==tb.size, 'same_t', ta.size==tb.size and np.all(ta==tb))

# density trajectories numeric summary per RW
for ri,rw in enumerate(np.asarray(raw['algae'],dtype=object).ravel()):
    d=np.asarray(rw.density.data,float).ravel()
    n=np.asarray(rw.nitrate.data,float).ravel()
    p=np.asarray(rw.phosphate.data,float).ravel()
    pam=np.asarray(rw.PAM0.data,float).ravel()
    chl=np.asarray(rw.chlorophyll_a.data,float).ravel()
    print(f'RW{ri} density {d[0]:.3f}->{d[-1]:.3f} max={d.max():.3f} @idx{d.argmax()} n={d.size}')
    print(f'     nitrate {n[0]:.3f}->{n[-1]:.3f} phosphate {p[0]:.3f}->{p[-1]:.3f}')
    print(f'     PAM0 {pam[0]:.3f}->{pam[-1]:.3f} chla {chl[0]:.3f}->{chl[-1]:.3f} maxchl={chl.max():.3f}')

# Check algae_ts - maybe timeseries objects (MATLAB ts)
rw=np.asarray(raw['algae_ts'],dtype=object).ravel()[0]
print('algae_ts fields', rw._fieldnames)
for f in list(rw._fieldnames)[:5]:
    o=getattr(rw,f)
    print(' ', f, type(o), getattr(o,'_fieldnames',None), getattr(o,'shape',None))
    # MATLAB timeseries has Time, Data
    for attr in ('Time','Data','time','data','Name','Length','TimeInfo'):
        if hasattr(o, attr):
            val=getattr(o,attr)
            print('   attr', attr, type(val), getattr(val,'shape',None), str(val)[:80] if not hasattr(val,'shape') else np.asarray(val).ravel()[:3])

Path(r'D:/Orsyn_POC/artifacts/_algae_extra.json').write_text(json.dumps(out, indent=2, default=str)[:500000], encoding='utf-8')
print('wrote extra')
