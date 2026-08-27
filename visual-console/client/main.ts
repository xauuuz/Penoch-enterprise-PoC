/** VISUAL LAB — application shell. */
import type { EvidenceJudgment, RunMode } from '../shared/types.js';
import { api, ApiFailure } from './api.js';
import { actorOrDefault, patch, setActor, state, subscribe, type Tab } from './state.js';
import { clear, el, toast } from './ui.js';
import { openAddDialog, renderDatasets } from './views/datasets.js';
import { loadAdaptation, renderAdaptation } from './views/adaptation.js';
import { renderInspector } from './views/inspector.js';
import { renderRun } from './views/run.js';
import { loadDecisionContext, renderDecision, resetDecisionView } from './views/decision.js';

const TABS: { id: Tab; label: string }[] = [
  { id: 'datasets', label: 'Datasets' },
  { id: 'inspector', label: 'Inspector' },
  { id: 'run', label: 'PENOCH Run' },
  { id: 'decision', label: 'Decision' },
  { id: 'adaptation', label: 'Adaptation' }
];

const root = document.getElementById('app')!;

function fail(err: unknown): void {
  toast(err instanceof ApiFailure ? err.message : String(err), 'error');
}

// ── Data loading ────────────────────────────────────────────────────────────

async function loadDatasets(): Promise<void> {
  try {
    const { datasets } = await api.datasets();
    patch({ datasets });
  } catch (err) {
    fail(err);
  }
}

async function openDataset(id: string): Promise<void> {
  try {
    const inspection = await api.inspect(id);
    const pipelines = inspection.dataset.pipelines;
    const defaultPipeline = (pipelines.find((p) => p.isDefault) ?? pipelines[0])?.id ?? null;
    patch({
      selectedDatasetId: id,
      inspection,
      selectedSystemId: null,
      rawSeries: null,
      selectedPipelineId: defaultPipeline,
      run: null,
      benchmarkRun: null,
      selectedCheckpoint: 0,
      reviews: new Map(),
      evaluation: null,
      evaluationRevealed: false,
      humanReadiness: null,
      decisionTarget: null,
      tab: 'inspector'
    });
    resetDecisionView();
    void loadAdaptation(id);
  } catch (err) {
    fail(err);
  }
}

async function selectSystem(systemId: string): Promise<void> {
  const datasetId = state.selectedDatasetId;
  if (!datasetId) return;
  patch({
    selectedSystemId: systemId || null,
    rawSeries: null,
    run: null,
    selectedCheckpoint: 0,
    evaluation: null,
    evaluationRevealed: false,
    decisionTarget: null
  });
  resetDecisionView();
  if (!systemId) return;

  try {
    const [rawSeries, status] = await Promise.all([
      api.series(datasetId, systemId),
      api.evaluationStatus(datasetId, systemId)
    ]);
    patch({ rawSeries, evaluationRevealed: status.revealed });
    if (status.revealed) {
      const evaluation = await api.revealEvaluation(datasetId, systemId, actorOrDefault());
      patch({ evaluation });
    }
  } catch (err) {
    fail(err);
  }
  await refreshReviews();
}

async function refreshReviews(): Promise<void> {
  const { selectedDatasetId, selectedSystemId, selectedPipelineId } = state;
  if (!selectedDatasetId || !selectedSystemId || !selectedPipelineId) {
    patch({ humanReadiness: null });
    return;
  }
  try {
    const [{ reviews }, readiness] = await Promise.all([
      api.evidenceReviews(selectedDatasetId, selectedSystemId, selectedPipelineId),
      api.humanReadiness(selectedDatasetId, selectedSystemId, selectedPipelineId)
    ]);
    patch({
      reviews: new Map(reviews.map((r) => [r.observationId, r])),
      humanReadiness: readiness
    });
  } catch {
    patch({ humanReadiness: null });
  }
}

async function execute(mode: RunMode): Promise<void> {
  const { selectedDatasetId, selectedSystemId, selectedPipelineId } = state;
  if (!selectedDatasetId || !selectedSystemId || !selectedPipelineId) return;
  patch({ busy: 'run' });
  try {
    const { run } = await api.run(
      selectedDatasetId,
      selectedSystemId,
      selectedPipelineId,
      mode,
      actorOrDefault()
    );
    patch({
      run,
      benchmarkRun: mode === 'BENCHMARK' ? run : state.benchmarkRun,
      selectedCheckpoint: Math.min(state.selectedCheckpoint, Math.max(0, run.checkpoints.length - 1)),
      tab: 'run',
      decisionTarget: null,
      busy: null
    });
    resetDecisionView();
    toast(
      mode === 'HUMAN'
        ? `Human-reviewed run complete — ${run.checkpoints.length} checkpoints. The benchmark run is unchanged.`
        : `Benchmark run complete — ${run.checkpoints.length} checkpoints.`
    );
  } catch (err) {
    patch({ busy: null });
    fail(err);
  }
}

async function reveal(): Promise<void> {
  const { selectedDatasetId, selectedSystemId } = state;
  if (!selectedDatasetId || !selectedSystemId) return;
  try {
    const evaluation = await api.revealEvaluation(selectedDatasetId, selectedSystemId, actorOrDefault());
    patch({ evaluation, evaluationRevealed: true });
    toast('Evaluation data revealed. Judgments from now on are stamped as post-reveal.');
  } catch (err) {
    fail(err);
  }
}

async function reviewObservation(
  observationId: string,
  judgment: EvidenceJudgment,
  notes: string
): Promise<void> {
  const { selectedDatasetId, selectedSystemId, selectedPipelineId, run } = state;
  if (!selectedDatasetId || !selectedSystemId || !selectedPipelineId || !run) return;
  const cp = run.checkpoints[state.selectedCheckpoint];
  try {
    const { recorded } = await api.recordEvidenceReview({
      datasetId: selectedDatasetId,
      systemId: selectedSystemId,
      pipelineId: selectedPipelineId,
      checkpoint: cp?.chronology ?? -1,
      observationId,
      judgment,
      notes,
      actor: actorOrDefault()
    });
    const reviews = new Map(state.reviews);
    reviews.set(observationId, recorded);
    patch({ reviews });
    await refreshReviews();
  } catch (err) {
    fail(err);
  }
}

// ── Rendering ───────────────────────────────────────────────────────────────

function renderChrome(): HTMLElement {
  const actorInput = el('input', {
    class: 'input actor',
    type: 'text',
    placeholder: 'your name (reviewer)',
    value: state.actor
  }) as HTMLInputElement;
  actorInput.addEventListener('change', () => {
    setActor(actorInput.value);
    toast(`Reviews will be attributed to '${actorOrDefault()}'.`);
  });

  const nav = el('nav', { class: 'tabs' });
  for (const t of TABS) {
    nav.appendChild(
      el(
        'button',
        {
          class: `tab${state.tab === t.id ? ' active' : ''}`,
          onclick: () => patch({ tab: t.id })
        },
        t.label
      )
    );
  }

  return el(
    'header',
    { class: 'topbar' },
    el(
      'div',
      { class: 'brand' },
      el('span', { class: 'brand-mark' }, 'ORSYN'),
      el('span', { class: 'brand-sub' }, 'PENOCH Visual Lab'),
      el('span', { class: 'brand-tag' }, 'local testing platform')
    ),
    nav,
    el(
      'div',
      { class: 'topbar-right' },
      state.inspection && el('span', { class: 'context-chip' }, state.inspection.dataset.name),
      state.selectedSystemId && el('span', { class: 'context-chip' }, state.selectedSystemId),
      actorInput
    )
  );
}

function renderLayerLegend(): HTMLElement {
  const items: [string, string][] = [
    ['raw', 'Raw data'],
    ['evidence', 'Derived evidence'],
    ['penoch', 'PENOCH state'],
    ['human', 'Human judgment'],
    ['truth', 'Ground truth']
  ];
  return el(
    'div',
    { class: 'layer-legend' },
    ...items.map(([k, label]) => el('span', { class: `legend-chip layer-${k}` }, label))
  );
}

function render(): void {
  clear(root);
  root.appendChild(renderChrome());
  root.appendChild(renderLayerLegend());

  const main = el('main', { class: 'view' });
  root.appendChild(main);

  switch (state.tab) {
    case 'datasets':
      renderDatasets(main, (id) => void openDataset(id));
      break;
    case 'inspector':
      renderInspector(main, (id) => void selectSystem(id));
      break;
    case 'run':
      renderRun(main, {
        selectSystem: (id) => void selectSystem(id),
        selectPipeline: (id) => {
          patch({ selectedPipelineId: id || null, run: null, selectedCheckpoint: 0, decisionTarget: null });
          resetDecisionView();
          void refreshReviews();
        },
        execute: (mode) => void execute(mode),
        selectCheckpoint: (index) => patch({ selectedCheckpoint: index }),
        reveal: () => void reveal(),
        reviewObservation: (id, judgment, notes) => void reviewObservation(id, judgment, notes),
        openDecision: (checkpointIndex, candidateId) => {
          patch({ decisionTarget: { checkpointIndex, candidateId }, tab: 'decision' });
          void loadDecisionContext(render);
        }
      });
      break;
    case 'decision':
      renderDecision(main, render);
      break;
    case 'adaptation':
      renderAdaptation(main);
      break;
  }
}

subscribe(render);
render();
void loadDatasets();

// Expose the Add Dataset dialog for the empty-state affordance.
Object.assign(window as unknown as Record<string, unknown>, { orsynAddDataset: openAddDialog });
