/** VISUAL LAB — PENOCH RUN VIEW: state, timeline, evidence, human review. */
import type {
  EvidenceJudgment,
  LabCheckpoint,
  LabMaterialChange,
  LabObservation,
  LabRun
} from '../../shared/types.js';
import { api, ApiFailure } from '../api.js';
import { actorOrDefault, notify, patch, state } from '../state.js';
import {
  ChartMarker,
  ChartSeries,
  MARKER_STYLE,
  SERIES_COLORS,
  badge,
  boundedBar,
  card,
  clear,
  details,
  el,
  empty,
  fmt,
  kv,
  lineChart,
  signed,
  toast,
  toneForDirection,
  toneForSeverity
} from '../ui.js';

export interface RunHandlers {
  selectSystem(id: string): void;
  selectPipeline(id: string): void;
  execute(mode: 'BENCHMARK' | 'HUMAN'): void;
  selectCheckpoint(index: number): void;
  reveal(): void;
  reviewObservation(observationId: string, judgment: EvidenceJudgment, notes: string): void;
  openDecision(checkpointIndex: number, candidateId: string): void;
}

export function renderRun(host: HTMLElement, h: RunHandlers): void {
  clear(host);
  const insp = state.inspection;
  if (!insp) {
    host.appendChild(empty('Select a dataset from the Datasets tab.'));
    return;
  }
  const d = insp.dataset;

  host.appendChild(renderControls(insp.dataset.entityLabel, h));

  if (d.adapterStatus === 'UNMAPPED') {
    host.appendChild(
      el(
        'div',
        { class: 'refusal' },
        el('h3', {}, 'ADAPTER STATUS: UNMAPPED — PENOCH will not run'),
        el('p', {}, d.notes[0] ?? ''),
        el(
          'p',
          {},
          'You can still inspect this dataset, chart its raw variables and review its structure from the ' +
            'Inspector tab.'
        )
      )
    );
    return;
  }

  const run = state.run;
  if (!run) {
    host.appendChild(
      empty(`Choose a ${d.entityLabel} and a pipeline, then run PENOCH to see structural state over time.`)
    );
    return;
  }

  const cp = run.checkpoints[state.selectedCheckpoint];
  if (!cp) {
    host.appendChild(empty('This run produced no checkpoints.'));
    return;
  }

  host.appendChild(renderRunHeader(run));
  host.appendChild(renderTimeline(run, h));
  host.appendChild(renderStateRow(run, cp));
  host.appendChild(renderEvidence(run, cp, h));
  host.appendChild(renderDecisions(run, cp, h));
  host.appendChild(renderGroundTruth(h));
}

// ── Controls ────────────────────────────────────────────────────────────────

function renderControls(entityLabel: string, h: RunHandlers): HTMLElement {
  const insp = state.inspection!;
  const d = insp.dataset;

  const systemSel = el('select', {
    class: 'input',
    onchange: (ev: Event) => h.selectSystem((ev.target as HTMLSelectElement).value)
  });
  systemSel.appendChild(el('option', { value: '' }, `— choose ${entityLabel} —`));
  for (const s of insp.systems) {
    const opt = el('option', { value: s.id }, s.label);
    if (s.id === state.selectedSystemId) opt.setAttribute('selected', 'selected');
    systemSel.appendChild(opt);
  }

  const pipeSel = el('select', {
    class: 'input',
    onchange: (ev: Event) => h.selectPipeline((ev.target as HTMLSelectElement).value)
  });
  if (d.pipelines.length === 0) pipeSel.appendChild(el('option', { value: '' }, 'no pipeline available'));
  for (const p of d.pipelines) {
    const opt = el('option', { value: p.id, title: p.description }, p.label);
    if (p.id === state.selectedPipelineId) opt.setAttribute('selected', 'selected');
    pipeSel.appendChild(opt);
  }

  const ready = state.humanReadiness;
  const canRun = state.selectedSystemId !== null && state.selectedPipelineId !== null;
  const humanBtn = el(
    'button',
    {
      class: 'btn human',
      onclick: () => h.execute('HUMAN'),
      ...(ready?.available && canRun ? {} : { disabled: 'disabled' })
    },
    'Run Human-Reviewed'
  );

  const modeNote =
    ready === null
      ? 'Select a system and pipeline to see Human-Run readiness.'
      : ready.available
        ? `HUMAN-RUN MODE READY — all ${ready.totalObservations} candidate observations judged ` +
          `(${ready.confirmed} confirm, ${ready.rejected} reject, ${ready.unsure} unsure).`
        : `HUMAN-RUN MODE DISABLED — ${ready.reason ?? 'unavailable'}`;

  return el(
    'div',
    { class: 'control-bar' },
    el('label', { class: 'field inline' }, el('span', {}, cap(entityLabel)), systemSel),
    el('label', { class: 'field inline' }, el('span', {}, 'Pipeline'), pipeSel),
    el(
      'div',
      { class: 'control-actions' },
      el(
        'button',
        {
          class: 'btn primary',
          onclick: () => h.execute('BENCHMARK'),
          ...(canRun ? {} : { disabled: 'disabled' })
        },
        state.busy === 'run' ? 'Running…' : 'Run PENOCH'
      ),
      humanBtn
    ),
    el(
      'p',
      { class: `mode-note${ready?.available ? ' ok' : ''}` },
      el('strong', {}, state.run?.mode === 'HUMAN' ? 'HUMAN-RUN' : 'OBSERVE MODE'),
      ' · ',
      state.run?.mode === 'HUMAN'
        ? 'This is a separate human-reviewed run. The benchmark result is untouched.'
        : 'Review is recorded only. The benchmark result never changes.',
      ' · ',
      modeNote
    )
  );
}

function renderRunHeader(run: LabRun): HTMLElement {
  return el(
    'div',
    { class: 'run-header' },
    el(
      'div',
      { class: 'run-title' },
      badge(run.mode === 'HUMAN' ? 'HUMAN RUN' : 'BENCHMARK', run.mode === 'HUMAN' ? 'human' : 'penoch'),
      el('strong', {}, run.systemId),
      el('span', { class: 'muted-text' }, `· ${run.pipelineLabel} · ${run.checkpoints.length} checkpoints`)
    ),
    el(
      'div',
      { class: 'run-provenance' },
      kv('engine', run.engineVersion, true),
      kv('domain', `${run.domainId}@${run.domainModelVersion}`, true),
      kv('domain hash', run.domainModelHash, true),
      kv('adapter', run.adapterVersion, true)
    ),
    run.policyNote && el('p', { class: 'callout' }, `Adapter policy: ${run.policyNote}`),
    run.humanRunNote && el('p', { class: 'callout human' }, run.humanRunNote)
  );
}

// ── Timeline ────────────────────────────────────────────────────────────────

/** Which series/marker classes are hidden. Scoped to the current run and reset when it changes. */
let hiddenSeries = new Set<string>();
let hiddenMarkerKinds = new Set<ChartMarker['kind']>();
let filterScopeKey: string | null = null;

function ensureFilterScope(runKey: string): void {
  if (filterScopeKey !== runKey) {
    hiddenSeries = new Set();
    hiddenMarkerKinds = new Set();
    filterScopeKey = runKey;
  }
}

const MARKER_LABELS: Record<ChartMarker['kind'], string> = {
  change: 'Material changes',
  decision: 'Decisions',
  phase: 'Phase changes',
  direction: 'Direction changes',
  evidence: 'Evidence'
};

function renderTimeline(run: LabRun, h: RunHandlers): HTMLElement {
  ensureFilterScope(run.runKey);

  const allSeries: ChartSeries[] = [];
  run.metricDefs.forEach((def, i) => {
    allSeries.push({
      name: `${def.label} (metric)`,
      color: SERIES_COLORS[i % SERIES_COLORS.length],
      points: run.checkpoints.map((cp) => ({
        x: cp.chronology,
        y: cp.metrics.find((m) => m.id === def.id)?.value ?? 0
      }))
    });
  });
  run.signalDefs.forEach((def, i) => {
    allSeries.push({
      name: def.label,
      color: SERIES_COLORS[(run.metricDefs.length + i) % SERIES_COLORS.length],
      dashed: true,
      points: run.checkpoints.map((cp) => ({
        x: cp.chronology,
        y: cp.signals.find((s) => s.id === def.id)?.value ?? 0
      }))
    });
  });
  const series = allSeries.filter((s) => !hiddenSeries.has(s.name));

  const allMarkers: ChartMarker[] = [];
  let prevPhase: string | null = null;
  let prevDirection: string | null = null;
  for (const cp of run.checkpoints) {
    for (const c of cp.materialChanges) {
      allMarkers.push({ x: cp.chronology, kind: 'change', label: `[${c.severity}] ${c.label}` });
    }
    for (const dc of cp.decisionCandidates) {
      allMarkers.push({ x: cp.chronology, kind: 'decision', label: `Decision candidate: ${dc.proposedQuestion}` });
    }
    if (prevPhase !== null && cp.phase.id !== prevPhase) {
      allMarkers.push({ x: cp.chronology, kind: 'phase', label: `Phase ${prevPhase} → ${cp.phase.id}` });
    }
    if (prevDirection !== null && cp.direction.value !== prevDirection) {
      allMarkers.push({
        x: cp.chronology,
        kind: 'direction',
        label: `Direction ${prevDirection} → ${cp.direction.value}`
      });
    }
    if (cp.newObservationIds.length > 0) {
      allMarkers.push({
        x: cp.chronology,
        kind: 'evidence',
        label: `${cp.newObservationIds.length} new evidence observation(s)`
      });
    }
    prevPhase = cp.phase.id;
    prevDirection = cp.direction.value;
  }
  const presentMarkerKinds = [...new Set(allMarkers.map((m) => m.kind))];
  const markers = allMarkers.filter((m) => !hiddenMarkerKinds.has(m.kind));

  const selected = run.checkpoints[state.selectedCheckpoint]?.chronology ?? null;

  return card(
    'Timeline',
    'penoch',
    el(
      'p',
      { class: 'derivation-note' },
      `Signals (dashed) and metrics (solid) at every checkpoint, with material changes ▲, decision ` +
        `candidates ◆, phase transitions ●, direction changes │ and new evidence ×. Click the chart, use the ` +
        `toggles below to focus on specific series or markers, or step through checkpoints beneath it.`
    ),
    renderChartControls(allSeries, presentMarkerKinds),
    lineChart({
      series,
      markers,
      xLabel: run.chronologyUnit,
      height: 300,
      selectedX: selected,
      showLegend: false,
      onSelect: (x) => {
        const idx = run.checkpoints.findIndex((cp) => cp.chronology === x);
        if (idx >= 0) h.selectCheckpoint(idx);
      }
    }),
    renderCheckpointNav(run, h)
  );
}

function renderChartControls(allSeries: ChartSeries[], markerKinds: readonly ChartMarker['kind'][]): HTMLElement {
  const seriesRow = el(
    'div',
    { class: 'legend legend-interactive' },
    ...allSeries.map((s) => {
      const off = hiddenSeries.has(s.name);
      return el(
        'button',
        {
          class: `legend-item toggle${off ? ' off' : ''}`,
          type: 'button',
          title: off ? `Show ${s.name}` : `Hide ${s.name}`,
          onclick: () => {
            if (off) hiddenSeries.delete(s.name);
            else hiddenSeries.add(s.name);
            notify();
          }
        },
        el('i', { class: 'swatch', style: `background:${s.color}` }),
        s.name
      );
    })
  );

  if (markerKinds.length === 0) return el('div', { class: 'chart-controls' }, seriesRow);

  const markerRow = el(
    'div',
    { class: 'legend legend-interactive' },
    ...markerKinds.map((k) => {
      const off = hiddenMarkerKinds.has(k);
      const style = MARKER_STYLE[k];
      return el(
        'button',
        {
          class: `legend-item toggle${off ? ' off' : ''}`,
          type: 'button',
          title: off ? `Show ${MARKER_LABELS[k]}` : `Hide ${MARKER_LABELS[k]}`,
          onclick: () => {
            if (off) hiddenMarkerKinds.delete(k);
            else hiddenMarkerKinds.add(k);
            notify();
          }
        },
        el('span', { class: 'marker-glyph-chip', style: `color:${style.color}` }, style.glyph),
        MARKER_LABELS[k]
      );
    })
  );

  return el('div', { class: 'chart-controls' }, seriesRow, markerRow);
}

function renderCheckpointNav(run: LabRun, h: RunHandlers): HTMLElement {
  const idx = state.selectedCheckpoint;
  const cp = run.checkpoints[idx]!;
  const canPrev = idx > 0;
  const canNext = idx < run.checkpoints.length - 1;

  const jump = el('select', {
    class: 'input small',
    onchange: (ev: Event) => h.selectCheckpoint(Number((ev.target as HTMLSelectElement).value))
  });
  run.checkpoints.forEach((c, i) => {
    const flag = c.decisionCandidates.length > 0 ? ' · decision' : c.materialChanges.length > 0 ? ' · change' : '';
    const opt = el('option', { value: String(i) }, `${run.chronologyUnit} ${c.chronology}${flag}`);
    if (i === idx) opt.setAttribute('selected', 'selected');
    jump.appendChild(opt);
  });

  return el(
    'div',
    { class: 'cp-nav' },
    el(
      'button',
      {
        class: 'btn ghost',
        type: 'button',
        onclick: () => h.selectCheckpoint(idx - 1),
        ...(canPrev ? {} : { disabled: 'disabled' })
      },
      '← Previous'
    ),
    el(
      'div',
      { class: 'cp-nav-current' },
      el('span', { class: 'cp-nav-label' }, cap(run.chronologyUnit)),
      el('strong', {}, String(cp.chronology)),
      cp.decisionCandidates.length > 0 ? badge('decision', 'penoch') : null,
      cp.decisionCandidates.length === 0 && cp.materialChanges.length > 0
        ? badge(cp.materialChanges[0]!.severity, toneForSeverity(cp.materialChanges[0]!.severity))
        : null
    ),
    el(
      'button',
      {
        class: 'btn ghost',
        type: 'button',
        onclick: () => h.selectCheckpoint(idx + 1),
        ...(canNext ? {} : { disabled: 'disabled' })
      },
      'Next →'
    ),
    jump
  );
}

// ── Structural state ────────────────────────────────────────────────────────

function renderStateRow(run: LabRun, cp: LabCheckpoint): HTMLElement {
  const wrap = el('div', { class: 'state-grid' });

  wrap.appendChild(
    card(
      `Structural state — ${run.chronologyUnit} ${cp.chronology}`,
      'penoch',
      el(
        'div',
        { class: 'state-headline' },
        el(
          'div',
          { class: 'headline-item' },
          el('span', { class: 'headline-k' }, 'Phase'),
          el('span', { class: 'headline-v' }, cp.phase.label),
          badge(`confidence ${cp.phase.confidence}`, cp.phase.confidence === 'NONE' ? 'muted' : 'info')
        ),
        el(
          'div',
          { class: 'headline-item' },
          el('span', { class: 'headline-k' }, 'Direction of travel'),
          el('span', { class: 'headline-v' }, cp.direction.value.replace(/_/g, ' ')),
          badge(cp.direction.compatible ? 'comparable' : 'not comparable', toneForDirection(cp.direction.value))
        )
      ),
      cp.phase.gate &&
        el(
          'p',
          { class: 'form-note' },
          `Evidence gate: ${cp.phase.gate.actual} of ${cp.phase.gate.required} required confirmed ` +
            `observations${cp.phase.gate.actual < cp.phase.gate.required ? ' — below the gate, so no phase is claimed.' : '.'}`
        ),
      el(
        'div',
        { class: 'direction-summary' },
        el('h4', {}, `Direction: ${directionLabel(cp)}`),
        el('p', {}, directionSummary(run, cp))
      ),
      details(
        'Technical reasoning ▸',
        el('p', { class: 'explanation mono small' }, cp.direction.explanation),
        cp.direction.incompatibilityReasons.length > 0 &&
          el('p', { class: 'form-note warn' }, `Not comparable: ${cp.direction.incompatibilityReasons.join('; ')}`),
        el('p', { class: 'form-note mono small' }, `Direction policy: ${cp.direction.policy}`)
      ),
      el('p', { class: 'form-note' }, `Snapshot ${cp.snapshotId} · ${cp.confirmedObservationCount} confirmed observations entered the engine.`)
    )
  );

  wrap.appendChild(
    card(
      'Metrics',
      'penoch',
      cp.metrics.length === 0
        ? empty('No metrics defined.')
        : el(
            'div',
            { class: 'meter-list' },
            ...cp.metrics.map((m) =>
              el(
                'div',
                { class: 'meter' },
                el(
                  'div',
                  { class: 'meter-head' },
                  el('span', {}, m.label),
                  el('span', { class: 'mono' }, fmt(m.value)),
                  el(
                    'span',
                    { class: `delta ${deltaTone(m.deltaFromPrevious)}` },
                    signed(m.deltaFromPrevious)
                  )
                ),
                boundedBar(m.value, m.minimum, m.maximum, 'penoch')
              )
            )
          )
    )
  );

  wrap.appendChild(
    card(
      'Signals',
      'penoch',
      el(
        'div',
        { class: 'meter-list' },
        ...cp.signals.map((s) =>
          el(
            'div',
            { class: 'meter' },
            el(
              'div',
              { class: 'meter-head' },
              el('span', {}, s.label),
              el('span', { class: 'mono' }, fmt(s.value)),
              el('span', { class: `delta ${deltaTone(s.deltaFromPrevious)}` }, signed(s.deltaFromPrevious)),
              s.clamped ? badge('clamped', 'warn') : null
            ),
            boundedBar(s.value, s.minimum, s.maximum, 'penoch'),
            el(
              'div',
              { class: 'meter-foot' },
              `baseline ${fmt(s.baseline)} · from baseline ${signed(s.deltaFromBaseline)} · bounds [${fmt(s.minimum)}, ${fmt(s.maximum)}]`
            )
          )
        )
      )
    )
  );

  const changes = card(
    'Material changes',
    'penoch',
    cp.materialChanges.length === 0
      ? empty('None at this checkpoint.')
      : el(
          'ul',
          { class: 'change-list' },
          ...cp.materialChanges.map((c) => renderMaterialChange(run, cp, c))
        )
  );
  wrap.appendChild(changes);
  return wrap;
}

function renderMaterialChange(run: LabRun, cp: LabCheckpoint, c: LabMaterialChange): HTMLElement {
  const transition = transitionFor(run, cp, c);
  const ruleId = ruleIdFrom(c.explanation);
  const provenance = provenanceFrom(c.explanation);
  const experimental = isExperimental(c.explanation);

  return el(
    'li',
    {},
    el('div', { class: 'change-head' }, badge(c.severity, toneForSeverity(c.severity)), el('strong', {}, c.label)),
    transition &&
      el(
        'div',
        { class: 'change-transition' },
        el('span', { class: 'mono' }, transition.before),
        el('span', { class: 'arrow' }, '→'),
        el('span', { class: 'mono' }, transition.after)
      ),
    el(
      'p',
      { class: 'change-meta' },
      `${c.severity} · Supported by ${c.supportingObservationIds.length} observation(s)` +
        (experimental ? ' · Experimental rule' : '')
    ),
    details(
      'Technical details ▸',
      kv('Change kind', c.type, true),
      ruleId && kv('Rule', ruleId, true),
      provenance && kv('Threshold provenance', provenance, true),
      kv('Domain', `${run.domainId}@${run.domainModelVersion}`, true),
      c.affectedSignals.length > 0 && kv('Affected signals', c.affectedSignals.join(', '), true),
      c.affectedMetrics.length > 0 && kv('Affected metrics', c.affectedMetrics.join(', '), true),
      c.supportingObservationIds.length > 0 &&
        el(
          'p',
          { class: 'form-note mono small' },
          `Supporting observations: ${c.supportingObservationIds.join(', ')}`
        ),
      el('p', { class: 'form-note mono small' }, c.explanation)
    )
  );
}

/** Human-facing direction label: "Improving", "Stable", "Unknown", etc. */
function directionLabel(cp: LabCheckpoint): string {
  const words = cp.direction.value.toLowerCase().split('_');
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** Strips a leading domain tag such as "[ALGAE] " from a signal/metric label. */
function cleanLabel(label: string): string {
  return label.replace(/^\[[^\]]+\]\s*/, '');
}

/**
 * Plain-language paraphrase of movement since the previous checkpoint, built only
 * from deltas already computed by the engine (LabSignalState/LabMetricState.deltaFromPrevious).
 * No new reasoning: it reports what moved and in which direction, nothing more.
 */
function directionSummary(run: LabRun, cp: LabCheckpoint): string {
  if (cp.direction.value === 'UNKNOWN') {
    return cp.direction.incompatibilityReasons.length > 0
      ? `Movement cannot be compared at this checkpoint (${cp.direction.incompatibilityReasons.join('; ').replace(/_/g, ' ').toLowerCase()}).`
      : 'No previous checkpoint exists yet, so movement cannot be assessed.';
  }

  const movers = [...cp.metrics, ...cp.signals]
    .filter((m) => m.deltaFromPrevious !== null && m.deltaFromPrevious !== 0)
    .map((m) => ({ label: cleanLabel(m.label), delta: m.deltaFromPrevious!, value: m.value }));

  if (movers.length === 0) {
    return `No signal or metric moved since the previous ${run.chronologyUnit}. Overall structural direction is ${directionLabel(cp).toLowerCase()}.`;
  }

  const shown = movers.slice(0, 6);
  const sentences = shown.map((m, i) => {
    const before = m.value - m.delta;
    const verb = m.delta > 0 ? 'increased' : 'decreased';
    const lead = i === 0 ? m.label : `Also, ${m.label}`;
    return `${lead} ${verb} from ${fmt(before)} to ${fmt(m.value)}`;
  });
  const more = movers.length > shown.length ? ` (+${movers.length - shown.length} more)` : '';
  return `${sentences.join('. ')}${more}. Overall structural direction is ${directionLabel(cp).toLowerCase()}.`;
}

/** Before/after values for a material change, read only from data already in the checkpoint payload. */
function transitionFor(
  run: LabRun,
  cp: LabCheckpoint,
  c: LabMaterialChange
): { before: string; after: string } | null {
  if (c.type === 'PHASE_TRANSITION') {
    const prevCp = run.checkpoints[cp.index - 1];
    return prevCp ? { before: prevCp.phase.label, after: cp.phase.label } : null;
  }
  const targetId = c.affectedMetrics[0] ?? c.affectedSignals[0];
  if (!targetId) return null;
  const item =
    c.affectedMetrics.length > 0
      ? cp.metrics.find((m) => m.id === targetId)
      : cp.signals.find((s) => s.id === targetId);
  if (!item || item.deltaFromPrevious === null) return null;
  return { before: fmt(item.value - item.deltaFromPrevious), after: fmt(item.value) };
}

/** The engine's own explanation text always says "rule <id>" or "Rule <id>" — read it back, don't reconstruct it. */
function ruleIdFrom(explanation: string): string | null {
  const m = /[Rr]ule\s+([A-Za-z0-9_.-]+)/.exec(explanation);
  return m ? m[1]! : null;
}

function provenanceFrom(explanation: string): string | null {
  const m = /threshold provenance:\s*(.+?)\.?$/.exec(explanation);
  return m ? m[1]! : null;
}

function isExperimental(explanation: string): boolean {
  return /experimental=true/.test(explanation);
}

function deltaTone(v: number | null): string {
  if (v === null || v === 0) return 'flat';
  return v > 0 ? 'up' : 'down';
}

// ── Evidence + human review ─────────────────────────────────────────────────

function renderEvidence(run: LabRun, cp: LabCheckpoint, h: RunHandlers): HTMLElement {
  const groups = new Map<string, LabObservation[]>();
  for (const o of cp.observations) {
    groups.set(o.sourceKey, [...(groups.get(o.sourceKey) ?? []), o]);
  }
  const correlated = [...groups.entries()].filter(([, list]) => list.length > 1);

  const body: (HTMLElement | null)[] = [
    el(
      'p',
      { class: 'derivation-note' },
      `${cp.observations.length} candidate observation(s) visible at ${run.chronologyUnit} ${cp.chronology}; ` +
        `${cp.observationsEnteringEngine} entered the engine. These are ADAPTER INTERPRETATIONS of the raw ` +
        'signal, not measurements.'
    )
  ];

  for (const [key, list] of correlated) {
    body.push(
      el(
        'div',
        { class: 'dependence-warning' },
        el('strong', {}, `${list.length} observations originate from the same source event (${key}).`),
        el(
          'span',
          {},
          'They are shown separately and are NOT deduplicated. PENOCH has no mechanism to distinguish ' +
            'them from independently corroborating evidence.'
        )
      )
    );
  }

  if (cp.observations.length === 0) {
    body.push(empty('No candidate observations at this checkpoint.'));
  } else {
    const list = el('div', { class: 'obs-list' });
    for (const [key, obs] of groups) {
      const group = el('div', { class: `obs-group${obs.length > 1 ? ' correlated' : ''}` });
      group.appendChild(
        el(
          'div',
          { class: 'obs-group-head' },
          el('span', { class: 'mono' }, key),
          obs.length > 1 ? badge(`${obs.length} from one source`, 'warn') : badge('single source', 'muted')
        )
      );
      for (const o of obs) group.appendChild(observationRow(o, cp, h));
      list.appendChild(group);
    }
    body.push(list);
  }

  return card('Evidence', 'evidence', ...body);
}

function observationRow(o: LabObservation, cp: LabCheckpoint, h: RunHandlers): HTMLElement {
  const review = state.reviews.get(o.id);
  const notes = el('input', {
    class: 'input small',
    type: 'text',
    placeholder: 'notes (optional)',
    value: review?.notes ?? ''
  }) as HTMLInputElement;

  const judgeBtn = (judgment: EvidenceJudgment, label: string): HTMLElement =>
    el(
      'button',
      {
        class: `btn judge judge-${judgment.toLowerCase()}${review?.judgment === judgment ? ' active' : ''}`,
        onclick: () => h.reviewObservation(o.id, judgment, notes.value)
      },
      label
    );

  return el(
    'article',
    { class: `obs${o.enteredEngine ? '' : ' suppressed'}` },
    el(
      'div',
      { class: 'obs-head' },
      badge(o.typeLabel, o.polarity === 'POSITIVE' ? 'good' : 'evidence'),
      badge(o.confidence, o.confidence === 'HIGH' ? 'info' : 'muted'),
      badge(o.polarity, o.polarity === 'POSITIVE' ? 'good' : 'critical'),
      o.chronology !== null ? el('span', { class: 'muted-text' }, `at ${o.chronology}`) : null,
      o.enteredEngine ? null : badge('withheld from engine', 'muted'),
      review ? badge(`you: ${review.judgment}`, 'human') : null
    ),
    el('p', { class: 'obs-statement' }, o.statement),
    o.suppressionReason && el('p', { class: 'form-note warn' }, o.suppressionReason),
    o.effectiveImpacts.length > 0 &&
      el(
        'div',
        { class: 'impact-row' },
        ...o.effectiveImpacts.map((im) =>
          el(
            'span',
            { class: 'impact', title: `configured ${im.configuredDelta} × confidence ${im.multiplier}` },
            `${im.signalLabel} `,
            el('strong', {}, signed(im.effectiveImpact, 4))
          )
        )
      ),
    details(
      'Provenance',
      el(
        'ul',
        { class: 'ref-list' },
        ...o.evidenceRefs.map((r) =>
          el('li', { class: 'mono small' }, `${r.sourceType} · ${r.sourceId} · ${r.location}`)
        )
      ),
      el('p', { class: 'form-note mono small' }, `observation id: ${o.id} · adapter ${o.adapterVersion}`)
    ),
    el(
      'div',
      { class: 'review-row' },
      el('span', { class: 'review-label' }, 'Your judgment'),
      judgeBtn('CONFIRM', 'Confirm'),
      judgeBtn('REJECT', 'Reject'),
      judgeBtn('UNSURE', 'Unsure'),
      notes,
      review &&
        el(
          'span',
          { class: 'review-meta' },
          `${review.actor} · ${new Date(review.at).toLocaleString()}${review.groundTruthRevealed ? ' · after reveal' : ' · label-blind'}`
        )
    )
  );
}

// ── Decision candidates ─────────────────────────────────────────────────────

function renderDecisions(run: LabRun, cp: LabCheckpoint, h: RunHandlers): HTMLElement {
  if (cp.decisionCandidates.length === 0) {
    return card('Decision candidates', 'penoch', empty('PENOCH raised no decision candidate at this checkpoint.'));
  }
  return card(
    'Decision candidates',
    'penoch',
    ...cp.decisionCandidates.map((dc) =>
      el(
        'div',
        { class: 'decision-card' },
        el(
          'div',
          { class: 'decision-head' },
          badge(dc.status, 'penoch'),
          el('span', { class: 'mono muted-text' }, dc.triggerRuleId),
          ...dc.severities.map((s) => badge(s, toneForSeverity(s)))
        ),
        el('blockquote', { class: 'question' }, dc.proposedQuestion),
        el(
          'p',
          { class: 'form-note' },
          `Traced to snapshot ${dc.snapshotId} · ${dc.materialChangeIds.length} material change(s) · ` +
            `${dc.observationIds.length} supporting observation(s).`
        ),
        el(
          'button',
          { class: 'btn primary', onclick: () => h.openDecision(cp.index, dc.id) },
          'Open decision review'
        )
      )
    )
  );
}

// ── Ground truth ────────────────────────────────────────────────────────────

function renderGroundTruth(h: RunHandlers): HTMLElement {
  const evalData = state.evaluation;
  if (!state.evaluationRevealed || !evalData) {
    return card(
      'Evaluation data',
      'truth',
      el(
        'p',
        {},
        'Ground truth is hidden so you can review evidence without labels. Revealing it is recorded, and ' +
          'every judgment you make afterwards is stamped as having been made after the reveal.'
      ),
      el('button', { class: 'btn truth', onclick: () => h.reveal() }, 'REVEAL EVALUATION DATA')
    );
  }

  if (!evalData.available) {
    return card(
      'Evaluation data',
      'truth',
      el('div', { class: 'truth-head' }, el('strong', {}, evalData.banner)),
      el('p', {}, evalData.unavailableReason ?? '')
    );
  }

  const charts = evalData.fields
    .filter((f) => f.points.length > 0)
    .map((f) =>
      el(
        'div',
        { class: 'truth-field' },
        el('h4', {}, f.name),
        el('p', { class: 'form-note' }, f.description),
        lineChart({
          series: [{ name: f.name, points: f.points, color: 'var(--accent-truth)', area: true }],
          xLabel: state.run?.chronologyUnit ?? 'x',
          height: 200
        })
      )
    );

  const scalars = evalData.fields
    .filter((f) => f.scalar !== null)
    .map((f) => kv(f.name, fmt(f.scalar, 3), true));

  return card(
    'Evaluation data',
    'truth',
    el(
      'div',
      { class: 'truth-head' },
      el('strong', {}, evalData.banner),
      el('span', {}, 'No adapter, domain model or engine path in this repository reads these values.')
    ),
    scalars.length > 0 ? el('div', { class: 'kv-row' }, ...scalars) : null,
    ...charts
  );
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
