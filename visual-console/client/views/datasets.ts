/** VISUAL LAB — DATASETS view + Add Dataset workflow. */
import type { DatasetSummary, FieldProfile, FileProfile } from '../../shared/types.js';
import { api, ApiFailure } from '../api.js';
import { actorOrDefault, patch, state } from '../state.js';
import { badge, card, clear, el, empty, toast } from '../ui.js';

export function renderDatasets(host: HTMLElement, onOpen: (id: string) => void): void {
  clear(host);

  host.appendChild(
    el(
      'div',
      { class: 'view-head' },
      el(
        'div',
        {},
        el('h2', {}, 'Datasets'),
        el(
          'p',
          { class: 'lede' },
          'Datasets available on this machine. A dataset must have an assigned adapter and domain model ' +
            'before PENOCH can run against it — ingestion alone never grants that.'
        )
      ),
      el('button', { class: 'btn primary', onclick: () => openAddDialog() }, '+ Add Dataset')
    )
  );

  if (state.datasets.length === 0) {
    host.appendChild(empty('No datasets found. Check that DATA_TEST / DATA_TEST2 / artifacts are present.'));
    return;
  }

  const grid = el('div', { class: 'dataset-grid' });
  for (const d of state.datasets) grid.appendChild(datasetCard(d, onOpen));
  host.appendChild(grid);
}

function datasetCard(d: DatasetSummary, onOpen: (id: string) => void): HTMLElement {
  const mapped = d.adapterStatus === 'MAPPED';
  const node = el(
    'article',
    { class: `ds-card${mapped ? '' : ' unmapped'}`, tabindex: '0', role: 'button' },
    el(
      'header',
      {},
      el('h3', {}, d.name),
      badge(d.adapterStatus, mapped ? 'good' : 'muted')
    ),
    el(
      'dl',
      { class: 'ds-facts' },
      fact('Format', d.format),
      fact('Origin', d.origin),
      fact(`${cap(d.entityLabel)}s`, String(d.systemCount)),
      fact('Chronology', d.chronologyUnit),
      fact(
        'Range',
        d.chronologyRange ? `${round(d.chronologyRange.from)} – ${round(d.chronologyRange.to)}` : '—'
      ),
      fact('Adapter', d.adapterId ?? 'none')
    ),
    el('p', { class: 'ds-chron' }, d.chronologyStatus),
    d.pipelines.length > 0 &&
      el(
        'div',
        { class: 'pill-row' },
        ...d.pipelines.map((p) => el('span', { class: 'pill' }, p.label))
      ),
    el(
      'div',
      { class: 'ds-foot' },
      d.evaluationAvailable
        ? badge(`evaluation: ${d.evaluationFields.join(', ')}`, 'truth')
        : badge('no evaluation data', 'muted'),
      el('code', { class: 'path' }, d.sourcePath)
    )
  );
  const open = (): void => onOpen(d.id);
  node.addEventListener('click', open);
  node.addEventListener('keydown', (ev) => {
    if ((ev as KeyboardEvent).key === 'Enter') open();
  });
  return node;
}

function fact(k: string, v: string): HTMLElement {
  return el('div', {}, el('dt', {}, k), el('dd', {}, v));
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function round(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

// ── Add Dataset ─────────────────────────────────────────────────────────────

interface Mapping {
  name: string;
  id: string;
  systemIdentity: 'column' | 'constant';
  systemField: string;
  constantSystemId: string;
  timeField: string;
  timeUnit: string;
  measurements: Set<string>;
  conditions: Set<string>;
  evaluationOnly: Set<string>;
}

export function openAddDialog(): void {
  const dialog = el('div', { class: 'modal-backdrop' });
  const body = el('div', { class: 'modal wide' });
  dialog.appendChild(body);
  document.body.appendChild(dialog);

  const close = (): void => dialog.remove();
  dialog.addEventListener('click', (ev) => {
    if (ev.target === dialog) close();
  });

  let profile: FileProfile | null = null;
  const mapping: Mapping = {
    name: '',
    id: '',
    systemIdentity: 'column',
    systemField: '',
    constantSystemId: '',
    timeField: '',
    timeUnit: 'integer-sequence',
    measurements: new Set(),
    conditions: new Set(),
    evaluationOnly: new Set()
  };

  const render = (): void => {
    clear(body);
    body.appendChild(
      el(
        'div',
        { class: 'modal-head' },
        el('h2', {}, 'Add Dataset'),
        el('button', { class: 'btn ghost', onclick: close }, 'Close')
      )
    );

    if (!profile) {
      renderStep1(body, (p) => {
        profile = p;
        const guessTime = p.fields.find((f) => f.potentialChronology);
        if (guessTime) mapping.timeField = '';
        render();
      });
      return;
    }
    renderStep2(body, profile, mapping, close, render);
  };

  render();
}

function renderStep1(body: HTMLElement, onProfiled: (p: FileProfile) => void): void {
  const input = el('input', {
    class: 'input mono',
    type: 'text',
    placeholder: 'DATA_TEST/my-machine-trial.csv  (or an absolute path)',
    spellcheck: 'false'
  }) as HTMLInputElement;
  const status = el('p', { class: 'form-note' });

  const run = async (): Promise<void> => {
    status.textContent = 'Profiling…';
    status.className = 'form-note';
    try {
      onProfiled(await api.profileFile(input.value));
    } catch (err) {
      status.textContent = err instanceof ApiFailure ? err.message : String(err);
      status.className = 'form-note error';
    }
  };

  body.appendChild(
    el(
      'div',
      { class: 'modal-body' },
      el('p', { class: 'step-label' }, 'Step 1 of 2 — select a local file'),
      el(
        'p',
        { class: 'lede' },
        'Point the lab at a CSV or JSON file already on this machine. Nothing is copied or uploaded; ' +
          'the manifest stores the path.'
      ),
      el('label', { class: 'field' }, el('span', {}, 'File path'), input),
      el('div', { class: 'modal-actions' }, el('button', { class: 'btn primary', onclick: () => void run() }, 'Profile file')),
      status,
      el(
        'p',
        { class: 'form-note' },
        'v1 supports .csv, .tsv, .txt (delimited) and .json. MATLAB .mat is not offered here — the two ' +
          'built-in .mat datasets are read by purpose-written adapters.'
      )
    )
  );
  input.focus();
}

function renderStep2(
  body: HTMLElement,
  profile: FileProfile,
  mapping: Mapping,
  close: () => void,
  rerender: () => void
): void {
  const wrap = el('div', { class: 'modal-body' });
  wrap.appendChild(el('p', { class: 'step-label' }, 'Step 2 of 2 — provisional ingest'));
  wrap.appendChild(
    el(
      'p',
      { class: 'lede' },
      `${profile.rowCount.toLocaleString()} rows, ${profile.fields.length} fields parsed from ` +
        `${profile.format.toUpperCase()}. Mapping is NOT required here — open the Adaptation tab after ingest ` +
        'to declare identity, chronology, and variable roles. Unclassified fields stay UNRESOLVED.'
    )
  );
  for (const w of profile.warnings) {
    wrap.appendChild(el('p', { class: 'form-note warn' }, w));
  }

  const nameInput = el('input', { class: 'input', type: 'text', placeholder: 'Unseen Trial 01' }) as HTMLInputElement;
  const idInput = el('input', { class: 'input mono', type: 'text', placeholder: 'unseen-trial-01' }) as HTMLInputElement;
  // Default name/id from file path
  if (!mapping.name) {
    const base = profile.path.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
    mapping.name = base || 'provisional-dataset';
    mapping.id = mapping.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
  }
  nameInput.value = mapping.name;
  idInput.value = mapping.id;
  nameInput.addEventListener('input', () => {
    mapping.name = nameInput.value;
    idInput.value = nameInput.value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    mapping.id = idInput.value;
  });
  idInput.addEventListener('input', () => {
    mapping.id = idInput.value;
  });

  wrap.appendChild(
    el(
      'div',
      { class: 'field-grid' },
      el('label', { class: 'field' }, el('span', {}, 'Dataset name'), nameInput),
      el('label', { class: 'field' }, el('span', {}, 'Dataset id'), idInput)
    )
  );

  wrap.appendChild(el('h4', { class: 'section-title' }, 'Profiled fields (all UNRESOLVED until Adaptation)'));
  const table = el(
    'table',
    { class: 'data-table profile-table' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', {}, 'Field'),
        el('th', {}, 'Type'),
        el('th', {}, 'Missing %'),
        el('th', {}, 'Unique'),
        el('th', {}, 'Hints'),
        el('th', {}, 'Ingest role')
      )
    )
  );
  const tbody = el('tbody');
  for (const f of profile.fields) {
    const hints: string[] = [];
    if (f.potentialChronology) hints.push('chronology?');
    if (f.chronologyHint) hints.push(f.chronologyHint);
    tbody.appendChild(
      el(
        'tr',
        {},
        el('td', {}, f.name),
        el('td', {}, f.type),
        el('td', {}, f.missingPct.toFixed(1)),
        el('td', {}, String(f.unique)),
        el('td', {}, hints.join(', ') || '—'),
        el('td', {}, badge('UNRESOLVED', 'warn'))
      )
    );
  }
  table.appendChild(tbody);
  wrap.appendChild(el('div', { class: 'table-scroll' }, table));

  wrap.appendChild(
    el(
      'p',
      { class: 'callout' },
      'Provisional datasets open immediately but cannot run PENOCH until Adaptation mapping and ' +
        'an implemented adapter exist. Missing identity/chronology are readiness blockers, not upload errors.'
    )
  );

  const status = el('p', { class: 'form-note' });
  const submit = async (): Promise<void> => {
    status.className = 'form-note';
    status.textContent = 'Creating provisional dataset…';
    try {
      const res = await api.createDataset({
        id: idInput.value.trim(),
        name: nameInput.value.trim(),
        format: profile.format,
        sourcePath: profile.path,
        provisional: true,
        createdBy: actorOrDefault()
      });
      const { datasets } = await api.datasets();
      patch({
        datasets,
        adaptation: res.adaptation ?? null,
        selectedDatasetId: res.dataset?.id ?? idInput.value.trim(),
        tab: 'adaptation'
      });
      if (res.adaptation) {
        /* already set */
      }
      close();
      toast(
        `Provisional dataset '${res.dataset?.name ?? idInput.value}' ingested — map it in Adaptation (NOT_READY for PENOCH).`,
        'ok'
      );
      // Load inspection so dataset is open
      const id = res.dataset?.id ?? idInput.value.trim();
      try {
        const inspection = await api.inspect(id);
        patch({ inspection, selectedDatasetId: id });
      } catch {
        /* still listed */
      }
    } catch (err) {
      status.className = 'form-note error';
      status.textContent = err instanceof ApiFailure ? err.message : String(err);
    }
  };

  wrap.appendChild(
    el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'btn ghost', onclick: rerender }, 'Back'),
      el('button', { class: 'btn primary', onclick: () => void submit() }, 'Ingest provisionally')
    )
  );
  wrap.appendChild(status);
  body.appendChild(wrap);
  void rerender; // keep signature stable
}



