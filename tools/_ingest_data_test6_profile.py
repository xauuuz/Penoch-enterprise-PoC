import csv
from pathlib import Path
from collections import Counter
from datetime import datetime

BASE = Path('DATA_TEST6')
FILES = ['PdM_machines.csv', 'PdM_telemetry.csv', 'PdM_errors.csv', 'PdM_maint.csv', 'PdM_failures.csv']

def parse_dt(s):
  try:
    return datetime.strptime(s, '%Y-%m-%d %H:%M:%S')
  except Exception:
    return None

def is_int(s):
  try:
    int(s); return True
  except Exception:
    return False

def is_float(s):
  try:
    float(s); return True
  except Exception:
    return False

def profile_file(path: Path):
  with path.open('r', encoding='utf-8-sig', newline='') as fh:
    reader = csv.reader(fh)
    header = next(reader)
    n_cols = len(header)
    col_missing = [0] * n_cols
    col_numeric = [True] * n_cols
    col_int = [True] * n_cols
    col_min = [None] * n_cols
    col_max = [None] * n_cols
    col_distinct = [Counter() for _ in range(n_cols)]
    dt_col_idx = None
    for i, h in enumerate(header):
      if h.strip().lower() == 'datetime':
        dt_col_idx = i
    dt_min = None
    dt_max = None
    machine_ids = set()
    machine_col_idx = None
    for i, h in enumerate(header):
      if h.strip().lower() == 'machineid':
        machine_col_idx = i

    n_rows = 0
    for row in reader:
      n_rows += 1
      for i in range(n_cols):
        v = row[i] if i < len(row) else ''
        v = v.strip()
        if v == '':
          col_missing[i] += 1
          continue
        if not is_float(v):
          col_numeric[i] = False
        elif not is_int(v):
          col_int[i] = False
        if is_float(v):
          fv = float(v)
          col_min[i] = fv if col_min[i] is None else min(col_min[i], fv)
          col_max[i] = fv if col_max[i] is None else max(col_max[i], fv)
        if len(col_distinct[i]) <= 20:
          col_distinct[i][v] += 1
      if dt_col_idx is not None:
        d = parse_dt(row[dt_col_idx].strip())
        if d is not None:
          if dt_min is None or d < dt_min: dt_min = d
          if dt_max is None or d > dt_max: dt_max = d
      if machine_col_idx is not None:
        mv = row[machine_col_idx].strip()
        if mv != '':
          machine_ids.add(mv)

  cols_report = []
  for i, h in enumerate(header):
    distinct_count = len(col_distinct[i])
    capped = distinct_count > 20
    inferred = 'unknown'
    if h.strip().lower() == 'datetime':
      inferred = 'datetime'
    elif col_numeric[i] and not capped:
      inferred = 'numeric-int' if col_int[i] else 'numeric-float'
    elif col_numeric[i]:
      inferred = 'numeric-int' if col_int[i] else 'numeric-float'
    else:
      inferred = 'categorical-string'
    cols_report.append({
      'name': h,
      'inferredType': inferred,
      'missingCount': col_missing[i],
      'missingPct': round(100 * col_missing[i] / n_rows, 4) if n_rows else None,
      'numericMin': col_min[i] if col_numeric[i] else None,
      'numericMax': col_max[i] if col_numeric[i] else None,
      'distinctValueCountCappedAt20': distinct_count if not capped else '>20',
      'distinctValues': (sorted(col_distinct[i].keys()) if not capped and inferred == 'categorical-string' else None),
    })

  return {
    'file': str(path).replace('\\', '/'),
    'sizeBytes': path.stat().st_size,
    'rowCount': n_rows,
    'columnCount': n_cols,
    'columns': cols_report,
    'timestampRange': {
      'min': dt_min.isoformat() if dt_min else None,
      'max': dt_max.isoformat() if dt_max else None,
      'column': header[dt_col_idx] if dt_col_idx is not None else None,
    },
    'machineId': {
      'column': header[machine_col_idx] if machine_col_idx is not None else None,
      'distinctCount': len(machine_ids),
      'min': min((int(m) for m in machine_ids if m.lstrip('-').isdigit()), default=None),
      'max': max((int(m) for m in machine_ids if m.lstrip('-').isdigit()), default=None),
    } if machine_col_idx is not None else None,
  }

import json
report = {'inventory': []}
for fname in FILES:
  p = BASE / fname
  if not p.exists():
    report['inventory'].append({'file': str(p), 'error': 'MISSING'})
    continue
  report['inventory'].append(profile_file(p))

OUT = Path(r'C:\Users\paulo\AppData\Local\Temp\claude\D--ORSYN\74119d36-99d9-4ad6-9d9d-ea4ae9843cb4\scratchpad\data_test6_profile_raw.json')
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(report, indent=2, default=str), encoding='utf-8')
for entry in report['inventory']:
  print('===', entry.get('file'), '===')
  print('rows', entry.get('rowCount'), 'cols', entry.get('columnCount'))
  print('timestampRange', entry.get('timestampRange'))
  print('machineId', entry.get('machineId'))
  for c in entry.get('columns', []):
    print(' -', c['name'], c['inferredType'], 'missing%', c['missingPct'], 'distinct', c['distinctValueCountCappedAt20'], c.get('distinctValues'))
  print()
print('WROTE', OUT)
