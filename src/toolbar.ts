// Per-block toolbar: layout switcher and layer toggles, with Lucide icons.
// Plain DOM (no Obsidian API) so the dev preview can render the same toolbar.
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleDot,
  Code,
  Contrast,
  Eye,
  Focus,
  Footprints,
  GripVertical,
  Handshake,
  Hash,
  LayoutGrid,
  ListPlus,
  Map as MapIcon,
  Metronome,
  MoveUpRight,
  Music,
  Pause,
  PencilLine,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Route,
  Search,
  Settings2,
  SquarePen,
  StepBack,
  StepForward,
  Trash2,
  Undo2,
  Weight,
  X,
} from 'lucide';
import type { Layout, Model, PartnerView } from './core/types';
import type { LayerOption, RenderOptions } from './render';

const NS = 'http://www.w3.org/2000/svg';

type Shape = [tag: string, attrs: Record<string, string | number | undefined>];

/**
 * Toolbar icons from Lucide (https://lucide.dev, ISC licence), the icon set Obsidian uses.
 * Each is a list of SVG elements on a 24×24 grid, stroked in currentColor.
 */
export const ICONS: Record<string, Shape[]> = {
  progression: Footprints,
  panels: LayoutGrid,
  'in-place': Focus,
  showPath: Route,
  showWeight: Weight,
  showArrows: MoveUpRight,
  showNumbers: Hash,
  showCounts: Music,
  showZones: Contrast,
  showMarker: CircleDot,
  showHold: Handshake,
  floor: MapIcon,
  GripVertical,
  ArrowUp,
  ArrowDown,
  ListPlus,
  Search,
  Play,
  Pause,
  StepBack,
  StepForward,
  RotateCcw,
  Metronome,
  edit: PencilLine,
  PencilLine,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Trash2,
  ArrowLeftRight,
  Undo2,
  Redo2,
  Settings2,
  Code,
  X,
  Plus,
  SquarePen,
  Eye,
  Check,
};

export function icon(name: string): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24',
    width: 16,
    height: 16,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    class: 'sn-icon',
  }))
    svg.setAttribute(k, String(v));
  for (const [tag, attrs] of ICONS[name] ?? []) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined) e.setAttribute(k, String(v));
    svg.appendChild(e);
  }
  return svg;
}

/** Short names for the mode menu. */
export const LAYOUT_LABELS: Record<Layout, string> = { progression: 'Movement', panels: 'By panel', 'in-place': 'In place' };

export const LAYOUT_TIPS: Record<Layout, string> = {
  progression: 'Movement: steps travel across the floor',
  panels: 'Movement by panel: one drawing per panel',
  'in-place': 'In place: each step on its own card, relative to the standing foot',
};

/** Layer toggles in the View menu: option, label, and a longer explanation. */
export const LAYER_BUTTONS: [LayerOption, string, string][] = [
  ['showPath', 'Body path', 'The midpoint between the feet after each step'],
  ['showWeight', 'Weight line', 'Follows the foot carrying the weight'],
  ['showArrows', 'Arrows', 'Each foot’s travel'],
  ['showNumbers', 'Step numbers', 'Numbers inside the feet'],
  ['showCounts', 'Counts', 'The beat each step lands on, inside the feet'],
  ['showZones', 'Heel / toe', 'The part of the foot that lands first'],
  ['showMarker', 'Marker', 'The ball that moves from foot to foot during playback'],
  ['showHold', 'Hold changes', 'A marker where the hold or arms change'],
];

export type MenuName = 'mode' | 'view';

export interface ToolbarHandlers {
  layout(l: Layout): void;
  /** Whose steps to show; the lead/follow/both group appears when given and the figure has a follow part. */
  partner?(p: PartnerView): void;
  /** Open the graphical editor; shown with the layouts when given. */
  edit?(): void;
  /** Whether the editor is open (the Edit button is then the pressed one). */
  editing?: boolean;
  toggle(key: LayerOption, on: boolean): void;
  /** Which toolbar menu is open; kept by the caller so a menu stays open while options change. */
  menuOpen?: MenuName | null;
  /** `redraw` false: just remember the state (the menu already closed itself). */
  menu?(open: MenuName | null, redraw?: boolean): void;
}

/** Build the toolbar for a figure block. */
export function buildToolbar(model: Model, o: RenderOptions, on: ToolbarHandlers): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'sn-toolbar';
  // a routine has one drawing, the floor plan, and no layers to switch
  bar.append(modeMenu(model, o, on));
  if (model.kind === 'figure') bar.append(viewMenu(model, o, on));
  return bar;
}

interface MenuApi {
  heading(text: string): void;
  item(role: 'menuitemcheckbox' | 'menuitemradio', label: string, tip: string, checked: boolean, act: () => void, iconName?: string): void;
  /** Close the menu (without a redraw) before an action that redraws anyway. */
  close(): void;
}

/** A toolbar button that opens a small menu below it. */
function dropdown(
  name: MenuName,
  on: ToolbarHandlers,
  face: { icon: string; label: string; tip: string; active?: boolean },
  fill: (m: MenuApi) => void,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = `sn-seg sn-dropdown sn-${name}menu`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sn-tbtn sn-tword' + (face.active ? ' is-on' : '');
  btn.title = face.tip;
  btn.setAttribute('aria-haspopup', 'menu');
  btn.setAttribute('aria-expanded', 'false');
  // the label is hidden on small screens (icon-only), so it names the button for assistive tech too
  const lbl = document.createElement('span');
  lbl.className = 'sn-tlabel';
  lbl.textContent = face.label;
  btn.setAttribute('aria-label', face.label);
  btn.append(icon(face.icon), lbl, icon('ChevronDown'));
  wrap.appendChild(btn);
  const doc = wrap.ownerDocument;
  let menu: HTMLElement | null = null;

  // Opening and closing happen right here, without re-rendering the block: a re-render
  // rebuilds the whole drawing, which can make the note jump. The caller is only told, so a
  // re-render from a menu option (a layer toggle) keeps the menu open.
  const close = () => {
    if (!menu) return;
    cleanup();
    menu.remove();
    menu = null;
    if (!face.active) btn.classList.remove('is-on');
    btn.setAttribute('aria-expanded', 'false');
    on.menu?.(null, false);
  };
  const away = (e: Event) => {
    if (!wrap.isConnected) return cleanup();
    if (!wrap.contains(e.target as Node)) close();
  };
  const esc = (e: KeyboardEvent) => {
    if (!wrap.isConnected) return cleanup();
    if (e.key === 'Escape') {
      close();
      btn.focus({ preventScroll: true });
    }
  };
  const cleanup = () => {
    doc.removeEventListener('pointerdown', away, true);
    doc.removeEventListener('keydown', esc, true);
  };
  const open = () => {
    if (menu) return;
    const m = document.createElement('div');
    menu = m;
    m.className = 'sn-menu';
    m.setAttribute('role', 'menu');
    fill({
      heading(text) {
        const hd = document.createElement('div');
        hd.className = 'sn-menu-head';
        hd.textContent = text;
        m.appendChild(hd);
      },
      item(role, label, tip, checked, act, iconName) {
        const it = document.createElement('button');
        it.type = 'button';
        it.className = 'sn-menu-item' + (checked ? ' is-on' : '');
        it.setAttribute('role', role);
        it.setAttribute('aria-checked', String(checked));
        it.title = tip;
        const mark = document.createElement('span');
        mark.className = 'sn-menu-check';
        if (checked) mark.appendChild(icon('Check'));
        it.append(mark);
        if (iconName) it.append(icon(iconName));
        const t = document.createElement('span');
        t.textContent = label;
        it.append(t);
        it.addEventListener('click', act);
        m.appendChild(it);
      },
      close,
    });
    wrap.appendChild(m);
    btn.classList.add('is-on');
    btn.setAttribute('aria-expanded', 'true');
    doc.addEventListener('pointerdown', away, true);
    doc.addEventListener('keydown', esc, true);
  };
  btn.addEventListener('click', () => {
    if (menu) return close();
    open();
    on.menu?.(name, false);
  });
  if (on.menuOpen === name) open();
  return wrap;
}

/** The mode menu: the layouts, and the editor. Picking one closes the menu. */
function modeMenu(model: Model, o: RenderOptions, on: ToolbarHandlers): HTMLElement {
  const cur: Layout | 'edit' = on.editing ? 'edit' : o.layout;
  const routine = model.kind === 'routine';
  const face =
    cur === 'edit'
      ? { icon: 'edit', label: 'Editing', tip: `Mode: editing. Pick ${routine ? 'Floor plan' : 'a layout'} to stop editing.` }
      : routine
        ? { icon: 'floor', label: 'Floor plan', tip: 'Mode: the routine on a floor plan' }
        : { icon: cur, label: LAYOUT_LABELS[cur], tip: `Mode: ${LAYOUT_TIPS[cur]}` };
  return dropdown('mode', on, face, (m) => {
    m.heading('Layout');
    if (routine) {
      m.item(
        'menuitemradio',
        'Floor plan',
        'The routine on a floor plan',
        cur !== 'edit',
        () => {
          m.close();
          if (cur === 'edit') on.layout(o.layout);
        },
        'floor',
      );
      if (on.edit) {
        m.heading('Change');
        m.item(
          'menuitemradio',
          'Edit',
          'Add, reorder and repeat figures without writing the text',
          cur === 'edit',
          () => {
            m.close();
            if (cur !== 'edit') on.edit!();
          },
          'edit',
        );
      }
      return;
    }
    (Object.keys(LAYOUT_TIPS) as Layout[]).forEach((k) => {
      if (k === 'panels' && (model.kind !== 'figure' || model.panels.length < 2)) return;
      m.item(
        'menuitemradio',
        LAYOUT_LABELS[k],
        LAYOUT_TIPS[k],
        cur === k,
        () => {
          m.close();
          on.layout(k);
        },
        k,
      );
    });
    if (on.edit) {
      m.heading('Change');
      m.item(
        'menuitemradio',
        'Edit',
        'Change the steps and figure info without writing the text',
        cur === 'edit',
        () => {
          m.close();
          if (cur !== 'edit') on.edit!();
        },
        'edit',
      );
    }
  });
}

/** The View menu: whose steps to show, and which layers to draw. Stays open while ticking. */
function viewMenu(model: Model, o: RenderOptions, on: ToolbarHandlers): HTMLElement {
  return dropdown('view', on, { icon: 'Eye', label: 'View', tip: 'View: whose steps and which layers to show' }, (m) => {
    if (on.partner && !on.editing && model.kind === 'figure' && model.steps.some((s) => s.f)) {
      m.heading('Steps for');
      const both = o.partner === 'split' || o.partner === 'overlay';
      m.item('menuitemradio', 'Lead', "The lead's steps only", o.partner === 'none', () => on.partner!('none'));
      m.item('menuitemradio', 'Follow', "The follow's steps only, from the follow's point of view", o.partner === 'follow', () => on.partner!('follow'));
      m.item('menuitemradio', 'Both', 'Lead and follow together (follow lighter, numbers in italics)', both, () => on.partner!(both ? o.partner : 'overlay'));
    }
    m.heading('Layers');
    for (const [key, label, tip] of LAYER_BUTTONS) {
      if (o.layout === 'in-place' && !on.editing && (key === 'showPath' || key === 'showWeight')) continue;
      m.item('menuitemcheckbox', label, tip, o[key], () => on.toggle(key, !o[key]), key);
    }
  });
}
