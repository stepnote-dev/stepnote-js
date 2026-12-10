import { describe, expect, it } from 'vitest';
import { frontMatterAliases, NoteLibrary, parseLink, scanMarkdown } from '../src/core/links';
import { build, makeLibrary } from '../src/core/model';
import type { FigureModel, RoutineModel } from '../src/core/types';

const fence = (body: string) => '```stepnote\n' + body + '\n```';
const walks = 'figure: Slow walks\ndance: foxtrot\nenter: LOD\nexit: LOD\n1 LF fwd S\n2 RF fwd S';
const codes = (m: { diag: { code: string }[] }) => m.diag.map((d) => d.code);

const turns = `---
aliases: [Turn book]
---
# Waltz turns

## Changes

### LF closed change
${fence('figure: LF change\ndance: waltz\n1 LF fwd 1\n2 RF side 2\n3 LF close 3')}

### RF closed change
${fence('figure: RF change\ndance: waltz\n1 RF fwd 1\n2 LF side 2\n3 RF close 3')}
^rf-change

## Natural turn
${fence('figure: Natural turn\ndance: waltz\n1 RF fwd 1 turn=1/8R\n2 LF side 2 turn=1/8R\n3 RF close 3')}

## Two under one heading
${fence('figure: First\ndance: waltz\n1 LF fwd 1')}
${fence('figure: Second\ndance: waltz\n1 LF back 1')}
`;

const notes = () =>
  new NoteLibrary([
    { path: 'Dance/Waltz turns.md', text: turns, aliases: frontMatterAliases(turns) },
    { path: 'Dance/Slow walks.md', text: fence(walks) },
    { path: 'Other/Slow walks copy.md', text: fence(walks.replace('1 LF fwd S', '1 LF fwd S size=half')) },
  ]);

describe('link targets', () => {
  it('reads paths, headings, block ids and display text', () => {
    expect(parseLink('Note#A#B|Shown')).toEqual({ raw: 'Note#A#B', path: 'Note', heading: ['A', 'B'], blockId: null, display: 'Shown' });
    expect(parseLink('#Local')).toMatchObject({ path: '', heading: ['Local'] });
    expect(parseLink('Folder/Note#^abc')).toMatchObject({ path: 'Folder/Note', heading: [], blockId: 'abc' });
  });

  it('finds blocks with their headings, skipping front matter and other fences', () => {
    const blocks = scanMarkdown(turns + '\n````markdown\n' + fence('figure: Hidden\n1 LF fwd') + '\n````\n');
    expect(blocks.map((b) => b.headings[b.headings.length - 1])).toEqual([
      'LF closed change',
      'RF closed change',
      'Natural turn',
      'Two under one heading',
      'Two under one heading',
    ]);
    expect(blocks[1].blockId).toBe('rf-change');
    expect(blocks[0].headings).toEqual(['Waltz turns', 'Changes', 'LF closed change']);
  });

  it('reads front-matter aliases', () => {
    expect(frontMatterAliases(turns)).toEqual(['Turn book']);
    expect(frontMatterAliases('---\naliases:\n  - One\n  - "Two"\n---\n')).toEqual(['One', 'Two']);
  });
});

describe('note library lookup', () => {
  const lib = notes();
  const find = (raw: string, from?: string) => lib.find(parseLink(raw), from);

  it('keeps plain name lookup: figure name, note name, alias', () => {
    expect(find('Natural turn').fig?.name).toBe('Natural turn');
    expect(find('natural TURN').fig?.name).toBe('Natural turn');
    expect(find('Nope').fig).toBeNull();
  });

  it('picks a block by its closest heading', () => {
    expect(find('Waltz turns#RF closed change').fig?.name).toBe('RF change');
    expect(find('Waltz turns#Changes#LF closed change').fig?.name).toBe('LF change');
    expect(find('Turn book#Natural turn').fig?.name).toBe('Natural turn');
    expect(find('Dance/Waltz turns#natural-turn').fig?.name).toBe('Natural turn');
    expect(find('Waltz turns#^rf-change').fig?.name).toBe('RF change');
  });

  it('falls back to the first block in a heading section', () => {
    const r = find('Waltz turns#Changes');
    expect(r.fig?.name).toBe('LF change');
    expect(r.fig && r.notes.map((n) => n.code)).toEqual(['SN088']);
  });

  it('warns when several blocks sit under one heading', () => {
    const r = find('Waltz turns#Two under one heading');
    expect(r.fig?.name).toBe('First');
    expect(r.fig && r.notes[0].code).toBe('SN088');
  });

  it('warns about duplicate figure names and lets a heading or path choose', () => {
    const r = find('Slow walks');
    expect(r.fig && r.notes[0].code).toBe('SN088');
    const copy = find('Other/Slow walks copy');
    expect(copy.fig?.steps[0].size).toBe(0.5);
  });

  it('resolves same-note links from the note they are in', () => {
    expect(find('#Natural turn', 'Dance/Waltz turns.md').fig?.name).toBe('Natural turn');
    expect(find('#Natural turn').fig).toBeNull();
  });

  it('reports a missing heading with the headings that do have blocks', () => {
    const r = find('Waltz turns#Reverse turn');
    expect(r.fig).toBeNull();
    if (!r.fig) expect(r.hint).toContain('Natural turn');
  });

  it('uses the host locate() first', () => {
    const l = new NoteLibrary(
      [
        { path: 'a/X.md', text: fence('figure: A\n1 LF fwd') },
        { path: 'b/X.md', text: fence('figure: B\n1 LF fwd') },
      ],
      {
        locate: (p, from) => (p === 'X' ? (from?.startsWith('b/') ? 'b/X.md' : 'a/X.md') : null),
      },
    );
    expect(l.find(parseLink('X#'), 'b/Here.md').fig?.name).toBe('B');
  });
});

describe('patterns', () => {
  it('splices linked figures and own steps into one figure', () => {
    const m = build(
      'pattern: Box and turn\ndance: waltz\n---\n[[Waltz turns#LF closed change]]\n[[Waltz turns#Natural turn]] x2\n| Finish\n1 LF back 1\n2 RF side 2\n3 LF close 3',
      notes(),
      { couple: true },
    ) as FigureModel;
    expect(m.kind).toBe('figure');
    expect(m.diag.filter((d) => d.level === 'error')).toEqual([]);
    expect(m.steps.length).toBe(12);
    expect(m.parts!.map((p) => [p.name, p.rep])).toEqual([
      ['LF change', 1],
      ['Natural turn', 1],
      ['Natural turn', 2],
      ['Box and turn', 1],
    ]);
    expect(m.panels.map((p) => p.label)).toEqual(['LF change', 'Natural turn', 'Natural turn (2)', 'Box and turn · Finish']);
    // counts restart per figure, time runs on
    expect(m.steps[3].t0).toBe(3);
    expect(m.total).toBe(12);
    // numbered through, and linked steps report the link's line
    expect(m.steps.map((s) => s.n)).toEqual(Array(12).fill(null));
    expect(m.steps[4].line).toBe(5);
    expect(m.steps[11].f).toBeDefined();
  });

  it('nests patterns, inside routines too', () => {
    const lib = notes();
    lib.set({ path: 'P.md', text: fence('pattern: Walk pair\ndance: foxtrot\n[[Dance/Slow walks]] x2') });
    const p = build('pattern: Four\ndance: foxtrot\n[[Walk pair]] x2', lib) as FigureModel;
    expect(p.steps.length).toBe(8);
    expect(p.parts![0].name).toBe('Walk pair › Slow walks');
    const r = build('routine: R\ndance: foxtrot\nroom: 12x8\nstart: 1,1 LOD\n[[Walk pair]]', lib) as RoutineModel;
    expect(r.steps.length).toBe(4);
    expect(r.figs.length).toBe(2);
  });

  it('reports missing links, loops, and broken nested patterns', () => {
    const lib = notes();
    lib.set({ path: 'Loop.md', text: '# A\n' + fence('pattern: Loop\ndance: waltz\n[[#B]]') + '\n# B\n' + fence('pattern: Loop2\ndance: waltz\n[[#A]]') });
    const loop = build('pattern: X\ndance: waltz\n[[Loop#A]]', lib) as FigureModel;
    expect(codes(loop)).toContain('SN083');
    expect(loop.diag.find((d) => d.code === 'SN083')!.hint).toMatch(/links back/);
    const miss = build('pattern: X\ndance: waltz\n[[Nope]]\n1 LF fwd 1', lib) as FigureModel;
    expect(codes(miss)).toContain('SN082');
    expect(miss.steps.length).toBe(1);
  });

  it('checks dance, enter and exit of linked figures', () => {
    const lib = makeLibrary([walks, 'figure: Turner\ndance: foxtrot\nenter: DW\n1 LF fwd S\n2 RF fwd S']);
    const m = build('pattern: P\ndance: waltz\n[[Slow walks]]\n[[Turner]]', lib) as FigureModel;
    expect(codes(m)).toEqual(expect.arrayContaining(['SN084', 'SN085']));
  });

  it('works with a plain name map and leaves figures and routines as before', () => {
    const lib = makeLibrary([walks]);
    const r = build('routine: R\ndance: foxtrot\nroom: 12x8\nstart: 1,1 LOD\n[[Slow walks]] x2\n[[Nope]]', lib) as RoutineModel;
    expect(r.steps.length).toBe(4);
    expect(codes(r)).toEqual(['SN082']);
    expect(build('pattern: P\ndance: foxtrot\n[[Slow walks]]', lib).steps.length).toBe(2);
    expect(codes(build('pattern: Empty\ndance: waltz', lib))).toContain('SN031');
  });

  it('routines accept heading links', () => {
    const r = build(
      'routine: R\ndance: waltz\nroom: 14x9\nstart: 1,1 LOD\n[[Waltz turns#LF closed change]]\n[[Waltz turns#^rf-change]]',
      notes(),
    ) as RoutineModel;
    expect(r.figs.map((f) => f.name)).toEqual(['LF change', 'RF change']);
    expect(codes(r)).toEqual([]);
  });
});

describe('labels that would overlap', () => {
  const box = 'figure: Box\ndance: waltz\n1 LF fwd 1\n2 RF side 2\n3 LF close 3\n4 RF back 1\n5 LF side 2\n6 RF close 3';

  it('routine figure numbers starting on one spot are moved apart and off the feet', async () => {
    const { renderModel, toHTML, DEFAULT_RENDER_OPTIONS } = await import('../src/render');
    const m = build('routine: R\ndance: waltz\nroom: 14x9\nstart: 3,3 LOD\n[[Box]] x3', makeLibrary([box])) as RoutineModel;
    expect(m.figs.length).toBe(3);
    const html = toHTML(renderModel(m, DEFAULT_RENDER_OPTIONS));
    const spots = [...html.matchAll(/<text class="figlbl" data-fig="(\d)" x="([\d.-]+)" y="([\d.-]+)"/g)].map((x) => [+x[2], +x[3]]);
    expect(spots.length).toBe(3);
    for (let a = 0; a < spots.length; a++)
      for (let b = a + 1; b < spots.length; b++) expect(Math.abs(spots[a][0] - spots[b][0]) >= 15 || Math.abs(spots[a][1] - spots[b][1]) >= 15).toBe(true);
    // and off the footprints: the foot shapes are about 0.6 × scale from their centre
    const feet = [...html.matchAll(/<g transform="translate\(([\d.-]+) ([\d.-]+)\) rotate\([\d.-]+\) scale\(([\d.]+)\)"><path class="foot/g)].map((x) => [
      +x[1],
      +x[2],
      +x[3],
    ]);
    expect(feet.length).toBe(18);
    for (const [lx, ly] of spots) for (const [fx, fy, sc] of feet) expect(Math.hypot(lx - fx, ly - fy)).toBeGreaterThan(0.6 * sc + 7);
    expect(html).toContain('class="figkey" data-fig="2"');
  });

  it('a pattern that comes back to the same spot shares one step label, with per-step labels for playback', async () => {
    const { renderModel, toHTML, DEFAULT_RENDER_OPTIONS } = await import('../src/render');
    const m = build('pattern: Two boxes\ndance: waltz\n[[Box]] x2', makeLibrary([box])) as FigureModel;
    const html = toHTML(renderModel(m, { ...DEFAULT_RENDER_OPTIONS, layout: 'progression' }));
    expect(html).toContain('>1·7<');
    expect(html).toMatch(/class="stackone [^"]*" data-i="6"/);
    // every label sits in a stack: none is drawn loose on top of another
    // (6 spots, each one joined label plus a label per step)
    expect(html.match(/<g class="stack">/g)?.length).toBe(6);
    expect(html.match(/class="num"/g)?.length).toBe(6 * 3);
  });
});
