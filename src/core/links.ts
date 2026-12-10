/**
 * Figure links (spec §14.4): reading `[[...]]` targets, finding Stepnote blocks in Markdown
 * notes, and looking a link up in a collection of notes.
 *
 * Host-neutral: no DOM, no editor APIs. A host (such as the Obsidian plugin) feeds notes in
 * and may supply its own path lookup through `NoteLibraryOptions.locate`.
 */
import { parse, resolve } from './parse';
import type { Level, Library, Resolved } from './types';

/** A parsed `[[path#Heading#Sub|Display]]` or `[[path#^block-id]]` target. */
export interface LinkTarget {
  /** Text between the brackets, before any `|`. */
  raw: string;
  /** Note part, before the first `#`. Empty for a link into the same note (`[[#Heading]]`). */
  path: string;
  /** Heading chain, outermost first. Empty when the link names no heading. */
  heading: string[];
  /** Block id from `#^id`, or null. */
  blockId: string | null;
  /** Display text after `|`, or null. */
  display: string | null;
}

export function parseLink(inner: string): LinkTarget {
  const bar = inner.indexOf('|');
  const raw = (bar >= 0 ? inner.slice(0, bar) : inner).trim();
  const display = bar >= 0 ? inner.slice(bar + 1).trim() || null : null;
  const [path, ...subs] = raw.split('#');
  let blockId: string | null = null;
  const heading: string[] = [];
  for (const s of subs) {
    const t = s.trim();
    if (!t) continue;
    if (t.startsWith('^')) blockId = t.slice(1);
    else heading.push(t);
  }
  return { raw, path: path.trim(), heading, blockId, display };
}

/** Whether a link needs note-aware lookup (a heading, a block id, a folder, or the same note). */
export const isNoteLink = (l: LinkTarget): boolean => !!(l.heading.length || l.blockId || !l.path || l.path.includes('/'));

/** Headings compare case-insensitively, ignoring punctuation (hosts often strip it from links). */
export const normHeading = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** One Stepnote fence found in a Markdown note. */
export interface MdBlock {
  /** Text between the fences. */
  src: string;
  /** 0-based line of the opening fence. */
  line: number;
  /** Enclosing headings, outermost first; the last is the block's closest heading. */
  headings: string[];
  /** Block id written on the line after the closing fence (`^id`), or null. */
  blockId: string | null;
}

/** Find every Stepnote block in a Markdown note, with the headings it sits under. */
export function scanMarkdown(text: string): MdBlock[] {
  const lines = String(text ?? '')
    .replace(/\r/g, '')
    .split('\n');
  const out: MdBlock[] = [];
  const stack: { level: number; text: string }[] = [];
  let i = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, k) => k > 0 && /^(---|\.\.\.)\s*$/.test(l));
    if (end > 0) i = end + 1;
  }
  for (; i < lines.length; i++) {
    const l = lines[i];
    const fence = l.match(/^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)/);
    if (fence) {
      const mark = fence[1];
      const lang = fence[2].toLowerCase();
      const close = new RegExp(`^ {0,3}${mark[0] === '`' ? '`' : '~'}{${mark.length},}\\s*$`);
      let j = i + 1;
      while (j < lines.length && !close.test(lines[j])) j++;
      if (lang === 'stepnote') {
        let k = j + 1;
        while (k < lines.length && !lines[k].trim()) k++;
        const id = k < lines.length && k <= j + 1 ? lines[k].trim().match(/^\^([\w-]+)$/) : null;
        out.push({ src: lines.slice(i + 1, j).join('\n'), line: i, headings: stack.map((h) => h.text), blockId: id ? id[1] : null });
      }
      i = j;
      continue;
    }
    const h = l.match(/^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/);
    if (h) {
      const level = h[1].length;
      while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
      stack.push({ level, text: h[2].trim() });
    }
  }
  return out;
}

/** Just the sources of a note's Stepnote blocks. */
export const extractBlocks = (text: string): string[] => scanMarkdown(text).map((b) => b.src);

/** A note's front-matter `aliases` (list or single value), for hosts without a metadata cache. */
export function frontMatterAliases(text: string): string[] {
  const m = String(text ?? '')
    .replace(/\r/g, '')
    .match(/^---\n([\s\S]*?)\n(?:---|\.\.\.)\s*(\n|$)/);
  if (!m) return [];
  const fm = m[1];
  const inline = fm.match(/^aliases[ \t]*:[ \t]*(\S.*)$/m);
  const strip = (s: string) =>
    s
      .trim()
      .replace(/^["']|["']$/g, '')
      .trim();
  if (inline) {
    const v = inline[1].trim();
    return (v.startsWith('[') ? v.slice(1, -1).split(',') : [v]).map(strip).filter(Boolean);
  }
  const list = fm.match(/^aliases[ \t]*:[ \t]*\n((?:[ \t]*-.*\n?)+)/m);
  return list
    ? list[1]
        .split('\n')
        .map((l) => strip(l.replace(/^\s*-/, '')))
        .filter(Boolean)
    : [];
}

/* ---------- lookup ---------- */

export interface LinkNote {
  level: Level;
  code: string;
  msg: string;
  hint: string;
}

export interface LinkHit {
  fig: Resolved;
  /** Identity of the block, for detecting links that loop back on themselves. */
  key: string;
  /** Warnings about the lookup, such as several blocks matching. */
  notes: LinkNote[];
  /** The note the block is in, when known: `[[#Heading]]` links inside it resolve there. */
  note?: string;
}

export interface LinkMiss {
  fig: null;
  msg: string;
  hint: string;
}

/** Anything that can answer a figure link. */
export interface FigureSource {
  find(link: LinkTarget, from?: string): LinkHit | LinkMiss;
}

export const isFigureSource = (x: unknown): x is FigureSource => !!x && typeof (x as FigureSource).find === 'function';

/** Wrap a plain name → figure map (from makeLibrary) as a FigureSource. */
export function recordSource(lib: Library): FigureSource {
  return {
    find(link) {
      const f = lib[link.raw.toLowerCase()] ?? (isNoteLink(link) ? undefined : lib[link.path.toLowerCase()]);
      if (f) return { fig: f, key: 'name:' + link.raw.toLowerCase(), notes: [] };
      const known = Object.keys(lib);
      return {
        fig: null,
        msg: `Figure "${link.raw}" was not found.`,
        hint: known.length ? 'Known figures: ' + known.slice(0, 12).join(', ') : 'No figures found.',
      };
    },
  };
}

/** A Markdown note given to a NoteLibrary. */
export interface NoteInput {
  /** Unique path, such as `Dance/Figures/Waltz box.md`. */
  path: string;
  text: string;
  /** Display name; defaults to the file name without folder or extension. */
  name?: string;
  aliases?: string[];
}

export interface NoteLibraryOptions {
  /** Host link resolution: the path of the note a link path points to, seen from `from`. */
  locate?: (linkPath: string, from?: string) => string | null;
}

interface Entry {
  note: StoredNote;
  block: MdBlock;
  idx: number;
  fig?: Resolved;
}

interface StoredNote {
  path: string;
  name: string;
  aliases: string[];
  entries: Entry[];
}

const basename = (p: string) => p.replace(/^.*\//, '').replace(/\.md$/i, '');
const lc = (s: string) => s.trim().toLowerCase();

/**
 * Stepnote blocks across a set of Markdown notes.
 *
 * A link without a heading is looked up the way plain `[[Name]]` links always were: by the
 * block's `figure:`/`pattern:`/`routine:` name, then the note's name, then its aliases.
 * A link with a heading (`[[Note#Heading]]`, `[[#Heading]]`), a block id (`[[Note#^id]]`) or
 * a folder (`[[Folder/Note]]`) looks in that note and picks the block under that heading.
 * When several blocks match, the first is used and a warning (SN088) says so.
 */
export class NoteLibrary implements FigureSource {
  private notes = new Map<string, StoredNote>();
  private index: { names: Map<string, Entry[]>; notes: Map<string, StoredNote[]> } | null = null;

  constructor(
    notes: NoteInput[] = [],
    private opts: NoteLibraryOptions = {},
  ) {
    notes.forEach((n) => {
      this.set(n);
    });
  }

  set(n: NoteInput): void {
    const note: StoredNote = { path: n.path, name: n.name ?? basename(n.path), aliases: n.aliases ?? [], entries: [] };
    note.entries = scanMarkdown(n.text).map((block, idx) => ({ note, block, idx }));
    this.notes.set(n.path, note);
    this.index = null;
  }

  delete(path: string): void {
    this.notes.delete(path);
    this.index = null;
  }

  get size(): number {
    return this.notes.size;
  }

  private fig(e: Entry): Resolved {
    e.fig ??= resolve(parse(e.block.src));
    return e.fig;
  }

  private idx() {
    if (this.index) return this.index;
    const names = new Map<string, Entry[]>();
    const notes = new Map<string, StoredNote[]>();
    const add = <T>(m: Map<string, T[]>, k: string, v: T) => {
      if (!k) return;
      const l = m.get(lc(k));
      if (l) l.push(v);
      else m.set(lc(k), [v]);
    };
    for (const note of this.notes.values()) {
      for (const e of note.entries) {
        const p = this.fig(e);
        const own = p.meta.figure || p.meta.pattern || p.meta.routine || p.meta.title;
        if (own) add(names, own, e);
      }
      add(notes, note.name, note);
      add(notes, note.path.replace(/\.md$/i, ''), note);
      note.aliases.forEach((a) => {
        add(notes, a, note);
      });
    }
    this.index = { names, notes };
    return this.index;
  }

  /** Every named block, for pickers: name as written, kind, dance, and the note it is in. */
  catalog(): { name: string; kind: Resolved['kind']; dance: string; note: string; steps: number }[] {
    const out: { name: string; kind: Resolved['kind']; dance: string; note: string; steps: number }[] = [];
    for (const note of this.notes.values()) {
      for (const e of note.entries) {
        const p = this.fig(e);
        const name = p.meta.figure || p.meta.pattern || p.meta.routine || p.meta.title;
        if (name) out.push({ name, kind: p.kind, dance: p.dance?.key ?? '', note: note.name, steps: p.steps.length });
      }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Names a plain `[[Name]]` link can use, for hints. */
  names(): string[] {
    return [...this.idx().names.keys()];
  }

  private hit(e: Entry, notes: LinkNote[] = []): LinkHit {
    return { fig: this.fig(e), key: `${e.note.path}:${e.block.line}`, notes, note: e.note.path };
  }

  private noteFor(link: LinkTarget, from?: string): StoredNote | null {
    if (!link.path) return from ? (this.notes.get(from) ?? null) : null;
    const located = this.opts.locate?.(link.path, from);
    if (located && this.notes.has(located)) return this.notes.get(located)!;
    const key = lc(link.path.replace(/\.md$/i, ''));
    const direct = this.idx().notes.get(key);
    if (direct?.length) return direct[0];
    if (key.includes('/')) for (const n of this.notes.values()) if (lc(n.path.replace(/\.md$/i, '')).endsWith('/' + key)) return n;
    return null;
  }

  find(link: LinkTarget, from?: string): LinkHit | LinkMiss {
    if (!isNoteLink(link)) {
      // the original lookup: figure name first
      let byName = this.idx().names.get(lc(link.path));
      if (byName?.length) {
        // a figure in the linking note wins; identical copies are not worth a warning
        const local = byName.filter((e) => e.note.path === from);
        if (local.length) byName = local;
        const same = byName.every((e) => e.block.src.trim() === byName![0].block.src.trim());
        return this.hit(byName[0], byName.length > 1 && !same ? [this.dupes(link, byName)] : []);
      }
    }
    const note = this.noteFor(link, from);
    if (!note) {
      const known = this.names();
      if (!link.path)
        return { fig: null, msg: `No note to look for "#${link.heading.join('#')}" in.`, hint: 'A link that starts with # points into the same note.' };
      return {
        fig: null,
        msg: `Figure "${link.raw}" was not found.`,
        hint: known.length ? 'Known figures: ' + known.slice(0, 12).join(', ') : 'No figures found.',
      };
    }
    return this.pick(note, link);
  }

  private dupes(link: LinkTarget, es: Entry[]): LinkNote {
    const where = es.map((e) => `${e.note.name}${e.block.headings.length ? '#' + e.block.headings[e.block.headings.length - 1] : ''}`);
    return {
      level: 'warn',
      code: 'SN088',
      msg: `${es.length} blocks match "${link.raw}"; using the first (${where[0]}).`,
      hint: `Pick one with a heading: ${where
        .slice(0, 4)
        .map((w) => `[[${w}]]`)
        .join(', ')}.`,
    };
  }

  /** Choose the block in a note that a link points to. */
  private pick(note: StoredNote, link: LinkTarget): LinkHit | LinkMiss {
    const all = note.entries;
    if (!all.length) return { fig: null, msg: `"${note.name}" has no stepnote blocks.`, hint: '' };
    if (link.blockId) {
      const e = all.find((x) => x.block.blockId === link.blockId);
      return e
        ? this.hit(e)
        : { fig: null, msg: `No stepnote block with id ^${link.blockId} in "${note.name}".`, hint: 'Put ^id on the line right after the closing fence.' };
    }
    let cands: Entry[];
    if (link.heading.length) {
      const want = link.heading.map(normHeading);
      const last = want[want.length - 1];
      const before = want.slice(0, -1);
      // earlier link headings must enclose the matched one, in order
      const encloses = (hs: string[], k: number) => {
        let j = 0;
        for (let i = 0; i < k && j < before.length; i++) if (hs[i] === before[j]) j++;
        return j === before.length;
      };
      const norm = (e: Entry) => e.block.headings.map(normHeading);
      cands = all.filter((e) => {
        const hs = norm(e);
        return hs.length > 0 && hs[hs.length - 1] === last && encloses(hs, hs.length - 1);
      });
      // nothing directly under it: blocks in its subsections
      if (!cands.length) cands = all.filter((e) => norm(e).some((h, k, hs) => h === last && encloses(hs, k)));
      // or a block whose own name is the "heading"
      if (!cands.length) cands = all.filter((e) => normHeading(this.fig(e).name) === last);
      if (!cands.length) {
        const hs = [...new Set(all.flatMap((e) => (e.block.headings.length ? [e.block.headings[e.block.headings.length - 1]] : [])))];
        return {
          fig: null,
          msg: `No stepnote block under heading "${link.heading.join('#')}" in "${note.name}".`,
          hint: hs.length ? 'Headings with blocks: ' + hs.slice(0, 8).join(', ') : 'This note has no headings above its blocks.',
        };
      }
    } else {
      cands = all;
      if (all.length > 1) {
        const named = all.filter((e) => lc(this.fig(e).name) === lc(basename(link.path)));
        if (named.length) cands = named;
      }
    }
    if (cands.length === 1) return this.hit(cands[0]);
    const under = link.heading.length ? ` under "${link.heading[link.heading.length - 1]}"` : '';
    return this.hit(cands[0], [
      {
        level: 'warn',
        code: 'SN088',
        msg: `"${note.name}" has ${cands.length} stepnote blocks${under}; using the first.`,
        hint: link.heading.length
          ? 'Give each block its own heading, or add a block id (^id after the fence) and link [[Note#^id]].'
          : `Link one by its heading, e.g. [[${note.name}#Heading]].`,
      },
    ]);
  }
}
