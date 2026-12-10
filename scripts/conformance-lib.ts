import { buildFigure, read } from '../src/core/model';
import { parse } from '../src/core/parse';
import type { Ast, Diagnostic, FigureModel } from '../src/core/types';

const r = (n: number) => Math.round(n * 10000) / 10000;

/** AST as specified by schema/ast.schema.json in stepnote-spec. */
export function astOf(src: string): Ast {
  return parse(src);
}

/** Conformance-relevant part of the derived model (schema/model.schema.json in stepnote-spec). */
export function modelOf(src: string) {
  const m: FigureModel = buildFigure(read(src));
  return {
    kind: m.kind,
    name: m.name,
    meter: m.meter,
    tempo: m.tempo,
    total: r(m.total),
    endAlign: m.endAlign,
    frame0: m.frame0,
    steps: m.steps.map((s) => ({
      i: s.i,
      foot: s.foot,
      dir: s.dir,
      len: r(s.len),
      t0: r(s.t0),
      dur: r(s.dur),
      x: r(s.x),
      y: r(s.y),
      rot: r(s.rot),
      cx: r(s.cx),
      cy: r(s.cy),
      wx: r(s.wx),
      wy: r(s.wy),
      from: { x: r(s.from.x), y: r(s.from.y) },
      contacts: s.contacts.map((c) => ({ atom: c.atom, at: r(c.at) })),
      frame: s.frame,
      change: s.frameChange,
    })),
    diag: m.diag,
  };
}

/** Diagnostics compare on level, code, line only (msg/hint are not normative). */
export const diagKey = (d: Diagnostic[]) => d.map((x) => `${x.level}:${x.code}:${x.line}`).sort();
