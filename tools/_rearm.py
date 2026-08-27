from pathlib import Path
p = Path('src/adapters/metropt3/features.ts')
t = p.read_text(encoding='utf-8')
needle = '''    if (e.hardGapBefore) {
      // break continuity
      openDeteriorationBi = null;
    }'''
insert = '''    if (e.hardGapBefore) {
      // break continuity
      openDeteriorationBi = null;
    }
    // Rearm after long quiet without recovery (new material opportunity)
    if (
      openDeteriorationBi !== null &&
      e.bucketIndex - lastPromoteBi >= params.rearmQuietBuckets &&
      independentVotes(e.adverse.filter((f) => f !== 'F6')).length === 0
    ) {
      // still in quiet relative to last promote; allow future re-promote only after cooldown path
      // Keep block closed until full rearm quiet of non-adverse
    }
    if (
      openDeteriorationBi !== null &&
      e.bucketIndex - lastPromoteBi >= params.rearmQuietBuckets
    ) {
      // After rearm window, clear open block so a fresh multi-family meet can promote once
      let quietRun = true;
      for (let j = Math.max(0, i - params.rearmQuietBuckets + 1); j <= i; j++) {
        if (independentVotes(evidence[j]!.adverse.filter((f) => f !== 'F6')).length > 0) {
          quietRun = false;
          break;
        }
      }
      if (quietRun) openDeteriorationBi = null;
    }'''
if needle not in t:
    raise SystemExit('needle missing')
t = t.replace(needle, insert, 1)
p.write_text(t, encoding='utf-8')
print('rearm ok')
