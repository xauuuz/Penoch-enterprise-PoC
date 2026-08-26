/** VISUAL LAB — DECISION REVIEW + SEUS ELIGIBILITY. */
import type { ApprovalOutcome, LabDecisionContext, LabEligibility } from '../../shared/types.js';
import { api, ApiFailure } from '../api.js';
import { actorOrDefault, state } from '../state.js';
import { badge, card, clear, el, empty, fmt, kv, toast, toneForSeverity } from '../ui.js';

interface DecisionViewState {
  context: LabDecisionContext | null;
  eligibilityUnavailableReason: string | null;
  outcome: ApprovalOutcome | null;
  error: string | null;
  loading: boolean;
}

const view: DecisionViewState = {
  context: null,
  eligibilityUnavailableReason: null,
  outcome: null,
  error: null,
  loading: false
};

export function resetDecisionView(): void {
  view.context = null;
  view.outcome = null;
  view.error = null;
  view.eligibilityUnavailableReason = null;
}

export async function loadDecisionContext(rerender: () => void): Promise<void> {
  const target = state.decisionTarget;
  const run = state.run;
  if (!target || !run) return;
  view.loading = true;
  view.error = null;
  view.outcome = null;
  rerender();
  try {
    const res = await api.decisionContext({
      runKey: run.runKey,
      checkpointIndex: target.checkpointIndex,
      decisionCandidateId: target.candidateId
    });
    view.context = res.context;
    view.eligibilityUnavailableReason = res.eligibilityUnavailableReason;
  } catch (err) {
    view.error = err instanceof ApiFailure ? err.message : String(err);
    view.context = null;
  } finally {
    view.loading = false;
    rerender();
  }
}

export function renderDecision(host: HTMLElement, rerender: () => void): void {
  clear(host);

  if (!state.decisionTarget) {
    host.appendChild(
      empty('Open a decision candidate from the Run tab to review it through the human gate.')
    );
    return;
  }
  if (view.loading) {
    host.appendChild(empty('Building decision context…'));
    return;
  }
  if (view.error) {
    host.appendChild(el('div', { class: 'refusal' }, el('h3', {}, 'Cannot build decision context'), el('p', {}, view.error)));
    return;
  }
  const ctx = view.context;
  if (!ctx) {
    host.appendChild(empty('No decision context.'));
    return;
  }

  host.appendChild(
    el(
      'div',
      { class: 'view-head' },
      el(
        'div',
        {},
        el('h2', {}, 'Decision review'),
        el(
          'p',
          { class: 'lede' },
          'PENOCH may propose. PENOCH may not authorize. This is the Milestone-5 human gate: the only ' +
            'path that can produce an ApprovedDecisionContext.'
        )
      ),
      badge(ctx.status, ctx.status === 'PENDING' ? 'info' : 'muted')
    )
  );

  host.appendChild(renderMachineContext(ctx));

  if (view.outcome) {
    host.appendChild(renderOutcome(view.outcome, view.eligibilityUnavailableReason));
    host.appendChild(
      el(
        'div',
        { class: 'modal-actions' },
        el(
          'button',
          {
            class: 'btn ghost',
            onclick: () => {
              view.outcome = null;
              void loadDecisionContext(rerender);
            }
          },
          'Review again from a fresh context'
        )
      )
    );
    return;
  }

  host.appendChild(renderHumanForm(ctx, rerender));
}

function renderMachineContext(ctx: LabDecisionContext): HTMLElement {
  const grid = el('div', { class: 'state-grid' });

  grid.appendChild(
    card(
      'Machine-generated question',
      'penoch',
      el('blockquote', { class: 'question' }, ctx.machineQuestion),
      el(
        'div',
        { class: 'kv-row' },
        kv('candidate', ctx.decisionCandidateId, true),
        kv('snapshot', ctx.penochSnapshotId, true),
        kv('cutoff', `${ctx.evidenceCutoff.unit} ${ctx.evidenceCutoff.value}`),
        kv('engine', ctx.engineVersion, true)
      )
    )
  );

  grid.appendChild(
    card(
      'Triggering material change',
      'penoch',
      el(
        'div',
        { class: 'change-head' },
        badge(ctx.materialChange.severity, toneForSeverity(ctx.materialChange.severity)),
        el('strong', {}, ctx.materialChange.label),
        el('span', { class: 'muted-text mono' }, ctx.materialChange.type)
      ),
      el(
        'div',
        { class: 'kv-row' },
        kv('phase', `${ctx.structuralState.phaseId} (${ctx.structuralState.phaseConfidence})`),
        kv('direction', ctx.structuralState.direction),
        kv(
          'index',
          ctx.structuralState.indexSignalId === null
            ? 'none named by this change'
            : `${ctx.structuralState.indexSignalId} = ${fmt(ctx.structuralState.indexValue)}` +
              (ctx.structuralState.indexScale
                ? ` of [${fmt(ctx.structuralState.indexScale.minimum)}, ${fmt(ctx.structuralState.indexScale.maximum)}]`
                : '')
        )
      )
    )
  );

  const es = ctx.evidenceSummary;
  grid.appendChild(
    card(
      'Evidence summary',
      'evidence',
      el(
        'div',
        { class: 'kv-row' },
        kv('observations', String(es.observationCount)),
        kv('distinct sources', String(es.distinctSourceRuns)),
        kv('distinct kinds', String(es.distinctKinds)),
        kv(
          'confidence mix',
          Object.entries(es.confidenceMix)
            .filter(([, n]) => n > 0)
            .map(([k, n]) => `${n}×${k}`)
            .join(', ') || 'none'
        )
      ),
      el(
        'div',
        { class: 'pill-row' },
        ...es.kinds.map((k) => el('span', { class: 'pill' }, `${k.kind} ×${k.count}`))
      ),
      el(
        'div',
        { class: 'independence' },
        el('span', {}, 'Structural evidence independently validated'),
        badge(es.structuralEvidenceIndependentlyValidated ? 'YES' : 'NOT ESTABLISHED', 'critical')
      ),
      es.dependenceWarning
        ? el('div', { class: 'dependence-warning' }, el('strong', {}, 'Dependence warning'), el('span', {}, es.dependenceWarning))
        : el(
            'p',
            { class: 'form-note' },
            'No correlation was detectable from the available provenance metadata. That is NOT a claim of ' +
              'independence.'
          ),
      ctx.experimentalParameters.count > 0 &&
        el(
          'p',
          { class: 'form-note warn' },
          `${ctx.experimentalParameters.count} domain parameters behind this state are ` +
            `${ctx.experimentalParameters.allExperimental ? 'ALL marked experimental' : 'partly experimental'}.`
        )
    )
  );

  return grid;
}

function renderHumanForm(ctx: LabDecisionContext, rerender: () => void): HTMLElement {
  const wording = el('textarea', { class: 'input textarea', rows: '3' }) as HTMLTextAreaElement;
  wording.value = ctx.reviewedQuestion ?? ctx.machineQuestion;

  const rationale = el('textarea', {
    class: 'input textarea',
    rows: '3',
    placeholder: 'Why are you approving or dismissing this? Required.'
  }) as HTMLTextAreaElement;

  const constraintInputs = new Map<string, HTMLInputElement>();
  const constraintRows = ctx.requiredDecisionVariables.map((v) => {
    const input = el('input', { class: 'input', type: 'text', placeholder: 'leave blank if unknown' }) as HTMLInputElement;
    constraintInputs.set(v.key, input);
    return el(
      'div',
      { class: 'constraint-row' },
      el('div', {}, el('code', { class: 'mono' }, v.key), el('p', { class: 'form-note' }, v.description)),
      input
    );
  });

  const unknownsBox = el('textarea', {
    class: 'input textarea',
    rows: '2',
    placeholder: 'one per line: key — description'
  }) as HTMLTextAreaElement;

  const status = el('p', { class: 'form-note' });

  const collect = (): { constraints: { key: string; value: string }[]; unknowns: { key: string; description: string }[] } => {
    const constraints: { key: string; value: string }[] = [];
    for (const [key, input] of constraintInputs) {
      if (input.value.trim().length > 0) constraints.push({ key, value: input.value.trim() });
    }
    const unknowns = unknownsBox.value
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => {
        const [key, ...rest] = line.split(/\s*[—:-]\s*/);
        return { key: (key ?? '').trim(), description: rest.join(' — ').trim() };
      })
      .filter((u) => u.key.length > 0);
    return { constraints, unknowns };
  };

  const submit = async (kind: 'approve' | 'dismiss'): Promise<void> => {
    const run = state.run;
    const target = state.decisionTarget;
    if (!run || !target) return;
    if (rationale.value.trim().length === 0) {
      status.className = 'form-note error';
      status.textContent = kind === 'approve' ? 'An approval rationale is required.' : 'A dismissal reason is required.';
      return;
    }
    status.className = 'form-note';
    status.textContent = 'Submitting to the human gate…';
    const { constraints, unknowns } = collect();
    const payload = {
      runKey: run.runKey,
      checkpointIndex: target.checkpointIndex,
      decisionCandidateId: target.candidateId,
      reviewedQuestion: wording.value.trim() === ctx.machineQuestion ? null : wording.value,
      constraints,
      unknowns,
      rationale: rationale.value,
      actor: actorOrDefault()
    };
    try {
      const res =
        kind === 'approve' ? await api.approveDecision(payload) : await api.dismissDecision(payload);
      view.outcome = res.outcome;
      toast(kind === 'approve' ? 'Approved through the human gate.' : 'Dismissed. This context is terminal.');
      rerender();
    } catch (err) {
      status.className = 'form-note error';
      status.textContent = err instanceof ApiFailure ? err.message : String(err);
    }
  };

  return card(
    'Your review',
    'human',
    el('label', { class: 'field' }, el('span', {}, 'Question wording'), wording),
    el(
      'p',
      { class: 'form-note' },
      'The machine wording is preserved separately and is never overwritten.'
    ),
    el('h4', { class: 'section-title' }, 'Known constraints'),
    el(
      'p',
      { class: 'form-note' },
      'These are the decision variables the SEUS manufacturing eligibility boundary requires. Supply only ' +
        'what you actually know — a blank field is reported as missing, not guessed.'
    ),
    el('div', { class: 'constraint-list' }, ...constraintRows),
    el('label', { class: 'field' }, el('span', {}, 'Declared unknowns'), unknownsBox),
    el('label', { class: 'field' }, el('span', {}, 'Rationale (required)'), rationale),
    el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'btn primary', onclick: () => void submit('approve') }, 'APPROVE'),
      el('button', { class: 'btn danger', onclick: () => void submit('dismiss') }, 'DISMISS')
    ),
    status
  );
}

function renderOutcome(outcome: ApprovalOutcome, unavailableReason: string | null): HTMLElement {
  const wrap = el('div', { class: 'state-grid' });

  wrap.appendChild(
    card(
      outcome.outcome === 'APPROVED' ? 'Approved decision context' : 'Dismissed',
      'human',
      el(
        'div',
        { class: 'kv-row' },
        kv('outcome', outcome.outcome),
        kv('context', outcome.context.snapshotId, true),
        outcome.payloadHash ? kv('payload hash', outcome.payloadHash, true) : null,
        outcome.approvalActor ? kv('actor', outcome.approvalActor) : null,
        outcome.approvalAt ? kv('at', new Date(outcome.approvalAt).toLocaleString()) : null
      ),
      outcome.dismissedReason && el('p', { class: 'explanation' }, outcome.dismissedReason),
      outcome.context.reviewedQuestion &&
        el(
          'div',
          {},
          el('h4', { class: 'section-title' }, 'Reviewed wording'),
          el('blockquote', { class: 'question' }, outcome.context.reviewedQuestion)
        )
    )
  );

  if (outcome.outcome === 'DISMISSED') {
    wrap.appendChild(
      card(
        'SEUS eligibility',
        'penoch',
        el(
          'p',
          {},
          'Not evaluated. A dismissed context is terminal — it can never reach approval or the eligibility ' +
            'boundary.'
        )
      )
    );
    return wrap;
  }

  if (unavailableReason) {
    wrap.appendChild(
      card('SEUS eligibility', 'penoch', el('div', { class: 'refusal inline' }, el('p', {}, unavailableReason)))
    );
    return wrap;
  }

  wrap.appendChild(renderEligibility(outcome.eligibility));
  return wrap;
}

function renderEligibility(e: LabEligibility | null): HTMLElement {
  if (!e) return card('SEUS eligibility', 'penoch', empty('Not evaluated.'));

  return card(
    'SEUS manufacturing eligibility',
    'penoch',
    el(
      'div',
      { class: 'eligibility-headline' },
      el('span', { class: 'headline-k' }, 'EVALUABLE'),
      badge(e.evaluable ? 'YES' : 'NO', e.evaluable ? 'good' : 'critical')
    ),
    el(
      'div',
      { class: 'kv-row' },
      kv('structural evidence available', e.structuralEvidenceAvailable ? 'YES' : 'NO'),
      kv('evidence independently validated', e.structuralEvidenceIndependentlyValidated ? 'YES' : 'NO'),
      kv('decision variables complete', e.decisionVariablesComplete ? 'YES' : 'NO')
    ),
    e.missing.length > 0 &&
      el(
        'div',
        {},
        el('h4', { class: 'section-title' }, 'Missing decision variables'),
        el('div', { class: 'pill-row' }, ...e.missing.map((m) => el('span', { class: 'pill warn' }, m)))
      ),
    e.limitations.length > 0 &&
      el(
        'div',
        {},
        el('h4', { class: 'section-title' }, 'Limitations'),
        el('ul', { class: 'gap-list' }, ...e.limitations.map((l) => el('li', {}, l)))
      ),
    e.refusalReason
      ? el(
          'div',
          { class: 'refusal inline' },
          el('h3', {}, 'SEUS REFUSAL — no score produced'),
          el('p', {}, e.refusalReason)
        )
      : el(
          'p',
          { class: 'callout' },
          'Eligibility says this context COULD be evaluated. No manufacturing SEUS scorer exists in this ' +
            'repository, so no score is produced here either.'
        )
  );
}
