export type Foot = 'LF' | 'RF';
export type Dir = 'fwd' | 'back' | 'side' | 'close' | 'fs' | 'bs' | 'xf' | 'xb' | 'ip' | 'angle';
export type Level = 'error' | 'warn';
export type Family = 'standard' | 'latin' | 'social';
export type Layout = 'progression' | 'panels' | 'in-place';
/** Whose steps to draw: lead only (none), follow only, side by side (split) or on one floor (overlay). */
export type PartnerView = 'none' | 'follow' | 'split' | 'overlay';
export type ShowPart = 'figure' | 'timeline' | 'table' | 'diag';
/** Drawing layers that can be shown or hidden (spec §16.4). */
export type Layer = 'path' | 'weight' | 'arrows' | 'numbers' | 'counts' | 'zones' | 'marker' | 'hold';

export interface Diagnostic {
  level: Level;
  code: string;
  line: number;
  msg: string;
  hint: string;
}

/** A step exactly as parsed (spec §6, AST schema). */
export interface ParsedStep {
  line: number;
  n: number | null;
  foot: Foot;
  dir: Dir;
  angle: number | null;
  size: number | null;
  count: string;
  turn: number | null;
  align: number | null;
  fw: string;
  sway: string;
  rf: string;
  cbm: boolean;
  cbmp: boolean;
  pivot: boolean;
  noweight: boolean;
  hold: string;
  beats: number | null;
  pos: string;
  /** Hand hold change, lead's hand first: `L-R`, `R-R`, `BOTH`, … (spec §11.5). */
  hands: string;
  /** Free-arm change, e.g. `R:out` or `L:up,R:out` (spec §11.5). */
  arms: string;
  note: string;
  ext: Record<string, string>;
}

export type Arm = 'L' | 'R';
export type FrameKey = 'pos' | 'hands' | 'arms';

/** Hold and arms in effect (spec §11.5). Empty strings are "not stated". */
export interface Frame {
  /** Couple position code: CL, PP, OP, … */
  pos: string;
  hands: string;
  /** The dancer's own free arms: in, out, up, fwd, hip, low. */
  arms: Record<Arm, string>;
}

export interface FigureRef {
  /** Link target as written, without the display text after `|`. */
  name: string;
  count: number;
  line: number;
  /** Number of lead steps written before the link (where a pattern splices it in). */
  at: number;
}

export interface PanelMark {
  at: number;
  label: string;
}

/** The AST (spec §20 stage 1). */
export interface Ast {
  kind: 'figure' | 'routine' | 'pattern';
  name: string;
  meta: Record<string, string>;
  steps: ParsedStep[];
  follow: ParsedStep[] | null;
  refs: FigureRef[];
  marks: PanelMark[];
  diag: Diagnostic[];
}

export interface DanceInfo {
  key: string;
  label: string;
  meter: number;
  tempo: number;
  family: Family;
  size: number;
}

/** AST plus resolved dance, meter, tempo, default size (stage 2). */
export interface Resolved extends Ast {
  dance: DanceInfo | null;
  meter: number;
  tempo: number;
  defaultSize: number;
}

export interface Contact {
  atom: string;
  zones: ('h' | 't')[];
  /** Beats from step start. */
  at: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface FootPos extends Point {
  foot: Foot;
  rot: number;
}

/** A step with everything a renderer needs (stage 3–5). */
export interface Step extends ParsedStep {
  i: number;
  /** Effective size in strides. */
  len: number;
  t0: number;
  dur: number;
  contacts: Contact[];
  fwNatural: boolean;
  x: number;
  y: number;
  /** Facing after the step, degrees clockwise from up. */
  rot: number;
  /** Facing before the step. */
  rot0: number;
  cx: number;
  cy: number;
  /** Weight point after the step: where the weight-bearing foot is (spec §15.2). */
  wx: number;
  wy: number;
  /** Where the moving foot was before the step. */
  from: Point;
  /** The standing foot before the step. */
  before: FootPos;
  /** Follow step danced with this one, when the couple is simulated. */
  f?: Step;
  /** Routine only: index of the figure this step belongs to. */
  fig?: number;
  /** Hold and arms in effect from this step on (figures and patterns). */
  frame?: Frame;
  /** Which parts of the frame this step changes. */
  frameChange?: FrameKey[];
  /** The frame before this step. */
  framePrev?: Frame;
  _pos?: number | null;
  _span?: number | null;
}

export interface Ghost extends FootPos {
  fol?: boolean;
}

export interface Panel {
  label: string;
  steps: Step[];
  ghosts: Ghost[];
}

export interface Hints {
  layout?: Layout;
  partner?: PartnerView;
  show?: ShowPart[];
  hide?: Layer[];
  draw?: Layer[];
}

export interface FigureModel {
  kind: 'figure';
  name: string;
  meta: Record<string, string>;
  dance: DanceInfo | null;
  meter: number;
  tempo: number;
  total: number;
  couple: boolean;
  steps: Step[];
  panels: Panel[];
  /** Start feet, lead then follow (fol). */
  start: Ghost[];
  /** Hold and arms before the first step (lead's arms). */
  frame0: Frame;
  endAlign: string;
  hints: Hints;
  diag: Diagnostic[];
  /** Pattern only: the linked figures (and runs of the pattern's own steps), in order. */
  parts?: RoutineFigure[];
}

export interface RoutineFigure {
  name: string;
  /** Line of the link in this block that the figure comes from (1-based). */
  line?: number;
  from: number;
  to: number;
  t0: number;
  rep: number;
}

export interface RoutineModel {
  kind: 'routine';
  name: string;
  meta: Record<string, string>;
  dance: DanceInfo | null;
  meter: number;
  tempo: number;
  total: number;
  steps: Step[];
  figs: RoutineFigure[];
  room: { W: number; H: number; stride: number; Ws: number; Hs: number };
  hints: Hints;
  diag: Diagnostic[];
}

export type Model = FigureModel | RoutineModel;

/** Figure library for routines: lower-cased name -> resolved AST. */
export type Library = Record<string, Resolved>;

export interface BuildOptions {
  /** Simulate the follow part too. */
  couple?: boolean;
  /** Default step size override (strides) — applies only if header/dance gives none. */
  naturalFootwork?: boolean;
  /** Host path of the note the block is in, for links such as [[#Heading]]. */
  from?: string;
}
