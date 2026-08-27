/** VISUAL LAB — Adaptation Contract view (controller over src/adaptation/). */
import { api, ApiFailure } from '../api.js';
import { actorOrDefault, patch, state } from '../state.js';
import { badge, card, clear, el, empty, toast } from '../ui.js';

const ROLES = [
  'IDENTITY',
  'CHRONOLOGY',
  'MEASUREMENT',
  'REGIME',
  'CONTEXT',
  'EVALUATION_ONLY',
  'FORBIDDEN',
  'UNRESOLVED'
] as const;

const STATE_ORDER = [
  'RAW',
  'PROFILED',
  'MAPPED',
  'CHARACTERIZED',
  'EVIDENCE_PROPOSED',
  'HUMAN_APPROVED',
  'ADAPTER_SPEC_READY',
  'IMPLEMENTED',
  'EVALUATED',
  'NOT_READY'
];

export async function loadAdaptation(datasetId: string): Promise<void> {
  patch({ busy: 'Loading adaptation contract…' });
  try {
    const { adaptation } = await api.adaptation(datasetId);
    patch({ adaptation, busy: null });
  } catch (err) {
    // Built-in datasets have completed experiment contracts offline — no Lab manifest.
    if (err instanceof ApiFailure && (err.code === 'NO_MANIFEST' || err.code === 'NO_CONTRACT')) {
      patch({ adaptation: null, busy: null });
      return;
    }
    patch({ busy: null, adaptation: null });
    toast(err instanceof ApiFailure ? err.message : String(err), 'error');
  }
}

export function renderAdaptation(host: HTMLElement): void {
  clear(host);
  const dsId = state.selectedDatasetId;
  if (!dsId) {
    host.appendChild(empty('Select a dataset first (Datasets tab), then open Adaptation.'));
    return;
  }

  const a = state.adaptation;
  host.appendChild(
    el(
      'div',
      { class: 'view-head' },
      el(
        'div',
        {},
        el('h2', {}, 'Adaptation Contract'),
        el(
          'p',
          { class: 'lede' },
          'Human-gated onboarding over the existing Adaptation Contract. ' +
            'The UI never invents thresholds, deltas, or domain meaning. AI proposals stay PROPOSED until approved.'
        )
      ),
      el(
        'div',
        { class: 'head-actions' },
        el('button', { class: 'btn', onclick: () => void loadAdaptation(dsId) }, 'Refresh'),
        el(
          'button',
          {
            class: 'btn primary',
            onclick: () => void ensureFresh(dsId)
          },
          a ? 'Re-seed if missing' : 'Create / load contract'
        )
      )
    )
  );

  if (!a || a.datasetId !== dsId) {
    host.appendChild(
      el(
        'p',
        { class: 'callout' },
        'No contract loaded for this dataset. Click “Create / load contract” (requires a Visual Lab manifest — user-added datasets).'
      )
    );
    return;
  }

  host.appendChild(lifecycleCard(a));
  host.appendChild(readinessCard(a));
  host.appendChild(mappingCard(a, dsId));
  if (a.profile) host.appendChild(profileCard(a));
  host.appendChild(rolesCard(a, dsId));
  host.appendChild(leakageCard(a));
  host.appendChild(approvalsCard(a, dsId));
  host.appendChild(aiCard(a));
  if (a.adapterSpec) host.appendChild(specCard(a));
}

async function ensureFresh(datasetId: string): Promise<void> {
  patch({ busy: 'Ensuring contract…' });
  try {
    const { adaptation } = await api.ensureAdaptation(datasetId, actorOrDefault());
    patch({ adaptation, busy: null });
    toast('Adaptation contract ready', 'ok');
  } catch (err) {
    patch({ busy: null });
    toast(err instanceof ApiFailure ? err.message : String(err), 'error');
  }
}


function mappingCard(a: NonNullable<typeof state.adaptation>, datasetId: string): HTMLElement {
  const kids: HTMLElement[] = [];
  kids.push(
    el(
      'p',
      { class: 'muted' },
      'Declare system identity and chronology here (not at Add Dataset). ' +
        'Saving mapping updates the Lab manifest and re-seeds the Adaptation contract. ' +
        'Variable roles are edited below separately.'
    )
  );

  const isConstant = a.contract && typeof a.contract === 'object' && (a.contract as { systemIdentity?: { mode?: string } }).systemIdentity?.mode === 'constant';
  let systemIdentity: 'column' | 'constant' = isConstant ? 'constant' : 'column';
  let systemField = '';
  let constantSystemId = datasetId;
  let timeField = '';
  let timeUnit = 'integer-sequence';
  // Prefill from contract if present
  try {
    const c = a.contract as {
      systemIdentity?: { mode?: string; systemField?: string | null; constantSystemId?: string | null };
      chronology?: { timeField?: string; kind?: string };
    };
    if (c.systemIdentity?.mode === 'constant') {
      systemIdentity = 'constant';
      constantSystemId = c.systemIdentity.constantSystemId ?? datasetId;
    } else {
      systemField = c.systemIdentity?.systemField ?? '';
    }
    timeField = c.chronology?.timeField ?? '';
    const kind = c.chronology?.kind;
    if (kind === 'timestamp-absolute') timeUnit = 'datetime';
    else if (kind === 'timestamp-relative') timeUnit = 'elapsed-numeric';
    else timeUnit = 'integer-sequence';
  } catch {
    /* ignore */
  }

  const fieldNames = a.profile?.fields.map((f) => f.name) ?? a.roles.map((r) => r.field);

  const idMode = el(
    'select',
    {
      class: 'input',
      onchange: (ev: Event) => {
        systemIdentity = (ev.target as HTMLSelectElement).value === 'constant' ? 'constant' : 'column';
      }
    },
    el('option', { value: 'column' }, 'From column'),
    el('option', { value: 'constant' }, 'Constant system id')
  ) as HTMLSelectElement;
  idMode.value = systemIdentity;

  const sysFieldSel = el('select', { class: 'input' }) as HTMLSelectElement;
  sysFieldSel.appendChild(el('option', { value: '' }, '— unresolved —'));
  for (const n of fieldNames) {
    const o = el('option', { value: n }, n) as HTMLOptionElement;
    if (n === systemField) o.selected = true;
    sysFieldSel.appendChild(o);
  }

  const constInput = el('input', {
    class: 'input mono',
    type: 'text',
    value: constantSystemId
  }) as HTMLInputElement;

  const timeSel = el('select', { class: 'input' }) as HTMLSelectElement;
  timeSel.appendChild(el('option', { value: '' }, '— unresolved —'));
  for (const n of fieldNames) {
    const o = el('option', { value: n }, n) as HTMLOptionElement;
    if (n === timeField) o.selected = true;
    timeSel.appendChild(o);
  }

  const unitSel = el(
    'select',
    { class: 'input' },
    el('option', { value: 'integer-sequence' }, 'integer-sequence'),
    el('option', { value: 'datetime' }, 'datetime'),
    el('option', { value: 'elapsed-numeric' }, 'elapsed-numeric')
  ) as HTMLSelectElement;
  unitSel.value = timeUnit;

  kids.push(
    el(
      'div',
      { class: 'field-grid' },
      el('label', { class: 'field' }, el('span', {}, 'System identity'), idMode),
      el('label', { class: 'field' }, el('span', {}, 'System field (column mode)'), sysFieldSel),
      el('label', { class: 'field' }, el('span', {}, 'Constant system id'), constInput),
      el('label', { class: 'field' }, el('span', {}, 'Chronology field'), timeSel),
      el('label', { class: 'field' }, el('span', {}, 'Chronology type'), unitSel)
    )
  );

  kids.push(
    el(
      'button',
      {
        class: 'btn primary',
        onclick: () =>
          void (async () => {
            patch({ busy: 'Saving mapping…' });
            try {
              // Derive measurements from current MEASUREMENT roles; identity/chronology from form.
              const measurements = a.roles.filter((r) => r.role === 'MEASUREMENT').map((r) => r.field);
              const conditions = a.roles.filter((r) => r.role === 'REGIME' || r.role === 'CONTEXT').map((r) => r.field);
              const evaluationOnly = a.roles.filter((r) => r.role === 'EVALUATION_ONLY').map((r) => r.field);
              const mode = idMode.value === 'constant' ? 'constant' : 'column';
              const res = await api.applyDatasetMapping(datasetId, {
                systemIdentity: mode,
                systemField: mode === 'column' ? sysFieldSel.value : '',
                constantSystemId: mode === 'constant' ? constInput.value.trim() : null,
                timeField: timeSel.value,
                timeUnit: unitSel.value,
                measurements,
                conditions,
                evaluationOnly,
                actor: actorOrDefault()
              });
              patch({ adaptation: res.adaptation, busy: null });
              const { datasets } = await api.datasets();
              patch({ datasets });
              toast(
                res.mappingComplete
                  ? `Mapping complete — contract state ${res.adaptation.state}`
                  : `Mapping saved (still incomplete: ${res.mappingBlockers.map((b) => b.code).join(', ') || 'gaps'})`,
                res.mappingComplete ? 'ok' : 'error'
              );
            } catch (err) {
              patch({ busy: null });
              toast(err instanceof ApiFailure ? err.message : String(err), 'error');
            }
          })()
      },
      'Save identity & chronology'
    )
  );

  if (a.state === 'PROFILED' || a.state === 'RAW') {
    kids.push(badge('Awaiting human mapping', 'warn'));
  }
  return card('Identity & chronology (Adaptation)', 'human', ...kids);
}

function lifecycleCard(a: NonNullable<typeof state.adaptation>): HTMLElement {
  const steps = el('div', { class: 'lifecycle-track' });
  for (const s of STATE_ORDER) {
    if (s === 'NOT_READY' && a.state !== 'NOT_READY') continue;
    const active = s === a.state;
    const past = STATE_ORDER.indexOf(s) < STATE_ORDER.indexOf(a.state) && a.state !== 'NOT_READY';
    steps.appendChild(
      el(
        'span',
        { class: `life-step${active ? ' active' : ''}${past ? ' past' : ''}${s === 'NOT_READY' ? ' not-ready' : ''}` },
        s
      )
    );
  }
  return card(
    'Contract status',
    'human',
    el('div', { class: 'status-row' }, badge(a.state, a.state === 'NOT_READY' ? 'critical' : a.adapterSpecReady ? 'good' : 'info')),
    steps
  );
}

function readinessCard(a: NonNullable<typeof state.adaptation>): HTMLElement {
  const kids: HTMLElement[] = [];
  if (a.adapterSpecReady) {
    kids.push(badge('ADAPTER_SPEC_READY', 'good'));
    kids.push(el('p', {}, 'Contract reached adapter-spec readiness. Implementation is still a separate offline step — the Lab does not generate adapters.'));
  } else {
    kids.push(badge('NOT adapter-ready', 'warn'));
    if (a.runnabilityBlocker) kids.push(el('p', {}, a.runnabilityBlocker));
  }
  if (a.canRunPENOCH) kids.push(badge('PENOCH runnable (IMPLEMENTED+)', 'good'));
  else kids.push(badge('PENOCH not runnable', 'muted'));
  if (a.validationIssues.length > 0) {
    kids.push(el('h4', {}, 'Validation issues'));
    const ul = el('ul', { class: 'issue-list' });
    for (const i of a.validationIssues) {
      ul.appendChild(el('li', {}, el('code', {}, i.code), ' — ', i.message));
    }
    kids.push(ul);
  }
  return card('Adapter readiness', 'human', ...kids);
}

function profileCard(a: NonNullable<typeof state.adaptation>): HTMLElement {
  const p = a.profile!;
  const table = el('table', { class: 'profile-table' });
  table.appendChild(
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
        el('th', {}, 'Hints')
      )
    )
  );
  const body = el('tbody');
  for (const f of p.fields) {
    const hints: string[] = [];
    if (f.candidateChronology) hints.push('chronology?');
    if (f.candidateEntityId) hints.push('system-id?');
    if (f.regimeLike) hints.push('regime-like');
    if (f.chronologyHint) hints.push(f.chronologyHint);
    body.appendChild(
      el(
        'tr',
        {},
        el('td', {}, f.name),
        el('td', {}, f.type),
        el('td', {}, f.missingPct.toFixed(1)),
        el('td', {}, String(f.unique)),
        el('td', {}, hints.join(', ') || '—')
      )
    );
  }
  table.appendChild(body);
  const warn = p.warnings.length
    ? el('ul', {}, ...p.warnings.map((w) => el('li', {}, w)))
    : el('p', { class: 'muted' }, 'No profiler warnings.');
  return card(
    `Dataset profile (${p.rowCount} rows)`,
    'raw',
    el('p', { class: 'muted' }, 'Factual profiler output only — not domain interpretation.'),
    table,
    warn
  );
}

function rolesCard(a: NonNullable<typeof state.adaptation>, datasetId: string): HTMLElement {
  const draft = new Map(a.roles.map((r) => [r.field, r.role]));
  const table = el('table', { class: 'profile-table roles-table' });
  table.appendChild(
    el(
      'thead',
      {},
      el('tr', {}, el('th', {}, 'Field'), el('th', {}, 'Role'), el('th', {}, 'Flag'))
    )
  );
  const body = el('tbody');
  const fields = a.roles.map((r) => r.field);
  // Include profile fields that might not yet be in roles
  if (a.profile) {
    for (const f of a.profile.fields) {
      if (!fields.includes(f.name)) fields.push(f.name);
    }
  }
  for (const field of fields) {
    const role = draft.get(field) ?? 'UNRESOLVED';
    const select = el('select', {
      disabled: a.approvals ? 'true' : undefined,
      onchange: (ev: Event) => {
        draft.set(field, (ev.target as HTMLSelectElement).value);
      }
    }) as HTMLSelectElement;
    for (const r of ROLES) {
      const opt = el('option', { value: r }, r) as HTMLOptionElement;
      if (r === role) opt.selected = true;
      select.appendChild(opt);
    }
    const flag =
      role === 'EVALUATION_ONLY'
        ? badge('eval-only', 'truth')
        : role === 'FORBIDDEN'
          ? badge('forbidden', 'critical')
          : role === 'UNRESOLVED'
            ? badge('unresolved', 'warn')
            : el('span', {}, '');
    body.appendChild(el('tr', {}, el('td', {}, field), el('td', {}, select), el('td', {}, flag)));
  }
  table.appendChild(body);

  const saveBtn = el(
    'button',
    {
      class: 'btn primary',
      disabled: a.approvals ? 'true' : undefined,
      onclick: () => void saveRoles(datasetId, draft)
    },
    'Save roles'
  );
  return card(
    'Variable roles',
    'human',
    el(
      'p',
      { class: 'muted' },
      'Unclassified fields default to UNRESOLVED — never MEASUREMENT. EVALUATION_ONLY / FORBIDDEN cannot become evidence.'
    ),
    table,
    a.approvals ? el('p', { class: 'callout' }, 'Roles frozen after human approval.') : saveBtn
  );
}

async function saveRoles(datasetId: string, draft: Map<string, string>): Promise<void> {
  const roles = [...draft.entries()].map(([field, role]) => ({
    field,
    role,
    rationale: role === 'UNRESOLVED' ? 'Unclassified in Lab UI; remains UNRESOLVED.' : undefined
  }));
  patch({ busy: 'Saving roles…' });
  try {
    const { adaptation } = await api.setAdaptationRoles(datasetId, roles);
    patch({ adaptation, busy: null });
    toast('Roles saved', 'ok');
  } catch (err) {
    patch({ busy: null });
    toast(err instanceof ApiFailure ? err.message : String(err), 'error');
  }
}

function leakageCard(a: NonNullable<typeof state.adaptation>): HTMLElement {
  const { evaluationOnly, forbidden, unresolved } = a.leakageFlags;
  return card(
    'Leakage visibility',
    'truth',
    factRow('EVALUATION_ONLY', evaluationOnly.join(', ') || '—', 'truth'),
    factRow('FORBIDDEN', forbidden.join(', ') || '—', 'critical'),
    factRow('UNRESOLVED', unresolved.join(', ') || '—', 'warn'),
    a.validationIssues.some((i) => i.code.includes('LEAK') || i.code.includes('FIREWALL'))
      ? el('p', { class: 'callout' }, 'Firewall validation issues present — see Adapter readiness.')
      : el('p', { class: 'muted' }, 'No firewall leakage codes in current validation.')
  );
}

function factRow(label: string, value: string, tone: string): HTMLElement {
  return el('div', { class: 'fact-row' }, badge(label, tone), el('span', {}, value));
}

function approvalsCard(a: NonNullable<typeof state.adaptation>, datasetId: string): HTMLElement {
  const kids: HTMLElement[] = [];
  kids.push(
    el(
      'p',
      {},
      'Advance one gate at a time. Nothing auto-approves. Actor: ',
      el('strong', {}, actorOrDefault())
    )
  );
  const row = el('div', { class: 'btn-row' });
  row.appendChild(stepBtn('Characterize (MAPPED→)', 'characterize', a.state === 'MAPPED', datasetId));
  row.appendChild(
    stepBtn('Propose evidence (empty ok)', 'propose-evidence', a.state === 'CHARACTERIZED', datasetId)
  );
  row.appendChild(stepBtn('Human approve (explicit)', 'approve', a.state === 'EVIDENCE_PROPOSED', datasetId));
  row.appendChild(stepBtn('Build adapter spec', 'adapter-spec', a.state === 'HUMAN_APPROVED', datasetId));
  kids.push(row);
  if (a.approvals) {
    kids.push(
      el(
        'dl',
        { class: 'ds-facts' },
        el('div', {}, el('dt', {}, 'Roles'), el('dd', {}, a.approvals.roleAssignmentsBy)),
        el('div', {}, el('dt', {}, 'Chronology'), el('dd', {}, a.approvals.chronologyBy)),
        el('div', {}, el('dt', {}, 'Evidence'), el('dd', {}, a.approvals.evidenceInterpretationBy)),
        el('div', {}, el('dt', {}, 'Firewall'), el('dd', {}, a.approvals.evaluationFirewallBy)),
        el('div', {}, el('dt', {}, 'Adapter spec'), el('dd', {}, a.approvals.adapterSpecBy)),
        el('div', {}, el('dt', {}, 'At'), el('dd', {}, a.approvals.approvedAt))
      )
    );
  } else {
    kids.push(el('p', { class: 'muted' }, 'No human approvals recorded yet.'));
  }
  return card('Human approval & gates', 'human', ...kids);
}

function stepBtn(label: string, step: string, enabled: boolean, datasetId: string): HTMLElement {
  return el(
    'button',
    {
      class: 'btn',
      disabled: enabled ? undefined : 'true',
      onclick: () => void advance(datasetId, step)
    },
    label
  );
}

async function advance(datasetId: string, step: string): Promise<void> {
  patch({ busy: `Advancing: ${step}…` });
  try {
    const { adaptation } = await api.advanceAdaptation(datasetId, step, actorOrDefault());
    patch({ adaptation, busy: null });
    toast(`Advanced: ${step} → ${adaptation.state}`, 'ok');
  } catch (err) {
    patch({ busy: null });
    toast(err instanceof ApiFailure ? err.message : String(err), 'error');
  }
}

function aiCard(a: NonNullable<typeof state.adaptation>): HTMLElement {
  if (a.aiProposals.length === 0) {
    return card('AI proposals', 'human', el('p', { class: 'muted' }, 'None attached. (No auto AI in v1 Lab UI.)'));
  }
  const list = el('ul', { class: 'issue-list' });
  for (const p of a.aiProposals) {
    list.appendChild(
      el(
        'li',
        {},
        badge(p.status, p.status === 'PROPOSED' ? 'warn' : 'good'),
        ' ',
        el('strong', {}, p.kind),
        ': ',
        p.proposal,
        el('div', { class: 'muted' }, `basis: ${p.basis}`)
      )
    );
  }
  return card('AI proposals', 'human', el('p', {}, 'Proposals never auto-apply.'), list);
}

function specCard(a: NonNullable<typeof state.adaptation>): HTMLElement {
  const s = a.adapterSpec!;
  return card(
    'Adapter specification',
    'penoch',
    el('p', {}, el('strong', {}, 'Version: '), s.adapterVersion),
    el('p', {}, el('strong', {}, 'System: '), s.systemRule),
    el('p', {}, el('strong', {}, 'Checkpoint: '), s.checkpointRule),
    el('p', {}, el('strong', {}, 'Permitted: '), s.permittedFields.join(', ') || '—'),
    el(
      'p',
      {},
      el('strong', {}, 'Forbidden/eval/unresolved: '),
      s.forbiddenOrEvaluationFields.join(', ') || '—'
    ),
    el('p', { class: 'muted' }, 'No thresholds, deltas, weights, or phase cuts are invented here.')
  );
}
