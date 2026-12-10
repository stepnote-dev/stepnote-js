// Dev-only: renders Stepnote blocks in a plain browser page, the same way the plugin does.

import { type FigureSource, frontMatterAliases, NoteLibrary, recordSource } from '../src/core/links';
import { build, makeLibrary, read } from '../src/core/model';
import type { Layout, PartnerView } from '../src/core/types';
import { type CatalogEntry, RoutineEditor } from '../src/editor/routine';
import { StepEditor } from '../src/editor/ui';
import { mountPlayer, type Player } from '../src/player';
import type { LayerOption } from '../src/render';
import { DEFAULT_RENDER_OPTIONS, effectiveOptions, renderModel } from '../src/render';
import { mount } from '../src/render/vnode';
import { buildToolbar, type MenuName } from '../src/toolbar';

declare global {
  interface Window {
    STEPNOTE_SAMPLES: { title: string; src: string; from?: string }[];
    STEPNOTE_NOTES?: { path: string; text: string }[];
  }
}

const players: Player[] = [];
function renderAll() {
  players.splice(0).forEach((p) => {
    p.destroy();
  });
  const layout = (document.getElementById('layout') as HTMLSelectElement).value as Layout;
  const partner = (document.getElementById('partner') as HTMLSelectElement).value as PartnerView;
  const hints = (document.getElementById('hints') as HTMLInputElement).checked;
  const out = document.getElementById('out')!;
  out.replaceChildren();
  const notes = new NoteLibrary((window.STEPNOTE_NOTES ?? []).map((n) => ({ ...n, aliases: frontMatterAliases(n.text) })));
  const names = recordSource(makeLibrary(window.STEPNOTE_SAMPLES.map((s) => s.src)));
  const lib: FigureSource = {
    find: (l, from) => {
      const r = notes.find(l, from);
      return r.fig ? r : names.find(l, from);
    },
  };
  const catalog: CatalogEntry[] = [...notes.catalog()];
  for (const s of window.STEPNOTE_SAMPLES) {
    const p = read(s.src);
    if (p.name !== 'Untitled' && !catalog.some((c) => c.name === p.name))
      catalog.push({ name: p.name, kind: p.kind, dance: p.dance?.key ?? '', note: s.title, steps: p.steps.length });
  }
  for (const s of window.STEPNOTE_SAMPLES) {
    const sec = document.createElement('section');
    const h2 = document.createElement('h2');
    h2.textContent = s.title;
    const pre = document.createElement('pre');
    pre.textContent = s.src;
    const block = document.createElement('div');
    block.className = 'stepnote-block';
    sec.append(h2, pre, block);
    out.appendChild(sec);
    let src = s.src;
    let localLayout: Layout | null = null;
    let localPartner: PartnerView | null = null;
    let menuOpen: MenuName | null = null;
    const localViz: Partial<Record<LayerOption, boolean>> = {};
    let player: Player | null = null;
    let editor: StepEditor | RoutineEditor | null = null;
    let bar: HTMLElement | undefined;
    let h: HTMLElement | null = null;
    const opts = (model: ReturnType<typeof build>) => {
      const o = effectiveOptions(model, { ...DEFAULT_RENDER_OPTIONS, layout, partner, honorHints: hints, show: ['figure', 'timeline', 'table', 'diag'] });
      if (localLayout) o.layout = localLayout;
      if (localPartner) o.partner = localPartner;
      Object.assign(o, localViz);
      if (editor) Object.assign(o, { layout: 'progression', partner: 'none' }, editor.extras());
      return o;
    };
    const body = (model: ReturnType<typeof build>, resume?: ReturnType<Player['state']>) => {
      h!.replaceChildren();
      mount(renderModel(model, opts(model)), h!);
      player = mountPlayer(h!, model, { speed: 0.5, sound: false, bar, resume });
    };
    const draw = () => {
      const resume = player?.state();
      player?.destroy();
      const model = build(editor ? editor.src : src, lib, { couple: true, from: s.from });
      const o = opts(model);
      block.replaceChildren();
      bar = undefined;
      if (model.kind === 'routine' || model.steps.length || editor) {
        bar = buildToolbar(model, o, {
          layout: (l) => {
            if (editor?.dirty && !confirm('Discard unsaved changes?')) return;
            editor = null;
            localLayout = l;
            draw();
          },
          toggle: (k, v) => {
            localViz[k] = v;
            draw();
          },
          partner: (p) => {
            localPartner = p;
            draw();
          },
          menuOpen,
          menu: (v, redraw = true) => {
            menuOpen = v;
            if (redraw) draw();
          },
          edit:
            model.kind === 'figure' && model.parts && !editor
              ? undefined
              : () => {
                  if (editor) {
                    if (editor.dirty && !confirm('Discard unsaved changes?')) return;
                    editor = null;
                    return draw();
                  }
                  // live saving, as in the plugin: write a second after the last change
                  let timer = 0;
                  const write = () => {
                    const ed = editor;
                    if (!ed?.dirty) return;
                    if (ed.typing) {
                      timer = window.setTimeout(write, 1000);
                      return;
                    }
                    src = ed.src;
                    pre.textContent = src;
                    ed.markSaved();
                  };
                  const cbs = {
                    change: (t: string) => {
                      const m = build(t, lib, { couple: true, from: s.from });
                      if (editor instanceof RoutineEditor) editor.showModel(m);
                      const r = player?.state();
                      player?.destroy();
                      body(m, r);
                      window.clearTimeout(timer);
                      timer = window.setTimeout(write, 1000);
                    },
                    save: (t: string) => {
                      src = t;
                      pre.textContent = t;
                      editor!.markSaved();
                    },
                  };
                  editor =
                    model.kind === 'routine' ? new RoutineEditor(src, cbs, { live: true, catalog: () => catalog }) : new StepEditor(src, cbs, { live: true });
                  draw();
                },
          editing: !!editor,
        });
        block.appendChild(bar);
      }
      h = document.createElement('div');
      h.className = 'sn-host';
      if (editor instanceof RoutineEditor) editor.showModel(model);
      if (editor) {
        block.appendChild(editor.el);
        editor.canvas.replaceChildren(h);
      } else block.appendChild(h);
      body(model, resume);
    };
    draw();
    players.push({ destroy: () => player?.destroy(), pause: () => player?.pause(), state: () => player!.state() });
  }
}
for (const id of ['layout', 'partner', 'hints']) document.getElementById(id)!.addEventListener('change', renderAll);
renderAll();
