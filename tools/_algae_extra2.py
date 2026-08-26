import json
from pathlib import Path
import numpy as np
import scipy.io as sio

raw = sio.loadmat(r'D:/Orsyn_POC/DATA_TEST3/algae.mat', struct_as_record=False, squeeze_me=True)

# comments full dump
for ri,rw in enumerate(np.asarray(raw['algae'],dtype=object).ravel()):
    c=getattr(rw,'comments',None)
    print('=== COMMENTS RW', ri, '===')
    if c is None:
        print('none'); continue
    ca=np.asarray(c,dtype=object).ravel()
    print('n', ca.size, 'type0', type(ca[0]) if ca.size else None, getattr(ca[0],'_fieldnames',None) if ca.size else None)
    for i in range(ca.size):
        el=ca[i]
        if hasattr(el,'_fieldnames'):
            parts=[]
            for sf in el._fieldnames:
                v=getattr(el,sf)
                a=np.asarray(v).ravel()
                parts.append(f'{sf}={a[0] if a.size else a}')
            print(i, ' | '.join(parts)[:300])
        else:
            print(i, str(el)[:300])

# density full trajectory markers per RW
print('\n=== DENSITY PATH ===')
for ri,rw in enumerate(np.asarray(raw['algae'],dtype=object).ravel()):
    d=np.asarray(rw.density.data,float).ravel()
    t=np.asarray(rw.density.time,dtype=object).ravel()
    tn=np.asarray(rw.density.time_num).astype(float).ravel()
    # clean nan
    m=np.isfinite(d)
    d2=d[m]; t2=t[m]; tn2=tn[m]
    pk=int(np.argmax(d2))
    print(f'RW{ri}: n={d2.size} start={d2[0]:.4f}@{t2[0]} peak={d2[pk]:.4f}@{t2[pk]}(day{tn2[pk]}) end={d2[-1]:.4f}@{t2[-1]}')
    print(f'  rise={d2[pk]-d2[0]:.4f} fall_after={d2[pk]-d2[-1]:.4f} peak_frac={pk/(len(d2)-1):.3f}')
    # thirds
    n=len(d2); print(f'  thirds mean {d2[:n//3].mean():.3f} {d2[n//3:2*n//3].mean():.3f} {d2[2*n//3:].mean():.3f}')

# nitrate path
print('\n=== NITRATE ===')
for ri,rw in enumerate(np.asarray(raw['algae'],dtype=object).ravel()):
    d=np.asarray(rw.nitrate.data,float).ravel(); t=np.asarray(rw.nitrate.time,dtype=object).ravel()
    m=np.isfinite(d); d2=d[m]; t2=t[m]
    print(f'RW{ri}: {d2[0]:.2f}@{t2[0]} -> min {d2.min():.2f}@{t2[int(np.argmin(d2))]} -> {d2[-1]:.2f}@{t2[-1]}')

# PAM0 path
print('\n=== PAM0 ===')
for ri,rw in enumerate(np.asarray(raw['algae'],dtype=object).ravel()):
    d=np.asarray(rw.PAM0.data,float).ravel(); t=np.asarray(rw.PAM0.time,dtype=object).ravel()
    m=np.isfinite(d); d2=d[m]; t2=t[m]
    pk=int(np.argmax(d2))
    print(f'RW{ri}: {d2[0]:.3f}@{t2[0]} peak={d2[pk]:.3f}@{t2[pk]} end={d2[-1]:.3f}@{t2[-1]} n={len(d2)}')

# algae_ts time_num ranges and whether interpolated
print('\n=== algae_ts time_num ===')
rw=np.asarray(raw['algae_ts'],dtype=object).ravel()[0]
for f in ('irradiance','density','nitrate','delta_density','time_day','PAM0'):
    o=getattr(rw,f)
    print(f, 'sub', o._fieldnames)
    tn=np.asarray(o.time_num,float).ravel()
    data=np.asarray(o.data,float).ravel()
    print(f'  n={tn.size} tn[{tn.min():.3f},{tn.max():.3f}] data_fin={np.isfinite(data).sum()} dt_med={np.median(np.diff(np.sort(tn))):.6f}')

# shared env across RW: identical data?
rw0,rw1,rw2=[np.asarray(raw['algae'],dtype=object).ravel()[i] for i in range(3)]
for f in ('irradiance','temperature'):
    d0=np.asarray(getattr(rw0,f).data,float); d1=np.asarray(getattr(rw1,f).data,float)
    print(f, 'data identical RW0/1', d0.shape==d1.shape and np.allclose(d0,d1,equal_nan=True))
for f in ('density','nitrate','pH','PAM0'):
    d0=np.asarray(getattr(rw0,f).data,float); d1=np.asarray(getattr(rw1,f).data,float)
    print(f, 'data identical RW0/1', d0.shape==d1.shape and np.allclose(d0,d1,equal_nan=True))

# missingness table
print('\n=== MISSINGNESS algae ===')
for ri,rw in enumerate(np.asarray(raw['algae'],dtype=object).ravel()):
    for f in rw._fieldnames:
        if f=='comments': continue
        o=getattr(rw,f)
        if hasattr(o,'data'):
            d=np.asarray(o.data,float).ravel()
            miss=float(np.mean(~np.isfinite(d))) if d.size else 1
            if miss>0:
                print(f'RW{ri}.{f}: miss={miss:.4f} n={d.size}')

# time_num origin: day 0 = ?
# density time_num 1 on 2/2/2010; irr -16.37 on 1/15 -> origin ~ Feb 1 2010?
from datetime import datetime
def parse(s):
    for fmt in ('%m/%d/%Y %I:%M:%S %p','%m/%d/%Y'):
        try: return datetime.strptime(str(s).strip(), fmt)
        except: pass
    return None
dt0=parse('2/2/2010'); print('origin guess from dens tn=1', dt0)
# irr tn=-16.378 on 1/15/2010 14:55
dt_irr=parse('1/15/2010 2:55:00 PM')
if dt_irr and dt0:
    delta=(dt_irr - datetime(2010,2,1)).total_seconds()/86400
    print('days from 2010-02-01 to irr start', delta, 'tn', -16.378)
    print('days from 2010-02-01 to dens start', (dt0-datetime(2010,2,1)).days)

print('done')
