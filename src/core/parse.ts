import { DANCES, DIR, FLAGS, HEADER_KEYS, K, MOD_KEYS, NO_DANCE, SIZES } from './constants';
import { parseFw } from './contacts';
import { checkFrameValue } from './frame';
import type { Ast, Diagnostic, ParsedStep, Resolved } from './types';
import { alignDeg, didYouMean, parseAngleDir, parseSize, parseTurn, stripComment, tokenize, unq } from './util';

type Report = (level: Diagnostic['level'], code: string, line: number, msg: string, hint?: string) => void;

const FOOT_RE = /^(LF|RF|L|R)$/i;
const COUNT_RE = /^(\d+[&aeAE]?(-\d+[&aeAE]?)?|[SQsq]|&|a)$/;

/** Parse one Stepnote block (spec §20 stage 1). Never throws. */
export function parse(src: string): Ast {
  const res: Ast = { kind: 'figure', name: 'Untitled', meta: {}, steps: [], follow: null, refs: [], marks: [], diag: [] };
  const D: Report = (level, code, line, msg, hint) => res.diag.push({ level, code, line, msg, hint: hint ?? '' });
  const lines = String(src ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split('\n');
  let inBody = false;
  let target: 'lead' | 'follow' = 'lead';
  let capped = false;

  lines.forEach((raw, idx) => {
    const ln = idx + 1;
    const l = stripComment(raw).trim();
    if (!l) return;
    if (/^-{3,}$/.test(l)) {
      inBody = true;
      return;
    }
    if (l.startsWith('===')) {
      const w = l.replace(/^=+/, '').trim().toLowerCase();
      if (w === 'follow' || w === 'follower') {
        target = 'follow';
        res.follow = res.follow ?? [];
        inBody = true;
      } else D('error', 'SN010', ln, `Unknown section "${w}" after ===.`, 'Use "=== follow".');
      return;
    }
    if (l[0] === '|') {
      inBody = true;
      if (target === 'follow') D('warn', 'SN011', ln, 'Panel markers are ignored in the follow section.');
      else res.marks.push({ at: res.steps.length, label: l.replace(/^\|+/, '').trim() });
      return;
    }
    const ref = l.match(/^\[\[(.+?)\]\]\s*(.*)$/);
    if (ref) {
      inBody = true;
      let count = 1;
      for (const t of tokenize(ref[2])) {
        const m = t.match(/^[xX](\d+)$/);
        if (m && +m[1] >= 1) count = parseInt(m[1], 10);
        else D('warn', 'SN012', ln, `Unknown token "${t}" after figure link (ignored).`, 'Repeats are written x2, x3, …');
      }
      const name = ref[1].split('|')[0].trim();
      res.refs.push({ name, count, line: ln, at: res.steps.length });
      return;
    }
    const toks = tokenize(l);
    const stepLike = FOOT_RE.test(toks[0]) || (/^\d+\.?$/.test(toks[0]) && toks.length > 1 && FOOT_RE.test(toks[1]));
    if (stepLike) {
      inBody = true;
      const list = target === 'follow' ? res.follow! : res.steps;
      if (list.length >= K.MAX_STEPS) {
        if (!capped) D('warn', 'SN016', ln, `More than ${K.MAX_STEPS} steps; the rest are ignored.`);
        capped = true;
        return;
      }
      const s = parseStep(toks, ln, D);
      if (s) list.push(s);
      return;
    }
    const h = l.match(/^([A-Za-z][\w-]*)\s*:\s*(.*)$/);
    if (h && !inBody) {
      const k = h[1].toLowerCase();
      if (!HEADER_KEYS.includes(k) && !k.startsWith('x-')) {
        const near = didYouMean(k, HEADER_KEYS);
        D('warn', 'SN020', ln, `Unknown header key "${k}" (kept as metadata).`, near ? `Did you mean "${near}"?` : '');
      }
      res.meta[k] = unq(h[2].trim());
      return;
    }
    if (h && inBody) {
      D('error', 'SN021', ln, `Header line "${h[1]}:" after the body has started.`, 'Move it above the first step.');
      return;
    }
    if (/^\d+\.?$/.test(toks[0])) {
      D('error', 'SN002', ln, `Expected a foot (LF or RF) after "${toks[0]}" but found "${toks[1] ?? ''}".`);
      return;
    }
    D('error', 'SN001', ln, `Cannot read this line: "${l.slice(0, 40)}".`, 'A step starts with a foot (LF or RF); a figure link starts with [[.');
  });

  if (res.meta.pattern !== undefined) res.kind = 'pattern';
  else if (res.meta.routine !== undefined || res.refs.length) res.kind = 'routine';
  if (res.kind === 'routine' && res.steps.length) D('warn', 'SN030', 1, 'A routine lists figure links; steps in the same block are ignored.');
  if (res.kind === 'figure' && !res.steps.length && !res.diag.some((d) => d.level === 'error')) D('error', 'SN031', 1, 'This figure has no steps.');
  if (res.kind === 'pattern' && !res.steps.length && !res.refs.length && !res.diag.some((d) => d.level === 'error'))
    D('error', 'SN031', 1, 'This pattern has no steps or figure links.');
  res.name = res.meta.figure || res.meta.pattern || res.meta.routine || res.meta.title || 'Untitled';
  if (res.follow && res.kind !== 'routine' && res.follow.length !== res.steps.length)
    D(
      'error',
      'SN050',
      1,
      `The follow section has ${res.follow.length} steps but the lead has ${res.steps.length}.`,
      'Both sections must have the same number of steps; step n of each is danced together.',
    );
  return res;
}

function emptyStep(ln: number): ParsedStep {
  return {
    line: ln,
    n: null,
    foot: 'LF',
    dir: 'fwd',
    angle: null,
    size: null,
    count: '',
    turn: null,
    align: null,
    fw: '',
    sway: '',
    rf: '',
    cbm: false,
    cbmp: false,
    pivot: false,
    noweight: false,
    hold: '',
    beats: null,
    pos: '',
    hands: '',
    arms: '',
    note: '',
    ext: {},
  };
}

const ALL_DIRS = Object.keys(DIR).concat(['45deg', '90deg']);

function parseStep(toks: string[], ln: number, D: Report): ParsedStep | null {
  const s = emptyStep(ln);
  let i = 0;
  if (/^\d+\.?$/.test(toks[0])) {
    s.n = parseInt(toks[0], 10);
    i = 1;
  }
  s.foot = /^l/i.test(toks[i]) ? 'LF' : 'RF';
  i++;
  if (i >= toks.length) {
    D('error', 'SN003', ln, `Missing direction after ${s.foot}.`, 'Try fwd, back, side, close, or an angle such as 45deg.');
    return null;
  }
  // direction, with optional :size
  const rawDir = toks[i];
  const colon = rawDir.lastIndexOf(':');
  let dt = rawDir;
  let sizeTok: string | null = null;
  if (colon > 0) {
    dt = rawDir.slice(0, colon);
    sizeTok = rawDir.slice(colon + 1);
  }
  const named = DIR[dt.toLowerCase()];
  if (named) s.dir = named;
  else {
    const ang = parseAngleDir(dt);
    if (ang === null) {
      const near = didYouMean(dt, ALL_DIRS);
      D(
        'error',
        'SN004',
        ln,
        `Unknown direction "${rawDir}".`,
        (near ? `Did you mean "${near}"? ` : '') + 'Directions: fwd, back, side, close, fs, bs, xf, xb, ip, or an angle like 45deg, -90deg, 1/8R.',
      );
      return null;
    }
    s.dir = 'angle';
    s.angle = ang;
  }
  if (sizeTok !== null) applySize(s, sizeTok, ln, D);
  i++;

  let gotCount = false;
  for (; i < toks.length; i++) {
    const t = toks[i];
    const kv = t.match(/^([A-Za-z][\w-]*)=(.*)$/);
    if (kv) {
      const k = kv[1].toLowerCase();
      const v = unq(kv[2]);
      if (k.startsWith('x-')) {
        s.ext[k] = v;
        continue;
      }
      if (!MOD_KEYS.includes(k)) {
        const near = didYouMean(k, MOD_KEYS);
        D('warn', 'SN005', ln, `Unknown modifier "${k}" (ignored).`, near ? `Did you mean "${near}"?` : '');
        continue;
      }
      switch (k) {
        case 'len':
        case 'size':
          if (s.size === null) applySize(s, v, ln, D);
          break;
        case 'turn': {
          const n = parseTurn(v);
          if (n === null) D('error', 'SN007', ln, `Cannot read turn=${v}.`, 'Use degrees (90, -45, 90deg) or a fraction with a side (1/4R, 1/8L).');
          else s.turn = n;
          break;
        }
        case 'align': {
          const a = alignDeg(v);
          if (a === null) D('error', 'SN008', ln, `Unknown alignment "${v}".`, 'Use LOD, DW, W, DWC, ALOD, DCC, C, DC, or degrees like 120deg.');
          else s.align = a;
          break;
        }
        case 'fw': {
          s.fw = v.toUpperCase();
          const pf = parseFw(s.fw);
          if (pf.bad.length || !pf.items.length)
            D('warn', 'SN009', ln, `Footwork "${v}": ${pf.bad[0] ?? 'no contacts'}.`, 'Use H, T, B, F, IE or HT, TH, BF, HF, WF. Times look like H@0>T@70%.');
          break;
        }
        case 'sway':
          s.sway = v.toUpperCase();
          if (!['L', 'R', '0', 'NONE'].includes(s.sway)) D('warn', 'SN013', ln, `sway should be L, R or 0, got "${v}".`);
          break;
        case 'rf':
          s.rf = v.toLowerCase();
          break;
        case 'hold':
          s.hold = v;
          break;
        case 'beats': {
          const n = /^\d+(?:\.\d+)?$/.test(v) ? parseFloat(v) : NaN;
          if (n > 0) s.beats = n;
          else D('error', 'SN014', ln, `beats must be a positive number, got "${v}".`);
          break;
        }
        case 'pos':
        case 'hands':
        case 'arms': {
          const ds: Diagnostic[] = [];
          s[k] = checkFrameValue(k, v, ln, ds);
          ds.forEach((d) => {
            D(d.level, d.code, d.line, d.msg, d.hint);
          });
          break;
        }
        case 'note':
          s.note = v;
          break;
      }
      continue;
    }
    const fl = FLAGS[t.toLowerCase()];
    if (fl) {
      s[fl] = true;
      continue;
    }
    if (COUNT_RE.test(t)) {
      if (gotCount) D('warn', 'SN015', ln, `A second count "${t}" on one step (ignored).`, 'Write a span as 4-1 for one step held over two counts.');
      else {
        s.count = /^[sq]$/i.test(t) ? t.toUpperCase() : t;
        gotCount = true;
      }
      continue;
    }
    const near = didYouMean(t, Object.keys(FLAGS).concat(MOD_KEYS.map((x) => x + '=')));
    D('error', 'SN016', ln, `Cannot read "${t}".`, near ? `Did you mean "${near}"?` : 'Counts look like 1, 2&, 4-1, S or Q. Modifiers look like turn=1/8R.');
  }
  if (s.size !== null && (s.dir === 'close' || s.dir === 'ip')) D('warn', 'SN018', ln, `A size on "${s.dir}" is ignored.`, 'close and ip do not travel.');
  return s;
}

function applySize(s: ParsedStep, v: string, ln: number, D: Report): void {
  const n = parseSize(v);
  if (n === null || (typeof n === 'number' && n < 0)) {
    D('error', 'SN006', ln, `Size must be a number ≥ 0 or a size word, got "${v}".`);
  } else if (Number.isNaN(n)) {
    const near = didYouMean(v, Object.keys(SIZES));
    D(
      'error',
      'SN017',
      ln,
      `Unknown size "${v}".`,
      (near ? `Did you mean "${near}"? ` : '') + 'Sizes: tiny, small, half, three-quarter, full, long, reaching, extended, or a number.',
    );
  } else s.size = n;
}

export function parseTempo(v: string | undefined, meter: number): number | null {
  if (!v) return null;
  const m = String(v).match(/(\d+(?:\.\d+)?)\s*(bpm|beats|bars?|bpb)?/i);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!(n > 0)) return null;
  return /bar|bpb/i.test(m[2] ?? '') ? n * meter : n;
}

/** Stage 2: resolve dance, meter, tempo, default size. */
export function resolve(ast: Ast): Resolved {
  const diag = ast.diag.slice();
  const dk = String(ast.meta.dance ?? '')
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-');
  const dance = DANCES[dk] ?? null;
  if (ast.meta.dance && !dance)
    diag.push({
      level: 'warn',
      code: 'SN040',
      line: 1,
      msg: `Unknown dance "${ast.meta.dance}". Using 4 beats per bar at 100 bpm.`,
      hint: 'Known: ' + Object.keys(DANCES).join(', ') + '.',
    });
  if (!ast.meta.dance) diag.push({ level: 'warn', code: 'SN041', line: 1, msg: 'No dance: header. Using 4 beats per bar at 100 bpm.', hint: '' });
  const meter = ast.meta.meter ? parseInt(ast.meta.meter, 10) || NO_DANCE.meter : dance ? dance.meter : NO_DANCE.meter;
  const tempo = parseTempo(ast.meta.tempo, meter) ?? (dance ? dance.tempo : NO_DANCE.tempo);
  let defaultSize = dance ? dance.size : NO_DANCE.size;
  if (ast.meta.size) {
    const n = parseSize(ast.meta.size);
    if (n === null || Number.isNaN(n) || n < 0)
      diag.push({
        level: 'error',
        code: 'SN017',
        line: 1,
        msg: `Unknown size "${ast.meta.size}" in header.`,
        hint: 'Sizes: tiny, small, half, three-quarter, full, long, reaching, extended, or a number.',
      });
    else defaultSize = n;
  }
  return { ...ast, diag, dance, meter, tempo, defaultSize };
}
