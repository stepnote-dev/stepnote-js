import { ALIGN, ALIGN_ALIAS, K, SIZE_NAMES, SIZES } from './constants';
import type { Foot } from './types';

/** Normalise degrees to (-180, 180]. */
export function norm(a: number): number {
  a = ((a % 360) + 360) % 360;
  return a > 180 ? a - 360 : a;
}
export const rad = (d: number): number => (d * Math.PI) / 180;
export const oppFoot = (f: Foot): Foot => (f === 'LF' ? 'RF' : 'LF');
export const round = (n: number, p = 1000): number => Math.round(n * p) / p;

/** Rotate a local vector by facing θ (spec §15.1). */
export function rot(dx: number, dy: number, th: number): [number, number] {
  const a = rad(th);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [dx * c - dy * s, dx * s + dy * c];
}

export function alignDeg(tok: string): number | null {
  let t = String(tok).trim().toUpperCase().replace(/\s+/g, '-');
  t = ALIGN_ALIAS[t] ?? t;
  if (t in ALIGN) return ALIGN[t];
  const m = t.match(/^([+-]?\d+(?:\.\d+)?)(?:°|DEG)$/);
  return m ? parseFloat(m[1]) : null;
}

export function alignName(deg: number): string {
  const d = ((deg % 360) + 360) % 360;
  for (const k in ALIGN) if (Math.abs(norm(d - ALIGN[k])) <= K.ALIGN_TOL) return k;
  return Math.round(d) + '°';
}

/** Turn value (spec §10.1). Returns degrees, positive clockwise, or null. */
export function parseTurn(v: string): number | null {
  const m = String(v)
    .trim()
    .match(/^([+-]?)(\d+(?:\.\d+)?)(?:\/(\d+))?(deg|°)?([LR])?$/i);
  if (!m) return null;
  if (m[3] !== undefined && +m[3] === 0) return null;
  if (m[3] !== undefined && m[4]) return null;
  const val = m[3] !== undefined ? (parseFloat(m[2]) / parseFloat(m[3])) * 360 : parseFloat(m[2]);
  let sgn = m[1] === '-' ? -1 : 1;
  if (m[5]) {
    if (m[1]) return null; // sign and side together is ambiguous
    sgn = m[5].toUpperCase() === 'L' ? -1 : 1;
  }
  return sgn * val;
}

/**
 * Angle direction (spec §7.2): requires deg/° suffix, or a side letter.
 * Bare numbers are rejected so they are never confused with counts.
 */
export function parseAngleDir(v: string): number | null {
  const t = String(v).trim();
  if (/^[+-]?\d+(?:\.\d+)?$/.test(t)) return null;
  if (!/(deg|°|[LR])$/i.test(t)) return null;
  const n = parseTurn(t);
  return n === null ? null : norm(n) === -180 ? 180 : norm(n);
}

/** Size value (spec §8). Returns strides, or null when unreadable, or NaN for an unknown word. */
export function parseSize(v: string): number | null {
  const t = String(v).trim().toLowerCase();
  if (/^\d+(?:\.\d+)?$/.test(t)) return parseFloat(t);
  if (t in SIZES) return SIZES[t];
  if (/^[a-z0-9-]+$/.test(t)) return NaN;
  return null;
}

export function sizeName(n: number): string {
  for (const [v, name] of SIZE_NAMES) if (Math.abs(v - n) < 1e-9) return name;
  return String(round(n, 100));
}

export function stripComment(l: string): string {
  let q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c === '"') q = !q;
    else if (c === '#' && !q && (i === 0 || /\s/.test(l[i - 1]))) return l.slice(0, i);
  }
  return l;
}

export function tokenize(l: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (const ch of l) {
    if (ch === '"') {
      q = !q;
      cur += ch;
      continue;
    }
    if (!q && /\s/.test(ch)) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

export const unq = (s: string): string => s.replace(/^"(.*)"$/, '$1');

export function fracOf(c: string): number {
  return c === '&' ? 0.5 : c === 'a' || c === 'A' ? 0.75 : c === 'e' || c === 'E' ? 0.25 : 0;
}

export function didYouMean(w: string, list: string[]): string | null {
  w = w.toLowerCase();
  let best: string | null = null;
  let bd = 99;
  for (const x of list) {
    const a = x.toLowerCase();
    const dp: number[][] = [];
    for (let i = 0; i <= a.length; i++) dp[i] = [i];
    for (let j = 0; j <= w.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++)
      for (let j = 1; j <= w.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === w[j - 1] ? 0 : 1));
    const d = dp[a.length][w.length];
    if (d < bd) {
      bd = d;
      best = x;
    }
  }
  return bd <= 2 && bd < w.length ? best : null;
}
