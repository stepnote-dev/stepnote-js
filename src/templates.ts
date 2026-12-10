// Starter "basic" figures, one per built-in dance, for the "Insert basic" commands.
// Written as the lead's part; the follow is mirrored automatically. Each must build
// without warnings (see test/core.test.ts).

export interface Basic {
  /** Dance key, as in the `dance:` header. */
  dance: string;
  /** Shown in the command palette after "Insert basic: ". */
  title: string;
  /** Block body, without the fence. */
  src: string;
}

export const BASICS: Basic[] = [
  // ---------- standard ----------
  {
    dance: 'waltz',
    title: 'Waltz (box step)',
    src: `figure: Waltz box step
dance: waltz
timing: 1 2 3
---
| Forward half
1 LF fwd   1
2 RF side  2
3 LF close 3
| Back half
4 RF back  1
5 LF side  2
6 RF close 3`,
  },
  {
    dance: 'tango',
    title: 'Tango (basic)',
    src: `figure: Tango basic
dance: tango
timing: SSQQS
---
1 LF fwd   S
2 RF fwd   S
3 LF fwd   Q
4 RF side  Q
5 LF close S noweight note="draw, no weight"`,
  },
  {
    dance: 'viennese-waltz',
    title: 'Viennese waltz (change steps)',
    src: `figure: Forward change steps
dance: viennese-waltz
timing: 1 2 3
---
| Change from natural
1 RF fwd   1
2 LF side  2
3 RF close 3
| Change from reverse
4 LF fwd   1
5 RF side  2
6 LF close 3`,
  },
  {
    dance: 'foxtrot',
    title: 'Foxtrot (basic)',
    src: `figure: Foxtrot basic
dance: foxtrot
timing: SSQQ
---
1 LF fwd   S
2 RF fwd   S
3 LF side  Q
4 RF close Q`,
  },
  {
    dance: 'quickstep',
    title: 'Quickstep (quarter turn to right)',
    src: `figure: Quarter turn to right
dance: quickstep
timing: SQQS
enter: DW
exit: DWC
---
1 RF fwd   S cbm
2 LF side  Q turn=1/8R
3 RF close Q
4 LF side  S turn=1/8R`,
  },
  // ---------- latin ----------
  {
    dance: 'cha-cha',
    title: 'Cha-cha (basic)',
    src: `figure: Cha-cha basic
dance: cha-cha
size: small
---
| Forward half
1 LF fwd   2
2 RF ip    3
3 LF side  4
4 RF close &
5 LF side  1
| Back half
6 RF back  2
7 LF ip    3
8 RF side  4
9 LF close &
10 RF side 1`,
  },
  {
    dance: 'samba',
    title: 'Samba (basic movement)',
    src: `figure: Samba basic movement
dance: samba
timing: 1a2
size: small
---
| Forward
1 RF fwd   1
2 LF close a fw=B
3 RF ip    2
| Back
4 LF back  1
5 RF close a fw=B
6 LF ip    2`,
  },
  {
    dance: 'rumba',
    title: 'Rumba (basic movement)',
    src: `figure: Rumba basic
dance: rumba
timing: 2 3 4-1
---
| Forward half
1 LF fwd   2
2 RF ip    3
3 LF side  4-1
| Back half
4 RF back  2
5 LF ip    3
6 RF side  4-1`,
  },
  {
    dance: 'paso-doble',
    title: 'Paso doble (basic movement)',
    src: `figure: Basic movement
dance: paso-doble
---
1 RF ip  1 note="appel"
2 LF fwd 2
3 RF fwd 1
4 LF fwd 2`,
  },
  {
    dance: 'jive',
    title: 'Jive (basic in place)',
    src: `figure: Jive basic in place
dance: jive
size: small
---
| Rock
1 LF back  1
2 RF ip    2
| Chassé left
3 LF side  3
4 RF close a
5 LF side  4
| Chassé right
6 RF side  1
7 LF close a
8 RF side  2`,
  },
  {
    dance: 'bolero',
    title: 'Bolero (basic)',
    src: `figure: Bolero basic
dance: bolero
timing: SQQ
---
| First half
1 LF side      S rf=rise
2 RF back:half Q
3 LF ip        Q
| Second half
4 RF side      S rf=rise
5 LF fwd:half  Q
6 RF ip        Q`,
  },
  {
    dance: 'mambo',
    title: 'Mambo (basic on 2)',
    src: `figure: Mambo basic (on 2)
dance: mambo
---
| Forward
1 LF fwd   2
2 RF ip    3
3 LF close 4
| Back
4 RF back  6
5 LF ip    7
6 RF close 8`,
  },
  // ---------- social ----------
  {
    dance: 'swing',
    title: 'East Coast swing (triple-step basic)',
    src: `figure: Triple-step basic
dance: swing
---
| Triple left
1 LF side  1
2 RF close &
3 LF side  2
| Triple right
4 RF side  3
5 LF close &
6 RF side  4
| Rock step
7 LF back  5
8 RF ip    6`,
  },
  {
    dance: 'west-coast-swing',
    title: 'West Coast swing (sugar push)',
    src: `figure: Sugar push
dance: west-coast-swing
---
| Walk, walk
1 LF back   1
2 RF back   2
| Step, tap
3 LF fwd    3
4 RF close  4 noweight note="tap"
| Walk, walk
5 RF fwd    5
6 LF fwd    6
| Anchor
7 RF xb:small 7
8 LF ip     &
9 RF ip     8`,
  },
  {
    dance: 'salsa',
    title: 'Salsa (basic on 1)',
    src: `figure: Salsa basic (on 1)
dance: salsa
---
| Forward
1 LF fwd   1
2 RF ip    2
3 LF close 3
| Back
4 RF back  5
5 LF ip    6
6 RF close 7`,
  },
  {
    dance: 'bachata',
    title: 'Bachata (side basic)',
    src: `figure: Side basic
dance: bachata
---
| To the left
1 LF side  1
2 RF close 2
3 LF side  3
4 RF close 4 noweight note="tap, hip"
| To the right
5 RF side  5
6 LF close 6
7 RF side  7
8 LF close 8 noweight note="tap, hip"`,
  },
  {
    dance: 'hustle',
    title: 'Hustle (basic)',
    src: `figure: Hustle basic
dance: hustle
meter: 3
---
| Rock (the "&" before 1)
1 LF back:small 3&
2 RF ip         1
| Walk, walk
3 LF fwd:small  2
4 RF fwd:small  3`,
  },
  {
    dance: 'country-two-step',
    title: 'Country two step (basic)',
    src: `figure: Two step basic
dance: country-two-step
timing: QQSS
---
1 LF fwd Q
2 RF fwd Q
3 LF fwd S
4 RF fwd S`,
  },
  {
    dance: 'line',
    title: 'Line dance (vine left)',
    src: `figure: Vine left
dance: line
---
1 LF side  1
2 RF xb    2
3 LF side  3
4 RF close 4 noweight note="touch"`,
  },
];

/** A basic as a fenced block ready to insert into a note. */
export function basicBlock(b: Basic): string {
  return '```stepnote\n' + b.src + '\n```\n';
}
