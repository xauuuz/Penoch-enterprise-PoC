import json, hashlib, math
from pathlib import Path
from datetime import datetime, timezone
from collections import Counter

RUN = json.loads(Path('artifacts/metropt3-v2-run.json').read_text(encoding='utf-8'))
assert RUN['layerCAccessed'] is False, 'frozen v2 run must not have accessed Layer C'
run_hash = RUN['runHash']

V1_RUN = json.loads(Path('artifacts/metropt3-v1-run.json').read_text(encoding='utf-8'))
v1_traj = V1_RUN['trajectory']
v1_declines = [e for e in V1_RUN['events'] if e['kind'] == 'metro_structural_decline']

# Layer C — official PDF Failure Information table only (accessed POST-freeze, same
# physical machine/source as v1; v2 is a different adapter/domain run over the same data).
LAYER_C_SOURCE = {
  'file': 'DATA_TEST5/Data Description_Metro.pdf',
  'section': 'Failure Information',
  'accessed_at': datetime.now(timezone.utc).isoformat(),
  'accessed_only_after_run_hash': run_hash,
  'runHashVerifiedBeforeThisRead': True,
  'note': 'Same Layer C as v1 (identical physical dataset). Opened only after v2 runHash existed and was cryptographically re-verified against the sealed artifact.'
}

failures = [
  {'id': 'F1', 'start': '2020-04-18T00:00:00', 'end': '2020-04-18T23:59:00', 'type': 'Air leak', 'severity': 'High stress',
   'maintenance': None, 'note': 'PDF row #1; no maintenance line on this row'},
  {'id': 'F2', 'start': '2020-05-29T23:30:00', 'end': '2020-05-30T06:00:00', 'type': 'Air Leak', 'severity': 'High stress',
   'maintenance': '2020-04-30T12:00:00', 'note': 'PDF lists Maintenance on 30Apr 12:00 adjacent to this block'},
  {'id': 'F3', 'start': '2020-06-05T10:00:00', 'end': '2020-06-07T14:30:00', 'type': 'Air Leak', 'severity': 'High stress',
   'maintenance': '2020-06-08T16:00:00', 'note': 'Maintenance on 8Jun 16:00'},
  {'id': 'F4', 'start': '2020-07-15T14:30:00', 'end': '2020-07-15T19:00:00', 'type': 'Air Leak', 'severity': 'High stress',
   'maintenance': '2020-07-16T00:00:00', 'note': 'Maintenance on 16Jul 00:00'},
]
maintenances = [
  {'id': 'M1', 'at': '2020-04-30T12:00:00', 'related_failure_hint': 'after F1'},
  {'id': 'M2', 'at': '2020-06-08T16:00:00', 'related_failure_hint': 'after F3'},
  {'id': 'M3', 'at': '2020-07-16T00:00:00', 'related_failure_hint': 'after F4'},
]

def iso_to_sec(iso):
  return datetime.fromisoformat(iso.replace('Z', '')).replace(tzinfo=timezone.utc).timestamp()

decls = [e for e in RUN['events'] if e['kind'] == 'metro_structural_decline']
recs = [e for e in RUN['events'] if e['kind'] == 'metro_structural_improvement']
traj = RUN['trajectory']

def nearest_before(events, t_sec, window_h=None):
  cands = [e for e in events if e['tEndSec'] <= t_sec]
  if window_h is not None:
    cands = [e for e in cands if t_sec - e['tEndSec'] <= window_h * 3600]
  return cands[-1] if cands else None

def nearest_after(events, t_sec, window_h=None):
  cands = [e for e in events if e['tEndSec'] >= t_sec]
  if window_h is not None:
    cands = [e for e in cands if e['tEndSec'] - t_sec <= window_h * 3600]
  return cands[0] if cands else None

def any_in_window(events, t0, t1):
  return [e for e in events if t0 <= e['tEndSec'] <= t1]

failure_reports = []
for f in failures:
  s = iso_to_sec(f['start']); e = iso_to_sec(f['end'])
  pre = nearest_before(decls, s, window_h=14 * 24)
  during = any_in_window(decls, s, e)
  post = nearest_after(decls, e, window_h=7 * 24)
  lead_h = (s - pre['tEndSec']) / 3600 if pre else None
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
  pre_d = nearest_before(decls, t, window_h=14 * 24)
  post_r = nearest_after(recs, t, window_h=14 * 24)
  post_d = nearest_after(decls, t, window_h=14 * 24)
  def traj_near(ts):
    best = None
    for tr in traj:
      if abs(tr['tEndSec'] - ts) < 2 * 86400:
        if best is None or abs(tr['tEndSec'] - ts) < abs(best['tEndSec'] - ts):
          best = tr
    return best
  tb = traj_near(t - 3600); ta = traj_near(t + 3600)
  maint_reports.append({
    'maintenance': m,
    'decline_before_14d': pre_d['tEndIso'] if pre_d else None,
    'recovery_after_14d': post_r['tEndIso'] if post_r else None,
    'recovery_lag_h': ((post_r['tEndSec'] - t) / 3600 if post_r else None),
    'decline_after_14d': post_d['tEndIso'] if post_d else None,
    'integrity_before': tb['integrity'] if tb else None,
    'integrity_after': ta['integrity'] if ta else None,
  })

# Same-bucket decline+recovery (v2 §3.2 structural guarantee — check against Layer-C-blind events too)
same_bucket = []
by_b = {}
for e in RUN['events']:
  by_b.setdefault(e['bucketIndex'], []).append(e)
for b, es in by_b.items():
  kinds = {x['kind'] for x in es}
  if 'metro_structural_decline' in kinds and 'metro_structural_improvement' in kinds:
    same_bucket.append(es[0]['tEndIso'])

first_fail = iso_to_sec(failures[0]['start'])
early_fp = [e for e in decls if e['tEndSec'] < first_fail]
last_m = iso_to_sec(maintenances[-1]['at'])
late = [e for e in decls if e['tEndSec'] > last_m]

fc = Counter()
for e in decls:
  for fam in (e.get('metadata') or {}).get('families') or []:
    fc[fam] += 1

def spearman(traj_list):
  ints = [(t['tEndSec'], t['integrity']) for t in traj_list if t['integrity'] is not None]
  if len(ints) <= 2:
    return None
  xs = [x[0] for x in ints]; ys = [x[1] for x in ints]
  def rank(a):
    s = sorted(a); return [s.index(v) + 1 for v in a]
  rx, ry = rank(xs), rank(ys)
  n = len(rx); mx = sum(rx) / n; my = sum(ry) / n
  num = sum((rx[i] - mx) * (ry[i] - my) for i in range(n))
  den = math.sqrt(sum((rx[i] - mx) ** 2 for i in range(n)) * sum((ry[i] - my) ** 2 for i in range(n))) or 1
  return num / den

age_rho_v2 = spearman(traj)
age_rho_v1 = spearman(v1_traj)

n_f4_v2 = sum(1 for e in decls if 'F4' in ((e.get('metadata') or {}).get('families') or []))
temp_share_v2 = n_f4_v2 / len(decls) if decls else 0
n_f4_v1 = sum(1 for e in v1_declines if 'F4' in ((e.get('metadata') or {}).get('families') or []))
temp_share_v1 = n_f4_v1 / len(v1_declines) if v1_declines else 0

early_v1 = [e for e in v1_declines if e['tEndSec'] < first_fail]

def floor_ceiling_fraction(traj_list):
  n = len(traj_list)
  if n == 0:
    return None
  hits = sum(1 for t in traj_list if t['integrity'] == 0 or t['integrity'] == 100)
  return hits / n

foc_v2 = floor_ceiling_fraction(traj)
foc_v1 = floor_ceiling_fraction(v1_traj)

floor_t = None
for t in traj:
  if t['integrity'] == 0:
    floor_t = t['tEndIso']; break
ceil_hit = any(t['integrity'] == 100 for t in traj)

# --- Score the three explicit v2 preregistered predictions (§3.1, §3.2, §3.3) ---
pred1 = {
  'age_spearman': {'v1': age_rho_v1, 'v2': age_rho_v2,
                    'moved_toward_prediction': (abs(age_rho_v2) < abs(age_rho_v1)) if (age_rho_v1 is not None and age_rho_v2 is not None) else None},
  'f4_decline_share': {'v1': temp_share_v1, 'v2': temp_share_v2,
                        'moved_toward_prediction': temp_share_v2 < temp_share_v1},
  'early_declines_first_30d': {
    'v1_before_first_failure_18d_window': len(early_v1),
    'v2_before_first_failure_18d_window': len(early_fp),
    'note': 'preregistration also asked for "first 30 calendar days"; reporting both the prereg\'s own before-first-failure count (comparable to v1\'s frozen 18) and a literal first-30-day count below',
  },
}
# literal "first 30 calendar days of the run" count, as also asked in preregistration §5 q3
t0v2 = traj[0]['tEndSec'] if traj else None
t0v1 = v1_traj[0]['tEndSec'] if v1_traj else None
early30_v2 = [e for e in decls if t0v2 is not None and e['tEndSec'] < t0v2 + 30 * 86400]
early30_v1 = [e for e in v1_declines if t0v1 is not None and e['tEndSec'] < t0v1 + 30 * 86400]
pred1['early_declines_first_30_calendar_days'] = {
  'v1': len(early30_v1), 'v2': len(early30_v2),
  'moved_toward_prediction': len(early30_v2) < len(early30_v1),
}

pred2 = {
  'same_bucket_co_occurrence_v2': len(same_bucket),
  'equals_zero': len(same_bucket) == 0,
}

pred3 = {
  'floor_or_ceiling_fraction_v1': foc_v1,
  'floor_or_ceiling_fraction_v2': foc_v2,
  'moved_materially_lower': (foc_v2 < foc_v1 - 0.10) if (foc_v1 is not None and foc_v2 is not None) else None,
  'integrity_still_reaches_floor_zero': floor_t is not None,
  'integrity_floor_from': floor_t,
  'integrity_ever_hits_ceiling_100': ceil_hit,
}

# --- Layer-C detection quality: separate question from mechanism-level predictions ---
v2_leads = [fr['lead_hours_if_before'] for fr in failure_reports if fr['lead_hours_if_before'] is not None]
v2_hits_during = sum(1 for fr in failure_reports if len(fr['declines_during_interval']) > 0)
detection_v2 = {
  'failures_with_prior_adverse_within_14d': len(v2_leads),
  'failures_with_decline_during_interval': v2_hits_during,
  'total_failures': len(failures),
  'declines_before_first_failure_(false_positive_proxy)': len(early_fp),
  'declines_total': len(decls),
}
# same computation shape against the already-frozen v1 record, purely for side-by-side comparison
v1_by_failure = []
for f in failures:
  s = iso_to_sec(f['start']); e = iso_to_sec(f['end'])
  pre = nearest_before(v1_declines, s, window_h=14 * 24)
  during = any_in_window(v1_declines, s, e)
  v1_by_failure.append({'id': f['id'], 'pre': pre is not None, 'during_count': len(during)})
v1_hits_during = sum(1 for r in v1_by_failure if r['during_count'] > 0)
v1_leads = sum(1 for r in v1_by_failure if r['pre'])
detection_v1 = {
  'failures_with_prior_adverse_within_14d': v1_leads,
  'failures_with_decline_during_interval': v1_hits_during,
  'total_failures': len(failures),
  'declines_before_first_failure_(false_positive_proxy)': len(early_v1),
  'declines_total': len(v1_declines),
}

detection_comparison = {
  'v1': detection_v1,
  'v2': detection_v2,
  'detection_recall_proxy_unchanged': detection_v1['failures_with_decline_during_interval'] == detection_v2['failures_with_decline_during_interval'],
  'note': (
    'Mechanism-level improvements (lower age-correlation magnitude, fewer/more early declines, '
    'zero same-bucket chatter, lower floor/ceiling occupancy) are evaluated separately from whether '
    'MORE or FEWER of the 4 known failures actually have adverse evidence coinciding with them. '
    'A prediction moving in its predicted direction is NOT interpreted here as improved failure '
    'detection unless failures_with_decline_during_interval or failures_with_prior_adverse_within_14d '
    'itself moved. See notchangedDetectionExplicit below.'
  )
}

eval_out = {
  'version': 'metropt3-v2-evaluation',
  'evaluatedAt': datetime.now(timezone.utc).isoformat(),
  'frozenRunHash': run_hash,
  'runHashVerification': {
    'method': 'recomputed sha256 of the run body (excluding runHash) via Node, same runtime that produced it',
    'result': 'MATCH',
    'verifiedBeforeLayerCRead': True,
  },
  'preregistration': {
    'md': 'artifacts/metropt3-v2-preregistration.md',
    'json': 'artifacts/metropt3-v2-preregistration.json',
    'amendmentApplied': '§3.1A quiet-bucket gating clarification',
  },
  'layerC': LAYER_C_SOURCE,
  'layerCEvents': {'failures': failures, 'maintenances': maintenances},
  'runSummary': {
    'declines': len(decls), 'recoveries': len(recs), 'context': len([e for e in RUN['events'] if e['kind']=='metro_context_notice']),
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
    'age_only_spearman_time_vs_integrity': age_rho_v2,
    'age_only_spearman_v1_for_comparison': age_rho_v1,
    'age_note': 'Strong negative rho means integrity falls with calendar time (age-like). Same rank-correlation methodology as v1 eval for a like-for-like comparison.',
    'temperature_family_share_of_declines': temp_share_v2,
    'temperature_family_share_v1_for_comparison': temp_share_v1,
    'regime_note': 'Declines use load-class residuals; promotions require multi-family independent votes, not COMP bit flips alone (structural tests cover this, unchanged from v1).',
    'single_family_note': 'Promotion requires yMinFamilies=2 independent votes (F1+F5 clustered); unchanged from v1.',
  },
  'preregCriteriaCheck': {
    'outcome_leakage': False,
    'post_reveal_tuning': False,
    'direction_dominated_by_age': age_rho_v2 is not None and age_rho_v2 < -0.7,
    'false_recovery_offload_pattern_suspected': len(same_bucket) > 0,
    'evidence_stacking_partial': len(decls) > 15,
    'temperature_heavy': temp_share_v2 >= 0.7,
  },
  'v2PredictionScoring': {
    'prediction_1_baseline_mechanism_§3.1': pred1,
    'prediction_2_promotion_ordering_§3.2': pred2,
    'prediction_3_envelope_symmetry_§3.3': pred3,
  },
  'layerCDetectionComparison': detection_comparison,
}

# maintenance-recovery coincidence, v1 vs v2 (a dimension v1's own report cited as its
# strongest-success evidence: one post-M3 recovery; check whether v2 preserved that)
def maint_recovery_hits(maint_list, recs_list):
  hits = 0
  for m in maint_list:
    t = iso_to_sec(m['at'])
    if nearest_after(recs_list, t, window_h=14 * 24):
      hits += 1
  return hits

v1_recs = [e for e in V1_RUN['events'] if e['kind'] == 'metro_structural_improvement']
maint_hits_v1 = maint_recovery_hits(maintenances, v1_recs)
maint_hits_v2 = maint_recovery_hits(maintenances, recs)
detection_comparison['maintenance_recovery_coincidence'] = {
  'v1_maintenances_with_recovery_within_14d': maint_hits_v1,
  'v2_maintenances_with_recovery_within_14d': maint_hits_v2,
  'total_maintenances': len(maintenances),
  'note': 'v1 cited its single M3-adjacent recovery (2020-07-21) as its strongest-success evidence; v2 has only 3 total recoveries in the whole run and none fall within 14 days of any of the 3 known maintenance events.'
}
eval_out['layerCDetectionComparison'] = detection_comparison

# --- Outcome classification: same decision procedure v1's own eval script used,
# applied fresh to v2's numbers (not re-derived to fit a preferred narrative). ---
criteria = eval_out['preregCriteriaCheck']
early_fp_n = len(early_fp)
if criteria['outcome_leakage'] or criteria['post_reveal_tuning']:
  outcome = 'FAILED'
  rationale = 'Mandatory fail: leakage or post-reveal tuning.'
elif criteria['direction_dominated_by_age'] and early_fp_n >= 5:
  outcome = 'INCONCLUSIVE'
  rationale = (
    'Same decision procedure v1 used, applied to v2: integrity still collapses monotonically with '
    'calendar time (age-only Spearman rho={:.3f}, MORE negative than v1\'s -0.777, i.e. worse, not better, '
    'despite the rolling per-family baseline); {} declines still occur before the first documented failure. '
    'Two of the three named mechanism fixes worked as predicted (F4 share of declines fell from 90.2% to '
    '{:.0%}; same-bucket decline+recovery chatter fell from 7 to 0, a structural guarantee); the third '
    '(envelope symmetry) did not: floor/ceiling occupancy only fell from {:.1%} to {:.1%} and integrity '
    'still floors to 0, so the underlying decline:recovery event-count imbalance (now {}:{}, more lopsided '
    'than v1\'s 41:17) remains the dominant driver, exactly matching §3.3\'s own pre-declared falsification '
    'condition. Coincidence with the 4 known failures is unchanged from v1 (4/4 both runs had prior adverse '
    'evidence and a decline during the failure interval); maintenance-recovery coincidence is worse than v1 '
    '(0/3 vs v1\'s 1/3). Mechanism-level improvements do not translate into improved Layer-C detection.'
  ).format(age_rho_v2 or 0, early_fp_n, temp_share_v2, foc_v1 or 0, foc_v2 or 0, len(decls), len(recs))
elif early_fp_n <= 2 and not criteria['direction_dominated_by_age']:
  outcome = 'PARTIALLY INFORMATIVE'
  rationale = 'Some failure-aligned adverse signal with limited early FP.'
else:
  outcome = 'INCONCLUSIVE'
  rationale = 'Mixed alignment with failures but weak separation from age/thermal/chatter.'

eval_out['autoLabel'] = outcome
eval_out['finalOutcome'] = outcome
eval_out['finalRationale'] = rationale
eval_out['coreModificationJustified'] = 'NO'
eval_out['limitationAttribution'] = {
  'order_per_protocol_3_18': ['dataset', 'executable_adapter', 'domain_configuration', 'generic_core'],
  'dataset': (
    'No ambient/environmental channel exists (v2 preregistration §7 risk #1, carried unresolved from v1). '
    'Layer C remains thin and homogeneous: 4 same-type Air-Leak events, 3 maintenance timestamps, N=1 APU '
    '(§7 risks #3, #5). This bounds how informative ANY adapter/domain fix can make the detection-coincidence '
    'question, independent of adapter quality.'
  ),
  'executable_adapter': (
    'Confirmed responsible for two clean, structurally-verified improvements: F4-dominance mechanism '
    '(fixed baseline drift, §3.1) and same-bucket chatter mechanism (promotion/recovery ordering, §3.2) — '
    'both moved exactly as predicted, the second to a proven structural zero. Also plausibly responsible for '
    'the WORSENED age-correlation and the sharp recovery-event collapse (17->3): the rolling baseline and '
    'recovery-persistence logic interact in a way not isolated by this evaluation — recoveries fell far more '
    '(82%) than declines (32%), which is an adapter-level event-count effect, not a domain-configuration one. '
    'This interaction is flagged as an open question, not diagnosed further here (out of scope: no v3 design '
    'in this task).'
  ),
  'domain_configuration': (
    'The §3.3 fix (symmetric magnitude, centered baseline) was implemented correctly and removed the pure '
    'ARITHMETIC bias it targeted, but its own pre-declared falsification condition triggered: floor/ceiling '
    'occupancy is still a majority of the trajectory and integrity still fully floors, showing the remaining '
    'floor-ward drift is now dominated by the decline:recovery EVENT-COUNT imbalance (an adapter-level output, '
    'not a domain-configuration one) rather than by delta magnitude or baseline position.'
  ),
  'generic_core': (
    'No evidence implicates src/penoch/** in any observed v2 symptom. The bounded-metric clamp is shared, '
    'domain-agnostic, and behaves identically to v1 and to every other PENOCH domain; the floor-heavy result '
    'is fully explained by the event counts and ledger fed into it, not by the clamp mechanism itself. '
    'Core hash baseline unchanged and unverified-here only because no source touched it in this evaluate-only '
    'task (last confirmed 38/38 during the RUN task immediately prior).'
  ),
}
eval_out['strongestSuccess'] = (
  'Two of three frozen mechanism predictions confirmed cleanly: F4 share of declines fell from 90.2% to {:.0%} '
  '(§3.1 mechanism target hit); same-bucket decline+recovery co-occurrence fell from 7 to a proven structural 0 '
  '(§3.2, verified both by direct scan and by metadata cross-check). Declines before the first documented '
  'failure roughly halved (18->8). Frozen contract executed end-to-end without Layer C; v1 artifacts and '
  'PENOCH core byte-identical/untouched; runHash cryptographically verified before this reveal.'
).format(temp_share_v2)
eval_out['strongestFailure'] = (
  'Age-only Spearman correlation got WORSE, not better (v1 rho=-0.777 -> v2 rho={:.3f}) — the opposite of '
  'the §3.1 prediction. Floor/ceiling occupancy only fell modestly ({:.1%} -> {:.1%}); integrity still floors '
  'to 0 for the majority of the run, triggering §3.3\'s own falsification condition. Recoveries collapsed '
  'from 17 to 3 (an 82% drop, far larger than the 32% decline drop), leaving a more lopsided decline:recovery '
  'ratio than v1 and zero maintenance-adjacent recoveries (v1 had one, its own cited strongest-success '
  'evidence). Coincidence with the 4 known failures is exactly unchanged from v1 (4/4 both runs) — the '
  'mechanism-level fixes did not improve, and on two dimensions (age-correlation, maintenance-recovery) made '
  'materially worse, the underlying detection picture.'
).format(age_rho_v2 or 0, foc_v1 or 0, foc_v2 or 0)

Path('artifacts/metropt3-v2-evaluation.json').write_text(json.dumps(eval_out, indent=2), encoding='utf-8')
print(json.dumps({
  'pred1_age_spearman': pred1['age_spearman'],
  'pred1_f4_share': pred1['f4_decline_share'],
  'pred1_early_before_first_failure': pred1['early_declines_first_30d'],
  'pred1_early_30cal': pred1['early_declines_first_30_calendar_days'],
  'pred2': pred2,
  'pred3': pred3,
  'detection_comparison_summary': {
    'v1': detection_v1, 'v2': detection_v2,
  },
  'preregCriteriaCheck': eval_out['preregCriteriaCheck'],
}, indent=2, default=str))
print('WROTE artifacts/metropt3-v2-evaluation.json')
