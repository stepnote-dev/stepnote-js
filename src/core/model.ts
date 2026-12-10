import { ALIGN, K, LAYOUT_ALIAS } from './constants';
import { assignContacts } from './contacts';
import { applyChanges, carryFrames, checkFrameValue, emptyFrame, hasFrame, headerFrame, mirrorArms } from './frame';
import { feetAt, mirrorStep, simulate } from './geometry';
import { type FigureSource, isFigureSource, parseLink, recordSource } from './links';
import { parse, resolve } from './parse';
import { computeTiming } from './timing';
import type {
  BuildOptions,
  Diagnostic,
  FigureModel,
  Ghost,
  Hints,
  Layer,
  Library,
  Model,
  PanelMark,
  ParsedStep,
  Resolved,
  RoutineModel,
  ShowPart,
  Step,
} from './types';
import { alignDeg, alignName, norm, oppFoot } from './util';

const SHOW_PARTS: ShowPart[] = ['figure', 'timeline', 'table', 'diag'];
const LAYERS: Layer[] = ['path', 'weight', 'arrows', 'numbers', 'counts', 'zones', 'marker', 'hold'];

function parseHints(meta: Record<string, string>, diag: Diagnostic[]): Hints {
  const h: Hints = {};
  if (meta.layout) {
    const v = LAYOUT_ALIAS[meta.layout.trim().toLowerCase()];
    if (v) h.layout = v;
    else diag.push({ level: 'warn', code: 'SN022', line: 1, msg: `Unknown layout "${meta.layout}".`, hint: 'Use progression, panels, or in-place.' });
  }
  if (meta.partner) {
    const v = meta.partner.trim().toLowerCase();
    if (v === 'none' || v === 'follow' || v === 'split' || v === 'overlay') h.partner = v;
    else if (v === 'lead') h.partner = 'none';
    else diag.push({ level: 'warn', code: 'SN022', line: 1, msg: `Unknown partner view "${meta.partner}".`, hint: 'Use lead, follow, split, or overlay.' });
  }
  if (meta.show) {
    const parts = meta.show
      .split(/[\s,]+/)
      .map((x) => x.toLowerCase())
      .filter(Boolean);
    const ok = parts.filter((p): p is ShowPart => (SHOW_PARTS as string[]).includes(p));
    if (ok.length !== parts.length)
      diag.push({ level: 'warn', code: 'SN022', line: 1, msg: `Unknown show value in "${meta.show}".`, hint: 'Use figure, timeline, table, diag.' });
    h.show = ok;
  }
  const layers = (key: 'hide' | 'draw') => {
    const v = meta[key];
    if (!v) return;
    const parts = v
      .split(/[\s,]+/)
      .map((x) => x.toLowerCase())
      .filter(Boolean);
    const ok = parts.filter((p): p is Layer => (LAYERS as string[]).includes(p));
    if (ok.length !== parts.length)
      diag.push({ level: 'warn', code: 'SN022', line: 1, msg: `Unknown ${key} value in "${v}".`, hint: 'Use ' + LAYERS.join(', ') + '.' });
    h[key] = ok;
  };
  layers('draw');
  layers('hide');
  return h;
}

function toSteps(parsed: ParsedStep[], defaultSize: number): Step[] {
  return parsed.map((s, i) => ({
    ...s,
    i,
    len: s.size ?? defaultSize,
    t0: 0,
    dur: 1,
    contacts: [],
    fwNatural: false,
    x: 0,
    y: 0,
    rot: 0,
    rot0: 0,
    cx: 0,
    cy: 0,
    wx: 0,
    wy: 0,
    from: { x: 0, y: 0 },
    before: { foot: 'RF', x: 0, y: 0, rot: 0 },
  }));
}

/* ---------- links (spec §14.4) ---------- */

/** A run of steps from one figure, after links are followed. */
interface Segment {
  /** Display name (nested names joined with ›). */
  name: string;
  /** Name used in messages: the link as written in this block. */
  label: string;
  /** The block the steps come from (for meter, size, footwork, enter/exit). */
  fig: Resolved;
  steps: ParsedStep[];
  follow: ParsedStep[] | null;
  marks: PanelMark[];
  /** Line in this block the segment came from. */
  line: number;
  rep: number;
  /** Steps written in this block itself (not linked). */
  own: boolean;
}

interface LinkCtx {
  src: FigureSource;
  from?: string;
  stack: string[];
  diag: Diagnostic[];
  /** Steps expanded so far, to bound work. */
  budget: { n: number; capped: boolean };
}

const asSource = (lib: Library | FigureSource): FigureSource => (isFigureSource(lib) ? lib : recordSource(lib));

function figureSegment(f: Resolved, line: number, label: string, own: boolean): Segment {
  return { name: f.name, label, fig: f, steps: f.steps, follow: f.follow, marks: f.marks, line, rep: 1, own };
}

/**
 * Follow a block's links into a flat list of segments. A pattern keeps its own steps in
 * order between links; a routine contributes only its links. `top` is the line in the
 * outermost block that nested diagnostics are reported at.
 */
function expandLinks(p: Resolved, ctx: LinkCtx, top: number | null): Segment[] {
  const out: Segment[] = [];
  const D = (level: Diagnostic['level'], code: string, line: number, msg: string, hint = '') => ctx.diag.push({ level, code, line, msg, hint });
  const push = (segs: Segment[]) => {
    for (const s of segs) {
      if (ctx.budget.n + s.steps.length > K.MAX_ROUTINE_STEPS) {
        if (!ctx.budget.capped) D('warn', 'SN016', top ?? s.line, `More than ${K.MAX_ROUTINE_STEPS} linked steps; the rest are ignored.`);
        ctx.budget.capped = true;
        return;
      }
      ctx.budget.n += s.steps.length;
      out.push(s);
    }
  };
  let si = 0;
  const flush = (to: number) => {
    if (p.kind === 'pattern' && to > si) {
      const follow = p.follow && p.follow.length === p.steps.length ? p.follow.slice(si, to) : null;
      const marks = p.marks.filter((m) => m.at >= si && m.at < to).map((m) => ({ at: m.at - si, label: m.label }));
      push([{ ...figureSegment(p, top ?? p.steps[si].line, p.name, top === null), steps: p.steps.slice(si, to), follow, marks }]);
    }
    si = Math.max(si, to);
  };
  for (const ref of p.refs) {
    flush(ref.at);
    const line = top ?? ref.line;
    const r = ctx.src.find(parseLink(ref.name), ctx.from);
    if (!r.fig) {
      D('error', 'SN082', line, r.msg, r.hint);
      continue;
    }
    r.notes.forEach((n) => {
      ctx.diag.push({ ...n, line });
    });
    const f = r.fig;
    if (ctx.stack.includes(r.key)) {
      D('error', 'SN089', line, `"${ref.name}" links back to a block that is already being expanded.`, 'A pattern or routine cannot contain itself.');
      continue;
    }
    if (f.diag.some((d) => d.level === 'error')) {
      D('error', 'SN083', line, `Figure "${ref.name}" has errors and was skipped.`, '');
      continue;
    }
    let segs: Segment[];
    if (f.kind === 'figure') segs = [figureSegment(f, line, ref.name, false)];
    else {
      const inner: LinkCtx = { ...ctx, from: r.note ?? ctx.from, stack: [...ctx.stack, r.key], diag: [], budget: { n: 0, capped: false } };
      segs = expandLinks(f, inner, line).map((s) => ({ ...s, name: `${f.name} › ${s.name}`, label: ref.name, own: false }));
      const err = inner.diag.find((d) => d.level === 'error');
      if (err) {
        D('error', 'SN083', line, `"${ref.name}" has errors and was skipped.`, err.code === 'SN083' && err.hint ? err.hint : err.msg);
        continue;
      }
      ctx.diag.push(...inner.diag.filter((d) => d.code !== 'SN016'));
    }
    for (let k = 0; k < ref.count && !ctx.budget.capped; k++) push(segs.map((s) => ({ ...s, rep: k + 1 })));
  }
  flush(p.steps.length);
  return out;
}

/** Build a figure or pattern model (spec §20 stages 3–6). */
export function buildFigure(p: Resolved, opts: BuildOptions = {}, lib: Library | FigureSource = {}): FigureModel {
  const diag = p.diag.slice();
  const hints = parseHints(p.meta, diag);
  const couple = !!opts.couple;
  const natural = opts.naturalFootwork !== false;
  const pattern = p.kind === 'pattern';
  const model: FigureModel = {
    kind: 'figure',
    name: p.name,
    meta: p.meta,
    dance: p.dance,
    meter: p.meter,
    tempo: p.tempo,
    total: 0,
    couple,
    steps: [],
    panels: [],
    start: [],
    frame0: emptyFrame(),
    endAlign: 'LOD',
    hints,
    diag,
  };
  const segs = pattern
    ? expandLinks(p, { src: asSource(lib), from: opts.from, stack: [], diag, budget: { n: 0, capped: false } }, null)
    : [figureSegment(p, 1, p.name, true)];
  if (pattern) model.parts = [];

  // time and contacts per segment: counts start again with each figure
  const steps: Step[] = [];
  const fsteps: Step[] = [];
  const marks: PanelMark[] = [];
  /** A linked figure's starting hold, applied where its steps begin. */
  const frameAt = new Map<number, ReturnType<typeof headerFrame>>();
  let t = 0;
  for (const seg of segs) {
    const ss = toSteps(seg.steps, seg.fig.defaultSize);
    if (!ss.length) continue;
    const total = computeTiming(ss, seg.fig.meter);
    assignContacts(ss, seg.fig, natural);
    if (couple) {
      const fParsed = seg.follow && seg.follow.length === seg.steps.length ? seg.follow : seg.steps.map(mirrorStep);
      const fs = toSteps(fParsed, seg.fig.defaultSize);
      fs.forEach((s, i) => {
        s.t0 = ss[i].t0;
        s.dur = ss[i].dur;
        s.count = ss[i].count;
        if (s.size == null) s.len = ss[i].len;
      });
      assignContacts(fs, seg.fig, natural);
      fsteps.push(...fs);
    }
    if (pattern) {
      const from = steps.length;
      const head = seg.name + (seg.rep > 1 ? ` (${seg.rep})` : '');
      const first = seg.marks.find((m) => m.at === 0 && m.label);
      marks.push({ at: from, label: first ? `${head} · ${first.label}` : head });
      seg.marks
        .filter((m) => m.at > 0)
        .forEach((m) => {
          marks.push({ at: from + m.at, label: m.label });
        });
      model.parts!.push({ name: seg.name, line: seg.line, from, to: from + ss.length, t0: t, rep: seg.rep });
      ss.forEach((s) => {
        s.n = null; // numbered through the whole pattern
        if (!seg.own) s.line = seg.line;
      });
      fsteps.slice(-ss.length).forEach((s) => {
        s.n = null;
        if (!seg.own) s.line = seg.line;
      });
    }
    if (pattern && !seg.own && hasFrame(headerFrame(seg.fig.meta))) frameAt.set(steps.length, headerFrame(seg.fig.meta));
    ss.forEach((s) => {
      s.t0 += t;
    });
    if (couple)
      fsteps.slice(-ss.length).forEach((s) => {
        s.t0 += t;
      });
    t += total;
    steps.push(...ss);
  }
  if (!steps.length) return model;
  model.total = t;
  if (pattern) {
    for (const seg of segs)
      if (seg.fig !== p && p.dance && seg.fig.dance && p.dance.key !== seg.fig.dance.key)
        diag.push({
          level: 'warn',
          code: 'SN084',
          line: seg.line,
          msg: `"${seg.label}" is a ${seg.fig.dance.label} figure in a ${p.dance.label} pattern.`,
          hint: '',
        });
  }

  const lead0 = segs.find((s) => s.steps.length)!.fig;
  const enter = p.meta.enter ?? (pattern ? lead0.meta.enter : undefined);
  const weight = p.meta.weight ?? (pattern ? lead0.meta.weight : undefined);
  let a0 = 0;
  if (enter) {
    const e = alignDeg(enter);
    if (e === null)
      diag.push({ level: 'error', code: 'SN070', line: 1, msg: `Unknown enter alignment "${enter}".`, hint: 'Use ' + Object.keys(ALIGN).join(', ') + '.' });
    else a0 = e;
  }
  if (steps.some((s) => s.align != null) && !enter)
    diag.push({
      level: 'warn',
      code: 'SN071',
      line: 1,
      msg: 'align= is used but there is no enter: header, so the figure is assumed to start facing LOD.',
      hint: 'Add enter: DW (or similar).',
    });

  const wInit = weight ? (/^l/i.test(weight) ? 'LF' : 'RF') : oppFoot(steps[0].foot);
  const startLead = feetAt(0, 0, 0);
  const lead = simulate(steps, { pos: startLead, th: 0, weight: wInit }, 0, a0);
  diag.push(...lead.diag);
  model.start = [
    { foot: 'LF', ...startLead.LF, rot: 0 },
    { foot: 'RF', ...startLead.RF, rot: 0 },
  ];

  if (couple) {
    const fstart = feetAt(K.FOLLOW_DX, K.FOLLOW_DY, 180);
    const fol = simulate(fsteps, { pos: fstart, th: 180, weight: oppFoot(fsteps[0].foot) }, 180, a0);
    diag.push(...fol.diag.map((d) => ({ ...d, msg: 'Follow: ' + d.msg })));
    lead.steps.forEach((s, i) => {
      s.f = { ...fol.steps[i], i, n: s.n };
    });
    model.start.push({ foot: 'LF', ...fstart.LF, rot: 180, fol: true }, { foot: 'RF', ...fstart.RF, rot: 180, fol: true });
  }
  lead.steps.forEach((s, i) => {
    s.i = i;
  });
  model.steps = lead.steps;

  // hold and arms: from the header (a pattern without one takes its first figure's), then each change
  let head = headerFrame(p.meta);
  for (const k of ['pos', 'hands', 'arms'] as const) {
    const v = head[k];
    if (v) head[k] = checkFrameValue(k, v, 1, diag, ' in header');
  }
  if (pattern && !hasFrame(head) && frameAt.has(0)) {
    head = frameAt.get(0)!;
    frameAt.delete(0);
  }
  applyChanges(model.frame0, head);
  carryFrames(model.steps, model.frame0, frameAt);
  if (couple) {
    // the position and hand hold belong to the couple; the follow's arms are their own
    const fl = model.steps.map((s) => s.f!);
    const mir = (c: ReturnType<typeof headerFrame>) => ({ arms: c.arms ? mirrorArms(c.arms) : undefined });
    const f0 = emptyFrame();
    applyChanges(f0, mir(head));
    carryFrames(fl, f0, new Map([...frameAt].map(([i, c]) => [i, mir(c)])));
    model.steps.forEach((s, i) => {
      const f = fl[i];
      f.frame = { ...f.frame!, pos: s.frame!.pos, hands: s.frame!.hands };
      f.frameChange = [...s.frameChange!.filter((k) => k !== 'arms'), ...f.frameChange!.filter((k) => k === 'arms')];
    });
  }

  if (pattern) {
    // each linked figure should start and end facing as it declares
    let k = 0;
    for (const seg of segs) {
      if (!seg.steps.length) continue;
      const part = model.parts![k++];
      if (seg.own) continue;
      const first = model.steps[part.from];
      const last = model.steps[part.to - 1];
      const en = seg.fig.meta.enter ? alignDeg(seg.fig.meta.enter) : null;
      if (part.from > 0 && en !== null && Math.abs(norm(a0 + first.rot0 - en)) > K.ALIGN_TOL)
        diag.push({
          level: 'warn',
          code: 'SN085',
          line: seg.line,
          msg: `"${seg.label}" expects ${seg.fig.meta.enter.toUpperCase()} but the pattern is facing ${alignName(a0 + first.rot0)} there.`,
          hint: 'Add a linking figure or change the turn before it.',
        });
      const ex = seg.fig.meta.exit ? alignDeg(seg.fig.meta.exit) : null;
      if (ex !== null && Math.abs(norm(a0 + last.rot - ex)) > K.ALIGN_TOL)
        diag.push({
          level: 'warn',
          code: 'SN087',
          line: seg.line,
          msg: `"${seg.label}" declares exit ${seg.fig.meta.exit.toUpperCase()} but finishes facing ${alignName(a0 + last.rot)}.`,
          hint: '',
        });
    }
  }

  const endRel = alignName(a0 + lead.state.th);
  if (p.meta.exit) {
    const ex = alignDeg(p.meta.exit);
    if (ex !== null && Math.abs(norm(a0 + lead.state.th - ex)) > K.ALIGN_TOL)
      diag.push({
        level: 'warn',
        code: 'SN072',
        line: 1,
        msg: `Declared exit ${p.meta.exit.toUpperCase()} but the steps finish facing ${endRel}.`,
        hint: 'Check turn= amounts or update exit:.',
      });
  }
  model.endAlign = endRel;
  model.panels = makePanels(pattern ? marks : p.marks, model.steps, model.start);
  return model;
}

function makePanels(all: PanelMark[], ls: Step[], start: Ghost[]) {
  const starts: number[] = [];
  const labels: string[] = [];
  const marks = all.filter((m) => m.at < ls.length);
  if (!marks.length || marks[0].at > 0) {
    starts.push(0);
    labels.push('');
  }
  for (const m of marks) {
    if (starts.length && starts[starts.length - 1] === m.at) labels[labels.length - 1] = m.label || labels[labels.length - 1];
    else {
      starts.push(m.at);
      labels.push(m.label);
    }
  }
  return starts.map((st, k) => {
    const en = k + 1 < starts.length ? starts[k + 1] : ls.length;
    const items = ls.slice(st, en);
    const first = items[0];
    let ghosts: Ghost[];
    if (k === 0) ghosts = start.slice();
    else {
      ghosts = [{ ...first.before }];
      if (first.f) ghosts.push({ ...first.f.before, fol: true });
    }
    return { label: labels[k], steps: items, ghosts };
  });
}

/* ---------- routines (spec §14) ---------- */
function parseRoom(v: string | undefined) {
  const m = String(v ?? '').match(/^(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i);
  return m && +m[1] > 0 && +m[2] > 0 ? { W: parseFloat(m[1]), H: parseFloat(m[2]) } : null;
}

/** LOD heading at a position (metres, y up), in degrees clockwise from north (up the page). */
export function lodHeading(mx: number, my: number, W: number, H: number): number {
  const d: Record<string, number> = { b: my, t: H - my, l: mx, r: W - mx };
  const k = Object.keys(d).reduce((a, b) => (d[a] <= d[b] ? a : b));
  return ({ b: 90, r: 0, t: 270, l: 180 } as Record<string, number>)[k];
}

export function buildRoutine(p: Resolved, lib: Library | FigureSource = {}, opts: BuildOptions = {}): RoutineModel {
  const diag = p.diag.slice();
  const hints = parseHints(p.meta, diag);
  let room = parseRoom(p.meta.room);
  if (!room) {
    diag.push({ level: 'warn', code: 'SN080', line: 1, msg: 'No valid room: header. Using 14 × 9 m.', hint: 'Example: room: 14x9' });
    room = { W: 14, H: 9 };
  }
  const stM = parseFloat(p.meta.stride) > 0 ? parseFloat(p.meta.stride) : K.STRIDE_M;
  const Ws = room.W / stM;
  const Hs = room.H / stM;
  const model: RoutineModel = {
    kind: 'routine',
    name: p.name,
    meta: p.meta,
    dance: p.dance,
    meter: p.meter,
    tempo: p.tempo,
    total: 0,
    steps: [],
    figs: [],
    room: { ...room, stride: stM, Ws, Hs },
    hints,
    diag,
  };
  let sx = 1;
  let sy = 1;
  let sa = 'LOD';
  const sm = String(p.meta.start ?? '').match(/^(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*(.*)$/);
  if (sm) {
    sx = parseFloat(sm[1]);
    sy = parseFloat(sm[2]);
    if (sm[3]) sa = sm[3];
  } else
    diag.push({
      level: 'warn',
      code: 'SN081',
      line: 1,
      msg: 'No valid start: header. Using 1,1 LOD.',
      hint: 'Example: start: 1.5,1 LOD  (metres from the bottom-left corner)',
    });
  let cx = sx / stM;
  let cy = (room.H - sy) / stM;
  let th = lodHeading(sx, sy, room.W, room.H) + (alignDeg(sa) ?? 0);
  let t = 0;
  let idx = 0;
  let state: { pos: ReturnType<typeof feetAt>; th: number; weight: 'LF' | 'RF' } | null = null;

  const segs = expandLinks(p, { src: asSource(lib), from: opts.from, stack: [], diag, budget: { n: 0, capped: false } }, null);
  for (const [k, seg] of segs.entries()) {
    const f = seg.fig;
    const name = seg.label;
    const first = k === 0 || segs[k - 1].line !== seg.line || segs[k - 1].label !== seg.label || segs[k - 1].rep !== seg.rep;
    if (first && p.dance && f.dance && p.dance.key !== f.dance.key)
      diag.push({ level: 'warn', code: 'SN084', line: seg.line, msg: `"${name}" is a ${f.dance.label} figure in a ${p.dance.label} routine.`, hint: '' });
    {
      const steps = toSteps(seg.steps, f.defaultSize);
      if (!steps.length) continue;
      const total = computeTiming(steps, f.meter);
      assignContacts(steps, f);
      if (!state) state = { pos: feetAt(cx, cy, th), th, weight: oppFoot(steps[0].foot) };
      const a0 = f.meta.enter ? (alignDeg(f.meta.enter) ?? 0) : 0;
      const lodNow = lodHeading(cx * stM, room.H - cy * stM, room.W, room.H);
      const rel = norm(th - lodNow);
      if (f.meta.enter && Math.abs(norm(rel - a0)) > K.ALIGN_TOL)
        diag.push({
          level: 'warn',
          code: 'SN085',
          line: seg.line,
          msg: `"${name}" expects ${f.meta.enter.toUpperCase()} but the couple is facing ${alignName(rel)} there.`,
          hint: 'Add a linking figure or change the turn before it.',
        });
      const sim = simulate(steps, { ...state, th }, th, a0);
      diag.push(...sim.diag);
      let out = false;
      sim.steps.forEach((s) => {
        s.i = idx++;
        s.t0 += t;
        s.fig = model.figs.length;
        model.steps.push(s);
        if (!out && (s.cx < -0.5 || s.cy < -0.5 || s.cx > Ws + 0.5 || s.cy > Hs + 0.5)) {
          out = true;
          diag.push({
            level: 'warn',
            code: 'SN086',
            line: seg.line,
            msg: `The path leaves the room during "${name}".`,
            hint: 'Shorten the routine, move start:, or add a corner figure.',
          });
        }
      });
      model.figs.push({ name: seg.name, line: seg.line, from: idx - steps.length, to: idx, t0: t, rep: seg.rep });
      t += total;
      state = { pos: sim.state.pos, th: sim.state.th, weight: sim.state.weight };
      th = state.th;
      cx = (state.pos.LF.x + state.pos.RF.x) / 2;
      cy = (state.pos.LF.y + state.pos.RF.y) / 2;
      if (f.meta.exit) {
        const ex = alignDeg(f.meta.exit);
        if (ex !== null && Math.abs(norm(th - lodNow - ex)) > K.ALIGN_TOL)
          diag.push({
            level: 'warn',
            code: 'SN087',
            line: seg.line,
            msg: `"${name}" declares exit ${f.meta.exit.toUpperCase()} but finishes facing ${alignName(th - lodNow)} (from the LOD at its start).`,
            hint: '',
          });
      }
    }
  }
  model.total = t;
  return model;
}

/** Parse + resolve. */
export function read(src: string): Resolved {
  return resolve(parse(src));
}

/** Build a library from figure sources. Keys: lower-cased figure name plus any extra names given. */
export function makeLibrary(sources: (string | { src: string; names?: string[] })[]): Library {
  const lib: Library = {};
  for (const item of sources) {
    const src = typeof item === 'string' ? item : item.src;
    const p = read(src);
    if (p.kind === 'routine') continue;
    const names = [p.name, ...(typeof item === 'string' ? [] : (item.names ?? []))];
    for (const n of names) if (n && !(n.toLowerCase() in lib)) lib[n.toLowerCase()] = p;
  }
  return lib;
}

/**
 * Parse and build a block. `lib` answers figure links: a name map from makeLibrary, or any
 * FigureSource such as a NoteLibrary (which also understands [[Note#Heading]] links).
 */
export function build(src: string, lib: Library | FigureSource = {}, opts: BuildOptions = {}): Model {
  const p = read(src);
  return p.kind === 'routine' ? buildRoutine(p, lib, opts) : buildFigure(p, opts, lib);
}
