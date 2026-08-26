/** VISUAL LAB — DATASET INSPECTOR. Raw data and structure only. */
import type { VariableProfile } from '../../shared/types.js';
import { state } from '../state.js';
import { badge, card, clear, el, empty, fmt, lineChart } from '../ui.js';

const ROLE_TONE: Record<VariableProfile['role'], string> = {
  identifier: 'muted',
  chronology: 'info',
  measurement: 'raw',
  condition: 'neutral',
  evaluation: 'truth',
  unmapped: 'muted'
};

export function renderInspector(host: HTMLElement, onSelectSystem: (id: string) => void): void {
  clear(host);
  const insp = state.inspection;
  if (!insp) {
    host.appendChild(empty('Select a dataset from the Datasets tab.'));
    return;
  }
  const d = insp.dataset;

  host.appendChild(
    el(
      'div',
      { class: 'view-head' },
      el(
        'div',
        {},
        el('h2', {}, d.name),
        el('p', { class: 'lede' }, d.chronologyStatus)
      ),
      el(
        'div',
        { class: 'head-badges' },
        badge(d.adapterStatus, d.adapterStatus === 'MAPPED' ? 'good' : 'muted'),
        badge(`${d.systemCount} ${d.entityLabel}s`, 'neutral'),
        badge(`chronology: ${d.chronologyUnit}`, 'info')
      )
    )
  );

  for (const note of d.notes) {
    host.appendChild(el('p', { class: 'callout' }, note));
  }

  const columns = el('div', { class: 'split' });

  // ── Systems ───────────────────────────────────────────────────────────────
  const list = el('div', { class: 'system-list' });
  for (const s of insp.systems) {
    const active = s.id === state.selectedSystemId;
    const row = el(
      'button',
      { class: `system-row${active ? ' active' : ''}`, onclick: () => onSelectSystem(s.id) },
      el('span', { class: 'system-name' }, s.label),
      el(
        'span',
        { class: 'system-meta' },
        `${s.sampleCount.toLocaleString()} samples · ${fmt(s.chronologyFrom, 0)}–${fmt(s.chronologyTo, 0)} ${d.chronologyUnit}`
      )
    );
    list.appendChild(row);
  }
  columns.appendChild(card(`${cap(d.entityLabel)}s`, null, list));

  // ── Chronology + sampling ─────────────────────────────────────────────────
  columns.appendChild(
    card(
      'Chronology & sampling',
      'raw',
      el('p', {}, insp.samplingNote),
      el('h4', { class: 'section-title' }, 'Observed gaps and irregularities'),
      insp.gaps.length === 0
        ? empty('None detected.')
        : el('ul', { class: 'gap-list' }, ...insp.gaps.slice(0, 20).map((g) => el('li', {}, g))),
      insp.gaps.length > 20 && el('p', { class: 'form-note' }, `…and ${insp.gaps.length - 20} more.`)
    )
  );
  host.appendChild(columns);

  // ── Variables ─────────────────────────────────────────────────────────────
  const evalVars = insp.variables.filter((v) => v.role === 'evaluation');
  const dataVars = insp.variables.filter((v) => v.role !== 'evaluation');

  host.appendChild(
    card(
      'Variables',
      'raw',
      el('div', { class: 'table-scroll' }, variableTable(dataVars)),
      evalVars.length > 0 &&
        el(
          'div',
          { class: 'truth-block' },
          el(
            'div',
            { class: 'truth-head' },
            el('strong', {}, 'EVALUATION ONLY — NOT AVAILABLE TO PENOCH'),
            el(
              'span',
              {},
              'These fields are held apart from every evidence path. Values are withheld here; reveal them ' +
                'from the Run tab when you are ready, and the reveal is recorded.'
            )
          ),
          variableTable(evalVars)
        )
    )
  );

  // ── Raw chart ─────────────────────────────────────────────────────────────
  const raw = state.rawSeries;
  if (state.selectedSystemId && raw) {
    host.appendChild(
      card(
        `Raw variables — ${state.selectedSystemId}`,
        'raw',
        el('p', { class: 'derivation-note' }, raw.derivationNote),
        lineChart({
          series: raw.series.map((s) => ({ name: `${s.name}`, points: s.points })),
          xLabel: raw.chronologyUnit,
          height: 260,
          normalize: true
        })
      )
    );
  } else if (state.selectedSystemId) {
    host.appendChild(card('Raw variables', 'raw', empty('Loading…')));
  } else {
    host.appendChild(
      card('Raw variables', 'raw', empty(`Select a ${d.entityLabel} to plot its raw measured values.`))
    );
  }
}

function variableTable(vars: readonly VariableProfile[]): HTMLElement {
  const table = el(
    'table',
    { class: 'data-table' },
    el(
      'thead',
      {},
      el(
        'tr',
        {},
        el('th', {}, 'Variable'),
        el('th', {}, 'Role'),
        el('th', {}, 'Type'),
        el('th', {}, 'Missing'),
        el('th', {}, 'Unique'),
        el('th', {}, 'Min'),
        el('th', {}, 'Max'),
        el('th', {}, 'Samples')
      )
    )
  );
  const body = el('tbody');
  for (const v of vars) {
    body.appendChild(
      el(
        'tr',
        { class: v.role === 'evaluation' ? 'truth-row' : '' },
        el('td', { class: 'mono' }, v.name),
        el('td', {}, badge(v.role, ROLE_TONE[v.role])),
        el('td', {}, v.type),
        el('td', {}, String(v.missing)),
        el('td', {}, v.role === 'evaluation' ? '—' : String(v.unique)),
        el('td', { class: 'mono' }, v.min === null ? '—' : fmt(v.min, 3)),
        el('td', { class: 'mono' }, v.max === null ? '—' : fmt(v.max, 3)),
        el('td', { class: 'mono small' }, v.sampleValues.length ? v.sampleValues.join(', ') : 'withheld')
      )
    );
  }
  table.appendChild(body);
  return table;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
