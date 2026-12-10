/**
 * Rough, deterministic label placement: try spots on rings around an anchor, nearest first,
 * and keep the first one that clears every footprint, path segment and earlier label. If none
 * is fully clear, keep the one that overlaps least. A coarse grid keeps each test to the
 * obstacles nearby, so the cost is about labels × spots × (a few obstacles).
 */

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const CELL = 24;
/** Ring radii in pixels, and directions on each ring (up first, then alternating sides). */
const RINGS = [15, 22, 30, 40, 52, 66];
const DIRS = [-90, -45, -135, 0, 180, 45, 135, 90, -67.5, -112.5, -22.5, -157.5, 22.5, 157.5, 67.5, 112.5].map((d) => (d * Math.PI) / 180);
/** Labels further than this from their anchor get a leader line, in pixels. */
export const LEADER_MIN = 20;
/** Clearance kept around each label, in pixels. */
const MARGIN = 2;

const distToSeg = (px: number, py: number, s: Seg): number => {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / L)) : 0;
  return Math.hypot(px - (s.x1 + t * dx), py - (s.y1 + t * dy));
};

class Grid<T> {
  private cells = new Map<string, T[]>();
  add(item: T, x0: number, y0: number, x1: number, y1: number): void {
    for (let gx = Math.floor(x0 / CELL); gx <= Math.floor(x1 / CELL); gx++)
      for (let gy = Math.floor(y0 / CELL); gy <= Math.floor(y1 / CELL); gy++) {
        const k = `${gx},${gy}`;
        const l = this.cells.get(k);
        if (l) l.push(item);
        else this.cells.set(k, [item]);
      }
  }
  near(x: number, y: number, r: number): Set<T> {
    const out = new Set<T>();
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++)
      for (let gy = Math.floor((y - r) / CELL); gy <= Math.floor((y + r) / CELL); gy++)
        this.cells.get(`${gx},${gy}`)?.forEach((t) => {
          out.add(t);
        });
    return out;
  }
}

export class LabelPlacer {
  private circles = new Grid<Circle>();
  private segs = new Grid<Seg>();
  private maxR = 0;
  /** Labels placed so far: a new label's leader line should not run through them. */
  private labels: Circle[] = [];

  constructor(private bounds: Bounds) {}

  /** Something labels should keep off, such as a footprint. */
  avoidCircle(c: Circle): void {
    this.circles.add(c, c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r);
    this.maxR = Math.max(this.maxR, c.r);
  }

  /** A line labels should keep off, such as the body path. */
  avoidSeg(s: Seg): void {
    this.segs.add(s, Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.max(s.x1, s.x2), Math.max(s.y1, s.y2));
  }

  /** How far a label of radius r at (x, y), led from (ax, ay), digs into what is already there (0 = clear). */
  private overlap(x: number, y: number, r: number, ax: number, ay: number): number {
    const b = this.bounds;
    let o = Math.max(0, b.x0 + r - x) + Math.max(0, x + r - b.x1) + Math.max(0, b.y0 + r - y) + Math.max(0, y + r - b.y1);
    for (const c of this.circles.near(x, y, r + this.maxR + MARGIN)) o += Math.max(0, c.r + r + MARGIN - Math.hypot(x - c.x, y - c.y));
    for (const s of this.segs.near(x, y, r + MARGIN)) o += Math.max(0, r + MARGIN - distToSeg(x, y, s)) * 0.5;
    const lead = { x1: ax, y1: ay, x2: x, y2: y };
    for (const c of this.labels) o += Math.max(0, c.r + MARGIN - distToSeg(c.x, c.y, lead));
    return o;
  }

  /**
   * Place a label of radius r near (ax, ay) and reserve its spot. Returns its centre.
   * Labels already placed count as obstacles for later ones.
   */
  place(ax: number, ay: number, r: number): { x: number; y: number } {
    let best = { x: ax, y: ay - RINGS[0], score: Infinity };
    // rings go outwards, so the first clear spot is also the nearest clear one
    search: for (const ring of RINGS)
      for (const a of DIRS) {
        const x = ax + ring * Math.cos(a);
        const y = ay + ring * Math.sin(a);
        const o = this.overlap(x, y, r, ax, ay);
        if (o === 0) {
          best = { x, y, score: 0 };
          break search;
        }
        const score = o * 10 + ring * 0.2;
        if (score < best.score) best = { x, y, score };
      }
    const me = { x: best.x, y: best.y, r: r + 1 };
    this.avoidCircle(me);
    this.labels.push(me);
    // later labels keep off this one's leader line (short ones are not drawn)
    if (Math.hypot(best.x - ax, best.y - ay) > LEADER_MIN) this.avoidSeg({ x1: ax, y1: ay, x2: best.x, y2: best.y });
    return { x: best.x, y: best.y };
  }
}
