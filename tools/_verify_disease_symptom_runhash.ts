/** Independent post-hoc verification of artifacts/disease-symptom-v1-run.json's runHash. Reads only the frozen JSON. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const raw = JSON.parse(readFileSync('artifacts/disease-symptom-v1-run.json', 'utf8'));

const recomputed = createHash('sha256').update(
  JSON.stringify({
    params: raw.params,
    domainHash: raw.domainHash,
    coreCombined: raw.coreCombinedHash,
    systemRecords: raw.systemRecords
  })
).digest('hex');

console.log('stored runHash:    ', raw.runHash);
console.log('recomputed runHash:', recomputed);
console.log('MATCH:', recomputed === raw.runHash);
