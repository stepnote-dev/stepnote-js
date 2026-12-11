import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { astOf, diagKey, modelOf } from '../scripts/conformance-lib';
import { extractBlocks } from '../scripts/extract';
import { conformanceDir, specDir } from '../scripts/spec-dir';
import { mirrorStep } from '../src/core/geometry';
import { type FigureSource, frontMatterAliases, NoteLibrary, recordSource } from '../src/core/links';
import { build, buildFigure, makeLibrary, read } from '../src/core/model';
import { parse } from '../src/core/parse';
import type { FigureModel, RoutineModel } from '../src/core/types';
import { parseAngleDir, parseSize, parseTurn } from '../src/core/util';
import { DEFAULT_RENDER_OPTIONS, effectiveOptions, renderModel, toHTML } from '../src/render';

const root = path.resolve(__dirname, '..');
const confDir = conformanceDir;
const cases = fs
  .readdirSync(confDir)
  .filter((f) => f.endsWith('.stepnote'))
  .sort();
const fig = (src: string) => build(src, {}, { couple: true }) as FigureModel;

describe('conformance suite', () => {
  for (const f of cases) {
    const src = fs.readFileSync(path.join(confDir, f), 'utf8');
    const base = path.join(confDir, f.replace(/\.stepnote$/, ''));
    it(`${f}: AST`, () => {
      const want = JSON.parse(fs.readFileSync(base + '.ast.json', 'utf8'));
      const got = astOf(src);
      expect(diagKey(got.diag)).toEqual(diagKey(want.diag));
      expect({ ...got, diag: [] }).toEqual({ ...want, diag: [] });
    });
    if (fs.existsSync(base + '.model.json')) {
      it(`${f}: derived model`, () => {
        const want = JSON.parse(fs.readFileSync(base + '.model.json', 'utf8'));
        const got = modelOf(src);
        expect(diagKey(got.diag)).toEqual(diagKey(want.diag));
        expect(got.steps.length).toBe(want.steps.length);
        expect(got.total).toBeCloseTo(want.total, 2);
        got.steps.forEach((s, i) => {
          const w = want.steps[i];
          for (const k of ['x', 'y', 'cx', 'cy', 'wx', 'wy', 'len'] as const) expect(s[k]).toBeCloseTo(w[k], 3);
          for (const k of ['t0', 'dur'] as const) expect(s[k]).toBeCloseTo(w[k], 2);
          expect(s.rot).toBeCloseTo(w.rot, 2);
          expect({ frame: s.frame, change: s.change }).toEqual({ frame: w.frame, change: w.change });
        });
        expect(got.frame0).toEqual(want.frame0);
      });
    }
  }
});

describe('directions', () => {
  it('reads angle forms', () => {
    expect(parseAngleDir('45deg')).toBe(45);
    expect(parseAngleDir('-90°')).toBe(-90);
    expect(parseAngleDir('45L')).toBe(-45);
    expect(parseAngleDir('1/8R')).toBe(45);
    expect(parseAngleDir('3/8L')).toBe(-135);
    expect(parseAngleDir('270deg')).toBe(-90);
    expect(parseAngleDir('-180deg')).toBe(180);
    expect(parseAngleDir('45')).toBeNull(); // bare numbers are never angles
    expect(parseAngleDir('fwd')).toBeNull();
  });

  it('angle 0/180/±90 equal fwd/back/side', () => {
    const pairs: [string, string][] = [
      ['1 LF fwd', '1 LF 0deg'],
      ['1 LF back', '1 LF 180deg'],
      ['1 RF side', '1 RF 90deg'],
      ['1 LF side', '1 LF -90deg'],
    ];
    for (const [a, b] of pairs) {
      const ma = fig('dance: waltz\n' + a).steps[0];
      const mb = fig('dance: waltz\n' + b).steps[0];
      expect(mb.x).toBeCloseTo(ma.x, 6);
      expect(mb.y).toBeCloseTo(ma.y, 6);
    }
  });

  it('accepts every named alias', () => {
    for (const d of [
      'f',
      'forward',
      'b',
      'bk',
      'backward',
      'sd',
      'cl',
      'df',
      'diag-fwd',
      'db',
      'diag-back',
      'cross',
      'cross-front',
      'cross-back',
      'rec',
      'replace',
      'in-place',
    ]) {
      const p = parse('dance: waltz\n1 LF ' + d);
      expect(
        p.diag.filter((x) => x.level === 'error'),
        d,
      ).toEqual([]);
    }
  });

  it('xf crosses to the other side of the standing foot', () => {
    const m = fig('dance: waltz\nweight: RF\n1 LF xf');
    expect(m.steps[0].x).toBeGreaterThan(0.24); // standing RF is at +0.24
    expect(m.steps[0].y).toBeLessThan(0);
  });
});

describe('sizes', () => {
  it('reads words and numbers', () => {
    expect(parseSize('half')).toBe(0.5);
    expect(parseSize('reaching')).toBe(1.5);
    expect(parseSize('0.6')).toBe(0.6);
    expect(Number.isNaN(parseSize('huge'))).toBe(true);
  });

  it('scales travel', () => {
    const y = (sz: string) => fig(`dance: waltz\n1 LF fwd:${sz}`).steps[0].y;
    expect(y('small')).toBeCloseTo(-0.25);
    expect(y('half')).toBeCloseTo(-0.5);
    expect(y('full')).toBeCloseTo(-1);
    expect(y('reaching')).toBeCloseTo(-1.5);
  });

  it('uses suffix, then modifier, then header, then dance default', () => {
    expect(fig('dance: waltz\n1 LF fwd:small size=long').steps[0].len).toBe(0.25);
    expect(fig('dance: waltz\n1 LF fwd size=long').steps[0].len).toBe(1.25);
    expect(fig('dance: waltz\nsize: half\n1 LF fwd').steps[0].len).toBe(0.5);
    expect(fig('dance: waltz\n1 LF fwd').steps[0].len).toBe(1);
    expect(fig('dance: rumba\n1 LF fwd').steps[0].len).toBe(0.5);
  });

  it('warns about size on close', () => {
    expect(parse('dance: waltz\n1 LF close:half').diag.map((d) => d.code)).toContain('SN018');
  });
});

describe('turns', () => {
  it('reads turn forms', () => {
    expect(parseTurn('90')).toBe(90);
    expect(parseTurn('90deg')).toBe(90);
    expect(parseTurn('-45')).toBe(-45);
    expect(parseTurn('1/4L')).toBe(-90);
    expect(parseTurn('45R')).toBe(45);
    expect(parseTurn('3/4X')).toBeNull();
  });
});

describe('timing', () => {
  it('repeating figures last whole bars', () => {
    for (const f of ['001-waltz-box', '002-cha-cha-basic', '003-tango-slow-quick']) {
      const m = fig(fs.readFileSync(path.join(confDir, f + '.stepnote'), 'utf8'));
      expect(m.total % m.meter).toBe(0);
    }
  });
});

describe('partnership', () => {
  it('mirroring twice returns the original', () => {
    const p = read(fs.readFileSync(path.join(confDir, '004-angles.stepnote'), 'utf8'));
    for (const s of p.steps) {
      const back = mirrorStep(mirrorStep(s));
      expect({ ...back, fw: s.fw, align: back.align == null ? null : ((back.align % 360) + 360) % 360 }).toEqual({
        ...s,
        align: s.align == null ? null : ((s.align % 360) + 360) % 360,
      });
    }
  });

  it('follow travels with the lead', () => {
    const m = fig('dance: waltz\n1 LF fwd\n2 RF fwd');
    expect(m.steps[1].f!.cy).toBeLessThan(m.steps[0].f!.cy + 1e-9);
    expect(m.steps[1].cy).toBeLessThan(0);
  });
});

describe('routines', () => {
  it('chains figures and reports missing ones', () => {
    const lib = makeLibrary(['figure: Slow walks\ndance: foxtrot\nenter: LOD\nexit: LOD\n1 LF fwd S\n2 RF fwd S']);
    const m = build('routine: R\ndance: foxtrot\nroom: 12x8\nstart: 1,1 LOD\n[[Slow walks]] x2\n[[Nope]]', lib) as RoutineModel;
    expect(m.kind).toBe('routine');
    expect(m.steps.length).toBe(4);
    expect(m.figs.length).toBe(2);
    expect(m.diag.map((d) => d.code)).toContain('SN082');
    // travelling along the bottom wall: x grows
    expect(m.steps[3].cx).toBeGreaterThan(m.steps[0].cx);
  });
});

describe('robustness', () => {
  it('never throws on random input', () => {
    const atoms = [
      'LF',
      'RF',
      'fwd',
      'side',
      '45deg',
      '1/8R',
      ':',
      'x',
      '[[',
      ']]',
      '|',
      '===',
      'follow',
      '---',
      'turn=',
      'fw=H@',
      '%',
      '&',
      '1',
      'S',
      '"',
      '#',
      'dance:',
      'waltz',
      'routine:',
      'size=',
      'half',
      '\n',
      ' ',
      '-',
      '9999999',
      'NaN',
    ];
    let seed = 42;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    for (let n = 0; n < 1500; n++) {
      let src = '';
      const len = Math.floor(rnd() * 40);
      for (let i = 0; i < len; i++) src += atoms[Math.floor(rnd() * atoms.length)] + (rnd() < 0.5 ? ' ' : '');
      expect(() => {
        const m = build(src, {}, { couple: true });
        toHTML(renderModel(m, { ...DEFAULT_RENDER_OPTIONS, show: ['figure', 'timeline', 'table', 'diag'] }));
      }, src).not.toThrow();
    }
  });

  it('renders every layout for every conformance case', () => {
    for (const f of cases) {
      const src = fs.readFileSync(path.join(confDir, f), 'utf8');
      for (const layout of ['progression', 'panels', 'in-place'] as const)
        for (const partner of ['none', 'split', 'overlay'] as const) {
          const html = toHTML(renderModel(build(src, {}, { couple: true }), { ...DEFAULT_RENDER_OPTIONS, layout, partner }));
          expect(html).toContain('stepnote');
          expect(html).not.toContain('NaN');
        }
    }
  });

  it('escapes text from the document', () => {
    const html = toHTML(
      renderModel(fig('figure: <img src=x onerror=alert(1)>\ndance: waltz\n1 LF fwd note="<b>"'), { ...DEFAULT_RENDER_OPTIONS, show: ['figure', 'table'] }),
    );
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>');
  });

  it('builds a 100-step figure quickly', () => {
    const src = 'dance: waltz\n' + Array.from({ length: 100 }, (_, i) => `${i + 1} ${i % 2 ? 'RF' : 'LF'} fwd ${(i % 3) + 1} turn=5`).join('\n');
    const t = performance.now();
    for (let k = 0; k < 10; k++) toHTML(renderModel(fig(src), DEFAULT_RENDER_OPTIONS));
    expect((performance.now() - t) / 10).toBeLessThan(50);
  });
});

describe('documentation examples', () => {
  const vault = (d: string): string[] =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .flatMap((e) => (e.isDirectory() ? vault(path.join(d, e.name)) : e.name.endsWith('.md') ? [path.join(d, e.name)] : []));
  const docs = ['docs/syntax.md', 'docs/examples.md', 'README.md']
    .map((p) => path.join(root, p))
    .concat(path.join(specDir, 'stepnote.md'))
    .filter((p) => fs.existsSync(p))
    .concat(vault(path.join(root, 'examples/notes')));
  const blocks = docs.flatMap((p) => extractBlocks(fs.readFileSync(p, 'utf8')).map((src) => ({ p: path.relative(root, p), src })));
  // the vault's notes by path (for [[Note#Heading]] links), then every block by name
  const notes = new NoteLibrary(
    docs.map((p) => {
      const text = fs.readFileSync(p, 'utf8');
      return { path: path.relative(root, p), text, aliases: frontMatterAliases(text) };
    }),
  );
  const names = recordSource(makeLibrary(blocks.map((b) => b.src)));
  // a doc's own blocks first (docs show whole notes inside ````markdown fences)
  const local = new Map(
    docs.map((p) => [path.relative(root, p), recordSource(makeLibrary(blocks.filter((b) => b.p === path.relative(root, p)).map((b) => b.src)))]),
  );
  const lib: FigureSource = {
    find: (l, from) => {
      for (const src of [local.get(from ?? ''), notes, names]) {
        const r = src?.find(l, from);
        if (r?.fig) return r;
      }
      return names.find(l, from);
    },
  };
  it('has examples', () => expect(blocks.length).toBeGreaterThan(5));
  for (const [k, b] of blocks.entries()) {
    it(`${b.p} block ${k + 1} has no errors`, () => {
      const m = build(b.src, lib, { couple: true, from: b.p });
      const intentional = /Broken|mistakes/i.test(b.src);
      // the docs repeat figures from file to file on purpose, so duplicate names are expected
      const diag = m.diag.filter((d) => d.code !== 'SN088');
      if (!intentional) expect(diag.map((d) => `${d.code}@${d.line} ${d.msg}`)).toEqual([]);
    });
  }
});

it('buildFigure works without couple', () => {
  expect(buildFigure(read('dance: waltz\n1 LF fwd')).steps[0].f).toBeUndefined();
});

it('hide: removes drawing layers', () => {
  const src = 'dance: waltz\n1 LF fwd\n2 RF fwd';
  const render = (extra: string) => {
    const m = build(extra + src, {}, {});
    return toHTML(renderModel(m, effectiveOptions(m, DEFAULT_RENDER_OPTIONS)));
  };
  expect(render('')).toContain('sn-path');
  expect(render('')).toContain('sn-arrow');
  const hidden = render('hide: path, arrows, zones\n');
  expect(hidden).not.toContain('sn-path');
  expect(hidden).not.toContain('sn-arrow');
  expect(hidden).not.toContain('class="zone');
  expect(build('hide: bogus\n' + src).diag.map((d) => d.code)).toContain('SN022');
});

describe('weight point', () => {
  it('stays put on taps and follows weight changes', () => {
    const m = fig('dance: swing\n1 LF side 1\n2 RF close 2 noweight\n3 RF side 3\n4 LF close 4 nw');
    const [a, b, c, d] = m.steps;
    expect([a.wx, a.wy]).toEqual([a.x, a.y]); // weight onto LF
    expect([b.wx, b.wy]).toEqual([a.x, a.y]); // tap: weight stays on LF
    expect([c.wx, c.wy]).toEqual([c.x, c.y]); // weight onto RF
    expect([d.wx, d.wy]).toEqual([c.x, c.y]); // tap: weight stays on RF
  });

  it('swings the full rock on a rock step', () => {
    const m = fig('dance: swing\n1 LF back 1\n2 RF ip 2');
    expect(m.steps[0].wy).toBeCloseTo(0.5); // half-size back step in swing
    expect(m.steps[1].wy).toBeCloseTo(0); // back over RF
  });

  it('draws the weight layer only when asked', () => {
    const src = 'dance: swing\n1 LF fwd\n2 RF fwd';
    const html = (o: Partial<typeof DEFAULT_RENDER_OPTIONS>) => toHTML(renderModel(fig(src), { ...DEFAULT_RENDER_OPTIONS, ...o }));
    expect(html({})).not.toContain('sn-weight');
    expect(html({ showWeight: true })).toContain('sn-weight');
    expect(html({ showNumbers: false })).not.toContain('class="num');
    const m = fig('draw: weight\n' + src);
    const o = effectiveOptions(m, DEFAULT_RENDER_OPTIONS);
    expect([o.showWeight, o.showPath, o.showArrows, o.showNumbers, o.showZones]).toEqual([true, false, false, false, false]);
  });
});

it('weight transfer segments carry timing for playback', () => {
  const m = fig('dance: swing\n1 LF back 1\n2 RF ip 2\n3 LF side 3\n4 RF close 4 nw');
  const html = toHTML(renderModel(m, { ...DEFAULT_RENDER_OPTIONS, showWeight: true }));
  const segs = [...html.matchAll(/class="sn-wseg"[^>]*data-i="(\d+)"[^>]*data-ta="([\d.]+)"[^>]*data-tb="([\d.]+)"/g)];
  expect(segs.length).toBe(4);
  for (const [, , ta, tb] of segs) expect(+tb).toBeGreaterThan(+ta);
  expect(html).toContain('sn-wlbl');
});

it('numbers and counts are separate layers', () => {
  const m = fig('dance: waltz\n1 LF fwd 1\n2 RF fwd 2');
  const html = (o: Partial<typeof DEFAULT_RENDER_OPTIONS>) => toHTML(renderModel(m, { ...DEFAULT_RENDER_OPTIONS, ...o }));
  expect(html({ showNumbers: false })).toContain('class="cnt');
  expect(html({ showNumbers: false })).not.toContain('class="num');
  expect(html({ showCounts: false })).toContain('class="num');
  expect(html({ showCounts: false })).not.toContain('class="cnt');
});

describe('insert-basic templates', () => {
  it('has one basic per built-in dance, each warning-free', async () => {
    const { BASICS } = await import('../src/templates');
    const { DANCES } = await import('../src/core/constants');
    expect(BASICS.map((b) => b.dance).sort()).toEqual(Object.keys(DANCES).sort());
    for (const b of BASICS) {
      const m = build(b.src);
      expect(m.diag, b.dance).toEqual([]);
      expect(m.kind === 'figure' && m.dance?.key, b.dance).toBe(b.dance);
      expect(m.steps.length, b.dance).toBeGreaterThan(1);
    }
  });
});

describe('holds and arms', () => {
  const src = `dance: waltz
pos: closed
hands: LR
---
1 LF fwd 1
2 RF side 2
3 LF xb 3 pos=PP arms=R:out
4 RF fwd 1 pos=promenade
5 LF side 2 arms=-
6 RF close 3 pos=CL`;

  it('starts from the header and carries each change forward', () => {
    const m = fig(src);
    expect(m.frame0).toEqual({ pos: 'CL', hands: 'L-R', arms: { L: '', R: '' } });
    expect(m.steps.map((s) => s.frame!.pos)).toEqual(['CL', 'CL', 'PP', 'PP', 'PP', 'CL']);
    expect(m.steps.map((s) => s.frameChange)).toEqual([[], [], ['pos', 'arms'], [], ['arms'], ['pos']]);
    expect(m.steps[4].frame!.arms).toEqual({ L: 'in', R: 'in' });
    expect(m.diag).toEqual([]);
  });

  it('shares position with the follow and mirrors the arms', () => {
    const m = fig(src);
    expect(m.steps[2].f!.frame).toEqual({ pos: 'PP', hands: 'L-R', arms: { L: 'out', R: '' } });
    expect(m.steps[2].f!.frameChange).toEqual(['pos', 'arms']);
  });

  it('warns on unknown values but keeps them', () => {
    const m = fig('dance: rumba\npos: zigzag\n1 LF fwd arms=R:wave hands=?');
    expect(
      m.diag
        .filter((d) => d.code === 'SN019')
        .map((d) => d.line)
        .sort(),
    ).toEqual([1, 3, 3]);
    expect(m.steps[0].frame).toMatchObject({ pos: 'ZIGZAG', arms: { R: 'wave' } });
  });

  it('accepts the old hold: header as the starting position', () => {
    expect(fig('dance: waltz\nhold: PP\n1 LF fwd').frame0.pos).toBe('PP');
  });

  it("applies a linked figure's starting hold in a pattern", () => {
    const lib = {
      a: read('figure: A\ndance: waltz\npos: CL\n1 LF fwd\n2 RF side\n3 LF close'),
      b: read('figure: B\ndance: waltz\npos: PP\n1 RF fwd\n2 LF side\n3 RF close'),
    };
    const m = build('pattern: P\ndance: waltz\n[[A]]\n[[B]]', lib) as FigureModel;
    expect(m.frame0.pos).toBe('CL');
    expect(m.steps[3].frameChange).toEqual(['pos']);
    expect(m.steps[3].frame!.pos).toBe('PP');
  });

  it('shows changes in the table and markers in the drawing', () => {
    const m = fig(src);
    const html = toHTML(renderModel(m, { ...DEFAULT_RENDER_OPTIONS, show: ['figure', 'timeline', 'table'] }));
    expect(html).toContain('sn-hold');
    expect(html).toContain('→ Promenade · R arm out');
    expect(html).toContain('class="hseg');
    const off = toHTML(renderModel(m, { ...DEFAULT_RENDER_OPTIONS, showHold: false }));
    expect(off).not.toContain('class="sn-hold"');
  });
});

describe('editor source model', async () => {
  const { SourceDoc, parseStepLine, formatStep, emptyStep, setMod } = await import('../src/editor/doc');
  const { BASICS } = await import('../src/templates');

  it('round-trips every basic and docs example unchanged', () => {
    for (const b of BASICS) expect(new SourceDoc(b.src).toString()).toBe(b.src);
  });

  it('keeps tokens as written when a step is rewritten', () => {
    const f = parseStepLine('3 RF fwd:3q 1& cbm turn=1/8R align=DW fw=H-T note="outside partner" x-foo=1  # tricky')!;
    expect(f).toMatchObject({ n: 3, foot: 'RF', dir: 'fwd', size: '3q', count: '1&', flags: ['cbm'], comment: '# tricky' });
    const again = parseStepLine(formatStep(f))!;
    expect(again).toEqual(f);
    expect(build('dance: waltz\nenter: DC\n' + formatStep(f)).diag).toEqual([]);
  });

  it('inserts with the free foot, honouring taps and the weight header', () => {
    const d = new SourceDoc('dance: swing\n---\n1 LF side 1\n2 RF close 2 noweight\n');
    expect(d.nextFoot(-1)).toBe('LF');
    expect(d.nextFoot(0)).toBe('RF');
    expect(d.nextFoot(1)).toBe('RF'); // the tap left the weight on LF
    const k = d.insertStep(1, emptyStep(d.nextFoot(1), 'side'));
    expect(k).toBe(2);
    expect(d.toString()).toContain('3 RF side');
    expect(build(d.toString()).diag).toEqual([]);
    d.setMeta('weight', 'LF');
    expect(d.nextFoot(-1)).toBe('RF');
  });

  it('edits header lines and renumbers on delete and move', () => {
    const d = new SourceDoc('1 LF fwd\n2 RF fwd\n3 LF fwd');
    d.setMeta('figure', 'Walks');
    d.setMeta('dance', 'waltz');
    expect(d.toString().startsWith('figure: Walks\ndance: waltz\n---\n1 LF fwd')).toBe(true);
    d.deleteStep(0);
    expect(d.steps().map((s) => `${s.f.n} ${s.f.foot}`)).toEqual(['1 RF', '2 LF']);
    d.moveStep(1, -1);
    expect(d.steps().map((s) => `${s.f.n} ${s.f.foot}`)).toEqual(['1 LF', '2 RF']);
    d.setMeta('dance', '');
    expect(d.getMeta('dance')).toBe('');
    const f = d.steps()[0].f;
    setMod(f, 'turn', '1/4R');
    d.updateStep(0, f);
    expect(d.toString()).toMatch(/^1 LF fwd +turn=1\/4R$/m);
  });

  it('builds a figure from an empty block', () => {
    const d = new SourceDoc('');
    d.setMeta('dance', 'waltz');
    d.insertStep(-1, emptyStep(d.nextFoot(-1), 'fwd'));
    d.insertStep(0, emptyStep(d.nextFoot(0), 'side'));
    d.addPanel(-1, 'Start');
    const m = build(d.toString());
    expect(m.diag).toEqual([]);
    expect(m.steps.map((s) => s.foot)).toEqual(['LF', 'RF']);
  });

  it('leaves the follow section alone', () => {
    const src = '1 LF fwd\n2 RF side\n=== follow\n1 RF back\n2 LF side';
    const d = new SourceDoc(src);
    expect(d.steps().length).toBe(2);
    d.deleteStep(1);
    expect(d.toString()).toBe('1 LF fwd\n=== follow\n1 RF back\n2 LF side');
  });
});

describe('routine editor source model', async () => {
  const { SourceDoc, parseLinkLine, formatLink } = await import('../src/editor/doc');
  const src = 'routine: R\ndance: foxtrot\n---\n[[Slow walks]] x3\n# a comment stays put\n[[Corner left|corner]]  # turn\n[[Slow walks]]';

  it('reads and writes link lines as written', () => {
    const f = parseLinkLine('[[Corner left|corner]] x2 extra  # turn')!;
    expect(f).toEqual({ target: 'Corner left', display: 'corner', count: 2, extra: ['extra'], comment: '# turn' });
    expect(formatLink(f)).toBe('[[Corner left|corner]] x2 extra  # turn');
    expect(new SourceDoc(src).toString()).toBe(src);
  });

  it('reorders links and leaves other lines in place', () => {
    const d = new SourceDoc(src);
    expect(d.moveLink(0, 2)).toBe(true);
    expect(d.toString()).toBe('routine: R\ndance: foxtrot\n---\n[[Corner left|corner]]  # turn\n# a comment stays put\n[[Slow walks]]\n[[Slow walks]] x3');
    expect(d.moveLink(0, 3)).toBe(false);
  });

  it('adds, repeats and removes links', () => {
    const d = new SourceDoc(src);
    expect(d.insertLink(0, { target: 'Feather step', display: '', count: 1, extra: [], comment: '' })).toBe(1);
    d.updateLink(1, { ...d.links()[1].f, count: 2 });
    d.deleteLink(0);
    expect(d.links().map((l) => formatLink(l.f))).toEqual(['[[Feather step]] x2', '[[Corner left|corner]]  # turn', '[[Slow walks]]']);
  });

  it('starts the body of an empty routine', () => {
    const d = new SourceDoc('routine: New\ndance: waltz');
    d.insertLink(-1, { target: 'Waltz box', display: '', count: 1, extra: [], comment: '' });
    expect(d.toString()).toBe('routine: New\ndance: waltz\n---\n[[Waltz box]]');
  });

  it('ties each routine figure to its link line', () => {
    const lib = makeLibrary([
      'figure: Slow walks\ndance: foxtrot\n1 LF fwd S\n2 RF fwd S',
      'figure: Corner left\ndance: foxtrot\n1 LF fwd\n2 RF side\n3 LF close',
    ]);
    const m = build(src, lib) as RoutineModel;
    expect(m.figs.map((f) => f.line)).toEqual([4, 4, 4, 6, 7]);
  });

  it('lists named blocks for the Add list', () => {
    const notes = new NoteLibrary([{ path: 'F/Box.md', text: '```stepnote\nfigure: Waltz box\ndance: waltz\n1 LF fwd\n```' }]);
    expect(notes.catalog()).toEqual([{ name: 'Waltz box', kind: 'figure', dance: 'waltz', note: 'Box', steps: 1 }]);
  });
});

describe('follow-only view', async () => {
  const { renderModel, effectiveOptions, DEFAULT_RENDER_OPTIONS, toHTML } = await import('../src/render');
  const src = 'dance: waltz\npartner: follow\n---\n1 LF fwd\n2 RF side\n3 LF close';
  const m = build(src, {}, { couple: true });

  it('accepts partner: follow without a warning', () => {
    expect(m.diag).toEqual([]);
    expect(m.kind === 'figure' && m.hints.partner).toBe('follow');
  });

  it("draws only the follow's steps, in their own frame", () => {
    for (const layout of ['progression', 'in-place'] as const) {
      const o = effectiveOptions(m, { ...DEFAULT_RENDER_OPTIONS, layout, honorHints: true });
      const html = toHTML(renderModel(m, o));
      expect(html).not.toMatch(/data-fol/);
      if (layout === 'progression') expect(html).toContain('aria-label="Follow: Step 1: right foot back');
      else expect(html).toMatch(/<b>1<\/b> <span[^>]*>RF<\/span> back/);
    }
  });
});

describe('empty block', () => {
  it('is an empty figure that can be started from the editor model', async () => {
    const { SourceDoc, emptyStep } = await import('../src/editor/doc');
    expect(build('').kind).toBe('figure');
    const d = new SourceDoc('');
    expect(d.steps().length).toBe(0);
    d.setMeta('dance', 'waltz');
    d.insertStep(-1, emptyStep('LF', 'fwd'));
    const m = build(d.toString());
    expect(m.kind === 'figure' && m.steps.length).toBe(1);
    expect(m.kind === 'figure' && m.dance?.key).toBe('waltz');
  });
});
