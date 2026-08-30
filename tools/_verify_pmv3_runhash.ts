/** Independent post-hoc verification of artifacts/pmv3-v1-run.json's runHash. Reads only the frozen JSON. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const raw = JSON.parse(readFileSync('artifacts/pmv3-v1-run.json', 'utf8'));

const recomputed = createHash('sha256').update(
  JSON.stringify({
    params: raw.params,
    domainHash: raw.domainHash,
    coreCombined: raw.coreCombinedHash,
    machineTimelines: raw.machineTimelines.map((m: unknown) => {
      const mt = m as { machineId: string; events: unknown; timeline: unknown };
      return { machineId: mt.machineId, events: mt.events, timeline: mt.timeline };
    })
  })
).digest('hex');

console.log('stored runHash:    ', raw.runHash);
console.log('recomputed runHash:', recomputed);
console.log('MATCH:', recomputed === raw.runHash);
