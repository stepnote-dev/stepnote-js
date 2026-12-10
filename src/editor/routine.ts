// The graphical routine editor: a routine is a list of figure links, so instead of placing
// steps this edits the list (add, reorder, repeat, remove) while the floor plan beside it
// redraws live. Plain DOM (no Obsidian API) so the dev preview can show it too.
import { ALIGN, DANCES } from '../core/constants';
import type { Model, RoutineModel } from '../core/types';
import { icon } from '../toolbar';
import { type LinkFields, SourceDoc } from './doc';
import { type EditorCallbacks, type EditorOptions, el, field, iconButton, input, type LiveStatus, select, textButton } from './ui';

/** A block the Add list can link to. */
export interface CatalogEntry {
  name: string;
  kind: 'figure' | 'routine' | 'pattern';
  /** Dance key, or ''. */
  dance: string;
  /** The note the block is in. */
  note: string;
  steps: number;
}

export interface RoutineEditorOptions extends EditorOptions {
  /** The figures that can be linked, for the Add list. */
  catalog?: () => CatalogEntry[] | Promise<CatalogEntry[]>;
}

type Side = 'list' | 'info' | 'text';
type Snapshot = { src: string; sel: number };

const MAX_SUGGESTIONS = 8;

export class RoutineEditor {
  readonly el: HTMLElement;
  /** Where the block mounts the floor plan. */
  readonly canvas: HTMLElement;
  private bar: HTMLElement;
  private side: HTMLElement;
  private doc: SourceDoc;
  private original: string;
  /** The routine as last built by the block (with the vault's figures), for step counts and problems. */
  private model: RoutineModel | null = null;
  /** Selected link: new figures go after it, and the floor plan highlights it. */
  private sel = -1;
  private sideView: Side = 'list';
  private query = '';
  private catalog: CatalogEntry[] = [];
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private dragFrom = -1;
  private live: boolean;
  private liveStatus: LiveStatus = 'saved';

  constructor(
    src: string,
    private cb: EditorCallbacks,
    opts: RoutineEditorOptions = {},
  ) {
    this.live = !!opts.live;
    this.original = src;
    this.doc = new SourceDoc(src);
    this.bar = el('div', { class: 'sn-ed-bar' });
    this.canvas = el('div', { class: 'sn-ed-canvas', tabindex: '0', 'aria-label': 'Floor plan. Click a figure to select it.' });
    this.side = el('aside', { class: 'sn-ed-side sn-rt-side' });
    this.el = el('div', { class: 'sn-editor sn-rt-editor has-side' }, this.bar, el('div', { class: 'sn-ed-stage' }, this.canvas, this.side));
    this.canvas.addEventListener('click', (e) => this.onCanvasClick(e));
    this.el.addEventListener('keydown', (e) => this.onKey(e));
    void Promise.resolve(opts.catalog?.() ?? []).then((c) => {
      this.catalog = c.filter((x) => x.kind !== 'routine');
      this.drawSide();
    });
    this.refresh(false);
  }

  get src(): string {
    return this.doc.toString();
  }

  get dirty(): boolean {
    return this.src !== this.original;
  }

  markSaved(src = this.src): void {
    this.original = src;
    if (this.live) this.liveStatus = this.dirty ? 'pending' : 'saved';
    this.drawBar();
  }

  setLiveStatus(st: LiveStatus): void {
    if (st === this.liveStatus) return;
    this.liveStatus = st;
    this.drawBar();
  }

  setCallbacks(cb: EditorCallbacks): void {
    this.cb = cb;
  }

  get typing(): boolean {
    const a = this.el.ownerDocument.activeElement;
    return !!a && this.el.contains(a) && a.matches('textarea, input:not([type=checkbox]):not([type=radio])');
  }

  /** Extra render options for the floor plan: the selected link's figures. */
  extras(): { selectedLine?: number } {
    const l = this.doc.links()[this.sel];
    return { selectedLine: l ? l.line + 1 : undefined };
  }

  /** The block built the routine (with the vault's figures): show step counts and problems. */
  showModel(m: Model): void {
    this.model = m.kind === 'routine' ? m : null;
    this.drawBar();
    this.drawSide();
  }

  /* ---------- state changes ---------- */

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

  private refresh(notify = true): void {
    this.sel = Math.min(this.sel, this.doc.links().length - 1);
    if (this.live && this.dirty && this.liveStatus === 'saved') this.liveStatus = 'pending';
    this.drawBar();
    this.drawSide();
    if (notify) this.cb.change(this.src);
  }

  private select(k: number): void {
    this.sel = k;
    this.sideView = 'list';
    this.refresh();
  }

  /** Add a link after the selected one (or at the end) and select it. */
  private add(target: string): void {
    const t = target.trim().replace(/^\[\[|\]\]$/g, '');
    if (!t) return;
    this.mutate(() => {
      const after = this.sel >= 0 ? this.sel : this.doc.links().length - 1;
      this.sel = this.doc.insertLink(after, { target: t, display: '', count: 1, extra: [], comment: '' });
      this.query = '';
    });
    this.side.querySelector<HTMLElement>('[data-k="add"]')?.focus();
  }

  private move(from: number, to: number): void {
    this.mutate(() => {
      if (this.doc.moveLink(from, to)) this.sel = to;
    });
  }

  private remove(k: number): void {
    this.mutate(() => {
      this.doc.deleteLink(k);
      if (this.sel >= k) this.sel = Math.max(this.sel - 1, this.doc.links().length ? 0 : -1);
    });
  }

  private update(k: number, f: LinkFields): void {
    this.mutate(() => this.doc.updateLink(k, f));
  }

  /* ---------- input ---------- */

  private onCanvasClick(e: MouseEvent): void {
    const hit = (e.target as Element).closest('[data-line]');
    if (!hit) return;
    const line = Number(hit.getAttribute('data-line'));
    const k = this.doc.links().findIndex((l) => l.line + 1 === line);
    if (k >= 0) this.select(k === this.sel ? -1 : k);
  }

  private onKey(e: KeyboardEvent): void {
    const t = e.target as HTMLElement;
    if (t.closest('input, select, textarea')) {
      if (e.key === 'Escape') t.blur();
      return;
    }
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    const n = this.doc.links().length;
    let done = true;
    if (mod && key === 'z') e.shiftKey ? this.redo() : this.undo();
    else if (mod && key === 'y') this.redo();
    else if (mod) done = false;
    else if (e.altKey && (key === 'arrowup' || key === 'arrowdown') && this.sel >= 0) {
      const to = this.sel + (key === 'arrowup' ? -1 : 1);
      if (to >= 0 && to < n) this.move(this.sel, to);
    } else if (e.altKey) done = false;
    else if ((key === 'arrowup' || key === 'arrowdown') && n)
      this.select(this.sel < 0 ? (key === 'arrowup' ? n - 1 : 0) : (this.sel + (key === 'arrowup' ? n - 1 : 1)) % n);
    else if ((key === 'delete' || key === 'backspace') && this.sel >= 0) this.remove(this.sel);
    else if (key === 'escape') this.select(-1);
    else done = false;
    if (done) e.preventDefault();
  }

  /* ---------- bar ---------- */

  private drawBar(): void {
    const diag = this.model?.diag ?? [];
    const errs = diag.filter((d) => d.level === 'error').length;
    const warns = diag.length - errs;
    const undo = iconButton('Undo2', 'Undo (Ctrl/Cmd+Z)', () => this.undo());
    const redo = iconButton('Redo2', 'Redo (Ctrl/Cmd+Shift+Z)', () => this.redo());
    undo.disabled = !this.undoStack.length;
    redo.disabled = !this.redoStack.length;
    const sideBtn = (view: Side, name: string, tip: string) => {
      const b = iconButton(name, tip, () => {
        this.sideView = this.sideView === view ? 'list' : view;
        this.drawBar();
        this.drawSide();
      });
      b.setAttribute('aria-pressed', String(this.sideView === view));
      return b;
    };
    const LIVE_TEXT: Record<LiveStatus, [string, string]> = {
      saved: ['Saved', 'Changes are written to the note as you go. Undo (Ctrl/Cmd+Z) takes them back.'],
      pending: ['Saving…', 'Your change will be written to the note in a moment.'],
      saving: ['Saving…', 'Writing to the note.'],
      error: ['Not saved', 'This block changed in the note, so the editor stopped writing. Copy your changes from Stepnote text.'],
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
    const state = this.live
      ? el(
          'span',
          { class: 'sn-ed-state' + (this.liveStatus === 'error' ? ' error' : ''), title: LIVE_TEXT[this.liveStatus][1] },
          LIVE_TEXT[this.liveStatus][0],
        )
      : el('span', { class: 'sn-ed-state' + (this.dirty ? ' dirty' : '') }, this.dirty ? 'Unsaved' : 'Saved');
    const n = this.doc.links().length;
    this.bar.replaceChildren(
      el(
        'div',
        { class: 'sn-ed-group' },
        el('span', { class: 'sn-ed-title' }, icon('floor'), 'Routine'),
        undo,
        redo,
        sideBtn('info', 'Settings2', 'Routine info: name, dance, room, start…'),
        sideBtn('text', 'Code', 'Stepnote text'),
      ),
      el(
        'div',
        { class: 'sn-ed-group sn-ed-end' },
        state,
        errs || warns ? el('span', { class: 'sn-ed-problems', title: diag.map((d) => `Line ${d.line}: ${d.msg}`).join('\n') }, `⚠ ${errs + warns}`) : null,
        this.live ? null : revert,
        this.live ? null : save,
      ),
      el(
        'div',
        { class: 'sn-ed-hint' },
        n
          ? 'Drag figures to reorder them (or Alt+↑/↓). Click a figure on the floor plan or in the list to select it; new figures go after it.'
          : 'Add the first figure from the list on the right.',
      ),
    );
  }

  /* ---------- side panel ---------- */

  private drawSide(): void {
    const active = document.activeElement;
    const focus = active && this.side.contains(active) ? active.getAttribute('data-k') : null;
    const caret = focus && active instanceof HTMLInputElement ? active.selectionStart : null;
    const v = this.sideView;
    const title = v === 'list' ? 'Figures' : v === 'info' ? 'Routine info' : 'Stepnote text';
    const head = el('div', { class: 'sn-side-head' }, el('strong', {}, title));
    if (v !== 'list')
      head.append(
        iconButton(
          'X',
          'Back to the figures',
          () => {
            this.sideView = 'list';
            this.drawBar();
            this.drawSide();
          },
          'sn-side-close',
        ),
      );
    const body = v === 'list' ? this.listView() : v === 'info' ? this.metaView() : this.textView();
    this.side.replaceChildren(head, ...body);
    if (focus) {
      const f = this.side.querySelector<HTMLElement>(`[data-k="${focus}"]`);
      f?.focus();
      if (f instanceof HTMLInputElement && caret !== null) f.setSelectionRange(caret, caret);
    }
  }

  /** Steps, beats and problems for each link, from the built routine. */
  private linkInfo(line: number): { steps: number; beats: number; reps: number; problem: string } {
    const m = this.model;
    if (!m) return { steps: 0, beats: 0, reps: 0, problem: '' };
    let steps = 0,
      beats = 0,
      reps = 0;
    m.figs.forEach((f, k) => {
      if (f.line !== line) return;
      steps += f.to - f.from;
      beats += (m.figs[k + 1]?.t0 ?? m.total) - f.t0;
      reps++;
    });
    const problem = m.diag.find((d) => d.line === line && d.level === 'error')?.msg ?? '';
    return { steps, beats, reps, problem };
  }

  private listView(): Node[] {
    const links = this.doc.links();
    const meter = this.model?.meter ?? 4;
    const rows = links.map(({ line, f }, k) => {
      const info = this.linkInfo(line + 1);
      const bars = info.beats / meter;
      const summary = info.problem
        ? 'not found'
        : info.steps
          ? `${info.steps} steps · ${Math.round(bars * 10) / 10} bar${Math.abs(bars - 1) < 0.05 ? '' : 's'}`
          : '';
      const count = input(
        'count-' + k,
        String(f.count),
        (v) => {
          const c = Math.max(1, Math.min(99, parseInt(v, 10) || 1));
          this.update(k, { ...f, count: c });
        },
        { type: 'number', min: '1', max: '99', class: 'sn-num sn-rt-count', 'aria-label': 'Times to dance it', title: 'Times to dance it in a row' },
      );
      const up = iconButton('ArrowUp', 'Move earlier (Alt+↑)', () => this.move(k, k - 1));
      const down = iconButton('ArrowDown', 'Move later (Alt+↓)', () => this.move(k, k + 1));
      up.disabled = k === 0;
      down.disabled = k === links.length - 1;
      const main = el(
        'div',
        { class: 'sn-rt-main' },
        el('span', { class: 'sn-rt-grip', title: 'Drag to reorder', 'aria-hidden': 'true' }, icon('GripVertical')),
        el('b', { class: 'sn-rt-num' }, String(k + 1)),
        el('span', { class: 'sn-rt-name' }, el('span', {}, f.display || f.target), summary ? el('small', {}, summary) : null),
        el('span', { class: 'sn-rt-x', title: 'Times to dance it in a row' }, '×', count),
        el(
          'span',
          { class: 'sn-rt-btns' },
          up,
          down,
          iconButton('Trash2', 'Remove from the routine (Delete)', () => this.remove(k)),
        ),
      );
      const row = el(
        'li',
        { class: 'sn-rt-row' + (k === this.sel ? ' sel' : '') + (info.problem ? ' bad' : ''), draggable: 'true', 'data-row': String(k) },
        main,
      );
      main.addEventListener('click', (e) => {
        if ((e.target as Element).closest('button, input')) return;
        this.select(k === this.sel ? -1 : k);
      });
      this.dragRow(row, k);
      if (k !== this.sel) return row;
      // the selected figure: its link, and what went wrong with it
      row.append(
        el(
          'div',
          { class: 'sn-rt-detail' },
          field(
            'Links to',
            input(
              'target-' + k,
              f.target,
              (v) => {
                if (v.trim()) this.update(k, { ...f, target: v.trim() });
              },
              { placeholder: 'Figure name or Note#Heading' },
            ),
            'A figure name, a note, or Note#Heading.',
          ),
          field(
            'Shown as',
            input('display-' + k, f.display, (v) => this.update(k, { ...f, display: v.trim() }), { placeholder: f.target }),
            'Optional text after | in the link.',
          ),
          info.problem ? el('small', { class: 'sn-rt-problem' }, info.problem) : null,
        ),
      );
      return row;
    });
    const list = el('ol', { class: 'sn-rt-list', 'aria-label': 'Figures in order' }, rows);
    list.addEventListener('dragover', (e) => {
      if (this.dragFrom < 0) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    });
    const total = this.model ? this.model.total / (this.model.meter || 4) : 0;
    return [
      links.length ? list : el('p', { class: 'sn-fhelp' }, 'No figures yet.'),
      links.length && this.model
        ? el(
            'small',
            { class: 'sn-fhelp sn-rt-total' },
            `${this.model.figs.length} figure${this.model.figs.length === 1 ? '' : 's'} danced · ${Math.round(total * 10) / 10} bars`,
          )
        : null,
      this.addView(),
    ].filter((x): x is HTMLElement => !!x);
  }

  /** Drag a row onto another: it goes before or after that row, whichever half you drop on. */
  private dragRow(row: HTMLElement, k: number): void {
    const clear = () =>
      row.parentElement?.querySelectorAll('.drop-before, .drop-after').forEach((r) => {
        r.classList.remove('drop-before', 'drop-after');
      });
    const after = (e: DragEvent) => {
      const r = row.getBoundingClientRect();
      return e.clientY > r.top + r.height / 2;
    };
    row.addEventListener('dragstart', (e) => {
      this.dragFrom = k;
      row.classList.add('dragging');
      e.dataTransfer?.setData('text/plain', String(k));
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    row.addEventListener('dragend', () => {
      this.dragFrom = -1;
      row.classList.remove('dragging');
      clear();
    });
    row.addEventListener('dragover', (e) => {
      if (this.dragFrom < 0) return;
      e.preventDefault();
      clear();
      row.classList.add(after(e) ? 'drop-after' : 'drop-before');
    });
    row.addEventListener('drop', (e) => {
      if (this.dragFrom < 0) return;
      e.preventDefault();
      const from = this.dragFrom;
      const pos = k + (after(e) ? 1 : 0); // insert before this index
      const to = pos > from ? pos - 1 : pos;
      this.dragFrom = -1;
      clear();
      if (to !== from) this.move(from, to);
    });
  }

  /** Search the vault's figures (this dance first), or type any link. */
  private addView(): HTMLElement {
    const q = this.query.trim().toLowerCase();
    const dance = (this.doc.getMeta('dance') || '').toLowerCase().replace(/[\s_]+/g, '-');
    const hits = this.catalog
      .filter((c) => !q || c.name.toLowerCase().includes(q) || c.note.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          Number(b.dance === dance) - Number(a.dance === dance) || Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)),
      )
      .slice(0, MAX_SUGGESTIONS);
    // typing filters; Enter adds (an input's "change" would also fire on blur)
    const typed = el('input', {
      type: 'text',
      class: 'sn-rt-search',
      'data-k': 'add',
      'aria-label': 'Add a figure',
      placeholder: this.catalog.length ? 'Find a figure, or type a link' : 'Figure name or Note#Heading',
    });
    typed.value = this.query;
    typed.addEventListener('input', () => {
      this.query = typed.value;
      this.drawSide();
    });
    typed.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const exact = hits.find((h) => h.name.toLowerCase() === q);
      this.add(exact?.name ?? (hits.length && q ? hits[0].name : typed.value));
    });
    const where = this.sel >= 0 ? `after ${this.sel + 1}` : 'at the end';
    return el(
      'div',
      { class: 'sn-rt-add' },
      el('div', { class: 'sn-flabel' }, icon('ListPlus'), ` Add a figure ${where}`),
      el('div', { class: 'sn-rt-searchwrap' }, icon('Search'), typed),
      hits.length
        ? el(
            'ul',
            { class: 'sn-rt-sugg' },
            hits.map((c) => {
              const b = el(
                'button',
                { type: 'button', class: 'sn-rt-pick', title: `Add [[${c.name}]] (${c.note})` },
                el('span', {}, c.name),
                el(
                  'small',
                  {},
                  [c.kind === 'pattern' ? 'pattern' : '', DANCES[c.dance]?.label ?? '', c.steps ? `${c.steps} steps` : '', c.note !== c.name ? c.note : '']
                    .filter(Boolean)
                    .join(' · '),
                ),
              );
              b.addEventListener('click', () => this.add(c.name));
              return el('li', {}, b);
            }),
          )
        : q
          ? el('small', { class: 'sn-fhelp' }, `Press Enter to add [[${this.query.trim()}]].`)
          : null,
      !this.catalog.length && !q ? el('small', { class: 'sn-fhelp' }, 'Type a figure name and press Enter.') : null,
    );
  }

  /* ---------- routine info (header) ---------- */
  private metaView(): Node[] {
    const d = this.doc;
    const set = (k: string) => (v: string) => this.mutate(() => d.setMeta(k, v));
    const known = ['routine', 'dance', 'tempo', 'room', 'stride', 'start', 'level', 'note'];
    const other = d.meta().filter((m) => !known.includes(m.key));
    const start = d.getMeta('start').match(/^\s*([\d.]+)\s*,\s*([\d.]+)\s*(.*)$/);
    const [sx, sy, sa] = start ? [start[1], start[2], start[3].trim().toUpperCase()] : ['', '', ''];
    const setStart = (x: string, y: string, a: string) => set('start')(x && y ? `${x},${y}${a ? ' ' + a : ''}` : '');
    return [
      el(
        'div',
        { class: 'sn-fgrid' },
        field('Name', input('routine', d.getMeta('routine'), set('routine'), { placeholder: 'e.g. Foxtrot around the room' })),
        field(
          'Dance',
          select(
            'dance',
            [['', '— none —'], ...Object.values(DANCES).map((x): [string, string] => [x.key, x.label])],
            d.getMeta('dance').toLowerCase(),
            set('dance'),
            'Dance',
          ),
          'Figures from other dances get a warning.',
        ),
        field('Room', input('room', d.getMeta('room'), set('room'), { placeholder: '14x9' }), 'Width × depth in metres.'),
        field('Stride', input('stride', d.getMeta('stride'), set('stride'), { placeholder: '0.65' }), 'Metres per full step.'),
        field(
          'Start',
          el(
            'div',
            { class: 'sn-inline' },
            input('start-x', sx, (v) => setStart(v.trim(), sy, sa), { class: 'sn-num', placeholder: 'x', 'aria-label': 'Start, metres from the left' }),
            input('start-y', sy, (v) => setStart(sx, v.trim(), sa), { class: 'sn-num', placeholder: 'y', 'aria-label': 'Start, metres from the bottom' }),
            select(
              'start-a',
              [
                ['', 'LOD'],
                ...Object.keys(ALIGN)
                  .filter((a) => a !== 'LOD')
                  .map((a): [string, string] => [a, a]),
              ],
              sa === 'LOD' ? '' : sa,
              (v) => setStart(sx || '1', sy || '1', v),
              'Start facing',
            ),
          ),
          'Metres from the bottom-left corner, and the facing.',
        ),
        field('Tempo', input('tempo', d.getMeta('tempo'), set('tempo'), { placeholder: 'from the dance' })),
        field('Level', input('level', d.getMeta('level'), set('level'))),
        field('Notes', input('note', d.getMeta('note'), set('note'))),
        ...other.map((m) => field(m.key, input('x-' + m.key, m.value, set(m.key)))),
      ),
    ];
  }

  /* ---------- raw text ---------- */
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
