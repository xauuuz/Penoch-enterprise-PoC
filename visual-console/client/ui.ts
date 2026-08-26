/** VISUAL LAB — DOM + chart primitives. No framework, no dependencies. */

export type Child = Node | string | number | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | ((ev: Event) => void)> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') node.addEventListener(k.replace(/^on/, ''), v as EventListener);
    else if (v === false || v === null || v === undefined) continue;
    else if (k === 'class') node.className = String(v);
    else if (k === 'html') node.innerHTML = String(v);
    else node.setAttribute(k, String(v));
  }
  append(node, children);
  return node;
}

export function append(parent: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    parent.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
}

export function clear(node: Element): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function svgEl(tag: string, attrs: Record<string, string | number> = {}): SVGElement {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** The five layers the console keeps visually distinct. */
export type Layer = 'raw' | 'evidence' | 'penoch' | 'human' | 'truth';

export function layerTag(layer: Layer, text: string): HTMLElement {
  return el('span', { class: `layer-tag layer-${layer}` }, text);
}

export function badge(text: string, tone = 'neutral'): HTMLElement {
  return el('span', { class: `badge badge-${tone}` }, text);
}

export function toneForSeverity(severity: string): string {
  if (severity === 'CRITICAL') return 'critical';
  if (severity === 'WARNING') return 'warn';
  return 'info';
}

export function toneForDirection(direction: string): string {
  if (direction === 'DETERIORATING') return 'critical';
  if (direction === 'SLIGHTLY_DETERIORATING') return 'warn';
  if (direction === 'IMPROVING' || direction === 'SLIGHTLY_IMPROVING') return 'good';
  if (direction === 'UNKNOWN') return 'muted';
  return 'neutral';
}

export function card(title: string, layer: Layer | null, ...children: Child[]): HTMLElement {
  const head = el('div', { class: 'card-head' }, el('h3', {}, title));
  if (layer) head.appendChild(layerTag(layer, layerLabel(layer)));
  return el('section', { class: 'card' }, head, el('div', { class: 'card-body' }, ...children));
}

export function layerLabel(layer: Layer): string {
  switch (layer) {
    case 'raw':
      return 'RAW DATA';
    case 'evidence':
      return 'DERIVED EVIDENCE';
    case 'penoch':
      return 'PENOCH STATE';
    case 'human':
      return 'HUMAN JUDGMENT';
    case 'truth':
      return 'GROUND TRUTH';
  }
}

export function kv(label: string, value: Child, mono = false): HTMLElement {
  return el(
    'div',
    { class: 'kv' },
    el('span', { class: 'kv-k' }, label),
    el('span', { class: `kv-v${mono ? ' mono' : ''}` }, value)
  );
}

export function empty(text: string): HTMLElement {
  return el('p', { class: 'empty' }, text);
}

export function fmt(n: number | null, digits = 2): string {
  if (n === null || !Number.isFinite(n)) return '—';
  return n.toFixed(digits).replace(/\.?0+$/, (m) => (m.includes('.') ? '' : m));
}

export function signed(n: number | null, digits = 2): string {
  if (n === null || !Number.isFinite(n)) return '—';
  const s = fmt(Math.abs(n), digits);
  return n > 0 ? `+${s}` : n < 0 ? `−${s}` : '0';
}

// ── Charts ──────────────────────────────────────────────────────────────────

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface ChartSeries {
  readonly name: string;
  readonly points: readonly Point[];
  readonly color?: string;
  readonly dashed?: boolean;
  readonly area?: boolean;
}

export interface ChartMarker {
  readonly x: number;
  readonly kind: 'change' | 'decision' | 'phase' | 'direction' | 'evidence';
  readonly label: string;
}

export interface ChartOptions {
  readonly series: readonly ChartSeries[];
  readonly markers?: readonly ChartMarker[];
  readonly xLabel: string;
  readonly yLabel?: string;
  readonly height?: number;
  readonly selectedX?: number | null;
  readonly onSelect?: (x: number) => void;
  readonly normalize?: boolean;
  readonly yMin?: number;
  readonly yMax?: number;
  /** Defaults to true. Set false when the caller renders its own (e.g. interactive) legend. */
  readonly showLegend?: boolean;
}

export const SERIES_COLORS = [
  '#4f6bed',
  '#d98324',
  '#2f9e77',
  '#b5468a',
  '#7a5cc4',
  '#c0552f',
  '#3f8ea8',
  '#8a8f2c',
  '#a34b5a',
  '#5b7083'
];

export const MARKER_STYLE: Record<ChartMarker['kind'], { color: string; glyph: string }> = {
  change: { color: 'var(--sev-warn)', glyph: '▲' },
  decision: { color: 'var(--accent-penoch)', glyph: '◆' },
  phase: { color: 'var(--accent-human)', glyph: '●' },
  direction: { color: 'var(--muted)', glyph: '│' },
  evidence: { color: 'var(--accent-evidence)', glyph: '×' }
};

export function lineChart(opts: ChartOptions): HTMLElement {
  const height = opts.height ?? 220;
  const pad = { top: 14, right: 14, bottom: 30, left: 52 };
  const wrap = el('div', { class: 'chart' });

  const active = opts.series.filter((s) => s.points.length > 0);
  if (active.length === 0) {
    wrap.appendChild(empty('No plottable values.'));
    return wrap;
  }

  const allX = active.flatMap((s) => s.points.map((p) => p.x));
  const xMin = Math.min(...allX);
  const xMax = Math.max(...allX);

  const norm = opts.normalize === true;
  const prepared = active.map((s) => {
    if (!norm) return s;
    const ys = s.points.map((p) => p.y);
    const lo = Math.min(...ys);
    const hi = Math.max(...ys);
    const span = hi - lo || 1;
    return { ...s, points: s.points.map((p) => ({ x: p.x, y: (p.y - lo) / span })) };
  });

  const allY = prepared.flatMap((s) => s.points.map((p) => p.y));
  const yMin = opts.yMin ?? Math.min(...allY);
  const yMax = opts.yMax ?? Math.max(...allY);
  const ySpan = yMax - yMin || 1;
  const xSpan = xMax - xMin || 1;

  const vbW = 760;
  const svg = svgEl('svg', {
    viewBox: `0 0 ${vbW} ${height}`,
    preserveAspectRatio: 'none',
    class: 'chart-svg',
    role: 'img'
  });

  const sx = (x: number): number => pad.left + ((x - xMin) / xSpan) * (vbW - pad.left - pad.right);
  const sy = (y: number): number => height - pad.bottom - ((y - yMin) / ySpan) * (height - pad.top - pad.bottom);

  // Gridlines + y labels
  for (let i = 0; i <= 4; i++) {
    const v = yMin + (ySpan * i) / 4;
    const y = sy(v);
    svg.appendChild(
      svgEl('line', { x1: pad.left, x2: vbW - pad.right, y1: y, y2: y, class: 'grid' })
    );
    const label = svgEl('text', { x: pad.left - 8, y: y + 4, class: 'axis-label', 'text-anchor': 'end' });
    label.textContent = norm ? (i / 4).toFixed(2) : fmt(v, Math.abs(ySpan) < 5 ? 2 : 0);
    svg.appendChild(label);
  }

  // X ticks
  const tickCount = Math.min(8, Math.max(2, Math.round(xSpan)));
  for (let i = 0; i <= tickCount; i++) {
    const v = xMin + (xSpan * i) / tickCount;
    const t = svgEl('text', { x: sx(v), y: height - 10, class: 'axis-label', 'text-anchor': 'middle' });
    t.textContent = fmt(v, Number.isInteger(xSpan / tickCount) ? 0 : 1);
    svg.appendChild(t);
  }
  const xl = svgEl('text', { x: vbW - pad.right, y: height - 10, class: 'axis-title', 'text-anchor': 'end' });
  xl.textContent = opts.xLabel;
  svg.appendChild(xl);

  // Selected checkpoint highlight
  if (opts.selectedX !== null && opts.selectedX !== undefined) {
    const x = sx(opts.selectedX);
    svg.appendChild(
      svgEl('line', { x1: x, x2: x, y1: pad.top, y2: height - pad.bottom, class: 'selected-line' })
    );
  }

  // Markers
  for (const m of opts.markers ?? []) {
    const x = sx(m.x);
    const style = MARKER_STYLE[m.kind];
    const g = svgEl('g', { class: `marker marker-${m.kind}` });
    g.appendChild(
      svgEl('line', {
        x1: x,
        x2: x,
        y1: pad.top,
        y2: height - pad.bottom,
        stroke: style.color,
        'stroke-width': '1',
        'stroke-dasharray': '2 3',
        opacity: '0.55'
      })
    );
    const glyph = svgEl('text', {
      x,
      y: pad.top - 2,
      'text-anchor': 'middle',
      class: 'marker-glyph',
      fill: style.color
    });
    glyph.textContent = style.glyph;
    g.appendChild(glyph);
    const title = svgEl('title');
    title.textContent = m.label;
    g.appendChild(title);
    svg.appendChild(g);
  }

  // Series
  prepared.forEach((s, i) => {
    const color = s.color ?? SERIES_COLORS[i % SERIES_COLORS.length]!;
    const sorted = [...s.points].sort((a, b) => a.x - b.x);
    const d = sorted.map((p, j) => `${j === 0 ? 'M' : 'L'}${sx(p.x).toFixed(2)},${sy(p.y).toFixed(2)}`).join(' ');
    if (s.area) {
      const areaD = `${d} L${sx(sorted[sorted.length - 1]!.x).toFixed(2)},${sy(yMin).toFixed(2)} L${sx(sorted[0]!.x).toFixed(2)},${sy(yMin).toFixed(2)} Z`;
      svg.appendChild(svgEl('path', { d: areaD, fill: color, opacity: '0.08' }));
    }
    svg.appendChild(
      svgEl('path', {
        d,
        fill: 'none',
        stroke: color,
        'stroke-width': '1.8',
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
        ...(s.dashed ? { 'stroke-dasharray': '4 3' } : {})
      })
    );
    if (sorted.length <= 60) {
      for (const p of sorted) {
        svg.appendChild(svgEl('circle', { cx: sx(p.x), cy: sy(p.y), r: '2.2', fill: color }));
      }
    }
  });

  if (opts.onSelect) {
    svg.classList.add('clickable');
    svg.addEventListener('click', (ev) => {
      const rect = svg.getBoundingClientRect();
      const px = ((ev.clientX - rect.left) / rect.width) * vbW;
      const value = xMin + ((px - pad.left) / (vbW - pad.left - pad.right)) * xSpan;
      let nearest = allX[0]!;
      for (const x of allX) if (Math.abs(x - value) < Math.abs(nearest - value)) nearest = x;
      opts.onSelect!(nearest);
    });
  }

  wrap.appendChild(svg);

  if (opts.showLegend !== false) {
    const legend = el('div', { class: 'legend' });
    prepared.forEach((s, i) => {
      const color = s.color ?? SERIES_COLORS[i % SERIES_COLORS.length]!;
      legend.appendChild(
        el(
          'span',
          { class: 'legend-item' },
          el('i', { class: 'swatch', style: `background:${color}` }),
          s.name
        )
      );
    });
    wrap.appendChild(legend);
  }
  if (norm) {
    wrap.appendChild(el('p', { class: 'chart-note' }, 'Series are min–max normalised per variable so differing scales can share one axis.'));
  }
  return wrap;
}

/** Horizontal value bar showing where a value sits inside its configured bounds. */
export function boundedBar(value: number, min: number, max: number, tone = 'penoch'): HTMLElement {
  const span = max - min || 1;
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  return el(
    'div',
    { class: 'bar', title: `${fmt(value)} within [${fmt(min)}, ${fmt(max)}]` },
    el('div', { class: `bar-fill bar-${tone}`, style: `width:${pct.toFixed(1)}%` })
  );
}

export function details(summaryText: string, ...children: Child[]): HTMLElement {
  const d = el('details', { class: 'disclosure' });
  d.appendChild(el('summary', {}, summaryText));
  append(d, children);
  return d;
}

export function toast(message: string, tone: 'ok' | 'error' = 'ok'): void {
  const host = document.getElementById('toasts');
  if (!host) return;
  const node = el('div', { class: `toast toast-${tone}` }, message);
  host.appendChild(node);
  setTimeout(() => {
    node.classList.add('fade');
    setTimeout(() => node.remove(), 400);
  }, 4200);
}
