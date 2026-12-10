import type { Model, Step } from './core/types';
import { icon } from './toolbar';

/** Animation player (spec 0.1 §15, carried into the plugin). DOM only; no Obsidian imports. */
export interface Player {
  pause(): void;
  destroy(): void;
  /** Snapshot of playback, to hand to a new player when the block re-renders. */
  state(): PlayerState;
}

export interface PlayerState {
  /** Position in beats. */
  beat: number;
  playing: boolean;
  /** Whether a position is shown (playing, paused mid-way, or stepped to). */
  started: boolean;
  speed: number;
  sound: boolean;
}

let current: Player | null = null;
let audio: AudioContext | null = null;

const STATES = ['s-past', 's-active', 's-future'];

function click(accent: boolean): void {
  if (!audio) return;
  try {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = accent ? 1250 : 820;
    g.gain.setValueAtTime(0.14, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.05);
    o.connect(g);
    g.connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + 0.06);
  } catch {
    /* audio is optional */
  }
}

interface Seg {
  i: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Transfer window in absolute beats. */
  ta: number;
  tb: number;
}

interface Track {
  dot: SVGElement | null;
  dotg: SVGElement | null;
  els: { i: number; x: number; y: number; r: number }[];
  /** Weight transfer segments; when present the marker follows the weight. */
  segs: Map<number, Seg>;
  /** Body-path marker and its segments. */
  bdot: SVGElement | null;
  bsegs: Map<number, Seg>;
}

function readSegs(svg: SVGSVGElement, cls: string): Map<number, Seg> {
  const all = Array.from(svg.querySelectorAll<SVGLineElement>(`.${cls}[data-i]`));
  const lead = all.filter((el) => !el.dataset.fol);
  const use = lead.length ? lead : all;
  const m = new Map<number, Seg>();
  for (const el of use) {
    const n = (k: string) => +(el.getAttribute(k) ?? 0);
    m.set(+el.dataset.i!, { i: +el.dataset.i!, x1: n('x1'), y1: n('y1'), x2: n('x2'), y2: n('y2'), ta: +el.dataset.ta!, tb: +el.dataset.tb! });
  }
  return m;
}

/** Ease in and out, so the weight accelerates off one foot and settles onto the other. */
const smooth = (p: number) => p * p * (3 - 2 * p);

export interface PlayerOptions {
  speed: number;
  sound: boolean;
  /** Toolbar to put the controls in (as the first group). */
  bar?: HTMLElement;
  /** Continue from a previous player's state (e.g. after toggling a layer). */
  resume?: PlayerState;
}

export function mountPlayer(host: HTMLElement, model: Model, opts: PlayerOptions): Player {
  const steps: Step[] = model.steps;
  const doc = host.ownerDocument;
  const win = doc.defaultView ?? window;
  if (!steps.length) return { pause() {}, destroy() {}, state: () => ({ beat: 0, playing: false, started: false, speed: opts.speed, sound: opts.sound }) };
  // Controls go in the block toolbar; without one, the player makes its own above the drawing.
  let bar = opts.bar;
  if (!bar) {
    bar = doc.createElement('div');
    bar.className = 'sn-toolbar';
    host.prepend(bar);
  }
  const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const group = doc.createElement('div');
  group.className = 'sn-seg sn-play';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Playback');
  const mkBtn = (name: string, tip: string, cls = '') => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'sn-tbtn' + (cls ? ' ' + cls : '');
    b.title = tip;
    b.setAttribute('aria-label', tip);
    if (name) b.appendChild(icon(name));
    group.appendChild(b);
    return b;
  };
  const btn = mkBtn('Play', 'Play', 'sn-playbtn');
  const prev = mkBtn('StepBack', 'Previous step');
  const next = mkBtn('StepForward', 'Next step');
  const reset = mkBtn('RotateCcw', 'Reset');
  const SPEEDS = [0.25, 0.5, 0.75, 1];
  const spd = mkBtn('', 'Playback speed (click to change)', 'sn-speed');
  const showSpeed = () => (spd.textContent = `${speed}×`);
  const snd = mkBtn('Metronome', 'Metronome');
  let sound = opts.resume?.sound ?? opts.sound;
  const showSound = () => {
    snd.classList.toggle('is-on', sound);
    snd.setAttribute('aria-pressed', String(sound));
  };
  showSound();
  // status bar along the bottom of the block: "stopped" or the current bar, count and step
  const clock = doc.createElement('div');
  clock.className = 'sn-status';
  clock.setAttribute('aria-live', 'off');
  clock.textContent = 'stopped';
  bar.prepend(group);
  host.after(clock);
  const setPlayIcon = (on: boolean) => {
    btn.replaceChildren(icon(on ? 'Pause' : 'Play'));
    btn.title = on ? 'Pause' : 'Play';
    btn.setAttribute('aria-label', btn.title);
    btn.classList.toggle('is-on', on);
  };

  const tracks: Track[] = Array.from(host.querySelectorAll<SVGSVGElement>('svg.sn-svg, svg.sn-floor')).map((svg) => ({
    dot: svg.querySelector<SVGElement>(':scope > .dot'),
    dotg: svg.querySelector<SVGElement>('.dotg'),
    els: Array.from(svg.querySelectorAll<SVGElement>('.fp[data-i]:not([data-fol])'))
      .map((el) => ({ i: +el.dataset.i!, x: +el.dataset.px!, y: +el.dataset.py!, r: +(el.dataset.rot ?? 0) }))
      .sort((a, b) => a.i - b.i),
    segs: readSegs(svg, 'sn-wseg'),
    bdot: svg.querySelector<SVGElement>(':scope > .bdot'),
    bsegs: readSegs(svg, 'sn-pseg'),
  }));
  const stateEls = Array.from(host.querySelectorAll<HTMLElement | SVGElement>('[data-i]'));
  /** Stacked step labels: the joined label hides while one of its steps is active. */
  const stackEls = Array.from(host.querySelectorAll<SVGElement>('.stack'));
  const atEls = Array.from(host.querySelectorAll<HTMLElement | SVGElement>('[data-at]'));
  /** Routine figure numbers and key entries: only the current figure's shows while playing. */
  const figEls = Array.from(host.querySelectorAll<HTMLElement | SVGElement>('[data-fig]'));
  /** Boxes that scroll sideways (timeline, wide drawings, the table): kept on the active step. */
  const scrollers = Array.from(host.querySelectorAll<HTMLElement>('div')).filter((el) => /auto|scroll/.test(win.getComputedStyle(el).overflowX));
  let shown = -1;
  const total = model.total;
  const tempo = model.tempo;
  const meter = model.meter;
  const want = opts.resume?.speed ?? opts.speed;
  let speed = SPEEDS.includes(want) ? want : 0.5;
  showSpeed();
  let playing = false;
  let raf = 0;
  let last = 0;
  let beat = 0;
  let lastInt = -1;

  const hideDot = (t: Track) => {
    t.bdot?.setAttribute('cx', '-20');
    t.bdot?.setAttribute('cy', '-20');
    if (t.dotg) t.dotg.setAttribute('transform', 'translate(-40 -40)');
    else if (t.dot) {
      t.dot.setAttribute('cx', '-20');
      t.dot.setAttribute('cy', '-20');
    }
  };
  const clear = () => {
    host.classList.remove('playing');
    stateEls.forEach((e) => {
      e.classList.remove(...STATES);
    });
    stackEls.forEach((e) => {
      e.classList.remove('has-active');
    });
    atEls.forEach((e) => {
      e.classList.remove('down');
    });
    figEls.forEach((e) => {
      e.classList.remove('on');
    });
    tracks.forEach(hideDot);
    shown = -1;
  };
  const activeAt = (b: number) => {
    let a = 0;
    for (let k = 0; k < steps.length; k++) if (steps[k].t0 <= b + 1e-9) a = k;
    return a;
  };
  const paint = (b: number) => {
    const active = activeAt(b);
    const st = steps[active];
    const cls = (i: number) => (i < active ? 's-past' : i === active ? 's-active' : 's-future');
    host.classList.add('playing');
    stateEls.forEach((el) => {
      const i = +(el as HTMLElement).dataset.i!;
      el.classList.remove(...STATES);
      el.classList.add(cls(i));
    });
    stackEls.forEach((el) => {
      el.classList.toggle('has-active', el.querySelector('.stackone.s-active') !== null);
    });
    /** Glide a marker along a segment over its transfer window, easing in and out. */
    const glide = (el: SVGElement, seg: Seg) => {
      const p = Math.min(1, Math.max(0, (b - seg.ta) / Math.max(1e-6, seg.tb - seg.ta)));
      const e = reduced ? (p > 0 ? 1 : 0) : smooth(p);
      el.setAttribute('cx', (seg.x1 + (seg.x2 - seg.x1) * e).toFixed(1));
      el.setAttribute('cy', (seg.y1 + (seg.y2 - seg.y1) * e).toFixed(1));
    };
    tracks.forEach((t) => {
      const bseg = t.bsegs.get(active);
      if (t.bdot && bseg) glide(t.bdot, bseg);
      const seg = t.segs.get(active);
      if (seg && t.dot) {
        glide(t.dot, seg);
        return;
      }
      const idx = t.els.findIndex((o) => o.i === active);
      if (idx < 0) {
        hideDot(t);
        return;
      }
      const cur = t.els[idx];
      const prv = t.els[idx - 1] ?? cur;
      const p = Math.min(1, Math.max(0, (b - st.t0) / (Math.max(0.25, st.dur) * 0.8)));
      const e = reduced ? 1 : 1 - (1 - p) ** 3;
      const x = prv.x + (cur.x - prv.x) * e;
      const y = prv.y + (cur.y - prv.y) * e;
      if (t.dotg) {
        const d = ((cur.r - prv.r + 540) % 360) - 180;
        t.dotg.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(prv.r + d * e).toFixed(1)})`);
      } else if (t.dot) {
        t.dot.setAttribute('cx', x.toFixed(1));
        t.dot.setAttribute('cy', y.toFixed(1));
      }
    });
    atEls.forEach((el) => {
      el.classList.toggle('down', b >= +(el as HTMLElement).dataset.at! - 1e-9);
    });
    figEls.forEach((el) => {
      el.classList.toggle('on', st.fig !== undefined && +(el as HTMLElement).dataset.fig! === st.fig);
    });
    if (active !== shown) {
      shown = active;
      keepInView(active);
    }
    clock.textContent = `Bar ${Math.floor(b / meter) + 1} · count ${Math.floor(b % meter) + 1} · step ${st.n ?? st.i + 1}`;
  };
  /** The active step's (and the next step's) marks inside a scroller, as one span in client px. */
  const span = (sc: HTMLElement, i: number): { l: number; r: number } | null => {
    let l = Infinity;
    let r = -Infinity;
    sc.querySelectorAll(`.fp[data-i="${i}"], .tb[data-i="${i}"], .sn-card[data-i="${i}"], tr[data-i="${i}"]`).forEach((el) => {
      const b = el.getBoundingClientRect();
      if (!b.width && !b.height) return;
      l = Math.min(l, b.left);
      r = Math.max(r, b.right);
    });
    return l < r ? { l, r } : null;
  };
  /** Scroll sideways (never the page) so the active step, and the next one if it fits, are in view. */
  const keepInView = (i: number) => {
    for (const sc of scrollers) {
      if (sc.scrollWidth <= sc.clientWidth + 1) continue;
      const cur = span(sc, i);
      if (!cur) continue;
      const nxt = i + 1 < steps.length ? span(sc, i + 1) : null;
      const box = sc.getBoundingClientRect();
      const pad = Math.min(32, box.width / 8);
      const lo = box.left + pad;
      const hi = box.right - pad;
      const l = Math.min(cur.l, nxt?.l ?? cur.l);
      const r = Math.max(cur.r, nxt?.r ?? cur.r);
      if (l >= lo && r <= hi) continue;
      // put the pair a little in from the left, leaving room ahead; if it is wider than the view, lead with the active step
      const wide = r - l > hi - lo;
      const at = lo + (wide ? 0 : Math.min((hi - lo) * 0.2, hi - lo - (r - l)));
      let d = (wide ? cur.l : l) - at;
      d = Math.max(-sc.scrollLeft, Math.min(sc.scrollWidth - sc.clientWidth - sc.scrollLeft, d));
      if (Math.abs(d) < 1) continue;
      sc.scrollTo({ left: sc.scrollLeft + d, behavior: reduced ? 'auto' : 'smooth' });
    }
  };
  const tick = (now: number) => {
    if (!playing) return;
    beat += ((now - last) / 60000) * tempo * speed;
    last = now;
    if (beat >= total) {
      beat -= total;
      lastInt = -1;
    }
    paint(beat);
    if (sound) {
      const bi = Math.floor(beat);
      if (bi !== lastInt) {
        lastInt = bi;
        click(bi % meter === 0);
      }
    }
    raf = win.requestAnimationFrame(tick);
  };
  const play = () => {
    if (current && current !== api) current.pause();
    if (sound && !audio) {
      try {
        audio = new (win.AudioContext || (win as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      } catch {
        audio = null;
      }
    }
    if (audio?.state === 'suspended') void audio.resume().catch(() => undefined);
    playing = true;
    current = api;
    setPlayIcon(true);
    last = win.performance.now();
    raf = win.requestAnimationFrame(tick);
  };
  const pause = () => {
    playing = false;
    win.cancelAnimationFrame(raf);
    setPlayIcon(false);
  };
  const doReset = () => {
    pause();
    beat = 0;
    lastInt = -1;
    clear();
    clock.textContent = 'stopped';
  };
  const stepBy = (d: number) => {
    pause();
    const a = host.classList.contains('playing') ? activeAt(beat) : d > 0 ? -1 : steps.length;
    const n = steps.length;
    const k = (((a + d) % n) + n) % n; // wrap: next after the last goes to the first, and back
    beat = steps[k].t0 + steps[k].dur * 0.999;
    paint(beat);
  };
  const onPlay = () => (playing ? pause() : play());
  const onPrev = () => stepBy(-1);
  const onNext = () => stepBy(1);
  const onSpeed = () => {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 0.5;
    showSpeed();
  };
  const onSound = () => {
    sound = !sound;
    showSound();
  };
  const onVis = () => {
    if (doc.hidden) pause();
  };
  btn.addEventListener('click', onPlay);
  prev.addEventListener('click', onPrev);
  next.addEventListener('click', onNext);
  reset.addEventListener('click', doReset);
  spd.addEventListener('click', onSpeed);
  snd.addEventListener('click', onSound);
  doc.addEventListener('visibilitychange', onVis);

  const destroy = () => {
    doReset();
    btn.removeEventListener('click', onPlay);
    prev.removeEventListener('click', onPrev);
    next.removeEventListener('click', onNext);
    reset.removeEventListener('click', doReset);
    spd.removeEventListener('click', onSpeed);
    snd.removeEventListener('click', onSound);
    group.remove();
    clock.remove();
    doc.removeEventListener('visibilitychange', onVis);
    if (current === api) current = null;
  };
  const state = (): PlayerState => ({ beat, playing, started: host.classList.contains('playing'), speed, sound });
  const api: Player = { pause, destroy, state };
  const r = opts.resume;
  if (r?.started) {
    beat = Math.min(r.beat, total);
    paint(beat);
    if (r.playing) play();
  }
  return api;
}
