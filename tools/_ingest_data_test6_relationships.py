import csv
from pathlib import Path
from collections import Counter, defaultdict
from datetime import datetime

BASE = Path('DATA_TEST6')

def read_rows(fname):
  with (BASE / fname).open('r', encoding='utf-8-sig', newline='') as fh:
    reader = csv.DictReader(fh)
    for row in reader:
      yield row

# telemetry: per-machine row counts + hourly-grid regularity check
tele_counts = Counter()
tele_minmax = {}
prev_t_by_machine = {}
irregular = 0
n_tele = 0
for row in read_rows('PdM_telemetry.csv'):
  m = row['machineID']
  t = datetime.strptime(row['datetime'], '%Y-%m-%d %H:%M:%S')
  tele_counts[m] += 1
  n_tele += 1
  if m in prev_t_by_machine:
    delta = (t - prev_t_by_machine[m]).total_seconds()
    if delta != 3600:
      irregular += 1
  prev_t_by_machine[m] = t

counts_set = set(tele_counts.values())
print('telemetry rows total', n_tele)
print('distinct per-machine row counts:', counts_set if len(counts_set) <= 5 else f'{len(counts_set)} distinct values')
print('machines with telemetry:', len(tele_counts))
print('non-3600s-spaced consecutive gaps (per machine, within same machine):', irregular)

# machineID coverage across tables
machines_master = set(row['machineID'] for row in read_rows('PdM_machines.csv'))
machines_tele = set(tele_counts.keys())
machines_err = set(row['machineID'] for row in read_rows('PdM_errors.csv'))
machines_maint = set(row['machineID'] for row in read_rows('PdM_maint.csv'))
machines_fail = set(row['machineID'] for row in read_rows('PdM_failures.csv'))

print()
print('machines in machines.csv:', len(machines_master))
print('machines in telemetry:', len(machines_tele), 'subset of master:', machines_tele <= machines_master)
print('machines in errors:', len(machines_err), 'subset of master:', machines_err <= machines_master)
print('machines in maint:', len(machines_maint), 'subset of master:', machines_maint <= machines_master)
print('machines in failures:', len(machines_fail), 'subset of master:', machines_fail <= machines_master)
print('machines with zero recorded failures:', sorted(machines_master - machines_fail, key=int)[:10], '...' if len(machines_master - machines_fail) > 10 else '')

# timestamp alignment: do error/maint/failure timestamps land on the hourly telemetry grid?
def on_hour(dt_str):
  t = datetime.strptime(dt_str, '%Y-%m-%d %H:%M:%S')
  return t.minute == 0 and t.second == 0

for fname in ['PdM_errors.csv', 'PdM_maint.csv', 'PdM_failures.csv']:
  total = 0; aligned = 0
  for row in read_rows(fname):
    total += 1
    if on_hour(row['datetime']):
      aligned += 1
  print(f'{fname}: {aligned}/{total} timestamps aligned to :00:00')

# duplicate (machineID, datetime) rows within telemetry (should be 0 for a clean grid)
seen = set()
dupes = 0
for row in read_rows('PdM_telemetry.csv'):
  key = (row['machineID'], row['datetime'])
  if key in seen:
    dupes += 1
  seen.add(key)
print()
print('duplicate (machineID, datetime) pairs in telemetry:', dupes)

# multiple failures/errors/maint at the exact same (machineID, datetime)?
def same_key_dupes(fname):
  seen = set(); d = 0
  for row in read_rows(fname):
    key = (row['machineID'], row['datetime'])
    if key in seen: d += 1
    seen.add(key)
  return d

print('duplicate (machineID, datetime) pairs in errors:', same_key_dupes('PdM_errors.csv'))
print('duplicate (machineID, datetime) pairs in maint:', same_key_dupes('PdM_maint.csv'))
print('duplicate (machineID, datetime) pairs in failures:', same_key_dupes('PdM_failures.csv'))

# does every failure timestamp also appear as a maint record for the same machine+time+component-ish?
fail_keys = set((row['machineID'], row['datetime']) for row in read_rows('PdM_failures.csv'))
maint_keys = set((row['machineID'], row['datetime']) for row in read_rows('PdM_maint.csv'))
overlap = fail_keys & maint_keys
print()
print('failure records whose (machineID,datetime) also appears in maint:', len(overlap), '/', len(fail_keys))
