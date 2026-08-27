from pathlib import Path
import re
p = Path('src/adapters/metropt3/features.ts')
t = p.read_text(encoding='utf-8')
t = re.sub(
    r"statement:\s*F6 LPS context elevated at bucket\s*,",
    "statement: 'F6 LPS context elevated at bucket ' + String(e.bucketIndex),",
    t,
)
t = re.sub(
    r"statement:\s*Structural decline promoted at bucket\s*families=,",
    "statement: 'Structural decline promoted at bucket ' + String(e.bucketIndex) + ' families=' + used.join('+'),",
    t,
)
t = re.sub(
    r"statement:\s*Structural recovery promoted at bucket\s*families=,",
    "statement: 'Structural recovery promoted at bucket ' + String(e.bucketIndex) + ' families=' + imp.join('+'),",
    t,
)
# fix anomaly flag maps - match multiline broken forms
t = re.sub(
    r"anomalyFlags:\s*\['y_promote_decline',[\s\S]*?\],\s*\n\s*metadata:",
    "anomalyFlags: ['y_promote_decline', ...used.map((u) => 'fam_' + u)],\n        metadata:",
    t,
    count=1,
)
t = re.sub(
    r"anomalyFlags:\s*\['y_promote_recovery',[\s\S]*?\],\s*\n\s*metadata:",
    "anomalyFlags: ['y_promote_recovery', ...imp.map((u) => 'fam_' + u)],\n          metadata:",
    t,
    count=1,
)
p.write_text(t, encoding='utf-8')
lines = t.splitlines()
for n in (382, 440, 441, 474, 475):
    print(n, lines[n-1])
print('ok')
