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
  wrap.appendChild(el('p', { class: 'step-label' }, 'Step 2 of 2 — human mapping'));
  wrap.appendChild(
    el(
      'p',
      { class: 'lede' },
      `${profile.rowCount.toLocaleString()} rows, ${profile.fields.length} fields parsed from ` +
        `${profile.format.toUpperCase()}. Every role below is a human declaration. The lab infers nothing.`
    )
  );
  for (const w of profile.warnings) {
    wrap.appendChild(el('p', { class: 'form-note warn' }, w));
  }

  const nameInput = el('input', { class: 'input', type: 'text', placeholder: 'Machine Trial 01' }) as HTMLInputElement;
  const idInput = el('input', { class: 'input mono', type: 'text', placeholder: 'machine-trial-01' }) as HTMLInputElement;
  nameInput.value = mapping.name;
  idInput.value = mapping.id;
  nameInput.addEventListener('input', () => {
    mapping.name = nameInput.value;
    if (mapping.id.length === 0) {
      idInput.value = nameInput.value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64);
    }
  });
  idInput.addEventListener('input', () => {
    mapping.id = idInput.value;
  });

  const identitySel = identitySelect(mapping, rerender);
  const systemSel = fieldSelect(profile.fields, () => mapping.systemField, (v) => (mapping.systemField = v));
  const constantIdInput = el('input', {
    class: 'input mono',
    type: 'text',
    placeholder: 'battery-rw9'
  }) as HTMLInputElement;
  constantIdInput.value = mapping.constantSystemId;
  constantIdInput.addEventListener('input', () => {
    mapping.constantSystemId = constantIdInput.value;
  });
  const timeSel = fieldSelect(
    profile.fields,
    () => mapping.timeField,
    (v) => (mapping.timeField = v),
    true
  );
  const unitSel = el(
    'select',
    { class: 'input', onchange: (ev: Event) => (mapping.timeUnit = (ev.target as HTMLSelectElement).value) },
    el('option', { value: 'integer-sequence' }, 'integer-sequence (run / cycle counter)'),
    el('option', { value: 'datetime' }, 'datetime (parseable timestamp)'),
    el('option', { value: 'elapsed-numeric' }, 'elapsed-numeric (hours / days since start)')
  );

  wrap.appendChild(
    el(
      'div',
      { class: 'field-grid' },
      el('label', { class: 'field' }, el('span', {}, 'Dataset name'), nameInput),
      el('label', { class: 'field' }, el('span', {}, 'Dataset id'), idInput),
      el('label', { class: 'field' }, el('span', {}, 'System / entity identity'), identitySel),
      mapping.systemIdentity === 'constant'
        ? el('label', { class: 'field' }, el('span', {}, 'Constant system id'), constantIdInput)
        : el('label', { class: 'field' }, el('span', {}, 'System / entity id field'), systemSel),
      el('label', { class: 'field' }, el('span', {}, 'Chronology field'), timeSel),
      el('label', { class: 'field' }, el('span', {}, 'Chronology type'), unitSel)
    )
  );
  if (mapping.systemIdentity === 'constant') {
    wrap.appendChild(
      el(
        'p',
        { class: 'form-note' },
        'Every row in this file belongs to the same system or entity — no id column is required. ' +
          'The value above is stamped onto every row.'
      )
    );
  }

  wrap.appendChild(el('h4', { class: 'section-title' }, 'Column profile and role assignment'));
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
        el('th', {}, 'Missing'),
        el('th', {}, 'Unique'),
        el('th', {}, 'Min'),
        el('th', {}, 'Max'),
        el('th', {}, 'Samples'),
        el('th', {}, 'Measurement'),
        el('th', { class: 'truth-col' }, 'Evaluation only')
      )
    )
  );
  const tbody = el('tbody');
  for (const f of profile.fields) tbody.appendChild(fieldRow(f, mapping));
  table.appendChild(tbody);
  wrap.appendChild(el('div', { class: 'table-scroll' }, table));

  wrap.appendChild(
    el(
      'p',
      { class: 'callout truth' },
      'Fields marked EVALUATION ONLY are separated at ingest. They are excluded from every raw-data and ' +
        'run payload and can only be seen through an explicit reveal, which is recorded against your ' +
        'later judgments.'
    )
  );

  const status = el('p', { class: 'form-note' });
  const submit = async (): Promise<void> => {
    status.className = 'form-note';
    status.textContent = 'Creating manifest…';
    try {
      const res = await api.createDataset({
        id: idInput.value.trim(),
        name: nameInput.value.trim(),
        format: profile.format,
        sourcePath: profile.path,
        systemField: mapping.systemField,
        systemIdentity: mapping.systemIdentity,
        constantSystemId: mapping.constantSystemId.trim(),
        timeField: mapping.timeField,
        timeUnit: mapping.timeUnit,
        measurements: [...mapping.measurements],
        conditions: [...mapping.conditions],
        evaluationOnly: [...mapping.evaluationOnly],
        createdBy: actorOrDefault()
      });
      const { datasets } = await api.datasets();
      patch({ datasets });
      close();
      toast(`Dataset '${res.dataset?.name ?? idInput.value}' added with ADAPTER STATUS: UNMAPPED.`);
    } catch (err) {
      status.className = 'form-note error';
      status.textContent = err instanceof ApiFailure ? err.message : String(err);
      if (err instanceof ApiFailure && err.code === 'INVALID_MANIFEST') {
        status.textContent = 'Manifest rejected — see the issues below.';
      }
    }
  };

  wrap.appendChild(
    el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'btn ghost', onclick: rerender }, 'Back'),
      el('button', { class: 'btn primary', onclick: () => void submit() }, 'Create manifest')
    )
  );
  wrap.appendChild(status);
  body.appendChild(wrap);
}

function identitySelect(mapping: Mapping, rerender: () => void): HTMLElement {
  const sel = el(
    'select',
    {
      class: 'input',
      onchange: (ev: Event) => {
        mapping.systemIdentity = (ev.target as HTMLSelectElement).value === 'constant' ? 'constant' : 'column';
        rerender();
      }
    },
    el('option', { value: 'column' }, 'From column'),
    el('option', { value: 'constant' }, 'Constant value')
  ) as HTMLSelectElement;
  sel.value = mapping.systemIdentity;
  return sel;
}

function fieldSelect(
  fields: readonly FieldProfile[],
  get: () => string,
  set: (v: string) => void,
  chronologyHints = false
): HTMLElement {
  const sel = el('select', {
    class: 'input',
    onchange: (ev: Event) => set((ev.target as HTMLSelectElement).value)
  });
  sel.appendChild(el('option', { value: '' }, '— choose a column —'));
  for (const f of fields) {
    const suffix = chronologyHints && f.chronologyHint ? `  ·  ${f.chronologyHint}` : '';
    const opt = el('option', { value: f.name }, `${f.name}${suffix}`);
    if (f.name === get()) opt.setAttribute('selected', 'selected');
    sel.appendChild(opt);
  }
  return sel;
}

function fieldRow(f: FieldProfile, mapping: Mapping): HTMLElement {
  const measure = el('input', { type: 'checkbox', class: 'check' }) as HTMLInputElement;
  const evaluate = el('input', { type: 'checkbox', class: 'check truth-check' }) as HTMLInputElement;
  measure.addEventListener('change', () => {
    if (measure.checked) {
      mapping.measurements.add(f.name);
      mapping.evaluationOnly.delete(f.name);
      evaluate.checked = false;
    } else mapping.measurements.delete(f.name);
  });
  evaluate.addEventListener('change', () => {
    if (evaluate.checked) {
      mapping.evaluationOnly.add(f.name);
      mapping.measurements.delete(f.name);
      measure.checked = false;
    } else mapping.evaluationOnly.delete(f.name);
  });
  return el(
    'tr',
    {},
    el('td', { class: 'mono' }, f.name, f.potentialChronology ? badge('chronology?', 'info') : null),
    el('td', {}, f.type),
    el('td', {}, `${f.missing} (${f.missingPct}%)`),
    el('td', {}, String(f.unique)),
    el('td', { class: 'mono' }, f.min === null ? '—' : String(f.min)),
    el('td', { class: 'mono' }, f.max === null ? '—' : String(f.max)),
    el('td', { class: 'mono small' }, f.sampleValues.slice(0, 3).join(', ')),
    el('td', { class: 'center' }, measure),
    el('td', { class: 'center truth-col' }, evaluate)
  );
}
