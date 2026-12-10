import { FW_ATOM_ZONES, FW_CODES, NATURAL } from './constants';
import type { Contact, Dir, Resolved, Step } from './types';

interface FwItem {
  atom: string;
  v: number | null;
  pct: boolean;
}

export function parseFw(code: string): { items: FwItem[]; bad: string[] } {
  const items: FwItem[] = [];
  const bad: string[] = [];
  String(code)
    .toUpperCase()
    .split(/[>-]/)
    .filter(Boolean)
    .forEach((part) => {
      const m = part.match(/^([A-Z]+)(?:@(\d+(?:\.\d+)?)(%?))?$/);
      if (!m) {
        bad.push(`Cannot read contact "${part}"`);
        return;
      }
      const atom = m[1];
      const timed = m[2] !== undefined;
      if (FW_CODES[atom]) {
        if (timed) {
          bad.push(`Times go on single contacts, not on ${atom} (write ${FW_CODES[atom].join('>')})`);
          return;
        }
        FW_CODES[atom].forEach((a) => {
          items.push({ atom: a, v: null, pct: false });
        });
      } else if (FW_ATOM_ZONES[atom]) items.push({ atom, v: timed ? parseFloat(m[2]) : null, pct: !!m[3] });
      else bad.push(`Unknown contact "${atom}"`);
    });
  return { items, bad };
}

export function expandContacts(code: string, dur: number): Contact[] {
  const { items } = parseFw(code);
  const n = items.length;
  return items.map((it, k) => {
    let at = it.v == null ? (k / n) * dur : it.pct ? (it.v / 100) * dur : it.v;
    at = Math.max(0, Math.min(dur, at));
    return { atom: it.atom, zones: FW_ATOM_ZONES[it.atom], at };
  });
}

/** Nearest named direction for an angle (spec §11.3). */
export function angleToNamed(phi: number): Exclude<Dir, 'angle'> {
  const a = Math.abs(phi);
  if (a <= 22.5) return 'fwd';
  if (a <= 67.5) return 'fs';
  if (a <= 112.5) return 'side';
  if (a <= 157.5) return 'bs';
  return 'back';
}

export function naturalFor(p: Resolved, s: Pick<Step, 'dir' | 'angle'>): string {
  if (!p.dance || p.meta.footwork === 'off') return '';
  const fam = p.dance.key === 'tango' ? 'tango' : p.dance.family;
  const d = s.dir === 'angle' ? angleToNamed(s.angle ?? 0) : s.dir;
  return NATURAL[fam][d] ?? '';
}

export function assignContacts(steps: Step[], p: Resolved, natural = true): void {
  for (const s of steps) {
    const own = s.fw && parseFw(s.fw).bad.length === 0 ? s.fw : '';
    const code = own || (natural ? naturalFor(p, s) : '');
    s.fwNatural = !own && !!code;
    s.contacts = code ? expandContacts(code, s.dur) : [];
  }
}

export function zoneTimes(contacts: Contact[] | undefined): { h: number | null; t: number | null } {
  const z: { h: number | null; t: number | null } = { h: null, t: null };
  for (const c of contacts ?? []) for (const k of c.zones) if (z[k] === null || c.at < z[k]) z[k] = c.at;
  return z;
}

export function fwText(s: Step): string {
  if (!s.contacts?.length) return '';
  const f = (n: number) => (Math.round(n * 100) / 100).toString();
  return s.contacts.map((c) => `${c.atom} ${f(c.at)}`).join(' → ') + (s.fwNatural ? ' (natural)' : '');
}
