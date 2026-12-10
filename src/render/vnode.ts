/**
 * A tiny virtual node tree. Renderers build VNodes; the plugin mounts them with the DOM API
 * (no innerHTML), and tests or export serialise them to a string.
 */
export type Child = VNode | string | number | null | undefined | false;
export interface VNode {
  t: string;
  a: Record<string, string | number | boolean | undefined | null>;
  c: Child[];
}

export function h(t: string, a: VNode['a'] = {}, ...c: (Child | Child[])[]): VNode {
  return { t, a, c: c.flat() };
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'rect', 'text', 'tspan', 'defs', 'marker', 'title']);

export function esc(s: unknown): string {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function toHTML(n: Child): string {
  if (n === null || n === undefined || n === false) return '';
  if (typeof n === 'string' || typeof n === 'number') return esc(n);
  const attrs = Object.entries(n.a)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => (v === true ? ` ${k}` : ` ${k}="${esc(v)}"`))
    .join('');
  return `<${n.t}${attrs}>${n.c.map(toHTML).join('')}</${n.t}>`;
}

export function mount(n: Child, parent: Node, inSvg = false): Node | null {
  if (n === null || n === undefined || n === false) return null;
  const doc = parent.ownerDocument ?? (parent as Document);
  if (typeof n === 'string' || typeof n === 'number') {
    const tn = doc.createTextNode(String(n));
    parent.appendChild(tn);
    return tn;
  }
  const svg = inSvg || n.t === 'svg' || (SVG_TAGS.has(n.t) && inSvg);
  const el = svg ? doc.createElementNS(SVG_NS, n.t) : doc.createElement(n.t);
  for (const [k, v] of Object.entries(n.a)) {
    if (v === undefined || v === null || v === false) continue;
    el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of n.c) mount(c, el, svg);
  parent.appendChild(el);
  return el;
}

let uid = 0;
export function nextId(prefix = 'sn'): string {
  uid = (uid + 1) % 1e9;
  return `${prefix}${uid}`;
}

export const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();
