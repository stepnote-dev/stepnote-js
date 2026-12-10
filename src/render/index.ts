import type { Layer, Model, ShowPart } from '../core/types';
import { DEFAULT_FIGURE_OPTIONS, type FigureRenderOptions, figureView, legend } from './figure';
import { diagView, floorView, tableView, timelineView } from './views';
import { h, type VNode } from './vnode';

export type LayerOption = 'showPath' | 'showWeight' | 'showArrows' | 'showNumbers' | 'showCounts' | 'showZones' | 'showMarker' | 'showHold';
export const LAYER_OPTION: Record<Layer, LayerOption> = {
  path: 'showPath',
  weight: 'showWeight',
  arrows: 'showArrows',
  numbers: 'showNumbers',
  counts: 'showCounts',
  zones: 'showZones',
  marker: 'showMarker',
  hold: 'showHold',
};
const LAYERS = Object.keys(LAYER_OPTION) as Layer[];

export interface RenderOptions extends FigureRenderOptions {
  show: ShowPart[];
  /** Let header hints (layout:, partner:, show:) override these options. */
  honorHints: boolean;
}

export const DEFAULT_RENDER_OPTIONS: RenderOptions = {
  ...DEFAULT_FIGURE_OPTIONS,
  show: ['figure', 'timeline'],
  honorHints: true,
};

/** Effective options for a model: settings, then block hints. */
export function effectiveOptions(model: Model, base: RenderOptions): RenderOptions {
  const o = { ...base };
  if (base.honorHints) {
    if (model.hints.layout) o.layout = model.hints.layout;
    if (model.hints.partner) o.partner = model.hints.partner;
    if (model.hints.show) o.show = model.hints.show;
    const set = (l: Layer, v: boolean) => {
      o[LAYER_OPTION[l]] = v;
    };
    if (model.hints.draw)
      LAYERS.forEach((l) => {
        set(l, model.hints.draw!.includes(l));
      });
    if (model.hints.hide)
      model.hints.hide.forEach((l) => {
        set(l, false);
      });
  }
  return o;
}

/** Render a built model to a VNode tree. Call effectiveOptions first. */
export function renderModel(model: Model, o: RenderOptions): VNode {
  const out: VNode[] = [];
  if (model.kind === 'routine') {
    out.push(floorView(model, o.selectedLine));
    if (o.show.includes('timeline') && model.steps.length) out.push(timelineView(model));
  } else if (model.steps.length) {
    if (o.show.includes('figure')) out.push(figureView(model, o), legend(model, o));
    else out.push(h('div', { class: 'figmeta' }, h('strong', {}, model.name)));
    if (o.show.includes('timeline')) out.push(timelineView(model));
    if (o.show.includes('table')) out.push(tableView(model));
  } else if (o.candidates?.length) {
    out.push(figureView(model, o)); // editor, before the first step
  }
  if (o.show.includes('diag') || model.diag.some((d) => d.level === 'error')) out.push(diagView(model.diag));
  return h('div', { class: `stepnote sn-layout-${o.layout}` }, out);
}

export type { VNode } from './vnode';
export { h, mount, toHTML } from './vnode';
