import { K, MIRROR } from './constants';
import { mirrorArms } from './frame';
import type { Diagnostic, Foot, FootPos, ParsedStep, Point, Step } from './types';
import { norm, oppFoot, rot } from './util';

/** Base vector from the close point, before size scaling (spec §7, §15.2). Local frame, dy positive backward. */
export function landingOffset(s: Pick<ParsedStep, 'dir' | 'angle' | 'foot'>, L: number): [number, number] {
  const sg = s.foot === 'LF' ? -1 : 1;
  switch (s.dir) {
    case 'fwd':
      return [0, -L];
    case 'back':
      return [0, L];
    case 'side':
      return [sg * K.SIDE_BX * L, 0];
    case 'fs':
      return [sg * K.DIAG_BX * L, -K.DIAG_BY * L];
    case 'bs':
      return [sg * K.DIAG_BX * L, K.DIAG_BY * L];
    case 'xf':
      return [-sg * K.CROSS_BX, -K.CROSS_BY * L];
    case 'xb':
      return [-sg * K.CROSS_BX, K.CROSS_BY * L];
    case 'angle': {
      const a = ((s.angle ?? 0) * Math.PI) / 180;
      return [K.SIDE_BX * Math.sin(a) * L, -Math.cos(a) * L];
    }
    default:
      return [0, 0];
  }
}

/** Both feet together at centre (cx, cy), facing th. */
export function feetAt(cx: number, cy: number, th: number): Record<Foot, Point> {
  const [hx, hy] = rot(K.TRACK / 2, 0, th);
  return { LF: { x: cx - hx, y: cy - hy }, RF: { x: cx + hx, y: cy + hy } };
}

export interface SimState {
  pos: Record<Foot, Point>;
  th: number;
  weight: Foot;
}

/**
 * Simulate one dancer (spec §15.2).
 * base: the facing (in this frame) that corresponds to the figure's enter alignment a0.
 */
export function simulate(steps: Step[], init: SimState, base: number, a0: number): { steps: Step[]; state: SimState; diag: Diagnostic[] } {
  const pos: Record<Foot, Point> = { LF: { ...init.pos.LF }, RF: { ...init.pos.RF } };
  let th = init.th;
  let w = init.weight;
  const out: Step[] = [];
  const diag: Diagnostic[] = [];
  for (const s of steps) {
    let st = w;
    if (st === s.foot) {
      diag.push({
        level: 'warn',
        code: 'SN060',
        line: s.line,
        msg: `${s.foot} already carries the weight, so ${oppFoot(s.foot)} is treated as the standing foot.`,
        hint: 'Check the foot order, or mark the earlier step noweight.',
      });
      st = oppFoot(s.foot);
    }
    const P = pos[st];
    const before: FootPos = { foot: st, x: P.x, y: P.y, rot: th };
    const from = { ...pos[s.foot] };
    const rot0 = th;
    let x: number;
    let y: number;
    if (s.dir === 'ip') {
      x = from.x;
      y = from.y;
    } else {
      const sg = s.foot === 'LF' ? -1 : 1;
      const [cxo, cyo] = rot(sg * K.TRACK, 0, th);
      const [dx, dy] = landingOffset(s, s.len);
      const [ox, oy] = rot(dx, dy, th);
      x = P.x + cxo + ox;
      y = P.y + cyo + oy;
    }
    if (s.align != null) th += norm(base + norm(s.align - a0) - th);
    if (s.turn != null) th += s.turn;
    pos[s.foot] = { x, y };
    if (!s.noweight) w = s.foot;
    out.push({
      ...s,
      x,
      y,
      rot: th,
      rot0,
      from,
      before,
      cx: (pos.LF.x + pos.RF.x) / 2,
      cy: (pos.LF.y + pos.RF.y) / 2,
      wx: pos[w].x,
      wy: pos[w].y,
    });
  }
  return { steps: out, state: { pos, th, weight: w }, diag };
}

/** Mirror a lead step into the follow step (spec §12.1). */
export function mirrorStep<T extends ParsedStep>(s: T): T {
  return {
    ...s,
    foot: oppFoot(s.foot),
    dir: MIRROR[s.dir] ?? s.dir,
    angle: s.angle == null ? null : norm(s.angle + 180) === -180 ? 180 : norm(s.angle + 180),
    align: s.align == null ? null : s.align + 180,
    sway: s.sway === 'L' ? 'R' : s.sway === 'R' ? 'L' : s.sway,
    arms: mirrorArms(s.arms),
    fw: '',
  };
}
