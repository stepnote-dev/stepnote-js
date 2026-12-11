// The graphical step editor. Plain DOM (no Obsidian API) so the dev preview can show it.
//
// Steps are added on the drawing itself: dashed "candidate" feet show where the free foot
// would land for each direction, and clicking one adds that step. Clicking a step opens a
// sidebar with all of its details. The block mounts the drawing into `canvas` and passes
// `extras()` to the renderer.
import { ALIGN, ARM_POS, DANCES, DIR, DIR_LABEL, HANDS, POS_CODES, SIZE_NAMES } from '../core/constants';
import { armName, formatArms, frameText, normHands, normPos, parseArms, posName } from '../core/frame';
import { build } from '../core/model';
import type { Arm, Foot, Model } from '../core/types';
import { oppFoot, parseAngleDir, parseSize } from '../core/util';
import type { Candidate } from '../render/figure';
import { icon } from '../toolbar';
import { emptyStep, getMod, SourceDoc, type StepFields, setFlag, setMod } from './doc';

export interface EditorCallbacks {
  /** The text or selection changed; redraw the figure (with `extras()`). */
  change(src: string): void;
  /** Write the text back to the note (the Save button; manual saving only). */
  save(src: string): void;
}

export interface EditorOptions {
  /** Changes are written to the note as you go, so there is no Save or Revert button. */
  live?: boolean;
}

/** Saving state shown in live mode. */
export type LiveStatus = 'saved' | 'pending' | 'saving' | 'error';

export type Child = Node | string | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | undefined> = {},
  ...kids: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) e.setAttribute(k, v);
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

export function iconButton(name: string, tip: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', { type: 'button', class: 'sn-ibtn ' + cls, title: tip, 'aria-label': tip }, icon(name));
  b.addEventListener('click', onClick);
  return b;
}

export function textButton(text: string, onClick: () => void, cls = '', tip?: string): HTMLButtonElement {
  const b = el('button', { type: 'button', class: cls, title: tip }, text);
  b.addEventListener('click', onClick);
  return b;
}

/** `key` identifies the control so focus can come back to it after a redraw. */
export function select(key: string, options: [string, string][], value: string, onChange: (v: string) => void, label: string): HTMLSelectElement {
  const s = el('select', { class: 'dropdown', 'aria-label': label, 'data-k': key });
  for (const [v, t] of options) {
    const o = el('option', { value: v }, t);
    if (v === value) o.selected = true;
    s.append(o);
  }
  if (!options.some(([v]) => v === value) && value) {
    const o = el('option', { value }, value);
    o.selected = true;
    s.append(o);
  }
  s.addEventListener('change', () => onChange(s.value));
  return s;
}

export function input(key: string, value: string, onChange: (v: string) => void, attrs: Record<string, string> = {}): HTMLInputElement {
  const i = el('input', { type: 'text', 'data-k': key, ...attrs });
  i.value = value;
  i.addEventListener('change', () => onChange(i.value));
  return i;
}

function checkbox(key: string, checked: boolean, onChange: (v: boolean) => void): HTMLInputElement {
  const c = el('input', { type: 'checkbox', 'data-k': key });
  c.checked = checked;
  c.addEventListener('change', () => onChange(c.checked));
  return c;
}

/** A labelled form row with a short explanation for people learning the notation. */
export function field(label: string, control: HTMLElement, help = ''): HTMLElement {
  return el('label', { class: 'sn-field' }, el('span', { class: 'sn-flabel' }, label), control, help ? el('small', { class: 'sn-fhelp' }, help) : null);
}

const ALIGN_LABELS: Record<string, string> = {
  LOD: 'line of dance',
  DW: 'diagonal to wall',
  W: 'wall',
  DWC: 'diagonal wall, against LOD',
  ALOD: 'against line of dance',
  DCC: 'diagonal centre, against LOD',
  C: 'centre',
  DC: 'diagonal to centre',
};
const ALIGN_OPTS: [string, string][] = [['', '—'], ...Object.keys(ALIGN).map((k): [string, string] => [k, `${k} (${ALIGN_LABELS[k]})`])];
const SIZE_OPTS: [string, string][] = [['', 'default size'], ...SIZE_NAMES.filter(([n]) => n > 0).map(([, n]): [string, string] => [n, n])];
const NAMED_DIRS = ['fwd', 'back', 'side', 'close', 'fs', 'bs', 'xf', 'xb', 'ip'] as const;

/** Keys, laid out like the directions around the moving foot (dancer's view). */
const KEYS = [
  ['q', 'w', 'e'],
  ['a', 's', 'd'],
  ['z', 'x', 'c'],
];
/** Directions in the same layout for each moving foot: LF's outside is to the left. */
const PAD: Record<Foot, string[][]> = {
  LF: [
    ['fs', 'fwd', 'xf'],
    ['side', 'ip', 'close'],
    ['bs', 'back', 'xb'],
  ],
  RF: [
    ['xf', 'fwd', 'fs'],
    ['close', 'ip', 'side'],
    ['xb', 'back', 'bs'],
  ],
};
const SHORT: Record<string, string> = {
  fwd: 'fwd',
  back: 'back',
  side: 'side',
  close: 'close',
  fs: 'fwd-side',
  bs: 'back-side',
  xf: 'cross',
  xb: 'cross',
  ip: 'in place',
};

type Side = 'step' | 'info' | 'text' | null;
/** Add: dashed feet show where the next step can go. Edit: clicking a step opens its details. */
type Mode = 'add' | 'edit';
type Snapshot = { src: string; sel: number };

export class StepEditor {
  readonly el: HTMLElement;
  /** Where the block mounts the drawing. */
  readonly canvas: HTMLElement;
  private bar: HTMLElement;
  private side: HTMLElement;
  private doc: SourceDoc;
  private original: string;
  private model: Model;
  /** Selected step: new steps go after it, and the sidebar shows it. */
  private sel: number;
  private sideView: Side = null;
  private mode: Mode;
  private otherFoot = false;
  private size = '';
  private angle = '45';
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private cands: Candidate[] = [];
  private live: boolean;
  private liveStatus: LiveStatus = 'saved';

  constructor(
    src: string,
    private cb: EditorCallbacks,
    opts: EditorOptions = {},
  ) {
    this.live = !!opts.live;
    this.original = src;
    this.doc = new SourceDoc(src);
    this.model = build(src);
    this.sel = this.doc.steps().length - 1;
    this.mode = this.sel < 0 ? 'add' : 'edit'; // a figure with no steps starts in Add, ready for the first one
    this.bar = el('div', { class: 'sn-ed-bar' });
    this.canvas = el('div', { class: 'sn-ed-canvas', tabindex: '0', 'aria-label': 'Figure. Click a dashed foot to add a step, or a step to edit it.' });
    this.side = el('aside', { class: 'sn-ed-side' });
    this.el = el('div', { class: 'sn-editor' }, this.bar, el('div', { class: 'sn-ed-stage' }, this.canvas, this.side));
    this.canvas.addEventListener('click', (e) => this.onCanvasClick(e));
    this.el.addEventListener('keydown', (e) => this.onKey(e));
    this.refresh(false);
  }

  get src(): string {
    return this.doc.toString();
  }

  get dirty(): boolean {
    return this.src !== this.original;
  }

  /** Mark the given text (default: the current text) as what the note holds. */
  markSaved(src = this.src): void {
    this.original = src;
    if (this.live) this.liveStatus = this.dirty ? 'pending' : 'saved';
    this.drawBar();
  }

  /** Live mode: show the saving state in the bar. */
  setLiveStatus(st: LiveStatus): void {
    if (st === this.liveStatus) return;
    this.liveStatus = st;
    this.drawBar();
  }

  /** Hand the editor to a new block (after a save re-renders the note). */
  setCallbacks(cb: EditorCallbacks): void {
    this.cb = cb;
  }

  /** A brand-new block: no dance and no steps yet, so the editor only asks which dance. */
  get choosingDance(): boolean {
    return this.doc.steps().length === 0 && !this.doc.getMeta('dance').trim();
  }

  /** The user is typing in one of the editor's fields. */
  get typing(): boolean {
    const a = this.el.ownerDocument.activeElement;
    return !!a && this.el.contains(a) && a.matches('textarea, input:not([type=checkbox]):not([type=radio])');
  }

  /** Extra render options for the drawing: candidate feet and the selected step. */
  extras(): { candidates: Candidate[]; selected?: number } {
    return { candidates: this.mode === 'add' ? this.cands : [], selected: this.sel >= 0 ? this.sel : undefined };
  }

  /* ---------- state changes ---------- */

  /** Change the text, with undo. */
  private mutate(fn: () => void): void {
    const before = { src: this.src, sel: this.sel };
    fn();
    if (this.src !== before.src) {
      this.undoStack.push(before);
      if (this.undoStack.length > 200) this.undoStack.shift();
      this.redoStack = [];
    }
    this.refresh();
  }

  private restore(from: Snapshot[], to: Snapshot[]): void {
    const s = from.pop();
    if (!s) return;
    to.push({ src: this.src, sel: this.sel });
    this.doc = new SourceDoc(s.src);
    this.sel = s.sel;
    this.refresh();
  }

  private undo(): void {
    this.restore(this.undoStack, this.redoStack);
  }
  private redo(): void {
    this.restore(this.redoStack, this.undoStack);
  }

  /** Rebuild after any change (text or selection) and redraw. */
  private refresh(notify = true): void {
    const n = this.doc.steps().length;
    this.sel = Math.min(this.sel, n - 1);
    if (this.sideView === 'step' && this.sel < 0) this.sideView = null;
    this.model = build(this.src);
    this.el.classList.toggle('is-choosing', this.choosingDance);
    this.cands = this.computeCandidates();
    if (this.live && this.dirty && this.liveStatus === 'saved') this.liveStatus = 'pending';
    this.drawBar();
    this.drawSide();
    if (notify) this.cb.change(this.src);
  }

  private select(k: number, open = true): void {
    this.sel = k;
    this.otherFoot = false;
    this.sideView = open ? 'step' : this.sideView === 'step' ? null : this.sideView;
    this.refresh();
  }

  private setMode(m: Mode): void {
    this.mode = m;
    if (m === 'edit' && this.sel >= 0 && !this.sideView) this.sideView = 'step';
    this.refresh();
  }

  private foot(): Foot {
    const auto = this.doc.nextFoot(this.sel);
    return this.otherFoot ? oppFoot(auto) : auto;
  }

  private newStep(dir: string): StepFields {
    const f = emptyStep(this.foot(), dir);
    if (this.size && dir !== 'close' && dir !== 'ip') f.size = this.size;
    return f;
  }

  private add(dir: string): void {
    this.mutate(() => {
      this.sel = this.doc.insertStep(this.sel, this.newStep(dir));
      this.otherFoot = false;
    });
    this.canvas.focus({ preventScroll: true });
  }

  /** Where the free foot lands for each direction, found by building the figure with that step added. */
  private computeCandidates(): Candidate[] {
    const foot = this.foot();
    const out: Candidate[] = [];
    PAD[foot].forEach((row, r) => {
      row.forEach((dir, c) => {
        if (dir === 'ip') return; // lands on the foot itself; it's a button in the bar instead
        const d = new SourceDoc(this.src);
        const k = d.insertStep(this.sel, this.newStep(dir));
        const m = build(d.toString());
        const s = m.kind === 'figure' ? m.steps[k] : undefined;
        if (!s) return;
        // skip a move that goes nowhere (close when already closed) or lands on another candidate
        if (Math.hypot(s.x - s.from.x, s.y - s.from.y) < 0.08) return;
        if (out.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < 0.15)) return;
        out.push({ dir, foot, x: s.x, y: s.y, rot: s.rot, label: SHORT[dir], key: KEYS[r][c] });
      });
    });
    return out;
  }

  /* ---------- input ---------- */

  private onCanvasClick(e: MouseEvent): void {
    const t = e.target as Element;
    const cand = t.closest('.sn-cand');
    if (cand) {
      this.add(cand.getAttribute('data-dir')!);
      return;
    }
    const hit = t.closest('[data-i]');
    if (!hit || hit.hasAttribute('data-fol')) return;
    const k = Number(hit.getAttribute('data-i'));
    if (!Number.isInteger(k)) return;
    // adding: a step becomes the place new steps go after (the sidebar follows if it's open)
    if (this.mode === 'add') {
      this.select(k, this.sideView === 'step');
      return;
    }
    // editing: clicking the open step again closes the sidebar
    this.select(k, !(k === this.sel && this.sideView === 'step'));
  }

  private onKey(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    if (t.closest('input, select, textarea')) {
      if (e.key === 'Escape') t.blur();
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    let done = true;
    if (mod && key === 'z') e.shiftKey ? this.redo() : this.undo();
    else if (mod && key === 'y') this.redo();
    else if (mod || e.altKey) done = false;
    else if (key === 'escape') {
      this.sideView = null;
      this.refresh();
    } else if (key === 'm') this.setMode(this.mode === 'add' ? 'edit' : 'add');
    else if (key === 'enter' && this.mode === 'edit' && this.sel >= 0) {
      this.sideView = 'step';
      this.refresh();
    } else if (this.mode !== 'add' && key !== 'arrowleft' && key !== 'arrowright' && key !== 'delete' && key !== 'backspace') done = false;
    else if (key === 'f') {
      this.otherFoot = !this.otherFoot;
      this.refresh();
    } else if (key === 's') this.add('ip');
    else if (key === 'arrowleft' || key === 'arrowright') {
      const n = this.doc.steps().length;
      if (n) this.select((this.sel + (key === 'arrowleft' ? -1 : 1) + n) % n, this.sideView === 'step' || this.mode === 'edit');
    } else if ((key === 'delete' || key === 'backspace') && this.sel >= 0) this.deleteSel();
    else {
      const c = this.cands.find((x) => x.key === key);
      if (c) this.add(c.dir);
      else done = false;
    }
    if (done) e.preventDefault();
  }

  private deleteSel(): void {
    this.mutate(() => {
      this.doc.deleteStep(this.sel);
      this.sel--;
      if (this.sel < 0 && this.doc.steps().length) this.sel = 0;
    });
  }

  /* ---------- quick bar ---------- */

  private drawBar(): void {
    const foot = this.foot();
    const n = this.doc.steps().length;
    const errs = this.model.diag.filter((d) => d.level === 'error').length;
    const warns = this.model.diag.length - errs;
    const swap = el(
      'button',
      {
        type: 'button',
        class: 'sn-ed-next' + (this.otherFoot ? ' other' : ''),
        title: 'The foot for the next step. Click (or press F) to use the other foot.',
      },
      el('span', { class: 'sn-ed-flabel' }, n ? 'Next' : 'First'),
      el('span', { class: 'sn-ed-foot ' + (foot === 'LF' ? 'lf' : 'rf') }, foot),
      icon('ArrowLeftRight'),
    );
    swap.addEventListener('click', () => {
      this.otherFoot = !this.otherFoot;
      this.refresh();
    });
    const ang = input('q-angle', this.angle, (v) => (this.angle = v), {
      type: 'number',
      step: '15',
      class: 'sn-num',
      'aria-label': 'Angle in degrees',
      title: 'Degrees from straight ahead: 90 = right, -90 = left',
    });
    const undo = iconButton('Undo2', 'Undo (Ctrl/Cmd+Z)', () => this.undo());
    const redo = iconButton('Redo2', 'Redo (Ctrl/Cmd+Shift+Z)', () => this.redo());
    undo.disabled = !this.undoStack.length;
    redo.disabled = !this.redoStack.length;
    const sideBtn = (view: Side, name: string, tip: string) => {
      const b = iconButton(name, tip, () => {
        this.sideView = this.sideView === view ? null : view;
        this.drawBar();
        this.drawSide();
      });
      b.setAttribute('aria-pressed', String(this.sideView === view));
      return b;
    };
    const revert = textButton(
      'Revert',
      () =>
        this.mutate(() => {
          this.doc = new SourceDoc(this.original);
        }),
      '',
      'Go back to the saved version',
    );
    const save = textButton('Save', () => this.cb.save(this.src), 'mod-cta');
    revert.disabled = save.disabled = !this.dirty;
    const LIVE_TEXT: Record<LiveStatus, [string, string]> = {
      saved: ['Saved', 'Changes are written to the note as you go. Undo (Ctrl/Cmd+Z) takes them back.'],
      pending: ['Saving…', 'Your change will be written to the note in a moment.'],
      saving: ['Saving…', 'Writing to the note.'],
      error: ['Not saved', 'This block changed in the note, so the editor stopped writing. Copy your changes from Stepnote text.'],
    };
    const state = this.live
      ? el(
          'span',
          { class: 'sn-ed-state' + (this.liveStatus === 'error' ? ' error' : ''), title: LIVE_TEXT[this.liveStatus][1] },
          LIVE_TEXT[this.liveStatus][0],
        )
      : el('span', { class: 'sn-ed-state' + (this.dirty ? ' dirty' : '') }, this.dirty ? 'Unsaved' : 'Saved');
    const modeBtn = (m: Mode, name: string, label: string, tip: string) => {
      const b = el('button', { type: 'button', class: 'sn-ed-mode', 'aria-pressed': String(this.mode === m), title: tip }, icon(name), label);
      b.addEventListener('click', () => this.setMode(m));
      return b;
    };
    if (this.choosingDance) {
      // nothing to draw until the dance is known: a single dropdown, then the editor opens in Add mode
      const pick = select(
        'q-dance',
        [['', 'Choose a dance…'], ...Object.values(DANCES).map((x): [string, string] => [x.key, x.label])],
        '',
        (v) => {
          if (!v) return;
          this.mode = 'add';
          this.mutate(() => this.doc.setMeta('dance', v));
          this.canvas.focus({ preventScroll: true });
        },
        'Dance',
      );
      pick.classList.add('sn-ed-dance');
      this.bar.replaceChildren(pick);
      return;
    }
    const adding = this.mode === 'add';
    this.bar.replaceChildren(
      el(
        'div',
        { class: 'sn-ed-modes', role: 'group', 'aria-label': 'Editor mode' },
        modeBtn('add', 'Plus', 'Add', 'Add steps: click a dashed foot (M to switch)'),
        modeBtn('edit', 'SquarePen', 'Edit', 'Edit steps: click a step to change it (M to switch)'),
      ),
      adding
        ? el(
            'div',
            { class: 'sn-ed-group' },
            swap,
            select(
              'q-size',
              SIZE_OPTS,
              this.size,
              (v) => {
                this.size = v;
                this.refresh();
              },
              'Size of new steps',
            ),
            textButton('In place', () => this.add('ip'), '', `Add ${foot} in place (S)`),
            el(
              'span',
              { class: 'sn-ed-angle' },
              ang,
              textButton(
                '∠ Add',
                () => {
                  const a = parseFloat(ang.value);
                  if (!Number.isNaN(a)) {
                    this.angle = ang.value;
                    this.add(`${a}deg`);
                  }
                },
                '',
                'Add a step at this angle',
              ),
            ),
          )
        : '',
      el(
        'div',
        { class: 'sn-ed-group' },
        undo,
        redo,
        sideBtn('info', 'Settings2', 'Figure info: name, dance, timing…'),
        sideBtn('text', 'Code', 'Stepnote text'),
      ),
      el(
        'div',
        { class: 'sn-ed-group sn-ed-end' },
        state,
        errs || warns
          ? el('span', { class: 'sn-ed-problems', title: this.model.diag.map((d) => `Line ${d.line}: ${d.msg}`).join('\n') }, `⚠ ${errs + warns}`)
          : null,
        this.live ? null : revert,
        this.live ? null : save,
      ),
      el(
        'div',
        { class: 'sn-ed-hint' },
        !adding
          ? n
            ? 'Click a step to edit it. ← → move between steps, Delete removes one. Switch to Add to place new steps.'
            : 'No steps yet: switch to Add to place the first one.'
          : n
            ? `Click a dashed foot to add the next step after step ${this.sel + 1} (or press Q W E · A D · Z X C). Click a step to add after it instead.`
            : 'Click a dashed foot to place the first step.',
      ),
    );
  }

  /* ---------- sidebar ---------- */

  private drawSide(): void {
    const active = document.activeElement;
    const focus = active && this.side.contains(active) ? active.getAttribute('data-k') : null;
    const v = this.sideView;
    // slide in only when the sidebar opens; not when a save moves the editor into a re-rendered block
    if (v && !this.el.classList.contains('has-side')) {
      this.side.classList.add('opening');
      this.side.addEventListener('animationend', () => this.side.classList.remove('opening'), { once: true });
    }
    this.el.classList.toggle('has-side', !!v);
    if (!v) {
      this.side.replaceChildren();
      return;
    }
    const title = v === 'step' ? `Step ${this.sel + 1}` : v === 'info' ? 'Figure info' : 'Stepnote text';
    const head = el('div', { class: 'sn-side-head' }, el('strong', {}, title));
    if (v === 'step') {
      const n = this.doc.steps().length;
      head.append(
        iconButton('ChevronLeft', 'Previous step (←)', () => this.select((this.sel - 1 + n) % n)),
        iconButton('ChevronRight', 'Next step (→)', () => this.select((this.sel + 1) % n)),
      );
    }
    head.append(
      iconButton(
        'X',
        'Close (Esc)',
        () => {
          this.sideView = null;
          this.drawBar();
          this.drawSide();
        },
        'sn-side-close',
      ),
    );
    const body = v === 'step' ? this.stepView() : v === 'info' ? this.metaView() : this.textView();
    this.side.replaceChildren(head, ...body);
    if (focus) this.side.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus();
  }

  /* ---------- the selected step ---------- */
  private stepView(): Node[] {
    const s = this.doc.steps()[this.sel];
    if (!s) return [];
    const k = this.sel;
    const f: StepFields = { ...s.f, flags: [...s.f.flags], mods: s.f.mods.map((m): [string, string] => [...m]) };
    const save = () => this.mutate(() => this.doc.updateStep(k, f));
    const named = DIR[f.dir.toLowerCase()];
    const ang = named ? null : parseAngleDir(f.dir);
    const sizeNum = f.size ? parseSize(f.size) : null;
    const sizeName = sizeNum !== null && !Number.isNaN(sizeNum) ? (SIZE_NAMES.find(([x]) => x === sizeNum)?.[1] ?? 'custom') : f.size ? 'custom' : '';
    const flag = (name: string, label: string, help: string) =>
      el(
        'label',
        { class: 'sn-check', title: help },
        checkbox('f-' + name, f.flags.includes(name), (on) => {
          setFlag(f, name, on);
          save();
        }),
        ' ' + label,
      );
    const mod = (key: string, label: string, placeholder: string, help: string) =>
      field(
        label,
        input(
          'm-' + key,
          getMod(f, key),
          (v) => {
            setMod(f, key, v);
            save();
          },
          { placeholder },
        ),
        help,
      );

    // a panel break right before this step
    const items = this.doc.items();
    const at = items.findIndex((it) => it.kind === 'step' && it.line === s.line);
    const prev = items[at - 1];
    const panel = prev?.kind === 'panel' ? prev : null;

    return [
      el(
        'div',
        { class: 'sn-fgrid' },
        field(
          'Foot',
          select(
            'foot',
            [
              ['LF', 'LF (left)'],
              ['RF', 'RF (right)'],
            ],
            f.foot,
            (v) => {
              f.foot = v as Foot;
              save();
            },
            'Foot',
          ),
        ),
        field(
          'Direction',
          el(
            'div',
            { class: 'sn-inline' },
            select(
              'dir',
              [...NAMED_DIRS.map((x): [string, string] => [x, DIR_LABEL[x]]), ['angle', 'angle…']],
              named ?? (ang !== null ? 'angle' : f.dir),
              (v) => {
                f.dir = v === 'angle' ? '45deg' : v;
                if (v === 'close' || v === 'ip') f.size = '';
                save();
              },
              'Direction',
            ),
            ang !== null
              ? input(
                  'angle',
                  String(Math.round(ang)),
                  (v) => {
                    const a = parseFloat(v);
                    if (!Number.isNaN(a)) {
                      f.dir = `${a}deg`;
                      save();
                    }
                  },
                  { type: 'number', step: '5', class: 'sn-num', 'aria-label': 'Angle in degrees' },
                )
              : null,
          ),
          ang !== null ? 'Degrees from straight ahead, clockwise.' : `Relative to the moving foot: ${f.foot} side goes ${f.foot === 'LF' ? 'left' : 'right'}.`,
        ),
        named === 'close' || named === 'ip'
          ? null
          : field(
              'Size',
              el(
                'div',
                { class: 'sn-inline' },
                select(
                  'size',
                  [...SIZE_OPTS, ['custom', 'custom…']],
                  sizeName,
                  (v) => {
                    f.size = v === 'custom' ? '0.6' : v;
                    save();
                  },
                  'Size',
                ),
                sizeName === 'custom'
                  ? input(
                      'size-n',
                      f.size,
                      (v) => {
                        f.size = v.trim();
                        save();
                      },
                      { class: 'sn-num', 'aria-label': 'Size in strides' },
                    )
                  : null,
              ),
              'In strides: full = 1, half = 0.5.',
            ),
        field(
          'Count',
          input(
            'count',
            f.count,
            (v) => {
              f.count = v.trim();
              save();
            },
            { placeholder: 'from timing' },
          ),
          'When the step lands, e.g. 1, 2&, S, Q.',
        ),
      ),
      el(
        'div',
        { class: 'sn-checks' },
        flag('noweight', 'No weight (tap)', 'The foot touches without taking weight; the same foot moves next.'),
        flag('cbm', 'CBM', 'Contrary body movement.'),
        flag('cbmp', 'CBMP', 'Contrary body movement position.'),
        flag('pivot', 'Pivot', 'Turn on the ball of the standing foot.'),
      ),
      el(
        'details',
        { class: 'sn-side-more', open: f.mods.length ? '' : undefined },
        el('summary', {}, 'Turn, alignment, footwork…'),
        el(
          'div',
          { class: 'sn-fgrid' },
          mod('turn', 'Turn', 'e.g. 1/4R, 90, -45', 'How much the body turns. R = right, L = left.'),
          field(
            'Align to',
            select(
              'm-align',
              ALIGN_OPTS,
              getMod(f, 'align').toUpperCase(),
              (v) => {
                setMod(f, 'align', v);
                save();
              },
              'Align to',
            ),
            'Finish facing this way in the room.',
          ),
          mod('fw', 'Footwork', 'e.g. HT, T, H-F', 'H heel, T toe, B ball, F flat, IE inside edge.'),
          field(
            'Rise / fall',
            select(
              'm-rf',
              [
                ['', '—'],
                ['rise', 'rise'],
                ['lower', 'lower'],
              ],
              getMod(f, 'rf'),
              (v) => {
                setMod(f, 'rf', v);
                save();
              },
              'Rise or fall',
            ),
          ),
          field(
            'Sway',
            select(
              'm-sway',
              [
                ['', '—'],
                ['L', 'left'],
                ['R', 'right'],
              ],
              getMod(f, 'sway').toUpperCase(),
              (v) => {
                setMod(f, 'sway', v);
                save();
              },
              'Sway',
            ),
          ),
          mod('hold', 'Held count', 'e.g. 1', 'Beats to hold after the step (not the dance hold).'),
          mod('beats', 'Beats', 'e.g. 1.5', 'Exact length in beats.'),
          mod('note', 'Note', '', 'Free text shown in the table.'),
        ),
      ),
      this.holdView(k, f, save),
      el(
        'div',
        { class: 'sn-side-panel' },
        panel
          ? field(
              'Starts panel',
              el(
                'div',
                { class: 'sn-inline' },
                input('panel', panel.label, (v) => this.mutate(() => this.doc.setPanel(panel.line, v)), { placeholder: 'Panel name' }),
                iconButton('Trash2', 'Remove panel break', () => this.mutate(() => this.doc.deleteLine(panel.line))),
              ),
              'Panels split the figure into parts, e.g. "Walk, walk".',
            )
          : textButton(
              'Start a panel at this step',
              () => this.mutate(() => this.doc.addPanel(k - 1, `Part ${items.filter((x) => x.kind === 'panel').length + 1}`)),
              'sn-linkbtn',
            ),
      ),
      el(
        'div',
        { class: 'sn-side-actions' },
        textButton('Move earlier', () =>
          this.mutate(() => {
            if (this.doc.moveStep(k, -1)) this.sel = k - 1;
          }),
        ),
        textButton('Move later', () =>
          this.mutate(() => {
            if (this.doc.moveStep(k, 1)) this.sel = k + 1;
          }),
        ),
        textButton('Delete step', () => this.deleteSel(), 'mod-warning'),
      ),
    ].filter((x): x is NonNullable<typeof x> => !!x);
  }

  /* ---------- hold and arms: written only where they change ---------- */
  private holdView(k: number, f: StepFields, save: () => void): HTMLElement | null {
    const m = this.model;
    if (m.kind !== 'figure') return null;
    const before = (k > 0 ? m.steps[k - 1]?.frame : null) ?? m.frame0;
    let since = 'the start';
    for (let j = k - 1; j >= 0; j--)
      if (m.steps[j]?.frameChange?.includes('pos')) {
        since = `step ${j + 1}`;
        break;
      }
    const pos = getMod(f, 'pos') ? normPos(getMod(f, 'pos')).code : '';
    const chip = (code: string, label: string, tip: string) => {
      const b = textButton(
        label,
        () => {
          setMod(f, 'pos', code);
          save();
        },
        'sn-holdchip',
        tip,
      );
      b.setAttribute('aria-pressed', String(pos === code));
      b.setAttribute('data-k', 'pos-' + (code || 'keep'));
      return b;
    };
    const arms = parseArms(getMod(f, 'arms')).arms;
    const armSel = (side: Arm, label: string) =>
      field(
        label,
        select(
          'arms-' + side,
          [['', `keep (${armName(before.arms[side] || 'in')})`], ...Object.entries(ARM_POS)],
          arms[side] ?? '',
          (v) => {
            arms[side] = v || undefined;
            setMod(f, 'arms', formatArms(arms));
            save();
          },
          label,
        ),
      );
    return el(
      'details',
      { class: 'sn-side-more sn-holdsec', open: pos || getMod(f, 'hands') || getMod(f, 'arms') || frameText(m.frame0) ? '' : undefined },
      el('summary', {}, 'Hold and arms'),
      el(
        'small',
        { class: 'sn-fhelp' },
        before.pos || before.hands
          ? `Before this step: ${frameText(before)}${before.pos ? ` (since ${since})` : ''}.`
          : 'No hold stated before this step. Set the starting hold in Figure info.',
      ),
      el('div', { class: 'sn-flabel' }, 'Position'),
      el(
        'div',
        { class: 'sn-holdchips', role: 'group', 'aria-label': 'Position from this step' },
        chip('', 'Keep', 'No change at this step'),
        ...Object.keys(POS_CODES).map((c) => chip(c, posName(c), c)),
      ),
      pos && !POS_CODES[pos] ? el('small', { class: 'sn-fhelp' }, `Written as ${pos}.`) : null,
      el(
        'div',
        { class: 'sn-fgrid' },
        field(
          'Hand hold',
          select(
            'hands',
            [['', `keep${before.hands ? ` (${before.hands})` : ''}`], ...Object.entries(HANDS).map(([c, n]): [string, string] => [c, `${c}: ${n}`])],
            getMod(f, 'hands') ? normHands(getMod(f, 'hands')).code : '',
            (v) => {
              setMod(f, 'hands', v);
              save();
            },
            'Hand hold',
          ),
          'Lead’s hand first.',
        ),
        armSel('L', 'Left arm'),
        armSel('R', 'Right arm'),
      ),
      el('small', { class: 'sn-fhelp' }, 'Changes stay in effect until another step changes them. Arms are the lead’s; the follow’s are mirrored.'),
    );
  }

  /* ---------- figure info (header) ---------- */
  private metaView(): Node[] {
    const d = this.doc;
    const set = (k: string) => (v: string) => this.mutate(() => d.setMeta(k, v));
    const dance = this.model.kind === 'figure' ? this.model.dance : null;
    const known = ['figure', 'dance', 'timing', 'tempo', 'size', 'weight', 'enter', 'exit', 'pos', 'hands', 'level', 'note', 'layout', 'partner'];
    const other = d.meta().filter((m) => !known.includes(m.key));
    const w = d.getMeta('weight');
    return [
      el(
        'div',
        { class: 'sn-fgrid' },
        field('Name', input('figure', d.getMeta('figure'), set('figure'), { placeholder: 'e.g. Natural turn' })),
        field(
          'Dance',
          select(
            'dance',
            [['', '— none —'], ...Object.values(DANCES).map((x): [string, string] => [x.key, x.label])],
            d.getMeta('dance').toLowerCase(),
            set('dance'),
            'Dance',
          ),
          'Sets the beats per bar, tempo, step size and footwork.',
        ),
        field(
          'Timing',
          input('timing', d.getMeta('timing'), set('timing'), { placeholder: 'e.g. SQQ or 1 2 3' }),
          'Counts for steps without one. S = slow, Q = quick.',
        ),
        field(
          'Tempo',
          input('tempo', d.getMeta('tempo'), set('tempo'), { placeholder: dance ? `${dance.tempo} (dance default)` : 'bpm' }),
          'Beats per minute.',
        ),
        field('Default step size', select('size', SIZE_OPTS, d.getMeta('size'), set('size'), 'Default step size')),
        field(
          'Starting weight',
          select(
            'weight',
            [
              ['', 'auto'],
              ['RF', 'on RF (LF free)'],
              ['LF', 'on LF (RF free)'],
            ],
            /^l/i.test(w) ? 'LF' : /^r/i.test(w) ? 'RF' : '',
            set('weight'),
            'Starting weight',
          ),
          'Which foot holds the weight before step 1.',
        ),
        field(
          'Starts facing',
          select('enter', ALIGN_OPTS, d.getMeta('enter').toUpperCase(), set('enter'), 'Starts facing'),
          'Alignment in the room at the start.',
        ),
        field('Ends facing', select('exit', ALIGN_OPTS, d.getMeta('exit').toUpperCase(), set('exit'), 'Ends facing')),
        field(
          'Starting hold',
          select(
            'pos',
            [['', '— not stated —'], ...Object.keys(POS_CODES).map((c): [string, string] => [c, `${posName(c)} (${c})`])],
            d.getMeta('pos') ? normPos(d.getMeta('pos')).code : '',
            set('pos'),
            'Starting hold',
          ),
          'Steps write pos= only where it changes.',
        ),
        field(
          'Starting hand hold',
          select(
            'hands',
            [['', '— not stated —'], ...Object.entries(HANDS).map(([c, n]): [string, string] => [c, `${c}: ${n}`])],
            d.getMeta('hands') ? normHands(d.getMeta('hands')).code : '',
            set('hands'),
            'Starting hand hold',
          ),
        ),
        field('Level', input('level', d.getMeta('level'), set('level'), { placeholder: 'e.g. bronze' })),
        field('Notes', input('note', d.getMeta('note'), set('note'))),
        field(
          'Layout',
          select(
            'layout',
            [
              ['', 'plugin setting'],
              ['progression', 'movement'],
              ['panels', 'movement by panel'],
              ['in-place', 'in place'],
            ],
            d.getMeta('layout'),
            set('layout'),
            'Layout',
          ),
          'How the block shows outside the editor.',
        ),
        field(
          'Partner',
          select(
            'partner',
            [
              ['', 'plugin setting'],
              ['none', 'lead only'],
              ['split', 'side by side'],
              ['overlay', 'overlay'],
            ],
            d.getMeta('partner'),
            set('partner'),
            'Partner',
          ),
        ),
        ...other.map((m) => field(m.key, input('x-' + m.key, m.value, set(m.key)))),
      ),
    ];
  }

  /* ---------- raw text, for learning the notation ---------- */
  private textView(): Node[] {
    const ta = el('textarea', {
      class: 'sn-ed-src',
      spellcheck: 'false',
      rows: String(Math.min(22, this.doc.lines.length + 1)),
      'aria-label': 'Stepnote text',
      'data-k': 'src',
    });
    ta.value = this.src;
    ta.addEventListener('change', () =>
      this.mutate(() => {
        this.doc = new SourceDoc(ta.value);
      }),
    );
    return [el('small', { class: 'sn-fhelp' }, 'The text the editor writes. You can edit it here too; changes apply when you click away.'), ta];
  }
}
