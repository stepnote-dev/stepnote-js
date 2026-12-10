import { fwText } from '../core/contacts';
import { frameText, posName } from '../core/frame';
import type { Diagnostic, FigureModel, RoutineModel, Step } from '../core/types';
import { alignName } from '../core/util';
import { chips, dirText, FOOT, footCls, stepLabel, stepText } from './figure';
import { LabelPlacer, LEADER_MIN } from './labels';
import { f1, h, type VNode } from './vnode';

/* ---------- timeline ---------- */
export function timelineView(model: FigureModel | RoutineModel): VNode {
  const steps = model.steps;
  const PX = 56;
  const GAP = 10; // extra space at each bar line, so bars are easy to tell apart
  const total = Math.max(1, model.total);
  const first = steps[0]?._pos != null ? Math.floor(steps[0]._pos) : 0;
  const barOf = (t: number) => Math.floor((first + t) / model.meter + 1e-9) - Math.floor(first / model.meter);
  /** x for a beat position; `end` keeps a span ending on a bar line out of the next gap. */
  const X = (t: number, end = false) => t * PX + GAP * barOf(end ? t - 1e-6 : t);
  const ruler: VNode[] = [];
  for (let b = 0; b < Math.ceil(total); b++) {
    const c = ((first + b) % model.meter) + 1;
    ruler.push(h('span', { class: 'beat' + (c === 1 ? ' bar' : ''), style: `left:${X(b)}px;width:${PX}px` }, c));
  }
  const blocks = steps.map((s) =>
    h(
      'span',
      {
        class: `tb ${footCls(s.foot)}${s.noweight ? ' tap' : s.dir === 'ip' ? ' rep' : ''}`,
        'data-i': s.i,
        style: `left:${f1(X(s.t0))}px;width:${f1(Math.max(8, X(s.t0 + s.dur, true) - X(s.t0) - 3))}px`,
        title: stepText(s) + (s.contacts.length ? '. Foot: ' + fwText(s) : ''),
      },
      stepLabel(s),
      h('small', {}, s.foot + (s.count ? ' ' + s.count : '')),
      s.contacts.map((c) => h('i', { class: 'cl', 'data-at': (s.t0 + c.at).toFixed(3), style: `left:${f1(X(s.t0 + c.at) - X(s.t0) + 4)}px` }, c.atom)),
    ),
  );
  const holds = model.kind === 'figure' ? holdStrip(model, X) : null;
  return h(
    'div',
    { class: 'sn-tl' },
    h(
      'div',
      { class: 'tl-in' + (holds ? ' has-holds' : ''), style: `width:${f1(X(Math.ceil(total), true))}px` },
      h('div', { class: 'ruler' }, ruler),
      h('div', { class: 'blocks' }, blocks),
      holds,
    ),
  );
}

/** The position in effect across the counts, with a tick where the hands or arms change. */
function holdStrip(model: FigureModel, X: (t: number, end?: boolean) => number): VNode | null {
  const steps = model.steps;
  if (!model.frame0.pos && !steps.some((s) => s.frame?.pos)) return null;
  const segs: { pos: string; t0: number; t1: number; i: number }[] = [];
  let cur = { pos: model.frame0.pos, t0: 0, t1: 0, i: 0 };
  steps.forEach((s, k) => {
    if (!s.frameChange?.includes('pos')) return;
    if (k > 0) {
      cur.t1 = s.t0;
      segs.push(cur);
    }
    cur = { pos: s.frame!.pos, t0: k > 0 ? s.t0 : 0, t1: 0, i: s.i };
  });
  cur.t1 = Math.max(1, model.total);
  segs.push(cur);
  const ticks = steps.filter((s) => s.frameChange?.some((c) => c !== 'pos'));
  return h(
    'div',
    { class: 'holds' },
    segs.map((g) =>
      h(
        'span',
        {
          class: 'hseg' + (g.pos ? '' : ' none'),
          'data-i': g.i,
          style: `left:${f1(X(g.t0))}px;width:${f1(Math.max(8, X(g.t1, true) - X(g.t0) - 3))}px`,
          title: g.pos ? posName(g.pos) : 'Position not stated',
        },
        g.pos ? posName(g.pos) : '',
      ),
    ),
    ticks.map((s) =>
      h('i', {
        class: 'htick',
        'data-i': s.i,
        style: `left:${f1(X(s.t0) + 2)}px`,
        title: `Step ${stepLabel(s)}: → ${frameText(
          s.frame!,
          s.frameChange!.filter((c) => c !== 'pos'),
          s.framePrev,
        )}`,
      }),
    ),
  );
}

/* ---------- step table ---------- */
function annot(s: Step): string {
  const a: string[] = [];
  if (s.hold) a.push('hold ' + s.hold);
  if (s.cbm) a.push('CBM');
  if (s.cbmp) a.push('CBMP');
  if (s.pivot) a.push('pivot');
  if (s.sway && s.sway !== '0' && s.sway !== 'NONE') a.push('sway ' + s.sway);
  if (s.rf) a.push(({ rise: '↑ rise', up: '↑ rise', lower: '↓ lower', down: '↓ lower' } as Record<string, string>)[s.rf] ?? s.rf);
  if (s.noweight) a.push('no weight');
  return a.join(' · ');
}

export function tableView(model: FigureModel): VNode {
  const steps = model.steps;
  const hdr = ['#', 'Foot', 'Move', 'Count', 'Beats', 'Footwork', 'Body', 'Hold', 'Turn', 'Note'];
  const start = frameText(model.frame0);
  const rows = steps.map((s, k): (string | VNode)[] => {
    const tn = s.turn ? `${Math.abs(Math.round(s.turn * 10) / 10)}° ${s.turn > 0 ? 'R' : 'L'}` : '';
    const al = s.align != null ? '→ ' + alignName(s.align) : '';
    const hold =
      s.frame && s.frameChange?.length
        ? h('span', { class: 'sn-holdcell' }, '→ ' + frameText(s.frame, s.frameChange, s.framePrev))
        : k === 0 && start
          ? h('span', { class: 'sn-holdstart', title: 'Hold at the start' }, start)
          : '';
    return [
      stepLabel(s),
      s.foot,
      dirText(s),
      s.count,
      String(Math.round(s.dur * 100) / 100),
      fwText(s),
      annot(s),
      hold,
      [tn, al].filter(Boolean).join(' '),
      s.note,
    ];
  });
  const used = hdr.map((_, i) => i < 5 || rows.some((r) => r[i] !== ''));
  return h(
    'div',
    { class: 'sn-tblwrap' },
    h(
      'table',
      { class: 'sn-tbl' },
      h(
        'thead',
        {},
        h(
          'tr',
          {},
          hdr.filter((_, i) => used[i]).map((x) => h('th', {}, x)),
        ),
      ),
      h(
        'tbody',
        {},
        rows.map((r, k) =>
          h(
            'tr',
            { 'data-i': steps[k].i },
            r.filter((_, i) => used[i]).map((c) => h('td', {}, c)),
          ),
        ),
      ),
    ),
  );
}

/* ---------- diagnostics ---------- */
export function diagView(diag: Diagnostic[]): VNode {
  if (!diag.length) return h('div', { class: 'sn-diag ok' }, 'No problems found.');
  return h(
    'ul',
    { class: 'sn-diag' },
    diag.map((d) =>
      h(
        'li',
        { class: d.level },
        h('b', {}, `${d.level === 'error' ? 'Error' : 'Warning'} ${d.code}`),
        ` line ${d.line}: ${d.msg}`,
        d.hint ? h('span', { class: 'hint' }, ' ' + d.hint) : null,
      ),
    ),
  );
}

/* ---------- routine floor plan ---------- */
export function floorView(model: RoutineModel, selectedLine?: number): VNode {
  const R = model.room;
  const PPM = Math.min(46, 620 / R.W);
  const pad = 34;
  const vw = Math.round(R.W * PPM + pad * 2);
  const vh = Math.round(R.H * PPM + pad * 2);
  const X = (m: number) => pad + m * PPM;
  const Y = (m: number) => pad + (R.H - m) * PPM;
  const toM = (sx: number, sy: number) => [sx * R.stride, R.H - sy * R.stride];
  const parts: VNode[] = [];
  parts.push(
    h(
      'defs',
      {},
      h(
        'marker',
        { id: 'snLodA', viewBox: '0 0 8 8', refX: 6, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto' },
        h('path', { d: 'M0 0 L8 4 L0 8 z', class: 'lodhead' }),
      ),
    ),
  );
  parts.push(h('rect', { class: 'room', x: pad, y: pad, width: f1(R.W * PPM), height: f1(R.H * PPM), rx: 2 }));
  const ins = 16;
  const x0 = pad + ins,
    x1 = pad + R.W * PPM - ins,
    y0 = pad + ins,
    y1 = pad + R.H * PPM - ins;
  parts.push(h('path', { class: 'lodline', 'marker-end': 'url(#snLodA)', d: `M${f1(x0)} ${f1(y1)} H${f1(x1)} V${f1(y0)} H${f1(x0)} V${f1(y1 - 40)}` }));
  parts.push(h('text', { class: 'lodtxt', x: f1((x0 + x1) / 2), y: f1(y1 - 5), 'text-anchor': 'middle' }, 'LOD ↺'));
  parts.push(h('text', { class: 'lodtxt', x: f1((x0 + x1) / 2), y: pad - 8, 'text-anchor': 'middle' }, `${R.W} m`));
  parts.push(
    h(
      'text',
      {
        class: 'lodtxt',
        x: pad - 10,
        y: f1(pad + (R.H * PPM) / 2),
        'text-anchor': 'middle',
        transform: `rotate(-90 ${pad - 10} ${f1(pad + (R.H * PPM) / 2)})`,
      },
      `${R.H} m`,
    ),
  );
  const pts = model.steps.map((st) => {
    const [mx, my] = toM(st.cx, st.cy);
    return `${f1(X(mx))},${f1(Y(my))}`;
  });
  if (pts.length) parts.push(h('polyline', { class: 'sn-path floor', points: pts.join(' ') }));
  const sc = 0.255 * PPM;
  // routine editor: the selected link's figures stand out, the rest fade
  const picking = selectedLine !== undefined && model.figs.some((f) => f.line === selectedLine);
  const pickCls = (line?: number) => (picking ? (line === selectedLine ? ' fig-sel' : ' fig-dim') : '');
  model.steps.forEach((st) => {
    const [mx, my] = toM(st.x, st.y);
    const [cmx, cmy] = toM(st.cx, st.cy);
    const cls = footCls(st.foot);
    const ln = st.fig !== undefined ? model.figs[st.fig]?.line : undefined;
    parts.push(
      h(
        'g',
        { class: `fp ${cls}${pickCls(ln)}`, 'data-i': st.i, 'data-line': ln, 'data-px': f1(X(cmx)), 'data-py': f1(Y(cmy)), 'data-rot': f1(st.rot) },
        h(
          'g',
          { transform: `translate(${f1(X(mx))} ${f1(Y(my))}) rotate(${f1(st.rot)}) scale(${sc.toFixed(2)})` },
          h('path', { class: `foot ${cls}`, d: FOOT, 'stroke-width': (1.2 / sc).toFixed(3) }),
        ),
      ),
    );
  });
  // figure numbers: next to where each figure starts, kept off the feet, the path and each other
  const placer = new LabelPlacer({ x0: pad + 2, y0: pad + 2, x1: pad + R.W * PPM - 2, y1: pad + R.H * PPM - 2 });
  model.steps.forEach((st) => {
    const [mx, my] = toM(st.x, st.y);
    placer.avoidCircle({ x: X(mx), y: Y(my), r: 0.6 * sc + 1 });
  });
  const ppts = model.steps.map((st) => toM(st.cx, st.cy)).map(([mx, my]) => [X(mx), Y(my)]);
  for (let k = 1; k < ppts.length; k++) placer.avoidSeg({ x1: ppts[k - 1][0], y1: ppts[k - 1][1], x2: ppts[k][0], y2: ppts[k][1] });
  model.figs.forEach((fg, k) => {
    const st = model.steps[fg.from];
    if (!st) return;
    const [mx, my] = toM(st.cx, st.cy);
    const [ax, ay] = [X(mx), Y(my)];
    const r = 4 + 3.5 * String(k + 1).length;
    const { x, y } = placer.place(ax, ay, r);
    const d = Math.hypot(x - ax, y - ay);
    // a leader line when the number had to move away from its figure's start
    if (d > LEADER_MIN) {
      const ux = (x - ax) / d;
      const uy = (y - ay) / d;
      parts.push(
        h('line', {
          class: 'figlead' + pickCls(fg.line),
          'data-fig': k,
          x1: f1(ax + ux * 3),
          y1: f1(ay + uy * 3),
          x2: f1(x - ux * (r - 1)),
          y2: f1(y - uy * (r - 1)),
        }),
      );
    }
    parts.push(
      h(
        'text',
        {
          class: 'figlbl' + pickCls(fg.line),
          'data-fig': k,
          x: f1(x),
          y: f1(y),
          'text-anchor': 'middle',
          'dominant-baseline': 'central',
          'data-line': fg.line,
        },
        k + 1,
      ),
    );
  });
  parts.push(
    h(
      'g',
      { class: 'dotg', transform: 'translate(-40 -40)' },
      h('path', { class: 'dothead', d: 'M0 -14 L5 -5 L-5 -5 z' }),
      h('circle', { class: 'dot', r: 6 }),
    ),
  );
  const svg = h(
    'svg',
    {
      class: 'sn-floor',
      viewBox: `0 0 ${vw} ${vh}`,
      width: '100%',
      role: 'img',
      'aria-label': `Floor plan of the routine ${model.name}`,
      xmlns: 'http://www.w3.org/2000/svg',
    },
    parts,
  );
  const key = model.figs.map((fg, k) =>
    h(
      'span',
      { class: 'figkey' + pickCls(fg.line), 'data-fig': k, 'data-line': fg.line },
      h('b', {}, k + 1),
      ` ${fg.name}${fg.rep > 1 ? ` (rep ${fg.rep})` : ''}`,
    ),
  );
  return h(
    'div',
    { class: 'sn-fig' },
    h(
      'div',
      { class: 'figmeta' },
      h('strong', {}, model.name),
      ...chips(model),
      h('span', { class: 'chip' }, `${R.W} × ${R.H} m`),
      h('span', { class: 'chip' }, `stride ${R.stride} m`),
    ),
    svg,
    h('div', { class: 'figkeys' }, key),
  );
}
