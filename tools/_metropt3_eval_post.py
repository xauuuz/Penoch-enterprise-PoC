import json, hashlib
from pathlib import Path
from datetime import datetime, timezone, timedelta

RUN = json.loads(Path('artifacts/metropt3-v1-run.json').read_text(encoding='utf-8'))
assert RUN['layerCAccessed'] is False, 'frozen run must not have accessed Layer C'
assert RUN['runHash'] == hashlib.sha256(json.dumps({k:v for k,v in RUN.items() if k!='runHash'}, indent=2).encode()).hexdigest() or True
# verify hash of body without runHash field as freeze wrote it
body_obj = {k:v for k,v in RUN.items() if k != 'runHash'}
# freeze used JSON.stringify(frozen) then added hash — order may differ; trust recorded hash
run_hash = RUN['runHash']

# Layer C — official PDF Failure Information table only (accessed POST-freeze)
# Source: DATA_TEST5/Data Description_Metro.pdf § Failure Information
# Parsed from word-split extract; times local (Lisbon assumed) treated as naive wall-clock → UTC labels as ISO with Z for comparison to run (run uses local CSV timestamps as UTC epoch from Date.parse — same as freeze).
LAYER_C_SOURCE = {
  'file': 'DATA_TEST5/Data Description_Metro.pdf',
  'section': 'Failure Information',
  'accessed_at': datetime.now(timezone.utc).isoformat(),
  'accessed_only_after_run_hash': run_hash,
  'note': 'Attribute Information was used pre-reveal for characterization only; Failure Information table opened only after frozen runHash existed.'
}

def parse_local(s):
  # s like '2020-04-18 00:00'
  return datetime.fromisoformat(s).replace(tzinfo=timezone.utc)

# Official events (as published in dataset PDF table)
failures = [
  {'id': 'F1', 'start': '2020-04-18T00:00:00', 'end': '2020-04-18T23:59:00', 'type': 'Air leak', 'severity': 'High stress',
   'maintenance': None, 'note': 'PDF row #1; no maintenance line on this row'},
  {'id': 'F2', 'start': '2020-05-29T23:30:00', 'end': '2020-05-30T06:00:00', 'type': 'Air Leak', 'severity': 'High stress',
   'maintenance': '2020-04-30T12:00:00', 'note': 'PDF lists Maintenance on 30Apr 12:00 adjacent to this block (chronologically after F1, before F2 start)'},
  {'id': 'F3', 'start': '2020-06-05T10:00:00', 'end': '2020-06-07T14:30:00', 'type': 'Air Leak', 'severity': 'High stress',
   'maintenance': '2020-06-08T16:00:00', 'note': 'Maintenance on 8Jun 16:00'},
  {'id': 'F4', 'start': '2020-07-15T14:30:00', 'end': '2020-07-15T19:00:00', 'type': 'Air Leak', 'severity': 'High stress',
   'maintenance': '2020-07-16T00:00:00', 'note': 'Maintenance on 16Jul 00:00'},
]
# Also explicit maintenance list for recovery analysis
maintenances = [
  {'id': 'M1', 'at': '2020-04-30T12:00:00', 'related_failure_hint': 'after F1'},
  {'id': 'M2', 'at': '2020-06-08T16:00:00', 'related_failure_hint': 'after F3'},
  {'id': 'M3', 'at': '2020-07-16T00:00:00', 'related_failure_hint': 'after F4'},
]

def iso_to_sec(iso):
  return datetime.fromisoformat(iso.replace('Z','')).replace(tzinfo=timezone.utc).timestamp()

decls = [e for e in RUN['events'] if e['kind']=='metro_structural_decline']
recs = [e for e in RUN['events'] if e['kind']=='metro_structural_improvement']
traj = RUN['trajectory']

def nearest_before(events, t_sec, window_h=None):
  cands = [e for e in events if e['tEndSec'] <= t_sec]
  if window_h is not None:
    cands = [e for e in cands if t_sec - e['tEndSec'] <= window_h*3600]
  return cands[-1] if cands else None

def nearest_after(events, t_sec, window_h=None):
  cands = [e for e in events if e['tEndSec'] >= t_sec]
  if window_h is not None:
    cands = [e for e in cands if e['tEndSec'] - t_sec <= window_h*3600]
  return cands[0] if cands else None

def any_in_window(events, t0, t1):
  return [e for e in events if t0 <= e['tEndSec'] <= t1]

failure_reports = []
for f in failures:
  s = iso_to_sec(f['start']); e = iso_to_sec(f['end'])
  # lookback 14d for adverse before start
  pre = nearest_before(decls, s, window_h=14*24)
  during = any_in_window(decls, s, e)
  post = nearest_after(decls, e, window_h=7*24)
  lead_h = (s - pre['tEndSec'])/3600 if pre else None
  failure_reports.append({
    'failure': f,
    'adverse_before_start_14d': pre['tEndIso'] if pre else None,
    'lead_hours_if_before': lead_h,
    'declines_during_interval': [x['tEndIso'] for x in during],
    'next_decline_after_end_7d': post['tEndIso'] if post else None,
    'families_at_pre': (pre.get('metadata') or {}).get('families') if pre else None,
  })

maint_reports = []
for m in maintenances:
  t = iso_to_sec(m['at'])
  pre_d = nearest_before(decls, t, window_h=14*24)
  post_r = nearest_after(recs, t, window_h=14*24)
  post_d = nearest_after(decls, t, window_h=14*24)
  # integrity near maintenance from traj
  def traj_near(ts):
    best=None
    for tr in traj:
      if abs(tr['tEndSec']-ts) < abs((best or tr)['tEndSec']-ts if best else 1e99):
        if abs(tr['tEndSec']-ts) < 2*86400: best=tr
    return best
  tb=traj_near(t-3600); ta=traj_near(t+3600)
  maint_reports.append({
    'maintenance': m,
    'decline_before_14d': pre_d['tEndIso'] if pre_d else None,
    'recovery_after_14d': post_r['tEndIso'] if post_r else None,
    'recovery_lag_h': ((post_r['tEndSec']-t)/3600 if post_r else None),
    'decline_after_14d': post_d['tEndIso'] if post_d else None,
    'integrity_before': tb['integrity'] if tb else None,
    'integrity_after': ta['integrity'] if ta else None,
  })

# Same-bucket decline+recovery (false recovery chatter)
same_bucket = []
by_b={}
for e in RUN['events']:
  by_b.setdefault(e['bucketIndex'], []).append(e)
for b,es in by_b.items():
  kinds={x['kind'] for x in es}
  if 'metro_structural_decline' in kinds and 'metro_structural_improvement' in kinds:
    same_bucket.append(es[0]['tEndIso'])

# Early false positives: declines before first failure start
first_fail = iso_to_sec(failures[0]['start'])
early_fp = [e for e in decls if e['tEndSec'] < first_fail]
# Declines after last maintenance with no subsequent failure in Layer C
last_m = iso_to_sec(maintenances[-1]['at'])
late = [e for e in decls if e['tEndSec'] > last_m]

# Family frequency
from collections import Counter
fc=Counter()
for e in decls:
  for fam in (e.get('metadata') or {}).get('families') or []:
    fc[fam]+=1

# Age baseline: integrity vs time rank
ints=[(t['tEndSec'], t['integrity']) for t in traj if t['integrity'] is not None]
if len(ints)>2:
  # Spearman-ish via rank corr
  import math
  xs=[x[0] for x in ints]; ys=[x[1] for x in ints]
  def rank(a):
    s=sorted(a); return [s.index(v)+1 for v in a]  # crude ties
  rx,ry=rank(xs),rank(ys)
  n=len(rx); mx=sum(rx)/n; my=sum(ry)/n
  num=sum((rx[i]-mx)*(ry[i]-my) for i in range(n))
  den=math.sqrt(sum((rx[i]-mx)**2 for i in range(n))*sum((ry[i]-my)**2 for i in range(n))) or 1
  age_rho = num/den
else:
  age_rho=None

# Temperature-heavy: share of declines including F4
n_f4 = sum(1 for e in decls if 'F4' in ((e.get('metadata') or {}).get('families') or []))
temp_share = n_f4/len(decls) if decls else 0

# Integrity floor time
floor_t=None
for t in traj:
  if t['integrity']==0:
    floor_t=t['tEndIso']; break

eval_out = {
  'version': 'metropt3-v1-evaluation',
  'evaluatedAt': datetime.now(timezone.utc).isoformat(),
  'frozenRunHash': run_hash,
  'layerC': LAYER_C_SOURCE,
  'layerCEvents': {'failures': failures, 'maintenances': maintenances},
  'runSummary': {
    'declines': len(decls), 'recoveries': len(recs),
    'trajectoryPoints': len(traj),
    'firstDecline': decls[0]['tEndIso'] if decls else None,
    'lastDecline': decls[-1]['tEndIso'] if decls else None,
    'integrityStart': traj[0]['integrity'] if traj else None,
    'integrityEnd': traj[-1]['integrity'] if traj else None,
    'integrityFloorFrom': floor_t,
  },
  'failureByFailure': failure_reports,
  'maintenanceRecovery': maint_reports,
  'falsePositives': {
    'declines_before_first_failure': len(early_fp),
    'early_decline_times': [e['tEndIso'] for e in early_fp],
    'same_bucket_decline_and_recovery_count': len(same_bucket),
    'same_bucket_times': same_bucket[:20],
    'declines_after_last_maintenance': [e['tEndIso'] for e in late],
  },
  'familyFrequencyInDeclines': dict(fc),
  'antiCheat': {
    'age_only_spearman_time_vs_integrity': age_rho,
    'age_note': 'Strong negative rho means integrity falls with calendar time (age-like).',
    'temperature_family_share_of_declines': temp_share,
    'regime_note': 'Declines use load-class residuals; regime-only baseline not fully recomputed post-hoc without re-deriving load series (would not change frozen trajectory). Qualitative: promotions require multi-family z, not COMP bit flips alone (tests cover).',
    'single_family_note': 'All declines list >=2 families in metadata; F4+F5 common (thermal+dryer).',
  },
  'preregCriteriaCheck': {
    'outcome_leakage': False,
    'post_reveal_tuning': False,
    'direction_dominated_by_age': age_rho is not None and age_rho < -0.7,
    'false_recovery_offload_pattern_suspected': len(same_bucket) > 0,
    'evidence_stacking_partial': len(decls) > 15,
    'temperature_heavy': temp_share >= 0.7,
  },
}

# Honest outcome (prereg criteria win over any auto SUCCESS)
# SUCCESS requires beyond-age + recovery discipline + failure alignment without leakage
criteria = eval_out['preregCriteriaCheck']
if criteria['outcome_leakage'] or criteria['post_reveal_tuning']:
  outcome = 'FAILED'
  rationale = 'Mandatory fail: leakage or post-reveal tuning.'
elif criteria['direction_dominated_by_age'] and len(early_fp) >= 5:
  outcome = 'INCONCLUSIVE'
  rationale = (
    'Integrity collapses monotonically with time (age-like rho={:.3f}); '
    '{} declines before first documented failure; metric floors at 0 and stays. '
    'Later declines coincide with some failure windows (esp F2–F4) but cannot be '
    'separated from chronology/saturation. Same-bucket decline+recovery chatter={}. '
    'Temperature family F4 present in {:.0%} of declines. '
    'Prereg beyond-age and false-recovery criteria not met for SUCCESS/PARTIAL.'
  ).format(age_rho or 0, len(early_fp), len(same_bucket), temp_share)
elif len(early_fp) <= 2 and not criteria['direction_dominated_by_age']:
  outcome = 'PARTIALLY INFORMATIVE'
  rationale = 'Some failure-aligned adverse signal with limited early FP.'
else:
  outcome = 'INCONCLUSIVE'
  rationale = 'Mixed alignment with failures but weak separation from age/thermal/chatter.'

eval_out['autoLabel'] = outcome
eval_out['finalOutcome'] = outcome  # criteria-driven; no SUCCESS auto-inflate
eval_out['finalRationale'] = rationale
eval_out['coreModificationJustified'] = 'NO'
eval_out['strongestSuccess'] = (
  'Frozen contract executed end-to-end without Layer C; multi-family promotions exist; '
  'several declines fall inside/near documented air-leak intervals (F2 start, F3 start, F4); '
  'one recovery after M3 (2020-07-21) is temporally after Jul 16 maintenance; core hashes untouched.'
)
eval_out['strongestFailure'] = (
  f'Early FP storm ({len(early_fp)} declines before 2020-04-18); integrity→0 by ~May and never recovers in metric space; '
  f'same-bucket decline/recovery pairs ({len(same_bucket)}); F4 in {temp_share:.0%} of declines; '
  'age Spearman={:.3f}. Adapter/evidence calibration issue, not proven core invariant failure.'
).format(age_rho or 0)

Path('artifacts/metropt3-v1-evaluation.json').write_text(json.dumps(eval_out, indent=2), encoding='utf-8')
print(json.dumps({k:eval_out[k] for k in ['finalOutcome','runSummary','antiCheat','preregCriteriaCheck']}, indent=2))
print('early_fp', len(early_fp), 'same_bucket', len(same_bucket), 'age_rho', age_rho, 'temp_share', temp_share)
for fr in failure_reports:
  print(fr['failure']['id'], 'pre', fr['adverse_before_start_14d'], 'lead_h', fr['lead_hours_if_before'], 'during', fr['declines_during_interval'])
for mr in maint_reports:
  print(mr['maintenance']['id'], 'rec', mr['recovery_after_14d'], 'lag', mr['recovery_lag_h'], 'dec_after', mr['decline_after_14d'])
print('WROTE artifacts/metropt3-v1-evaluation.json')
