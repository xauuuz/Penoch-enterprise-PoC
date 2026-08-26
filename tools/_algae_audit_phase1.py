# algae.mat structural audit — read-only, no adapter logic
import json, math, sys
from pathlib import Path
from collections import defaultdict
import numpy as np
import scipy.io as sio

MAT = Path(r'D:\Orsyn_POC\DATA_TEST3\algae.mat')
OUT = Path(r'D:\Orsyn_POC\artifacts\_algae_audit_raw.json')
OUT.parent.mkdir(exist_ok=True)

def shape_of(x):
    if isinstance(x, np.ndarray):
        return list(x.shape)
    return None

def dtype_of(x):
    if isinstance(x, np.ndarray):
        return str(x.dtype)
    return type(x).__name__

def is_struct(arr):
    return isinstance(arr, np.ndarray) and arr.dtype.names is not None

def summarize_array(name, a, max_preview=5):
    info = {
        'name': name,
        'type': type(a).__name__,
        'shape': shape_of(a) if isinstance(a, np.ndarray) else None,
        'dtype': dtype_of(a),
    }
    if isinstance(a, np.ndarray):
        if a.dtype == object:
            info['object_len'] = int(a.size)
            # sample element types
            el = a.flat[0] if a.size else None
            info['elem0_type'] = type(el).__name__ if el is not None else None
            if isinstance(el, np.ndarray):
                info['elem0_shape'] = list(el.shape)
                info['elem0_dtype'] = str(el.dtype)
            if is_struct(el):
                info['elem0_fields'] = list(el.dtype.names)
        elif np.issubdtype(a.dtype, np.number):
            flat = a.astype(float).ravel()
            finite = flat[np.isfinite(flat)]
            info['n'] = int(flat.size)
            info['n_nan'] = int(np.isnan(flat).sum()) if flat.size else 0
            info['n_inf'] = int(np.isinf(flat).sum()) if flat.size else 0
            if finite.size:
                info['min'] = float(np.min(finite))
                info['max'] = float(np.max(finite))
                info['mean'] = float(np.mean(finite))
                info['std'] = float(np.std(finite))
                info['unique_approx'] = int(min(len(np.unique(finite[: min(5000, finite.size)])), 9999))
                # near-constant
                info['near_constant'] = bool(np.nanstd(finite) < 1e-12 or (np.nanmax(finite) - np.nanmin(finite) == 0))
            info['preview'] = [float(x) for x in finite[:max_preview]]
        elif a.dtype.kind in ('U', 'S', 'O'):
            info['preview'] = [str(x) for x in a.ravel()[:max_preview]]
        if is_struct(a):
            info['fields'] = list(a.dtype.names)
            info['n_structs'] = int(a.size)
    return info

def walk(obj, prefix='', depth=0, max_depth=4):
    rows = []
    if depth > max_depth:
        return rows
    if isinstance(obj, dict):
        for k, v in obj.items():
            if str(k).startswith('__'):
                continue
            p = f'{prefix}.{k}' if prefix else str(k)
            rows.append(summarize_array(p, v))
            if is_struct(v):
                # expand first element fields
                el = v.flat[0]
                for f in el.dtype.names:
                    rows.extend(walk({f: el[f]}, prefix=p + '[0]', depth=depth+1, max_depth=max_depth))
            elif isinstance(v, np.ndarray) and v.dtype == object and v.size and is_struct(v.flat[0]):
                el = v.flat[0]
                for f in el.dtype.names:
                    rows.extend(walk({f: el[f]}, prefix=p + '[0]', depth=depth+1, max_depth=max_depth))
            elif isinstance(v, np.ndarray) and v.dtype == object and v.size and isinstance(v.flat[0], np.ndarray):
                # cell array of arrays
                rows.append({'name': p + '/*cells*/', 'n_cells': int(v.size),
                             'cell_shapes': [list(v.flat[i].shape) if isinstance(v.flat[i], np.ndarray) else type(v.flat[i]).__name__ for i in range(min(v.size, 12))]})
    return rows

print('Loading', MAT, 'size', MAT.stat().st_size)
raw = sio.loadmat(str(MAT), struct_as_record=False, squeeze_me=False)
keys = [k for k in raw.keys() if not k.startswith('__')]
print('TOP KEYS:', keys)
meta = {k: raw[k] for k in ['__header__', '__version__', '__globals__'] if k in raw}
report = {
    'file': str(MAT),
    'bytes': MAT.stat().st_size,
    'header': bytes(raw.get('__header__', b'')).decode('latin1', errors='replace'),
    'version': str(raw.get('__version__', '')),
    'top_keys': keys,
    'tree': walk(raw),
}

# Deeper raceway-oriented dump
for k in keys:
    v = raw[k]
    print('\n=== KEY', k, 'type', type(v), 'shape', getattr(v, 'shape', None), 'dtype', getattr(v, 'dtype', None))
    if isinstance(v, np.ndarray) and v.dtype == object:
        print('  object cells:', v.size)
        for i in range(min(v.size, 20)):
            el = v.flat[i]
            print(f'  [{i}]', type(el), getattr(el, 'shape', None), getattr(el, 'dtype', None))
            if hasattr(el, '_fieldnames'):
                print('      fields', el._fieldnames)
            elif is_struct(el):
                print('      fields', el.dtype.names)
    if hasattr(v, '_fieldnames'):
        print('  mat_struct fields', v._fieldnames)
    if isinstance(v, np.ndarray) and v.size == 1 and hasattr(v.flat[0], '_fieldnames'):
        s = v.flat[0]
        print('  nested struct fields', s._fieldnames)
        for f in s._fieldnames:
            fv = getattr(s, f)
            print(f'    .{f}', type(fv), getattr(fv, 'shape', None), getattr(fv, 'dtype', None))
            if isinstance(fv, np.ndarray) and fv.dtype == object:
                print('      cell sizes', [getattr(fv.flat[i], 'shape', type(fv.flat[i]).__name__) for i in range(min(fv.size, 16))])
            if hasattr(fv, '_fieldnames'):
                print('      subfields', fv._fieldnames)
            if isinstance(fv, np.ndarray) and fv.size and hasattr(fv.flat[0], '_fieldnames'):
                print('      elem fields', fv.flat[0]._fieldnames)

OUT.write_text(json.dumps(report, indent=2, default=str), encoding='utf-8')
print('Wrote', OUT)
