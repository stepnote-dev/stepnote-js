// Holds and arms (spec §11.5): the couple's position, which hands are joined, and where the
// free arms are. Each is written only where it changes and stays in effect until the next
// change.
import { ARM_ALIAS, ARM_POS, HANDS, HANDS_ALIAS, POS_ALIAS, POS_CODES } from './constants';
import type { Arm, Diagnostic, Frame, FrameKey, Step } from './types';

export const emptyFrame = (): Frame => ({ pos: '', hands: '', arms: { L: '', R: '' } });

/** Canonical position code (`PP`), or the value upper-cased when it isn't a known code. */
export function normPos(v: string): { code: string; ok: boolean } {
  const u = v
    .trim()
    .toUpperCase()
    .replace(/[\s_]+/g, '-');
  const code = POS_CODES[u] ? u : POS_ALIAS[u];
  return code ? { code, ok: true } : { code: u, ok: !u };
}

/** Canonical hand hold (`L-R`, `BOTH`), or the value upper-cased when it isn't known. */
export function normHands(v: string): { code: string; ok: boolean } {
  const u = v
    .trim()
    .toUpperCase()
    .replace(/[\s_]+/g, '-');
  const code = HANDS[u] ? u : HANDS_ALIAS[u];
  return code ? { code, ok: true } : { code: u, ok: !u };
}

/**
 * Arms: a comma list of `L:value` / `R:value`; a value without a side sets both arms.
 * `-` puts an arm back in hold. Values are lower case.
 */
export function parseArms(v: string): { arms: Partial<Record<Arm, string>>; bad: string[] } {
  const arms: Partial<Record<Arm, string>> = {};
  const bad: string[] = [];
  for (const part of v
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)) {
    const m = part.match(/^([LR])\s*:\s*(.*)$/i);
    const sides: Arm[] = m ? [m[1].toUpperCase() as Arm] : ['L', 'R'];
    const raw = (m ? m[2] : part).trim().toLowerCase();
    const val = raw === '-' ? 'in' : ARM_POS[raw] ? raw : ARM_ALIAS[raw];
    if (!val) bad.push(part);
    for (const s of sides) arms[s] = val ?? raw;
  }
  return { arms, bad };
}

/** Arms written back as text, e.g. `L:out,R:up`; arms left out are unchanged. */
export function formatArms(a: Partial<Record<Arm, string>>): string {
  if (a.L && a.L === a.R) return a.L;
  return (['L', 'R'] as const)
    .filter((s) => a[s])
    .map((s) => `${s}:${a[s]}`)
    .join(',');
}

/** Swap left and right arms, for the follow's mirrored part. */
export function mirrorArms(v: string): string {
  if (!v) return v;
  const { arms } = parseArms(v);
  return formatArms({ L: arms.R, R: arms.L });
}

/** Check `pos=`, `hands=` and `arms=` values; unknown ones are kept as written (SN019). */
export function checkFrameValue(key: FrameKey, v: string, line: number, diag: Diagnostic[], where = ''): string {
  const D = (msg: string, hint: string) => diag.push({ level: 'warn', code: 'SN019', line, msg, hint });
  if (key === 'pos') {
    const r = normPos(v);
    if (!r.ok) D(`Unknown position "${v}"${where} (kept as written).`, 'Positions: ' + Object.keys(POS_CODES).join(', ') + '.');
    return r.code;
  }
  if (key === 'hands') {
    const r = normHands(v);
    if (!r.ok) D(`Unknown hand hold "${v}"${where} (kept as written).`, 'Hand holds: ' + Object.keys(HANDS).join(', ') + ", lead's hand first.");
    return r.code;
  }
  const r = parseArms(v);
  if (r.bad.length)
    D(
      `Unknown arm position "${r.bad[0]}"${where} (kept as written).`,
      'Write L:out or R:up; positions: ' + Object.keys(ARM_POS).join(', ') + ', or - for back in hold.',
    );
  return formatArms(r.arms);
}

/** Apply a step's (or a header's) changes to a frame, returning which parts changed. */
export function applyChanges(f: Frame, c: { pos?: string; hands?: string; arms?: string }): FrameKey[] {
  const changed: FrameKey[] = [];
  if (c.pos && normPos(c.pos).code !== f.pos) {
    f.pos = normPos(c.pos).code;
    changed.push('pos');
  }
  if (c.hands && normHands(c.hands).code !== f.hands) {
    f.hands = normHands(c.hands).code;
    changed.push('hands');
  }
  if (c.arms) {
    const { arms } = parseArms(c.arms);
    let any = false;
    for (const s of ['L', 'R'] as const) {
      const v = arms[s];
      if (v === undefined) continue;
      // an arm that was never set is "in hold" already
      if (v !== (f.arms[s] || 'in')) any = true;
      f.arms[s] = v;
    }
    if (any) changed.push('arms');
  }
  return changed;
}

/** The starting frame from a block's header (`pos:`, or the older `hold:`; `hands:`; `arms:`). */
export function headerFrame(meta: Record<string, string>): { pos?: string; hands?: string; arms?: string } {
  return { pos: meta.pos || meta.hold || undefined, hands: meta.hands || undefined, arms: meta.arms || undefined };
}

export function hasFrame(c: { pos?: string; hands?: string; arms?: string }): boolean {
  return !!(c.pos || c.hands || c.arms);
}

/**
 * Carry the frame through the steps. `at` holds extra changes that apply at a step before its
 * own (a linked figure's starting hold, in a pattern).
 */
export function carryFrames(steps: Step[], start: Frame, at: Map<number, { pos?: string; hands?: string; arms?: string }> = new Map()): Frame {
  const f: Frame = { ...start, arms: { ...start.arms } };
  steps.forEach((s, i) => {
    s.framePrev = { ...f, arms: { ...f.arms } };
    const pre = at.get(i);
    const changed = pre ? applyChanges(f, pre) : [];
    for (const k of applyChanges(f, s)) if (!changed.includes(k)) changed.push(k);
    s.frame = { ...f, arms: { ...f.arms } };
    s.frameChange = changed;
  });
  return f;
}

/* ---------- text ---------- */

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Promenade", or the code as written when it isn't known. */
export const posName = (code: string): string => (POS_CODES[code] ? cap(POS_CODES[code]) : code);
export const handsName = (code: string): string => HANDS[code] ?? code;
export const armName = (v: string): string => ARM_POS[v] ?? v;

/** Arms to name: those set, or with `prev`, only those that differ from it. */
const armsOf = (f: Frame, prev?: Frame): Arm[] => (['L', 'R'] as const).filter((s) => f.arms[s] && (!prev || f.arms[s] !== (prev.arms[s] || 'in')));

/** The parts of a frame that `keys` names, in words: "Promenade · R arm out". */
export function frameText(f: Frame, keys: FrameKey[] = ['pos', 'hands', 'arms'], prev?: Frame): string {
  const out: string[] = [];
  if (keys.includes('pos') && f.pos) out.push(posName(f.pos));
  if (keys.includes('hands') && f.hands) out.push('hands ' + f.hands);
  if (keys.includes('arms')) for (const s of armsOf(f, prev)) out.push(`${s} arm ${f.arms[s] === 'in' ? 'in hold' : armName(f.arms[s])}`);
  return out.join(' · ');
}

/** A short marker for the drawing: "PP", "L-R", "R out". */
export function frameShort(f: Frame, keys: FrameKey[], prev?: Frame): string {
  const out: string[] = [];
  if (keys.includes('pos') && f.pos) out.push(f.pos);
  if (keys.includes('hands') && f.hands) out.push(f.hands);
  if (keys.includes('arms')) for (const s of armsOf(f, prev)) out.push(`${s} ${f.arms[s]}`);
  return out.join(' · ');
}
