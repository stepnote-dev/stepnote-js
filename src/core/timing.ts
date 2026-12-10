import type { Step } from './types';
import { fracOf } from './util';

/** Assign t0 and dur to each step (spec §9.2). Returns the total in beats. */
export function computeTiming(steps: Step[], meter: number): number {
  let prev: number | null = null;
  for (const s of steps) {
    let pos: number | null = null;
    let span: number | null = null;
    const c = s.count;
    const m = c ? c.match(/^(\d+)([&aeAE]?)(?:-(\d+)([&aeAE]?))?$/) : null;
    if (m) {
      pos = +m[1] - 1 + fracOf(m[2]);
      if (m[3]) span = ((((+m[3] - +m[1]) % meter) + meter) % meter) + 1;
    } else if (c === '&' || c === 'a') pos = (prev == null ? 0 : Math.floor(prev)) + fracOf(c);
    s._pos = pos;
    s._span = span;
    if (pos != null) prev = pos;
  }
  let t = 0;
  steps.forEach((s, i) => {
    let d: number | null = null;
    if (s.beats) d = s.beats;
    else if (s.count === 'S') d = 2;
    else if (s.count === 'Q') d = 1;
    else if (s._span) d = s._span;
    else if (s._pos != null) {
      const nx = steps[(i + 1) % steps.length]._pos;
      if (nx != null) {
        d = (((nx - s._pos) % meter) + meter) % meter;
        if (d === 0) d = meter;
      }
    }
    s.dur = d && d > 0 ? d : 1;
    s.t0 = t;
    t += s.dur;
  });
  return t;
}
