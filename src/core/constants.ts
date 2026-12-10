import type { DanceInfo, Dir, Family } from './types';

/** Geometry constants (spec §18.2). */
export const K = {
  TRACK: 0.48,
  SIDE_BX: 0.44,
  DIAG_BX: 0.4,
  DIAG_BY: 0.7,
  CROSS_BX: 0.864,
  CROSS_BY: 0.45,
  FOLLOW_DX: 0.1,
  FOLLOW_DY: -1.05,
  STRIDE_M: 0.65,
  ALIGN_TOL: 12.5,
  MAX_STEPS: 2000,
  MAX_ROUTINE_STEPS: 10000,
} as const;

const FAMILY_SIZE: Record<Family, number> = { standard: 1, latin: 0.5, social: 0.5 };

function dance(key: string, label: string, meter: number, tempo: number, family: Family, size?: number): DanceInfo {
  return { key, label, meter, tempo, family, size: size ?? FAMILY_SIZE[family] };
}

/** Dances (spec §18.1). */
export const DANCES: Record<string, DanceInfo> = Object.fromEntries(
  [
    dance('waltz', 'Waltz', 3, 90, 'standard'),
    dance('tango', 'Tango', 4, 128, 'standard'),
    dance('viennese-waltz', 'Viennese waltz', 3, 180, 'standard'),
    dance('foxtrot', 'Foxtrot', 4, 112, 'standard'),
    dance('quickstep', 'Quickstep', 4, 200, 'standard'),
    dance('cha-cha', 'Cha-cha', 4, 120, 'latin'),
    dance('samba', 'Samba', 2, 100, 'latin'),
    dance('rumba', 'Rumba', 4, 104, 'latin'),
    dance('paso-doble', 'Paso doble', 2, 124, 'latin', 1),
    dance('jive', 'Jive', 4, 176, 'latin'),
    dance('bolero', 'Bolero', 4, 96, 'latin', 1),
    dance('mambo', 'Mambo', 4, 188, 'latin'),
    dance('swing', 'Swing', 4, 140, 'social'),
    dance('west-coast-swing', 'West Coast Swing', 4, 112, 'social'),
    dance('salsa', 'Salsa', 4, 180, 'social'),
    dance('bachata', 'Bachata', 4, 128, 'social'),
    dance('hustle', 'Hustle', 4, 116, 'social'),
    dance('country-two-step', 'Country two step', 4, 180, 'social', 1),
    dance('line', 'Line dance', 4, 120, 'social'),
  ].map((d) => [d.key, d]),
);

export const NO_DANCE = { meter: 4, tempo: 100, family: 'social' as Family, size: 1 };

/** Alignments (spec §10.2), degrees clockwise from LOD. */
export const ALIGN: Record<string, number> = { LOD: 0, DW: 45, W: 90, DWC: 135, ALOD: 180, DCC: 225, C: 270, DC: 315 };
export const ALIGN_ALIAS: Record<string, string> = {
  WALL: 'W',
  CENTRE: 'C',
  CENTER: 'C',
  AGAINST: 'ALOD',
  'AGAINST-LOD': 'ALOD',
};

/** Named directions and aliases (spec §7.1). */
export const DIR: Record<string, Exclude<Dir, 'angle'>> = {
  fwd: 'fwd',
  forward: 'fwd',
  f: 'fwd',
  back: 'back',
  backward: 'back',
  bk: 'back',
  b: 'back',
  side: 'side',
  sd: 'side',
  close: 'close',
  cl: 'close',
  fs: 'fs',
  'fwd-side': 'fs',
  'forward-side': 'fs',
  'diag-fwd': 'fs',
  df: 'fs',
  bs: 'bs',
  'back-side': 'bs',
  'diag-back': 'bs',
  db: 'bs',
  xf: 'xf',
  'cross-front': 'xf',
  cross: 'xf',
  xb: 'xb',
  'cross-back': 'xb',
  ip: 'ip',
  'in-place': 'ip',
  replace: 'ip',
  rec: 'ip',
};

export const DIR_LABEL: Record<Dir, string> = {
  fwd: 'forward',
  back: 'back',
  side: 'side',
  close: 'close',
  fs: 'forward-side',
  bs: 'back-side',
  xf: 'cross in front',
  xb: 'cross behind',
  ip: 'in place',
  angle: 'angle',
};

export const MIRROR: Partial<Record<Dir, Dir>> = { fwd: 'back', back: 'fwd', fs: 'bs', bs: 'fs', xf: 'xb', xb: 'xf' };

/** Step size words (spec §8.2), in strides. */
export const SIZES: Record<string, number> = {
  zero: 0,
  none: 0,
  tiny: 0.125,
  xs: 0.125,
  small: 0.25,
  sm: 0.25,
  half: 0.5,
  'three-quarter': 0.75,
  '3q': 0.75,
  medium: 0.75,
  md: 0.75,
  full: 1,
  normal: 1,
  walk: 1,
  long: 1.25,
  lg: 1.25,
  reaching: 1.5,
  reach: 1.5,
  xl: 1.5,
  extended: 2,
  lunge: 2,
  xxl: 2,
};

/** Canonical size names for display. */
export const SIZE_NAMES: [number, string][] = [
  [0, 'zero'],
  [0.125, 'tiny'],
  [0.25, 'small'],
  [0.5, 'half'],
  [0.75, 'three-quarter'],
  [1, 'full'],
  [1.25, 'long'],
  [1.5, 'reaching'],
  [2, 'extended'],
];

/** Foot contacts (spec §11). */
export const FW_ATOM_ZONES: Record<string, ('h' | 't')[]> = {
  H: ['h'],
  T: ['t'],
  B: ['t'],
  IE: ['t'],
  F: ['h', 't'],
  WF: ['h', 't'],
};
export const FW_CODES: Record<string, string[]> = { HT: ['H', 'T'], TH: ['T', 'H'], BF: ['B', 'F'], HF: ['H', 'F'] };

type NamedDir = Exclude<Dir, 'angle'>;
export const NATURAL: Record<'standard' | 'tango' | 'latin' | 'social', Record<NamedDir, string>> = {
  standard: { fwd: 'HT', fs: 'HT', back: 'TH', bs: 'TH', side: 'T', close: 'TH', xf: 'HT', xb: 'T', ip: 'F' },
  tango: { fwd: 'HF', fs: 'HF', back: 'TH', bs: 'TH', side: 'F', close: 'F', xf: 'HF', xb: 'TH', ip: 'F' },
  latin: { fwd: 'BF', fs: 'BF', back: 'BF', bs: 'BF', side: 'BF', close: 'BF', xf: 'BF', xb: 'BF', ip: 'BF' },
  social: { fwd: 'F', fs: 'F', back: 'F', bs: 'F', side: 'F', close: 'F', xf: 'F', xb: 'F', ip: 'F' },
};

export const FLAGS: Record<string, 'cbm' | 'cbmp' | 'noweight' | 'pivot'> = {
  cbm: 'cbm',
  cbmp: 'cbmp',
  noweight: 'noweight',
  nw: 'noweight',
  pivot: 'pivot',
};
export const MOD_KEYS = ['len', 'size', 'turn', 'align', 'fw', 'sway', 'rf', 'hold', 'beats', 'pos', 'hands', 'arms', 'note'];

/** Couple positions (spec §11.5), code -> name. */
export const POS_CODES: Record<string, string> = {
  CL: 'closed',
  PP: 'promenade',
  CPP: 'counter promenade',
  OP: 'outside partner',
  OPEN: 'open',
  SH: 'shadow',
  FAN: 'fan',
  HOCKEY: 'hockey stick',
  '1H': 'one hand',
  '2H': 'two hands',
};
export const POS_ALIAS: Record<string, string> = {
  CLOSED: 'CL',
  PROMENADE: 'PP',
  'COUNTER-PROMENADE': 'CPP',
  OUTSIDE: 'OP',
  'OUTSIDE-PARTNER': 'OP',
  SHADOW: 'SH',
  'HOCKEY-STICK': 'HOCKEY',
  'ONE-HAND': '1H',
  'TWO-HAND': '2H',
  'TWO-HANDS': '2H',
};
/** Hand holds, lead's hand first (spec §11.5). */
export const HANDS: Record<string, string> = {
  'L-R': 'lead’s left to follow’s right',
  'R-L': 'lead’s right to follow’s left',
  'R-R': 'right to right',
  'L-L': 'left to left',
  BOTH: 'both hands',
  NONE: 'no hands',
};
export const HANDS_ALIAS: Record<string, string> = { LR: 'L-R', RL: 'R-L', RR: 'R-R', LL: 'L-L', '2H': 'BOTH', '0': 'NONE' };
/** Free-arm positions (spec §11.5). */
export const ARM_POS: Record<string, string> = { in: 'in hold', out: 'out to the side', up: 'up', fwd: 'forward', hip: 'on the hip', low: 'low' };
export const ARM_ALIAS: Record<string, string> = { hold: 'in', side: 'out', forward: 'fwd', down: 'low' };
export const HEADER_KEYS = [
  'stepnote',
  'figure',
  'routine',
  'pattern',
  'title',
  'dance',
  'role',
  'timing',
  'meter',
  'tempo',
  'size',
  'level',
  'source',
  'tags',
  'enter',
  'exit',
  'hold',
  'pos',
  'hands',
  'arms',
  'weight',
  'footwork',
  'follows',
  'leads-to',
  'room',
  'stride',
  'start',
  'note',
  'video',
  'layout',
  'partner',
  'show',
  'hide',
  'draw',
];

export const LAYOUT_ALIAS: Record<string, 'progression' | 'panels' | 'in-place'> = {
  progression: 'progression',
  absolute: 'progression',
  movement: 'progression',
  travel: 'progression',
  panels: 'panels',
  'in-place': 'in-place',
  inplace: 'in-place',
  relative: 'in-place',
  local: 'in-place',
};
