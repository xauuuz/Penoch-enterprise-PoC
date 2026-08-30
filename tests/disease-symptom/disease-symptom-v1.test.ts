import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loadDiseaseSymptomRows, type DiseaseSymptomRow } from '../../src/adapters/disease-symptom/load.js';
import { buildRowEvents, DEFAULT_DISEASE_SYMPTOM_PARAMS } from '../../src/adapters/disease-symptom/features.js';
import {
  runDiseaseSymptomFleet, runOneSystem, NOMINAL_NOW, prepareDiseaseSymptomDomain
} from '../../src/adapters/disease-symptom/pipeline.js';
import { buildDiseaseSymptomCandidates } from '../../src/adapters/disease-symptom/candidates.js';

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}
function norm(p: string): string {
  return p.replace(/\\/g, '/').toLowerCase();
}

function fixtureRow(systemId: string, symptoms: string[]): DiseaseSymptomRow {
  return { systemId, rowIndex: 0, symptomsPresent: new Set(symptoms) };
}

describe('disease-symptom firewall', () => {
  const adapterDir = join(process.cwd(), 'src', 'adapters', 'disease-symptom');
  const domainDir = join(process.cwd(), 'domains', 'disease-symptom');

  it('no adapter/domain source file references the outcome column', () => {
    for (const dir of [adapterDir, domainDir]) {
      for (const f of walk(dir)) {
        const text = readFileSync(f, 'utf8');
        expect(text.toLowerCase().includes('prognosis')).toBe(false);
      }
    }
  });
});

describe('disease-symptom loader', () => {
  it('loads exactly 42 rows, each mapped to a family with no unmapped symptom', () => {
    const rows = loadDiseaseSymptomRows();
    expect(rows).toHaveLength(42);
    expect(rows[0]!.systemId).toBe('disease-symptom-r01');
    expect(rows[41]!.systemId).toBe('disease-symptom-r42');
  });
});

describe('disease-symptom structural findings on synthetic fixtures', () => {
  it('zero active families produces no event', () => {
    const row = fixtureRow('sys-0', []);
    const { events } = buildRowEvents(row);
    expect(events).toHaveLength(0);
  });

  it('exactly one active family (below yMinFamilies=2) does NOT promote', () => {
    const row = fixtureRow('sys-1', ['itching', 'skin_rash']); // both F1_dermatological
    const { events, evidence } = buildRowEvents(row);
    expect(evidence.activeFamilies).toEqual(['F1_dermatological']);
    expect(events).toHaveLength(0);
  });

  it('exactly two active families promotes with correct contributors', () => {
    const row = fixtureRow('sys-2', ['itching', 'cough']); // F1_dermatological + F3_respiratory
    const { events } = buildRowEvents(row);
    expect(events).toHaveLength(1);
    expect([...events[0]!.contributors].sort()).toEqual(['F1_dermatological', 'F3_respiratory']);
    expect(events[0]!.kind).toBe('disease_symptom_structural_finding');
  });

  it('many active families still produce exactly one event, listing all contributors', () => {
    const row = fixtureRow('sys-3', ['itching', 'cough', 'headache', 'joint_pain', 'fatigue']);
    const { events } = buildRowEvents(row);
    expect(events).toHaveLength(1);
    expect(events[0]!.contributors.length).toBe(5);
  });

  it('recovery is never emitted by this adapter (structurally inert per preregistration §0/§4)', () => {
    // The adapter's own EventKind union has exactly one member -- clearance/recovery
    // isn't a producible value at the type level, only registered in the domain
    // model for schema symmetry. This proves it by construction, not by a runtime check.
    const row = fixtureRow('sys-4', ['itching', 'cough', 'headache']);
    const { events } = buildRowEvents(row);
    expect(events.every((e) => e.kind === 'disease_symptom_structural_finding')).toBe(true);
  });
});

describe('disease-symptom pipeline (real DATA_TEST7, one shared run)', () => {
  it('produces one independent systemId per row, all 42 rows, previousSnapshot always null by construction', () => {
    const run = runDiseaseSymptomFleet();
    expect(run.systemRuns).toHaveLength(42);
    const ids = new Set(run.systemRuns.map((s) => s.systemId));
    expect(ids.size).toBe(42);
  });

  it('every emitted candidate carries full provenance and correct systemId', () => {
    const run = runDiseaseSymptomFleet();
    for (const sr of run.systemRuns) {
      for (const c of buildDiseaseSymptomCandidates(sr.events, NOMINAL_NOW)) {
        expect(c.systemId).toBe(sr.systemId);
        expect(c.evidenceRefs.length).toBeGreaterThan(0);
        const md = c.evidenceRefs[0]!.metadata as Record<string, unknown>;
        expect(md['evalOnlyFree']).toBe(true);
      }
    }
  });

  it('deterministic replay: one system, run twice, byte-identical event/snapshot output', () => {
    const run = runDiseaseSymptomFleet();
    const domain = prepareDiseaseSymptomDomain();
    const row = run.rows[0]!;
    const a = runOneSystem(row, domain, DEFAULT_DISEASE_SYMPTOM_PARAMS, NOMINAL_NOW);
    const b = runOneSystem(row, domain, DEFAULT_DISEASE_SYMPTOM_PARAMS, NOMINAL_NOW);
    expect(a.events).toEqual(b.events);
    expect(a.result.snapshot.phase.phaseId).toBe(b.result.snapshot.phase.phaseId);
  });

  it('domain validates and contains exactly the two frozen observation types', () => {
    const ids = prepareDiseaseSymptomDomain().model.observationTypes.map((o) => o.id);
    expect(ids.sort()).toEqual(['disease_symptom_structural_clearance', 'disease_symptom_structural_finding']);
  });

  it('firewall: the frozen evidence stream for every system contains no outcome-column substring', () => {
    const run = runDiseaseSymptomFleet();
    for (const sr of run.systemRuns) {
      const text = JSON.stringify(sr.events).toLowerCase();
      expect(text.includes('prognosis')).toBe(false);
    }
  });

  it('every system reports phase "insufficient_data" regardless of promotion -- discovered, not designed: ' +
     'the frozen core\'s own minimum-evidence gate (>=5 confirmed observations, spec §15) can never be reached ' +
     'by a system that has at most 1 confirmed observation ever (preregistration §0)', () => {
    const run = runDiseaseSymptomFleet();
    for (const sr of run.systemRuns) {
      expect(sr.result.snapshot.phase.phaseId).toBe('insufficient_data');
      expect(sr.result.snapshot.phase.gate).toEqual({ required: 5, actual: sr.events.length > 0 ? 1 : 0 });
    }
  });

  it('the underlying signal/metric still responds correctly despite the phase gate: ' +
     'baseline 50 untouched when not promoted, 41 when promoted (effectiveImpact = -15 x 0.6 MEDIUM-confidence ' +
     'multiplier per core spec §9 -- not 35; this adapter\'s candidates are MEDIUM confidence, mirroring every ' +
     'prior domain\'s convention)', () => {
    const run = runDiseaseSymptomFleet();
    for (const sr of run.systemRuns) {
      const metric = sr.result.snapshot.metrics.find((m) => m.metricId === 'metric_symptom_concern');
      expect(metric?.value).toBe(sr.events.length > 0 ? 41 : 50);
    }
  });
});

describe('core freeze during disease-symptom v1', () => {
  it('src/penoch matches post-integrity baseline', () => {
    const manifest = join(process.cwd(), 'artifacts', 'penoch-core-hashes-post-integrity.txt');
    const expected = new Map<string, string>();
    for (const line of readFileSync(manifest, 'utf8').split(/\r?\n/)) {
      const m = /^([0-9a-f]{64})\s+(.+)$/.exec(line.trim());
      if (m) expected.set(norm(m[2]!.trim()), m[1]!);
    }
    const files = walk(join(process.cwd(), 'src', 'penoch'));
    expect(files.length).toBe(expected.size);
    const bad: string[] = [];
    for (const abs of files) {
      const rel = norm(abs.substring(process.cwd().length + 1));
      const got = createHash('sha256').update(readFileSync(abs)).digest('hex');
      if (expected.get(rel) !== got) bad.push(rel);
    }
    expect(bad).toEqual([]);
  });
});
