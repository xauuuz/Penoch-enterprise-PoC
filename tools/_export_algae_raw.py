import json
from pathlib import Path
import numpy as np
import scipy.io as sio

MAT = Path(r'D:/Orsyn_POC/DATA_TEST3/algae.mat')
OUT = Path(r'D:/Orsyn_POC/artifacts/algae-raw-export.json')

raw = sio.loadmat(str(MAT), struct_as_record=False, squeeze_me=True)
algae = np.asarray(raw['algae'], dtype=object).ravel()

BIO = ['density','nitrate','phosphate','chlorophyll_a','pH','oxygen','salinity','PAM0','PAM8','PAM16','DIC']
ENV = ['irradiance','temperature']

def series(obj):
    t = np.asarray(obj.time_num, dtype=float).ravel()
    v = np.asarray(obj.data, dtype=float).ravel()
    n = min(t.size, v.size)
    t, v = t[:n], v[:n]
    # drop non-finite time; keep nan values as null
    out_t, out_v = [], []
    for i in range(n):
        if not np.isfinite(t[i]):
            continue
        out_t.append(float(t[i]))
        if np.isfinite(v[i]):
            out_v.append(float(v[i]))
        else:
            out_v.append(None)
    return {'time_num': out_t, 'data': out_v}

raceways = []
for ri, rw in enumerate(algae):
    s = {}
    for f in BIO:
        s[f] = series(getattr(rw, f))
    comments = []
    c = getattr(rw, 'comments', None)
    if c is not None:
        # may be single struct or array
        carr = np.asarray(c, dtype=object).ravel()
        for el in carr:
            if hasattr(el, '_fieldnames'):
                tn = float(np.asarray(el.time_num).ravel()[0])
                txt = str(np.asarray(el.txt).ravel()[0]) if np.asarray(el.txt).size else ''
                comments.append({'time_num': tn, 'txt': txt})
            elif hasattr(c, '_fieldnames') and ri == 0:
                pass
    # comments sometimes stored as single struct not array
    if not comments and hasattr(c, '_fieldnames'):
        tn = float(np.asarray(c.time_num).ravel()[0])
        txta = np.asarray(c.txt).ravel()
        txt = str(txta[0]) if txta.size else ''
        comments.append({'time_num': tn, 'txt': txt})
    raceways.append({'index': ri, 'series': s, 'comments': comments})

# shared env from RW0 (identical across RW)
rw0 = algae[0]
shared = {f: series(getattr(rw0, f)) for f in ENV}

# verify identity
for f in ENV:
    a = np.asarray(getattr(algae[0], f).data, float)
    b = np.asarray(getattr(algae[1], f).data, float)
    assert a.shape == b.shape and np.allclose(a, b, equal_nan=True), f

doc = {
    'source': str(MAT),
    'baselineDate': '2010-02-02',
    'timeNumUnit': 'days_since_baseline',
    'numRaceways': 3,
    'sharedEnvironment': shared,
    'raceways': raceways,
    'notes': 'Raw algae container only. algae_ts/algae_kg excluded. Env identical across raceways.'
}
OUT.write_text(json.dumps(doc), encoding='utf-8')
print('wrote', OUT, 'bytes', OUT.stat().st_size)
for rw in raceways:
    d = rw['series']['density']
    print('RW', rw['index'], 'density n', len(d['time_num']), 'comments', rw['comments'])
