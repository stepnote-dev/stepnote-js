import { DIR_LABEL } from '../core/constants';
import { zoneTimes } from '../core/contacts';
import { frameShort, frameText } from '../core/frame';
import type { FigureModel, Foot, Frame, FrameKey, Ghost, Layout, PartnerView, Point, Step } from '../core/types';
import { norm, rot as rotate, sizeName } from '../core/util';
import { f1, h, nextId, type VNode } from './vnode';

/** Foot outline in foot units: toe at -0.55, heel at +0.62, width 0.54. */
export const FOOT = 'M -.27 -.1 C -.27 -.6 .27 -.6 .27 -.1 C .27 .2 .17 .3 .17 .5 C .17 .62 -.17 .62 -.17 .5 C -.17 .3 -.27 .2 -.27 -.1 Z';
const ZONE_T = 'M -.27 -.1 C -.27 -.6 .27 -.6 .27 -.1 C .27 .05 .24 .16 .22 .24 L -.22 .24 C -.24 .16 -.27 .05 -.27 -.1 Z';
const ZONE_H = 'M -.22 .24 C -.2 .3 -.17 .35 -.17 .5 C -.17 .62 .17 .62 .17 .5 C .17 .35 .2 .3 .22 .24 Z';

export interface FigureRenderOptions {
  layout: Layout;
  partner: PartnerView;
  /** Pixels per stride in movement views. */
  scale: number;
  showPath: boolean;
  showArrows: boolean;
  showZones: boolean;
  /** Line following the weight-bearing foot. */
  showWeight: boolean;
  /** Step numbers inside the feet. */
  showNumbers: boolean;
  /** Counts inside the feet. */
  showCounts: boolean;
  /** The playback markers (the ball that moves from foot to foot, and the body-path marker). */
  showMarker: boolean;
  /** A marker where the hold or arms change. */
  showHold: boolean;
  /** Editor only: places the next step could land, drawn as clickable dashed feet. */
  candidates?: Candidate[];
  /** Editor only: index of the selected step, outlined in the drawing. */
  selected?: number;
  /** Routine editor only: the link line (1-based) whose figures are highlighted on the floor plan. */
  selectedLine?: number;
}

/** A possible next step for the editor, in floor coordinates (strides). */
export interface Candidate {
  /** Direction token written into the step when this candidate is picked. */
  dir: string;
  foot: Foot;
  x: number;
  y: number;
  rot: number;
  /** Short label under the foot, e.g. "fwd". */
  label: string;
  /** Keyboard key that picks it, shown as a hint. */
  key?: string;
}

export const DEFAULT_FIGURE_OPTIONS: FigureRenderOptions = {
  layout: 'progression',
  partner: 'none',
  scale: 96,
  showPath: true,
  showArrows: true,
  showZones: true,
  showWeight: false,
  showNumbers: true,
  showCounts: true,
  showMarker: true,
  showHold: true,
};

/** Anything drawable as a footprint. */
interface Item {
  foot: Foot;
  x: number;
  y: number;
  rot: number;
  i?: number;
  n?: number | null;
  count?: string;
  noweight?: boolean;
  dir?: Step['dir'];
  contacts?: Step['contacts'];
  t0?: number;
  dur?: number;
  fol?: boolean;
  from?: Point;
  rot0?: number;
  cx?: number;
  cy?: number;
  wx?: number;
  wy?: number;
  before?: Point;
  frame?: Frame;
  frameChange?: FrameKey[];
  framePrev?: Frame;
}

/**
 * When the weight moves during a step, in absolute beats: from the step start until the
 * foot has fully landed (its last contact), but at least 60% of the step. Taps never move it.
 */
export function transferWindow(it: { t0?: number; dur?: number; contacts?: Step['contacts'] }): [number, number] {
  const t0 = it.t0 ?? 0;
  const dur = it.dur ?? 1;
  const last = Math.max(0, ...(it.contacts ?? []).map((c) => c.at));
  return [t0, t0 + Math.min(dur, Math.max(last, dur * 0.6))];
}

export const footCls = (f: Foot): string => (f === 'LF' ? 'lf' : 'rf');
export const stepLabel = (s: { n?: number | null; i?: number }): string => String(s.n ?? (s.i ?? 0) + 1);

export function stepText(s: Step): string {
  let t = (s.foot === 'LF' ? 'left' : 'right') + ' foot ' + dirText(s);
  if (s.count) t += ' on count ' + s.count;
  if (s.turn) t += `, turning ${Math.abs(Math.round(s.turn))} degrees ${s.turn > 0 ? 'right' : 'left'}`;
  if (s.noweight) t += ', no weight';
  return t;
}

export function dirText(s: Pick<Step, 'dir' | 'angle' | 'len'>): string {
  const d =
    s.dir === 'angle' ? `${Math.round(Math.abs(s.angle ?? 0))}° ${(s.angle ?? 0) < 0 ? 'left' : (s.angle ?? 0) > 0 ? 'right' : 'forward'}` : DIR_LABEL[s.dir];
  return s.dir === 'close' || s.dir === 'ip' ? d : `${d}, ${sizeName(s.len)}`;
}

export function describe(steps: Step[]): string {
  return steps.map((s) => `Step ${stepLabel(s)}: ${stepText(s)}.`).join(' ');
}

function turnText(d: number): string {
  if (Math.abs(d) < 0.5) return '';
  return `${Math.round(Math.abs(d))}°${d > 0 ? 'R' : 'L'}`;
}

/** Feet closer than this (strides) share one label. */
const STACK_R = 0.12;

/** One footprint group. (px, py) is the foot centre in pixels. */
/** Step number above the count, each in a fixed spot whether or not the other is shown. */
function labelTexts(px: number, py: number, num: string, cnt: string, cls: string): VNode[] {
  const t = (c: string, y: number, text: string) =>
    h('text', { class: (c + ' ' + cls).trim(), x: f1(px), y: f1(y), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, text);
  const out: VNode[] = [];
  if (num) out.push(t('num', py - 5, num));
  if (cnt) out.push(t('cnt', py + 8, cnt));
  return out;
}

function footprint(
  it: Item,
  px: number,
  py: number,
  sc: number,
  o: { ghost?: boolean; showZones?: boolean; num?: boolean; cnt?: boolean; extra?: string; sel?: boolean },
): VNode {
  const tf = `translate(${f1(px)} ${f1(py)}) rotate(${f1(it.rot)}) scale(${sc.toFixed(2)})`;
  const sw = (w: number) => (w / sc).toFixed(3);
  if (o.ghost) {
    return h(
      'g',
      { class: 'sn-ghost' + (it.fol ? ' fol' : ''), transform: tf },
      h('path', { class: 'foot ghost', d: FOOT, 'stroke-width': sw(1.4), 'stroke-dasharray': `${sw(4)} ${sw(3)}` }),
    );
  }
  const tap = !!it.noweight;
  const rp = !tap && it.dir === 'ip';
  const cls = footCls(it.foot) + (it.fol ? ' fol' : '') + (tap ? ' tap' : '') + (rp ? ' rep' : '');
  const zones: VNode[] = [];
  if (o.showZones !== false) {
    const zt = zoneTimes(it.contacts);
    const tv = [zt.h, zt.t].filter((v): v is number => v !== null);
    const first = tv.length ? Math.min(...tv) : 0;
    (['t', 'h'] as const).forEach((z) => {
      const at = zt[z];
      if (at !== null)
        zones.push(
          h('path', {
            class: `zone z${z} ${footCls(it.foot)} ${at === first ? 'first' : 'later'}`,
            d: z === 't' ? ZONE_T : ZONE_H,
            'data-at': ((it.t0 ?? 0) + at).toFixed(3),
          }),
        );
    });
  }
  const g = h(
    'g',
    {
      class: `fp ${cls}${o.sel ? ' sel' : ''}`,
      'data-i': it.i,
      'data-px': f1(px),
      'data-py': f1(py),
      'data-rot': f1(it.rot),
      'data-fol': it.fol ? 1 : undefined,
    },
    h(
      'g',
      { transform: tf },
      h('path', { class: 'halo', d: FOOT, 'stroke-width': sw(5) }),
      h('path', { class: `foot ${cls}`, d: FOOT, 'stroke-width': sw(rp ? 2.6 : 1.5), 'stroke-dasharray': tap ? `${sw(4)} ${sw(2.5)}` : undefined }),
      ...zones,
    ),
  );
  g.c.push(...labelTexts(px, py, o.num !== false ? stepLabel(it) : '', o.cnt !== false ? (it.count ?? '') : '', cls));
  if (o.extra) g.c.push(h('text', { class: 'turnlbl', x: f1(px + sc * 0.42), y: f1(py - sc * 0.3), 'dominant-baseline': 'central' }, o.extra));
  return g;
}

/** Arrowhead sizes (in stroke widths), largest first. Short arrows get smaller heads. */
const HEADS: [suffix: string, size: number][] = [
  ['', 6],
  ['-m', 4.6],
  ['-s', 3.4],
  ['-xs', 2.5],
];
const ARROW_STROKE = 1.6;

/** The marker id suffix for an arrow `px` long: the biggest head that leaves most of the arm showing. */
export function headFor(px: number): string {
  for (const [suffix, size] of HEADS) if (size * ARROW_STROKE <= px * 0.3) return suffix;
  return HEADS[HEADS.length - 1][0];
}

function markers(id: string): VNode {
  const mk = (foot: string, suffix: string, size: number) =>
    h(
      'marker',
      { id: `${id}-${foot}${suffix}`, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: size, markerHeight: size, orient: 'auto-start-reverse' },
      h('path', { d: 'M0 0 L10 5 L0 10 z', class: 'arrowhead ' + foot }),
    );
  return h(
    'defs',
    {},
    ['lf', 'rf'].flatMap((f) => HEADS.map(([suffix, size]) => mk(f, suffix, size))),
  );
}

/**
 * Movement canvas: every step where it lands, travel arrows, and the body path.
 * Used by the progression and panels layouts, and for the follow in split view.
 */
export function movementSVG(items: Item[], ghosts: Ghost[], o: FigureRenderOptions, aria: string, showStartEnd = true): VNode {
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  const grow = (x: number, y: number, pad: number) => {
    x0 = Math.min(x0, x - pad);
    x1 = Math.max(x1, x + pad);
    y0 = Math.min(y0, y - pad);
    y1 = Math.max(y1, y + pad);
  };
  items.forEach((i) => {
    grow(i.x, i.y, 0.55);
  });
  ghosts.forEach((g) => {
    grow(g.x, g.y, 0.55);
  });
  (o.candidates ?? []).forEach((c) => {
    grow(c.x, c.y, 0.6);
  });
  if (!Number.isFinite(x0)) {
    x0 = -1;
    x1 = 1;
    y0 = -1;
    y1 = 1;
  }
  if (showStartEnd) y0 -= 0.25; // room for the facing indicator
  let PX = o.scale;
  const maxW = 760;
  const maxH = 820;
  PX = Math.max(24, Math.min(PX, maxW / (x1 - x0), maxH / (y1 - y0)));
  // hold-change labels: placed beside their foot, then the drawing grows to fit them
  const holdMarks = o.showHold ? placeHoldMarks(items, ghosts, PX) : [];
  if (holdMarks.length) {
    for (const m of holdMarks) {
      grow(m.x, m.y, 0);
      grow(m.x - m.w / 2 - 0.05, m.y - m.h / 2 - 0.05, 0);
      grow(m.x + m.w / 2 + 0.05, m.y + m.h / 2 + 0.05, 0);
    }
    PX = Math.max(24, Math.min(o.scale, maxW / (x1 - x0), maxH / (y1 - y0)));
  }
  const W = Math.round((x1 - x0) * PX);
  const H = Math.round((y1 - y0) * PX);
  const X = (x: number) => (x - x0) * PX;
  const Y = (y: number) => (y - y0) * PX;
  const sc = PX * 0.5;
  const id = nextId('snm');
  const layers: VNode[] = [markers(id)];

  // faint stride grid
  const grid: VNode[] = [];
  for (let gx = Math.ceil(x0); gx <= x1; gx++) for (let gy = Math.ceil(y0); gy <= y1; gy++) grid.push(h('circle', { cx: f1(X(gx)), cy: f1(Y(gy)), r: 1.2 }));
  layers.push(h('g', { class: 'sn-grid' }, grid));

  // ghosts
  ghosts.forEach((g) => {
    layers.push(footprint(g, X(g.x), Y(g.y), sc, { ghost: true }));
  });

  // travel arrows
  if (o.showArrows) {
    const arrows: VNode[] = [];
    for (const it of items) {
      if (!it.from) continue;
      const dx = it.x - it.from.x;
      const dy = it.y - it.from.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.2) continue;
      const ux = dx / d,
        uy = dy / d;
      const a = 0.18,
        b = Math.min(0.42, d * 0.45);
      const sx = it.from.x + ux * a,
        sy = it.from.y + uy * a;
      const ex = it.x - ux * b,
        ey = it.y - uy * b;
      if (Math.hypot(ex - sx, ey - sy) < 0.05) continue;
      // slight bow so overlapping back-and-forth arrows separate; proportional to the arrow's
      // length (about 8% sag, at most 0.08 strides) so short arrows stay nearly straight
      const bow = Math.min(0.08, Math.hypot(ex - sx, ey - sy) * 0.16);
      const mx = (sx + ex) / 2 - uy * bow,
        my = (sy + ey) / 2 + ux * bow;
      arrows.push(
        h('path', {
          class: `sn-arrow ${footCls(it.foot)}${it.fol ? ' fol' : ''}`,
          'data-i': it.i,
          d: `M${f1(X(sx))} ${f1(Y(sy))} Q${f1(X(mx))} ${f1(Y(my))} ${f1(X(ex))} ${f1(Y(ey))}`,
          'marker-end': `url(#${id}-${footCls(it.foot)}${headFor(Math.hypot(X(ex) - X(sx), Y(ey) - Y(sy)))})`,
        }),
      );
    }
    layers.push(h('g', { class: 'sn-arrows' }, arrows));
  }

  // footprints, with stacked labels where feet land on the same spot
  // grouped by distance, not a grid, so two nearly equal spots never get separate labels
  const groupOf = new Map<Item, Item[]>();
  const groups: Item[][] = [];
  for (const it of items) {
    const g = groups.find((gr) => gr[0].foot === it.foot && !!gr[0].fol === !!it.fol && Math.hypot(gr[0].x - it.x, gr[0].y - it.y) < STACK_R);
    if (g) g.push(it);
    else groups.push([it]);
    groupOf.set(it, g ?? groups[groups.length - 1]);
  }
  const stackLabels: VNode[] = [];
  for (const it of items) {
    const g = groupOf.get(it)!;
    const stacked = g.length > 1;
    const turn = it.rot0 !== undefined ? turnText(norm(it.rot - it.rot0)) : '';
    layers.push(
      footprint(it, X(it.x), Y(it.y), sc, {
        showZones: o.showZones,
        num: !stacked && o.showNumbers,
        cnt: !stacked && o.showCounts,
        extra: turn,
        sel: !it.fol && o.selected !== undefined && it.i === o.selected,
      }),
    );
    if ((o.showNumbers || o.showCounts) && stacked && g[g.length - 1] === it) {
      const [lx, ly] = [X(g[0].x), Y(g[0].y)];
      // the joined label ("1·4·7"), plus each step's own label, which replaces it while that
      // step is the active one during playback
      stackLabels.push(
        h(
          'g',
          { class: 'stack' },
          h(
            'g',
            { class: `stacklbl ${footCls(it.foot)}${it.fol ? ' fol' : ''}` },
            labelTexts(lx, ly, o.showNumbers ? g.map(stepLabel).join('·') : '', o.showCounts ? g.map((s) => s.count || '–').join('·') : '', ''),
          ),
          g.map((s) =>
            h(
              'g',
              { class: `stackone ${footCls(s.foot)}${s.fol ? ' fol' : ''}`, 'data-i': s.i },
              labelTexts(lx, ly, o.showNumbers ? stepLabel(s) : '', o.showCounts ? (s.count ?? '') : '', ''),
            ),
          ),
        ),
      );
    }
  }
  layers.push(...stackLabels);

  const topLabels: VNode[] = []; // weight-step labels, drawn above both lines
  // weight: one transfer segment per step, from the standing foot to the weight point after it.
  // Always emitted (hidden unless the layer is on) so playback can glide the weight marker.
  for (const fol of [false, true]) {
    const its = items.filter((i) => !!i.fol === fol && i.wx !== undefined && i.before);
    if (!its.length) continue;
    const segs: VNode[] = [];
    const labelMap = new Map<string, { x: number; y: number; its: Item[] }>();
    const pts: [number, number][] = [[its[0].before!.x, its[0].before!.y]];
    const ptI: (number | undefined)[] = [undefined];
    for (const it of its) {
      const x1 = X(it.before!.x),
        y1 = Y(it.before!.y),
        x2 = X(it.wx!),
        y2 = Y(it.wy!);
      const [ta, tb] = transferWindow(it);
      segs.push(
        h('line', {
          class: 'sn-wseg',
          'data-i': it.i,
          'data-fol': fol ? 1 : undefined,
          x1: f1(x1),
          y1: f1(y1),
          x2: f1(x2),
          y2: f1(y2),
          'data-ta': ta.toFixed(3),
          'data-tb': tb.toFixed(3),
        }),
      );
      const last = pts[pts.length - 1];
      if (Math.hypot(last[0] - it.wx!, last[1] - it.wy!) > 1e-6) {
        pts.push([it.wx!, it.wy!]);
        ptI.push(it.i);
        if (o.showWeight && o.showNumbers && Math.hypot(x2 - x1, y2 - y1) > 18) {
          // transfers over the same stretch (either direction) share one label
          const k = [
            [Math.round(x1), Math.round(y1)],
            [Math.round(x2), Math.round(y2)],
          ]
            .map((p) => p.join(','))
            .sort()
            .join('|');
          const prev = labelMap.get(k);
          if (prev) prev.its.push(it);
          else labelMap.set(k, { x: (x1 + x2) / 2, y: (y1 + y2) / 2, its: [it] });
        }
      }
    }
    const labels = [...labelMap.values()].map(({ x, y, its: g }) => {
      const text = g.map(stepLabel).join('·');
      const w = Math.max(15, text.length * 6 + 7);
      // each step in the group gets its own copy so playback can light the active one
      return h(
        'g',
        { class: 'sn-wlbl' + (fol ? ' fol' : ''), transform: `translate(${f1(x)} ${f1(y)})` },
        h('rect', { x: f1(-w / 2), y: -7.5, width: f1(w), height: 15, rx: 7.5 }),
        h('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, text),
        g.map((it) =>
          h(
            'g',
            { class: 'sn-wlbl-on', 'data-i': it.i },
            h('rect', { x: -7.5, y: -7.5, width: 15, height: 15, rx: 7.5 }),
            h('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, stepLabel(it)),
          ),
        ),
      );
    });
    if (o.showWeight) {
      const P = (p: [number, number]) => `${f1(X(p[0]))},${f1(Y(p[1]))}`;
      if (pts.length > 1) layers.push(h('polyline', { class: 'sn-weight' + (fol ? ' fol' : ''), points: pts.map(P).join(' ') }));
      layers.push(
        h(
          'g',
          { class: 'sn-weightpts' + (fol ? ' fol' : '') },
          pts.map((p, k) => h('circle', { cx: f1(X(p[0])), cy: f1(Y(p[1])), r: 2.6, 'data-i': ptI[k] })),
        ),
      );
      topLabels.push(...labels);
    }
    layers.push(h('g', { class: 'sn-wsegs' + (o.showWeight ? ' on' : '') + (fol ? ' fol' : '') }, segs));
  }

  // body-centre path per dancer, drawn above the feet so they never hide it: polyline, a node per step, and timed segments for playback
  if (o.showPath) {
    for (const fol of [false, true]) {
      const its = items.filter((i) => !!i.fol === fol && i.cx !== undefined);
      if (!its.length) continue;
      const gh = ghosts.filter((g) => !!g.fol === fol);
      const start: [number, number] = gh.length === 2 ? [(gh[0].x + gh[1].x) / 2, (gh[0].y + gh[1].y) / 2] : [its[0].cx!, its[0].cy!];
      const pts: [number, number][] = [start, ...its.map((i): [number, number] => [i.cx!, i.cy!])];
      layers.push(h('polyline', { class: 'sn-path' + (fol ? ' fol' : ''), points: pts.map(([x, y]) => `${f1(X(x))},${f1(Y(y))}`).join(' ') }));
      layers.push(
        h(
          'g',
          { class: 'sn-pathpts' + (fol ? ' fol' : '') },
          pts.map(([x, y], k) => h('circle', { cx: f1(X(x)), cy: f1(Y(y)), r: 2.2, 'data-i': k ? its[k - 1].i : undefined })),
        ),
      );
      layers.push(
        h(
          'g',
          { class: 'sn-psegs' + (fol ? ' fol' : '') },
          its.map((it, k) => {
            const [ta, tb] = transferWindow(it);
            return h('line', {
              class: 'sn-pseg',
              'data-i': it.i,
              'data-fol': fol ? 1 : undefined,
              x1: f1(X(pts[k][0])),
              y1: f1(Y(pts[k][1])),
              x2: f1(X(pts[k + 1][0])),
              y2: f1(Y(pts[k + 1][1])),
              'data-ta': ta.toFixed(3),
              'data-tb': tb.toFixed(3),
            });
          }),
        ),
      );
    }
    if (o.showMarker) layers.push(h('circle', { class: 'bdot', r: 4, cx: -20, cy: -20 }));
  }

  layers.push(...topLabels);

  // hold and arms: a label at each step that changes them
  if (holdMarks.length) {
    layers.push(
      h(
        'g',
        { class: 'sn-holds' },
        holdMarks.map((m) => {
          const it = m.it;
          const ux = it.x - m.x,
            uy = it.y - m.y,
            d = Math.hypot(ux, uy) || 1;
          const ex = it.x - (ux / d) * 0.24,
            ey = it.y - (uy / d) * 0.24; // stop at the foot's edge
          const w = m.text.length * 6.4 + 12;
          return h(
            'g',
            { class: 'sn-hold', 'data-i': it.i },
            h('title', {}, `Step ${stepLabel(it)}: → ${frameText(it.frame!, it.frameChange, it.framePrev)}`),
            h('line', { class: 'sn-holdtick', x1: f1(X(m.x)), y1: f1(Y(m.y)), x2: f1(X(ex)), y2: f1(Y(ey)) }),
            h('rect', { x: f1(X(m.x) - w / 2), y: f1(Y(m.y) - 8.5), width: f1(w), height: 17, rx: 8.5 }),
            h('text', { x: f1(X(m.x)), y: f1(Y(m.y)), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, m.text),
          );
        }),
      ),
    );
  }

  // editor: where the next step could go
  if (o.candidates?.length) {
    layers.push(
      h(
        'g',
        { class: 'sn-cands' },
        o.candidates.map((c) => {
          const px = X(c.x),
            py = Y(c.y);
          return h(
            'g',
            { class: `sn-cand ${footCls(c.foot)}`, 'data-dir': c.dir, role: 'button', tabindex: 0, 'aria-label': `Add ${c.foot} ${c.label}` },
            h(
              'g',
              { transform: `translate(${f1(px)} ${f1(py)}) rotate(${f1(c.rot)}) scale(${sc.toFixed(2)})` },
              h('path', { class: 'foot', d: FOOT, 'stroke-width': (1.4 / sc).toFixed(3), 'stroke-dasharray': `${(4 / sc).toFixed(3)} ${(3 / sc).toFixed(3)}` }),
            ),
            h('text', { class: 'sn-candlbl', x: f1(px), y: f1(py), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, c.label),
            c.key
              ? h('text', { class: 'sn-candkey', x: f1(px), y: f1(py + 11), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, c.key.toUpperCase())
              : null,
          );
        }),
      ),
    );
  }

  // facing at the start, centred above the drawing (the arrow sits just right of centre so
  // the "facing ↑" pair as a whole is centred)
  if (showStartEnd) {
    const lg = ghosts.filter((g) => !g.fol);
    const r = lg.length ? lg[0].rot : 0;
    layers.push(
      h(
        'g',
        { class: 'sn-facing start', transform: `translate(${f1(W / 2 + 24)} 16)` },
        h('g', { transform: `rotate(${f1(r)})` }, h('path', { d: 'M0 9 L0 -8 M-5 -3 L0 -9 L5 -3', class: 'chev' })),
        h('text', { x: -10, y: 4, 'text-anchor': 'end', class: 'chevlbl' }, 'facing'),
      ),
    );
  }

  if (o.showMarker) layers.push(h('circle', { class: 'dot', r: 5, cx: -20, cy: -20 }));
  return h(
    'svg',
    { class: 'sn-svg sn-move', width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': aria, xmlns: 'http://www.w3.org/2000/svg' },
    layers,
  );
}

interface HoldMark {
  it: Item;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where each hold-change label goes, in strides: the first spot around its foot (upper left,
 * above, left, upper right, right, below) that misses every foot and earlier label.
 */
function placeHoldMarks(items: Item[], ghosts: Ghost[], PX: number): HoldMark[] {
  const R = 0.3; // a foot, as a circle around its centre
  const feet = [...items, ...ghosts];
  const out: HoldMark[] = [];
  const hits = (x: number, y: number, w: number, hh: number) => {
    const gap = 0.04;
    for (const f of feet) {
      const dx = Math.max(Math.abs(f.x - x) - w / 2, 0),
        dy = Math.max(Math.abs(f.y - y) - hh / 2, 0);
      if (Math.hypot(dx, dy) < R + gap) return true;
    }
    return out.some((m) => Math.abs(m.x - x) < (m.w + w) / 2 + gap && Math.abs(m.y - y) < (m.h + hh) / 2 + gap);
  };
  for (const it of items) {
    if (it.fol || !it.frame || !it.frameChange?.length) continue;
    const text = frameShort(it.frame, it.frameChange, it.framePrev);
    if (!text) continue;
    const w = (text.length * 6.4 + 12) / PX,
      hh = 17 / PX;
    const spots: [number, number][] = [
      [-(0.12 + w / 2), -(0.34 + hh / 2)],
      [0, -(0.42 + hh / 2)],
      [-(0.3 + w / 2), 0],
      [0.12 + w / 2, -(0.34 + hh / 2)],
      [0.3 + w / 2, 0],
      [0, 0.44 + hh / 2],
      [-(0.12 + w / 2), 0.34 + hh / 2],
      [0.12 + w / 2, 0.34 + hh / 2],
    ];
    let pick = spots[0];
    for (const [k, sp] of spots.entries()) {
      if (!hits(it.x + sp[0], it.y + sp[1], w, hh)) {
        pick = sp;
        break;
      }
      // nothing free close by: try twice as far out before giving up
      if (k === spots.length - 1) {
        const far = spots.map(([dx, dy]): [number, number] => [dx * 1.8, dy * 1.8]).find(([dx, dy]) => !hits(it.x + dx, it.y + dy, w, hh));
        if (far) pick = far;
      }
    }
    out.push({ it, text, x: it.x + pick[0], y: it.y + pick[1], w, h: hh });
  }
  return out;
}

const flip = <T extends Item | Ghost>(it: T): T => ({
  ...it,
  x: -it.x,
  y: -it.y,
  rot: it.rot + 180,
  rot0: (it as Item).rot0 !== undefined ? (it as Item).rot0! + 180 : undefined,
  cx: (it as Item).cx !== undefined ? -(it as Item).cx! : undefined,
  cy: (it as Item).cy !== undefined ? -(it as Item).cy! : undefined,
  from: (it as Item).from ? { x: -(it as Item).from!.x, y: -(it as Item).from!.y } : undefined,
  wx: (it as Item).wx !== undefined ? -(it as Item).wx! : undefined,
  wy: (it as Item).wy !== undefined ? -(it as Item).wy! : undefined,
  before: (it as Item).before ? { ...(it as Item).before!, x: -(it as Item).before!.x, y: -(it as Item).before!.y } : undefined,
});

function followItems(steps: Step[]): Item[] {
  return steps.filter((s) => s.f).map((s) => ({ ...s.f!, n: s.n, i: s.i, count: s.count, fol: true }));
}

function movementParts(steps: Step[], ghosts: Ghost[], o: FigureRenderOptions): VNode {
  const leadGhosts = ghosts.filter((g) => !g.fol);
  const lead = () => movementSVG(steps, leadGhosts, o, describe(steps));
  if (o.partner === 'none' || !steps.some((s) => s.f)) return lead();
  const fol = followItems(steps);
  if (o.partner === 'follow') {
    // the follow's own view: turned to face up, and drawn at full strength
    const own = <T extends Item | Ghost>(it: T): T => ({ ...flip(it), fol: false });
    return movementSVG(fol.map(own), ghosts.filter((g) => g.fol).map(own), o, 'Follow: ' + describe(steps.map((s) => s.f!)));
  }
  if (o.partner === 'overlay') {
    return movementSVG([...steps, ...fol], ghosts, o, describe(steps) + ' Follow steps are drawn lighter with italic numbers.');
  }
  const fsvg = movementSVG(fol.map(flip), ghosts.filter((g) => g.fol).map(flip), o, 'Follow: ' + describe(steps.map((s) => s.f!)));
  return h('div', { class: 'pair' }, h('div', {}, h('div', { class: 'role' }, 'Lead'), lead()), h('div', {}, h('div', { class: 'role' }, 'Follow'), fsvg));
}

/* ---------- in-place (relative) layout ---------- */

/** Express a world point in the frame of the standing foot before step s, facing up. */
function local(s: Step, p: Point): Point {
  const [x, y] = rotate(p.x - s.before.x, p.y - s.before.y, -s.rot0);
  return { x, y };
}

function inPlaceSVG(s: Step, R: number, fol: boolean, o: FigureRenderOptions): VNode {
  const size = 132;
  const PX = size / (2 * R);
  const C = size / 2;
  const X = (x: number) => C + x * PX;
  const Y = (y: number) => C + y * PX;
  const sc = PX * 0.55;
  const id = nextId('sni');
  const land = local(s, s);
  const from = local(s, s.from);
  const turn = norm(s.rot - s.rot0);
  const it: Item = { ...s, x: land.x, y: land.y, rot: turn, fol };
  const parts: VNode[] = [markers(id)];
  // crosshair through the standing foot: forward axis and side axis
  parts.push(h('g', { class: 'sn-axes' }, h('line', { x1: C, y1: 4, x2: C, y2: size - 4 }), h('line', { x1: 4, y1: C, x2: size - 4, y2: C })));
  // standing foot (weight)
  parts.push(
    h(
      'g',
      { class: 'sn-standing ' + footCls(s.before.foot), transform: `translate(${C} ${C}) scale(${sc.toFixed(2)})` },
      h('path', { class: 'foot standing ' + footCls(s.before.foot), d: FOOT, 'stroke-width': (1.4 / sc).toFixed(3) }),
    ),
  );
  // where the moving foot was
  if (s.dir !== 'ip' && Math.hypot(from.x - land.x, from.y - land.y) > 0.05)
    parts.push(footprint({ foot: s.foot, x: from.x, y: from.y, rot: 0, fol }, X(from.x), Y(from.y), sc, { ghost: true }));
  const d = Math.hypot(land.x - from.x, land.y - from.y);
  if (d > 0.2 && o.showArrows) {
    const ux = (land.x - from.x) / d,
      uy = (land.y - from.y) / d;
    const b = Math.min(0.42, d * 0.45);
    const x1 = X(from.x + ux * 0.15),
      y1 = Y(from.y + uy * 0.15),
      x2 = X(land.x - ux * b),
      y2 = Y(land.y - uy * b);
    parts.push(
      h('path', {
        class: `sn-arrow ${footCls(s.foot)}`,
        d: `M${f1(x1)} ${f1(y1)} L${f1(x2)} ${f1(y2)}`,
        'marker-end': `url(#${id}-${footCls(s.foot)}${headFor(Math.hypot(x2 - x1, y2 - y1))})`,
      }),
    );
  }
  parts.push(footprint(it, X(land.x), Y(land.y), sc, { num: o.showNumbers, cnt: o.showCounts, showZones: o.showZones }));
  // facing arrow at the top
  parts.push(h('path', { class: 'sn-forward', d: `M${C - 5} 13 L${C} 5 L${C + 5} 13` }));
  if (Math.abs(turn) > 0.5) {
    const r = 0.95 * C;
    const a1 = -90,
      a2 = -90 + Math.max(-150, Math.min(150, turn));
    const p = (a: number) => [C + r * Math.cos((a * Math.PI) / 180), C + r * Math.sin((a * Math.PI) / 180)];
    const [ax, ay] = p(a1),
      [bx, by] = p(a2);
    parts.push(
      h('path', {
        class: 'sn-turnarc',
        d: `M${f1(ax)} ${f1(ay)} A${f1(r)} ${f1(r)} 0 0 ${turn > 0 ? 1 : 0} ${f1(bx)} ${f1(by)}`,
        'marker-end': `url(#${id}-${footCls(s.foot)})`,
      }),
    );
  }
  if (o.showMarker) parts.push(h('circle', { class: 'dot', r: 5, cx: -20, cy: -20 }));
  return h(
    'svg',
    {
      class: 'sn-svg sn-local',
      width: size,
      height: size,
      viewBox: `0 0 ${size} ${size}`,
      role: 'img',
      'aria-label': `Step ${stepLabel(s)}: ${stepText(s)}.`,
      xmlns: 'http://www.w3.org/2000/svg',
    },
    parts,
  );
}

function inPlace(model: FigureModel, o: FigureRenderOptions): VNode {
  const hasFol = model.steps.some((s) => s.f);
  const onlyFol = o.partner === 'follow' && hasFol;
  const showFol = o.partner !== 'none' && hasFol && !onlyFol;
  let R = 1.1;
  const all = onlyFol ? model.steps.map((s) => s.f!) : showFol ? model.steps.flatMap((s) => [s, s.f!]) : model.steps;
  for (const s of all) {
    for (const p of [local(s, s), local(s, s.from)]) R = Math.max(R, Math.abs(p.x) + 0.6, Math.abs(p.y) + 0.6);
  }
  R = Math.min(R, 3);
  const cards = model.steps.map((lead) => {
    const s: Step = onlyFol ? { ...lead.f!, i: lead.i, n: lead.n, count: lead.count } : lead;
    const turn = norm(s.rot - s.rot0);
    return h(
      'div',
      { class: 'sn-card', 'data-i': s.i },
      h(
        'div',
        { class: 'sn-cardhead' },
        h('b', {}, stepLabel(s)),
        ' ',
        h('span', { class: footCls(s.foot) + 'x' }, s.foot),
        ' ',
        s.dir === 'angle' ? `${s.angle! > 0 ? '+' : ''}${Math.round(s.angle!)}°` : s.dir,
        s.count ? h('span', { class: 'sn-cardcnt' }, s.count) : null,
      ),
      inPlaceSVG(s, R, false, o),
      h(
        'div',
        { class: 'sn-cardfoot' },
        [s.dir === 'close' || s.dir === 'ip' ? '' : sizeName(s.len), turnText(turn), s.noweight ? 'no weight' : ''].filter(Boolean).join(' · ') || ' ',
      ),
      o.showHold && s.frame && s.frameChange?.length ? h('div', { class: 'sn-cardhold' }, '→ ' + frameText(s.frame, s.frameChange, s.framePrev)) : null,
      showFol
        ? h(
            'div',
            { class: 'sn-cardfol' },
            h('div', { class: 'role' }, `Follow: ${s.f!.foot} ${s.f!.dir === 'angle' ? Math.round(s.f!.angle!) + '°' : s.f!.dir}`),
            inPlaceSVG({ ...s.f!, i: s.i, n: s.n }, R, true, o),
          )
        : null,
    );
  });
  return h('div', { class: 'sn-cards' }, cards);
}

/* ---------- figure entry ---------- */

export function chips(model: { meta: Record<string, string>; dance: FigureModel['dance']; meter: number; tempo: number; endAlign?: string }): VNode[] {
  const m = model.meta;
  const c: string[] = [];
  if (model.dance) c.push(model.dance.label);
  else if (m.dance) c.push(m.dance);
  c.push(`${model.meter}/bar · ${Math.round(model.tempo)} bpm`);
  if (m.timing) c.push('timing ' + m.timing);
  if (m.enter || m.exit) c.push(`${m.enter ? m.enter.toUpperCase() : 'LOD'} → ${m.exit ? m.exit.toUpperCase() : (model.endAlign ?? '?')}`);
  if (m.level) c.push(m.level);
  return c.map((x) => h('span', { class: 'chip' }, x));
}

export function figureView(model: FigureModel, o: FigureRenderOptions): VNode {
  let body: VNode;
  if (o.layout === 'in-place') body = inPlace(model, o);
  else if (o.layout === 'panels' && model.panels.length > 1) {
    body = h(
      'div',
      { class: 'panels' },
      model.panels.map((p) => h('div', { class: 'panel' }, p.label ? h('div', { class: 'plabel' }, p.label) : null, movementParts(p.steps, p.ghosts, o))),
    );
  } else {
    const labels = model.panels.filter((p) => p.label).map((p) => `${stepLabel(p.steps[0])}: ${p.label}`);
    body = h(
      'div',
      { class: 'panels' },
      h('div', { class: 'panel' }, movementParts(model.steps, model.start, o)),
      labels.length
        ? h(
            'div',
            { class: 'sn-phrases' },
            labels.map((l) => h('span', { class: 'chip' }, l)),
          )
        : null,
    );
  }
  const hold = frameText(model.frame0);
  return h(
    'div',
    { class: 'sn-fig' },
    h(
      'div',
      { class: 'figmeta' },
      h('strong', {}, model.name),
      ...chips(model),
      hold ? h('span', { class: 'chip sn-holdchip', title: 'Hold at the start' }, 'hold: ' + hold) : null,
    ),
    body,
  );
}

export function legend(model: FigureModel, o: FigureRenderOptions): VNode {
  const ss = model.steps;
  const items: (VNode | null)[] = [
    h('span', {}, h('i', { class: 'sw lf' }), 'left foot'),
    h('span', {}, h('i', { class: 'sw rf' }), 'right foot'),
    o.layout === 'in-place' ? h('span', {}, h('i', { class: 'sw st' }), 'standing foot') : h('span', {}, h('i', { class: 'sw gh' }), 'start position'),
    ss.some((s) => s.noweight) ? h('span', {}, h('i', { class: 'sw tap' }), 'no weight (tap)') : null,
    ss.some((s) => !s.noweight && s.dir === 'ip') ? h('span', {}, h('i', { class: 'sw rep' }), 'replace in place') : null,
    o.partner === 'overlay' ? h('span', {}, h('em', {}, 'italic'), ' = follow') : null,
    o.layout !== 'in-place' && o.showPath ? h('span', {}, h('i', { class: 'sw ln path' }), 'body path (between the feet)') : null,
    o.layout !== 'in-place' && o.showWeight ? h('span', {}, h('i', { class: 'sw ln weight' }), 'weight (over the weight-bearing foot)') : null,
    h(
      'span',
      {},
      o.layout === 'in-place'
        ? 'Each diagram is the dancer’s own view, facing up, centred on the standing foot.'
        : 'Up is the facing at the start.' + (o.showArrows ? ' Arrows show each foot’s travel.' : ''),
    ),
  ];
  return h('div', { class: 'sn-legend' }, items);
}
