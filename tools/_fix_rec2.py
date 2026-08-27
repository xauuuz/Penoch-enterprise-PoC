from pathlib import Path
p = Path('src/adapters/metropt3/features.ts')
t = p.read_text(encoding='utf-8')
old = '''    if (openDeteriorationBi !== null && e.bucketIndex - openDeteriorationBi <= params.recoverLookbackBuckets) {'''
new = '''    // While deterioration block is open, recovery remains eligible (lookback applies only after block cleared).
    if (openDeteriorationBi !== null) {'''
if old not in t:
    raise SystemExit('recovery if not found')
t = t.replace(old, new, 1)
# Document correctness repair in comment at top of buildMetroEvents
p.write_text(t, encoding='utf-8')
print('recovery lookback fixed')
