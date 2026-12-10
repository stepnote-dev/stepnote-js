// Line-level model of a Stepnote block for the GUI editor. It keeps every line the editor
// doesn't touch exactly as written (comments, follow section, spacing), and rewrites only
// the header lines and step lines that change.
import { FLAGS } from '../core/constants';
import type { Foot } from '../core/types';
import { oppFoot, stripComment, tokenize, unq } from '../core/util';

const FOOT_RE = /^(LF|RF|L|R)$/i;
const COUNT_RE = /^(\d+[&aeAE]?(-\d+[&aeAE]?)?|[SQsq]|&|a)$/;
const HEADER_RE = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/;

/** One step line, token by token, in the user's own spelling. */
export interface StepFields {
  /** Leading step number, if the line has one. */
  n: number | null;
  foot: Foot;
  /** Direction token without the size suffix: `fwd`, `side`, `45deg`, `1/8R`, … */
  dir: string;
  /** Size suffix after `:` (`half`, `0.5`, …), or '' for the default. */
  size: string;
  count: string;
  /** Flags in canonical form: cbm, cbmp, noweight, pivot. */
  flags: string[];
  /** key=value modifiers in order, values unquoted. */
  mods: [string, string][];
  /** Tokens the editor doesn't understand; written back unchanged. */
  extra: string[];
  /** Trailing `# comment`, including the `#`. */
  comment: string;
}

export function emptyStep(foot: Foot, dir: string): StepFields {
  return { n: null, foot, dir, size: '', count: '', flags: [], mods: [], extra: [], comment: '' };
}

function stepTokens(raw: string): string[] | null {
  const t = tokenize(stripComment(raw).trim());
  if (!t.length) return null;
  const ok = FOOT_RE.test(t[0]) || (/^\d+\.?$/.test(t[0]) && t.length > 1 && FOOT_RE.test(t[1]));
  return ok ? t : null;
}

export function parseStepLine(raw: string): StepFields | null {
  const t = stepTokens(raw);
  if (!t) return null;
  const body = stripComment(raw);
  const f = emptyStep('LF', 'fwd');
  f.comment = raw.slice(body.length).trim();
  let i = 0;
  if (/^\d+\.?$/.test(t[0])) {
    f.n = parseInt(t[0], 10);
    i = 1;
  }
  f.foot = /^l/i.test(t[i++]) ? 'LF' : 'RF';
  const d = t[i++] ?? 'fwd';
  const c = d.lastIndexOf(':');
  if (c > 0) {
    f.dir = d.slice(0, c);
    f.size = d.slice(c + 1);
  } else f.dir = d;
  for (; i < t.length; i++) {
    const tok = t[i];
    const kv = tok.match(/^([A-Za-z][\w-]*)=(.*)$/);
    if (kv) f.mods.push([kv[1].toLowerCase(), unq(kv[2])]);
    else if (FLAGS[tok.toLowerCase()]) f.flags.push(FLAGS[tok.toLowerCase()]);
    else if (!f.count && COUNT_RE.test(tok)) f.count = /^[sq]$/i.test(tok) ? tok.toUpperCase() : tok;
    else f.extra.push(tok);
  }
  // a size written as size=/len= moves into the suffix so there's one place to edit it
  const sm = f.mods.findIndex(([k]) => k === 'size' || k === 'len');
  if (sm >= 0) {
    if (!f.size) f.size = f.mods[sm][1];
    f.mods.splice(sm, 1);
  }
  return f;
}

const quote = (v: string) => (/[\s#"=]/.test(v) ? `"${v.replace(/"/g, "'")}"` : v);

export function formatStep(f: StepFields): string {
  const head = (f.n !== null ? `${f.n} ` : '') + `${f.foot} ` + f.dir + (f.size ? ':' + f.size : '');
  const rest = [f.count, ...f.flags, ...f.mods.map(([k, v]) => `${k}=${quote(v)}`), ...f.extra].filter(Boolean);
  let s = rest.length ? head.padEnd(f.n !== null ? 16 : 13) + rest.join(' ') : head;
  s = s.trimEnd();
  return f.comment ? `${s}  ${f.comment}` : s;
}

export function getMod(f: StepFields, key: string): string {
  return f.mods.find(([k]) => k === key)?.[1] ?? '';
}

export function setMod(f: StepFields, key: string, value: string): void {
  const i = f.mods.findIndex(([k]) => k === key);
  const v = value.trim();
  if (!v) {
    if (i >= 0) f.mods.splice(i, 1);
  } else if (i >= 0) f.mods[i][1] = v;
  else f.mods.push([key, v]);
}

export function setFlag(f: StepFields, flag: string, on: boolean): void {
  f.flags = f.flags.filter((x) => x !== flag);
  if (on) f.flags.push(flag);
}

/** One figure link line: `[[Target|Display]] x2  # comment`. */
export interface LinkFields {
  /** Link target as written: `Slow walks`, `Note#Heading`, `#Heading`. */
  target: string;
  /** Text after `|` inside the brackets, or ''. */
  display: string;
  /** Repeats (`x2`); 1 when not written. */
  count: number;
  /** Other tokens after the link, kept as written. */
  extra: string[];
  comment: string;
}

export function parseLinkLine(raw: string): LinkFields | null {
  const body = stripComment(raw);
  const m = body.trim().match(/^\[\[(.+?)\]\]\s*(.*)$/);
  if (!m) return null;
  const [target, ...disp] = m[1].split('|');
  const f: LinkFields = { target: target.trim(), display: disp.join('|').trim(), count: 1, extra: [], comment: raw.slice(body.length).trim() };
  for (const t of tokenize(m[2])) {
    const x = t.match(/^[xX](\d+)$/);
    if (x && +x[1] >= 1) f.count = parseInt(x[1], 10);
    else f.extra.push(t);
  }
  return f;
}

export function formatLink(f: LinkFields): string {
  const s = [`[[${f.target}${f.display ? '|' + f.display : ''}]]`, f.count > 1 ? `x${f.count}` : '', ...f.extra].filter(Boolean).join(' ');
  return f.comment ? `${s}  ${f.comment}` : s;
}

export type Item = { kind: 'step'; line: number; f: StepFields } | { kind: 'panel'; line: number; label: string };

export class SourceDoc {
  lines: string[];

  constructor(src: string) {
    this.lines = src.replace(/\r/g, '').split('\n');
  }

  toString(): string {
    return this.lines.join('\n');
  }

  private isBody(l: string): boolean {
    const t = stripComment(l).trim();
    return !!stepTokens(l) || t.startsWith('|') || t.startsWith('[[') || t.startsWith('===');
  }

  /** Index of the `---` separator, or -1. */
  private sep(): number {
    return this.lines.findIndex((l) => /^-{3,}$/.test(stripComment(l).trim()));
  }

  /** End (exclusive) of the header region. */
  private headerEnd(): number {
    const s = this.sep();
    if (s >= 0) return s;
    const b = this.lines.findIndex((l) => this.isBody(l));
    return b >= 0 ? b : this.lines.length;
  }

  /** First line of the body. */
  private bodyStart(): number {
    const s = this.sep();
    return s >= 0 ? s + 1 : this.headerEnd();
  }

  /** End (exclusive) of the lead's part: the `=== follow` line, or the end. */
  private leadEnd(): number {
    const i = this.lines.findIndex((l, k) => k >= this.bodyStart() && stripComment(l).trim().startsWith('==='));
    return i >= 0 ? i : this.lines.length;
  }

  meta(): { key: string; value: string; line: number }[] {
    const out: { key: string; value: string; line: number }[] = [];
    for (let i = 0; i < this.headerEnd(); i++) {
      const m = stripComment(this.lines[i]).trim().match(HEADER_RE);
      if (m) out.push({ key: m[1].toLowerCase(), value: unq(m[2].trim()), line: i });
    }
    return out;
  }

  getMeta(key: string): string {
    return this.meta().find((m) => m.key === key)?.value ?? '';
  }

  /** Set a header value; an empty value removes the line. */
  setMeta(key: string, value: string): void {
    const v = value.trim();
    const cur = this.meta().find((m) => m.key === key);
    const text = `${key}: ${/#/.test(v) ? `"${v}"` : v}`;
    if (cur) {
      if (v) this.lines[cur.line] = text;
      else this.lines.splice(cur.line, 1);
      return;
    }
    if (!v) return;
    const meta = this.meta();
    if (meta.length) {
      this.lines.splice(meta[meta.length - 1].line + 1, 0, text);
      return;
    }
    // first header line: put it at the top, with a separator if there's a body below
    const hasBody = this.lines.some((l) => this.isBody(l));
    if (this.sep() >= 0 || !hasBody) this.lines.splice(0, 0, text);
    else this.lines.splice(0, 0, text, '---');
  }

  items(): Item[] {
    const out: Item[] = [];
    for (let i = this.bodyStart(); i < this.leadEnd(); i++) {
      const l = this.lines[i];
      const f = parseStepLine(l);
      if (f) out.push({ kind: 'step', line: i, f });
      else if (stripComment(l).trim().startsWith('|')) out.push({ kind: 'panel', line: i, label: stripComment(l).trim().replace(/^\|+/, '').trim() });
    }
    return out;
  }

  steps(): { line: number; f: StepFields }[] {
    return this.items().filter((x): x is Extract<Item, { kind: 'step' }> => x.kind === 'step');
  }

  /** Figure links in the body, in order. */
  links(): { line: number; f: LinkFields }[] {
    const out: { line: number; f: LinkFields }[] = [];
    for (let i = this.bodyStart(); i < this.leadEnd(); i++) {
      const f = parseLinkLine(this.lines[i]);
      if (f) out.push({ line: i, f });
    }
    return out;
  }

  updateLink(k: number, f: LinkFields): void {
    const l = this.links()[k];
    if (l) this.lines[l.line] = formatLink(f);
  }

  /** Insert a link after link `after` (-1: before the first); returns its index. */
  insertLink(after: number, f: LinkFields): number {
    const ls = this.links();
    const at = after >= 0 && ls[after] ? ls[after].line + 1 : ls.length ? (after < 0 ? ls[0].line : ls[ls.length - 1].line + 1) : this.emptyBodySlot();
    this.lines.splice(at, 0, formatLink(f));
    return this.links().findIndex((l) => l.line === at);
  }

  deleteLink(k: number): void {
    const l = this.links()[k];
    if (l) this.lines.splice(l.line, 1);
  }

  /** Move link `from` to position `to`; the lines in between (comments, blanks) stay put. */
  moveLink(from: number, to: number): boolean {
    const ls = this.links();
    if (!ls[from] || to < 0 || to >= ls.length || from === to) return false;
    const texts = ls.map((l) => this.lines[l.line]);
    const [t] = texts.splice(from, 1);
    texts.splice(to, 0, t);
    ls.forEach((l, k) => {
      this.lines[l.line] = texts[k];
    });
    return true;
  }

  updateStep(k: number, f: StepFields): void {
    const s = this.steps()[k];
    if (s) this.lines[s.line] = formatStep(f);
  }

  /** Line index for a new line placed after step `after` (-1: before the first step). */
  private slotAfter(after: number): number {
    const steps = this.steps();
    if (after >= 0 && steps[after]) return steps[after].line + 1;
    const items = this.items();
    if (items.length) return after < 0 ? items[0].line : items[items.length - 1].line + 1;
    return this.emptyBodySlot();
  }

  /** Where the first body line goes: after the separator, adding one if there is a header. */
  private emptyBodySlot(): number {
    let s = this.sep();
    if (s < 0 && this.meta().length) {
      this.lines.splice(this.headerEnd(), 0, '---');
      s = this.sep();
    }
    let end = this.leadEnd();
    while (end > s + 1 && !this.lines[end - 1].trim()) end--;
    return end;
  }

  /** Insert a step after step `after` (-1 for first); returns its index. */
  insertStep(after: number, f: StepFields): number {
    const usesNumbers = this.steps().some((s) => s.f.n !== null) || !this.steps().length;
    const at = this.slotAfter(after);
    this.lines.splice(at, 0, formatStep({ ...f, n: usesNumbers ? 0 : null }));
    this.renumber();
    return this.steps().findIndex((s) => s.line === at);
  }

  deleteStep(k: number): void {
    const s = this.steps()[k];
    if (!s) return;
    this.lines.splice(s.line, 1);
    this.renumber();
  }

  /** Swap step k with its neighbour (d = -1 up, +1 down). */
  moveStep(k: number, d: -1 | 1): boolean {
    const steps = this.steps();
    const a = steps[k],
      b = steps[k + d];
    if (!a || !b) return false;
    [this.lines[a.line], this.lines[b.line]] = [this.lines[b.line], this.lines[a.line]];
    this.renumber();
    return true;
  }

  /** Start a new panel after step `after` (-1: before the first step). */
  addPanel(after: number, label: string): void {
    this.lines.splice(this.slotAfter(after), 0, `| ${label}`.trimEnd());
  }

  setPanel(line: number, label: string): void {
    this.lines[line] = `| ${label}`.trimEnd();
  }

  deleteLine(line: number): void {
    this.lines.splice(line, 1);
  }

  /** Keep step numbers 1, 2, 3, … when the block numbers its steps. */
  renumber(): void {
    const steps = this.steps();
    if (!steps.some((s) => s.f.n !== null)) return;
    steps.forEach((s, k) => {
      if (s.f.n !== k + 1) this.lines[s.line] = formatStep({ ...s.f, n: k + 1 });
    });
  }

  /** The foot that is free after step `after` (-1: the first step), following weight changes. */
  nextFoot(after: number): Foot {
    const steps = this.steps();
    const w = this.getMeta('weight');
    let weight: Foot = /^l/i.test(w) ? 'LF' : /^r/i.test(w) ? 'RF' : steps[0] ? oppFoot(steps[0].f.foot) : 'RF';
    for (let k = 0; k <= after && k < steps.length; k++) if (!steps[k].f.flags.includes('noweight')) weight = steps[k].f.foot;
    return oppFoot(weight);
  }
}
